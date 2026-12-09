import { ensureDatabaseSeeded, getIntegrationRow } from '../db/repository.ts';
import type {
  DailyMetricPoint,
  MixCategoryKey,
  MixMercadoriaItem,
  PerformancePersonRow,
  RelatorioFilterOptions,
  RelatorioPayload,
  RentabilidadePecas,
  TopProdutoRow,
} from '../types/relatorio.ts';
import {
  ALLOWED_TECNICO_NAMES,
  buildBrazilDayRangeIso,
  buildConsultorPeopleMap,
  CONSULTOR_CATALOG,
  type ExtraPersonLookupEntry,
  extractConsultorDetailsFromRow,
  extractDateIsoBahia,
  extractOrdersArrayFromPayload,
  extractTecnicoDetailsFromRow,
  getTodayBahiaIsoDate,
  isAllowedTecnico,
  isValidIsoDateString,
  matchesConsultorFilter,
  matchesTecnicoFilter,
  normalizeForSearch,
  pickField,
  pickString,
  resolveConsultorInfo,
  resolveTecnicoInfo,
} from '../utils/boxNormalize.ts';
import {
  attemptMicroWorkAuthRecovery,
  type ConsultorPublicEntry,
  DEFAULT_MICROWORK_BASE_URL,
  DEFAULT_MICROWORK_COMPANY_ID,
  DEFAULT_MICROWORK_SCHEMA,
  executeQueuedMicroWorkRequest,
  getCachedMicroWorkConsultoresSnapshot,
  getEffectiveMicroWorkToken,
  isBlockedMicroWorkHost,
  normalizeBearerToken,
  normalizeMicroWorkBaseUrl,
  normalizeMicroWorkCompanyId,
  normalizeMicroWorkSchema,
} from './microwork.ts';
import {
  appendJsonParamsToUrl,
  interpolateJsonTemplate,
  parseAndValidateHeadersJson,
  validateSafeExternalPanelUrl,
} from '../utils/panelModuleConfig.ts';
import {
  getStoredPanelModulesDocument,
  getStoredPanelSecrets,
} from './panelConfig.ts';

const BRAZIL_OFFSET_MS = 3 * 60 * 60 * 1000;

export const MIX_CATEGORY_DEFINITIONS: Array<{ key: MixCategoryKey; label: string }> = [
  { key: 'pecas', label: 'PEÇAS' },
  { key: 'boutique', label: 'BOUTIQUE' },
  { key: 'acessorios_originais', label: 'ACESSÓRIOS ORIGINAIS' },
  { key: 'acessorios_nao_originais', label: 'ACESSÓRIOS NÃO ORIGINAIS' },
  { key: 'pneus', label: 'PNEUS' },
  { key: 'staff', label: 'STAFF' },
  { key: 'lubrificantes', label: 'LUBRIFICANTES' },
  { key: 'nao_classificado', label: 'NÃO CLASSIFICADO' },
];

export interface MicroWorkRelatorioResponse {
  ok: boolean;
  status: number;
  code?:
    | 'MICROWORK_CONFIG_MISSING'
    | 'MICROWORK_TOKEN_MISSING'
    | 'MICROWORK_AUTH_ERROR'
    | 'MICROWORK_FORBIDDEN'
    | 'MICROWORK_CONFLICT'
    | 'MICROWORK_NETWORK_ERROR'
    | 'MICROWORK_ERROR';
  stage?: 'config' | 'ObterMultiSelect' | 'Dados do Relatório';
  missingVars?: string[];
  partialFilterOptions?: Partial<RelatorioFilterOptions>;
  data?: RelatorioPayload;
  errorMessage?: string;
}

interface StoredMicroWorkConfig {
  endpoint_url?: string;
  schema?: string;
  company_id?: string | number;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function sanitizeMicroWorkCookie(raw?: string | null): string {
  return String(raw || '')
    .replace(/[\r\n]/g, '')
    .trim();
}

function stripHtmlSnippet(raw: string, maxLen = 180): string {
  const cleaned = String(raw || '')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}...` : cleaned;
}

function tryParseMicroWorkJsonResponse(
  rawText: string,
  contentTypeHeader: string | null
): { ok: boolean; parsed?: unknown; isHtml: boolean; contentType: string } {
  const contentType = String(contentTypeHeader || '').trim().toLowerCase();
  const trimmed = rawText.trim();
  const looksHtml =
    contentType.includes('text/html') ||
    contentType.includes('application/xhtml') ||
    /^<!doctype|^<html/i.test(trimmed);

  if (looksHtml) {
    return { ok: false, isHtml: true, contentType: contentType || 'text/html' };
  }
  if (!trimmed) {
    return { ok: true, parsed: [], isHtml: false, contentType: contentType || 'empty' };
  }
  if (
    contentType &&
    !contentType.includes('json') &&
    !contentType.includes('text/plain') &&
    !trimmed.startsWith('{') &&
    !trimmed.startsWith('[')
  ) {
    return { ok: false, isHtml: false, contentType };
  }
  try {
    return {
      ok: true,
      parsed: JSON.parse(trimmed),
      isHtml: false,
      contentType: contentType || 'application/json',
    };
  } catch {
    return { ok: false, isHtml: false, contentType: contentType || 'unknown' };
  }
}

function resolveValidatedDedicatedRelatorioUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('Variável MICROWORK_RELATORIO_API_URL não configurada.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('URL configurada em MICROWORK_RELATORIO_API_URL é inválida.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('MICROWORK_RELATORIO_API_URL deve usar protocolo http ou https.');
  }
  if (!parsed.hostname || !parsed.hostname.includes('.') || isBlockedMicroWorkHost(parsed.hostname)) {
    throw new Error('Host configurado em MICROWORK_RELATORIO_API_URL não permitido.');
  }
  return parsed.toString();
}

function parseNumberBR(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val !== 'string') return 0;
  const trimmed = val.trim();
  if (!trimmed) return 0;

  let cleaned = trimmed.replace(/R\$/gi, '').replace(/%/g, '').replace(/\s+/g, '');
  if (cleaned.includes(',') && cleaned.includes('.')) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes(',')) {
    cleaned = cleaned.replace(',', '.');
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function getMonthBoundsIso(mes: string): { startIso: string; endIso: string } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(mes);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    startIso: `${match[1]}-${match[2]}-01`,
    endIso: `${match[1]}-${match[2]}-${String(lastDay).padStart(2, '0')}`,
  };
}

function enumerateDaysBetweenIso(startIso: string, endIso: string, maxDays = 95): DailyMetricPoint[] {
  if (!isValidIsoDateString(startIso) || !isValidIsoDateString(endIso)) return [];
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);

  let cursorMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  if (cursorMs > endMs) return [];

  const points: DailyMetricPoint[] = [];
  let count = 0;
  while (cursorMs <= endMs && count < maxDays) {
    const dt = new Date(cursorMs);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    points.push({
      dateIso: `${y}-${m}-${d}`,
      label: `${d}/${m}`,
      faturamento: 0,
      passagens: 0,
    });
    cursorMs += 24 * 60 * 60 * 1000;
    count += 1;
  }
  return points;
}

function classifyMixCategory(rawCategory: string, productName = ''): MixCategoryKey {
  const text = normalizeForSearch(`${rawCategory} ${productName}`);
  if (!text) return 'nao_classificado';

  if (text.includes('nao original') || text.includes('paralel') || text.includes('alternativ')) {
    return 'acessorios_nao_originais';
  }
  if (text.includes('acessorio')) {
    return 'acessorios_originais';
  }
  if (text.includes('boutique') || text.includes('vestuario') || text.includes('capacete') || text.includes('camisa') || text.includes('jaqueta') || text.includes('luva')) {
    return 'boutique';
  }
  if (text.includes('pneu') || text.includes('camara de ar')) {
    return 'pneus';
  }
  if (text.includes('staff') || text.includes('consumo interno')) {
    return 'staff';
  }
  if (
    text.includes('lubrificante') ||
    text.includes('oleo') ||
    text.includes('fluido') ||
    text.includes('graxa') ||
    text.includes('aditivo')
  ) {
    return 'lubrificantes';
  }
  if (text.includes('peca') || text.includes('genuin') || text.includes('reposicao')) {
    return 'pecas';
  }
  return 'nao_classificado';
}

function normalizeFilterText(val: unknown, fallback = 'TODOS'): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim().slice(0, 120);
  return trimmed || fallback;
}

function isPreAggregatedReportPayload(payload: unknown): payload is Record<string, unknown> {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  const obj = payload as Record<string, unknown>;
  return Boolean(
    pickField(obj, [
      'summary',
      'vendasGerais',
      'vendas_gerais',
      'mixMercadorias',
      'mix_mercadorias',
      'rentabilidadePecas',
      'rentabilidade_pecas',
    ])
  );
}

function normalizePreAggregatedPayload(
  obj: Record<string, unknown>,
  periodStart: string,
  periodEnd: string,
  extraPeopleMap?: Map<string, ExtraPersonLookupEntry>,
  consultoresCatalog?: ConsultorPublicEntry[]
): RelatorioPayload {
  const summarySource = (pickField(obj, ['summary', 'resumo', 'cards']) as Record<string, unknown>) || obj;
  const vendasGerais = roundMoney(parseNumberBR(pickField(summarySource, ['vendasGerais', 'vendas_gerais', 'totalVendas'])));
  const vendasMaoDeObra = roundMoney(
    parseNumberBR(pickField(summarySource, ['vendasMaoDeObra', 'vendas_mao_de_obra', 'maoDeObra']))
  );
  const vendasMercadorias = roundMoney(
    parseNumberBR(pickField(summarySource, ['vendasMercadorias', 'vendas_mercadorias', 'mercadorias']))
  );
  const passagens = Math.round(parseNumberBR(pickField(summarySource, ['passagens', 'qtdPassagens'])));
  const ticketRaw = parseNumberBR(pickField(summarySource, ['ticketPorPassagem', 'ticket_por_passagem', 'ticketMedio']));
  const ticketPorPassagem = roundMoney(ticketRaw > 0 ? ticketRaw : passagens > 0 ? vendasGerais / passagens : 0);
  const revisoes = roundMoney(parseNumberBR(pickField(summarySource, ['revisoes', 'receitaRevisoes'])));

  const mixRaw = pickField(obj, ['mixMercadorias', 'mix_mercadorias', 'mix']);
  const mixByKey = new Map<MixCategoryKey, { valor: number; unidades: number }>();
  for (const def of MIX_CATEGORY_DEFINITIONS) {
    mixByKey.set(def.key, { valor: 0, unidades: 0 });
  }
  if (Array.isArray(mixRaw)) {
    for (const entry of mixRaw) {
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      const keyRaw = pickString(rec, ['key', 'categoria', 'label', 'nome']);
      const matchedDef =
        MIX_CATEGORY_DEFINITIONS.find(
          (d) => d.key === keyRaw || normalizeForSearch(d.label) === normalizeForSearch(keyRaw)
        ) || null;
      const resolvedKey = matchedDef ? matchedDef.key : classifyMixCategory(keyRaw);
      const curr = mixByKey.get(resolvedKey)!;
      curr.valor = roundMoney(curr.valor + parseNumberBR(pickField(rec, ['valor', 'faturamento', 'total'])));
      curr.unidades += Math.round(parseNumberBR(pickField(rec, ['unidades', 'quantidade', 'qtd'])));
    }
  } else if (mixRaw && typeof mixRaw === 'object') {
    for (const [k, v] of Object.entries(mixRaw as Record<string, unknown>)) {
      if (!v || typeof v !== 'object') continue;
      const rec = v as Record<string, unknown>;
      const resolvedKey =
        MIX_CATEGORY_DEFINITIONS.find(
          (d) => d.key === k || normalizeForSearch(d.label) === normalizeForSearch(k)
        )?.key || classifyMixCategory(k);
      const curr = mixByKey.get(resolvedKey)!;
      curr.valor = roundMoney(curr.valor + parseNumberBR(pickField(rec, ['valor', 'faturamento', 'total'])));
      curr.unidades += Math.round(parseNumberBR(pickField(rec, ['unidades', 'quantidade', 'qtd'])));
    }
  }

  const mixMercadorias: MixMercadoriaItem[] = MIX_CATEGORY_DEFINITIONS.map((def) => ({
    key: def.key,
    label: def.label,
    valor: mixByKey.get(def.key)!.valor,
    unidades: mixByKey.get(def.key)!.unidades,
  }));

  const serieRaw = pickField(obj, ['serieDiaria', 'serie_diaria', 'faturamentoPorDia', 'diario']);
  const dailyMap = new Map<string, DailyMetricPoint>();
  for (const pt of enumerateDaysBetweenIso(periodStart, periodEnd)) {
    dailyMap.set(pt.dateIso, pt);
  }
  if (Array.isArray(serieRaw)) {
    for (const item of serieRaw) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const rawDate = pickString(rec, ['dateIso', 'date', 'data', 'dia']);
      const dateIso = extractDateIsoBahia(rawDate) || rawDate;
      if (!dateIso) continue;
      const [, m, d] = dateIso.split('-');
      const label = m && d ? `${d}/${m}` : pickString(rec, ['label']) || dateIso;
      dailyMap.set(dateIso, {
        dateIso,
        label,
        faturamento: roundMoney(parseNumberBR(pickField(rec, ['faturamento', 'valor', 'vendas']))),
        passagens: Math.round(parseNumberBR(pickField(rec, ['passagens', 'quantidade']))),
      });
    }
  }

  const mapPerformance = (rawList: unknown, kind: 'consultor' | 'tecnico'): PerformancePersonRow[] => {
    if (!Array.isArray(rawList)) return [];
    return rawList
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map((rec) => {
        const rawName = pickString(rec, ['nome', 'consultor', 'tecnico']) || '—';
        const resolvedName =
          kind === 'consultor'
            ? resolveConsultorInfo(rawName, extraPeopleMap).name
            : resolveTecnicoInfo(rawName, extraPeopleMap).name;
        return {
          nome: resolvedName || '—',
          passagens: Math.round(parseNumberBR(pickField(rec, ['passagens', 'qtd']))),
          vendas: roundMoney(parseNumberBR(pickField(rec, ['vendas', 'total']))),
          maoDeObra: roundMoney(parseNumberBR(pickField(rec, ['maoDeObra', 'mao_de_obra', 'servicos']))),
          mercadorias: roundMoney(parseNumberBR(pickField(rec, ['mercadorias', 'pecas']))),
        };
      })
      .filter((row) => kind === 'consultor' || row.nome === '—' || isAllowedTecnico(row.nome))
      .sort((a, b) => b.vendas - a.vendas);
  };

  const rawTop = pickField(obj, ['topProdutos', 'top_produtos', 'produtos']);
  const topProdutos: TopProdutoRow[] = Array.isArray(rawTop)
    ? rawTop
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
        .map((rec) => ({
          produto: pickString(rec, ['produto', 'descricao', 'nome']) || 'Produto não informado',
          categoria: pickString(rec, ['categoria', 'grupo']) || 'NÃO CLASSIFICADO',
          quantidade: Math.round(parseNumberBR(pickField(rec, ['quantidade', 'qtd', 'unidades']))),
          faturamento: roundMoney(parseNumberBR(pickField(rec, ['faturamento', 'valor', 'total']))),
        }))
        .sort((a, b) => b.faturamento - a.faturamento)
    : [];

  const rentSource =
    (pickField(obj, ['rentabilidadePecas', 'rentabilidade_pecas']) as Record<string, unknown>) || obj;
  const faturamentoPecas = roundMoney(
    parseNumberBR(pickField(rentSource, ['faturamentoPecas', 'faturamento_pecas']))
  );
  const cmvPecas = roundMoney(parseNumberBR(pickField(rentSource, ['cmvPecas', 'cmv_pecas', 'cmv'])));
  const lucroPecas = roundMoney(
    parseNumberBR(pickField(rentSource, ['lucroPecas', 'lucro_pecas', 'lucro']))
  );
  const rentabilidadeRaw = parseNumberBR(
    pickField(rentSource, ['rentabilidadePercent', 'rentabilidade_percent', 'rentabilidade'])
  );
  const rentabilidadePercent =
    rentabilidadeRaw > 0
      ? roundMoney(rentabilidadeRaw)
      : faturamentoPecas > 0
        ? roundMoney((lucroPecas / faturamentoPecas) * 100)
        : 0;

  const optsSource = (pickField(obj, ['filterOptions', 'filtros']) as Record<string, unknown>) || {};
  const toStringArr = (v: unknown): string[] =>
    Array.isArray(v) ? v.map((x) => String(x || '').trim()).filter(Boolean) : [];

  const performanceConsultor = mapPerformance(
    pickField(obj, ['performanceConsultor', 'performance_consultor', 'consultores']),
    'consultor'
  );
  const performanceTecnico = mapPerformance(
    pickField(obj, ['performanceTecnico', 'performance_tecnico', 'tecnicos']),
    'tecnico'
  );

  const mergedConsultores = Array.from(
    new Set([
      ...CONSULTOR_CATALOG.map((c) => c.nome),
      ...(consultoresCatalog || []).map((c) => c.nome),
      ...toStringArr(optsSource.consultores).map((c) => resolveConsultorInfo(c, extraPeopleMap).name),
      ...performanceConsultor.map((c) => c.nome),
    ])
  )
    .filter((n) => n && n !== '—')
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));

  const mergedTecnicos = Array.from(
    new Set([
      ...ALLOWED_TECNICO_NAMES,
      ...toStringArr(optsSource.tecnicos).map((t) => resolveTecnicoInfo(t, extraPeopleMap).name),
      ...performanceTecnico.map((t) => t.nome),
    ])
  )
    .filter((n) => n && n !== '—' && isAllowedTecnico(n))
    .sort((a, b) => a.localeCompare(b, 'pt-BR'));

  return {
    summary: {
      vendasGerais,
      vendasMaoDeObra,
      vendasMercadorias,
      passagens,
      ticketPorPassagem,
      revisoes,
    },
    mixMercadorias,
    serieDiaria: Array.from(dailyMap.values()).sort((a, b) => a.dateIso.localeCompare(b.dateIso)),
    performanceConsultor,
    performanceTecnico,
    topProdutos,
    rentabilidadePecas: {
      faturamentoPecas,
      cmvPecas,
      lucroPecas,
      rentabilidadePercent,
    },
    filterOptions: {
      consultores: mergedConsultores,
      tecnicos: mergedTecnicos,
      tiposOs: toStringArr(optsSource.tiposOs),
    },
    lastUpdatedAt: new Date().toISOString(),
    periodStart,
    periodEnd,
  };
}

function aggregateOrdersToRelatorio(
  rawRows: unknown[],
  filters: {
    dataInicial: string;
    dataFinal: string;
    consultor: string;
    tecnico: string;
    tipoOs: string;
  },
  extraPeopleMap?: Map<string, ExtraPersonLookupEntry>,
  consultoresCatalog?: ConsultorPublicEntry[]
): RelatorioPayload {
  const consultoresSet = new Set<string>([
    ...CONSULTOR_CATALOG.map((c) => c.nome),
    ...(consultoresCatalog || []).map((c) => c.nome).filter((n) => n && n !== '—'),
  ]);
  const tecnicosSet = new Set<string>(ALLOWED_TECNICO_NAMES);
  const tiposOsSet = new Set<string>();

  const rows = rawRows.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'));

  for (const row of rows) {
    const cDetails = extractConsultorDetailsFromRow(row, 0, extraPeopleMap);
    if (cDetails.name && cDetails.name !== '—') consultoresSet.add(cDetails.name);
    const tDetails = extractTecnicoDetailsFromRow(row, 0, extraPeopleMap);
    if (tDetails.name && tDetails.name !== '—' && isAllowedTecnico(tDetails.name, tDetails.id)) {
      tecnicosSet.add(tDetails.name);
    }
    const tp = pickString(row, ['TipoOS', 'DescricaoTipoOS', 'OSTipo', 'Tipo', 'tipo_os']);
    if (tp && tp !== '—') tiposOsSet.add(tp);
  }

  const hasConsultorFilter = normalizeForSearch(filters.consultor) !== 'todos' && Boolean(filters.consultor.trim());
  const hasTecnicoFilter = normalizeForSearch(filters.tecnico) !== 'todos' && Boolean(filters.tecnico.trim());
  const tipoOsNorm = filters.tipoOs !== 'TODOS' ? normalizeForSearch(filters.tipoOs) : '';

  const filteredRows = rows.filter((row) => {
    const rawDate = pickString(row, [
      'DataFechamento',
      'DataFaturamento',
      'DataEmissao',
      'DataPrevisaoEntrega',
      'PrevisaoEntrega',
      'DataAbertura',
      'DataOS',
      'data_referencia',
    ]);
    const rowDateIso = extractDateIsoBahia(rawDate);
    if (rowDateIso && (rowDateIso < filters.dataInicial || rowDateIso > filters.dataFinal)) {
      return false;
    }

    if (hasConsultorFilter) {
      const cDetails = extractConsultorDetailsFromRow(row, 0, extraPeopleMap);
      if (
        !matchesConsultorFilter(
          cDetails.name,
          filters.consultor,
          cDetails.id,
          cDetails.cpf,
          extraPeopleMap
        )
      ) {
        return false;
      }
    }
    if (hasTecnicoFilter) {
      const tDetails = extractTecnicoDetailsFromRow(row, 0, extraPeopleMap);
      if (!matchesTecnicoFilter(tDetails.name, filters.tecnico, tDetails.id)) {
        return false;
      }
    }
    if (tipoOsNorm) {
      const tp = normalizeForSearch(
        pickString(row, ['TipoOS', 'DescricaoTipoOS', 'OSTipo', 'Tipo', 'tipo_os'])
      );
      if (tp !== tipoOsNorm) return false;
    }

    return true;
  });

  let vendasGerais = 0;
  let vendasMaoDeObra = 0;
  let vendasMercadorias = 0;
  let revisoes = 0;
  let explicitPassagensSum = 0;
  const distinctOsIds = new Set<string>();

  const mixAccumulator = new Map<MixCategoryKey, { valor: number; unidades: number }>();
  for (const def of MIX_CATEGORY_DEFINITIONS) {
    mixAccumulator.set(def.key, { valor: 0, unidades: 0 });
  }

  const dailyMap = new Map<string, DailyMetricPoint>();
  for (const pt of enumerateDaysBetweenIso(filters.dataInicial, filters.dataFinal)) {
    dailyMap.set(pt.dateIso, pt);
  }

  const consultorStats = new Map<string, PerformancePersonRow>();
  const tecnicoStats = new Map<string, PerformancePersonRow>();
  const productStats = new Map<string, TopProdutoRow>();

  let faturamentoPecas = 0;
  let cmvPecas = 0;
  let lucroPecasExplicito = 0;
  let hasExplicitLucroPecas = false;

  const ensurePersonRow = (map: Map<string, PerformancePersonRow>, name: string): PerformancePersonRow => {
    const key = name || '—';
    let entry = map.get(key);
    if (!entry) {
      entry = { nome: key, passagens: 0, vendas: 0, maoDeObra: 0, mercadorias: 0 };
      map.set(key, entry);
    }
    return entry;
  };

  for (let idx = 0; idx < filteredRows.length; idx += 1) {
    const row = filteredRows[idx];
    const osNum =
      pickString(row, ['NumeroOS', 'numero_os', 'OS', 'IdOS']) || `row-${idx}`;
    const isNewOs = !distinctOsIds.has(osNum);
    distinctOsIds.add(osNum);

    const rowPassagens = parseNumberBR(pickField(row, ['Passagens', 'QtdPassagens', 'QuantidadePassagens']));
    if (rowPassagens > 0) explicitPassagensSum += Math.round(rowPassagens);

    const maoDeObra = parseNumberBR(
      pickField(row, [
        'ValorMaoDeObra',
        'MaoDeObra',
        'ValorServico',
        'ValorServicos',
        'TotalServico',
        'TotalServicos',
        'ValorMO',
        'mao_de_obra',
      ])
    );
    const mercadorias = parseNumberBR(
      pickField(row, [
        'ValorMercadoria',
        'ValorMercadorias',
        'TotalMercadoria',
        'TotalMercadorias',
        'ValorPeca',
        'ValorPecas',
        'TotalPecas',
        'ValorProdutos',
        'mercadorias',
      ])
    );
    const totalExplicit = parseNumberBR(
      pickField(row, [
        'ValorTotal',
        'TotalOS',
        'ValorLiquido',
        'ValorTotalOS',
        'TotalGeral',
        'ValorVenda',
        'Faturamento',
        'vendas',
      ])
    );
    const totalRow = totalExplicit > 0 ? totalExplicit : maoDeObra + mercadorias;

    vendasGerais += totalRow;
    vendasMaoDeObra += maoDeObra;
    vendasMercadorias += mercadorias;

    const tipoOs = pickString(row, ['TipoOS', 'DescricaoTipoOS', 'OSTipo', 'Tipo', 'tipo_os']);
    const valorRevisaoExplicit = parseNumberBR(
      pickField(row, ['ValorRevisao', 'ReceitaRevisao', 'TotalRevisao'])
    );
    if (valorRevisaoExplicit > 0) {
      revisoes += valorRevisaoExplicit;
    } else if (normalizeForSearch(tipoOs).includes('revis')) {
      revisoes += totalRow > 0 ? totalRow : maoDeObra;
    }

    const rawDate = pickString(row, [
      'DataFechamento',
      'DataFaturamento',
      'DataEmissao',
      'DataPrevisaoEntrega',
      'PrevisaoEntrega',
      'DataAbertura',
      'DataOS',
      'data_referencia',
    ]);
    const dateIso = extractDateIsoBahia(rawDate);
    if (dateIso) {
      let point = dailyMap.get(dateIso);
      if (!point) {
        const [, m, d] = dateIso.split('-');
        point = { dateIso, label: m && d ? `${d}/${m}` : dateIso, faturamento: 0, passagens: 0 };
        dailyMap.set(dateIso, point);
      }
      point.faturamento = roundMoney(point.faturamento + totalRow);
      if (isNewOs) {
        point.passagens += rowPassagens > 0 ? Math.round(rowPassagens) : 1;
      }
    }

    const consultorName = extractConsultorDetailsFromRow(row, 0, extraPeopleMap).name || '—';
    const cStat = ensurePersonRow(consultorStats, consultorName);
    if (isNewOs) cStat.passagens += rowPassagens > 0 ? Math.round(rowPassagens) : 1;
    cStat.vendas = roundMoney(cStat.vendas + totalRow);
    cStat.maoDeObra = roundMoney(cStat.maoDeObra + maoDeObra);
    cStat.mercadorias = roundMoney(cStat.mercadorias + mercadorias);

    const tecnicoName = extractTecnicoDetailsFromRow(row, 0, extraPeopleMap).name || '—';
    const tStat = ensurePersonRow(tecnicoStats, tecnicoName);
    if (isNewOs) tStat.passagens += rowPassagens > 0 ? Math.round(rowPassagens) : 1;
    tStat.vendas = roundMoney(tStat.vendas + totalRow);
    tStat.maoDeObra = roundMoney(tStat.maoDeObra + maoDeObra);
    tStat.mercadorias = roundMoney(tStat.mercadorias + mercadorias);

    // Item-level breakdown (if present inside Mercadorias / Pecas / Itens / Produtos)
    const nestedItems = pickField(row, ['Mercadorias', 'Pecas', 'Itens', 'Produtos']);
    if (Array.isArray(nestedItems) && nestedItems.length > 0) {
      for (const rawItem of nestedItems) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const item = rawItem as Record<string, unknown>;
        const prodName =
          pickString(item, ['Descricao', 'Mercadoria', 'Produto', 'Nome', 'DescricaoMercadoria']) ||
          pickString(item, ['CodigoMercadoria', 'Codigo']) ||
          'Item sem descrição';
        const catName = pickString(item, [
          'Categoria',
          'GrupoMercadoria',
          'Grupo',
          'Subgrupo',
          'Familia',
          'Classificacao',
          'TipoMercadoria',
        ]);
        const catKey = classifyMixCategory(catName, prodName);
        const catDef = MIX_CATEGORY_DEFINITIONS.find((d) => d.key === catKey)!;

        const qty = Math.max(1, Math.round(parseNumberBR(pickField(item, ['Quantidade', 'Qtd', 'Qtde']))));
        const val = parseNumberBR(
          pickField(item, ['ValorTotal', 'ValorLiquido', 'ValorVenda', 'Total', 'Valor'])
        );

        const mixBucket = mixAccumulator.get(catKey)!;
        mixBucket.valor = roundMoney(mixBucket.valor + val);
        mixBucket.unidades += qty;

        const prodKey = `${prodName}::${catDef.label}`;
        const existingProd = productStats.get(prodKey);
        if (existingProd) {
          existingProd.quantidade += qty;
          existingProd.faturamento = roundMoney(existingProd.faturamento + val);
        } else {
          productStats.set(prodKey, {
            produto: prodName,
            categoria: catDef.label,
            quantidade: qty,
            faturamento: roundMoney(val),
          });
        }

        if (catKey === 'pecas') {
          faturamentoPecas += val;
          cmvPecas += parseNumberBR(
            pickField(item, ['CMV', 'CustoMedio', 'CustoMedioContabil', 'ValorCusto', 'CustoTotal'])
          );
          const itemLucro = pickField(item, ['Lucro', 'ValorLucro', 'LucroBruto']);
          if (itemLucro !== undefined) {
            hasExplicitLucroPecas = true;
            lucroPecasExplicito += parseNumberBR(itemLucro);
          }
        }
      }
    } else if (mercadorias > 0) {
      const catHint = pickString(row, [
        'CategoriaMercadoria',
        'GrupoMercadoria',
        'Categoria',
        'Subgrupo',
      ]);
      const catKey = catHint ? classifyMixCategory(catHint) : 'pecas';
      const mixBucket = mixAccumulator.get(catKey)!;
      const itemQty = Math.max(
        1,
        Math.round(parseNumberBR(pickField(row, ['QtdMercadorias', 'QuantidadePecas', 'QtdPecas'])))
      );
      mixBucket.valor = roundMoney(mixBucket.valor + mercadorias);
      mixBucket.unidades += itemQty;

      if (catKey === 'pecas') {
        faturamentoPecas += mercadorias;
        cmvPecas += parseNumberBR(
          pickField(row, ['CMVPecas', 'CMV', 'CustoMedio', 'CustoMedioContabil', 'ValorCustoPecas', 'CustoPecas'])
        );
        const rowLucro = pickField(row, ['LucroPecas', 'Lucro', 'ValorLucroPecas', 'ValorLucro']);
        if (rowLucro !== undefined) {
          hasExplicitLucroPecas = true;
          lucroPecasExplicito += parseNumberBR(rowLucro);
        }
      }
    }
  }

  const passagens = explicitPassagensSum > 0 ? explicitPassagensSum : distinctOsIds.size;
  const vendasGeraisRounded = roundMoney(vendasGerais);
  const ticketPorPassagem = passagens > 0 ? roundMoney(vendasGeraisRounded / passagens) : 0;

  const faturamentoPecasRounded = roundMoney(faturamentoPecas);
  const cmvPecasRounded = roundMoney(cmvPecas);
  const lucroPecasRounded = hasExplicitLucroPecas
    ? roundMoney(lucroPecasExplicito)
    : roundMoney(Math.max(0, faturamentoPecasRounded - cmvPecasRounded));
  const rentabilidadePercent =
    faturamentoPecasRounded > 0
      ? roundMoney((lucroPecasRounded / faturamentoPecasRounded) * 100)
      : 0;

  const rentabilidadePecas: RentabilidadePecas = {
    faturamentoPecas: faturamentoPecasRounded,
    cmvPecas: cmvPecasRounded,
    lucroPecas: lucroPecasRounded,
    rentabilidadePercent,
  };

  const mixMercadorias: MixMercadoriaItem[] = MIX_CATEGORY_DEFINITIONS.map((def) => ({
    key: def.key,
    label: def.label,
    valor: mixAccumulator.get(def.key)!.valor,
    unidades: mixAccumulator.get(def.key)!.unidades,
  }));

  const filterOptions: RelatorioFilterOptions = {
    consultores: Array.from(consultoresSet).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    tecnicos: Array.from(tecnicosSet).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    tiposOs: Array.from(tiposOsSet).sort((a, b) => a.localeCompare(b, 'pt-BR')),
  };

  return {
    summary: {
      vendasGerais: vendasGeraisRounded,
      vendasMaoDeObra: roundMoney(vendasMaoDeObra),
      vendasMercadorias: roundMoney(vendasMercadorias),
      passagens,
      ticketPorPassagem,
      revisoes: roundMoney(revisoes),
    },
    mixMercadorias,
    serieDiaria: Array.from(dailyMap.values()).sort((a, b) => a.dateIso.localeCompare(b.dateIso)),
    performanceConsultor: Array.from(consultorStats.values()).sort((a, b) => b.vendas - a.vendas),
    performanceTecnico: Array.from(tecnicoStats.values()).sort((a, b) => b.vendas - a.vendas),
    topProdutos: Array.from(productStats.values())
      .sort((a, b) => b.faturamento - a.faturamento)
      .slice(0, 20),
    rentabilidadePecas,
    filterOptions,
    lastUpdatedAt: new Date().toISOString(),
    periodStart: filters.dataInicial,
    periodEnd: filters.dataFinal,
  };
}

const inFlightRelatorioRequests = new Map<string, Promise<MicroWorkRelatorioResponse>>();

export async function fetchMicroWorkRelatorio(params?: {
  mes?: unknown;
  dataInicial?: unknown;
  dataFinal?: unknown;
  consultor?: unknown;
  tecnico?: unknown;
  tipoOs?: unknown;
}): Promise<MicroWorkRelatorioResponse> {
  const todayIso = getTodayBahiaIsoDate();
  const currentMonth = todayIso.slice(0, 7);

  const rawMes = typeof params?.mes === 'string' ? params.mes.trim() : '';
  const mes =
    rawMes === 'ALL' || /^\d{4}-\d{2}$/.test(rawMes) ? rawMes : currentMonth;

  const monthBounds = mes !== 'ALL' ? getMonthBoundsIso(mes) : null;
  const defaultStart = monthBounds ? monthBounds.startIso : `${currentMonth}-01`;
  const defaultEnd = monthBounds ? monthBounds.endIso : todayIso;

  const rawDataInicial = typeof params?.dataInicial === 'string' ? params.dataInicial.trim() : '';
  const rawDataFinal = typeof params?.dataFinal === 'string' ? params.dataFinal.trim() : '';

  if (rawDataInicial && !isValidIsoDateString(rawDataInicial)) {
    return {
      ok: false,
      status: 400,
      code: 'MICROWORK_ERROR',
      errorMessage: 'Data inicial inválida. Utilize o formato AAAA-MM-DD.',
    };
  }
  if (rawDataFinal && !isValidIsoDateString(rawDataFinal)) {
    return {
      ok: false,
      status: 400,
      code: 'MICROWORK_ERROR',
      errorMessage: 'Data final inválida. Utilize o formato AAAA-MM-DD.',
    };
  }

  let dataInicial = rawDataInicial || defaultStart;
  let dataFinal = rawDataFinal || defaultEnd;
  if (dataInicial > dataFinal) {
    const tmp = dataInicial;
    dataInicial = dataFinal;
    dataFinal = tmp;
  }

  const consultor = normalizeFilterText(params?.consultor, 'TODOS');
  const tecnico = normalizeFilterText(params?.tecnico, 'TODOS');
  const tipoOs = normalizeFilterText(params?.tipoOs, 'TODOS');

  const cacheKey = JSON.stringify({ mes, dataInicial, dataFinal, consultor, tecnico, tipoOs });
  const existing = inFlightRelatorioRequests.get(cacheKey);
  if (existing) {
    return existing;
  }

  const run = (async (): Promise<MicroWorkRelatorioResponse> => {
    try {
      await ensureDatabaseSeeded();
      const [row, panelDoc, panelSecrets] = await Promise.all([
        getIntegrationRow('microwork'),
        getStoredPanelModulesDocument(),
        getStoredPanelSecrets(),
      ]);

      if (panelDoc.customized && !panelDoc.relatorio.enabled) {
        return {
          ok: false,
          status: 403,
          code: 'MICROWORK_FORBIDDEN',
          stage: 'config',
          errorMessage: 'O módulo Relatório está desativado nas configurações do Gestor.',
        };
      }

      const config = safeJsonParse<StoredMicroWorkConfig>(row?.configJson, {
        endpoint_url: DEFAULT_MICROWORK_BASE_URL,
        schema: DEFAULT_MICROWORK_SCHEMA,
        company_id: DEFAULT_MICROWORK_COMPANY_ID,
      });

      let baseUrl = DEFAULT_MICROWORK_BASE_URL;
      try {
        baseUrl = normalizeMicroWorkBaseUrl(
          (panelDoc.customized ? panelDoc.box.base_url : '') ||
            process.env.MICROWORK_BASE_URL?.trim() ||
            config.endpoint_url
        );
      } catch (urlErr) {
        const msg = urlErr instanceof Error ? urlErr.message : 'URL base MicroWork inválida.';
        console.error(`[RELATORIO SYNC] Etapa config falhou: ${msg}`);
        return {
          ok: false,
          status: 400,
          code: 'MICROWORK_CONFIG_MISSING',
          stage: 'config',
          errorMessage: msg,
        };
      }

      const envSchema = process.env.MICROWORK_SCHEMA?.trim() || '';
      const rawSchema =
        (panelDoc.customized ? panelDoc.box.schema : '') || envSchema || config.schema?.trim() || '';
      const schema = normalizeMicroWorkSchema(rawSchema);
      const companyIdStr = normalizeMicroWorkCompanyId(
        (panelDoc.customized ? panelDoc.box.company_id : '') ||
          process.env.MICROWORK_COMPANY_ID?.trim() ||
          config.company_id
      );
      const companyIdNum = Number.parseInt(companyIdStr, 10) || 3;

      const envToken = normalizeBearerToken(process.env.MICROWORK_TOKEN || '');
      const dbToken = normalizeBearerToken(row?.secretValue || '');
      const baseToken = dbToken || envToken;
      const token = getEffectiveMicroWorkToken(row?.secretValue);
      const cookie = sanitizeMicroWorkCookie(
        panelSecrets.cookie || process.env.MICROWORK_COOKIE
      );
      const dedicatedRelatorioRaw =
        (panelDoc.customized ? panelDoc.relatorio.api_url : '') ||
        process.env.MICROWORK_RELATORIO_API_URL?.trim() ||
        panelDoc.relatorio.api_url ||
        '';

      // Validação antecipada (sem disparar requisições externas antes da URL estar validada)
      const missingVars: string[] = [];
      if (!dedicatedRelatorioRaw) missingVars.push('MICROWORK_RELATORIO_API_URL');
      if (!rawSchema) missingVars.push('MICROWORK_SCHEMA');
      if (!token && !cookie) missingVars.push('MICROWORK_TOKEN / COOKIE');

      if (!dedicatedRelatorioRaw || !rawSchema || (!token && !cookie)) {
        const msg = !dedicatedRelatorioRaw
          ? 'URL da API do Relatório não configurada (configure em Gestor → BOX & Relatório ou nas variáveis de ambiente).'
          : `Configuração do MicroWork incompleta no servidor. Campos ausentes: ${missingVars.join(', ')}.`;
        console.warn(`[RELATORIO SYNC] Etapa config falhou (HTTP 400): ${msg}`);
        return {
          ok: false,
          status: 400,
          code: 'MICROWORK_CONFIG_MISSING',
          stage: 'config',
          missingVars,
          errorMessage: msg,
        };
      }

      const urlCheck = validateSafeExternalPanelUrl(dedicatedRelatorioRaw, {
        allowEmpty: false,
        fieldLabel: 'URL da API do Relatório',
      });
      if (!urlCheck.ok) {
        console.error(`[RELATORIO SYNC] Etapa config URL inválida: ${urlCheck.error}`);
        return {
          ok: false,
          status: 400,
          code: 'MICROWORK_CONFIG_MISSING',
          stage: 'config',
          errorMessage: urlCheck.error,
        };
      }
      const baseTargetUrl = urlCheck.value;
      const relMethod = panelDoc.customized ? panelDoc.relatorio.method : 'POST';
      const relTimeoutMs = panelDoc.customized ? panelDoc.relatorio.timeout_ms : 30000;
      const relHeadersCheck = panelDoc.customized
        ? parseAndValidateHeadersJson(panelDoc.relatorio.headers_json, 'Cabeçalhos JSON do Relatório')
        : null;
      const customRelHeaders = relHeadersCheck?.ok ? relHeadersCheck.headers : {};

      const startRange = buildBrazilDayRangeIso(dataInicial);
      const endRange = buildBrazilDayRangeIso(dataFinal);
      const buildRelatorioHeaders = (bearerToken: string): Record<string, string> => {
        const h: Record<string, string> = {
          Accept: 'application/json, text/plain, */*',
          ...(relMethod === 'POST' ? { 'Content-Type': 'application/json; charset=UTF-8' } : {}),
          Origin: 'https://microworkcloud.com.br',
          Referer: 'https://microworkcloud.com.br/cloud/',
          'x-schema': schema,
          ...customRelHeaders,
        };
        if (bearerToken) h.Authorization = `Bearer ${bearerToken}`;
        if (cookie) h.Cookie = cookie;
        return h;
      };

      const defaultBodyPayload = {
        mes,
        dataInicial,
        dataFinal,
        consultor: consultor === 'TODOS' ? null : consultor,
        tecnico: tecnico === 'TODOS' ? null : tecnico,
        tipoOs: tipoOs === 'TODOS' ? null : tipoOs,
        IdEmpresa: companyIdNum,
        PeriodoInicial: startRange.periodoInicial,
        PeriodoFinal: endRange.periodoFinal,
      };

      let bodyPayload: unknown = defaultBodyPayload;
      if (panelDoc.customized && panelDoc.relatorio.body_json.trim()) {
        try {
          bodyPayload = interpolateJsonTemplate(panelDoc.relatorio.body_json, {
            mes,
            dataInicial,
            dataFinal,
            consultor: consultor === 'TODOS' ? null : consultor,
            tecnico: tecnico === 'TODOS' ? null : tecnico,
            tipoOs: tipoOs === 'TODOS' ? null : tipoOs,
            idEmpresa: companyIdNum,
            periodoInicial: startRange.periodoInicial,
            periodoFinal: endRange.periodoFinal,
          });
        } catch {
          bodyPayload = defaultBodyPayload;
        }
      }

      const targetUrl =
        relMethod === 'GET' ? appendJsonParamsToUrl(baseTargetUrl, bodyPayload) : baseTargetUrl;
      const serializedBody = relMethod === 'POST' ? JSON.stringify(bodyPayload) : undefined;

      const executeDedicatedRelatorioCall = async (overrideToken?: string) => {
        const queued = await executeQueuedMicroWorkRequest({
          url: targetUrl,
          method: relMethod,
          timeoutMs: relTimeoutMs,
          dbSecretValue: row?.secretValue,
          baseToken,
          logContext: 'relatorio-sync',
          ...(serializedBody !== undefined ? { body: serializedBody } : {}),
          buildHeaders: (effectiveToken) =>
            buildRelatorioHeaders(
              overrideToken !== undefined ? overrideToken : effectiveToken || token
            ),
        });
        return {
          resp: queued.resp,
          rawText: queued.rawText,
          contentType: queued.resp.headers.get('content-type'),
        };
      };

      let resp: globalThis.Response;
      let rawText: string;
      let contentType: string | null;
      try {
        const callResult = await executeDedicatedRelatorioCall();
        resp = callResult.resp;
        rawText = callResult.rawText;
        contentType = callResult.contentType;

        if (resp.status === 401 || resp.status === 403) {
          const failedTok = getEffectiveMicroWorkToken(row?.secretValue) || token;
          const recovery = await attemptMicroWorkAuthRecovery({
            baseUrl,
            schema,
            failedToken: failedTok,
            dbSecretValue: row?.secretValue,
            cookie,
            baseToken,
          });
          if (recovery.recovered) {
            const retryCall = await executeDedicatedRelatorioCall(
              recovery.useCookieOnly ? '' : recovery.token
            );
            resp = retryCall.resp;
            rawText = retryCall.rawText;
            contentType = retryCall.contentType;
          }
        }
      } catch (err) {
        const isTimeout = err instanceof Error && err.name === 'AbortError';
        const msg = isTimeout
          ? 'Tempo limite excedido ao consultar o relatório da oficina no MicroWork.'
          : err instanceof Error
            ? err.message
            : 'Erro de rede ao conectar com o MicroWork.';
        console.error(
          `[RELATORIO SYNC] Etapa Dados do Relatório falhou · URL=${targetUrl} · erro=${msg}`
        );
        return {
          ok: false,
          status: isTimeout ? 504 : 502,
          code: 'MICROWORK_NETWORK_ERROR',
          stage: 'Dados do Relatório',
          errorMessage: `Etapa "Dados do Relatório": ${msg}`,
        };
      }

      const jsonCheck = tryParseMicroWorkJsonResponse(rawText, contentType);
      const snippet = stripHtmlSnippet(rawText, 200);

      if (!resp.ok) {
        const authHint =
          resp.status === 401
            ? 'sessão/token do MicroWork expirado ou inválido'
            : resp.status === 403
              ? 'acesso restrito pelo MicroWork para este schema/empresa'
              : resp.status === 404
                ? 'endpoint não encontrado'
                : '';
        const statusLabel = `HTTP ${resp.status}${
          authHint ? ` (${authHint})` : resp.statusText ? ` (${resp.statusText})` : ''
        }`;
        const code: MicroWorkRelatorioResponse['code'] =
          resp.status === 401
            ? 'MICROWORK_AUTH_ERROR'
            : resp.status === 403
              ? 'MICROWORK_FORBIDDEN'
              : resp.status === 409
                ? 'MICROWORK_CONFLICT'
                : 'MICROWORK_ERROR';
        const safeStatus = resp.status >= 500 ? 502 : resp.status;
        const detailSuffix = snippet ? ` — ${snippet}` : '';
        console.error(
          `[RELATORIO SYNC] Etapa Dados do Relatório erro · URL=${targetUrl} · HTTP=${resp.status} · Content-Type=${jsonCheck.contentType} · detalhe=${snippet || 'sem corpo'}`
        );
        return {
          ok: false,
          status: safeStatus,
          code,
          stage: 'Dados do Relatório',
          errorMessage: `Etapa "Dados do Relatório": ${statusLabel}${detailSuffix}`,
        };
      }

      if (!jsonCheck.ok) {
        const msg = jsonCheck.isHtml
          ? `A resposta do MicroWork veio em HTML (${jsonCheck.contentType}) em vez de JSON${snippet ? `: ${snippet}` : '.'}`
          : `Content-Type inesperado (${jsonCheck.contentType}) ou JSON inválido recebido do MicroWork${snippet ? `: ${snippet}` : '.'}`;
        console.error(
          `[RELATORIO SYNC] Etapa Dados do Relatório resposta não-JSON · URL=${targetUrl} · HTTP=${resp.status} · Content-Type=${jsonCheck.contentType}`
        );
        return {
          ok: false,
          status: 502,
          code: 'MICROWORK_ERROR',
          stage: 'Dados do Relatório',
          errorMessage: `Etapa "Dados do Relatório": ${msg}`,
        };
      }

      const parsed = jsonCheck.parsed;
      // Usa exclusivamente o snapshot local de consultores em memória (zero chamadas extras à API)
      const cachedConsultores = getCachedMicroWorkConsultoresSnapshot();
      const consultoresPeopleMap = buildConsultorPeopleMap(cachedConsultores);

      if (isPreAggregatedReportPayload(parsed)) {
        const normalizedPre = normalizePreAggregatedPayload(
          parsed,
          dataInicial,
          dataFinal,
          consultoresPeopleMap,
          cachedConsultores
        );
        console.log(
          `[RELATORIO SYNC] Sucesso (pré-agregado exclusivo) · URL=${targetUrl} · HTTP=${resp.status}`
        );
        return {
          ok: true,
          status: 200,
          data: normalizedPre,
        };
      }

      const collectedRows = extractOrdersArrayFromPayload(parsed) || [];
      const aggregated = aggregateOrdersToRelatorio(
        collectedRows,
        {
          dataInicial,
          dataFinal,
          consultor,
          tecnico,
          tipoOs,
        },
        consultoresPeopleMap,
        cachedConsultores
      );

      console.log(
        `[RELATORIO SYNC] Sucesso (exclusivo) · URL=${targetUrl} · HTTP=${resp.status} · registros=${collectedRows.length}`
      );
      return {
        ok: true,
        status: 200,
        data: aggregated,
      };
    } catch (unexpectedErr) {
      const msg =
        unexpectedErr instanceof Error ? unexpectedErr.message : 'Erro interno inesperado no relatório.';
      console.error(`[RELATORIO SYNC] Exceção capturada sem propagar HTTP 500: ${msg}`);
      return {
        ok: false,
        status: 502,
        code: 'MICROWORK_ERROR',
        stage: 'Dados do Relatório',
        errorMessage: `Falha ao processar o relatório da oficina: ${msg}`,
      };
    }
  })().finally(() => {
    if (inFlightRelatorioRequests.get(cacheKey) === run) {
      inFlightRelatorioRequests.delete(cacheKey);
    }
  });

  inFlightRelatorioRequests.set(cacheKey, run);
  return run;
}
