import net from 'node:net';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  ensureDatabaseSeeded,
  getIntegrationRow,
  getLastPriceSync,
  upsertSettingValue,
} from '../db/repository.ts';
import { integrations, partPrices, parts } from '../db/schema.ts';
import {
  buildBrazilDayRangeIso,
  buildConsultorPeopleMap,
  collectUnresolvedMicroWorkPersonIds,
  CONSULTOR_CATALOG,
  type ExtraPersonLookupEntry,
  extractOrdersArrayFromPayload,
  isValidIsoDateString,
  normalizeBoxRowsToCanonical,
  normalizeForSearch,
  resolveConsultorInfo,
} from '../utils/boxNormalize.ts';

export const DEFAULT_MICROWORK_BASE_URL = 'https://microworkcloud.com.br';
export const DEFAULT_MICROWORK_SCHEMA = 'org000485';
export const DEFAULT_MICROWORK_COMPANY_ID = '3';
export const MICROWORK_TEST_PART_CODE = '90401';

let runtimeMicroWorkTokenState: { token: string; sourceBase: string; updatedAt: number } | null = null;

export function captureMicroWorkNewToken(headers: Headers, sourceBase?: string): void {
  const newToken = headers.get('x-new-token') || headers.get('X-New-Token');
  const cleaned = normalizeBearerToken(newToken);
  if (cleaned && cleaned.length > 10) {
    runtimeMicroWorkTokenState = {
      token: cleaned,
      sourceBase: sourceBase ?? runtimeMicroWorkTokenState?.sourceBase ?? '',
      updatedAt: Date.now(),
    };
  }
}

export function getEffectiveMicroWorkToken(dbToken?: string | null): string {
  const baseToken = normalizeBearerToken(process.env.MICROWORK_TOKEN || dbToken || '');
  if (runtimeMicroWorkTokenState?.token) {
    if (!baseToken || runtimeMicroWorkTokenState.sourceBase === baseToken) {
      return runtimeMicroWorkTokenState.token;
    }
    runtimeMicroWorkTokenState = null;
  }
  return baseToken;
}

// Fila/mutex global de sessão MicroWork para impedir chamadas paralelas no mesmo token/cookie (HTTP 409)
let microWorkSessionTail: Promise<void> = Promise.resolve();
let lastMicroWorkCallEndedAt = 0;
const MICROWORK_MIN_GAP_MS = 120;

export function enqueueMicroWorkSessionCall<T>(task: () => Promise<T>): Promise<T> {
  const run = microWorkSessionTail.then(async () => {
    const elapsed = Date.now() - lastMicroWorkCallEndedAt;
    if (elapsed < MICROWORK_MIN_GAP_MS) {
      await new Promise((resolve) => setTimeout(resolve, MICROWORK_MIN_GAP_MS - elapsed));
    }
    try {
      return await task();
    } finally {
      lastMicroWorkCallEndedAt = Date.now();
    }
  });
  microWorkSessionTail = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

export interface SyncResult {
  success: boolean;
  timestamp: string;
  updatedCount: number;
  preservedCount: number;
  message: string;
}

export interface MicroWorkConnectionTestResult {
  ok: boolean;
  status?: number;
  message: string;
}

interface StoredMicroWorkConfig {
  auto_sync_enabled?: boolean;
  update_mode?: 'manual' | 'auto_api';
  endpoint_url?: string;
  schema?: string;
  company_id?: string | number;
  frequency?: 'daily' | 'weekly';
  last_sync_at?: string;
  last_sync_result?: string;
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

export function normalizeBearerToken(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .replace(/^(bearer\s+)+/i, '')
    .trim();
}

export function normalizeMicroWorkSchema(raw?: string | null): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[\r\n]/g, '');
  return cleaned || DEFAULT_MICROWORK_SCHEMA;
}

export function normalizeMicroWorkCompanyId(raw?: string | number | null): string {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/[^\d]/g, '');
  return cleaned || DEFAULT_MICROWORK_COMPANY_ID;
}

export function isBlockedMicroWorkHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!lower) return true;
  if (
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower === 'metadata.google.internal'
  ) {
    return true;
  }

  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const octets = lower.split('.').map(Number);
    if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = octets;
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  } else if (ipVersion === 6) {
    if (
      lower === '::1' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd')
    ) {
      return true;
    }
  }
  return false;
}

export function normalizeMicroWorkBaseUrl(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return DEFAULT_MICROWORK_BASE_URL;

  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error('URL Base da API MicroWork inválida.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('A URL Base da API MicroWork deve usar protocolo http ou https.');
  }

  if (isBlockedMicroWorkHost(parsed.hostname)) {
    throw new Error('Host da URL Base da API MicroWork não permitido.');
  }

  let cleanPath = parsed.pathname.replace(/\/+$/, '');
  const apiIdx = cleanPath.toLowerCase().indexOf('/api/mercadoria');
  if (apiIdx >= 0) {
    cleanPath = cleanPath.slice(0, apiIdx);
  }
  return `${parsed.origin}${cleanPath}`;
}

export function buildMicroWorkHeaders(token: string, schema: string): Record<string, string> {
  const cleanToken = normalizeBearerToken(token);
  const cleanSchema = normalizeMicroWorkSchema(schema);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'x-schema': cleanSchema,
  };
  if (cleanToken) {
    headers.Authorization = `Bearer ${cleanToken}`;
  }
  return headers;
}

function normalizeCode(code: string): string {
  return String(code || '')
    .replace(/\s+/g, '')
    .trim()
    .toUpperCase();
}

function getPropertyCaseInsensitive(
  obj: Record<string, unknown>,
  targetKeys: string[]
): { found: boolean; value: unknown } {
  const normalizedMap = new Map<string, unknown>();
  for (const [k, v] of Object.entries(obj)) {
    normalizedMap.set(k.toLowerCase(), v);
  }
  for (const key of targetKeys) {
    const lower = key.toLowerCase();
    if (normalizedMap.has(lower)) {
      return { found: true, value: normalizedMap.get(lower) };
    }
  }
  return { found: false, value: undefined };
}

function stripHtmlAndTruncate(raw: string, maxLen = 220): string {
  const noTags = raw
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!noTags) return '';
  return noTags.length > maxLen ? `${noTags.slice(0, maxLen)}...` : noTags;
}

function extractErrorDetail(parsed: unknown, rawText: string): string {
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const candidate =
      obj.message ??
      obj.Message ??
      obj.error ??
      obj.Error ??
      obj.detail ??
      obj.Detail ??
      obj.title ??
      obj.Title;
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim().slice(0, 220);
    }
    if (Array.isArray(obj.errors) && obj.errors.length > 0) {
      return String(obj.errors[0]).slice(0, 220);
    }
  }
  return stripHtmlAndTruncate(rawText, 220);
}

interface HttpJsonResult {
  ok: boolean;
  status?: number;
  statusText?: string;
  data?: unknown;
  errorMessage?: string;
  networkError?: boolean;
}

async function fetchMicroWorkJson(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 10000
): Promise<HttpJsonResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    captureMicroWorkNewToken(resp.headers);
    const rawText = await resp.text();
    let parsed: unknown = undefined;
    let jsonValid = false;
    if (rawText.trim().length > 0) {
      try {
        parsed = JSON.parse(rawText);
        jsonValid = true;
      } catch {
        jsonValid = false;
      }
    } else if (resp.ok) {
      parsed = [];
      jsonValid = true;
    }

    if (!resp.ok) {
      const detail = extractErrorDetail(parsed, rawText);
      const authHint =
        resp.status === 401
          ? 'token expirado ou inválido'
          : resp.status === 403
            ? 'acesso negado para este schema/empresa'
            : '';
      const statusLabel = `HTTP ${resp.status}${
        authHint ? ` (${authHint})` : resp.statusText ? ` (${resp.statusText})` : ''
      }`;
      return {
        ok: false,
        status: resp.status,
        statusText: resp.statusText,
        data: parsed,
        errorMessage: detail ? `${statusLabel}: ${detail}` : statusLabel,
      };
    }

    if (!jsonValid) {
      const looksHtml = /<!doctype|<html/i.test(rawText);
      return {
        ok: false,
        status: resp.status,
        statusText: resp.statusText,
        errorMessage: looksHtml
          ? `HTTP ${resp.status}, porém a resposta veio em HTML em vez de JSON. Verifique a URL Base e o token.`
          : `HTTP ${resp.status}, porém a resposta não é um JSON válido.`,
      };
    }

    return {
      ok: true,
      status: resp.status,
      statusText: resp.statusText,
      data: parsed,
    };
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'AbortError'
        ? 'Tempo limite excedido (timeout) ao conectar com a API MicroWork.'
        : err instanceof Error
          ? err.message
          : 'Erro de rede ao conectar com o MicroWork.';
    return {
      ok: false,
      networkError: true,
      errorMessage: msg,
    };
  } finally {
    clearTimeout(timer);
  }
}

function unwrapArray(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) {
    return payload.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'));
  }
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const candidateKeys = [
      'data',
      'Data',
      'items',
      'Items',
      'result',
      'Result',
      'Resultado',
      'resultado',
      'lista',
      'Lista',
      'records',
      'value',
      'GridSaldo',
      'gridSaldo',
    ];
    for (const key of candidateKeys) {
      if (Array.isArray(obj[key])) {
        return (obj[key] as unknown[]).filter(
          (x): x is Record<string, unknown> => Boolean(x && typeof x === 'object')
        );
      }
    }
    return [obj];
  }
  return [];
}

function parseMicroWorkNumber(val: unknown): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;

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
  return Number.isFinite(num) ? num : null;
}

function findExactMercadoriaMatch(
  items: Record<string, unknown>[],
  partCode: string
): { idMercadoriaBase: string } | null {
  const targetTrimmed = partCode.trim().toUpperCase();
  const targetNormalized = normalizeCode(partCode);

  const readCode = (item: Record<string, unknown>): string => {
    const { value } = getPropertyCaseInsensitive(item, [
      'CodigoMercadoria',
      'Codigo',
      'CodigoProduto',
    ]);
    return value == null ? '' : String(value);
  };

  const readIdBase = (item: Record<string, unknown>): string => {
    const { value } = getPropertyCaseInsensitive(item, [
      'IdMercadoriaBase',
      'IdMercadoria',
      'Id',
    ]);
    if (value === null || value === undefined) return '';
    const str = String(value).trim();
    return str && str !== '0' ? str : '';
  };

  let matched = items.find((item) => readCode(item).trim().toUpperCase() === targetTrimmed);
  if (!matched) {
    matched = items.find((item) => normalizeCode(readCode(item)) === targetNormalized);
  }
  if (!matched) return null;

  const idMercadoriaBase = readIdBase(matched);
  return idMercadoriaBase ? { idMercadoriaBase } : null;
}

function extractValorBaseVendaForCompany(
  payload: unknown,
  companyId: string
): { salePrice: number | null; companyMatched: boolean } {
  const rows = unwrapArray(payload);
  if (rows.length === 0) {
    return { salePrice: null, companyMatched: false };
  }

  const readCompanyId = (row: Record<string, unknown>): string => {
    const { value } = getPropertyCaseInsensitive(row, [
      'IdEmpresa',
      'EmpresaId',
      'CodigoEmpresa',
      'Empresa',
    ]);
    if (value === null || value === undefined) return '';
    return String(value).trim();
  };

  const targetCompanyNum = Number(companyId);
  let targetRow = rows.find((row) => {
    const rowCompany = readCompanyId(row);
    if (!rowCompany) return false;
    if (rowCompany === companyId) return true;
    const rowCompanyNum = Number(rowCompany);
    return (
      Number.isFinite(targetCompanyNum) &&
      Number.isFinite(rowCompanyNum) &&
      rowCompanyNum === targetCompanyNum
    );
  });

  if (!targetRow) {
    const anyHasCompanyId = rows.some((row) => readCompanyId(row) !== '');
    if (!anyHasCompanyId) {
      targetRow = rows[0];
    }
  }

  if (!targetRow) {
    return { salePrice: null, companyMatched: false };
  }

  // Lê prioritariamente ValorBaseVenda (ou valorbasevenda); só recorre a aliases de venda se a chave não existir no registro
  const baseVendaProp = getPropertyCaseInsensitive(targetRow, ['ValorBaseVenda']);
  if (baseVendaProp.found) {
    const parsed = parseMicroWorkNumber(baseVendaProp.value);
    if (parsed !== null && parsed > 0) {
      return { salePrice: Number(parsed.toFixed(2)), companyMatched: true };
    }
    return { salePrice: null, companyMatched: true };
  }

  const fallbackProp = getPropertyCaseInsensitive(targetRow, [
    'ValorVenda',
    'PrecoVenda',
    'ValorVendaVarejo',
  ]);
  if (fallbackProp.found) {
    const parsed = parseMicroWorkNumber(fallbackProp.value);
    if (parsed !== null && parsed > 0) {
      return { salePrice: Number(parsed.toFixed(2)), companyMatched: true };
    }
  }

  return { salePrice: null, companyMatched: true };
}

export async function testMicroWorkConnection(params: {
  baseUrl?: string | null;
  schema?: string | null;
  companyId?: string | number | null;
  token?: string | null;
}): Promise<MicroWorkConnectionTestResult> {
  let baseUrl: string;
  try {
    baseUrl = normalizeMicroWorkBaseUrl(params.baseUrl);
  } catch (err) {
    return {
      ok: false,
      status: 400,
      message: err instanceof Error ? err.message : 'URL Base da API MicroWork inválida.',
    };
  }

  const schema = normalizeMicroWorkSchema(params.schema);
  const companyId = normalizeMicroWorkCompanyId(params.companyId);
  const token = normalizeBearerToken(params.token);

  if (!token) {
    return {
      ok: false,
      message: 'Token Bearer do MicroWork não informado. Cole o token no campo acima antes de testar.',
    };
  }

  const testUrl = `${baseUrl}/api/mercadoria/obtermercadoriascomboboxsimples?texto=${encodeURIComponent(
    MICROWORK_TEST_PART_CODE
  )}&idEmpresa=${encodeURIComponent(companyId)}`;

  const headers = buildMicroWorkHeaders(token, schema);
  const result = await fetchMicroWorkJson(testUrl, headers, 12000);

  if (!result.ok) {
    return {
      ok: false,
      status: result.status,
      message: result.errorMessage || 'Falha ao consultar API MicroWork.',
    };
  }

  const items = unwrapArray(result.data);
  const matched = findExactMercadoriaMatch(items, MICROWORK_TEST_PART_CODE);

  return {
    ok: true,
    status: result.status,
    message: matched
      ? `Conexão OK (HTTP ${result.status}) · Schema "${schema}" · Empresa ${companyId} · Item teste ${MICROWORK_TEST_PART_CODE} localizado (IdMercadoriaBase: ${matched.idMercadoriaBase}).`
      : `Conexão OK (HTTP ${result.status}) · Schema "${schema}" · Empresa ${companyId} · ${items.length} registro(s) retornado(s) para texto=${MICROWORK_TEST_PART_CODE}.`,
  };
}

type PartLookupStatus =
  | 'updated'
  | 'manual'
  | 'not_found'
  | 'company_not_found'
  | 'zero_or_null'
  | 'request_error';

interface PartLookupOutcome {
  code: string;
  mode: string;
  currentPrice: number;
  outcomeType: PartLookupStatus;
  salePrice: number | null;
  errorDetail?: string;
  fatalError?: string;
  fatalStatus?: number;
}

export async function syncMicroWorkPrices(manualTrigger = false): Promise<SyncResult> {
  const nowIso = new Date().toISOString();
  await ensureDatabaseSeeded();

  const row = await getIntegrationRow('microwork');
  const config = safeJsonParse<StoredMicroWorkConfig>(row?.configJson, {
    auto_sync_enabled: true,
    update_mode: 'auto_api',
    endpoint_url: DEFAULT_MICROWORK_BASE_URL,
    schema: DEFAULT_MICROWORK_SCHEMA,
    company_id: DEFAULT_MICROWORK_COMPANY_ID,
    frequency: 'weekly',
  });

  const token = normalizeBearerToken(row?.secretValue || process.env.MICROWORK_TOKEN || '');
  const schema = normalizeMicroWorkSchema(config.schema);
  const companyId = normalizeMicroWorkCompanyId(config.company_id);

  let baseUrl = DEFAULT_MICROWORK_BASE_URL;
  let urlErrorMsg = '';
  try {
    baseUrl = normalizeMicroWorkBaseUrl(config.endpoint_url);
  } catch (err) {
    urlErrorMsg = err instanceof Error ? err.message : 'URL Base da API MicroWork inválida.';
  }

  const allParts = await db
    .select({ code: parts.code, price: parts.price, mode: parts.mode })
    .from(parts);

  const persistFailureState = async (message: string, statusLabel: string) => {
    await db.transaction(async (tx) => {
      await tx.update(parts).set({ syncStatus: 'Manual (preservado)' }).where(eq(parts.mode, 'manual'));
      await tx.update(parts).set({ syncStatus: statusLabel }).where(eq(parts.mode, 'auto'));

      const updatedConfig = {
        ...config,
        endpoint_url: baseUrl,
        schema,
        company_id: companyId,
        last_sync_at: nowIso,
        last_sync_result: message,
      };
      await tx
        .update(integrations)
        .set({ configJson: JSON.stringify(updatedConfig), updatedAt: nowIso })
        .where(eq(integrations.key, 'microwork'));
    });

    await upsertSettingValue('last_price_sync', JSON.stringify({ timestamp: nowIso }));
  };

  if (urlErrorMsg) {
    const message = `${urlErrorMsg} Últimos preços salvos mantidos com segurança.`;
    await persistFailureState(message, 'URL inválida · mantido');
    return {
      success: false,
      timestamp: nowIso,
      updatedCount: 0,
      preservedCount: allParts.length,
      message,
    };
  }

  if (!token) {
    const message = manualTrigger
      ? 'Token Bearer do MicroWork não configurado. Últimos preços salvos mantidos com segurança.'
      : 'Rotina periódica executada: token MicroWork não configurado, últimos preços salvos mantidos.';
    await persistFailureState(message, 'Token não configurado · mantido');
    return {
      success: false,
      timestamp: nowIso,
      updatedCount: 0,
      preservedCount: allParts.length,
      message,
    };
  }

  const headers = buildMicroWorkHeaders(token, schema);

  // Passo inicial de verificação rápida com a 1ª peça automática para detectar token expirado/inválido (HTTP 401/403) ou falha de URL
  const firstAutoPart = allParts.find((p) => p.mode !== 'manual') || allParts[0];
  if (firstAutoPart) {
    const probeUrl = `${baseUrl}/api/mercadoria/obtermercadoriascomboboxsimples?texto=${encodeURIComponent(
      firstAutoPart.code.trim()
    )}&idEmpresa=${encodeURIComponent(companyId)}`;
    const probe = await fetchMicroWorkJson(probeUrl, headers, 10000);
    if (!probe.ok) {
      const errDetail = probe.errorMessage || 'Falha na consulta ao MicroWork.';
      const partLabel =
        probe.status === 401
          ? 'HTTP 401 (token expirado/inválido) · mantido'
          : probe.status === 403
            ? 'HTTP 403 (sem permissão) · mantido'
            : `Erro ${probe.status ? `HTTP ${probe.status}` : 'de rede'} · mantido`;
      const message = `Falha ao consultar MicroWork (${errDetail}). Últimos preços salvos mantidos.`;
      await persistFailureState(message, partLabel);
      return {
        success: false,
        timestamp: nowIso,
        updatedCount: 0,
        preservedCount: allParts.length,
        message,
      };
    }
  }

  const outcomes: PartLookupOutcome[] = new Array(allParts.length);
  let nextIndex = 0;
  let fatalAbort: { message: string; status?: number } | null = null;
  const CONCURRENCY = 6;

  const lookupSinglePart = async (part: {
    code: string;
    price: number;
    mode: string;
  }): Promise<PartLookupOutcome> => {
    // Peças em modo Manual nunca são sobrescritas
    if (part.mode === 'manual') {
      return {
        code: part.code,
        mode: part.mode,
        currentPrice: part.price,
        outcomeType: 'manual',
        salePrice: null,
      };
    }

    const cleanPartCode = part.code.trim();
    if (!cleanPartCode) {
      return {
        code: part.code,
        mode: part.mode,
        currentPrice: part.price,
        outcomeType: 'not_found',
        salePrice: null,
      };
    }

    // Passo 1: Descobrir IdMercadoriaBase em obtermercadoriascomboboxsimples
    const step1Url = `${baseUrl}/api/mercadoria/obtermercadoriascomboboxsimples?texto=${encodeURIComponent(
      cleanPartCode
    )}&idEmpresa=${encodeURIComponent(companyId)}`;
    const step1 = await fetchMicroWorkJson(step1Url, headers, 10000);
    if (!step1.ok) {
      if (step1.status === 401 || step1.status === 403) {
        return {
          code: part.code,
          mode: part.mode,
          currentPrice: part.price,
          outcomeType: 'request_error',
          salePrice: null,
          fatalError: step1.errorMessage,
          fatalStatus: step1.status,
        };
      }
      return {
        code: part.code,
        mode: part.mode,
        currentPrice: part.price,
        outcomeType: 'request_error',
        salePrice: null,
        errorDetail: step1.errorMessage,
      };
    }

    const step1Items = unwrapArray(step1.data);
    const match = findExactMercadoriaMatch(step1Items, cleanPartCode);
    if (!match) {
      return {
        code: part.code,
        mode: part.mode,
        currentPrice: part.price,
        outcomeType: 'not_found',
        salePrice: null,
      };
    }

    // Passo 2: Obter ValorBaseVenda em consultagerencial/obtergridsaldo/{IdMercadoriaBase}/{idEmpresa}/true/true/true
    const step2Url = `${baseUrl}/api/mercadoria/consultagerencial/obtergridsaldo/${encodeURIComponent(
      match.idMercadoriaBase
    )}/${encodeURIComponent(companyId)}/true/true/true`;
    const step2 = await fetchMicroWorkJson(step2Url, headers, 10000);
    if (!step2.ok) {
      if (step2.status === 401 || step2.status === 403) {
        return {
          code: part.code,
          mode: part.mode,
          currentPrice: part.price,
          outcomeType: 'request_error',
          salePrice: null,
          fatalError: step2.errorMessage,
          fatalStatus: step2.status,
        };
      }
      return {
        code: part.code,
        mode: part.mode,
        currentPrice: part.price,
        outcomeType: 'request_error',
        salePrice: null,
        errorDetail: step2.errorMessage,
      };
    }

    const { salePrice, companyMatched } = extractValorBaseVendaForCompany(step2.data, companyId);
    if (!companyMatched) {
      return {
        code: part.code,
        mode: part.mode,
        currentPrice: part.price,
        outcomeType: 'company_not_found',
        salePrice: null,
      };
    }

    if (salePrice === null || !Number.isFinite(salePrice) || salePrice <= 0) {
      return {
        code: part.code,
        mode: part.mode,
        currentPrice: part.price,
        outcomeType: 'zero_or_null',
        salePrice: null,
      };
    }

    return {
      code: part.code,
      mode: part.mode,
      currentPrice: part.price,
      outcomeType: 'updated',
      salePrice,
    };
  };

  const worker = async () => {
    while (true) {
      if (fatalAbort) return;
      const idx = nextIndex;
      nextIndex += 1;
      if (idx >= allParts.length) return;
      const outcome = await lookupSinglePart(allParts[idx]);
      outcomes[idx] = outcome;
      if (outcome.fatalError && !fatalAbort) {
        fatalAbort = { message: outcome.fatalError, status: outcome.fatalStatus };
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, Math.max(1, allParts.length)) }, () => worker())
  );

  if (fatalAbort) {
    const errInfo = fatalAbort as { message: string; status?: number };
    const statusLabel =
      errInfo.status === 401
        ? 'HTTP 401 (token expirado/inválido) · mantido'
        : 'HTTP 403 (sem permissão) · mantido';
    const message = `Falha de autenticação no MicroWork (${errInfo.message}). Últimos preços salvos mantidos.`;
    await persistFailureState(message, statusLabel);
    return {
      success: false,
      timestamp: nowIso,
      updatedCount: 0,
      preservedCount: allParts.length,
      message,
    };
  }

  let updatedCount = 0;
  let preservedCount = 0;
  let manualCount = 0;
  const notFoundCodes: string[] = [];
  const companyNotFoundCodes: string[] = [];
  const zeroOrNullCodes: string[] = [];
  const errorCodes: string[] = [];

  await db.transaction(async (tx) => {
    for (const outcome of outcomes) {
      if (!outcome) continue;

      if (outcome.outcomeType === 'manual') {
        preservedCount += 1;
        manualCount += 1;
        await tx
          .update(parts)
          .set({ syncStatus: 'Manual (preservado)' })
          .where(eq(parts.code, outcome.code));
        continue;
      }

      if (
        outcome.outcomeType === 'updated' &&
        outcome.salePrice !== null &&
        Number.isFinite(outcome.salePrice) &&
        outcome.salePrice > 0
      ) {
        updatedCount += 1;
        await tx
          .update(parts)
          .set({
            price: outcome.salePrice,
            microworkPrice: outcome.salePrice,
            syncStatus: 'Atualizado MicroWork (ValorBaseVenda)',
            updatedAt: nowIso,
          })
          .where(eq(parts.code, outcome.code));
        await tx.insert(partPrices).values({
          partCode: outcome.code,
          price: outcome.salePrice,
          updatedAt: nowIso,
          source: 'microwork',
        });
        continue;
      }

      preservedCount += 1;
      let syncLabel = 'Preservado';
      if (outcome.outcomeType === 'not_found') {
        notFoundCodes.push(outcome.code);
        syncLabel = 'Código não encontrado · mantido';
      } else if (outcome.outcomeType === 'company_not_found') {
        companyNotFoundCodes.push(outcome.code);
        syncLabel = `Empresa ${companyId} sem registro · mantido`;
      } else if (outcome.outcomeType === 'zero_or_null') {
        zeroOrNullCodes.push(outcome.code);
        syncLabel = 'ValorBaseVenda nulo/zerado · mantido';
      } else {
        errorCodes.push(outcome.code);
        syncLabel = outcome.errorDetail
          ? `Erro (${outcome.errorDetail.slice(0, 48)}) · mantido`
          : 'Erro na consulta · mantido';
      }

      await tx
        .update(parts)
        .set({
          microworkPrice: null,
          syncStatus: syncLabel,
        })
        .where(eq(parts.code, outcome.code));
    }
  });

  const formatSample = (codes: string[]) =>
    codes.length <= 3 ? codes.join(', ') : `${codes.slice(0, 3).join(', ')}...`;

  const reasons: string[] = [];
  if (manualCount > 0) reasons.push(`Manual: ${manualCount}`);
  if (notFoundCodes.length > 0) {
    reasons.push(`Código não encontrado: ${notFoundCodes.length} (${formatSample(notFoundCodes)})`);
  }
  if (companyNotFoundCodes.length > 0) {
    reasons.push(
      `Empresa ${companyId} ausente no grid: ${companyNotFoundCodes.length} (${formatSample(
        companyNotFoundCodes
      )})`
    );
  }
  if (zeroOrNullCodes.length > 0) {
    reasons.push(
      `ValorBaseVenda nulo/zerado: ${zeroOrNullCodes.length} (${formatSample(zeroOrNullCodes)})`
    );
  }
  if (errorCodes.length > 0) {
    reasons.push(`Erro na consulta: ${errorCodes.length} (${formatSample(errorCodes)})`);
  }

  const reasonSummary = reasons.length > 0 ? ` Motivos (preço mantido) — ${reasons.join('; ')}.` : '';
  const allAutoErrored =
    updatedCount === 0 && errorCodes.length > 0 && errorCodes.length === allParts.length - manualCount;
  const message = `Sincronização concluída (${schema} · Empresa ${companyId}): ${updatedCount} atualizada(s), ${preservedCount} preservada(s).${reasonSummary}`;

  const updatedConfig = {
    ...config,
    endpoint_url: baseUrl,
    schema,
    company_id: companyId,
    last_sync_at: nowIso,
    last_sync_result: message,
  };
  await db
    .update(integrations)
    .set({ configJson: JSON.stringify(updatedConfig), updatedAt: nowIso })
    .where(eq(integrations.key, 'microwork'));
  await upsertSettingValue('last_price_sync', JSON.stringify({ timestamp: nowIso }));

  return {
    success: !allAutoErrored,
    timestamp: nowIso,
    updatedCount,
    preservedCount,
    message,
  };
}

export function startWeeklySyncScheduler() {
  const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

  const checkAndRun = async () => {
    try {
      const row = await getIntegrationRow('microwork');
      if (!row) return;
      const cfg = safeJsonParse<StoredMicroWorkConfig>(row.configJson, {});
      if (!cfg.auto_sync_enabled || cfg.update_mode !== 'auto_api') return;

      const lastSync = new Date(cfg.last_sync_at || (await getLastPriceSync())).getTime();
      const intervalMs =
        cfg.frequency === 'daily' ? 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
      if (Date.now() - lastSync >= intervalMs) {
        await syncMicroWorkPrices(false);
      }
    } catch (e) {
      console.error('Erro na rotina periódica MicroWork:', e);
    }
  };

  setInterval(() => {
    void checkAndRun();
  }, SIX_HOURS_MS);
}

export interface MicroWorkBoxGridResponse {
  ok: boolean;
  status: number;
  code?:
    | 'MICROWORK_TOKEN_MISSING'
    | 'MICROWORK_AUTH_ERROR'
    | 'MICROWORK_FORBIDDEN'
    | 'MICROWORK_CONFLICT'
    | 'MICROWORK_NETWORK_ERROR'
    | 'MICROWORK_ERROR';
  data?: unknown;
  errorMessage?: string;
}

function parseOptionalIsoDate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const ms = Date.parse(trimmed);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString();
}

function resolveBoxGridTargetUrl(baseUrl: string): string {
  const override =
    process.env.MICROWORK_API_URL?.trim() || process.env.MICROWORK_BOX_GRID_URL?.trim();
  if (!override) {
    return `${baseUrl}/api/servico/os/grid/obtergrid`;
  }
  let parsed: URL;
  try {
    parsed = new URL(override);
  } catch {
    throw new Error('URL configurada para o BOX MicroWork inválida.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('A URL do BOX MicroWork deve usar protocolo http ou https.');
  }
  if (isBlockedMicroWorkHost(parsed.hostname)) {
    throw new Error('Host configurado para o BOX MicroWork não permitido.');
  }
  return parsed.toString();
}

function sanitizeMicroWorkCookie(raw?: string | null): string {
  return String(raw || '')
    .replace(/[\r\n]/g, '')
    .trim();
}

let inFlightBoxGridPromise: Promise<MicroWorkBoxGridResponse> | null = null;

export async function fetchMicroWorkBoxOsGrid(params?: {
  date?: unknown;
  periodoInicial?: unknown;
  periodoFinal?: unknown;
  skip?: unknown;
  take?: unknown;
}): Promise<MicroWorkBoxGridResponse> {
  if (inFlightBoxGridPromise) {
    return inFlightBoxGridPromise;
  }

  const run = (async (): Promise<MicroWorkBoxGridResponse> => {
    const rawDate =
      params?.date !== undefined && params?.date !== null ? String(params.date).trim() : '';
    if (rawDate && !isValidIsoDateString(rawDate)) {
      return {
        ok: false,
        status: 400,
        code: 'MICROWORK_ERROR',
        errorMessage: 'Data inválida para consulta do BOX. Utilize o formato AAAA-MM-DD.',
      };
    }

    await ensureDatabaseSeeded();

    const row = await getIntegrationRow('microwork');
    const config = safeJsonParse<StoredMicroWorkConfig>(row?.configJson, {
      endpoint_url: DEFAULT_MICROWORK_BASE_URL,
      schema: DEFAULT_MICROWORK_SCHEMA,
      company_id: DEFAULT_MICROWORK_COMPANY_ID,
    });

    const baseUrl = normalizeMicroWorkBaseUrl(
      process.env.MICROWORK_BASE_URL?.trim() || config.endpoint_url
    );
    const targetUrl = resolveBoxGridTargetUrl(baseUrl);
    const schema = normalizeMicroWorkSchema(process.env.MICROWORK_SCHEMA?.trim() || config.schema);
    const companyIdStr = normalizeMicroWorkCompanyId(
      process.env.MICROWORK_COMPANY_ID?.trim() || config.company_id
    );
    const companyIdNum = Number.parseInt(companyIdStr, 10) || 3;
    const baseToken = normalizeBearerToken(process.env.MICROWORK_TOKEN || row?.secretValue || '');
    const token = getEffectiveMicroWorkToken(row?.secretValue);
    const cookie = sanitizeMicroWorkCookie(process.env.MICROWORK_COOKIE);

    if (!token && !cookie) {
      return {
        ok: false,
        status: 503,
        code: 'MICROWORK_TOKEN_MISSING',
        errorMessage:
          'Credenciais do MicroWork não configuradas no servidor (MICROWORK_TOKEN / MICROWORK_COOKIE ou Gestor → Integrações → MicroWork).',
      };
    }

    const dayRange = buildBrazilDayRangeIso(rawDate || null);
    const periodoInicial = rawDate
      ? dayRange.periodoInicial
      : parseOptionalIsoDate(params?.periodoInicial) || dayRange.periodoInicial;
    const periodoFinal = rawDate
      ? dayRange.periodoFinal
      : parseOptionalIsoDate(params?.periodoFinal) || dayRange.periodoFinal;

    const rawSkip = Number(params?.skip);
    const skip = Number.isFinite(rawSkip) && rawSkip >= 0 ? Math.min(Math.floor(rawSkip), 10000) : 0;

    const rawTake = Number(params?.take);
    const take =
      Number.isFinite(rawTake) && rawTake > 0 ? Math.min(Math.floor(rawTake), 200) : 100;

    const headers: Record<string, string> = {
      Accept: 'application/json, text/plain, */*',
      'Content-Type': 'application/json; charset=UTF-8',
      Origin: 'https://microworkcloud.com.br',
      Referer: 'https://microworkcloud.com.br/cloud/',
      'x-schema': schema,
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    if (cookie) {
      headers.Cookie = cookie;
    }

    const requestBody = {
      Params: {},
      NumeroFrota: null,
      Prisma: null,
      Fabricante: null,
      Seguradora: null,
      Skip: skip,
      Take: take,
      Sort: [],
      Group: [],
      IdOS: null,
      IdEmpresa: companyIdNum,
      NumeroOS: '',
      Placa: '',
      Chassi: null,
      MercadoriaAEntregar: false,
      Pessoa: null,
      IdOSSituacoes: [],
      IdConsultores: [],
      IdPeriodoSelecionado: 1,
      PeriodoInicial: periodoInicial,
      PeriodoFinal: periodoFinal,
      IdsOSTipoBase: [],
      IdOSRecepcaoTipo: null,
      NumeroColeta: null,
    };

    try {
      const { resp, rawText } = await enqueueMicroWorkSessionCall(async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15000);
        try {
          const r = await fetch(targetUrl, {
            method: 'POST',
            headers,
            body: JSON.stringify(requestBody),
            signal: controller.signal,
          });
          captureMicroWorkNewToken(r.headers, baseToken);
          const bodyText = await r.text();
          return { resp: r, rawText: bodyText };
        } finally {
          clearTimeout(timer);
        }
      });

      let parsed: unknown = undefined;
      let jsonValid = false;

      if (rawText.trim().length > 0) {
        try {
          parsed = JSON.parse(rawText);
          jsonValid = true;
        } catch {
          jsonValid = false;
        }
      } else if (resp.ok) {
        parsed = [];
        jsonValid = true;
      }

      if (!resp.ok) {
        const detail = extractErrorDetail(parsed, rawText);
        const authHint =
          resp.status === 401
            ? 'sessão/token do MicroWork expirado ou inválido'
            : resp.status === 403
              ? 'acesso restrito pelo MicroWork para este schema/empresa ou origem'
              : '';
        const statusLabel = `HTTP ${resp.status}${
          authHint ? ` (${authHint})` : resp.statusText ? ` (${resp.statusText})` : ''
        }`;
        const code: MicroWorkBoxGridResponse['code'] =
          resp.status === 401
            ? 'MICROWORK_AUTH_ERROR'
            : resp.status === 403
              ? 'MICROWORK_FORBIDDEN'
              : resp.status === 409
                ? 'MICROWORK_CONFLICT'
                : 'MICROWORK_ERROR';

        return {
          ok: false,
          status: resp.status,
          code,
          errorMessage: detail ? `${statusLabel}: ${detail}` : statusLabel,
        };
      }

      if (!jsonValid) {
        const looksHtml = /<!doctype|<html/i.test(rawText);
        return {
          ok: false,
          status: 502,
          code: 'MICROWORK_ERROR',
          errorMessage: looksHtml
            ? 'A resposta do MicroWork veio em HTML em vez de JSON. Verifique o token/sessão e a URL configurada no backend.'
            : 'A resposta do MicroWork não retornou um JSON válido.',
        };
      }

      const rawRows = extractOrdersArrayFromPayload(parsed) || [];
      const effectiveTokenAfterGrid = getEffectiveMicroWorkToken(row?.secretValue);
      const consultoresRes = await fetchMicroWorkConsultores(false);
      const missingPeopleMap = await resolveMissingMicroWorkPeople(rawRows, {
        baseUrl,
        schema,
        token: effectiveTokenAfterGrid,
        cookie,
      });
      const combinedPeopleMap = buildConsultorPeopleMap(consultoresRes.consultores);
      for (const [k, v] of missingPeopleMap.entries()) {
        if (!combinedPeopleMap.has(k)) {
          combinedPeopleMap.set(k, v);
        }
      }
      const canonicalRows = normalizeBoxRowsToCanonical(rawRows, combinedPeopleMap);

      return {
        ok: true,
        status: resp.status,
        data: {
          rows: canonicalRows,
          totalCount: canonicalRows.length,
          referenceDate: dayRange.dateIso,
          referenceDay: dayRange.referenceDay,
          lastSuccessAt: new Date().toISOString(),
        },
      };
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      return {
        ok: false,
        status: isTimeout ? 504 : 502,
        code: 'MICROWORK_NETWORK_ERROR',
        errorMessage: isTimeout
          ? 'Tempo limite excedido ao consultar a grade de O.S. no MicroWork.'
          : err instanceof Error
            ? err.message
            : 'Erro de rede ao conectar com o MicroWork.',
      };
    }
  })().finally(() => {
    if (inFlightBoxGridPromise === run) {
      inFlightBoxGridPromise = null;
    }
  });

  inFlightBoxGridPromise = run;
  return run;
}

interface CachedPersonLookup {
  entry: ExtraPersonLookupEntry | null;
  expiresAt: number;
}

const PERSON_CACHE_TTL_MS = 30 * 60 * 1000;
const PERSON_MISS_TTL_MS = 5 * 60 * 1000;
const microWorkPeopleCache = new Map<string, CachedPersonLookup>();

function extractPersonFromSearchPayload(
  payload: unknown,
  targetId: string
): ExtraPersonLookupEntry | null {
  const candidates = unwrapArray(payload);
  if (candidates.length === 0) return null;

  const readPersonId = (rec: Record<string, unknown>): string => {
    const { value } = getPropertyCaseInsensitive(rec, [
      'IdPessoa',
      'idPessoa',
      'Id',
      'id',
      'Codigo',
      'codigo',
      'IdConsultor',
      'IdTecnico',
    ]);
    return value !== undefined && value !== null ? String(value).trim() : '';
  };

  const matched =
    candidates.find((rec) => readPersonId(rec) === targetId) ||
    (candidates.length === 1 ? candidates[0] : undefined);

  if (!matched) return null;

  const nameProp = getPropertyCaseInsensitive(matched, [
    'Nome',
    'NomePessoa',
    'NomeRazaoSocial',
    'RazaoSocial',
    'NomeFantasia',
    'Descricao',
  ]);
  const rawName = nameProp.value !== undefined && nameProp.value !== null ? String(nameProp.value).trim() : '';
  if (!rawName) return null;

  const cpfProp = getPropertyCaseInsensitive(matched, ['Cpf', 'CPF', 'CpfCnpj', 'CPFCNPJ', 'Documento']);
  const rawCpf = cpfProp.value !== undefined && cpfProp.value !== null ? String(cpfProp.value).trim() : '';

  return {
    name: rawName,
    ...(rawCpf ? { cpf: rawCpf } : {}),
  };
}

export async function resolveMissingMicroWorkPeople(
  rawRows: unknown[],
  ctx: {
    baseUrl: string;
    schema: string;
    token: string;
    cookie: string;
  }
): Promise<Map<string, ExtraPersonLookupEntry>> {
  const resultMap = new Map<string, ExtraPersonLookupEntry>();
  const unresolvedIds = collectUnresolvedMicroWorkPersonIds(rawRows);
  if (unresolvedIds.length === 0 || (!ctx.token && !ctx.cookie)) {
    return resultMap;
  }

  const now = Date.now();
  const idsToFetch: string[] = [];

  for (const id of unresolvedIds) {
    const cacheKey = `${ctx.schema}:${id}`;
    const cached = microWorkPeopleCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      if (cached.entry) resultMap.set(id, cached.entry);
    } else {
      idsToFetch.push(id);
    }
  }

  if (idsToFetch.length === 0) {
    return resultMap;
  }

  let safeBaseUrl = DEFAULT_MICROWORK_BASE_URL;
  try {
    safeBaseUrl = normalizeMicroWorkBaseUrl(ctx.baseUrl);
  } catch {
    return resultMap;
  }

  const headers: Record<string, string> = {
    Accept: 'application/json, text/plain, */*',
    'Content-Type': 'application/json; charset=UTF-8',
    Origin: 'https://microworkcloud.com.br',
    Referer: 'https://microworkcloud.com.br/cloud/',
    'x-schema': normalizeMicroWorkSchema(ctx.schema),
  };
  if (ctx.token) headers.Authorization = `Bearer ${ctx.token}`;
  if (ctx.cookie) headers.Cookie = ctx.cookie;

  const cappedIds = idsToFetch.slice(0, 10);
  let cursor = 0;

  const worker = async () => {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= cappedIds.length) return;
      const personId = cappedIds[idx];
      const cacheKey = `${ctx.schema}:${personId}`;
      const endpoint = `${safeBaseUrl}/api/utilitario/pessoa/pesquisarpessoas`;

      try {
        const { resp, text } = await enqueueMicroWorkSessionCall(async () => {
          const innerController = new AbortController();
          const innerTimer = setTimeout(() => innerController.abort(), 3000);
          try {
            const r = await fetch(endpoint, {
              method: 'POST',
              headers,
              body: JSON.stringify({
                Texto: personId,
                IdPessoa: Number(personId),
                Skip: 0,
                Take: 10,
              }),
              signal: innerController.signal,
            });
            captureMicroWorkNewToken(r.headers);
            const bodyText = await r.text();
            return { resp: r, text: bodyText };
          } finally {
            clearTimeout(innerTimer);
          }
        });

        if (!resp.ok) {
          microWorkPeopleCache.set(cacheKey, {
            entry: null,
            expiresAt: Date.now() + PERSON_MISS_TTL_MS,
          });
          continue;
        }

        if (!text.trim()) {
          microWorkPeopleCache.set(cacheKey, {
            entry: null,
            expiresAt: Date.now() + PERSON_MISS_TTL_MS,
          });
          continue;
        }

        const parsed = JSON.parse(text) as unknown;
        const entry = extractPersonFromSearchPayload(parsed, personId);
        microWorkPeopleCache.set(cacheKey, {
          entry,
          expiresAt: Date.now() + (entry ? PERSON_CACHE_TTL_MS : PERSON_MISS_TTL_MS),
        });
        if (entry) {
          resultMap.set(personId, entry);
        }
      } catch {
        microWorkPeopleCache.set(cacheKey, {
          entry: null,
          expiresAt: Date.now() + PERSON_MISS_TTL_MS,
        });
      }
    }
  };

  await worker();

  return resultMap;
}

export interface ConsultorPublicEntry {
  id: string;
  nome: string;
  apelido?: string;
  cpf?: string;
}

export interface MicroWorkConsultoresResponse {
  ok: boolean;
  consultores: ConsultorPublicEntry[];
  source: 'microwork-live' | 'cache' | 'fallback';
  lastSuccessAt: string;
  warning?: string;
}

const CONSULTORES_CACHE_TTL_MS = 5 * 60 * 1000;
let cachedConsultoresState: {
  consultores: ConsultorPublicEntry[];
  expiresAt: number;
  lastSuccessAt: string;
} | null = null;
let inFlightConsultoresPromise: Promise<MicroWorkConsultoresResponse> | null = null;

function getStaticFallbackConsultores(): ConsultorPublicEntry[] {
  return CONSULTOR_CATALOG.map((c) => ({
    id: c.id,
    nome: c.nome,
    ...(c.apelido ? { apelido: c.apelido } : {}),
    cpf: c.cpf,
  })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

function mergeConsultoresWithFallback(liveItems: ConsultorPublicEntry[]): ConsultorPublicEntry[] {
  const byId = new Map<string, ConsultorPublicEntry>();
  const byNormName = new Map<string, ConsultorPublicEntry>();

  const register = (item: ConsultorPublicEntry) => {
    const cleanNome = String(item.nome || '').trim();
    if (!cleanNome || cleanNome === '—') return;
    const cleanId = String(item.id || '').trim();
    const norm = normalizeForSearch(cleanNome);
    const existing = (cleanId && byId.get(cleanId)) || byNormName.get(norm);
    const merged: ConsultorPublicEntry = {
      id: cleanId || existing?.id || '',
      nome: cleanNome,
      ...(item.apelido || existing?.apelido ? { apelido: item.apelido || existing?.apelido } : {}),
      ...(item.cpf || existing?.cpf ? { cpf: item.cpf || existing?.cpf } : {}),
    };
    if (merged.id) byId.set(merged.id, merged);
    byNormName.set(norm, merged);
  };

  for (const fallback of CONSULTOR_CATALOG) {
    register({
      id: fallback.id,
      nome: fallback.nome,
      ...(fallback.apelido ? { apelido: fallback.apelido } : {}),
      cpf: fallback.cpf,
    });
  }
  for (const live of liveItems) {
    register(live);
  }

  return Array.from(new Set(byNormName.values())).sort((a, b) =>
    a.nome.localeCompare(b.nome, 'pt-BR')
  );
}

function parseConsultoresSearchPayload(payload: unknown): ConsultorPublicEntry[] {
  const rows = unwrapArray(payload);
  const parsed: ConsultorPublicEntry[] = [];

  for (const rec of rows) {
    const idProp = getPropertyCaseInsensitive(rec, [
      'IdPessoa',
      'Id',
      'Codigo',
      'IdConsultor',
      'IdFuncionario',
    ]);
    const rawId =
      idProp.value !== undefined && idProp.value !== null ? String(idProp.value).trim() : '';

    const nameProp = getPropertyCaseInsensitive(rec, [
      'Nome',
      'NomePessoa',
      'NomeRazaoSocial',
      'RazaoSocial',
      'NomeFantasia',
      'Texto',
      'Label',
      'Descricao',
    ]);
    const rawName =
      nameProp.value !== undefined && nameProp.value !== null ? String(nameProp.value).trim() : '';

    const apelidoProp = getPropertyCaseInsensitive(rec, ['Apelido', 'NomeGuerra', 'Fantasia']);
    const rawApelido =
      apelidoProp.value !== undefined && apelidoProp.value !== null
        ? String(apelidoProp.value).trim()
        : '';

    const cpfProp = getPropertyCaseInsensitive(rec, ['Cpf', 'CPF', 'CpfCnpj', 'CPFCNPJ', 'Documento']);
    const rawCpf =
      cpfProp.value !== undefined && cpfProp.value !== null ? String(cpfProp.value).trim() : '';

    if (!rawName && !rawId) continue;

    const resolved = resolveConsultorInfo(rawName || rawId);
    const finalName = resolved.name !== '—' ? resolved.name : rawName;
    if (!finalName || finalName === '—') continue;

    parsed.push({
      id: rawId || resolved.id || '',
      nome: finalName,
      ...(rawApelido || resolved.apelido ? { apelido: rawApelido || resolved.apelido } : {}),
      ...(rawCpf || resolved.cpf ? { cpf: rawCpf || resolved.cpf } : {}),
    });
  }

  return parsed;
}

export async function fetchMicroWorkConsultores(
  forceRefresh = false
): Promise<MicroWorkConsultoresResponse> {
  const now = Date.now();
  if (!forceRefresh && cachedConsultoresState && cachedConsultoresState.expiresAt > now) {
    return {
      ok: true,
      consultores: cachedConsultoresState.consultores,
      source: 'cache',
      lastSuccessAt: cachedConsultoresState.lastSuccessAt,
    };
  }

  if (inFlightConsultoresPromise) {
    return inFlightConsultoresPromise;
  }

  const run = (async (): Promise<MicroWorkConsultoresResponse> => {
    const buildFallbackResult = (warning?: string): MicroWorkConsultoresResponse => {
      if (cachedConsultoresState && cachedConsultoresState.consultores.length > 0) {
        return {
          ok: true,
          consultores: cachedConsultoresState.consultores,
          source: 'cache',
          lastSuccessAt: cachedConsultoresState.lastSuccessAt,
          ...(warning ? { warning } : {}),
        };
      }
      return {
        ok: true,
        consultores: getStaticFallbackConsultores(),
        source: 'fallback',
        lastSuccessAt: new Date().toISOString(),
        ...(warning ? { warning } : {}),
      };
    };

    try {
      await ensureDatabaseSeeded();
      const row = await getIntegrationRow('microwork');
      const config = safeJsonParse<StoredMicroWorkConfig>(row?.configJson, {
        endpoint_url: DEFAULT_MICROWORK_BASE_URL,
        schema: DEFAULT_MICROWORK_SCHEMA,
      });

      const baseUrl = normalizeMicroWorkBaseUrl(
        process.env.MICROWORK_BASE_URL?.trim() || config.endpoint_url
      );
      const schema = normalizeMicroWorkSchema(process.env.MICROWORK_SCHEMA?.trim() || config.schema);
      const baseToken = normalizeBearerToken(process.env.MICROWORK_TOKEN || row?.secretValue || '');
      const token = getEffectiveMicroWorkToken(row?.secretValue);
      const cookie = sanitizeMicroWorkCookie(process.env.MICROWORK_COOKIE);

      if (!token && !cookie) {
        return buildFallbackResult(
          'Credenciais do MicroWork não configuradas; exibindo lista padrão de consultores.'
        );
      }

      const headers: Record<string, string> = {
        Accept: 'application/json, text/plain, */*',
        'Content-Type': 'application/json; charset=UTF-8',
        Origin: 'https://microworkcloud.com.br',
        Referer: 'https://microworkcloud.com.br/cloud/',
        'x-schema': schema,
      };
      if (token) headers.Authorization = `Bearer ${token}`;
      if (cookie) headers.Cookie = cookie;

      const { resp, rawText } = await enqueueMicroWorkSessionCall(async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10000);
        try {
          const r = await fetch(`${baseUrl}/api/utilitario/pessoa/pesquisarpessoas`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              Limite: 100,
              Filtro: '',
              ListaIdPessoaFuncionarioTipoAtuacao: [3],
            }),
            signal: controller.signal,
          });
          captureMicroWorkNewToken(r.headers, baseToken);
          const bodyText = await r.text();
          return { resp: r, rawText: bodyText };
        } finally {
          clearTimeout(timer);
        }
      });

      if (!resp.ok) {
        return buildFallbackResult(`MicroWork retornou HTTP ${resp.status}; lista preservada.`);
      }

        if (!rawText.trim()) {
          return buildFallbackResult('Resposta vazia ao consultar consultores no MicroWork.');
        }

        const parsed = JSON.parse(rawText) as unknown;
        const liveConsultores = parseConsultoresSearchPayload(parsed);
        if (liveConsultores.length === 0) {
          return buildFallbackResult('Lista dinâmica de consultores vazia; utilizando fallback.');
        }

        const merged = mergeConsultoresWithFallback(liveConsultores);
        const nowIso = new Date().toISOString();
        cachedConsultoresState = {
          consultores: merged,
          expiresAt: Date.now() + CONSULTORES_CACHE_TTL_MS,
          lastSuccessAt: nowIso,
        };

        return {
          ok: true,
          consultores: merged,
          source: 'microwork-live',
          lastSuccessAt: nowIso,
        };
    } catch {
      return buildFallbackResult(
        'Não foi possível consultar consultores ao vivo no MicroWork; lista preservada.'
      );
    }
  })().finally(() => {
    if (inFlightConsultoresPromise === run) {
      inFlightConsultoresPromise = null;
    }
  });

  inFlightConsultoresPromise = run;
  return run;
}
