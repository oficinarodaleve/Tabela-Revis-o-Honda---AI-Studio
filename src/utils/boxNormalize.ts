export type StatusOS =
  | 'ATRASADA'
  | 'ENTREGA PRÓXIMA'
  | 'EM ANDAMENTO'
  | 'PROGRAMADO'
  | 'PRONTA';

export interface BoxApontamentoTecnico {
  nome: string;
  id?: string;
  tmoPrevisto?: string;
  situacao?: string;
  idSituacao?: number;
  inicio?: string;
  fim?: string;
  tipoPausa?: string;
}

export interface BoxApontamentoItem {
  idOSItem?: string;
  servico: string;
  tmo?: string;
  tempoGasto?: string;
  programacao?: string;
  tecnicos: BoxApontamentoTecnico[];
}

export interface OrdemServico {
  id: string;
  rawId?: string;
  status: StatusOS;
  statusDetalhe?: string;
  previsao: string;
  previsaoEntrega?: string;
  dataReferencia?: string;
  isFinalizada?: boolean;
  situacaoApontamento?: string;
  os: string;
  itensQtd?: string;
  tipo: string;
  cliente: string;
  veiculo: string;
  placa: string;
  chassi?: string;
  consultor: string;
  consultorId?: string;
  consultorCpf?: string;
  consultorApelido?: string;
  solicitacao: string;
  tmo: string;
  tecnico?: string;
  tecnicoId?: string;
  totalServico?: number;
  totalMercadoria?: number;
  valorTotal?: number;
  apontamentosDetalhes?: BoxApontamentoItem[];
}

export interface CanonicalBoxRow {
  id: string;
  raw_id?: string;
  numero_os: string;
  status_box: string;
  status_detalhe?: string;
  is_finalizada?: boolean;
  situacao_apontamento?: string;
  previsao_entrega: string;
  previsao_hora: string;
  data_referencia?: string;
  tipo_os: string;
  cliente: string;
  modelo: string;
  placa: string;
  chassi?: string;
  consultor: string;
  consultor_id?: string;
  consultor_cpf?: string;
  consultor_apelido?: string;
  solicitacao_cliente: string;
  tmo_servico: string;
  tecnico?: string;
  tecnico_id?: string;
  itens_qtd?: string;
  total_servico: number;
  total_mercadoria: number;
  valor_total: number;
  apontamentos_detalhes?: BoxApontamentoItem[];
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
  { id: '143111', nome: 'CLEITON' },
  { id: '72126', nome: 'DANILHO CUNHA AMORIM', aliases: ['DANILHO CUNHA', 'DANILO CUNHA'] },
  { id: '22202', nome: 'DANILO' },
  { nome: 'ERIC CAUE CARLOS DOS' },
  { nome: 'MARCOS ANTONIO' },
  { nome: 'NATÃ DA CONCEIÇÃO' },
  { nome: 'OSCAR' },
  { nome: 'WALLAS' },
  { nome: 'WANDERLEY SILVA SANTOS' },
  { nome: 'WELBES' },
  { nome: 'VERILDO' },
  { nome: 'RUAN' },
];

export const ALLOWED_TECNICO_NAMES: readonly string[] = TECNICO_CATALOG.map((t) => t.nome);
export const EXCLUDED_TECNICO_NAMES: readonly string[] = [];
const EXCLUDED_TECNICO_IDS = new Set<string>();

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
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: BOX_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(nowMs));
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) {
      return formatted;
    }
  } catch {
    // Fallback para offset fixo UTC-3 caso o runtime não tenha ICU completo
  }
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
    const isoLocalNoTz =
      /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/.exec(trimmed);
    if (isoLocalNoTz) {
      const y = Number(isoLocalNoTz[1]);
      const m = Number(isoLocalNoTz[2]) - 1;
      const d = Number(isoLocalNoTz[3]);
      const hh = Number(isoLocalNoTz[4]);
      const mm = Number(isoLocalNoTz[5]);
      const ss = Number(isoLocalNoTz[6] ?? 0);
      return new Date(Date.UTC(y, m, d, hh, mm, ss, 0) + BRAZIL_OFFSET_MS);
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
    const datePart = parsedDate.toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: BOX_TIMEZONE,
    });
    const timePart = parsedDate.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZone: BOX_TIMEZONE,
    });
    return `${datePart} ${timePart}`;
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
  if (absMinutes <= 60) {
    return `${absMinutes} min`;
  }
  const hours = Math.floor(absMinutes / 60);
  const mins = absMinutes % 60;
  return mins > 0 ? `${hours}h ${mins}min` : `${hours}h`;
}

function formatMinutesAsHHMM(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) return '';
  const rounded = Math.round(totalMinutes);
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

function formatNumericHoursOrMinutes(num: number): string {
  if (!Number.isFinite(num) || num <= 0) return '';
  const totalMinutes = num <= 24 ? Math.round(num * 60) : Math.round(num);
  return formatMinutesAsHHMM(totalMinutes);
}

export function parseTmoToMinutes(raw: unknown): number {
  if (raw === undefined || raw === null) return 0;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    return raw <= 24 ? Math.round(raw * 60) : Math.round(raw);
  }
  if (Array.isArray(raw)) {
    return raw.reduce((acc, item) => acc + parseTmoToMinutes(item), 0);
  }
  if (typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    const horaVal = pickField(rec, ['Hora', 'hora', 'TmoHora', 'tmoHora', 'Horas', 'horas']);
    const centVal = pickField(rec, [
      'Centesimo',
      'centesimo',
      'TmoCentesimo',
      'tmoCentesimo',
      'Centesimos',
    ]);
    if (horaVal !== undefined || centVal !== undefined) {
      const h = typeof horaVal === 'number' ? horaVal : Number(String(horaVal ?? 0).replace(',', '.'));
      const c = typeof centVal === 'number' ? centVal : Number(String(centVal ?? 0).replace(',', '.'));
      if (Number.isFinite(h) && Number.isFinite(c) && (h > 0 || c > 0)) {
        return Math.round(h * 60 + (c / 100) * 60);
      }
    }
    const nested = pickField(rec, [
      'TmoServico',
      'tmo_servico',
      'TMO',
      'TempoServico',
      'TempoPadrao',
      'Tempo',
      'Valor',
    ]);
    return nested !== undefined ? parseTmoToMinutes(nested) : 0;
  }

  const str = String(raw).trim();
  if (!str || str === '—' || str === '-') return 0;

  // Formato MicroWork "00:40/0,6667" (HH:MM combinado com decimal equivalente): pega somente a parte HH:MM
  const dualHhmmDecimal = /^(\d{1,3}:\d{2}(?::\d{2})?)\s*\/\s*\d+(?:[.,]\d+)?(?:\s*h)?$/i.exec(str);
  if (dualHhmmDecimal) {
    return parseTmoToMinutes(dualHhmmDecimal[1]);
  }
  const dualDecimalHhmm = /^\d+(?:[.,]\d+)?(?:\s*h)?\s*\/\s*(\d{1,3}:\d{2}(?::\d{2})?)$/i.exec(str);
  if (dualDecimalHhmm) {
    return parseTmoToMinutes(dualDecimalHhmm[1]);
  }

  if (str.includes('/') || str.includes('+')) {
    return str
      .split(/[\/+]/)
      .reduce((acc, part) => acc + parseTmoToMinutes(part), 0);
  }

  const hmsMatch = /^(\d{1,3}):(\d{2})(?::\d{2})?$/.exec(str);
  if (hmsMatch) {
    const hh = Number(hmsMatch[1]);
    const mm = Number(hmsMatch[2]);
    return hh * 60 + mm;
  }

  if (/^\d+(?:[.,]\d+)?$/.test(str)) {
    const parsed = Number(str.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    return parsed <= 24 ? Math.round(parsed * 60) : Math.round(parsed);
  }

  return 0;
}

export function sumTmoStrings(values: unknown[]): string {
  const totalMinutes = values.reduce((acc: number, item) => acc + parseTmoToMinutes(item), 0);
  return formatMinutesAsHHMM(totalMinutes);
}

export function formatTmo(raw: unknown): string {
  if (raw === undefined || raw === null) return '';
  if (typeof raw === 'number') {
    return formatNumericHoursOrMinutes(raw);
  }
  if (Array.isArray(raw)) {
    return sumTmoStrings(raw);
  }
  if (typeof raw === 'object') {
    const mins = parseTmoToMinutes(raw);
    if (mins > 0) return formatMinutesAsHHMM(mins);
    return '';
  }

  const str = String(raw).trim();
  if (!str || str === '—' || str === '-') return '';

  const dualHhmmDecimal = /^(\d{1,3}:\d{2}(?::\d{2})?)\s*\/\s*\d+(?:[.,]\d+)?(?:\s*h)?$/i.exec(str);
  if (dualHhmmDecimal) {
    return formatTmo(dualHhmmDecimal[1]);
  }
  const dualDecimalHhmm = /^\d+(?:[.,]\d+)?(?:\s*h)?\s*\/\s*(\d{1,3}:\d{2}(?::\d{2})?)$/i.exec(str);
  if (dualDecimalHhmm) {
    return formatTmo(dualDecimalHhmm[1]);
  }

  if (str.includes('/') || str.includes('+')) {
    const summed = sumTmoStrings([str]);
    if (summed) return summed;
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

export function parseMoneyBR(raw: unknown): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Number(raw.toFixed(2)) : 0;
  }
  if (typeof raw !== 'string') return 0;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '—' || trimmed === '-') return 0;
  let cleaned = trimmed.replace(/R\$/gi, '').replace(/\s+/g, '');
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
  return Number.isFinite(num) ? Number(num.toFixed(2)) : 0;
}

export function parsePrevisaoSortMinutes(previsao: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(previsao || '').trim());
  if (!match) return Number.POSITIVE_INFINITY;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return Number.POSITIVE_INFINITY;
  return hh * 60 + mm;
}

export function formatPrevisaoDrawerDateTime(
  item: Pick<OrdemServico, 'previsao' | 'previsaoEntrega' | 'dataReferencia'>,
  selectedDateIso: string
): string {
  const rawEntrega = (item.previsaoEntrega || '').trim();
  if (rawEntrega) {
    const parsed = parseIsoTimestamp(rawEntrega);
    if (parsed && (/\d{2}:\d{2}/.test(rawEntrega) || rawEntrega.includes('T'))) {
      const dateStr = parsed.toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: BOX_TIMEZONE,
      });
      const timeStr = parsed.toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: BOX_TIMEZONE,
      });
      return `${dateStr}, ${timeStr}`;
    }
  }

  const refIso = isValidIsoDateString(item.dataReferencia)
    ? item.dataReferencia
    : isValidIsoDateString(selectedDateIso)
      ? selectedDateIso
      : getTodayBahiaIsoDate();
  const dateBR = formatIsoDateToBR(refIso);
  const hora = (item.previsao || '').trim();
  if (hora && hora !== '--:--' && hora !== '—') {
    return `${dateBR}, ${hora}`;
  }
  return dateBR;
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

  return true;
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
  // Remove sufixos entre parênteses no final: (CPF) ou (APELIDO)
  while (true) {
    const trailingParenMatch = text.match(/\(\s*([^)]+?)\s*\)\s*$/);
    if (!trailingParenMatch) break;
    const inner = trailingParenMatch[1].trim();
    if (!cpf && /^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/.test(inner)) {
      cpf = inner;
    }
    text = text.slice(0, trailingParenMatch.index).trim();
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
    const knownById = CONSULTOR_BY_ID.get(parsed.id);
    const extraById = findExtraConsultorMatch(extraPeopleMap, { id: parsed.id });
    if (knownById) {
      return {
        name: knownById.nome,
        id: knownById.id,
        cpf: knownById.cpf,
        ...(knownById.apelido ? { apelido: knownById.apelido } : {}),
      };
    }
    if (extraById?.name) {
      const inner = parseFormattedPersonString(extraById.name);
      return {
        name: inner.name || extraById.name,
        id: parsed.id,
        cpf: extraById.cpf || parsed.cpf || inner.cpf,
        ...(extraById.apelido ? { apelido: extraById.apelido } : {}),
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
      return { name: resolvedName, id: parsed.id };
    }
  }

  if (parsed.name) {
    const allowedMatch = findAllowedTecnicoMatch(parsed.name);
    if (allowedMatch) {
      return { name: allowedMatch.nome, id: parsed.id || allowedMatch.id };
    }
    return { name: parsed.name, ...(parsed.id ? { id: parsed.id } : {}) };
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

export function splitUniqueTecnicoNames(raw?: string): string[] {
  const cleaned = cleanMultilineText(raw || '', false);
  if (!cleaned || INVALID_TECNICO_VALUES.has(normalizeForSearch(cleaned))) return [];
  const parts = cleaned
    .split(/\s*[,;]\s*/)
    .map((p) => p.trim())
    .filter((p) => p && !INVALID_TECNICO_VALUES.has(normalizeForSearch(p)));
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const norm = normalizeForSearch(part);
    if (!seen.has(norm)) {
      seen.add(norm);
      unique.push(part);
    }
  }
  return unique;
}

export function getTecnicoSearchTokens(tecnicoName?: string, explicitId?: string): string[] {
  const parts = splitUniqueTecnicoNames(tecnicoName);
  if (parts.length === 0) return [];

  const tokens = new Set<string>();
  for (const part of parts) {
    if (isExcludedTecnico(part, explicitId)) continue;
    tokens.add(part);
    const known = findAllowedTecnicoMatch(part);
    const id = known?.id || (!tecnicoName?.includes(',') ? explicitId : undefined);
    if (id) tokens.add(id);
    for (const alias of known?.aliases || []) {
      tokens.add(alias);
    }
  }
  if (explicitId) {
    for (const idPart of explicitId.split(/\s*,\s*/).filter(Boolean)) {
      tokens.add(idPart);
    }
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

  const parts = splitUniqueTecnicoNames(candidateName);
  if (parts.length === 0) {
    return false;
  }

  const resolvedQuery = resolveTecnicoInfo(queryOrSelection);
  const queryNameNorm = normalizeForSearch(
    resolvedQuery.name !== '—' ? resolvedQuery.name : queryOrSelection
  );
  const queryId = resolvedQuery.id || (/^\d+$/.test(qNorm) ? qNorm : undefined);
  const explicitIds = (explicitId || '')
    .split(/\s*,\s*/)
    .map((x) => x.trim())
    .filter(Boolean);

  for (const part of parts) {
    if (isExcludedTecnico(part)) continue;
    const resolvedCandidate = resolveTecnicoInfo(part);
    const candNameNorm = normalizeForSearch(
      resolvedCandidate.name !== '—' ? resolvedCandidate.name : part
    );
    if (candNameNorm && candNameNorm === queryNameNorm) return true;
    const candId = resolvedCandidate.id || (parts.length === 1 ? explicitIds[0] : undefined);
    if (candId && queryId && candId === queryId) return true;
  }

  if (queryId && explicitIds.includes(queryId)) {
    return true;
  }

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
      'Texto',
      'texto',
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
    for (const subKey of [
      'Pessoa',
      'pessoa',
      'Usuario',
      'usuario',
      'PessoaConsultor',
      'pessoaConsultor',
      'Consultor',
      'consultor',
    ]) {
      if (Object.prototype.hasOwnProperty.call(nested, subKey)) {
        const candidate = extractConsultorTextFromValue(nested[subKey], depth + 1);
        if (candidate) return candidate;
      }
    }
    const nestedId = pickField(nested, [
      'IdPessoaConsultorAbertura',
      'IdPessoaConsultorInspecao',
      'IdPessoaConsultorPreFechamento',
      'IdPessoaConsultorFechamento',
      'IdConsultor',
      'idConsultor',
      'IdPessoaConsultor',
      'CodigoConsultor',
      'IdPessoa',
      'Id',
      'Codigo',
    ]);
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
  'ItensServico',
  'itensServico',
  'servicos',
  'Servicos',
  'OSServicos',
  'osServicos',
  'ServicosOS',
  'servicosOS',
  'ListaServicos',
  'listaServicos',
  'OrdemServicoServicos',
  'ServicosExecutados',
  'servicosexecutados',
  'Responsaveis',
  'responsaveis',
  'Tecnicos',
  'tecnicos',
  'ListaTecnicos',
  'listaTecnicos',
  'Apontamentos',
  'apontamentos',
  'OSApontamentos',
  'osApontamentos',
  'items',
  'Items',
  'detalhes',
  'Detalhes',
  'subitens',
  'Subitens',
  'rows',
  'Rows',
];

const CONSULTOR_ARRAY_KEYS = [
  'OSConsultores',
  'osConsultores',
  'Consultores',
  'consultores',
  ...NESTED_ITEM_ARRAY_KEYS,
];

const TECNICO_ARRAY_KEYS = [
  'OSTecnicos',
  'osTecnicos',
  'TecnicosExecucao',
  'tecnicosExecucao',
  'ListaResponsaveis',
  'listaResponsaveis',
  'Executores',
  'executores',
  'Mecanicos',
  'mecanicos',
  ...NESTED_ITEM_ARRAY_KEYS,
];

const NESTED_SECTION_OBJECT_KEYS = [
  'Principal',
  'principal',
  'DadosPrincipais',
  'dadosPrincipais',
  'Cabecalho',
  'cabecalho',
  'Abertura',
  'abertura',
  'DadosAbertura',
  'dadosAbertura',
  'Atendimento',
  'atendimento',
  'Recepcao',
  'recepcao',
  'Veiculo',
  'veiculo',
  'DadosVeiculo',
  'dadosVeiculo',
  'Totais',
  'totais',
  'Valores',
  'valores',
  'ResumoFinanceiro',
  'resumoFinanceiro',
  'Financeiro',
  'financeiro',
  'Apontamento',
  'apontamento',
  'OrdemServico',
  'ordemServico',
];

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val));
}

function expandNestedOsSections(obj: Record<string, unknown>): Record<string, unknown> {
  const expanded: Record<string, unknown> = { ...obj };
  for (const secKey of NESTED_SECTION_OBJECT_KEYS) {
    const secVal = Object.prototype.hasOwnProperty.call(obj, secKey)
      ? obj[secKey]
      : pickField(obj, [secKey]);
    if (!isPlainRecord(secVal)) continue;

    const lowerSec = secKey.toLowerCase();
    const isVeiculoSec = lowerSec.includes('veiculo');

    for (const [k, v] of Object.entries(secVal)) {
      if (v === null || v === undefined) continue;
      if (typeof v === 'string' && !v.trim()) continue;

      if (isVeiculoSec) {
        const lowerK = k.toLowerCase();
        if ((lowerK === 'descricao' || lowerK === 'nome') && expanded.DescricaoModelo === undefined) {
          expanded.DescricaoModelo = v;
          continue;
        }
        if (lowerK === 'id' || lowerK === 'codigo') continue;
      }

      if (lowerSec === 'apontamento' && (k.toLowerCase() === 'situacao' || k.toLowerCase() === 'descricao')) {
        if (expanded.SituacaoApontamento === undefined) {
          expanded.SituacaoApontamento = v;
        }
        continue;
      }

      if (k.toLowerCase() === 'id' && (expanded.IdOS !== undefined || expanded.Id !== undefined)) {
        continue;
      }

      const existing = expanded[k];
      const existingEmpty =
        existing === undefined ||
        existing === null ||
        (typeof existing === 'string' && !existing.trim()) ||
        (Array.isArray(existing) && existing.length === 0);

      if (existingEmpty) {
        expanded[k] = v;
      }
    }
  }
  return expanded;
}

export function extractConsultorDetailsFromRow(
  obj: Record<string, unknown>,
  depth = 0,
  extraPeopleMap?: Map<string, ExtraPersonLookupEntry>
): { name: string; id?: string; cpf?: string; apelido?: string } {
  if (!obj || typeof obj !== 'object' || depth > 3) return { name: '—' };

  const explicitIdRaw = pickString(obj, [
    'consultor_id',
    'consultorId',
    'IdPessoaConsultorAbertura',
    'idPessoaConsultorAbertura',
    'IdPessoaConsultorInspecao',
    'idPessoaConsultorInspecao',
    'IdPessoaConsultorPreFechamento',
    'idPessoaConsultorPreFechamento',
    'IdPessoaConsultorFechamento',
    'idPessoaConsultorFechamento',
    'IdConsultor',
    'idConsultor',
    'id_consultor',
    'IdPessoaConsultor',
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
    'AutoCompletePessoaConsultorAbertura',
    'autoCompletePessoaConsultorAbertura',
    'AutoCompletePessoaConsultorInspecao',
    'autoCompletePessoaConsultorInspecao',
    'AutoCompletePessoaConsultorPreFechamento',
    'autoCompletePessoaConsultorPreFechamento',
    'AutoCompletePessoaConsultorFechamento',
    'autoCompletePessoaConsultorFechamento',
    'PreCheckListPessoaResponsavel',
    'preCheckListPessoaResponsavel',
    'UsuarioConsultor',
    'usuarioConsultor',
    'PessoaConsultor',
    'pessoaConsultor',
    'OSConsultores',
    'osConsultores',
    'Consultores',
    'consultores',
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
    'autocompletepessoaconsultorabertura',
    'autocompletepessoaconsultorinspecao',
    'autocompletepessoaconsultorprefechamento',
    'autocompletepessoaconsultorfechamento',
    'prechecklistpessoaresponsavel',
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

  // 3. Caso venha apenas o ID numérico do consultor (ex.: IdPessoaConsultorAbertura = 95, IdConsultor = 95 ou "95")
  const numericCandidates: string[] = [];
  for (const key of [
    ...exactPriorityKeys,
    'IdPessoaConsultorAbertura',
    'IdPessoaConsultorInspecao',
    'IdPessoaConsultorPreFechamento',
    'IdPessoaConsultorFechamento',
  ]) {
    if (Object.prototype.hasOwnProperty.call(obj, key)) {
      const extracted = extractConsultorTextFromValue(obj[key]);
      if (extracted && /^\d+$/.test(extracted) && !numericCandidates.includes(extracted)) {
        numericCandidates.push(extracted);
      }
    }
  }
  if (explicitId && !numericCandidates.includes(explicitId)) numericCandidates.push(explicitId);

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

  // 4. Caso a O.S. venha agrupada com lista de itens/serviços ou objetos de seção (Abertura/Principal)
  for (const secKey of NESTED_SECTION_OBJECT_KEYS) {
    const secVal = Object.prototype.hasOwnProperty.call(obj, secKey)
      ? obj[secKey]
      : pickField(obj, [secKey]);
    if (isPlainRecord(secVal)) {
      const nested = extractConsultorDetailsFromRow(secVal, depth + 1, extraPeopleMap);
      if (nested.name && nested.name !== '—') {
        return nested;
      }
    }
  }

  for (const arrKey of CONSULTOR_ARRAY_KEYS) {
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
      'Texto',
      'texto',
      'Nome',
      'nome',
      'NomeTecnico',
      'nomeTecnico',
      'TecnicoNome',
      'NomeMecanico',
      'NomePessoa',
      'RazaoSocial',
      'NomeFantasia',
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
    const nestedId = pickField(nested, [
      'IdPessoaTecnico',
      'IdTecnico',
      'data-idtecnico',
      'IdPessoa',
      'Id',
      'Codigo',
    ]);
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
    'IdPessoaTecnico',
    'idPessoaTecnico',
    'id_pessoa_tecnico',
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
    'AutoCompleteRevisaoPessoaTecnico',
    'autoCompleteRevisaoPessoaTecnico',
    'PessoaTecnico',
    'pessoaTecnico',
    'TecnicoResponsavel',
    'tecnicoResponsavel',
    'TecnicoExecucao',
    'tecnicoExecucao',
    'Responsavel',
    'responsavel',
    'NomeResponsavel',
    'nomeResponsavel',
    'Responsaveis',
    'responsaveis',
    'Tecnicos',
    'tecnicos',
    'ListaTecnicos',
    'listaTecnicos',
    'Mecanico',
    'mecanico',
    'NomeMecanico',
    'nomeMecanico',
    'Produtivo',
    'NomeProdutivo',
    'technician',
  ];

  const mergeMultipleResolvedNames = (
    items: Array<{ name: string; id?: string }>
  ): { name: string; id?: string } => {
    const names: string[] = [];
    const seenNames = new Set<string>();
    const ids: string[] = [];
    const seenIds = new Set<string>();
    for (const item of items) {
      for (const part of splitUniqueTecnicoNames(item.name)) {
        const resolvedPart = resolveTecnicoInfo(part, extraPeopleMap);
        const finalName = resolvedPart.name !== '—' ? resolvedPart.name : part;
        if (!finalName || finalName === '—') continue;
        const norm = normalizeForSearch(finalName);
        if (!seenNames.has(norm)) {
          seenNames.add(norm);
          names.push(finalName);
        }
        const resolvedId = resolvedPart.id || item.id;
        if (resolvedId && !seenIds.has(resolvedId)) {
          seenIds.add(resolvedId);
          ids.push(resolvedId);
        }
      }
      if (item.name === '—' && item.id && !seenIds.has(item.id)) {
        seenIds.add(item.id);
        ids.push(item.id);
      }
    }
    if (names.length === 0) {
      return {
        name: '—',
        ...(ids.length > 0 ? { id: ids[0] } : {}),
      };
    }
    return {
      name: names.join(', '),
      ...(ids.length > 0 ? { id: ids.join(', ') } : {}),
    };
  };

  for (const key of textPriorityKeys) {
    const val = Object.prototype.hasOwnProperty.call(obj, key)
      ? obj[key]
      : pickField(obj, [key]);
    if (val === undefined || typeof val === 'number') continue;

    if (Array.isArray(val)) {
      const collected: Array<{ name: string; id?: string }> = [];
      for (const entry of val) {
        if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
          const nested = extractTecnicoDetailsFromRow(
            entry as Record<string, unknown>,
            depth + 1,
            extraPeopleMap
          );
          if (nested.name && nested.name !== '—') {
            collected.push(nested);
          } else {
            const textVal = extractTecnicoTextFromValue(entry);
            if (textVal) {
              const resolved = resolveTecnicoInfo(textVal, extraPeopleMap);
              if (resolved.name !== '—') {
                collected.push(resolved);
              }
            }
          }
        } else {
          const textVal = extractTecnicoTextFromValue(entry);
          if (textVal && !/^\d+$/.test(textVal)) {
            const resolved = resolveTecnicoInfo(textVal, extraPeopleMap);
            if (resolved.name !== '—') collected.push(resolved);
          } else if (textVal && /^\d+$/.test(textVal)) {
            const resolved = resolveTecnicoInfo(textVal, extraPeopleMap);
            if (resolved.name !== '—') collected.push(resolved);
          }
        }
      }
      if (collected.length > 0) {
        return mergeMultipleResolvedNames(collected);
      }
      continue;
    }

    const candidate = extractTecnicoTextFromValue(val);
    if (candidate && !/^\d+$/.test(candidate)) {
      const parts = splitUniqueTecnicoNames(candidate);
      if (parts.length > 1) {
        const resolvedParts = parts
          .map((p) => resolveTecnicoInfo(p, extraPeopleMap))
          .filter((r) => r.name !== '—');
        if (resolvedParts.length > 0) {
          return mergeMultipleResolvedNames(resolvedParts);
        }
      }
      const resolved = resolveTecnicoInfo(candidate, extraPeopleMap);
      if (resolved.name !== '—') {
        return {
          name: resolved.name,
          id: resolved.id || explicitId,
        };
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

  for (const secKey of NESTED_SECTION_OBJECT_KEYS) {
    const secVal = Object.prototype.hasOwnProperty.call(obj, secKey)
      ? obj[secKey]
      : pickField(obj, [secKey]);
    if (isPlainRecord(secVal)) {
      const nested = extractTecnicoDetailsFromRow(secVal, depth + 1, extraPeopleMap);
      if (nested.name && nested.name !== '—') {
        return nested;
      }
    }
  }

  const arrayCollected: Array<{ name: string; id?: string }> = [];
  for (const arrKey of TECNICO_ARRAY_KEYS) {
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
            arrayCollected.push(nested);
          }
        }
      }
    }
  }
  if (arrayCollected.length > 0) {
    return mergeMultipleResolvedNames(arrayCollected);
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
    for (const secKey of NESTED_SECTION_OBJECT_KEYS) {
      const secVal = Object.prototype.hasOwnProperty.call(obj, secKey)
        ? obj[secKey]
        : pickField(obj, [secKey]);
      if (isPlainRecord(secVal)) {
        visitRow(secVal, depth + 1);
      }
    }
    for (const arrKey of Array.from(new Set([...CONSULTOR_ARRAY_KEYS, ...TECNICO_ARRAY_KEYS]))) {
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
      visitRow(expandNestedOsSections(row as Record<string, unknown>));
    }
  }

  return Array.from(unresolved);
}

function isSituacaoApontamentoAtiva(situacao?: string): boolean {
  const norm = normalizeForSearch(situacao || '').toUpperCase();
  if (!norm || norm === 'NAO INFORMADA') return false;
  return (
    norm.includes('ANDAMENTO') ||
    norm.includes('EXECU') ||
    norm.includes('INICIAD') ||
    norm.includes('TRABALH') ||
    norm.includes('ATENDIMENTO')
  );
}

function normalizeStatusAndFlag(
  rawStatus: string,
  hasTecnico: boolean,
  explicitFinalizada = false,
  situacaoApontamento?: string
): { status: StatusOS; isExplicitBoxStatus: boolean; isFinalizada: boolean } {
  const clean = normalizeForSearch(rawStatus).toUpperCase();
  const isStrictlyClosed =
    explicitFinalizada ||
    clean.includes('FECHAD') ||
    clean.includes('FATURAD') ||
    clean.includes('ENTREGUE');

  if (isStrictlyClosed) {
    return { status: 'PRONTA', isExplicitBoxStatus: true, isFinalizada: true };
  }

  if (isSituacaoApontamentoAtiva(situacaoApontamento)) {
    return {
      status: 'EM ANDAMENTO',
      isExplicitBoxStatus: false,
      isFinalizada: false,
    };
  }

  if (!clean) {
    return {
      status: hasTecnico ? 'EM ANDAMENTO' : 'PROGRAMADO',
      isExplicitBoxStatus: false,
      isFinalizada: false,
    };
  }
  if (clean.includes('ATRAS') || clean.includes('LATE') || clean.includes('OVERDUE')) {
    return { status: 'ATRASADA', isExplicitBoxStatus: true, isFinalizada: false };
  }
  if (clean.includes('PROXIM') || clean.includes('DUE_SOON') || clean.includes('SOON')) {
    return { status: 'ENTREGA PRÓXIMA', isExplicitBoxStatus: true, isFinalizada: false };
  }
  if (
    clean.includes('PRONT') ||
    clean.includes('FINALIZ') ||
    clean.includes('CONCLU') ||
    clean.includes('READY') ||
    clean.includes('DONE')
  ) {
    return { status: 'PRONTA', isExplicitBoxStatus: true, isFinalizada: true };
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
      isFinalizada: false,
    };
  }
  if (clean.includes('ABERT')) {
    return {
      status: hasTecnico ? 'EM ANDAMENTO' : 'PROGRAMADO',
      isExplicitBoxStatus: false,
      isFinalizada: false,
    };
  }
  return {
    status: 'PROGRAMADO',
    isExplicitBoxStatus: clean === 'PROGRAMADO',
    isFinalizada: false,
  };
}

function resolvePrevisaoTargetMs(
  previsaoEntregaRaw: string | undefined,
  previsaoHora: string | undefined,
  dataReferencia: string | undefined,
  selectedDateIso: string
): number | null {
  const raw = (previsaoEntregaRaw || '').trim();
  if (raw && (/\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}/.test(raw) || /^\d{2}\/\d{2}\/\d{4}\s+\d{1,2}:\d{2}/.test(raw))) {
    const parsed = parseIsoTimestamp(raw);
    if (parsed) return parsed.getTime();
  }

  const timeCandidate = (previsaoHora || '').trim();
  const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(timeCandidate);
  const dateIso = isValidIsoDateString(dataReferencia)
    ? dataReferencia
    : isValidIsoDateString(selectedDateIso)
      ? selectedDateIso
      : undefined;

  if (timeMatch && dateIso) {
    const [yStr, mStr, dStr] = dateIso.split('-');
    const hh = Number(timeMatch[1]);
    const mm = Number(timeMatch[2]);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      return (
        Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr), hh, mm, 0, 0) + BRAZIL_OFFSET_MS
      );
    }
  }

  return null;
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
  if (previsaoDate && finalStatus !== 'PRONTA') {
    const diffMin = Math.round((previsaoDate.getTime() - Date.now()) / 60000);
    if (!isExplicitBoxStatus) {
      if (diffMin < 0) {
        finalStatus = 'ATRASADA';
      } else if (diffMin <= 60) {
        finalStatus = 'ENTREGA PRÓXIMA';
      }
    }
    if (!statusDetalhe) {
      if (finalStatus === 'ATRASADA' && diffMin < 0) {
        statusDetalhe = `Atrasada há ${formatDurationMinutes(Math.abs(diffMin))}`;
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

export function computeDynamicBoxStatus(
  item: OrdemServico,
  todayIso: string,
  selectedDateIso: string,
  nowMs = Date.now()
): OrdemServico {
  if (item.isFinalizada || item.status === 'PRONTA') {
    return item.status === 'PRONTA' ? item : { ...item, status: 'PRONTA' };
  }

  const itemDateIso =
    item.dataReferencia || extractDateIsoBahia(item.previsaoEntrega || '') || selectedDateIso;

  if (itemDateIso !== todayIso) {
    return item;
  }

  const targetMs = resolvePrevisaoTargetMs(
    item.previsaoEntrega,
    item.previsao,
    itemDateIso,
    selectedDateIso
  );
  if (targetMs === null) {
    return item;
  }

  const diffMin = Math.round((targetMs - nowMs) / 60000);
  if (diffMin < 0) {
    return {
      ...item,
      status: 'ATRASADA',
      statusDetalhe: `Atrasada há ${formatDurationMinutes(Math.abs(diffMin))}`,
    };
  }
  if (diffMin <= 60) {
    return {
      ...item,
      status: 'ENTREGA PRÓXIMA',
      statusDetalhe: diffMin === 0 ? 'Entrega agora' : `Entrega em ${diffMin} min`,
    };
  }

  if (item.status === 'ATRASADA' || item.status === 'ENTREGA PRÓXIMA') {
    const hasTec = Boolean(item.tecnico && item.tecnico !== '—' && item.tecnico !== 'SEM TÉCNICO');
    return {
      ...item,
      status:
        hasTec || isSituacaoApontamentoAtiva(item.situacaoApontamento)
          ? 'EM ANDAMENTO'
          : 'PROGRAMADO',
      statusDetalhe: undefined,
    };
  }

  return item;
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
  rawId?: string;
  os: string;
  status: StatusOS;
  isExplicitBoxStatus: boolean;
  isFinalizada: boolean;
  explicitDetail?: string;
  situacaoApontamento?: string;
  previsaoRaw: string;
  previsaoFormatted: string;
  dataReferencia?: string;
  tipo: string;
  cliente: string;
  veiculo: string;
  placa: string;
  chassi?: string;
  consultor: string;
  consultorId?: string;
  consultorCpf?: string;
  consultorApelido?: string;
  solicitacao: string;
  tmo: string;
  tecnico?: string;
  tecnicoId?: string;
  itensQtdRaw?: string;
  totalServico: number;
  totalMercadoria: number;
  valorTotal: number;
  apontamentosDetalhes?: BoxApontamentoItem[];
}

function situacaoApontamentoPriority(sit: string): number {
  const norm = normalizeForSearch(sit).toUpperCase();
  if (!norm || norm === 'NAO INFORMADA') return 0;
  if (norm.includes('ANDAMENTO') || norm.includes('EXECU') || norm.includes('INICIAD')) return 5;
  if (norm.includes('PAUS') || norm.includes('INTERROMP')) return 4;
  if (norm.includes('AGUARD') || norm.includes('PEND')) return 3;
  if (norm.includes('PROGRAM')) return 2;
  return 1;
}

function pickHigherPrioritySituacao(current: string | undefined, next: string | undefined): string | undefined {
  if (!next || normalizeForSearch(next) === 'nao informada') return current;
  if (!current) return next;
  return situacaoApontamentoPriority(next) > situacaoApontamentoPriority(current) ? next : current;
}

function extractApontamentosFromRow(
  obj: Record<string, unknown>,
  extraPeopleMap?: Map<string, ExtraPersonLookupEntry>
): {
  items: BoxApontamentoItem[];
  tecnicosNomes: string[];
  tecnicoIds: string[];
  tmo: string;
  situacaoApontamento?: string;
  servicosText: string;
} {
  const rawArr = pickField(obj, [
    'ApontamentosDetalhes',
    'apontamentosDetalhes',
    'apontamentos_detalhes',
    'ServicosApontamentos',
    'servicosApontamentos',
  ]);
  if (!Array.isArray(rawArr) || rawArr.length === 0) {
    return {
      items: [],
      tecnicosNomes: [],
      tecnicoIds: [],
      tmo: '',
      servicosText: '',
    };
  }

  const items: BoxApontamentoItem[] = [];
  const tecnicosNomes: string[] = [];
  const seenTecNames = new Set<string>();
  const tecnicoIds: string[] = [];
  const seenTecIds = new Set<string>();
  const tmos: unknown[] = [];
  const servicosNomes: string[] = [];
  let bestSituacao: string | undefined;

  for (const entry of rawArr) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;

    const idOSItem = pickString(item, ['idOSItem', 'IdOSItem', 'id_os_item', 'IdItem']);
    const servico =
      pickString(
        item,
        ['servico', 'Servico', 'DescricaoServico', 'NomeServico', 'Descricao'],
        { preserveLineBreaks: true }
      ) || '—';
    if (servico && servico !== '—') {
      servicosNomes.push(servico);
    }

    const tmoItemRaw = pickField(item, [
      'tmo',
      'TMOServico',
      'tmoServico',
      'tmo_servico',
      'TMO',
      'TotalTMO',
      'TempoTMO',
    ]);
    let itemTmo = formatTmo(tmoItemRaw);
    if (!itemTmo) {
      const tmoMinRaw = pickField(item, ['TmoMinutos', 'tmoMinutos', 'tmo_minutos']);
      if (tmoMinRaw !== undefined && tmoMinRaw !== null) {
        const minsNum = Number(String(tmoMinRaw).replace(',', '.'));
        if (Number.isFinite(minsNum) && minsNum > 0) {
          itemTmo = formatMinutesAsHHMM(minsNum);
        }
      }
    }

    const tempoGastoRaw = pickField(item, ['tempoGasto', 'TempoGasto', 'tempo_gasto']);
    const tempoGastoFormatted = formatTmo(tempoGastoRaw) || extractTextFromValue(tempoGastoRaw);
    const programacao = pickString(item, [
      'programacao',
      'Programacao',
      'DataProgramacao',
      'DataHoraProgramacao',
    ]);

    const rawTecs = pickField(item, ['tecnicos', 'Tecnicos', 'Responsaveis', 'responsaveis']);
    const parsedTecs: BoxApontamentoTecnico[] = [];
    const fallbackPrevistoTmos: string[] = [];

    if (Array.isArray(rawTecs)) {
      for (const tecEntry of rawTecs) {
        if (!tecEntry || typeof tecEntry !== 'object') continue;
        const tRec = tecEntry as Record<string, unknown>;
        const rawTecName = pickString(tRec, [
          'nome',
          'Tecnico',
          'tecnico',
          'NomeTecnico',
          'Nome',
          'NomePessoa',
          'IdPessoaTecnico',
          'IdTecnico',
        ]);
        const rawTecId = pickString(tRec, [
          'id',
          'IdPessoaTecnico',
          'idPessoaTecnico',
          'IdTecnico',
          'idTecnico',
          'IdPessoa',
        ]);
        const resolved = resolveTecnicoInfo(rawTecName || rawTecId, extraPeopleMap);
        const tecNome = resolved.name !== '—' ? resolved.name : 'SEM TÉCNICO';
        const tecId = resolved.id || (/^\d+$/.test(rawTecId) ? rawTecId : undefined);

        if (tecNome !== 'SEM TÉCNICO') {
          const normTec = normalizeForSearch(tecNome);
          if (!seenTecNames.has(normTec)) {
            seenTecNames.add(normTec);
            tecnicosNomes.push(tecNome);
          }
          if (tecId && !seenTecIds.has(tecId)) {
            seenTecIds.add(tecId);
            tecnicoIds.push(tecId);
          }
        }

        const tmoPrevisto = formatTmo(
          pickField(tRec, ['tmoPrevisto', 'TMOPrevisto', 'tmo_previsto', 'TMO', 'tmo'])
        );
        if (tmoPrevisto) {
          fallbackPrevistoTmos.push(tmoPrevisto);
        }

        const situacao = pickString(tRec, [
          'situacao',
          'OSApontamentoSituacao',
          'osApontamentoSituacao',
          'SituacaoApontamento',
          'Situacao',
        ]);
        if (situacao) {
          bestSituacao = pickHigherPrioritySituacao(bestSituacao, situacao);
        }
        const idSituacaoRaw = pickField(tRec, [
          'idSituacao',
          'IdOSApontamentoItemSituacao',
          'idOSApontamentoItemSituacao',
        ]);
        const idSituacao =
          typeof idSituacaoRaw === 'number' && Number.isFinite(idSituacaoRaw)
            ? idSituacaoRaw
            : undefined;

        let inicio = pickString(tRec, ['inicio', 'DataHoraInicial', 'dataHoraInicial']);
        let fim = pickString(tRec, ['fim', 'DataHoraFinal', 'dataHoraFinal']);
        let tipoPausa = pickString(tRec, ['tipoPausa', 'TipoPausa', 'tipo_pausa']);

        const apSub = pickField(tRec, ['Apontamentos', 'apontamentos']);
        if (Array.isArray(apSub) && apSub.length > 0) {
          const apObjects = apSub.filter(
            (a): a is Record<string, unknown> => Boolean(a && typeof a === 'object')
          );
          const runningAp = apObjects.find(
            (a) => !pickString(a, ['DataHoraFinal', 'dataHoraFinal'])
          );
          const chosenAp = runningAp || apObjects[apObjects.length - 1];
          if (chosenAp) {
            if (!inicio) inicio = pickString(chosenAp, ['DataHoraInicial', 'dataHoraInicial']);
            if (!fim) fim = pickString(chosenAp, ['DataHoraFinal', 'dataHoraFinal']);
            if (!tipoPausa) tipoPausa = pickString(chosenAp, ['TipoPausa', 'tipoPausa']);
          }
        }

        parsedTecs.push({
          nome: tecNome,
          ...(tecId ? { id: tecId } : {}),
          ...(tmoPrevisto ? { tmoPrevisto } : {}),
          ...(situacao ? { situacao } : {}),
          ...(idSituacao !== undefined ? { idSituacao } : {}),
          ...(inicio ? { inicio } : {}),
          ...(fim ? { fim } : {}),
          ...(tipoPausa ? { tipoPausa } : {}),
        });
      }
    }

    const effectiveItemTmo = itemTmo || sumTmoStrings(fallbackPrevistoTmos);
    if (effectiveItemTmo) {
      tmos.push(effectiveItemTmo);
    }

    items.push({
      ...(idOSItem ? { idOSItem } : {}),
      servico,
      ...(effectiveItemTmo ? { tmo: effectiveItemTmo } : {}),
      ...(tempoGastoFormatted ? { tempoGasto: tempoGastoFormatted } : {}),
      ...(programacao ? { programacao } : {}),
      tecnicos: parsedTecs,
    });
  }

  return {
    items,
    tecnicosNomes,
    tecnicoIds,
    tmo: sumTmoStrings(tmos),
    ...(bestSituacao ? { situacaoApontamento: bestSituacao } : {}),
    servicosText: Array.from(new Set(servicosNomes)).join('\n'),
  };
}

function cleanModeloDisplayText(raw: string): string {
  const cleaned = cleanMultilineText(raw, false);
  if (!cleaned) return '';
  const match = /^\d+\s*[-–—]\s*(.+)$/.exec(cleaned);
  return match ? match[1].trim() : cleaned;
}

function cleanProprietarioDisplayText(raw: string): string {
  let text = cleanMultilineText(raw, false);
  if (!text) return '';
  const hadLeadingId = /^\d+\s*[-–—]\s*/.test(text);
  if (hadLeadingId) {
    text = text.replace(/^\d+\s*[-–—]\s*/, '').trim();
  }
  const trailingCpfCnpj = /\(\s*\d{2,3}(?:\.?\d{3}){2}(?:\/?\d{4})?-?\d{2}\s*\)\s*$/.exec(text);
  if (trailingCpfCnpj) {
    text = text.slice(0, trailingCpfCnpj.index).trim();
  }
  return text;
}

function extractNestedServicosFallback(obj: Record<string, unknown>): {
  solicitacaoCliente: string;
  descricoesServicos: string;
  tmo: string;
  tipo: string;
  situacaoApontamento?: string;
  totalServico: number;
  totalMercadoria: number;
} {
  const listCandidate = pickField(obj, [
    'servicos',
    'Servicos',
    'osServicos',
    'OSServicos',
    'servicosOS',
    'ServicosOS',
    'listaServicos',
    'ListaServicos',
    'itensServico',
    'ItensServico',
    'ordemServicoServicos',
    'OrdemServicoServicos',
    'itens',
    'Itens',
    'itensos',
    'ItensOS',
    'servicosexecutados',
    'ServicosExecutados',
  ]);
  const apontamentosCandidate = pickField(obj, [
    'apontamentos',
    'Apontamentos',
    'osApontamentos',
    'OSApontamentos',
    'apontamento',
    'Apontamento',
  ]);
  const mercadoriasCandidate = pickField(obj, [
    'mercadorias',
    'Mercadorias',
    'pecas',
    'Pecas',
    'produtos',
    'Produtos',
    'itensmercadoria',
    'ItensMercadoria',
  ]);

  const solicitacoesCliente: string[] = [];
  const descricoesServicos: string[] = [];
  const tmos: unknown[] = [];
  const tipos: string[] = [];
  let situacaoApontamento: string | undefined;
  let totalServico = 0;
  let totalMercadoria = 0;

  if (Array.isArray(listCandidate)) {
    for (const entry of listCandidate) {
      if (!entry || typeof entry !== 'object') continue;
      const item = entry as Record<string, unknown>;
      const solCli = pickString(
        item,
        [
          'solicitacao_cliente',
          'solicitacaocliente',
          'SolicitacaoCliente',
          'SolicitacoesReclamacoesCliente',
          'solicitacoesreclamacoescliente',
          'SolicitacaoReclamacaoCliente',
          'SolicitacoesReclamacoes',
          'solicitacoesreclamacoes',
          'solicitacaoreclamacao',
          'reclamacoescliente',
          'reclamacaocliente',
          'solicitacao',
          'descricaosolicitacao',
        ],
        { preserveLineBreaks: true }
      );
      if (solCli) solicitacoesCliente.push(solCli);

      const descServ = pickString(
        item,
        [
          'descricaoservico',
          'DescricaoServico',
          'servicoaserrealizado',
          'servicosarealizar',
          'servicorealizar',
          'nomeservico',
          'NomeServico',
          'servico',
          'Servico',
          'descricaoitem',
          'DescricaoItem',
          'descricao',
          'Descricao',
          'observacao',
        ],
        { preserveLineBreaks: true }
      );
      if (descServ) descricoesServicos.push(descServ);

      const tmoField = pickField(item, [
        'tmo_servico',
        'tmoservico',
        'TMOServico',
        'tmo',
        'TMO',
        'Tmo',
        'TotalTMO',
        'totaltmo',
        'TempoTMO',
        'tempotmo',
        'TmoTexto',
        'tmoTexto',
        'temposervico',
        'TempoServico',
        'tempopadrao',
        'TempoPadrao',
        'tempo',
        'Tempo',
      ]);
      if (tmoField !== undefined) {
        tmos.push(tmoField);
      } else {
        const tmoMinVal = pickField(item, ['TmoMinutos', 'tmoMinutos', 'tmo_minutos']);
        if (tmoMinVal !== undefined && tmoMinVal !== null) {
          const minsNum = Number(String(tmoMinVal).replace(',', '.'));
          if (Number.isFinite(minsNum) && minsNum > 0) {
            tmos.push(formatMinutesAsHHMM(minsNum));
          }
        } else {
          const hVal = pickField(item, ['TmoHora', 'Hora', 'HoraTmo']);
          const cVal = pickField(item, ['TmoCentesimo', 'Centesimo', 'CentesimoTmo']);
          if (hVal !== undefined || cVal !== undefined) {
            tmos.push({ Hora: hVal ?? 0, Centesimo: cVal ?? 0 });
          } else {
            const tecPrev = pickField(item, ['TMOPrevisto', 'tmoPrevisto', 'tmo_previsto']);
            if (tecPrev !== undefined) tmos.push(tecPrev);
          }
        }
      }

      const tipoVal = pickString(
        item,
        [
          'tipo_os',
          'tipoos',
          'descricaotipoos',
          'ostipotexto',
          'tipoostexto',
          'ostipo',
          'descricaoostipo',
          'tipo',
          'tiposervico',
        ],
        { preferredNestedKeys: ['Texto', 'DescricaoTipoOS', 'Descricao', 'Nome'] }
      );
      if (tipoVal) tipos.push(tipoVal);

      if (!situacaoApontamento) {
        const sitVal = pickString(item, [
          'situacao_apontamento',
          'SituacaoApontamento',
          'DescricaoSituacaoApontamento',
          'StatusApontamento',
          'SituacaoExecucao',
          'Situacao',
        ]);
        if (sitVal && normalizeForSearch(sitVal) !== 'nao informada') {
          situacaoApontamento = sitVal;
        }
      }

      const servVal = parseMoneyBR(
        pickField(item, ['ValorTotal', 'ValorLiquido', 'TotalServico', 'ValorServico', 'Valor'])
      );
      if (servVal > 0) totalServico += servVal;
    }
  }

  const apList = Array.isArray(apontamentosCandidate)
    ? apontamentosCandidate
    : apontamentosCandidate && typeof apontamentosCandidate === 'object'
      ? [apontamentosCandidate]
      : [];
  for (const entry of apList) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    if (!situacaoApontamento) {
      const sitVal = pickString(item, [
        'situacao_apontamento',
        'SituacaoApontamento',
        'DescricaoSituacaoApontamento',
        'StatusApontamento',
        'Situacao',
        'Descricao',
      ]);
      if (sitVal && normalizeForSearch(sitVal) !== 'nao informada') {
        situacaoApontamento = sitVal;
      }
    }
  }

  if (Array.isArray(mercadoriasCandidate)) {
    for (const entry of mercadoriasCandidate) {
      if (!entry || typeof entry !== 'object') continue;
      const item = entry as Record<string, unknown>;
      const mercVal = parseMoneyBR(
        pickField(item, ['ValorTotal', 'ValorLiquido', 'TotalMercadoria', 'ValorMercadoria', 'Valor'])
      );
      if (mercVal > 0) totalMercadoria += mercVal;
    }
  }

  return {
    solicitacaoCliente: Array.from(new Set(solicitacoesCliente)).join('\n'),
    descricoesServicos: Array.from(new Set(descricoesServicos)).join('\n'),
    tmo: sumTmoStrings(tmos),
    tipo: Array.from(new Set(tipos)).join(' / '),
    ...(situacaoApontamento ? { situacaoApontamento } : {}),
    totalServico: Number(totalServico.toFixed(2)),
    totalMercadoria: Number(totalMercadoria.toFixed(2)),
  };
}

export function parseSingleBoxRow(
  raw: unknown,
  index: number,
  extraPeopleMap?: Map<string, ExtraPersonLookupEntry>
): ParsedBoxRow | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = expandNestedOsSections(raw as Record<string, unknown>);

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
  const rawNumericIdCandidate = pickString(obj, [
    'raw_id',
    'rawId',
    'IdOS',
    'id_os',
    'idOS',
    'IdOrdemServico',
    'idOrdemServico',
    'ordem_servico_id',
    'os_id',
    'Id',
    'Chave',
    'Codigo',
  ]);
  const rawId =
    rawNumericIdCandidate && rawNumericIdCandidate !== '0' && /^[a-zA-Z0-9_-]{1,40}$/.test(rawNumericIdCandidate)
      ? rawNumericIdCandidate
      : undefined;
  const id =
    pickString(obj, ['id', 'idos', 'os_id', 'id_os', 'idordemservico', 'ordem_servico_id', 'chave', 'uuid']) ||
    os ||
    String(index + 1);

  const statusRaw = pickString(obj, [
    'status_box',
    'statusbox',
    'status',
    'status_os',
    'statusos',
    'ossituacaotexto',
    'situacao',
    'ossituacao',
    'descricaosituacao',
    'situacaoos',
    'descricaostatus',
    'estado',
    'stage',
  ]);
  const finalizadaProp = pickField(obj, [
    'is_finalizada',
    'isFinalizada',
    'Finalizada',
    'finalizada',
    'Concluida',
    'concluida',
  ]);
  const explicitFinalizada = finalizadaProp === true || finalizadaProp === 'true';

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

  const nestedFallback = extractNestedServicosFallback(obj);
  const apontamentosExtracted = extractApontamentosFromRow(obj, extraPeopleMap);

  const situacaoApontamentoHeader = pickString(obj, [
    'situacao_apontamento',
    'situacaoapontamento',
    'SituacaoApontamento',
    'DescricaoSituacaoApontamento',
    'apontamento_situacao',
    'StatusApontamento',
    'SituacaoApontamentoOS',
    'SituacaoExecucao',
  ]);
  const situacaoApontamento =
    apontamentosExtracted.situacaoApontamento ||
    (situacaoApontamentoHeader &&
    situacaoApontamentoHeader !== '—' &&
    normalizeForSearch(situacaoApontamentoHeader) !== 'nao informada'
      ? situacaoApontamentoHeader
      : nestedFallback.situacaoApontamento);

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

  const tipo =
    pickString(
      obj,
      [
        'tipo_os',
        'tipoos',
        'descricaotipoos',
        'ostipotexto',
        'tipoostexto',
        'ostipo',
        'descricaoostipo',
        'autocompleteostipo',
        'autocompletetipoos',
        'ostipobasetexto',
        'descricaoostipobase',
        'tipobase',
        'ostipobase',
        'osrecepcaotipotexto',
        'recepcaotipotexto',
        'descricaorecepcaotipo',
        'descricaotiporecepcao',
        'osrecepcaotipo',
        'recepcaotipo',
        'tiporecepcao',
        'tipo',
        'tipo_servico',
        'tiposervico',
        'tipo_revisao',
        'servico',
        'servicos',
        'categoria',
      ],
      { preferredNestedKeys: ['Texto', 'DescricaoTipoOS', 'Descricao', 'Nome'] }
    ) || nestedFallback.tipo;

  const clienteRaw = pickString(
    obj,
    [
      'cliente',
      'nomecliente',
      'nome_cliente',
      'cliente_nome',
      'clientenome',
      'pessoaproprietariotexto',
      'pessoaproprietario',
      'nomeproprietario',
      'pessoa',
      'nomepessoa',
      'razaosocial',
      'proprietario',
      'nome',
      'customer',
    ],
    { preferredNestedKeys: ['Texto', 'NomeCliente', 'NomeRazaoSocial', 'NomePessoa', 'Nome'] }
  );
  const cliente = cleanProprietarioDisplayText(clienteRaw);

  const veiculoRaw = pickString(
    obj,
    [
      'modelo',
      'modelotexto',
      'modeloveiculotexto',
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
    { preferredNestedKeys: ['Texto', 'DescricaoModelo', 'Modelo', 'DescricaoVeiculo', 'Descricao'] }
  );
  const veiculo = cleanModeloDisplayText(veiculoRaw);

  let placa = pickString(obj, ['placa', 'placaveiculo', 'placa_veiculo', 'plate']);
  let chassi = pickString(obj, ['chassi', 'chassis', 'chassi_veiculo', 'numerochassi', 'vin']);
  if (!placa || !chassi) {
    const veiculoObj = pickField(obj, ['veiculo', 'bem']);
    if (veiculoObj && typeof veiculoObj === 'object' && !Array.isArray(veiculoObj)) {
      const vRec = veiculoObj as Record<string, unknown>;
      if (!placa) placa = pickString(vRec, ['placa', 'placaveiculo']);
      if (!chassi) chassi = pickString(vRec, ['chassi', 'chassis', 'numerochassi', 'vin']);
    }
  }

  const consultorDetails = extractConsultorDetailsFromRow(obj, 0, extraPeopleMap);
  const consultor = consultorDetails.name;

  // Prioridade 1: campos explícitos de solicitação/reclamação do cliente;
  // Prioridade 2: solicitações nos itens; Prioridade 3: descrições combinadas dos serviços
  const solicitacaoHeaderCliente = pickString(
    obj,
    [
      'SolicitacaoCliente',
      'solicitacaoCliente',
      'solicitacao_cliente',
      'solicitacaocliente',
      'SolicitacoesReclamacoesCliente',
      'solicitacoesReclamacoesCliente',
      'solicitacoesreclamacoescliente',
      'SolicitacaoReclamacaoCliente',
      'SolicitacoesReclamacoes',
      'solicitacoesreclamacoes',
      'solicitacaoreclamacao',
      'reclamacoescliente',
      'reclamacaocliente',
      'solicitacao',
      'descricaosolicitacao',
      'solicitacaoservico',
      'detalhessolicitacao',
      'defeitoreclamado',
      'relatocliente',
      'observacaocliente',
      'observacao',
      'observacoes',
      'obs',
    ],
    { preserveLineBreaks: true }
  );
  const solicitacaoHeaderServicosFallback = pickString(
    obj,
    [
      'servicoaserrealizado',
      'servicosarealizar',
      'servicorealizar',
      'descricaoservico',
      'servicos_solicitados',
      'descricaoproblema',
      'defeito',
      'reclamacao',
      'descricao',
      'request',
    ],
    { preserveLineBreaks: true }
  );
  const cleanHeaderSolicitacao =
    solicitacaoHeaderCliente && solicitacaoHeaderCliente !== '—' ? solicitacaoHeaderCliente : '';
  const cleanHeaderFallback =
    solicitacaoHeaderServicosFallback && solicitacaoHeaderServicosFallback !== '—'
      ? solicitacaoHeaderServicosFallback
      : '';
  const solicitacao =
    cleanHeaderSolicitacao ||
    nestedFallback.solicitacaoCliente ||
    nestedFallback.descricoesServicos ||
    apontamentosExtracted.servicosText ||
    cleanHeaderFallback;

  let tmoDirect = formatTmo(
    pickField(obj, [
      'tmo_servico',
      'tmoservico',
      'TMOServico',
      'tmo',
      'TMO',
      'TmoTexto',
      'tmoTexto',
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
    ])
  );
  if (!tmoDirect) {
    const tmoMinField = pickField(obj, ['TmoMinutos', 'tmoMinutos', 'tmo_minutos']);
    if (tmoMinField !== undefined && tmoMinField !== null) {
      const minsNum = Number(String(tmoMinField).replace(',', '.'));
      if (Number.isFinite(minsNum) && minsNum > 0) {
        tmoDirect = formatMinutesAsHHMM(minsNum);
      }
    }
  }
  if (!tmoDirect) {
    const tmoHoraField = pickField(obj, ['tmohora', 'hora_tmo', 'TmoHora', 'HoraTmo', 'Hora']);
    const tmoCentField = pickField(obj, [
      'tmocentesimo',
      'centesimo_tmo',
      'TmoCentesimo',
      'CentesimoTmo',
      'centesimo',
      'Centesimo',
    ]);
    if (tmoHoraField !== undefined || tmoCentField !== undefined) {
      tmoDirect = formatTmo({ Hora: tmoHoraField ?? 0, Centesimo: tmoCentField ?? 0 });
    }
  }
  const tmo = apontamentosExtracted.tmo || nestedFallback.tmo || tmoDirect;

  const tecnicoDetails = extractTecnicoDetailsFromRow(obj, 0, extraPeopleMap);
  const tecnicoMergedNames: string[] = [];
  const seenRowTec = new Set<string>();
  for (const nameCandidate of [
    ...apontamentosExtracted.tecnicosNomes,
    ...(tecnicoDetails.name !== '—' ? splitUniqueTecnicoNames(tecnicoDetails.name) : []),
  ]) {
    const norm = normalizeForSearch(nameCandidate);
    if (!seenRowTec.has(norm)) {
      seenRowTec.add(norm);
      tecnicoMergedNames.push(nameCandidate);
    }
  }
  const tecnico = tecnicoMergedNames.length > 0 ? tecnicoMergedNames.join(', ') : undefined;
  const mergedTecIds = Array.from(
    new Set([
      ...apontamentosExtracted.tecnicoIds,
      ...(tecnicoDetails.id ? tecnicoDetails.id.split(/\s*,\s*/).filter(Boolean) : []),
    ])
  );
  const tecnicoId = mergedTecIds.length > 0 ? mergedTecIds.join(', ') : undefined;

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

  const totalServicoDirect = parseMoneyBR(
    pickField(obj, [
      'total_servico',
      'totalservico',
      'TotalServico',
      'TotalServicos',
      'ValorTotalServico',
      'ValorTotalServicos',
      'ValorServicos',
      'ValorServico',
      'TotalMaoDeObra',
    ])
  );
  const totalMercadoriaDirect = parseMoneyBR(
    pickField(obj, [
      'total_mercadoria',
      'totalmercadoria',
      'TotalMercadoria',
      'TotalMercadorias',
      'TotalPecas',
      'TotalProdutos',
      'ValorTotalMercadoria',
      'ValorTotalMercadorias',
      'ValorTotalPecas',
      'ValorMercadorias',
      'ValorPecas',
    ])
  );
  const totalServico = totalServicoDirect > 0 ? totalServicoDirect : nestedFallback.totalServico;
  const totalMercadoria =
    totalMercadoriaDirect > 0 ? totalMercadoriaDirect : nestedFallback.totalMercadoria;
  const valorTotalCandidates = [
    'valor_total',
    'valortotal',
    'ValorTotal',
    'TotalGeral',
    'ValorTotalOS',
    'TotalOS',
    'ValorLiquido',
    'Total',
    'ValorTotalContaAReceber',
    'valortotalcontaareceber',
  ];
  let valorTotalDirect = 0;
  for (const key of valorTotalCandidates) {
    const candidateVal = parseMoneyBR(pickField(obj, [key]));
    if (candidateVal > 0) {
      valorTotalDirect = candidateVal;
      break;
    }
  }
  const valorTotal =
    valorTotalDirect > 0
      ? valorTotalDirect
      : Number((totalServico + totalMercadoria).toFixed(2));

  const normalized = normalizeStatusAndFlag(
    statusRaw,
    Boolean(tecnico),
    explicitFinalizada,
    situacaoApontamento
  );
  const dataReferencia =
    extractDateIsoBahia(dataReferenciaRaw) || extractDateIsoBahia(previsaoRaw);

  return {
    id,
    ...(rawId ? { rawId } : {}),
    os,
    status: normalized.status,
    isExplicitBoxStatus: normalized.isExplicitBoxStatus,
    isFinalizada: normalized.isFinalizada,
    explicitDetail,
    ...(situacaoApontamento ? { situacaoApontamento } : {}),
    previsaoRaw,
    previsaoFormatted: formatPrevisaoBahia(previsaoRaw),
    dataReferencia,
    tipo,
    cliente,
    veiculo,
    placa,
    ...(chassi && chassi !== '—' ? { chassi } : {}),
    consultor,
    ...(consultorDetails.id ? { consultorId: consultorDetails.id } : {}),
    ...(consultorDetails.cpf ? { consultorCpf: consultorDetails.cpf } : {}),
    ...(consultorDetails.apelido ? { consultorApelido: consultorDetails.apelido } : {}),
    solicitacao,
    tmo,
    tecnico,
    ...(tecnicoId ? { tecnicoId } : {}),
    itensQtdRaw,
    totalServico,
    totalMercadoria,
    valorTotal,
    ...(apontamentosExtracted.items.length > 0
      ? { apontamentosDetalhes: apontamentosExtracted.items }
      : {}),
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
      ...(parsed.rawId ? { raw_id: parsed.rawId } : {}),
      numero_os: parsed.os,
      status_box: parsed.status,
      ...(parsed.explicitDetail ? { status_detalhe: parsed.explicitDetail } : {}),
      ...(parsed.isFinalizada ? { is_finalizada: true } : {}),
      situacao_apontamento: parsed.situacaoApontamento || 'Não informada',
      previsao_entrega: parsed.previsaoRaw || parsed.previsaoFormatted,
      previsao_hora: parsed.previsaoFormatted,
      ...(parsed.dataReferencia ? { data_referencia: parsed.dataReferencia } : {}),
      tipo_os: parsed.tipo || '—',
      cliente: parsed.cliente || '—',
      modelo: parsed.veiculo || '—',
      placa: parsed.placa || '—',
      ...(parsed.chassi ? { chassi: parsed.chassi } : {}),
      consultor: parsed.consultor || '—',
      ...(parsed.consultorId ? { consultor_id: parsed.consultorId } : {}),
      ...(parsed.consultorCpf ? { consultor_cpf: parsed.consultorCpf } : {}),
      ...(parsed.consultorApelido ? { consultor_apelido: parsed.consultorApelido } : {}),
      solicitacao_cliente: parsed.solicitacao || '—',
      tmo_servico: parsed.tmo || '—',
      tecnico: parsed.tecnico || 'SEM TÉCNICO',
      ...(parsed.tecnicoId ? { tecnico_id: parsed.tecnicoId } : {}),
      ...(parsed.itensQtdRaw ? { itens_qtd: parsed.itensQtdRaw } : {}),
      total_servico: parsed.totalServico,
      total_mercadoria: parsed.totalMercadoria,
      valor_total: parsed.valorTotal,
      ...(parsed.apontamentosDetalhes && parsed.apontamentosDetalhes.length > 0
        ? { apontamentos_detalhes: parsed.apontamentosDetalhes }
        : {}),
    }));
}

const STATUS_PRIORITY: Record<StatusOS, number> = {
  ATRASADA: 5,
  'ENTREGA PRÓXIMA': 4,
  'EM ANDAMENTO': 3,
  PROGRAMADO: 2,
  PRONTA: 1,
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

    const tiposCombinados = Array.from(
      new Set(group.map((r) => r.tipo).filter((t) => Boolean(t) && t !== '—'))
    );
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
    const summedTmo = sumTmoStrings(tmosCombinados);
    const tmo = summedTmo || '—';
    const solicitacao =
      solicitacoesCombinadas.length > 0 ? solicitacoesCombinadas.join('\n') : '—';

    const cliente = group.find((r) => r.cliente && r.cliente !== '—')?.cliente || '—';
    const veiculo = group.find((r) => r.veiculo && r.veiculo !== '—')?.veiculo || '—';
    const placa = group.find((r) => r.placa && r.placa !== '—')?.placa || '—';
    const chassi = group.find((r) => r.chassi && r.chassi !== '—')?.chassi;
    const consultorRow = group.find((r) => r.consultor && r.consultor !== '—');
    const consultor = consultorRow?.consultor || '—';
    const consultorId = consultorRow?.consultorId || group.find((r) => r.consultorId)?.consultorId;
    const consultorCpf = consultorRow?.consultorCpf || group.find((r) => r.consultorCpf)?.consultorCpf;
    const consultorApelido =
      consultorRow?.consultorApelido || group.find((r) => r.consultorApelido)?.consultorApelido;
    const allTecNames: string[] = [];
    const seenGroupTec = new Set<string>();
    const allTecIds: string[] = [];
    const seenGroupTecId = new Set<string>();
    for (const r of group) {
      for (const part of splitUniqueTecnicoNames(r.tecnico)) {
        const norm = normalizeForSearch(part);
        if (!seenGroupTec.has(norm)) {
          seenGroupTec.add(norm);
          allTecNames.push(part);
        }
      }
      if (r.tecnicoId) {
        for (const idPart of r.tecnicoId.split(/\s*,\s*/).filter(Boolean)) {
          if (!seenGroupTecId.has(idPart)) {
            seenGroupTecId.add(idPart);
            allTecIds.push(idPart);
          }
        }
      }
    }
    const tecnico = allTecNames.length > 0 ? allTecNames.join(', ') : undefined;
    const tecnicoId = allTecIds.length > 0 ? allTecIds.join(', ') : undefined;
    const dataReferencia = group.find((r) => r.dataReferencia)?.dataReferencia;
    const rawId = group.find((r) => r.rawId)?.rawId;
    let situacaoApontamento: string | undefined;
    for (const r of group) {
      situacaoApontamento = pickHigherPrioritySituacao(situacaoApontamento, r.situacaoApontamento);
    }
    const finalSituacaoApontamento = situacaoApontamento || 'Não informada';
    const isFinalizada = status === 'PRONTA' || group.some((r) => r.isFinalizada);

    const apontamentosDetalhes = group.find(
      (r) => r.apontamentosDetalhes && r.apontamentosDetalhes.length > 0
    )?.apontamentosDetalhes;

    const totalServico = Math.max(0, ...group.map((r) => r.totalServico || 0));
    const totalMercadoria = Math.max(0, ...group.map((r) => r.totalMercadoria || 0));
    const maxValorTotal = Math.max(0, ...group.map((r) => r.valorTotal || 0));
    const valorTotal =
      maxValorTotal > 0 ? maxValorTotal : Number((totalServico + totalMercadoria).toFixed(2));

    const itensQtd =
      apontamentosDetalhes && apontamentosDetalhes.length > 1
        ? `${apontamentosDetalhes.length} itens`
        : group.length > 1
          ? `${group.length} itens`
          : first.itensQtdRaw;

    return {
      id: first.os ? `os-${first.os}` : first.id,
      ...(rawId ? { rawId } : {}),
      status,
      ...(statusDetalhe ? { statusDetalhe } : {}),
      ...(isFinalizada ? { isFinalizada: true } : {}),
      situacaoApontamento: finalSituacaoApontamento,
      previsao: previsaoRow.previsaoFormatted,
      ...(previsaoRow.previsaoRaw ? { previsaoEntrega: previsaoRow.previsaoRaw } : {}),
      ...(dataReferencia ? { dataReferencia } : {}),
      os: first.os || '—',
      ...(itensQtd ? { itensQtd } : {}),
      tipo,
      cliente,
      veiculo,
      placa,
      ...(chassi ? { chassi } : {}),
      consultor,
      ...(consultorId ? { consultorId } : {}),
      ...(consultorCpf ? { consultorCpf } : {}),
      ...(consultorApelido ? { consultorApelido } : {}),
      solicitacao,
      tmo,
      ...(tecnico ? { tecnico } : {}),
      ...(tecnicoId ? { tecnicoId } : {}),
      totalServico,
      totalMercadoria,
      valorTotal,
      ...(apontamentosDetalhes ? { apontamentosDetalhes } : {}),
    };
  });
}

export function isGarantiaOrder(item: { tipo?: string; solicitacao?: string }): boolean {
  const normTipo = normalizeForSearch(item.tipo || '');
  if (normTipo.includes('garantia')) {
    return true;
  }
  const cleanTipo = (item.tipo || '').trim();
  if (!cleanTipo || cleanTipo === '—') {
    const normSolic = normalizeForSearch(item.solicitacao || '');
    return /\bgarantia\b/.test(normSolic);
  }
  return false;
}

export interface BoxTipoFilterOption {
  value: string;
  label: string;
  count: number;
}

export function getBoxTipoFilterOptions(
  orders: Array<{ tipo?: string; solicitacao?: string }>
): BoxTipoFilterOption[] {
  let garantiaCount = 0;
  const otherCounts = new Map<string, { label: string; count: number }>();

  for (const item of orders) {
    if (isGarantiaOrder(item)) {
      garantiaCount += 1;
      continue;
    }
    const rawTipo = (item.tipo || '').trim();
    if (!rawTipo || rawTipo === '—') continue;
    const normKey = normalizeForSearch(rawTipo);
    if (!normKey) continue;
    const existing = otherCounts.get(normKey);
    if (existing) {
      existing.count += 1;
    } else {
      otherCounts.set(normKey, { label: rawTipo, count: 1 });
    }
  }

  const others = Array.from(otherCounts.entries())
    .map(([key, info]) => ({
      value: `TIPO:${key}`,
      label: info.label,
      count: info.count,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));

  return [
    {
      value: 'GARANTIA',
      label: 'Garantia',
      count: garantiaCount,
    },
    ...others,
  ];
}

export function matchesTipoFilter(
  item: { tipo?: string; solicitacao?: string },
  filtroTipo: string
): boolean {
  if (!filtroTipo || filtroTipo === 'TODOS') return true;
  if (filtroTipo === 'GARANTIA') return isGarantiaOrder(item);
  if (filtroTipo.startsWith('TIPO:')) {
    const expectedNorm = filtroTipo.slice(5);
    return normalizeForSearch(item.tipo || '') === expectedNorm && !isGarantiaOrder(item);
  }
  return normalizeForSearch(item.tipo || '').includes(normalizeForSearch(filtroTipo));
}

