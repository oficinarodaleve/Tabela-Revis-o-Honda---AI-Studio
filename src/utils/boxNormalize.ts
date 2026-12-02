export type StatusOS =
  | 'ATRASADO'
  | 'ENTREGA PRÓXIMA'
  | 'EM ANDAMENTO'
  | 'PROGRAMADO'
  | 'PRONTO';

export interface OrdemServico {
  id: string;
  status: StatusOS;
  statusDetalhe?: string;
  previsao: string;
  dataReferencia?: string;
  os: string;
  itensQtd?: string;
  tipo: string;
  cliente: string;
  veiculo: string;
  placa: string;
  consultor: string;
  consultorId?: string;
  consultorCpf?: string;
  consultorApelido?: string;
  solicitacao: string;
  tmo: string;
  tecnico?: string;
  tecnicoId?: string;
}

export interface CanonicalBoxRow {
  id: string;
  numero_os: string;
  status_box: string;
  status_detalhe?: string;
  previsao_entrega: string;
  previsao_hora: string;
  data_referencia?: string;
  tipo_os: string;
  cliente: string;
  modelo: string;
  placa: string;
  consultor: string;
  consultor_id?: string;
  consultor_cpf?: string;
  consultor_apelido?: string;
  solicitacao_cliente: string;
  tmo_servico: string;
  tecnico?: string;
  tecnico_id?: string;
  itens_qtd?: string;
}

export interface ConsultorCatalogEntry {
  id: string;
  nome: string;
  apelido?: string;
  cpf: string;
}

export interface TecnicoCatalogEntry {
  id?: string;
  nome: string;
  aliases?: string[];
}

export interface ExtraPersonLookupEntry {
  id?: string;
  name: string;
  apelido?: string;
  cpf?: string;
}

export const CONSULTOR_CATALOG: readonly ConsultorCatalogEntry[] = [
  { id: '95', nome: 'LAZARO VICTOR SANTOS SOUSA', apelido: 'LAZARO', cpf: '055.029.665-42' },
  { id: '76', nome: 'ANA CAROLINE SILVA COQUEIRO', apelido: 'CAROLINE', cpf: '067.854.245-77' },
  { id: '136077', nome: 'KAILANE SOARES DE ALMEIDA', apelido: 'KAILANE', cpf: '087.106.715-36' },
  { id: '67', nome: 'RAFAEL SOUZA SERTAO', apelido: 'RAFINHA', cpf: '073.105.465-20' },
  { id: '157546', nome: 'JENES IARA CHAVES SANTOS', cpf: '116.474.355-44' },
  { id: '158536', nome: 'CLARA OLIVEIRA VASCONCELO SILVA', cpf: '101.793.065-10' },
];

export const TECNICO_CATALOG: readonly TecnicoCatalogEntry[] = [
  { id: '72126', nome: 'DANILHO CUNHA', aliases: ['DANILHO CUNHA AMORIM'] },
  { id: '22202', nome: 'DANILO' },
  { nome: 'ERIC CAUE CARLOS DOS' },
  { nome: 'MARCOS ANTONIO' },
  { nome: 'NATÃ DA CONCEIÇÃO' },
  { nome: 'OSCAR' },
  { nome: 'WALLAS' },
  { nome: 'WANDERLEY SILVA SANTOS' },
  { nome: 'WELBES' },
];

export const ALLOWED_TECNICO_NAMES: readonly string[] = TECNICO_CATALOG.map((t) => t.nome);
export const EXCLUDED_TECNICO_NAMES: readonly string[] = ['VERILDO', 'CLEITON', 'RUAN'];
const EXCLUDED_TECNICO_IDS = new Set(['143111']);

export const BOX_TIMEZONE = 'America/Bahia';
const BRAZIL_OFFSET_MS = 3 * 60 * 60 * 1000;

export function normalizeForSearch(value: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function isValidIsoDateString(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

export function getTodayBahiaIsoDate(nowMs = Date.now()): string {
  const localShifted = new Date(nowMs - BRAZIL_OFFSET_MS);
  const year = localShifted.getUTCFullYear();
  const month = String(localShifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(localShifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatIsoDateToBR(dateIso: string): string {
  if (!isValidIsoDateString(dateIso)) return dateIso;
  const [y, m, d] = dateIso.split('-');
  return `${d}/${m}/${y}`;
}

export function buildBrazilDayRangeIso(dateIso?: string | null): {
  dateIso: string;
  referenceDay: string;
  periodoInicial: string;
  periodoFinal: string;
} {
  const resolvedDate = isValidIsoDateString(dateIso) ? dateIso : getTodayBahiaIsoDate();
  const [yearStr, monthStr, dayStr] = resolvedDate.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr) - 1;
  const day = Number(dayStr);

  const startUtcMs = Date.UTC(year, month, day, 0, 0, 0, 0) + BRAZIL_OFFSET_MS;
  const endUtcMs = Date.UTC(year, month, day, 23, 59, 59, 999) + BRAZIL_OFFSET_MS;

  return {
    dateIso: resolvedDate,
    referenceDay: `${dayStr}/${monthStr}/${yearStr}`,
    periodoInicial: new Date(startUtcMs).toISOString(),
    periodoFinal: new Date(endUtcMs).toISOString(),
  };
}

function normalizeKeyName(key: string): string {
  return key
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
}

export function pickField(obj: Record<string, unknown>, candidates: string[]): unknown {
  const keyMap = new Map<string, unknown>();
  for (const [k, v] of Object.entries(obj)) {
    keyMap.set(normalizeKeyName(k), v);
  }
  for (const candidate of candidates) {
    const normalized = normalizeKeyName(candidate);
    if (keyMap.has(normalized)) {
      const val = keyMap.get(normalized);
      if (val !== undefined && val !== null) {
        if (typeof val === 'string' && !val.trim()) continue;
        return val;
      }
    }
  }
  return undefined;
}

function cleanMultilineText(raw: string, preserveLineBreaks: boolean): string {
  if (!preserveLineBreaks) {
    return raw.replace(/\s+/g, ' ').trim();
  }
  return raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractTextFromValue(
  val: unknown,
  options?: { preserveLineBreaks?: boolean; preferredNestedKeys?: string[] }
): string {
  const preserveLineBreaks = Boolean(options?.preserveLineBreaks);
  if (val === undefined || val === null) return '';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return cleanMultilineText(String(val), preserveLineBreaks);
  }
  if (Array.isArray(val)) {
    const joined = val
      .map((item) => extractTextFromValue(item, options))
      .filter(Boolean)
      .join(preserveLineBreaks ? '\n' : ' / ');
    return cleanMultilineText(joined, preserveLineBreaks);
  }
  if (typeof val === 'object') {
    const nested = val as Record<string, unknown>;
    const candidateKeys = [
      ...(options?.preferredNestedKeys || []),
      'SolicitacaoCliente',
      'DescricaoSolicitacao',
      'Solicitacao',
      'Observacao',
      'NomeConsultor',
      'ConsultorNome',
      'Nome',
      'NomeRazaoSocial',
      'RazaoSocial',
      'NomeFantasia',
      'DescricaoModelo',
      'Modelo',
      'Placa',
      'Descricao',
      'Titulo',
      'Texto',
      'Label',
      'Text',
      'Valor',
      'Codigo',
    ];
    const nestedText = pickField(nested, candidateKeys);
    if (nestedText !== undefined && nestedText !== null && typeof nestedText !== 'object') {
      return cleanMultilineText(String(nestedText), preserveLineBreaks);
    }
  }
  return '';
}

export function pickString(
  obj: Record<string, unknown>,
  candidates: string[],
  options?: { preserveLineBreaks?: boolean; preferredNestedKeys?: string[] }
): string {
  const val = pickField(obj, candidates);
  return extractTextFromValue(val, options);
}

export function parseIsoTimestamp(raw: string): Date | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (isoDateOnly) {
      const y = Number(isoDateOnly[1]);
      const m = Number(isoDateOnly[2]) - 1;
      const d = Number(isoDateOnly[3]);
      return new Date(Date.UTC(y, m, d, 0, 0, 0, 0) + BRAZIL_OFFSET_MS);
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }

  const brMatch = trimmed.match(
    /^(\d{2})\/(\d{2})\/(\d{4})(?:[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
  );
  if (brMatch) {
    const day = Number(brMatch[1]);
    const month = Number(brMatch[2]) - 1;
    const year = Number(brMatch[3]);
    const hour = Number(brMatch[4] ?? 0);
    const minute = Number(brMatch[5] ?? 0);
    const second = Number(brMatch[6] ?? 0);
    const parsed = new Date(Date.UTC(year, month, day, hour, minute, second) + BRAZIL_OFFSET_MS);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }

  return null;
}

export function extractDateIsoBahia(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  const isoOnly = /^(\d{4}-\d{2}-\d{2})$/.exec(trimmed);
  if (isoOnly && isValidIsoDateString(isoOnly[1])) {
    return isoOnly[1];
  }

  const brOnly = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (brOnly) {
    const iso = `${brOnly[3]}-${brOnly[2]}-${brOnly[1]}`;
    if (isValidIsoDateString(iso)) return iso;
  }

  const parsed = parseIsoTimestamp(trimmed);
  if (!parsed) return undefined;
  return getTodayBahiaIsoDate(parsed.getTime());
}

export function formatPrevisaoBahia(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '--:--';

  const parsedDate = parseIsoTimestamp(trimmed);
  if (parsedDate) {
    return parsedDate.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: BOX_TIMEZONE,
    });
  }

  const timeMatch = trimmed.match(/\b(\d{1,2}):(\d{2})(?::\d{2})?\b/);
  if (timeMatch) {
    return `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}`;
  }

  return trimmed;
}

export function formatLastSuccessTimeBahia(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  const parsedDate = parseIsoTimestamp(trimmed);
  if (parsedDate) {
    return parsedDate.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZone: BOX_TIMEZONE,
    });
  }

  const timeMatch = trimmed.match(/\b(\d{1,2}):(\d{2}):(\d{2})\b/);
  if (timeMatch) {
    return `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}:${timeMatch[3]}`;
  }

  return undefined;
}

export function formatReferenceDayBR(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) {
    return trimmed;
  }

  const isoDateMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoDateMatch) {
    return `${isoDateMatch[3]}/${isoDateMatch[2]}/${isoDateMatch[1]}`;
  }

  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: BOX_TIMEZONE,
    });
  }

  return undefined;
}

function formatDurationMinutes(absMinutes: number): string {
  if (absMinutes < 60) {
    return `${absMinutes} min`;
  }
  const hours = Math.floor(absMinutes / 60);
  const mins = absMinutes % 60;
  return mins > 0 ? `${hours}h ${mins}min` : `${hours}h`;
}

function formatNumericHoursOrMinutes(num: number): string {
  if (!Number.isFinite(num) || num <= 0) return '';
  const totalMinutes = num <= 24 ? Math.round(num * 60) : Math.round(num);
  if (totalMinutes <= 0) return '';
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function formatTmo(raw: unknown): string {
  if (raw === undefined || raw === null) return '';
  if (typeof raw === 'number') {
    return formatNumericHoursOrMinutes(raw);
  }
  if (Array.isArray(raw)) {
    const parts = raw.map((item) => formatTmo(item)).filter(Boolean);
    return parts.join(' / ');
  }
  if (typeof raw === 'object') {
    const nested = pickField(raw as Record<string, unknown>, [
      'TmoServico',
      'tmo_servico',
      'TMO',
      'Hora',
      'hora',
      'Centesimo',
      'centesimo',
      'TempoServico',
      'TempoPadrao',
      'Tempo',
      'Valor',
    ]);
    return nested !== undefined ? formatTmo(nested) : '';
  }

  const str = String(raw).trim();
  if (!str) return '';

  if (str.includes('/')) {
    const splitParts = str
      .split('/')
      .map((part) => formatTmo(part))
      .filter(Boolean);
    if (splitParts.length > 0) {
      return splitParts.join(' / ');
    }
  }

  const hmsMatch = /^(\d{1,3}):(\d{2})(?::\d{2})?$/.exec(str);
  if (hmsMatch) {
    const hh = hmsMatch[1].padStart(2, '0');
    const mm = hmsMatch[2];
    if (hh === '00' && mm === '00') return '';
    return `${hh}:${mm}`;
  }

  if (/^\d+(?:[.,]\d+)?$/.test(str)) {
    const parsed = Number(str.replace(',', '.'));
    return formatNumericHoursOrMinutes(parsed);
  }

  return str;
}

const INVALID_CONSULTOR_VALUES = new Set([
  '',
  '—',
  '-',
  'null',
  'undefined',
  'n/a',
  'na',
  'none',
  'sem consultor',
  'nao informado',
  'nao atribuido',
]);

const INVALID_TECNICO_VALUES = new Set([
  '',
  '—',
  '-',
  'null',
  'undefined',
  'n/a',
  'na',
  'none',
  'sem tecnico',
  'nao informado',
  'nao atribuido',
]);

function digitsOnly(value: string): string {
  return String(value || '').replace(/\D+/g, '');
}

const CONSULTOR_BY_ID = new Map<string, ConsultorCatalogEntry>(
  CONSULTOR_CATALOG.map((c) => [c.id, c])
);
const CONSULTOR_BY_CPF_DIGITS = new Map<string, ConsultorCatalogEntry>(
  CONSULTOR_CATALOG.map((c) => [digitsOnly(c.cpf), c])
);
const CONSULTOR_BY_NORM_NAME = new Map<string, ConsultorCatalogEntry>(
  CONSULTOR_CATALOG.map((c) => [normalizeForSearch(c.nome), c])
);
const CONSULTOR_BY_NORM_APELIDO = new Map<string, ConsultorCatalogEntry>(
  CONSULTOR_CATALOG.filter((c) => Boolean(c.apelido)).map((c) => [
    normalizeForSearch(c.apelido!),
    c,
  ])
);

const TECNICO_BY_ID = new Map<string, TecnicoCatalogEntry>(
  TECNICO_CATALOG.filter((t): t is TecnicoCatalogEntry & { id: string } => Boolean(t.id)).map(
    (t) => [t.id, t]
  )
);
const TECNICO_BY_NORM_NAME = new Map<string, TecnicoCatalogEntry>();
for (const entry of TECNICO_CATALOG) {
  TECNICO_BY_NORM_NAME.set(normalizeForSearch(entry.nome), entry);
  for (const alias of entry.aliases || []) {
    TECNICO_BY_NORM_NAME.set(normalizeForSearch(alias), entry);
  }
}

const EXCLUDED_TECNICO_NORMS = EXCLUDED_TECNICO_NAMES.map((n) => normalizeForSearch(n));
const ALLOWED_TECNICO_MATCH_NORMS = TECNICO_CATALOG.flatMap((t) => [
  { canonical: t.nome, norm: normalizeForSearch(t.nome), id: t.id },
  ...(t.aliases || []).map((a) => ({ canonical: t.nome, norm: normalizeForSearch(a), id: t.id })),
]);

function matchesWordOrPrefix(normText: string, targetNorm: string): boolean {
  if (!normText || !targetNorm) return false;
  return normText === targetNorm || normText.startsWith(`${targetNorm} `);
}

export function isExcludedTecnico(rawName?: string, rawId?: string): boolean {
  const idClean = String(rawId || '').trim();
  if (idClean && EXCLUDED_TECNICO_IDS.has(idClean)) return true;

  const norm = normalizeForSearch(rawName || '');
  if (!norm) return false;
  return EXCLUDED_TECNICO_NORMS.some((ex) => matchesWordOrPrefix(norm, ex));
}

export function isAllowedTecnico(rawName?: string, rawId?: string): boolean {
  if (isExcludedTecnico(rawName, rawId)) return false;
  const idClean = String(rawId || '').trim();
  if (idClean && TECNICO_BY_ID.has(idClean)) return true;

  const norm = normalizeForSearch(rawName || '');
  if (!norm || INVALID_TECNICO_VALUES.has(norm)) return false;

  return ALLOWED_TECNICO_MATCH_NORMS.some((item) => matchesWordOrPrefix(norm, item.norm));
}

function findAllowedTecnicoMatch(rawName: string): TecnicoCatalogEntry | undefined {
  const norm = normalizeForSearch(rawName);
  if (!norm || isExcludedTecnico(rawName)) return undefined;

  const exact = TECNICO_BY_NORM_NAME.get(norm);
  if (exact) return exact;

  for (const entry of TECNICO_CATALOG) {
    const candidates = [entry.nome, ...(entry.aliases || [])];
    for (const candidate of candidates) {
      if (matchesWordOrPrefix(norm, normalizeForSearch(candidate))) {
        return entry;
      }
    }
  }
  return undefined;
}

function parseFormattedPersonString(raw: string): {
  id?: string;
  name?: string;
  cpf?: string;
} {
  let text = cleanMultilineText(raw, false);
  if (!text) return {};

  let cpf: string | undefined;
  const trailingCpfMatch = text.match(/\(\s*(\d{3}\.?\d{3}\.?\d{3}-?\d{2})\s*\)\s*$/);
  if (trailingCpfMatch) {
    cpf = trailingCpfMatch[1];
    text = text.slice(0, trailingCpfMatch.index).trim();
  }

  let id: string | undefined;
  const leadingIdMatch = text.match(/^(\d+)\s*[-–—]\s*(.+)$/);
  if (leadingIdMatch) {
    id = leadingIdMatch[1].trim();
    text = leadingIdMatch[2].trim();
  } else if (/^\d+$/.test(text)) {
    return { id: text, ...(cpf ? { cpf } : {}) };
  }

  const standaloneDigits = digitsOnly(text);
  if (!cpf && /^[\d.\-]+$/.test(text) && standaloneDigits.length === 11) {
    return { cpf: text };
  }

  return {
    ...(id ? { id } : {}),
    ...(text ? { name: text } : {}),
    ...(cpf ? { cpf } : {}),
  };
}

function findExtraConsultorMatch(
  extraPeopleMap: Map<string, ExtraPersonLookupEntry> | undefined,
  opts: { id?: string; cpfDigits?: string; normName?: string }
): ExtraPersonLookupEntry | undefined {
  if (!extraPeopleMap || extraPeopleMap.size === 0) return undefined;
  if (opts.id && extraPeopleMap.has(opts.id)) {
    return extraPeopleMap.get(opts.id);
  }
  for (const entry of extraPeopleMap.values()) {
    if (opts.cpfDigits && entry.cpf && digitsOnly(entry.cpf) === opts.cpfDigits) {
      return entry;
    }
    if (opts.normName) {
      if (normalizeForSearch(entry.name) === opts.normName) return entry;
      if (entry.apelido && normalizeForSearch(entry.apelido) === opts.normName) return entry;
    }
  }
  return undefined;
}

export function resolveConsultorInfo(
  raw: string,
  extraPeopleMap?: Map<string, ExtraPersonLookupEntry>
): { name: string; id?: string; cpf?: string; apelido?: string } {
  const cleaned = cleanMultilineText(raw, false);
  if (!cleaned || INVALID_CONSULTOR_VALUES.has(normalizeForSearch(cleaned))) {
    return { name: '—' };
  }

  const parsed = parseFormattedPersonString(cleaned);
  if (parsed.name && INVALID_CONSULTOR_VALUES.has(normalizeForSearch(parsed.name))) {
    parsed.name = undefined;
  }

  if (parsed.id) {
    const extraById = findExtraConsultorMatch(extraPeopleMap, { id: parsed.id });
    const knownById = CONSULTOR_BY_ID.get(parsed.id);
    if (extraById?.name) {
      const inner = parseFormattedPersonString(extraById.name);
      return {
        name: inner.name || extraById.name,
        id: parsed.id,
        cpf: extraById.cpf || knownById?.cpf || parsed.cpf || inner.cpf,
        apelido: extraById.apelido || knownById?.apelido,
      };
    }
    if (knownById) {
      return {
        name: knownById.nome,
        id: knownById.id,
        cpf: knownById.cpf,
        ...(knownById.apelido ? { apelido: knownById.apelido } : {}),
      };
    }
  }

  const cpfDigits = parsed.cpf ? digitsOnly(parsed.cpf) : '';
  if (cpfDigits) {
    const extraByCpf = findExtraConsultorMatch(extraPeopleMap, { cpfDigits });
    if (extraByCpf?.name) {
      return {
        name: extraByCpf.name,
        id: extraByCpf.id || parsed.id,
        cpf: extraByCpf.cpf || parsed.cpf,
        ...(extraByCpf.apelido ? { apelido: extraByCpf.apelido } : {}),
      };
    }
    const knownByCpf = CONSULTOR_BY_CPF_DIGITS.get(cpfDigits);
    if (knownByCpf) {
      return {
        name: knownByCpf.nome,
        id: knownByCpf.id,
        cpf: knownByCpf.cpf,
        ...(knownByCpf.apelido ? { apelido: knownByCpf.apelido } : {}),
      };
    }
  }

  if (parsed.name) {
    const normName = normalizeForSearch(parsed.name);
    const extraByName = findExtraConsultorMatch(extraPeopleMap, { normName });
    const knownByName = CONSULTOR_BY_NORM_NAME.get(normName) || CONSULTOR_BY_NORM_APELIDO.get(normName);

    if (extraByName?.name) {
      return {
        name: extraByName.name,
        id: parsed.id || extraByName.id || knownByName?.id,
        cpf: parsed.cpf || extraByName.cpf || knownByName?.cpf,
        apelido: extraByName.apelido || knownByName?.apelido,
      };
    }
    if (knownByName) {
      return {
        name: knownByName.nome,
        id: parsed.id || knownByName.id,
        cpf: parsed.cpf || knownByName.cpf,
        ...(knownByName.apelido ? { apelido: knownByName.apelido } : {}),
      };
    }
    return {
      name: parsed.name,
      ...(parsed.id ? { id: parsed.id } : {}),
      ...(parsed.cpf ? { cpf: parsed.cpf } : {}),
    };
  }

  return { name: '—', ...(parsed.id ? { id: parsed.id } : {}), ...(parsed.cpf ? { cpf: parsed.cpf } : {}) };
}

export function resolveTecnicoInfo(
  raw: string,
  extraPeopleMap?: Map<string, ExtraPersonLookupEntry>
): { name: string; id?: string } {
  const cleaned = cleanMultilineText(raw, false);
  if (!cleaned || INVALID_TECNICO_VALUES.has(normalizeForSearch(cleaned))) {
    return { name: '—' };
  }

  const parsed = parseFormattedPersonString(cleaned);
  if (parsed.name && INVALID_TECNICO_VALUES.has(normalizeForSearch(parsed.name))) {
    parsed.name = undefined;
  }

  if (isExcludedTecnico(parsed.name, parsed.id)) {
    return { name: '—' };
  }

  if (parsed.id) {
    const knownById = TECNICO_BY_ID.get(parsed.id);
    if (knownById) {
      return { name: knownById.nome, id: knownById.id };
    }
    const extraById = extraPeopleMap?.get(parsed.id);
    if (extraById?.name) {
      const inner = parseFormattedPersonString(extraById.name);
      const resolvedName = inner.name || extraById.name;
      if (isExcludedTecnico(resolvedName, parsed.id)) {
        return { name: '—' };
      }
      const allowedMatch = findAllowedTecnicoMatch(resolvedName);
      if (allowedMatch) {
        return { name: allowedMatch.nome, id: parsed.id || allowedMatch.id };
      }
      return { name: '—' };
    }
  }

  if (parsed.name) {
    const allowedMatch = findAllowedTecnicoMatch(parsed.name);
    if (allowedMatch) {
      return { name: allowedMatch.nome, id: parsed.id || allowedMatch.id };
    }
    return { name: '—' };
  }

  return { name: '—' };
}

export function buildConsultorPeopleMap(
  entries: Array<{ id?: string; nome: string; apelido?: string; cpf?: string }>
): Map<string, ExtraPersonLookupEntry> {
  const map = new Map<string, ExtraPersonLookupEntry>();
  for (const item of entries) {
    const cleanName = cleanMultilineText(item.nome || '', false);
    if (!cleanName || cleanName === '—') continue;
    const cleanId = item.id ? String(item.id).trim() : '';
    const key = cleanId || `name:${normalizeForSearch(cleanName)}`;
    map.set(key, {
      ...(cleanId ? { id: cleanId } : {}),
      name: cleanName,
      ...(item.apelido ? { apelido: cleanMultilineText(item.apelido, false) } : {}),
      ...(item.cpf ? { cpf: cleanMultilineText(item.cpf, false) } : {}),
    });
  }
  return map;
}

export function getConsultorSearchTokens(
  consultorName: string,
  explicitId?: string,
  explicitCpf?: string,
  explicitApelido?: string,
  extraPeopleMap?: Map<string, ExtraPersonLookupEntry>
): string[] {
  const cleanName = cleanMultilineText(consultorName || '', false);
  if (!cleanName || cleanName === '—') return ['—'];

  const tokens = new Set<string>([cleanName]);
  const normName = normalizeForSearch(cleanName);
  const known = CONSULTOR_BY_NORM_NAME.get(normName) || CONSULTOR_BY_NORM_APELIDO.get(normName);
  const extra = findExtraConsultorMatch(extraPeopleMap, { id: explicitId, normName });
  const id = explicitId || extra?.id || known?.id;
  const cpf = explicitCpf || extra?.cpf || known?.cpf;
  const apelido = explicitApelido || extra?.apelido || known?.apelido;

  if (id) tokens.add(id);
  if (apelido) tokens.add(apelido);
  if (cpf) {
    tokens.add(cpf);
    const digits = digitsOnly(cpf);
    if (digits) tokens.add(digits);
  }
  return Array.from(tokens);
}

export function getTecnicoSearchTokens(tecnicoName?: string, explicitId?: string): string[] {
  const cleanName = cleanMultilineText(tecnicoName || '', false);
  if (!cleanName || cleanName === '—' || isExcludedTecnico(cleanName, explicitId)) return [];

  const tokens = new Set<string>([cleanName]);
  const known = findAllowedTecnicoMatch(cleanName);
  const id = explicitId || known?.id;
  if (id) tokens.add(id);
  for (const alias of known?.aliases || []) {
    tokens.add(alias);
  }
  return Array.from(tokens);
}

export function matchesConsultorFilter(
  candidateName: string,
  queryOrSelection: string,
  explicitId?: string,
  explicitCpf?: string,
  extraPeopleMap?: Map<string, ExtraPersonLookupEntry>
): boolean {
  const qNorm = normalizeForSearch(queryOrSelection);
  if (!qNorm || qNorm === 'todos') return true;

  const resolvedQuery = resolveConsultorInfo(queryOrSelection, extraPeopleMap);
  const resolvedCandidate = resolveConsultorInfo(candidateName, extraPeopleMap);

  const candNameNorm = normalizeForSearch(
    resolvedCandidate.name !== '—' ? resolvedCandidate.name : candidateName
  );
  const queryNameNorm = normalizeForSearch(
    resolvedQuery.name !== '—' ? resolvedQuery.name : queryOrSelection
  );

  if (candNameNorm && candNameNorm === queryNameNorm) return true;
  if (resolvedCandidate.apelido && normalizeForSearch(resolvedCandidate.apelido) === qNorm) {
    return true;
  }

  const candId = explicitId || resolvedCandidate.id;
  const queryId = resolvedQuery.id || (/^\d+$/.test(qNorm) ? qNorm : undefined);
  if (candId && queryId && candId === queryId) return true;

  const candCpfDigits = digitsOnly(explicitCpf || resolvedCandidate.cpf || '');
  const queryCpfDigits = digitsOnly(resolvedQuery.cpf || queryOrSelection);
  if (candCpfDigits && queryCpfDigits.length === 11 && candCpfDigits === queryCpfDigits) {
    return true;
  }

  return false;
}

export function matchesTecnicoFilter(
  candidateName: string | undefined,
  queryOrSelection: string,
  explicitId?: string
): boolean {
  const qNorm = normalizeForSearch(queryOrSelection);
  if (!qNorm || qNorm === 'todos') return true;

  const cleanCandidate = cleanMultilineText(candidateName || '', false);
  if (!cleanCandidate || cleanCandidate === '—' || isExcludedTecnico(cleanCandidate, explicitId)) {
    return false;
  }

  const resolvedQuery = resolveTecnicoInfo(queryOrSelection);
  const resolvedCandidate = resolveTecnicoInfo(cleanCandidate);

  const candNameNorm = normalizeForSearch(
    resolvedCandidate.name !== '—' ? resolvedCandidate.name : cleanCandidate
  );
  const queryNameNorm = normalizeForSearch(
    resolvedQuery.name !== '—' ? resolvedQuery.name : queryOrSelection
  );

  if (candNameNorm && candNameNorm === queryNameNorm) return true;

  const candId = explicitId || resolvedCandidate.id;
  const queryId = resolvedQuery.id || (/^\d+$/.test(qNorm) ? qNorm : undefined);
  if (candId && queryId && candId === queryId) return true;

  return false;
}

// (matchesTecnicoFilter moved above)

function normalizeConsultorCandidate(raw: string): string {
  const cleaned = cleanMultilineText(raw, false);
  if (!cleaned) return '';
  const normalized = normalizeForSearch(cleaned);
  if (INVALID_CONSULTOR_VALUES.has(normalized)) {
    return '';
  }
  return cleaned;
}

function extractConsultorTextFromValue(val: unknown, depth = 0): string {
  if (val === undefined || val === null || depth > 3) return '';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return normalizeConsultorCandidate(String(val));
  }
  if (Array.isArray(val)) {
    for (const item of val) {
      const candidate = extractConsultorTextFromValue(item, depth + 1);
      if (candidate) return candidate;
    }
    return '';
  }
  if (typeof val === 'object') {
    const nested = val as Record<string, unknown>;
    const nestedExactKeys = [
      'Nome',
      'nome',
      'NomeConsultor',
      'nomeConsultor',
      'ConsultorNome',
      'consultor_nome',
      'NomeCompleto',
      'nomeCompleto',
      'NomePessoa',
      'nomePessoa',
      'NomeUsuario',
      'nomeUsuario',
      'RazaoSocial',
      'razaoSocial',
      'NomeFantasia',
      'nomeFantasia',
      'Apelido',
      'apelido',
      'Label',
      'label',
      'Text',
      'text',
      'Descricao',
      'descricao',
    ];
    for (const key of nestedExactKeys) {
      if (Object.prototype.hasOwnProperty.call(nested, key)) {
        const candidate = extractConsultorTextFromValue(nested[key], depth + 1);
        if (candidate) return candidate;
      }
    }
    for (const subKey of ['Pessoa', 'pessoa', 'Usuario', 'usuario']) {
      if (Object.prototype.hasOwnProperty.call(nested, subKey)) {
        const candidate = extractConsultorTextFromValue(nested[subKey], depth + 1);
        if (candidate) return candidate;
      }
    }
    const nestedId = pickField(nested, ['IdConsultor', 'IdPessoa', 'Id', 'Codigo']);
    const fallbackVal = pickField(nested, nestedExactKeys);
    if (fallbackVal !== undefined) {
      const candidate = extractConsultorTextFromValue(fallbackVal, depth + 1);
      if (candidate) return candidate;
    }
    if (nestedId !== undefined && nestedId !== null && typeof nestedId !== 'object') {
      return normalizeConsultorCandidate(String(nestedId));
    }
  }
  return '';
}

const NESTED_ITEM_ARRAY_KEYS = [
  'itens',
  'Itens',
  'itens_os',
  'ItensOS',
  'itensos',
  'servicos',
  'Servicos',
  'ServicosExecutados',
  'servicosexecutados',
  'items',
  'Items',
  'detalhes',
  'Detalhes',
  'subitens',
  'Subitens',
  'rows',
  'Rows',
];

export function extractConsultorDetailsFromRow(
  obj: Record<string, unknown>,
  depth = 0,
  extraPeopleMap?: Map<string, ExtraPersonLookupEntry>
): { name: string; id?: string; cpf?: string; apelido?: string } {
  if (!obj || typeof obj !== 'object' || depth > 3) return { name: '—' };

  const explicitIdRaw = pickString(obj, [
    'consultor_id',
    'consultorId',
    'IdConsultor',
    'idConsultor',
    'id_consultor',
    'CodigoConsultor',
  ]);
  const explicitCpfRaw = pickString(obj, ['consultor_cpf', 'consultorCpf', 'CpfConsultor']);
  const explicitApelidoRaw = pickString(obj, [
    'consultor_apelido',
    'consultorApelido',
    'ApelidoConsultor',
  ]);
  const explicitId = /^\d+$/.test(explicitIdRaw) ? explicitIdRaw : undefined;

  const exactPriorityKeys = [
    'consultor',
    'Consultor',
    'NomeConsultor',
    'nomeConsultor',
    'ConsultorNome',
    'consultor_nome',
    'UsuarioConsultor',
    'usuarioConsultor',
  ];

  // 1. Ordem exata de prioridade solicitada para campos de texto/objeto do registro
  for (const key of exactPriorityKeys) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      const val = obj[key];
      if (typeof val === 'number') continue;
      const candidate = extractConsultorTextFromValue(val);
      if (candidate && !/^\d+$/.test(candidate)) {
        const resolved = resolveConsultorInfo(candidate, extraPeopleMap);
        if (resolved.name !== '—') {
          const apelido = resolved.apelido || explicitApelidoRaw || undefined;
          return {
            name: resolved.name,
            id: resolved.id || explicitId,
            cpf: resolved.cpf || explicitCpfRaw || undefined,
            ...(apelido ? { apelido } : {}),
          };
        }
      }
    }
  }

  // 2. Fallbacks normalizados (variações de caixa/underscore/aliases do MicroWork, sem 'responsavel' para não colidir com Técnico)
  const fallbackKeys = [
    'consultor',
    'nomeconsultor',
    'nome_consultor',
    'consultornome',
    'consultor_nome',
    'usuarioconsultor',
    'usuario_consultor',
    'nomeusuarioconsultor',
    'consultorrecepcao',
    'nomeconsultorrecepcao',
    'consultorabertura',
    'nomeconsultorabertura',
    'consultoros',
    'consultortecnico',
    'consultorresponsavel',
    'pessoaconsultor',
    'nomeatendente',
    'atendente',
    'vendedor',
    'consultant',
  ];

  for (const key of fallbackKeys) {
    const val = pickField(obj, [key]);
    if (val !== undefined && typeof val !== 'number') {
      const candidate = extractConsultorTextFromValue(val);
      if (candidate && !/^\d+$/.test(candidate)) {
        const resolved = resolveConsultorInfo(candidate, extraPeopleMap);
        if (resolved.name !== '—') {
          const apelido = resolved.apelido || explicitApelidoRaw || undefined;
          return {
            name: resolved.name,
            id: resolved.id || explicitId,
            cpf: resolved.cpf || explicitCpfRaw || undefined,
            ...(apelido ? { apelido } : {}),
          };
        }
      }
    }
  }

  // 3. Caso venha apenas o ID numérico do consultor (ex.: IdConsultor = 95, Consultor = 95 ou "95")
  const numericCandidates: string[] = [];
  for (const key of exactPriorityKeys) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      const extracted = extractConsultorTextFromValue(obj[key]);
      if (extracted && /^\d+$/.test(extracted)) {
        numericCandidates.push(extracted);
      }
    }
  }
  if (explicitId) numericCandidates.push(explicitId);

  for (const numId of numericCandidates) {
    const resolved = resolveConsultorInfo(numId, extraPeopleMap);
    if (resolved.name !== '—') {
      const apelido = resolved.apelido || explicitApelidoRaw || undefined;
      return {
        name: resolved.name,
        id: resolved.id || numId,
        cpf: resolved.cpf || explicitCpfRaw || undefined,
        ...(apelido ? { apelido } : {}),
      };
    }
  }

  // 4. Caso a O.S. venha agrupada com lista de itens/serviços, pega o primeiro consultor válido dos itens
  for (const arrKey of NESTED_ITEM_ARRAY_KEYS) {
    const arrVal = Object.prototype.hasOwnProperty.call(obj, arrKey)
      ? obj[arrKey]
      : pickField(obj, [arrKey]);
    if (Array.isArray(arrVal)) {
      for (const entry of arrVal) {
        if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
          const nested = extractConsultorDetailsFromRow(
            entry as Record<string, unknown>,
            depth + 1,
            extraPeopleMap
          );
          if (nested.name && nested.name !== '—') {
            return nested;
          }
        }
      }
    }
  }

  return {
    name: '—',
    ...(explicitId ? { id: explicitId } : {}),
    ...(explicitCpfRaw ? { cpf: explicitCpfRaw } : {}),
    ...(explicitApelidoRaw ? { apelido: explicitApelidoRaw } : {}),
  };
}

export function extractConsultorFromRow(
  obj: Record<string, unknown>,
  depth = 0,
  extraPeopleMap?: Map<string, ExtraPersonLookupEntry>
): string {
  return extractConsultorDetailsFromRow(obj, depth, extraPeopleMap).name;
}

function normalizeTecnicoCandidate(raw: string): string {
  const cleaned = cleanMultilineText(raw, false);
  if (!cleaned) return '';
  if (INVALID_TECNICO_VALUES.has(normalizeForSearch(cleaned))) {
    return '';
  }
  return cleaned;
}

function extractTecnicoTextFromValue(val: unknown, depth = 0): string {
  if (val === undefined || val === null || depth > 3) return '';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return normalizeTecnicoCandidate(String(val));
  }
  if (Array.isArray(val)) {
    for (const item of val) {
      const candidate = extractTecnicoTextFromValue(item, depth + 1);
      if (candidate) return candidate;
    }
    return '';
  }
  if (typeof val === 'object') {
    const nested = val as Record<string, unknown>;
    const nestedKeys = [
      'Nome',
      'nome',
      'NomeTecnico',
      'nomeTecnico',
      'TecnicoNome',
      'NomeMecanico',
      'NomePessoa',
      'RazaoSocial',
      'Apelido',
      'Label',
      'Text',
      'Descricao',
    ];
    for (const key of nestedKeys) {
      if (Object.prototype.hasOwnProperty.call(nested, key)) {
        const candidate = extractTecnicoTextFromValue(nested[key], depth + 1);
        if (candidate) return candidate;
      }
    }
    for (const subKey of ['Pessoa', 'pessoa', 'Usuario', 'usuario']) {
      if (Object.prototype.hasOwnProperty.call(nested, subKey)) {
        const candidate = extractTecnicoTextFromValue(nested[subKey], depth + 1);
        if (candidate) return candidate;
      }
    }
    const nestedId = pickField(nested, ['IdTecnico', 'data-idtecnico', 'IdPessoa', 'Id', 'Codigo']);
    const fallbackVal = pickField(nested, nestedKeys);
    if (fallbackVal !== undefined) {
      const candidate = extractTecnicoTextFromValue(fallbackVal, depth + 1);
      if (candidate) return candidate;
    }
    if (nestedId !== undefined && nestedId !== null && typeof nestedId !== 'object') {
      return normalizeTecnicoCandidate(String(nestedId));
    }
  }
  return '';
}

export function extractTecnicoDetailsFromRow(
  obj: Record<string, unknown>,
  depth = 0,
  extraPeopleMap?: Map<string, ExtraPersonLookupEntry>
): { name: string; id?: string } {
  if (!obj || typeof obj !== 'object' || depth > 3) return { name: '—' };

  const explicitIdRaw = pickString(obj, [
    'tecnico_id',
    'tecnicoId',
    'IdTecnico',
    'idTecnico',
    'id_tecnico',
    'data-idtecnico',
    'dataIdTecnico',
    'DataIdTecnico',
    'CodigoTecnico',
    'IdMecanico',
    'idMecanico',
    'IdProdutivo',
    'idProdutivo',
  ]);
  const explicitId = /^\d+$/.test(explicitIdRaw) ? explicitIdRaw : undefined;

  const textPriorityKeys = [
    'tecnico',
    'Tecnico',
    'NomeTecnico',
    'nomeTecnico',
    'TecnicoNome',
    'tecnico_nome',
    'TecnicoResponsavel',
    'tecnicoResponsavel',
    'Responsavel',
    'responsavel',
    'Mecanico',
    'mecanico',
    'NomeMecanico',
    'nomeMecanico',
    'Produtivo',
    'NomeProdutivo',
    'technician',
  ];

  for (const key of textPriorityKeys) {
    const val = Object.prototype.hasOwnProperty.call(obj, key)
      ? obj[key]
      : pickField(obj, [key]);
    if (val !== undefined && typeof val !== 'number') {
      const candidate = extractTecnicoTextFromValue(val);
      if (candidate && !/^\d+$/.test(candidate)) {
        const resolved = resolveTecnicoInfo(candidate, extraPeopleMap);
        if (resolved.name !== '—') {
          return {
            name: resolved.name,
            id: resolved.id || explicitId,
          };
        }
      }
    }
  }

  const numericCandidates: string[] = [];
  for (const key of textPriorityKeys) {
    const val = Object.prototype.hasOwnProperty.call(obj, key)
      ? obj[key]
      : pickField(obj, [key]);
    if (val !== undefined) {
      const extracted = extractTecnicoTextFromValue(val);
      if (extracted && /^\d+$/.test(extracted)) {
        numericCandidates.push(extracted);
      }
    }
  }
  if (explicitId) numericCandidates.push(explicitId);

  for (const numId of numericCandidates) {
    const resolved = resolveTecnicoInfo(numId, extraPeopleMap);
    if (resolved.name !== '—') {
      return {
        name: resolved.name,
        id: resolved.id || numId,
      };
    }
  }

  for (const arrKey of NESTED_ITEM_ARRAY_KEYS) {
    const arrVal = Object.prototype.hasOwnProperty.call(obj, arrKey)
      ? obj[arrKey]
      : pickField(obj, [arrKey]);
    if (Array.isArray(arrVal)) {
      for (const entry of arrVal) {
        if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
          const nested = extractTecnicoDetailsFromRow(
            entry as Record<string, unknown>,
            depth + 1,
            extraPeopleMap
          );
          if (nested.name && nested.name !== '—') {
            return nested;
          }
        }
      }
    }
  }

  return {
    name: '—',
    ...(explicitId ? { id: explicitId } : {}),
  };
}

export function extractTecnicoFromRow(
  obj: Record<string, unknown>,
  depth = 0,
  extraPeopleMap?: Map<string, ExtraPersonLookupEntry>
): string {
  return extractTecnicoDetailsFromRow(obj, depth, extraPeopleMap).name;
}

export function collectUnresolvedMicroWorkPersonIds(rawRows: unknown[]): string[] {
  const unresolved = new Set<string>();

  const visitRow = (obj: Record<string, unknown>, depth = 0) => {
    if (!obj || typeof obj !== 'object' || depth > 3) return;
    const cDetails = extractConsultorDetailsFromRow(obj, 0);
    if (cDetails.name === '—' && cDetails.id && !CONSULTOR_BY_ID.has(cDetails.id)) {
      unresolved.add(cDetails.id);
    }
    const tDetails = extractTecnicoDetailsFromRow(obj, 0);
    if (
      tDetails.name === '—' &&
      tDetails.id &&
      !TECNICO_BY_ID.has(tDetails.id) &&
      !EXCLUDED_TECNICO_IDS.has(tDetails.id)
    ) {
      unresolved.add(tDetails.id);
    }
    for (const arrKey of NESTED_ITEM_ARRAY_KEYS) {
      const arrVal = Object.prototype.hasOwnProperty.call(obj, arrKey)
        ? obj[arrKey]
        : pickField(obj, [arrKey]);
      if (Array.isArray(arrVal)) {
        for (const entry of arrVal) {
          if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
            visitRow(entry as Record<string, unknown>, depth + 1);
          }
        }
      }
    }
  };

  for (const row of rawRows) {
    if (row && typeof row === 'object' && !Array.isArray(row)) {
      visitRow(row as Record<string, unknown>);
    }
  }

  return Array.from(unresolved);
}

function normalizeStatusAndFlag(
  rawStatus: string,
  hasTecnico: boolean
): { status: StatusOS; isExplicitBoxStatus: boolean } {
  const clean = normalizeForSearch(rawStatus).toUpperCase();

  if (!clean) {
    return {
      status: hasTecnico ? 'EM ANDAMENTO' : 'PROGRAMADO',
      isExplicitBoxStatus: false,
    };
  }
  if (clean.includes('ATRAS') || clean.includes('LATE') || clean.includes('OVERDUE')) {
    return { status: 'ATRASADO', isExplicitBoxStatus: true };
  }
  if (clean.includes('PROXIM') || clean.includes('DUE_SOON') || clean.includes('SOON')) {
    return { status: 'ENTREGA PRÓXIMA', isExplicitBoxStatus: true };
  }
  if (
    clean.includes('PRONT') ||
    clean.includes('FINALIZ') ||
    clean.includes('CONCLU') ||
    clean.includes('FECHAD') ||
    clean.includes('FATURAD') ||
    clean.includes('ENTREGUE') ||
    clean.includes('READY') ||
    clean.includes('DONE')
  ) {
    return { status: 'PRONTO', isExplicitBoxStatus: true };
  }
  if (
    clean.includes('ANDAMENTO') ||
    clean.includes('EXECU') ||
    clean.includes('OFICINA') ||
    clean.includes('SERVIC') ||
    clean.includes('PRODU') ||
    clean.includes('INICIAD') ||
    clean.includes('PROGRESS')
  ) {
    return {
      status: 'EM ANDAMENTO',
      isExplicitBoxStatus: clean === 'EM ANDAMENTO',
    };
  }
  if (clean.includes('ABERT')) {
    return {
      status: hasTecnico ? 'EM ANDAMENTO' : 'PROGRAMADO',
      isExplicitBoxStatus: false,
    };
  }
  return {
    status: 'PROGRAMADO',
    isExplicitBoxStatus: clean === 'PROGRAMADO',
  };
}

function resolveFinalStatusAndDetail(
  baseStatus: StatusOS,
  isExplicitBoxStatus: boolean,
  explicitDetail: string | undefined,
  previsaoRaw: string
): { status: StatusOS; statusDetalhe?: string } {
  let finalStatus = baseStatus;
  let statusDetalhe = explicitDetail;

  const previsaoDate = parseIsoTimestamp(previsaoRaw);
  if (previsaoDate && finalStatus !== 'PRONTO') {
    const diffMin = Math.round((previsaoDate.getTime() - Date.now()) / 60000);
    if (!isExplicitBoxStatus) {
      if (diffMin < 0) {
        finalStatus = 'ATRASADO';
      } else if (diffMin <= 60) {
        finalStatus = 'ENTREGA PRÓXIMA';
      }
    }
    if (!statusDetalhe) {
      if (finalStatus === 'ATRASADO' && diffMin < 0) {
        statusDetalhe = `${formatDurationMinutes(Math.abs(diffMin))} de atraso`;
      } else if (finalStatus === 'ENTREGA PRÓXIMA' && diffMin >= 0) {
        statusDetalhe = diffMin === 0 ? 'Entrega agora' : `Entrega em ${diffMin} min`;
      }
    }
  }

  return {
    status: finalStatus,
    ...(statusDetalhe ? { statusDetalhe } : {}),
  };
}

export function extractOrdersArrayFromPayload(payload: unknown, depth = 0): unknown[] | null {
  if (Array.isArray(payload)) {
    return payload;
  }
  if (!payload || typeof payload !== 'object' || depth > 3) {
    return null;
  }

  const obj = payload as Record<string, unknown>;
  const wrapperKeys = [
    'rows',
    'data',
    'resultado',
    'dados',
    'ordens',
    'orders',
    'ordens_servico',
    'ordensServico',
    'grid',
    'itens',
    'items',
    'snapshot',
    'result',
    'records',
    'lista',
    'list',
    'box',
    'payload',
    'value',
  ];

  for (const candidate of wrapperKeys) {
    const val = pickField(obj, [candidate]);
    if (Array.isArray(val)) {
      return val;
    }
    if (val && typeof val === 'object') {
      const nested = extractOrdersArrayFromPayload(val, depth + 1);
      if (nested) return nested;
    }
  }

  return null;
}

interface ParsedBoxRow {
  id: string;
  os: string;
  status: StatusOS;
  isExplicitBoxStatus: boolean;
  explicitDetail?: string;
  previsaoRaw: string;
  previsaoFormatted: string;
  dataReferencia?: string;
  tipo: string;
  cliente: string;
  veiculo: string;
  placa: string;
  consultor: string;
  consultorId?: string;
  consultorCpf?: string;
  consultorApelido?: string;
  solicitacao: string;
  tmo: string;
  tecnico?: string;
  tecnicoId?: string;
  itensQtdRaw?: string;
}

function extractNestedServicosFallback(
  obj: Record<string, unknown>
): { solicitacao: string; tmo: string; tipo: string } {
  const listCandidate = pickField(obj, ['servicos', 'itens', 'itensos', 'servicosexecutados']);
  if (!Array.isArray(listCandidate) || listCandidate.length === 0) {
    return { solicitacao: '', tmo: '', tipo: '' };
  }

  const solicitacoes: string[] = [];
  const tmos: string[] = [];
  const tipos: string[] = [];

  for (const entry of listCandidate) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const sol = pickString(
      item,
      [
        'solicitacao_cliente',
        'solicitacaocliente',
        'servicoaserrealizado',
        'servicosarealizar',
        'servicorealizar',
        'solicitacoesreclamacoes',
        'solicitacaoreclamacao',
        'reclamacoescliente',
        'solicitacao',
        'observacao',
        'descricaosolicitacao',
        'descricaoservico',
        'descricao',
      ],
      { preserveLineBreaks: true }
    );
    if (sol) solicitacoes.push(sol);

    const tmoVal = formatTmo(
      pickField(item, ['tmo_servico', 'tmoservico', 'tmo', 'temposervico', 'tempopadrao', 'tempo'])
    );
    if (tmoVal) tmos.push(tmoVal);

    const tipoVal = pickString(item, ['tipo_os', 'tipoos', 'descricaotipoos', 'tipo', 'tiposervico']);
    if (tipoVal) tipos.push(tipoVal);
  }

  return {
    solicitacao: solicitacoes.join('\n'),
    tmo: tmos.join(' / '),
    tipo: tipos.join(' / '),
  };
}

export function parseSingleBoxRow(
  raw: unknown,
  index: number,
  extraPeopleMap?: Map<string, ExtraPersonLookupEntry>
): ParsedBoxRow | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const os = pickString(obj, [
    'numero_os',
    'numeroos',
    'os',
    'num_os',
    'numos',
    'ordem_servico',
    'ordemservico',
    'numero',
    'codigo_os',
    'cod_os',
    'idos',
  ]);
  const id =
    pickString(obj, ['id', 'idos', 'os_id', 'id_os', 'idordemservico', 'ordem_servico_id', 'uuid']) ||
    os ||
    String(index + 1);

  const statusRaw = pickString(obj, [
    'status_box',
    'statusbox',
    'status',
    'status_os',
    'statusos',
    'situacao',
    'ossituacao',
    'descricaosituacao',
    'situacaoos',
    'descricaostatus',
    'estado',
    'stage',
  ]);
  const explicitDetail =
    pickString(obj, [
      'status_detalhe',
      'statusDetalhe',
      'detalhe_status',
      'status_detail',
      'atraso_texto',
      'tempo_restante',
      'subtexto',
      'prazo_texto',
    ]) || undefined;

  const previsaoRaw = pickString(obj, [
    'previsao_entrega',
    'previsaoentrega',
    'dataprevisaoentrega',
    'datahoraprevisao',
    'dataprevisao',
    'horaprevisao',
    'dataprometida',
    'dataentregaprevista',
    'dtprevisao',
    'previsao',
    'hora_previsao',
    'horario_previsao',
    'hora_entrega',
    'previsao_hora',
    'data_previsao',
  ]);

  const dataReferenciaRaw = pickString(obj, [
    'data_referencia',
    'datareferencia',
    'reference_date',
    'referencedate',
    'snapshot_date',
    'data_snapshot',
    'dataabertura',
    'data_abertura',
    'dataos',
    'data_os',
  ]);

  const nestedFallback = extractNestedServicosFallback(obj);

  const tipo =
    pickString(obj, [
      'tipo_os',
      'tipoos',
      'descricaotipoos',
      'ostipo',
      'tipobase',
      'ostipobase',
      'tipo',
      'tipo_servico',
      'tiposervico',
      'descricaorecepcaotipo',
      'recepcaotipo',
      'tipo_revisao',
      'servico',
      'servicos',
      'categoria',
    ]) || nestedFallback.tipo;

  const cliente = pickString(
    obj,
    [
      'cliente',
      'nomecliente',
      'nome_cliente',
      'cliente_nome',
      'clientenome',
      'pessoa',
      'nomepessoa',
      'razaosocial',
      'proprietario',
      'nome',
      'customer',
    ],
    { preferredNestedKeys: ['NomeCliente', 'NomeRazaoSocial', 'NomePessoa', 'Nome'] }
  );

  const veiculo = pickString(
    obj,
    [
      'modelo',
      'veiculo',
      'modeloveiculo',
      'descricaomodelo',
      'modelo_moto',
      'moto',
      'descricaoveiculo',
      'marcamodelo',
      'bem',
      'vehicle',
    ],
    { preferredNestedKeys: ['DescricaoModelo', 'Modelo', 'DescricaoVeiculo', 'Descricao'] }
  );

  let placa = pickString(obj, ['placa', 'placaveiculo', 'placa_veiculo', 'plate']);
  if (!placa) {
    const veiculoObj = pickField(obj, ['veiculo', 'bem']);
    if (veiculoObj && typeof veiculoObj === 'object' && !Array.isArray(veiculoObj)) {
      placa = pickString(veiculoObj as Record<string, unknown>, ['placa', 'placaveiculo']);
    }
  }

  const consultorDetails = extractConsultorDetailsFromRow(obj, 0, extraPeopleMap);
  const consultor = consultorDetails.name;

  const solicitacao =
    pickString(
      obj,
      [
        'solicitacao_cliente',
        'solicitacaocliente',
        'servicoaserrealizado',
        'servicosarealizar',
        'servicorealizar',
        'solicitacoesreclamacoes',
        'solicitacaoreclamacao',
        'reclamacoescliente',
        'solicitacao',
        'observacao',
        'descricaosolicitacao',
        'solicitacaoservico',
        'detalhessolicitacao',
        'reclamacaocliente',
        'reclamacao',
        'defeitoreclamado',
        'defeito',
        'observacoes',
        'obs',
        'descricaoservico',
        'servicos_solicitados',
        'descricaoproblema',
        'relatocliente',
        'descricao',
        'request',
      ],
      { preserveLineBreaks: true }
    ) || nestedFallback.solicitacao;

  const tmoDirect = formatTmo(
    pickField(obj, [
      'tmo_servico',
      'tmoservico',
      'tmo',
      'tmohora',
      'tmocentesimo',
      'hora_tmo',
      'centesimo_tmo',
      'temposervico',
      'tempo_servico',
      'tempopadrao',
      'tempo_padrao',
      'tempotmo',
      'totaltmo',
      'tmototal',
      'horastmo',
      'tempo_tmo',
      'mao_de_obra_tempo',
      'horas_tmo',
      'duracao',
      'tempoprevisto',
      'tempoestimado',
      'qtdhoras',
      'horas',
      'centesimo',
    ])
  );
  const tmo = tmoDirect || nestedFallback.tmo;

  const tecnicoDetails = extractTecnicoDetailsFromRow(obj, 0, extraPeopleMap);
  const tecnico = tecnicoDetails.name !== '—' ? tecnicoDetails.name : undefined;
  const tecnicoId = tecnicoDetails.id;

  const rawQtd = pickField(obj, [
    'itensQtd',
    'itens_qtd',
    'qtd_itens',
    'quantidade_itens',
    'quantidadeitens',
    'totalitens',
    'itens_count',
    'qtdservicos',
  ]);
  let itensQtdRaw: string | undefined;
  if (typeof rawQtd === 'number' && Number.isFinite(rawQtd) && rawQtd > 1) {
    itensQtdRaw = `${Math.round(rawQtd)} itens`;
  } else if (typeof rawQtd === 'string' && rawQtd.trim()) {
    const trimmed = rawQtd.trim();
    if (/^\d+$/.test(trimmed)) {
      if (Number(trimmed) > 1) itensQtdRaw = `${Number(trimmed)} itens`;
    } else if (!/^1\s+item$/i.test(trimmed)) {
      itensQtdRaw = trimmed;
    }
  }

  const normalized = normalizeStatusAndFlag(statusRaw, Boolean(tecnico));
  const dataReferencia =
    extractDateIsoBahia(dataReferenciaRaw) || extractDateIsoBahia(previsaoRaw);

  return {
    id,
    os,
    status: normalized.status,
    isExplicitBoxStatus: normalized.isExplicitBoxStatus,
    explicitDetail,
    previsaoRaw,
    previsaoFormatted: formatPrevisaoBahia(previsaoRaw),
    dataReferencia,
    tipo,
    cliente,
    veiculo,
    placa,
    consultor,
    ...(consultorDetails.id ? { consultorId: consultorDetails.id } : {}),
    ...(consultorDetails.cpf ? { consultorCpf: consultorDetails.cpf } : {}),
    ...(consultorDetails.apelido ? { consultorApelido: consultorDetails.apelido } : {}),
    solicitacao,
    tmo,
    tecnico,
    ...(tecnicoId ? { tecnicoId } : {}),
    itensQtdRaw,
  };
}

export function normalizeBoxRowsToCanonical(
  rawRows: unknown[],
  extraPeopleMap?: Map<string, ExtraPersonLookupEntry>
): CanonicalBoxRow[] {
  return rawRows
    .map((item, idx) => parseSingleBoxRow(item, idx, extraPeopleMap))
    .filter((item): item is ParsedBoxRow => item !== null)
    .map((parsed) => ({
      id: parsed.id,
      numero_os: parsed.os,
      status_box: parsed.status,
      ...(parsed.explicitDetail ? { status_detalhe: parsed.explicitDetail } : {}),
      previsao_entrega: parsed.previsaoRaw || parsed.previsaoFormatted,
      previsao_hora: parsed.previsaoFormatted,
      ...(parsed.dataReferencia ? { data_referencia: parsed.dataReferencia } : {}),
      tipo_os: parsed.tipo || '—',
      cliente: parsed.cliente || '—',
      modelo: parsed.veiculo || '—',
      placa: parsed.placa || '—',
      consultor: parsed.consultor || '—',
      ...(parsed.consultorId ? { consultor_id: parsed.consultorId } : {}),
      ...(parsed.consultorCpf ? { consultor_cpf: parsed.consultorCpf } : {}),
      ...(parsed.consultorApelido ? { consultor_apelido: parsed.consultorApelido } : {}),
      solicitacao_cliente: parsed.solicitacao || '—',
      tmo_servico: parsed.tmo || '—',
      tecnico: parsed.tecnico || '—',
      ...(parsed.tecnicoId ? { tecnico_id: parsed.tecnicoId } : {}),
      ...(parsed.itensQtdRaw ? { itens_qtd: parsed.itensQtdRaw } : {}),
    }));
}

const STATUS_PRIORITY: Record<StatusOS, number> = {
  ATRASADO: 5,
  'ENTREGA PRÓXIMA': 4,
  'EM ANDAMENTO': 3,
  PROGRAMADO: 2,
  PRONTO: 1,
};

export function groupAndMapRows(
  rawRows: unknown[],
  extraPeopleMap?: Map<string, ExtraPersonLookupEntry>
): OrdemServico[] {
  const parsedRows = rawRows
    .map((item, idx) => parseSingleBoxRow(item, idx, extraPeopleMap))
    .filter((item): item is ParsedBoxRow => item !== null);

  const groupedOrderKeys: string[] = [];
  const groups = new Map<string, ParsedBoxRow[]>();

  parsedRows.forEach((row, idx) => {
    const groupKey = row.os ? `os:${row.os}` : `row:${row.id || idx}`;
    const existing = groups.get(groupKey);
    if (existing) {
      existing.push(row);
    } else {
      groupedOrderKeys.push(groupKey);
      groups.set(groupKey, [row]);
    }
  });

  return groupedOrderKeys.map((key) => {
    const group = groups.get(key)!;
    const first = group[0];

    let bestRow = first;
    for (const row of group) {
      if (STATUS_PRIORITY[row.status] > STATUS_PRIORITY[bestRow.status]) {
        bestRow = row;
      }
    }

    const explicitDetail = group.find((r) => r.explicitDetail)?.explicitDetail;
    const previsaoRow = group.find((r) => r.previsaoRaw) || first;
    const { status, statusDetalhe } = resolveFinalStatusAndDetail(
      bestRow.status,
      bestRow.isExplicitBoxStatus,
      explicitDetail,
      previsaoRow.previsaoRaw
    );

    const tiposCombinados = group
      .map((r) => r.tipo)
      .filter((t) => Boolean(t) && t !== '—');
    const tmosCombinados = group
      .map((r) => r.tmo)
      .filter((t) => Boolean(t) && t !== '—');
    const solicitacoesCombinadas = Array.from(
      new Set(
        group
          .map((r) => r.solicitacao)
          .filter((s) => Boolean(s) && s !== '—')
      )
    );

    const tipo = tiposCombinados.length > 0 ? tiposCombinados.join(' / ') : '—';
    const tmo = tmosCombinados.length > 0 ? tmosCombinados.join(' / ') : '—';
    const solicitacao =
      solicitacoesCombinadas.length > 0 ? solicitacoesCombinadas.join('\n') : '—';

    const cliente = group.find((r) => r.cliente && r.cliente !== '—')?.cliente || '—';
    const veiculo = group.find((r) => r.veiculo && r.veiculo !== '—')?.veiculo || '—';
    const placa = group.find((r) => r.placa && r.placa !== '—')?.placa || '—';
    const consultorRow = group.find((r) => r.consultor && r.consultor !== '—');
    const consultor = consultorRow?.consultor || '—';
    const consultorId = consultorRow?.consultorId || group.find((r) => r.consultorId)?.consultorId;
    const consultorCpf = consultorRow?.consultorCpf || group.find((r) => r.consultorCpf)?.consultorCpf;
    const consultorApelido =
      consultorRow?.consultorApelido || group.find((r) => r.consultorApelido)?.consultorApelido;
    const tecnicoRow = group.find((r) => r.tecnico && r.tecnico !== '—');
    const tecnico = tecnicoRow?.tecnico;
    const tecnicoId = tecnicoRow?.tecnicoId || group.find((r) => r.tecnicoId)?.tecnicoId;
    const dataReferencia = group.find((r) => r.dataReferencia)?.dataReferencia;

    const itensQtd = group.length > 1 ? `${group.length} itens` : first.itensQtdRaw;

    return {
      id: first.os ? `os-${first.os}` : first.id,
      status,
      ...(statusDetalhe ? { statusDetalhe } : {}),
      previsao: previsaoRow.previsaoFormatted,
      ...(dataReferencia ? { dataReferencia } : {}),
      os: first.os || '—',
      ...(itensQtd ? { itensQtd } : {}),
      tipo,
      cliente,
      veiculo,
      placa,
      consultor,
      ...(consultorId ? { consultorId } : {}),
      ...(consultorCpf ? { consultorCpf } : {}),
      ...(consultorApelido ? { consultorApelido } : {}),
      solicitacao,
      tmo,
      ...(tecnico ? { tecnico } : {}),
      ...(tecnicoId ? { tecnicoId } : {}),
    };
  });
}
