import crypto from 'node:crypto';
import net from 'node:net';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  ensureDatabaseSeeded,
  getIntegrationRow,
  getLastPriceSync,
  getSettingValue,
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
  getTodayBahiaIsoDate,
  groupAndMapRows,
  isValidIsoDateString,
  normalizeBoxRowsToCanonical,
  normalizeForSearch,
  type OrdemServico,
  resolveConsultorInfo,
} from '../utils/boxNormalize.ts';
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

export const DEFAULT_MICROWORK_BASE_URL = 'https://microworkcloud.com.br';
export const DEFAULT_MICROWORK_SCHEMA = 'org000485';
export const DEFAULT_MICROWORK_COMPANY_ID = '3';
export const MICROWORK_TEST_PART_CODE = '90401';

let runtimeMicroWorkTokenState: { token: string; sourceBase: string; updatedAt: number } | null = null;
let lastPersistedRuntimeToken = '';

async function persistRuntimeMicroWorkTokenToDb(token: string): Promise<void> {
  if (!token || token === lastPersistedRuntimeToken) return;
  lastPersistedRuntimeToken = token;
  try {
    const existing = await getIntegrationRow('microwork');
    if (existing) {
      await db
        .update(integrations)
        .set({ secretValue: token })
        .where(eq(integrations.key, 'microwork'));
    }
  } catch {
    // Falha ao persistir token renovado não interrompe a sincronização
  }
}

function extractRenewedTokenFromHeaders(headers: Headers): string {
  const headerCandidates = [
    'x-new-token',
    'X-New-Token',
    'x-refresh-token',
    'x-access-token',
    'new-token',
  ];
  for (const name of headerCandidates) {
    const raw = headers.get(name);
    if (raw && raw.trim()) {
      const cleaned = normalizeBearerToken(raw);
      if (cleaned && cleaned.length > 10) return cleaned;
    }
  }
  return '';
}

export function captureMicroWorkNewToken(
  headers: Headers,
  sourceBase?: string,
  persistToDb = true
): string {
  const cleaned = extractRenewedTokenFromHeaders(headers);
  if (cleaned) {
    const resolvedBase =
      sourceBase !== undefined
        ? normalizeBearerToken(sourceBase)
        : runtimeMicroWorkTokenState?.sourceBase ||
          normalizeBearerToken(process.env.MICROWORK_TOKEN || '');
    runtimeMicroWorkTokenState = {
      token: cleaned,
      sourceBase: resolvedBase,
      updatedAt: Date.now(),
    };
    const isTestRuntime = Boolean(process.env.NODE_TEST_CONTEXT) || process.env.NODE_ENV === 'test';
    if (persistToDb && !isTestRuntime) {
      void persistRuntimeMicroWorkTokenToDb(cleaned);
    }
    return cleaned;
  }
  return '';
}

export function getEffectiveMicroWorkToken(dbToken?: string | null): string {
  const baseToken = normalizeBearerToken(dbToken || process.env.MICROWORK_TOKEN || '');
  if (runtimeMicroWorkTokenState?.token) {
    if (
      !baseToken ||
      !runtimeMicroWorkTokenState.sourceBase ||
      runtimeMicroWorkTokenState.sourceBase === baseToken
    ) {
      return runtimeMicroWorkTokenState.token;
    }
    runtimeMicroWorkTokenState = null;
  }
  return baseToken;
}

export async function attemptMicroWorkAuthRecovery(ctx: {
  baseUrl: string;
  schema: string;
  failedToken: string;
  dbSecretValue?: string | null;
  cookie: string;
  baseToken: string;
}): Promise<{ recovered: boolean; token: string; useCookieOnly: boolean }> {
  // 1. Verifica se X-New-Token já foi capturado nesta resposta ou em chamada paralela
  const currentEffective = getEffectiveMicroWorkToken(ctx.dbSecretValue);
  if (currentEffective && currentEffective !== ctx.failedToken) {
    return { recovered: true, token: currentEffective, useCookieOnly: false };
  }

  // 2. Se houver credenciais de login servidor-para-servidor configuradas (Gestor ou env), tenta renovar sessão
  const storedSecrets = await getStoredPanelSecrets().catch(() => null);
  const username = storedSecrets?.username || process.env.MICROWORK_USERNAME?.trim() || '';
  const password = storedSecrets?.password || process.env.MICROWORK_PASSWORD?.trim() || '';
  const loginUrlRaw =
    storedSecrets?.login_url ||
    process.env.MICROWORK_AUTH_URL?.trim() ||
    process.env.MICROWORK_LOGIN_URL?.trim() ||
    '';
  const recoveryCookie = sanitizeMicroWorkCookie(ctx.cookie || storedSecrets?.cookie);

  if (username && password) {
    try {
      let targetLoginUrl = `${normalizeMicroWorkBaseUrl(ctx.baseUrl)}/api/autenticacao/login`;
      if (loginUrlRaw) {
        const parsed = new URL(loginUrlRaw);
        const hasPath = parsed.pathname.replace(/\/+$/, '').length > 0;
        if (
          hasPath &&
          (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
          !isBlockedMicroWorkHost(parsed.hostname)
        ) {
          targetLoginUrl = parsed.toString();
        }
      }

      const renewedToken = await enqueueMicroWorkSessionCall(async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6000);
        try {
          const r = await fetch(targetLoginUrl, {
            method: 'POST',
            headers: {
              Accept: 'application/json, text/plain, */*',
              'Content-Type': 'application/json; charset=UTF-8',
              Origin: 'https://microworkcloud.com.br',
              Referer: 'https://microworkcloud.com.br/cloud/',
              'x-schema': normalizeMicroWorkSchema(ctx.schema),
              ...(recoveryCookie ? { Cookie: recoveryCookie } : {}),
            },
            body: JSON.stringify({
              Usuario: username,
              Senha: password,
              usuario: username,
              senha: password,
            }),
            signal: controller.signal,
          });
          const headerToken = captureMicroWorkNewToken(r.headers, ctx.baseToken);
          if (headerToken) return headerToken;
          if (!r.ok) return '';
          const bodyText = await r.text();
          if (!bodyText.trim()) return '';
          const parsed = JSON.parse(bodyText) as Record<string, unknown>;
          const candidate =
            parsed?.token ??
            parsed?.Token ??
            parsed?.access_token ??
            parsed?.AccessToken ??
            (parsed?.data && typeof parsed.data === 'object'
              ? (parsed.data as Record<string, unknown>).token ??
                (parsed.data as Record<string, unknown>).Token
              : '');
          const cleaned = normalizeBearerToken(typeof candidate === 'string' ? candidate : '');
          if (cleaned && cleaned.length > 10) {
            runtimeMicroWorkTokenState = {
              token: cleaned,
              sourceBase: normalizeBearerToken(ctx.baseToken),
              updatedAt: Date.now(),
            };
            void persistRuntimeMicroWorkTokenToDb(cleaned);
            return cleaned;
          }
          return '';
        } catch {
          return '';
        } finally {
          clearTimeout(timer);
        }
      });

      if (renewedToken && renewedToken !== ctx.failedToken) {
        return { recovered: true, token: renewedToken, useCookieOnly: false };
      }
    } catch {
      // Falha na tentativa de login segue para demais fallbacks
    }
  }

  // 3. Verifica token alternativo salvo no banco caso o da env esteja desatualizado
  const dbToken = normalizeBearerToken(ctx.dbSecretValue || '');
  if (dbToken && dbToken !== ctx.failedToken) {
    runtimeMicroWorkTokenState = {
      token: dbToken,
      sourceBase: normalizeBearerToken(ctx.baseToken),
      updatedAt: Date.now(),
    };
    return { recovered: true, token: dbToken, useCookieOnly: false };
  }

  // 4. Se o cookie de sessão estiver presente e o Bearer enviado falhou, tenta 1 chamada apenas com Cookie
  if (recoveryCookie && ctx.failedToken) {
    return { recovered: true, token: '', useCookieOnly: true };
  }

  return { recovered: false, token: ctx.failedToken, useCookieOnly: false };
}

// Fila/mutex global de sessão MicroWork para impedir chamadas paralelas no mesmo token/cookie (HTTP 409)
let microWorkSessionTail: Promise<void> = Promise.resolve();
let lastMicroWorkCallEndedAt = 0;
let microWorkConflictCooldownUntil = 0;
export const MICROWORK_MIN_GAP_MS = 450;
export const MICROWORK_PRICE_SYNC_GAP_MS = 700;
export const MICROWORK_409_BACKOFF_DELAYS_MS = [2000, 4000, 8000] as const;

export function enqueueMicroWorkSessionCall<T>(
  task: () => Promise<T>,
  options?: { minGapMs?: number }
): Promise<T> {
  const gapMs =
    typeof options?.minGapMs === 'number' && options.minGapMs >= 0
      ? options.minGapMs
      : MICROWORK_MIN_GAP_MS;

  const run = microWorkSessionTail.then(async () => {
    const now = Date.now();
    const gapTarget = lastMicroWorkCallEndedAt > 0 ? lastMicroWorkCallEndedAt + gapMs : 0;
    const waitUntil = Math.max(gapTarget, microWorkConflictCooldownUntil);
    if (waitUntil > now) {
      await new Promise((resolve) => setTimeout(resolve, waitUntil - now));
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

export async function executeQueuedMicroWorkRequest(params: {
  url: string;
  method?: 'GET' | 'POST';
  buildHeaders: (effectiveToken: string) => Record<string, string>;
  body?: string;
  timeoutMs?: number;
  dbSecretValue?: string | null;
  baseToken?: string;
  backoffDelaysMs?: readonly number[];
  minGapMs?: number;
  logContext?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ resp: globalThis.Response; rawText: string; attempts: number }> {
  const delays = params.backoffDelaysMs ?? MICROWORK_409_BACKOFF_DELAYS_MS;
  const maxAttempts = delays.length + 1;
  const timeoutMs = params.timeoutMs ?? 15000;
  const method = params.method ?? 'GET';
  const doFetch = params.fetchImpl ?? fetch;

  let lastResp!: globalThis.Response;
  let lastRawText = '';

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const { resp, rawText } = await enqueueMicroWorkSessionCall(
      async () => {
        const effectiveToken = getEffectiveMicroWorkToken(params.dbSecretValue);
        const headers = params.buildHeaders(effectiveToken);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const r = await doFetch(params.url, {
            method,
            headers,
            ...(params.body !== undefined ? { body: params.body } : {}),
            signal: controller.signal,
          });
          captureMicroWorkNewToken(r.headers, params.baseToken, !params.fetchImpl);
          const bodyText = await r.text();
          return { resp: r, rawText: bodyText };
        } finally {
          clearTimeout(timer);
        }
      },
      { minGapMs: params.minGapMs }
    );

    lastResp = resp;
    lastRawText = rawText;

    if (resp.status !== 409) {
      return { resp, rawText, attempts: attempt + 1 };
    }

    if (attempt >= delays.length) {
      const tailCooldown = Math.min(2000, delays[delays.length - 1] || 0);
      if (tailCooldown > 0) {
        microWorkConflictCooldownUntil = Math.max(
          microWorkConflictCooldownUntil,
          Date.now() + tailCooldown
        );
      }
      return { resp, rawText, attempts: attempt + 1 };
    }

    const waitMs = delays[attempt];
    if (waitMs > 0) {
      microWorkConflictCooldownUntil = Math.max(
        microWorkConflictCooldownUntil,
        Date.now() + waitMs
      );
    }
    console.warn(
      `[MICROWORK QUEUE] HTTP 409${params.logContext ? ` (${params.logContext})` : ''}; aguardando ${waitMs}ms antes da tentativa ${attempt + 2}/${maxAttempts}...`
    );
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }

  return { resp: lastResp, rawText: lastRawText, attempts: maxAttempts };
}

export interface SyncErrorDetail {
  code: string;
  detail: string;
}

export interface SyncResult {
  success: boolean;
  timestamp: string;
  updatedCount: number;
  preservedCount: number;
  manualCount?: number;
  contingencyCount?: number;
  contingencyCodes?: string[];
  updatedCodes?: string[];
  notFoundCodes?: string[];
  companyNotFoundCodes?: string[];
  zeroOrNullCodes?: string[];
  errorDetails?: SyncErrorDetail[];
  message: string;
}

export interface PartContingencyInput {
  code: string;
  price: number;
  mode: string;
  microworkPrice?: number | null;
  manualFallbackPrice?: number | null;
  manualFallbackUpdatedAt?: string | null;
  updatedAt?: string | null;
}

export function resolveContingencyFallbackUpdate(
  part: PartContingencyInput,
  reasonLabel: string,
  nowIso: string
): {
  price: number;
  manualFallbackPrice: number | null;
  manualFallbackUpdatedAt: string | null;
  syncStatus: string;
  usedContingency: boolean;
} {
  const storedFallback =
    part.manualFallbackPrice !== null &&
    part.manualFallbackPrice !== undefined &&
    Number.isFinite(Number(part.manualFallbackPrice)) &&
    Number(part.manualFallbackPrice) > 0
      ? Number(part.manualFallbackPrice)
      : null;

  const currentValidPrice =
    Number.isFinite(Number(part.price)) && Number(part.price) > 0 ? Number(part.price) : null;

  const validMicroworkPrice =
    part.microworkPrice !== null &&
    part.microworkPrice !== undefined &&
    Number.isFinite(Number(part.microworkPrice)) &&
    Number(part.microworkPrice) > 0
      ? Number(part.microworkPrice)
      : null;

  const effectiveFallback = storedFallback ?? currentValidPrice ?? validMicroworkPrice;
  if (effectiveFallback !== null) {
    const cleanReason = reasonLabel.trim();
    return {
      price: effectiveFallback,
      manualFallbackPrice: effectiveFallback,
      manualFallbackUpdatedAt:
        part.manualFallbackUpdatedAt && part.manualFallbackUpdatedAt.trim()
          ? part.manualFallbackUpdatedAt
          : part.updatedAt && part.updatedAt.trim()
            ? part.updatedAt
            : nowIso,
      syncStatus: cleanReason
        ? `Contingência (último preço salvo) · ${cleanReason}`
        : 'Contingência (último preço salvo)',
      usedContingency: true,
    };
  }

  return {
    price: Number.isFinite(Number(part.price)) ? Number(part.price) : 0,
    manualFallbackPrice: null,
    manualFallbackUpdatedAt: part.manualFallbackUpdatedAt ?? null,
    syncStatus: reasonLabel
      ? `${reasonLabel} · sem preço de contingência`
      : 'Sem preço de contingência',
    usedContingency: false,
  };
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

export function normalizePartCodeForMatch(code: string): string {
  return String(code || '')
    .trim()
    .toUpperCase()
    .replace(/[\s\-._/]+/g, '');
}

function normalizeCode(code: string): string {
  return normalizePartCodeForMatch(code);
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
  headersOrResolver: Record<string, string> | ((effectiveToken: string) => Record<string, string>),
  timeoutMs = 12000,
  options?: { dbSecretValue?: string | null; baseToken?: string; logContext?: string; minGapMs?: number }
): Promise<HttpJsonResult> {
  const buildHeaders =
    typeof headersOrResolver === 'function'
      ? headersOrResolver
      : (effectiveToken: string) => {
          const next = { ...headersOrResolver };
          if (effectiveToken) {
            next.Authorization = `Bearer ${effectiveToken}`;
          }
          return next;
        };

  try {
    const { resp, rawText } = await executeQueuedMicroWorkRequest({
      url,
      method: 'GET',
      buildHeaders,
      timeoutMs,
      dbSecretValue: options?.dbSecretValue,
      baseToken: options?.baseToken,
      minGapMs: options?.minGapMs,
      logContext: options?.logContext,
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
          ? 'token expirado ou inválido'
          : resp.status === 403
            ? 'acesso negado para este schema/empresa'
            : resp.status === 409
              ? 'token bloqueado por acesso simultâneo após tentativas'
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

export function findExactMercadoriaMatch(
  items: Record<string, unknown>[],
  partCode: string
): { idMercadoria: string; idMercadoriaBase: string; matchedCode: string } | null {
  const targetTrimmed = partCode.trim().toUpperCase();
  const targetCompact = partCode.replace(/\s+/g, '').trim().toUpperCase();
  const targetNormalized = normalizeCode(partCode);

  const readCode = (item: Record<string, unknown>): string => {
    const { value } = getPropertyCaseInsensitive(item, [
      'CodigoMercadoria',
      'Codigo',
      'CodigoProduto',
      'CodigoOriginal',
      'Referencia',
    ]);
    return value == null ? '' : String(value);
  };

  const readFirstNonZeroId = (item: Record<string, unknown>, keys: string[]): string => {
    for (const key of keys) {
      const { value } = getPropertyCaseInsensitive(item, [key]);
      if (value === null || value === undefined) continue;
      const str = String(value).trim();
      if (str && str !== '0') return str;
    }
    return '';
  };

  let matched = items.find((item) => readCode(item).trim().toUpperCase() === targetTrimmed);
  if (!matched) {
    matched = items.find(
      (item) => readCode(item).replace(/\s+/g, '').trim().toUpperCase() === targetCompact
    );
  }
  if (!matched && targetNormalized) {
    matched = items.find((item) => normalizeCode(readCode(item)) === targetNormalized);
  }
  if (!matched) return null;

  const idMercadoria = readFirstNonZeroId(matched, ['IdMercadoria', 'Id', 'IdMercadoriaBase']);
  const idMercadoriaBase = readFirstNonZeroId(matched, ['IdMercadoriaBase', 'IdMercadoria', 'Id']);
  const resolvedId = idMercadoria || idMercadoriaBase;
  return resolvedId
    ? {
        idMercadoria: resolvedId,
        idMercadoriaBase: idMercadoriaBase || resolvedId,
        matchedCode: readCode(matched).trim() || targetTrimmed,
      }
    : null;
}

function readRecordCompanyId(row: Record<string, unknown>): string {
  const { value } = getPropertyCaseInsensitive(row, [
    'IdEmpresa',
    'EmpresaId',
    'CodigoEmpresa',
    'Empresa',
  ]);
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function companyIdMatches(rowCompany: string, companyId: string): boolean {
  if (!rowCompany) return false;
  if (rowCompany === companyId) return true;
  const targetCompanyNum = Number(companyId);
  const rowCompanyNum = Number(rowCompany);
  return (
    Number.isFinite(targetCompanyNum) &&
    Number.isFinite(rowCompanyNum) &&
    rowCompanyNum === targetCompanyNum
  );
}

function unwrapSingleDetailObject(payload: unknown): Record<string, unknown> | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
  let current = payload as Record<string, unknown>;
  const wrapperKeys = [
    'data',
    'Data',
    'result',
    'Result',
    'resultado',
    'Resultado',
    'value',
    'Mercadoria',
    'mercadoria',
    'Registro',
    'registro',
  ];
  for (let depth = 0; depth < 3; depth += 1) {
    const hasValorBaseVenda = getPropertyCaseInsensitive(current, ['ValorBaseVenda']).found;
    if (hasValorBaseVenda) break;
    let unwrapped: Record<string, unknown> | null = null;
    for (const key of wrapperKeys) {
      const candidate = current[key];
      if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
        unwrapped = candidate as Record<string, unknown>;
        break;
      }
    }
    if (!unwrapped) break;
    current = unwrapped;
  }
  return current;
}

function readValorBaseVendaFromObjectTree(
  obj: Record<string, unknown>
): { foundBaseKey: boolean; salePrice: number | null } {
  const baseVendaProp = getPropertyCaseInsensitive(obj, ['ValorBaseVenda']);
  if (baseVendaProp.found) {
    const parsed = parseMicroWorkNumber(baseVendaProp.value);
    return {
      foundBaseKey: true,
      salePrice: parsed !== null && parsed > 0 ? Number(parsed.toFixed(2)) : null,
    };
  }

  const nestedSectionKeys = [
    'Valores',
    'valores',
    'Valor',
    'valor',
    'Preco',
    'preco',
    'Precos',
    'precos',
    'DadosGerenciais',
    'dadosGerenciais',
    'Financeiro',
    'financeiro',
    'Comercial',
    'comercial',
    'Detalhe',
    'detalhe',
    'Detalhes',
    'detalhes',
    'MercadoriaEmpresa',
    'mercadoriaEmpresa',
  ];
  for (const key of nestedSectionKeys) {
    const nested = obj[key];
    if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
      const nestedBase = getPropertyCaseInsensitive(nested as Record<string, unknown>, [
        'ValorBaseVenda',
      ]);
      if (nestedBase.found) {
        const parsed = parseMicroWorkNumber(nestedBase.value);
        return {
          foundBaseKey: true,
          salePrice: parsed !== null && parsed > 0 ? Number(parsed.toFixed(2)) : null,
        };
      }
    }
  }

  return { foundBaseKey: false, salePrice: null };
}

export function extractValorBaseVendaForCompany(
  payload: unknown,
  companyId: string
): { salePrice: number | null; companyMatched: boolean } {
  // 1. Se for objeto de detalhe gerencial (obtermercadoria/{idMercadoria}), inspeciona primeiro o registro principal e seus sub-blocos
  const detailObj = unwrapSingleDetailObject(payload);
  if (detailObj) {
    const detailCompany = readRecordCompanyId(detailObj);
    const detailCompanyOk = !detailCompany || companyIdMatches(detailCompany, companyId);

    if (detailCompanyOk) {
      const directBase = readValorBaseVendaFromObjectTree(detailObj);
      if (directBase.foundBaseKey) {
        return { salePrice: directBase.salePrice, companyMatched: true };
      }
    }

    // Verifica arrays aninhados por empresa (ex.: GridSaldo, Saldos, Empresas, MercadoriaEmpresas, Precos)
    const nestedCompanyArrayKeys = [
      'GridSaldo',
      'gridSaldo',
      'Saldos',
      'saldos',
      'MercadoriaEmpresas',
      'mercadoriaEmpresas',
      'Empresas',
      'empresas',
      'Precos',
      'precos',
      'ListaPrecos',
      'listaPrecos',
    ];
    for (const arrKey of nestedCompanyArrayKeys) {
      if (Array.isArray(detailObj[arrKey])) {
        const nestedRes = extractValorBaseVendaForCompany(detailObj[arrKey], companyId);
        if (nestedRes.companyMatched) {
          return nestedRes;
        }
      }
    }

    if (!detailCompanyOk) {
      return { salePrice: null, companyMatched: false };
    }
  }

  const rows = unwrapArray(payload);
  if (rows.length === 0) {
    return { salePrice: null, companyMatched: false };
  }

  let targetRow = rows.find((row) => companyIdMatches(readRecordCompanyId(row), companyId));

  if (!targetRow) {
    const anyHasCompanyId = rows.some((row) => readRecordCompanyId(row) !== '');
    if (!anyHasCompanyId) {
      targetRow = rows[0];
    }
  }

  if (!targetRow) {
    return { salePrice: null, companyMatched: false };
  }

  // Lê prioritariamente ValorBaseVenda (ou valorbasevenda); só recorre a aliases de venda se a chave não existir no registro
  const directBase = readValorBaseVendaFromObjectTree(targetRow);
  if (directBase.foundBaseKey) {
    return { salePrice: directBase.salePrice, companyMatched: true };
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

export function buildObterMercadoriaUrl(
  baseUrl: string,
  idMercadoria: string,
  variant: 'consultagerencial' | 'direct' = 'consultagerencial'
): string {
  const safeBase = baseUrl.replace(/\/+$/, '');
  const encodedId = encodeURIComponent(idMercadoria);
  return variant === 'direct'
    ? `${safeBase}/api/mercadoria/obtermercadoria/${encodedId}`
    : `${safeBase}/api/mercadoria/consultagerencial/obtermercadoria/${encodedId}`;
}

let inFlightConnectionTestPromise: Promise<MicroWorkConnectionTestResult> | null = null;

export function isMicroWorkTestRunning(): boolean {
  return inFlightConnectionTestPromise !== null;
}

export async function testMicroWorkConnection(params: {
  baseUrl?: string | null;
  schema?: string | null;
  companyId?: string | number | null;
  token?: string | null;
}): Promise<MicroWorkConnectionTestResult> {
  if (isPriceSyncRunning()) {
    return {
      ok: false,
      status: 409,
      message:
        'Já existe uma sincronização de preços em andamento. Aguarde a conclusão antes de testar a conexão.',
    };
  }
  if (isBoxSyncLocked()) {
    return {
      ok: false,
      status: 409,
      message:
        'Já existe uma sincronização do BOX em andamento. Aguarde alguns segundos antes de testar a conexão.',
    };
  }
  if (inFlightConnectionTestPromise) {
    return {
      ok: false,
      status: 409,
      message: 'Já existe um teste de conexão em andamento. Aguarde a conclusão.',
    };
  }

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

  const cookie = sanitizeMicroWorkCookie(process.env.MICROWORK_COOKIE);
  const testUrl = `${baseUrl}/api/mercadoria/obtermercadoriascomboboxsimples?texto=${encodeURIComponent(
    MICROWORK_TEST_PART_CODE
  )}&idEmpresa=${encodeURIComponent(companyId)}`;

  const runPromise = (async (): Promise<MicroWorkConnectionTestResult> => {
    const result = await fetchMicroWorkJson(
      testUrl,
      (effectiveToken: string) => {
        const h = buildMicroWorkHeaders(effectiveToken || token, schema);
        if (cookie) h.Cookie = cookie;
        return h;
      },
      12000,
      {
        dbSecretValue: token,
        baseToken: token,
        minGapMs: MICROWORK_PRICE_SYNC_GAP_MS,
        logContext: 'test-connection',
      }
    );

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
        ? `Conexão OK (HTTP ${result.status}) · Schema "${schema}" · Empresa ${companyId} · Item teste ${MICROWORK_TEST_PART_CODE} localizado (IdMercadoria: ${matched.idMercadoria}, IdMercadoriaBase: ${matched.idMercadoriaBase}).`
        : `Conexão OK (HTTP ${result.status}) · Schema "${schema}" · Empresa ${companyId} · ${items.length} registro(s) retornado(s) para texto=${MICROWORK_TEST_PART_CODE}.`,
    };
  })().finally(() => {
    if (inFlightConnectionTestPromise === runPromise) {
      inFlightConnectionTestPromise = null;
    }
  });

  inFlightConnectionTestPromise = runPromise;
  return runPromise;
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
  isConflict?: boolean;
  fatalError?: string;
  fatalStatus?: number;
}

let inFlightPriceSyncPromise: Promise<SyncResult> | null = null;

export function isPriceSyncRunning(): boolean {
  return inFlightPriceSyncPromise !== null;
}

export async function syncMicroWorkPrices(manualTrigger = false): Promise<SyncResult> {
  if (inFlightPriceSyncPromise) {
    console.log('[PRECOS SYNC] Reaproveitando sincronização de preços já em andamento.');
    return inFlightPriceSyncPromise;
  }

  const runPromise = runSyncMicroWorkPricesInternal(manualTrigger).finally(() => {
    if (inFlightPriceSyncPromise === runPromise) {
      inFlightPriceSyncPromise = null;
    }
  });

  inFlightPriceSyncPromise = runPromise;
  return runPromise;
}

async function runSyncMicroWorkPricesInternal(manualTrigger = false): Promise<SyncResult> {
  // Impede execução simultânea com sincronização do BOX ou teste de conexão em andamento
  const concurrentWaitDeadline = Date.now() + 15_000;
  while ((isBoxSyncLocked() || isMicroWorkTestRunning()) && Date.now() < concurrentWaitDeadline) {
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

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

  const baseToken = normalizeBearerToken(row?.secretValue || process.env.MICROWORK_TOKEN || '');
  const token = getEffectiveMicroWorkToken(row?.secretValue);
  const cookie = sanitizeMicroWorkCookie(process.env.MICROWORK_COOKIE);
  const schema = normalizeMicroWorkSchema(process.env.MICROWORK_SCHEMA?.trim() || config.schema);
  const companyId = normalizeMicroWorkCompanyId(
    process.env.MICROWORK_COMPANY_ID?.trim() || config.company_id
  );

  let baseUrl = DEFAULT_MICROWORK_BASE_URL;
  let urlErrorMsg = '';
  try {
    baseUrl = normalizeMicroWorkBaseUrl(config.endpoint_url);
  } catch (err) {
    urlErrorMsg = err instanceof Error ? err.message : 'URL Base da API MicroWork inválida.';
  }

  const allParts = await db
    .select({
      code: parts.code,
      price: parts.price,
      mode: parts.mode,
      microworkPrice: parts.microworkPrice,
      manualFallbackPrice: parts.manualFallbackPrice,
      manualFallbackUpdatedAt: parts.manualFallbackUpdatedAt,
      updatedAt: parts.updatedAt,
    })
    .from(parts);

  const persistFailureState = async (result: SyncResult, reasonLabel: string) => {
    const contingencyCodes: string[] = [];
    await db.transaction(async (tx) => {
      for (const part of allParts) {
        if (part.mode === 'manual') {
          const manualFallback =
            part.manualFallbackPrice !== null &&
            part.manualFallbackPrice !== undefined &&
            Number(part.manualFallbackPrice) > 0
              ? Number(part.manualFallbackPrice)
              : Number(part.price) > 0
                ? Number(part.price)
                : null;
          await tx
            .update(parts)
            .set({
              syncStatus: 'Manual (preservado)',
              ...(manualFallback !== null && (part.manualFallbackPrice === null || Number(part.manualFallbackPrice) <= 0)
                ? {
                    manualFallbackPrice: manualFallback,
                    manualFallbackUpdatedAt: part.updatedAt || nowIso,
                  }
                : {}),
            })
            .where(eq(parts.code, part.code));
          continue;
        }
        const fallbackUpdate = resolveContingencyFallbackUpdate(part, reasonLabel, nowIso);
        if (fallbackUpdate.usedContingency) {
          contingencyCodes.push(part.code);
        }
        await tx
          .update(parts)
          .set({
            price: fallbackUpdate.price,
            manualFallbackPrice: fallbackUpdate.manualFallbackPrice,
            manualFallbackUpdatedAt: fallbackUpdate.manualFallbackUpdatedAt,
            syncStatus: fallbackUpdate.syncStatus,
          })
          .where(eq(parts.code, part.code));
      }

      result.contingencyCount = contingencyCodes.length;
      result.contingencyCodes = contingencyCodes;

      const updatedConfig = {
        ...config,
        endpoint_url: baseUrl,
        schema,
        company_id: companyId,
        last_sync_at: nowIso,
        last_sync_result: result.message,
      };
      await tx
        .update(integrations)
        .set({ configJson: JSON.stringify(updatedConfig), updatedAt: nowIso })
        .where(eq(integrations.key, 'microwork'));
    });

    await upsertSettingValue('last_price_sync', JSON.stringify({ timestamp: nowIso }));
    await upsertSettingValue('last_price_sync_log', JSON.stringify(result));
  };

  if (urlErrorMsg) {
    const result: SyncResult = {
      success: false,
      timestamp: nowIso,
      updatedCount: 0,
      preservedCount: allParts.length,
      manualCount: allParts.filter((p) => p.mode === 'manual').length,
      errorDetails: [{ code: 'CONFIG', detail: urlErrorMsg }],
      message: `${urlErrorMsg} Preços de contingência mantidos com segurança.`,
    };
    await persistFailureState(result, 'URL inválida');
    return result;
  }

  if (!token && !cookie) {
    const message = manualTrigger
      ? 'Token Bearer do MicroWork não configurado. Preços manuais de contingência mantidos com segurança.'
      : 'Rotina periódica executada: token MicroWork não configurado, preços de contingência mantidos.';
    const result: SyncResult = {
      success: false,
      timestamp: nowIso,
      updatedCount: 0,
      preservedCount: allParts.length,
      manualCount: allParts.filter((p) => p.mode === 'manual').length,
      errorDetails: [{ code: 'TOKEN', detail: message }],
      message,
    };
    await persistFailureState(result, 'Token não configurado');
    return result;
  }

  const buildPriceSyncHeaders = (effectiveToken: string): Record<string, string> => {
    const h = buildMicroWorkHeaders(effectiveToken, schema);
    if (cookie) h.Cookie = cookie;
    return h;
  };

  const fetchWithAuthRecovery = async (url: string, logContext: string): Promise<HttpJsonResult> => {
    const tokenBefore = getEffectiveMicroWorkToken(row?.secretValue);
    let res = await fetchMicroWorkJson(url, buildPriceSyncHeaders, 15000, {
      dbSecretValue: row?.secretValue,
      baseToken,
      minGapMs: MICROWORK_PRICE_SYNC_GAP_MS,
      logContext,
    });
    if (!res.ok && (res.status === 401 || res.status === 403)) {
      const recovery = await attemptMicroWorkAuthRecovery({
        baseUrl,
        schema,
        failedToken: tokenBefore,
        dbSecretValue: row?.secretValue,
        cookie,
        baseToken,
      });
      if (recovery.recovered) {
        res = await fetchMicroWorkJson(
          url,
          (effectiveToken: string) => {
            const h = buildMicroWorkHeaders(
              recovery.useCookieOnly ? '' : effectiveToken || recovery.token,
              schema
            );
            if (cookie) h.Cookie = cookie;
            return h;
          },
          15000,
          {
            dbSecretValue: row?.secretValue,
            baseToken,
            minGapMs: MICROWORK_PRICE_SYNC_GAP_MS,
            logContext: `${logContext}-recovery`,
          }
        );
      }
    }
    return res;
  };

  const outcomes: PartLookupOutcome[] = [];
  let fatalAbort: { message: string; status?: number } | null = null;
  let detailPathVariant: 'consultagerencial' | 'direct' = 'consultagerencial';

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

    const cleanTrimmed = part.code.trim().toUpperCase();
    const compactCode = cleanTrimmed.replace(/\s+/g, '');
    const canonicalCode = normalizePartCodeForMatch(part.code);

    if (!cleanTrimmed && !canonicalCode) {
      return {
        code: part.code,
        mode: part.mode,
        currentPrice: part.price,
        outcomeType: 'not_found',
        salePrice: null,
      };
    }

    // Lista deduplicada de variantes de busca (código limpo e código canônico sem hífens/espaços)
    const searchVariants = Array.from(
      new Set([compactCode || cleanTrimmed, canonicalCode].filter(Boolean))
    );

    let match: { idMercadoria: string; idMercadoriaBase: string; matchedCode: string } | null = null;

    for (const queryVariant of searchVariants) {
      const step1Url = `${baseUrl}/api/mercadoria/obtermercadoriascomboboxsimples?texto=${encodeURIComponent(
        queryVariant
      )}&idEmpresa=${encodeURIComponent(companyId)}`;
      const step1 = await fetchWithAuthRecovery(step1Url, `peca:${queryVariant}`);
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
          isConflict: step1.status === 409,
          errorDetail: step1.errorMessage,
        };
      }

      const step1Items = unwrapArray(step1.data);
      match = findExactMercadoriaMatch(step1Items, part.code);
      if (match) break;
    }

    if (!match) {
      return {
        code: part.code,
        mode: part.mode,
        currentPrice: part.price,
        outcomeType: 'not_found',
        salePrice: null,
      };
    }

    // Passo 2: Obter ValorBaseVenda no detalhe gerencial da mercadoria (obtermercadoria/{idMercadoria})
    const step2Url = buildObterMercadoriaUrl(baseUrl, match.idMercadoria, detailPathVariant);
    let step2 = await fetchWithAuthRecovery(step2Url, `mercadoria:${part.code}`);

    // Fallback pontual caso o caminho da rota no tenant seja /api/mercadoria/obtermercadoria/{idMercadoria}
    if (!step2.ok && (step2.status === 404 || step2.status === 405)) {
      if (detailPathVariant === 'consultagerencial') {
        const directUrl = buildObterMercadoriaUrl(baseUrl, match.idMercadoria, 'direct');
        const directRes = await fetchWithAuthRecovery(directUrl, `mercadoria-direct:${part.code}`);
        if (directRes.ok || (directRes.status !== 404 && directRes.status !== 405)) {
          detailPathVariant = 'direct';
          step2 = directRes;
        }
      }
      if (!step2.ok && step2.status === 404 && match.idMercadoriaBase !== match.idMercadoria) {
        const baseIdUrl = buildObterMercadoriaUrl(baseUrl, match.idMercadoriaBase, detailPathVariant);
        const baseIdRes = await fetchWithAuthRecovery(baseIdUrl, `mercadoria-base:${part.code}`);
        if (baseIdRes.ok || baseIdRes.status !== 404) {
          step2 = baseIdRes;
        }
      }
    }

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
        isConflict: step2.status === 409,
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

  // Execução estritamente sequencial (1 peça por vez na fila global) com pausa progressiva em caso de HTTP 409
  let consecutiveConflictParts = 0;
  let abortedDueToConflict = false;
  for (let i = 0; i < allParts.length; i += 1) {
    const part = allParts[i];
    const outcome = await lookupSinglePart(part);
    outcomes.push(outcome);
    if (outcome.fatalError) {
      fatalAbort = { message: outcome.fatalError, status: outcome.fatalStatus };
      // Preenche os itens restantes com o motivo da falha para que nenhum item atualizado até aqui seja descartado
      const remainingReason =
        outcome.fatalStatus === 401
          ? 'HTTP 401 (token expirado/inválido)'
          : 'HTTP 403 (sem permissão)';
      for (let j = i + 1; j < allParts.length; j += 1) {
        const rem = allParts[j];
        outcomes.push({
          code: rem.code,
          mode: rem.mode,
          currentPrice: rem.price,
          outcomeType: rem.mode === 'manual' ? 'manual' : 'request_error',
          salePrice: null,
          errorDetail: remainingReason,
        });
      }
      break;
    }

    if (outcome.isConflict) {
      consecutiveConflictParts += 1;
      if (consecutiveConflictParts >= 3) {
        abortedDueToConflict = true;
        console.warn(
          '[PRECOS SYNC] Interrompendo consultas restantes após 3 peças consecutivas com HTTP 409; aplicando contingência nos itens pendentes.'
        );
        for (let j = i + 1; j < allParts.length; j += 1) {
          const rem = allParts[j];
          outcomes.push({
            code: rem.code,
            mode: rem.mode,
            currentPrice: rem.price,
            outcomeType: rem.mode === 'manual' ? 'manual' : 'request_error',
            salePrice: null,
            isConflict: true,
            errorDetail: 'HTTP 409 (token bloqueado por acesso simultâneo no MicroWork)',
          });
        }
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, consecutiveConflictParts * 3000));
    } else if (outcome.outcomeType !== 'manual') {
      consecutiveConflictParts = 0;
      if (i < allParts.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, MICROWORK_PRICE_SYNC_GAP_MS));
      }
    }
  }

  const hasPartialUpdatesBeforeAuthFailure =
    Boolean(fatalAbort) && outcomes.some((o) => o.outcomeType === 'updated');

  if (fatalAbort && !hasPartialUpdatesBeforeAuthFailure) {
    const reasonLabel =
      fatalAbort.status === 401
        ? 'HTTP 401 (token expirado/inválido)'
        : 'HTTP 403 (sem permissão)';
    const message = `Falha de autenticação no MicroWork (${fatalAbort.message}). Preços manuais de contingência mantidos sem encerrar sua sessão.`;
    const failResult: SyncResult = {
      success: false,
      timestamp: nowIso,
      updatedCount: 0,
      preservedCount: allParts.length,
      manualCount: allParts.filter((p) => p.mode === 'manual').length,
      errorDetails: [{ code: 'AUTH', detail: fatalAbort.message }],
      message,
    };
    await persistFailureState(failResult, reasonLabel);
    return failResult;
  }

  let updatedCount = 0;
  let preservedCount = 0;
  let manualCount = 0;
  let contingencyCount = 0;
  const contingencyCodes: string[] = [];
  const updatedCodes: string[] = [];
  const notFoundCodes: string[] = [];
  const companyNotFoundCodes: string[] = [];
  const zeroOrNullCodes: string[] = [];
  const errorCodes: string[] = [];
  const errorDetails: SyncErrorDetail[] = [];

  const partByCode = new Map(allParts.map((p) => [p.code, p]));

  await db.transaction(async (tx) => {
    for (const outcome of outcomes) {
      if (!outcome) continue;
      const partRecord = partByCode.get(outcome.code) || {
        code: outcome.code,
        price: outcome.currentPrice,
        mode: outcome.mode,
        microworkPrice: null,
        manualFallbackPrice: null,
        manualFallbackUpdatedAt: null,
        updatedAt: nowIso,
      };

      if (outcome.outcomeType === 'manual') {
        preservedCount += 1;
        manualCount += 1;
        const manualFallback =
          partRecord.manualFallbackPrice !== null &&
          partRecord.manualFallbackPrice !== undefined &&
          Number(partRecord.manualFallbackPrice) > 0
            ? Number(partRecord.manualFallbackPrice)
            : Number(partRecord.price) > 0
              ? Number(partRecord.price)
              : null;
        await tx
          .update(parts)
          .set({
            syncStatus: 'Manual (preservado)',
            ...(manualFallback !== null &&
            (partRecord.manualFallbackPrice === null ||
              Number(partRecord.manualFallbackPrice) <= 0)
              ? {
                  manualFallbackPrice: manualFallback,
                  manualFallbackUpdatedAt: partRecord.updatedAt || nowIso,
                }
              : {}),
          })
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
        updatedCodes.push(outcome.code);
        await tx
          .update(parts)
          .set({
            price: outcome.salePrice,
            microworkPrice: outcome.salePrice,
            manualFallbackPrice: outcome.salePrice,
            manualFallbackUpdatedAt: nowIso,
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
      let shortReason = 'Indisponível no ERP';
      if (outcome.outcomeType === 'not_found') {
        notFoundCodes.push(outcome.code);
        shortReason = 'Código não encontrado';
      } else if (outcome.outcomeType === 'company_not_found') {
        companyNotFoundCodes.push(outcome.code);
        shortReason = `Empresa ${companyId} sem registro`;
      } else if (outcome.outcomeType === 'zero_or_null') {
        zeroOrNullCodes.push(outcome.code);
        shortReason = 'ValorBaseVenda zerado';
      } else {
        errorCodes.push(outcome.code);
        errorDetails.push({
          code: outcome.code,
          detail: outcome.errorDetail || 'Erro desconhecido na consulta ao MicroWork.',
        });
        shortReason = outcome.errorDetail
          ? `Erro (${outcome.errorDetail.slice(0, 42)})`
          : 'Erro na consulta';
      }

      // Aplica automaticamente o preço manual de contingência sem zerar preços válidos
      const fallbackUpdate = resolveContingencyFallbackUpdate(partRecord, shortReason, nowIso);
      if (fallbackUpdate.usedContingency) {
        contingencyCount += 1;
        contingencyCodes.push(outcome.code);
      }

      await tx
        .update(parts)
        .set({
          price: fallbackUpdate.price,
          manualFallbackPrice: fallbackUpdate.manualFallbackPrice,
          manualFallbackUpdatedAt: fallbackUpdate.manualFallbackUpdatedAt,
          syncStatus: fallbackUpdate.syncStatus,
        })
        .where(eq(parts.code, outcome.code));
    }
  });

  const formatList = (codes: string[]) => codes.join(', ');

  const reasons: string[] = [];
  if (abortedDueToConflict) {
    reasons.push('Concorrência HTTP 409 persistente após tentativas de espera');
  }
  if (manualCount > 0) reasons.push(`Manual: ${manualCount}`);
  if (contingencyCount > 0) {
    reasons.push(`Contingência ativa (${contingencyCount}): ${formatList(contingencyCodes)}`);
  }
  if (notFoundCodes.length > 0) {
    reasons.push(`Não encontradas no ERP (${notFoundCodes.length}): ${formatList(notFoundCodes)}`);
  }
  if (companyNotFoundCodes.length > 0) {
    reasons.push(
      `Empresa ${companyId} ausente no grid (${companyNotFoundCodes.length}): ${formatList(
        companyNotFoundCodes
      )}`
    );
  }
  if (zeroOrNullCodes.length > 0) {
    reasons.push(
      `ValorBaseVenda nulo/zerado (${zeroOrNullCodes.length}): ${formatList(zeroOrNullCodes)}`
    );
  }
  if (errorCodes.length > 0) {
    reasons.push(`Erros de API (${errorCodes.length}): ${formatList(errorCodes)}`);
  }

  const reasonSummary = reasons.length > 0 ? ` Detalhes — ${reasons.join('; ')}.` : '';
  const allAutoErrored =
    updatedCount === 0 && errorCodes.length > 0 && errorCodes.length === allParts.length - manualCount;
  const message = `Sincronização concluída (${schema} · Empresa ${companyId}): ${updatedCount} atualizada(s), ${preservedCount} preservada(s).${reasonSummary}`;

  const syncResult: SyncResult = {
    success: !allAutoErrored && !abortedDueToConflict,
    timestamp: nowIso,
    updatedCount,
    preservedCount,
    manualCount,
    contingencyCount,
    contingencyCodes,
    updatedCodes,
    notFoundCodes,
    companyNotFoundCodes,
    zeroOrNullCodes,
    errorDetails,
    message,
  };

  console.log(`[PRECOS SYNC] ${message}`);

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
  await upsertSettingValue('last_price_sync_log', JSON.stringify(syncResult));

  return syncResult;
}

export function startWeeklySyncScheduler() {
  const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

  const checkAndRun = async () => {
    try {
      if (isBoxSyncLocked()) {
        console.log('[BOX SYNC] Rotina agendada adiada porque há sincronização do BOX em andamento.');
        return;
      }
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

export type BoxSyncTrigger = 'manual' | 'automatic' | 'scheduled';

export const BOX_SYNC_LOCK_STALE_MS = 3 * 60 * 1000;
export const BOX_SYNC_RETRY_AFTER_SECONDS = 5;
export const BOX_SYNC_HTTP_TIMEOUT_MS = 75_000;
const BOX_SNAPSHOT_CACHE_SETTING_KEY = 'box_last_snapshot_cache';

export interface BoxSyncLockState {
  locked: boolean;
  lockId: string | null;
  startedAtMs: number | null;
  startedAtIso: string | null;
  trigger: BoxSyncTrigger | null;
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
  startedAt?: string;
  elapsedSeconds?: number;
  retryAfterSeconds?: number;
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

let boxSyncLockState: BoxSyncLockState = {
  locked: false,
  lockId: null,
  startedAtMs: null,
  startedAtIso: null,
  trigger: null,
};

export function getBoxSyncLockSnapshot(): BoxSyncLockState {
  return { ...boxSyncLockState };
}

export function isBoxSyncLocked(nowMs = Date.now(), staleMs = BOX_SYNC_LOCK_STALE_MS): boolean {
  if (!boxSyncLockState.locked || boxSyncLockState.startedAtMs === null) {
    return false;
  }
  return nowMs - boxSyncLockState.startedAtMs < staleMs;
}

export function resetBoxSyncLockOnStartup(): void {
  const hadLock = boxSyncLockState.locked;
  boxSyncLockState = {
    locked: false,
    lockId: null,
    startedAtMs: null,
    startedAtIso: null,
    trigger: null,
  };
  if (hadLock) {
    console.warn('[BOX SYNC] Lock residual encontrado e limpo na inicialização do servidor.');
  } else {
    console.log('[BOX SYNC] Estado de lock inicializado limpo.');
  }
}

export function acquireBoxSyncLock(
  trigger: BoxSyncTrigger = 'manual',
  options?: { nowMs?: number; staleMs?: number }
):
  | { acquired: true; lockId: string; startedAtMs: number; startedAtIso: string; replacedStale: boolean }
  | {
      acquired: false;
      startedAt: string;
      elapsedSeconds: number;
      retryAfterSeconds: number;
    } {
  const nowMs = options?.nowMs ?? Date.now();
  const staleMs = options?.staleMs ?? BOX_SYNC_LOCK_STALE_MS;
  let replacedStale = false;

  if (boxSyncLockState.locked && boxSyncLockState.startedAtMs !== null) {
    const elapsedMs = Math.max(0, nowMs - boxSyncLockState.startedAtMs);
    if (elapsedMs < staleMs) {
      return {
        acquired: false,
        startedAt:
          boxSyncLockState.startedAtIso || new Date(boxSyncLockState.startedAtMs).toISOString(),
        elapsedSeconds: Math.floor(elapsedMs / 1000),
        retryAfterSeconds: BOX_SYNC_RETRY_AFTER_SECONDS,
      };
    }

    replacedStale = true;
    console.warn(
      `[BOX SYNC] Lock expirado (stale) liberado após ${Math.floor(elapsedMs / 1000)}s ` +
        `(lock anterior iniciado em ${boxSyncLockState.startedAtIso || 'desconhecido'}, trigger=${boxSyncLockState.trigger}).`
    );
    boxSyncLockState = {
      locked: false,
      lockId: null,
      startedAtMs: null,
      startedAtIso: null,
      trigger: null,
    };
  }

  const lockId = crypto.randomUUID();
  const startedAtIso = new Date(nowMs).toISOString();
  boxSyncLockState = {
    locked: true,
    lockId,
    startedAtMs: nowMs,
    startedAtIso,
    trigger,
  };
  return { acquired: true, lockId, startedAtMs: nowMs, startedAtIso, replacedStale };
}

export function releaseBoxSyncLock(lockId: string): boolean {
  if (!boxSyncLockState.locked || boxSyncLockState.lockId !== lockId) {
    return false;
  }
  boxSyncLockState = {
    locked: false,
    lockId: null,
    startedAtMs: null,
    startedAtIso: null,
    trigger: null,
  };
  return true;
}

export async function runWithBoxSyncLock(
  trigger: BoxSyncTrigger,
  task: (lockCtx: { lockId: string; startedAtMs: number; startedAtIso: string }) => Promise<MicroWorkBoxGridResponse>,
  options?: { nowMs?: number; staleMs?: number }
): Promise<MicroWorkBoxGridResponse> {
  const attempt = acquireBoxSyncLock(trigger, options);
  if (!attempt.acquired) {
    console.warn(
      `[BOX SYNC] Conflito HTTP 409 (${trigger}): sincronização já em andamento desde ${attempt.startedAt} (${attempt.elapsedSeconds}s).`
    );
    return {
      ok: false,
      status: 409,
      code: 'MICROWORK_CONFLICT',
      startedAt: attempt.startedAt,
      elapsedSeconds: attempt.elapsedSeconds,
      retryAfterSeconds: attempt.retryAfterSeconds,
      errorMessage:
        'Uma sincronização já está em andamento no momento. Os dados atuais foram mantidos — tente novamente em alguns instantes.',
    };
  }

  console.log(`[BOX SYNC] Início (${trigger}) em ${attempt.startedAtIso} (lock=${attempt.lockId.slice(0, 8)}).`);
  try {
    const result = await task({
      lockId: attempt.lockId,
      startedAtMs: attempt.startedAtMs,
      startedAtIso: attempt.startedAtIso,
    });
    const durationMs = Date.now() - attempt.startedAtMs;
    if (result.ok) {
      const count = Array.isArray((result.data as { rows?: unknown[] } | undefined)?.rows)
        ? (result.data as { rows: unknown[] }).rows.length
        : 0;
      console.log(`[BOX SYNC] Fim (${trigger}) com sucesso em ${durationMs}ms · ${count} O.S.`);
    } else {
      console.error(
        `[BOX SYNC] Fim (${trigger}) com erro HTTP ${result.status} em ${durationMs}ms: ${result.errorMessage || 'erro desconhecido'}`
      );
    }
    return result;
  } catch (err) {
    const durationMs = Date.now() - attempt.startedAtMs;
    console.error(
      `[BOX SYNC] Exceção não tratada (${trigger}) após ${durationMs}ms:`,
      err instanceof Error ? err.message : err
    );
    throw err;
  } finally {
    releaseBoxSyncLock(attempt.lockId);
  }
}

export interface BoxCachedSnapshot {
  rows: unknown[];
  totalCount: number;
  referenceDate: string;
  referenceDay: string;
  lastSuccessAt: string;
  consultores?: ConsultorPublicEntry[];
}

const boxSnapshotCacheByDate = new Map<string, BoxCachedSnapshot>();
let boxSnapshotDbLoaded = false;

async function ensureSnapshotCacheLoaded(): Promise<void> {
  if (boxSnapshotDbLoaded) return;
  boxSnapshotDbLoaded = true;
  try {
    const raw = await getSettingValue(BOX_SNAPSHOT_CACHE_SETTING_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, BoxCachedSnapshot>;
    if (!parsed || typeof parsed !== 'object') return;
    for (const [dateKey, snap] of Object.entries(parsed)) {
      if (isValidIsoDateString(dateKey) && snap && Array.isArray(snap.rows)) {
        boxSnapshotCacheByDate.set(dateKey, snap);
      }
    }
  } catch {
    // Cache em memória segue operando normalmente mesmo se falhar leitura do DB
  }
}

async function saveCachedBoxSnapshot(dateIso: string, snapshot: BoxCachedSnapshot): Promise<void> {
  if (!isValidIsoDateString(dateIso)) return;
  await ensureSnapshotCacheLoaded();
  boxSnapshotCacheByDate.set(dateIso, snapshot);

  // Mantém no máximo os últimos 7 dias para evitar crescimento indefinido
  const keys = Array.from(boxSnapshotCacheByDate.keys()).sort();
  while (keys.length > 7) {
    const oldest = keys.shift();
    if (oldest) boxSnapshotCacheByDate.delete(oldest);
  }

  try {
    const serialized: Record<string, BoxCachedSnapshot> = {};
    for (const [k, v] of boxSnapshotCacheByDate.entries()) {
      serialized[k] = v;
    }
    await upsertSettingValue(BOX_SNAPSHOT_CACHE_SETTING_KEY, JSON.stringify(serialized));
  } catch {
    // Não propaga erro de escrita de cache
  }
}

export async function getCachedBoxSnapshot(dateIso?: unknown): Promise<BoxCachedSnapshot | null> {
  await ensureSnapshotCacheLoaded();
  const targetDate =
    typeof dateIso === 'string' && isValidIsoDateString(dateIso.trim())
      ? dateIso.trim()
      : getTodayBahiaIsoDate();
  return boxSnapshotCacheByDate.get(targetDate) ?? null;
}

export async function fetchMicroWorkBoxOsGrid(params?: {
  date?: unknown;
  periodoInicial?: unknown;
  periodoFinal?: unknown;
  skip?: unknown;
  take?: unknown;
  triggerType?: unknown;
}): Promise<MicroWorkBoxGridResponse> {
  const trigger: BoxSyncTrigger =
    params?.triggerType === 'automatic'
      ? 'automatic'
      : params?.triggerType === 'scheduled'
        ? 'scheduled'
        : 'manual';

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

  return runWithBoxSyncLock(trigger, async (lockCtx) => {
    await ensureDatabaseSeeded();

    const [row, panelDoc, panelSecrets] = await Promise.all([
      getIntegrationRow('microwork'),
      getStoredPanelModulesDocument(),
      getStoredPanelSecrets(),
    ]);

    if (panelDoc.customized && !panelDoc.box.enabled) {
      return {
        ok: false,
        status: 403,
        code: 'MICROWORK_FORBIDDEN',
        errorMessage: 'O módulo BOX está desativado nas configurações do Gestor.',
      };
    }

    const config = safeJsonParse<StoredMicroWorkConfig>(row?.configJson, {
      endpoint_url: DEFAULT_MICROWORK_BASE_URL,
      schema: DEFAULT_MICROWORK_SCHEMA,
      company_id: DEFAULT_MICROWORK_COMPANY_ID,
    });

    const baseUrl = normalizeMicroWorkBaseUrl(
      (panelDoc.customized ? panelDoc.box.base_url : '') ||
        process.env.MICROWORK_BASE_URL?.trim() ||
        config.endpoint_url
    );
    const gridUrlCheck =
      panelDoc.customized && panelDoc.box.grid_url
        ? validateSafeExternalPanelUrl(panelDoc.box.grid_url, {
            allowEmpty: false,
            fieldLabel: 'URL da Grade de O.S. (BOX)',
          })
        : null;
    if (gridUrlCheck && !gridUrlCheck.ok) {
      return {
        ok: false,
        status: 400,
        code: 'MICROWORK_ERROR',
        errorMessage: gridUrlCheck.error,
      };
    }
    const baseTargetUrl = gridUrlCheck?.ok ? gridUrlCheck.value : resolveBoxGridTargetUrl(baseUrl);
    const gridMethod = panelDoc.customized ? panelDoc.box.grid_method : 'POST';
    const gridTimeoutMs = panelDoc.customized ? panelDoc.box.timeout_ms : BOX_SYNC_HTTP_TIMEOUT_MS;
    const customHeadersCheck = panelDoc.customized
      ? parseAndValidateHeadersJson(panelDoc.box.grid_headers_json, 'Cabeçalhos JSON do BOX')
      : null;
    const customGridHeaders = customHeadersCheck?.ok ? customHeadersCheck.headers : {};

    const schema = normalizeMicroWorkSchema(
      (panelDoc.customized ? panelDoc.box.schema : '') ||
        process.env.MICROWORK_SCHEMA?.trim() ||
        config.schema
    );
    const companyIdStr = normalizeMicroWorkCompanyId(
      (panelDoc.customized ? panelDoc.box.company_id : '') ||
        process.env.MICROWORK_COMPANY_ID?.trim() ||
        config.company_id
    );
    const companyIdNum = Number.parseInt(companyIdStr, 10) || 3;
    const baseToken = normalizeBearerToken(process.env.MICROWORK_TOKEN || row?.secretValue || '');
    const token = getEffectiveMicroWorkToken(row?.secretValue);
    const cookie = sanitizeMicroWorkCookie(panelSecrets.cookie || process.env.MICROWORK_COOKIE);

    if (!token && !cookie) {
      return {
        ok: false,
        status: 503,
        code: 'MICROWORK_TOKEN_MISSING',
        errorMessage:
          'Credenciais do MicroWork não configuradas no servidor (MICROWORK_TOKEN / MICROWORK_COOKIE ou Gestor → BOX & Relatório).',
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

    const defaultRequestBody = {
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

    let requestBodyPayload: unknown = defaultRequestBody;
    if (panelDoc.customized && panelDoc.box.grid_body_json.trim()) {
      try {
        requestBodyPayload = interpolateJsonTemplate(panelDoc.box.grid_body_json, {
          skip,
          take,
          idEmpresa: companyIdNum,
          periodoInicial,
          periodoFinal,
        });
      } catch {
        requestBodyPayload = defaultRequestBody;
      }
    }

    const targetUrl =
      gridMethod === 'GET'
        ? appendJsonParamsToUrl(baseTargetUrl, requestBodyPayload)
        : baseTargetUrl;
    const serializedGridBody = gridMethod === 'POST' ? JSON.stringify(requestBodyPayload) : undefined;

    try {
      const callGridWithAuth = async (authToken: string, useCookieOnly: boolean) => {
        const result = await executeQueuedMicroWorkRequest({
          url: targetUrl,
          method: gridMethod,
          timeoutMs: gridTimeoutMs,
          dbSecretValue: row?.secretValue,
          baseToken,
          logContext: 'box-grid',
          ...(serializedGridBody !== undefined ? { body: serializedGridBody } : {}),
          buildHeaders: (effectiveToken) => {
            const effective = useCookieOnly ? '' : effectiveToken || authToken;
            const reqHeaders: Record<string, string> = {
              Accept: 'application/json, text/plain, */*',
              ...(gridMethod === 'POST' ? { 'Content-Type': 'application/json; charset=UTF-8' } : {}),
              Origin: 'https://microworkcloud.com.br',
              Referer: 'https://microworkcloud.com.br/cloud/',
              'x-schema': schema,
              ...customGridHeaders,
            };
            if (effective && !useCookieOnly) {
              reqHeaders.Authorization = `Bearer ${effective}`;
            }
            if (cookie) {
              reqHeaders.Cookie = cookie;
            }
            return reqHeaders;
          },
        });
        return { resp: result.resp, rawText: result.rawText };
      };

      let { resp, rawText } = await callGridWithAuth(token, false);

      if (resp.status === 401 || resp.status === 403) {
        const recovery = await attemptMicroWorkAuthRecovery({
          baseUrl,
          schema,
          failedToken: token,
          dbSecretValue: row?.secretValue,
          cookie,
          baseToken,
        });
        if (recovery.recovered) {
          const retried = await callGridWithAuth(recovery.token, recovery.useCookieOnly);
          resp = retried.resp;
          rawText = retried.rawText;
        }
      }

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
        const isUpstreamTokenLock =
          resp.status === 409 && /token\s+locked\s+due\s+to\s+concurrent\s+access/i.test(detail || rawText);
        const authHint =
          resp.status === 401
            ? 'sessão/token do MicroWork expirado ou inválido'
            : resp.status === 403
              ? 'acesso restrito pelo MicroWork para este schema/empresa ou origem'
              : isUpstreamTokenLock
                ? 'token/sessão do MicroWork bloqueado por uso simultâneo ou sessão expirada — renove o Token Bearer no Gestor → BOX & Relatório'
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

        const elapsedSeconds = Math.max(0, Math.floor((Date.now() - lockCtx.startedAtMs) / 1000));
        return {
          ok: false,
          status: resp.status,
          code,
          errorMessage: detail ? `${statusLabel}: ${detail}` : statusLabel,
          ...(resp.status === 409
            ? {
                startedAt: lockCtx.startedAtIso,
                elapsedSeconds,
                retryAfterSeconds: BOX_SYNC_RETRY_AFTER_SECONDS,
              }
            : {}),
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
      const enrichedRawRows = await enrichBoxOrdersWithDetails(rawRows, {
        baseUrl,
        schema,
        dateIso: dayRange.dateIso,
        companyIdNum,
        dbSecretValue: row?.secretValue,
        baseToken,
        cookie,
        customHeaders: customGridHeaders,
        ...(panelDoc.customized
          ? {
              osDetailOverrideUrl: panelDoc.box.os_detail_url || null,
              osDetailMethod: panelDoc.box.os_detail_method,
              osDetailBodyJson: panelDoc.box.os_detail_body_json,
              apontamentosUrlTemplate: panelDoc.box.apontamentos_url,
              apontamentosMethod: panelDoc.box.apontamentos_method,
            }
          : {}),
      });
      const effectiveTokenAfterGrid = getEffectiveMicroWorkToken(row?.secretValue);
      const consultoresRes = await fetchMicroWorkConsultores(false);
      const missingPeopleMap = await resolveMissingMicroWorkPeople(enrichedRawRows, {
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
      const canonicalRows = normalizeBoxRowsToCanonical(enrichedRawRows, combinedPeopleMap);
      const nowIso = new Date().toISOString();
      const snapshotPayload: BoxCachedSnapshot = {
        rows: canonicalRows,
        totalCount: canonicalRows.length,
        referenceDate: dayRange.dateIso,
        referenceDay: dayRange.referenceDay,
        lastSuccessAt: nowIso,
        consultores: consultoresRes.consultores,
      };
      await saveCachedBoxSnapshot(dayRange.dateIso, snapshotPayload);

      return {
        ok: true,
        status: resp.status,
        data: snapshotPayload,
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
  });
}

interface CachedOsDetailEntry {
  detail: Record<string, unknown> | null;
  expiresAt: number;
}

interface CachedOsApontamentosEntry {
  apontamentos: unknown[] | null;
  expiresAt: number;
}

const OS_DETAIL_CACHE_TTL_MS = 2 * 60 * 1000;
const OS_DETAIL_MISS_TTL_MS = 60 * 1000;
const OS_DETAIL_ENDPOINT_NONE_TTL_MS = 5 * 60 * 1000;
const OS_APONTAMENTOS_CACHE_TTL_MS = 2 * 60 * 1000;
const OS_APONTAMENTOS_MISS_TTL_MS = 60 * 1000;
const OS_APONTAMENTOS_UNAVAILABLE_TTL_MS = 5 * 60 * 1000;
const osDetailCache = new Map<string, CachedOsDetailEntry>();
const osDetailEndpointPatternCache = new Map<
  string,
  { patternIndex: number | 'none'; expiresAt: number }
>();
const osApontamentosCache = new Map<string, CachedOsApontamentosEntry>();
const osApontamentosUnavailableCache = new Map<string, number>();

function getFirstNonEmptyProperty(
  obj: Record<string, unknown>,
  targetKeys: string[]
): { found: boolean; value: unknown } {
  const normalizedMap = new Map<string, unknown>();
  for (const [k, v] of Object.entries(obj)) {
    normalizedMap.set(k.toLowerCase(), v);
  }
  for (const key of targetKeys) {
    const lower = key.toLowerCase();
    if (!normalizedMap.has(lower)) continue;
    const val = normalizedMap.get(lower);
    if (val === undefined || val === null) continue;
    if (typeof val === 'string' && !val.trim()) continue;
    if (Array.isArray(val) && val.length === 0) continue;
    return { found: true, value: val };
  }
  return { found: false, value: undefined };
}

export function readOrderRowId(rowObj: Record<string, unknown>): string {
  const normalizedMap = new Map<string, unknown>();
  for (const [k, v] of Object.entries(rowObj)) {
    normalizedMap.set(k.toLowerCase(), v);
  }
  const priorityKeys = [
    'IdOS',
    'id_os',
    'IdOrdemServico',
    'Id',
    'Chave',
    'Codigo',
    'Numero',
    'NumeroOS',
  ];
  for (const key of priorityKeys) {
    const val = normalizedMap.get(key.toLowerCase());
    if (val === undefined || val === null) continue;
    const cleaned = String(val).trim();
    if (!cleaned || cleaned === '0') continue;
    if (/^[a-zA-Z0-9_-]{1,40}$/.test(cleaned)) {
      return cleaned;
    }
  }
  return '';
}

function rowAlreadyHasRichDetails(rowObj: Record<string, unknown>): boolean {
  const servicosProp = getFirstNonEmptyProperty(rowObj, [
    'Servicos',
    'servicos',
    'OSServicos',
    'Itens',
    'itens',
  ]);
  const hasServicos = Array.isArray(servicosProp.value) && servicosProp.value.length > 0;
  const solicitacaoProp = getFirstNonEmptyProperty(rowObj, [
    'solicitacao_cliente',
    'SolicitacaoCliente',
    'SolicitacoesReclamacoesCliente',
    'SolicitacoesReclamacoes',
    'Solicitacao',
  ]);
  const hasSolicitacao =
    typeof solicitacaoProp.value === 'string' && solicitacaoProp.value.trim().length > 0;
  const consultorProp = getFirstNonEmptyProperty(rowObj, [
    'consultor',
    'Consultor',
    'NomeConsultor',
    'PessoaConsultor',
    'OSConsultores',
    'IdConsultor',
    'IdPessoaConsultorAbertura',
    'IdPessoaConsultorInspecao',
    'IdPessoaConsultorPreFechamento',
    'IdPessoaConsultorFechamento',
    'AutoCompletePessoaConsultorAbertura',
    'AutoCompletePessoaConsultorInspecao',
    'PreCheckListPessoaResponsavel',
  ]);
  const hasConsultor =
    consultorProp.found &&
    String(consultorProp.value).trim() !== '' &&
    String(consultorProp.value).trim() !== '—';
  const tecnicoProp = getFirstNonEmptyProperty(rowObj, [
    'tecnico',
    'Tecnico',
    'NomeTecnico',
    'IdTecnico',
    'IdPessoaTecnico',
    'AutoCompleteRevisaoPessoaTecnico',
    'Responsaveis',
  ]);
  const hasTecnico =
    tecnicoProp.found &&
    String(tecnicoProp.value).trim() !== '' &&
    String(tecnicoProp.value).trim() !== '—' &&
    String(tecnicoProp.value).trim() !== 'SEM TÉCNICO';
  const tmoProp = getFirstNonEmptyProperty(rowObj, [
    'tmo_servico',
    'TMO',
    'tmo',
    'Tmo',
    'TotalTMO',
    'TempoTMO',
  ]);
  const hasTmo =
    tmoProp.found &&
    String(tmoProp.value).trim() !== '' &&
    String(tmoProp.value).trim() !== '—';
  const valorProp = getFirstNonEmptyProperty(rowObj, [
    'valor_total',
    'ValorTotal',
    'TotalServico',
    'total_servico',
  ]);
  const hasFinanceiro = valorProp.found;
  const apontamentoProp = getFirstNonEmptyProperty(rowObj, [
    'situacao_apontamento',
    'SituacaoApontamento',
  ]);
  const hasApontamento =
    typeof apontamentoProp.value === 'string' &&
    apontamentoProp.value.trim().length > 0 &&
    normalizeForSearch(apontamentoProp.value) !== 'nao informada';

  return (
    hasServicos &&
    hasSolicitacao &&
    hasConsultor &&
    hasTecnico &&
    hasTmo &&
    hasFinanceiro &&
    hasApontamento
  );
}

function rowAlreadyHasApontamentos(rowObj: Record<string, unknown>): boolean {
  for (const [k, v] of Object.entries(rowObj)) {
    const lower = k.toLowerCase();
    if (lower === 'apontamentosdetalhes' || lower === 'apontamentos_detalhes') {
      return Array.isArray(v);
    }
  }
  return false;
}

function resolveValidatedOsDetailOverrideUrl(): string | null {
  const raw = process.env.MICROWORK_OS_DETAIL_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw.replace(/\{idOS\}|\{idEmpresa\}|\{id\}/g, '1'));
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (isBlockedMicroWorkHost(parsed.hostname)) return null;
    return raw;
  } catch {
    return null;
  }
}

export function normalizeOsDetailPayload(payload: unknown): Record<string, unknown> | null {
  if (!payload) return null;
  if (Array.isArray(payload)) {
    const valid = payload.filter(
      (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')
    );
    return valid.length > 0 ? { Servicos: valid } : null;
  }
  if (typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const keys = Object.keys(obj);
    if (keys.length === 0) return null;

    // Desembrulha envelopes comuns de API ({ data: ... }, { resultado: ... }, { result: ... })
    // preservando o objeto principal completo caso já traga campos da O.S. junto de arrays (ex.: Servicos)
    if (keys.length <= 4) {
      const wrapperObjProp = getPropertyCaseInsensitive(obj, [
        'data',
        'resultado',
        'result',
        'ordemServico',
        'os',
      ]);
      if (
        wrapperObjProp.value &&
        typeof wrapperObjProp.value === 'object' &&
        !Array.isArray(wrapperObjProp.value)
      ) {
        return wrapperObjProp.value as Record<string, unknown>;
      }
      if (Array.isArray(wrapperObjProp.value)) {
        const valid = wrapperObjProp.value.filter(
          (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')
        );
        return valid.length > 0 ? { Servicos: valid } : null;
      }
    }

    const hasDirectOsFields =
      getPropertyCaseInsensitive(obj, [
        'Id',
        'IdOS',
        'Numero',
        'NumeroOS',
        'OSSituacaoTexto',
        'DataPrevisaoEntrega',
        'ModeloTexto',
        'PessoaProprietarioTexto',
        'Chassi',
        'Consultor',
        'NomeConsultor',
        'IdConsultor',
        'IdPessoaConsultorAbertura',
        'AutoCompletePessoaConsultorAbertura',
        'IdPessoaTecnico',
        'AutoCompleteRevisaoPessoaTecnico',
        'OSConsultores',
        'SolicitacaoCliente',
        'Solicitacao',
        'Abertura',
        'Principal',
        'Totais',
        'Veiculo',
      ]).found;

    if (!hasDirectOsFields) {
      const gridListProp = getPropertyCaseInsensitive(obj, ['rows', 'items']);
      if (Array.isArray(gridListProp.value)) {
        const valid = gridListProp.value.filter(
          (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')
        );
        return valid.length > 0 ? { Servicos: valid } : null;
      }
    }

    return obj;
  }
  return null;
}

export function normalizeOsApontamentosPayload(payload: unknown): unknown[] | null {
  if (!payload) return null;
  if (Array.isArray(payload)) {
    return payload.filter(
      (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')
    );
  }
  if (typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const listProp = getPropertyCaseInsensitive(obj, [
      'data',
      'resultado',
      'result',
      'apontamentos',
      'itens',
      'rows',
      'items',
    ]);
    if (Array.isArray(listProp.value)) {
      return listProp.value.filter(
        (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object')
      );
    }
  }
  return null;
}

function mergeOrderRowWithDetail(
  rowObj: Record<string, unknown>,
  detailObj: Record<string, unknown>
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...rowObj };
  for (const [k, v] of Object.entries(detailObj)) {
    if (v === null || v === undefined) continue;
    if (typeof v === 'string' && !v.trim() && merged[k] !== undefined && merged[k] !== null) {
      continue;
    }
    if (Array.isArray(v) && v.length === 0 && Array.isArray(merged[k]) && (merged[k] as unknown[]).length > 0) {
      continue;
    }
    merged[k] = v;
  }
  return merged;
}

function buildOsDetailRequestSpecs(
  safeBaseUrl: string,
  idOS: string,
  companyIdNum: number,
  overrideTemplate: string | null,
  overrideMethod: 'GET' | 'POST' = 'GET',
  overrideBodyJson = ''
): Array<{ url: string; method: 'GET' | 'POST'; body?: string }> {
  if (overrideTemplate) {
    const resolvedUrl =
      overrideTemplate.includes('{idOS}') ||
      overrideTemplate.includes('{id}') ||
      overrideTemplate.includes('{idEmpresa}')
        ? overrideTemplate
            .replace(/\{idOS\}|\{id\}/g, encodeURIComponent(idOS))
            .replace(/\{idEmpresa\}/g, encodeURIComponent(String(companyIdNum)))
        : overrideTemplate;

    if (overrideMethod === 'POST') {
      let bodyPayload: unknown = { IdOS: Number(idOS) || idOS, IdEmpresa: companyIdNum };
      if (overrideBodyJson.trim()) {
        try {
          bodyPayload = interpolateJsonTemplate(overrideBodyJson, {
            idOS: Number(idOS) || idOS,
            idEmpresa: companyIdNum,
          });
        } catch {
          // fallback ao objeto padrão
        }
      }
      return [{ url: resolvedUrl, method: 'POST', body: JSON.stringify(bodyPayload) }];
    }

    if (
      overrideTemplate.includes('{idOS}') ||
      overrideTemplate.includes('{id}') ||
      overrideTemplate.includes('{idEmpresa}')
    ) {
      return [{ url: resolvedUrl, method: 'GET' }];
    }
    const sep = resolvedUrl.includes('?') ? '&' : '?';
    return [
      {
        url: `${resolvedUrl}${sep}idOS=${encodeURIComponent(idOS)}&idEmpresa=${encodeURIComponent(
          String(companyIdNum)
        )}`,
        method: 'GET',
      },
    ];
  }

  return [
    {
      url: `${safeBaseUrl}/api/servico/os/obterprincipal/${encodeURIComponent(idOS)}`,
      method: 'GET',
    },
    {
      url: `${safeBaseUrl}/api/servico/os/obter/${encodeURIComponent(idOS)}`,
      method: 'GET',
    },
    {
      url: `${safeBaseUrl}/api/servico/os/obter?idOS=${encodeURIComponent(idOS)}&idEmpresa=${encodeURIComponent(
        String(companyIdNum)
      )}`,
      method: 'GET',
    },
    {
      url: `${safeBaseUrl}/api/servico/os/obter`,
      method: 'POST',
      body: JSON.stringify({ IdOS: Number(idOS) || idOS, IdEmpresa: companyIdNum }),
    },
    {
      url: `${safeBaseUrl}/api/servico/os/servico/obtergrid`,
      method: 'POST',
      body: JSON.stringify({
        IdOS: Number(idOS) || idOS,
        IdEmpresa: companyIdNum,
        Skip: 0,
        Take: 50,
      }),
    },
  ];
}

async function fetchSingleOrderApontamentos(
  idOS: string,
  safeBaseUrl: string,
  ctx: {
    schema: string;
    companyIdNum: number;
    dbSecretValue?: string | null;
    baseToken: string;
    cookie: string;
    apontamentosUrlTemplate?: string;
    apontamentosMethod?: 'GET' | 'POST';
    customHeaders?: Record<string, string>;
  }
): Promise<{
  apontamentos: unknown[] | null;
  authError: boolean;
  conflict: boolean;
  methodUnavailable: boolean;
  transientFailure: boolean;
}> {
  const defaultTemplate = `${safeBaseUrl}/api/servico/os/apontamentos/obterapontamentos/${encodeURIComponent(
    idOS
  )}/${encodeURIComponent(String(ctx.companyIdNum))}`;

  let endpointUrl = defaultTemplate;
  if (ctx.apontamentosUrlTemplate && ctx.apontamentosUrlTemplate.trim()) {
    const check = validateSafeExternalPanelUrl(ctx.apontamentosUrlTemplate.trim(), {
      allowEmpty: true,
      allowTemplatePlaceholders: true,
      fieldLabel: 'URL de Apontamentos da O.S. (BOX)',
    });
    if (check.ok && check.value) {
      endpointUrl = check.value
        .replace(/\{idOS\}|\{id\}/g, encodeURIComponent(idOS))
        .replace(/\{idEmpresa\}/g, encodeURIComponent(String(ctx.companyIdNum)));
    }
  }
  const method = ctx.apontamentosMethod || 'GET';
  const serializedBody =
    method === 'POST'
      ? JSON.stringify({ IdOS: Number(idOS) || idOS, IdEmpresa: ctx.companyIdNum })
      : undefined;

  try {
    const { resp, rawText } = await executeQueuedMicroWorkRequest({
      url: endpointUrl,
      method,
      ...(serializedBody !== undefined ? { body: serializedBody } : {}),
      timeoutMs: 8000,
      dbSecretValue: ctx.dbSecretValue,
      baseToken: ctx.baseToken,
      logContext: `apontamentos:${idOS}`,
      buildHeaders: (token) => {
        const headers: Record<string, string> = {
          Accept: 'application/json, text/plain, */*',
          ...(method === 'POST' ? { 'Content-Type': 'application/json; charset=UTF-8' } : {}),
          Origin: 'https://microworkcloud.com.br',
          Referer: 'https://microworkcloud.com.br/cloud/',
          'x-schema': normalizeMicroWorkSchema(ctx.schema),
          ...(ctx.customHeaders || {}),
        };
        if (token) headers.Authorization = `Bearer ${token}`;
        if (ctx.cookie) headers.Cookie = ctx.cookie;
        return headers;
      },
    });

    if (resp.status === 401 || resp.status === 403) {
      return {
        apontamentos: null,
        authError: true,
        conflict: false,
        methodUnavailable: false,
        transientFailure: true,
      };
    }

    if (resp.status === 409) {
      return {
        apontamentos: null,
        authError: false,
        conflict: true,
        methodUnavailable: false,
        transientFailure: true,
      };
    }

    if (resp.status === 405) {
      return {
        apontamentos: null,
        authError: false,
        conflict: false,
        methodUnavailable: true,
        transientFailure: false,
      };
    }

    if (resp.status === 404 || !resp.ok || !rawText.trim()) {
      return {
        apontamentos: null,
        authError: false,
        conflict: false,
        methodUnavailable: false,
        transientFailure: resp.status !== 404,
      };
    }

    const parsedPayload = JSON.parse(rawText) as unknown;
    const normalized = normalizeOsApontamentosPayload(parsedPayload);
    return {
      apontamentos: normalized,
      authError: false,
      conflict: false,
      methodUnavailable: false,
      transientFailure: false,
    };
  } catch {
    return {
      apontamentos: null,
      authError: false,
      conflict: false,
      methodUnavailable: false,
      transientFailure: true,
    };
  }
}

async function enrichBoxOrdersWithDetails(
  rawRows: unknown[],
  ctx: {
    baseUrl: string;
    schema: string;
    dateIso: string;
    companyIdNum: number;
    dbSecretValue?: string | null;
    baseToken: string;
    cookie: string;
    customHeaders?: Record<string, string>;
    osDetailOverrideUrl?: string | null;
    osDetailMethod?: 'GET' | 'POST';
    osDetailBodyJson?: string;
    apontamentosUrlTemplate?: string;
    apontamentosMethod?: 'GET' | 'POST';
  }
): Promise<unknown[]> {
  if (!Array.isArray(rawRows) || rawRows.length === 0) return rawRows;

  let safeBaseUrl = DEFAULT_MICROWORK_BASE_URL;
  try {
    safeBaseUrl = normalizeMicroWorkBaseUrl(ctx.baseUrl);
  } catch {
    return rawRows;
  }

  const patternCacheKey = `${ctx.schema}:${safeBaseUrl}`;
  const cachedPattern = osDetailEndpointPatternCache.get(patternCacheKey);
  const now = Date.now();
  const principalEndpointDisabled =
    Boolean(cachedPattern && cachedPattern.expiresAt > now && cachedPattern.patternIndex === 'none');
  const apontEndpointKey = `${ctx.schema}:${safeBaseUrl}:${ctx.companyIdNum}`;
  let apontEndpointDisabled = (osApontamentosUnavailableCache.get(apontEndpointKey) || 0) > now;

  let overrideTemplate = resolveValidatedOsDetailOverrideUrl();
  if (ctx.osDetailOverrideUrl) {
    const check = validateSafeExternalPanelUrl(ctx.osDetailOverrideUrl, {
      allowEmpty: true,
      allowTemplatePlaceholders: true,
    });
    if (check.ok && check.value) {
      overrideTemplate = check.value;
    }
  }
  const overrideMethod = ctx.osDetailMethod || 'GET';
  const overrideBodyJson = ctx.osDetailBodyJson || '';
  const MAX_ENRICH_ROWS = 100;
  const BATCH_BUDGET_MS = 45_000;
  const batchStartedAt = Date.now();

  let abortedDueToAuthError = false;
  let consecutiveConflicts = 0;
  let workingPatternIndex: number | null =
    cachedPattern && cachedPattern.expiresAt > now && typeof cachedPattern.patternIndex === 'number'
      ? cachedPattern.patternIndex
      : null;

  const enrichedRows: unknown[] = [...rawRows];
  const pendingItems: Array<{
    index: number;
    rowObj: Record<string, unknown>;
    idOS: string;
    principalCacheKey: string;
    apontCacheKey: string;
    needsPrincipal: boolean;
    needsApontamentos: boolean;
  }> = [];

  for (let i = 0; i < enrichedRows.length; i += 1) {
    const raw = enrichedRows[i];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    let workingRow = raw as Record<string, unknown>;

    const idOS = readOrderRowId(workingRow);
    if (!idOS) continue;

    const principalCacheKey = `${ctx.schema}:${ctx.dateIso}:${idOS}`;
    const apontCacheKey = `${ctx.schema}:${ctx.dateIso}:${ctx.companyIdNum}:${idOS}`;

    let needsPrincipal = !principalEndpointDisabled && !rowAlreadyHasRichDetails(workingRow);
    if (needsPrincipal) {
      const cached = osDetailCache.get(principalCacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        if (cached.detail) {
          workingRow = mergeOrderRowWithDetail(workingRow, cached.detail);
        }
        needsPrincipal = false;
      }
    }

    let needsApontamentos = !apontEndpointDisabled && !rowAlreadyHasApontamentos(workingRow);
    if (needsApontamentos) {
      const cachedApont = osApontamentosCache.get(apontCacheKey);
      if (cachedApont && cachedApont.expiresAt > Date.now()) {
        if (cachedApont.apontamentos) {
          workingRow = mergeOrderRowWithDetail(workingRow, {
            ApontamentosDetalhes: cachedApont.apontamentos,
          });
        }
        needsApontamentos = false;
      }
    }

    enrichedRows[i] = workingRow;

    if ((needsPrincipal || needsApontamentos) && pendingItems.length < MAX_ENRICH_ROWS) {
      pendingItems.push({
        index: i,
        rowObj: workingRow,
        idOS,
        principalCacheKey,
        apontCacheKey,
        needsPrincipal,
        needsApontamentos,
      });
    }
  }

  const processSingleOrder = async (item: {
    index: number;
    rowObj: Record<string, unknown>;
    idOS: string;
    principalCacheKey: string;
    apontCacheKey: string;
    needsPrincipal: boolean;
    needsApontamentos: boolean;
  }) => {
    if (abortedDueToAuthError || consecutiveConflicts >= 2) return;
    if (Date.now() - batchStartedAt > BATCH_BUDGET_MS) return;

    let workingRow = item.rowObj;

    if (
      item.needsPrincipal &&
      !(
        workingPatternIndex === null &&
        osDetailEndpointPatternCache.get(patternCacheKey)?.patternIndex === 'none' &&
        !overrideTemplate
      )
    ) {
      const specs = buildOsDetailRequestSpecs(
        safeBaseUrl,
        item.idOS,
        ctx.companyIdNum,
        overrideTemplate,
        overrideMethod,
        overrideBodyJson
      );
      const indicesToTry =
        workingPatternIndex !== null && specs[workingPatternIndex]
          ? [workingPatternIndex]
          : specs.map((_, idx) => idx);

      let resolvedDetail: Record<string, unknown> | null = null;
      let saw404Or405 = false;
      let transientFailure = false;

      for (const patternIdx of indicesToTry) {
        if (abortedDueToAuthError || consecutiveConflicts >= 2) {
          transientFailure = true;
          break;
        }

        const spec = specs[patternIdx];
        const initialToken = getEffectiveMicroWorkToken(ctx.dbSecretValue);
        if (!initialToken && !ctx.cookie) {
          abortedDueToAuthError = true;
          transientFailure = true;
          break;
        }

        try {
          const { resp, rawText } = await executeQueuedMicroWorkRequest({
            url: spec.url,
            method: spec.method,
            ...(spec.body ? { body: spec.body } : {}),
            timeoutMs: 8000,
            dbSecretValue: ctx.dbSecretValue,
            baseToken: ctx.baseToken,
            logContext: `obterprincipal:${item.idOS}`,
            buildHeaders: (token) => {
              const headers: Record<string, string> = {
                Accept: 'application/json, text/plain, */*',
                Origin: 'https://microworkcloud.com.br',
                Referer: 'https://microworkcloud.com.br/cloud/',
                'x-schema': normalizeMicroWorkSchema(ctx.schema),
              };
              if (spec.method === 'POST') {
                headers['Content-Type'] = 'application/json; charset=UTF-8';
              }
              if (token) headers.Authorization = `Bearer ${token}`;
              if (ctx.cookie) headers.Cookie = ctx.cookie;
              return headers;
            },
          });

          if (resp.status === 401 || resp.status === 403) {
            abortedDueToAuthError = true;
            transientFailure = true;
            break;
          }

          if (resp.status === 409) {
            transientFailure = true;
            consecutiveConflicts += 1;
            break;
          }

          consecutiveConflicts = 0;

          if (resp.status === 404 || resp.status === 405) {
            saw404Or405 = true;
            continue;
          }
          if (!resp.ok || !rawText.trim()) {
            transientFailure = true;
            continue;
          }

          const parsedPayload = JSON.parse(rawText) as unknown;
          const normalized = normalizeOsDetailPayload(parsedPayload);
          if (normalized) {
            resolvedDetail = normalized;
            workingPatternIndex = patternIdx;
            osDetailEndpointPatternCache.set(patternCacheKey, {
              patternIndex: patternIdx,
              expiresAt: Date.now() + OS_DETAIL_ENDPOINT_NONE_TTL_MS,
            });
            break;
          }
        } catch {
          transientFailure = true;
        }
      }

      if (!abortedDueToAuthError && consecutiveConflicts < 2) {
        if (!resolvedDetail && workingPatternIndex === null && saw404Or405 && !overrideTemplate) {
          osDetailEndpointPatternCache.set(patternCacheKey, {
            patternIndex: 'none',
            expiresAt: Date.now() + OS_DETAIL_ENDPOINT_NONE_TTL_MS,
          });
        } else if (!transientFailure || resolvedDetail) {
          osDetailCache.set(item.principalCacheKey, {
            detail: resolvedDetail,
            expiresAt: Date.now() + (resolvedDetail ? OS_DETAIL_CACHE_TTL_MS : OS_DETAIL_MISS_TTL_MS),
          });
        }

        if (resolvedDetail) {
          workingRow = mergeOrderRowWithDetail(workingRow, resolvedDetail);
        }
      }
    }

    if (
      item.needsApontamentos &&
      !apontEndpointDisabled &&
      !abortedDueToAuthError &&
      consecutiveConflicts < 2 &&
      Date.now() - batchStartedAt <= BATCH_BUDGET_MS
    ) {
      const apontRes = await fetchSingleOrderApontamentos(item.idOS, safeBaseUrl, ctx);
      if (apontRes.authError) {
        abortedDueToAuthError = true;
      } else if (apontRes.conflict) {
        consecutiveConflicts += 1;
      } else if (apontRes.methodUnavailable) {
        apontEndpointDisabled = true;
        osApontamentosUnavailableCache.set(
          apontEndpointKey,
          Date.now() + OS_APONTAMENTOS_UNAVAILABLE_TTL_MS
        );
      } else {
        consecutiveConflicts = 0;
        if (!apontRes.transientFailure || apontRes.apontamentos !== null) {
          osApontamentosCache.set(item.apontCacheKey, {
            apontamentos: apontRes.apontamentos,
            expiresAt:
              Date.now() +
              (apontRes.apontamentos !== null
                ? OS_APONTAMENTOS_CACHE_TTL_MS
                : OS_APONTAMENTOS_MISS_TTL_MS),
          });
        }
        if (apontRes.apontamentos !== null) {
          workingRow = mergeOrderRowWithDetail(workingRow, {
            ApontamentosDetalhes: apontRes.apontamentos,
          });
        }
      }
    }

    enrichedRows[item.index] = workingRow;
  };

  // Enriquecimento estritamente sequencial (sem Promise.all) usando a fila global
  for (const item of pendingItems) {
    if (abortedDueToAuthError || consecutiveConflicts >= 2) break;
    if (Date.now() - batchStartedAt > BATCH_BUDGET_MS) break;

    await processSingleOrder(item);

    const principalNone =
      workingPatternIndex === null &&
      osDetailEndpointPatternCache.get(patternCacheKey)?.patternIndex === 'none' &&
      !overrideTemplate;
    if (principalNone && apontEndpointDisabled) {
      break;
    }
  }

  return enrichedRows;
}

export interface MicroWorkOsDetailResponse {
  ok: boolean;
  status: number;
  skipped?: boolean;
  ordem?: OrdemServico;
  errorMessage?: string;
}

function stripSnapshotPlaceholders(row: Record<string, unknown>): Record<string, unknown> {
  const cleaned: Record<string, unknown> = { ...row };
  if (
    typeof cleaned.situacao_apontamento === 'string' &&
    normalizeForSearch(cleaned.situacao_apontamento) === 'nao informada'
  ) {
    delete cleaned.situacao_apontamento;
  }
  if (
    typeof cleaned.tecnico === 'string' &&
    (cleaned.tecnico === '—' || normalizeForSearch(cleaned.tecnico) === 'sem tecnico')
  ) {
    delete cleaned.tecnico;
  }
  if (typeof cleaned.solicitacao_cliente === 'string' && cleaned.solicitacao_cliente === '—') {
    delete cleaned.solicitacao_cliente;
  }
  if (typeof cleaned.tmo_servico === 'string' && cleaned.tmo_servico === '—') {
    delete cleaned.tmo_servico;
  }
  if (typeof cleaned.consultor === 'string' && cleaned.consultor === '—') {
    delete cleaned.consultor;
  }
  return cleaned;
}

async function findCachedSnapshotRowForOs(
  cleanId: string,
  numeroOsHint?: string
): Promise<Record<string, unknown> | null> {
  await ensureSnapshotCacheLoaded();
  const cleanHint = (numeroOsHint || '').trim();
  const snapshots = Array.from(boxSnapshotCacheByDate.values()).reverse();
  for (const snap of snapshots) {
    for (const item of snap.rows) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as unknown as Record<string, unknown>;
      const rawId = typeof rec.raw_id === 'string' ? rec.raw_id.trim() : '';
      const id = typeof rec.id === 'string' ? rec.id.trim() : '';
      const numOs = typeof rec.numero_os === 'string' ? rec.numero_os.trim() : '';
      if (
        (rawId && rawId === cleanId) ||
        (id && id === cleanId) ||
        (numOs && numOs === cleanId) ||
        (cleanHint && numOs === cleanHint)
      ) {
        return rec;
      }
    }
  }
  return null;
}

export async function fetchMicroWorkOsDetailById(
  idOrNumeroOs: string,
  numeroOsHint?: string
): Promise<MicroWorkOsDetailResponse> {
  const cleanId = String(idOrNumeroOs || '').trim();
  if (!cleanId || !/^[a-zA-Z0-9_-]{1,40}$/.test(cleanId)) {
    return {
      ok: false,
      status: 400,
      errorMessage: 'Identificador de O.S. inválido.',
    };
  }

  try {
    await ensureDatabaseSeeded();
    const [row, panelDoc, panelSecrets] = await Promise.all([
      getIntegrationRow('microwork'),
      getStoredPanelModulesDocument(),
      getStoredPanelSecrets(),
    ]);
    const config = safeJsonParse<StoredMicroWorkConfig>(row?.configJson, {
      endpoint_url: DEFAULT_MICROWORK_BASE_URL,
      schema: DEFAULT_MICROWORK_SCHEMA,
      company_id: DEFAULT_MICROWORK_COMPANY_ID,
    });

    const baseUrl = normalizeMicroWorkBaseUrl(
      (panelDoc.customized ? panelDoc.box.base_url : '') ||
        process.env.MICROWORK_BASE_URL?.trim() ||
        config.endpoint_url
    );
    const schema = normalizeMicroWorkSchema(
      (panelDoc.customized ? panelDoc.box.schema : '') ||
        process.env.MICROWORK_SCHEMA?.trim() ||
        config.schema
    );
    const companyIdStr = normalizeMicroWorkCompanyId(
      (panelDoc.customized ? panelDoc.box.company_id : '') ||
        process.env.MICROWORK_COMPANY_ID?.trim() ||
        config.company_id
    );
    const companyIdNum = Number.parseInt(companyIdStr, 10) || 3;
    const baseToken = normalizeBearerToken(process.env.MICROWORK_TOKEN || row?.secretValue || '');
    const token = getEffectiveMicroWorkToken(row?.secretValue);
    const cookie = sanitizeMicroWorkCookie(panelSecrets.cookie || process.env.MICROWORK_COOKIE);
    const detailHeadersCheck = panelDoc.customized
      ? parseAndValidateHeadersJson(panelDoc.box.grid_headers_json)
      : null;
    const detailCustomHeaders = detailHeadersCheck?.ok ? detailHeadersCheck.headers : {};

    const snapshotRow = await findCachedSnapshotRowForOs(cleanId, numeroOsHint);
    const resolvedOsId =
      (snapshotRow && typeof snapshotRow.raw_id === 'string' && snapshotRow.raw_id.trim()) ||
      cleanId;

    const mapDetailToOrdem = async (
      detailObj: Record<string, unknown>
    ): Promise<OrdemServico | undefined> => {
      const merged = snapshotRow
        ? mergeOrderRowWithDetail(stripSnapshotPlaceholders(snapshotRow), detailObj)
        : detailObj;
      const effectiveToken = getEffectiveMicroWorkToken(row?.secretValue);
      const consultoresRes = await fetchMicroWorkConsultores(false);
      const missingPeopleMap = await resolveMissingMicroWorkPeople([merged], {
        baseUrl,
        schema,
        token: effectiveToken,
        cookie,
      });
      const combinedPeopleMap = buildConsultorPeopleMap(consultoresRes.consultores);
      for (const [k, v] of missingPeopleMap.entries()) {
        if (!combinedPeopleMap.has(k)) {
          combinedPeopleMap.set(k, v);
        }
      }
      const mapped = groupAndMapRows([merged], combinedPeopleMap);
      return mapped[0];
    };

    const snapshotDateIso =
      snapshotRow && typeof snapshotRow.data_referencia === 'string' && snapshotRow.data_referencia.trim()
        ? snapshotRow.data_referencia.trim()
        : getTodayBahiaIsoDate();
    const cacheKey = `${schema}:${snapshotDateIso}:${resolvedOsId}`;
    const apontCacheKey = `${schema}:${snapshotDateIso}:${companyIdNum}:${resolvedOsId}`;
    const apontEndpointKey = `${schema}:${baseUrl}:${companyIdNum}`;
    const cached = osDetailCache.get(cacheKey);
    const cachedApont = osApontamentosCache.get(apontCacheKey);
    const now = Date.now();

    const hasFreshDetailCache = Boolean(cached && cached.expiresAt > now);
    const hasFreshApontCache = Boolean(cachedApont && cachedApont.expiresAt > now);

    if (hasFreshDetailCache && hasFreshApontCache) {
      const combinedDetail: Record<string, unknown> = {
        ...(cached?.detail || {}),
        ...(cachedApont?.apontamentos ? { ApontamentosDetalhes: cachedApont.apontamentos } : {}),
      };
      if (Object.keys(combinedDetail).length === 0) {
        return {
          ok: false,
          status: 200,
          skipped: true,
          errorMessage: 'Detalhe adicional da O.S. não disponível.',
        };
      }
      const ordem = await mapDetailToOrdem(combinedDetail);
      return ordem
        ? { ok: true, status: 200, ordem }
        : { ok: false, status: 200, skipped: true, errorMessage: 'O.S. sem dados adicionais.' };
    }

    if (isBoxSyncLocked()) {
      return {
        ok: false,
        status: 200,
        skipped: true,
        errorMessage: 'Sincronização do BOX em andamento.',
      };
    }

    if (!token && !cookie) {
      return {
        ok: false,
        status: 200,
        skipped: true,
        errorMessage: 'Credenciais do MicroWork não configuradas.',
      };
    }

    const patternCacheKey = `${schema}:${baseUrl}`;
    const cachedPattern = osDetailEndpointPatternCache.get(patternCacheKey);
    let overrideTemplate = resolveValidatedOsDetailOverrideUrl();
    if (panelDoc.customized && panelDoc.box.os_detail_url) {
      const check = validateSafeExternalPanelUrl(panelDoc.box.os_detail_url, {
        allowEmpty: true,
        allowTemplatePlaceholders: true,
      });
      if (check.ok && check.value) {
        overrideTemplate = check.value;
      }
    }
    const overrideDetailMethod = panelDoc.customized ? panelDoc.box.os_detail_method : 'GET';
    const overrideDetailBodyJson = panelDoc.customized ? panelDoc.box.os_detail_body_json : '';

    const principalDisabled = Boolean(
      cachedPattern &&
        cachedPattern.expiresAt > now &&
        cachedPattern.patternIndex === 'none' &&
        !overrideTemplate
    );
    const apontDisabled = (osApontamentosUnavailableCache.get(apontEndpointKey) || 0) > now;

    let resolvedDetail: Record<string, unknown> | null = hasFreshDetailCache ? cached?.detail || null : null;
    let resolvedApontamentos: unknown[] | null = hasFreshApontCache
      ? cachedApont?.apontamentos || null
      : null;
    let abortedSession = false;

    if (!hasFreshDetailCache && !principalDisabled) {
      const specs = buildOsDetailRequestSpecs(
        baseUrl,
        resolvedOsId,
        companyIdNum,
        overrideTemplate,
        overrideDetailMethod,
        overrideDetailBodyJson
      );
      const workingIdx =
        cachedPattern && cachedPattern.expiresAt > now && typeof cachedPattern.patternIndex === 'number'
          ? cachedPattern.patternIndex
          : null;
      const indicesToTry =
        workingIdx !== null && specs[workingIdx] ? [workingIdx] : specs.map((_, idx) => idx);

      let saw404Or405 = false;

      for (const patternIdx of indicesToTry) {
        const spec = specs[patternIdx];
        const initialToken = getEffectiveMicroWorkToken(row?.secretValue);
        if (!initialToken && !cookie) {
          abortedSession = true;
          break;
        }

        try {
          const { resp, rawText: bodyText } = await executeQueuedMicroWorkRequest({
            url: spec.url,
            method: spec.method,
            ...(spec.body ? { body: spec.body } : {}),
            timeoutMs: 8000,
            dbSecretValue: row?.secretValue,
            baseToken,
            logContext: `os-detail:${resolvedOsId}`,
            buildHeaders: (currentToken) => {
              const headers: Record<string, string> = {
                Accept: 'application/json, text/plain, */*',
                Origin: 'https://microworkcloud.com.br',
                Referer: 'https://microworkcloud.com.br/cloud/',
                'x-schema': schema,
              };
              if (spec.method === 'POST') {
                headers['Content-Type'] = 'application/json; charset=UTF-8';
              }
              if (currentToken) headers.Authorization = `Bearer ${currentToken}`;
              if (cookie) headers.Cookie = cookie;
              return headers;
            },
          });

          if (resp.status === 401 || resp.status === 403 || resp.status === 409) {
            abortedSession = true;
            break;
          }
          if (resp.status === 404 || resp.status === 405) {
            saw404Or405 = true;
            continue;
          }
          if (!resp.ok || !bodyText.trim()) {
            continue;
          }

          const parsedPayload = JSON.parse(bodyText) as unknown;
          const normalized = normalizeOsDetailPayload(parsedPayload);
          if (normalized) {
            resolvedDetail = normalized;
            osDetailEndpointPatternCache.set(patternCacheKey, {
              patternIndex: patternIdx,
              expiresAt: Date.now() + OS_DETAIL_ENDPOINT_NONE_TTL_MS,
            });
            break;
          }
        } catch {
          // Falha pontual ao consultar detalhe da O.S.
        }
      }

      if (!abortedSession) {
        if (!resolvedDetail && workingIdx === null && saw404Or405 && !overrideTemplate) {
          osDetailEndpointPatternCache.set(patternCacheKey, {
            patternIndex: 'none',
            expiresAt: Date.now() + OS_DETAIL_ENDPOINT_NONE_TTL_MS,
          });
        } else {
          osDetailCache.set(cacheKey, {
            detail: resolvedDetail,
            expiresAt: Date.now() + (resolvedDetail ? OS_DETAIL_CACHE_TTL_MS : OS_DETAIL_MISS_TTL_MS),
          });
        }
      }
    }

    if (!abortedSession && !hasFreshApontCache && !apontDisabled) {
      const apontRes = await fetchSingleOrderApontamentos(resolvedOsId, baseUrl, {
        schema,
        companyIdNum,
        dbSecretValue: row?.secretValue,
        baseToken,
        cookie,
        customHeaders: detailCustomHeaders,
        ...(panelDoc.customized
          ? {
              apontamentosUrlTemplate: panelDoc.box.apontamentos_url,
              apontamentosMethod: panelDoc.box.apontamentos_method,
            }
          : {}),
      });
      if (apontRes.authError || apontRes.conflict) {
        abortedSession = true;
      } else if (apontRes.methodUnavailable) {
        osApontamentosUnavailableCache.set(
          apontEndpointKey,
          Date.now() + OS_APONTAMENTOS_UNAVAILABLE_TTL_MS
        );
      } else {
        if (!apontRes.transientFailure || apontRes.apontamentos !== null) {
          osApontamentosCache.set(apontCacheKey, {
            apontamentos: apontRes.apontamentos,
            expiresAt:
              Date.now() +
              (apontRes.apontamentos !== null
                ? OS_APONTAMENTOS_CACHE_TTL_MS
                : OS_APONTAMENTOS_MISS_TTL_MS),
          });
        }
        resolvedApontamentos = apontRes.apontamentos;
      }
    }

    if (abortedSession && !resolvedDetail && !resolvedApontamentos) {
      return {
        ok: false,
        status: 200,
        skipped: true,
        errorMessage: 'Sessão do MicroWork ocupada ou expirada ao buscar detalhe da O.S.',
      };
    }

    const combinedDetail: Record<string, unknown> = {
      ...(resolvedDetail || {}),
      ...(resolvedApontamentos !== null ? { ApontamentosDetalhes: resolvedApontamentos } : {}),
    };

    if (Object.keys(combinedDetail).length === 0) {
      return {
        ok: false,
        status: 200,
        skipped: true,
        errorMessage: 'Detalhe adicional da O.S. não retornado pelo MicroWork.',
      };
    }

    const ordem = await mapDetailToOrdem(combinedDetail);
    return ordem
      ? { ok: true, status: 200, ordem }
      : { ok: false, status: 200, skipped: true, errorMessage: 'Falha ao mapear detalhe da O.S.' };
  } catch {
    return {
      ok: false,
      status: 200,
      skipped: true,
      errorMessage: 'Não foi possível carregar detalhes adicionais da O.S.',
    };
  }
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
        const { resp, rawText: text } = await executeQueuedMicroWorkRequest({
          url: endpoint,
          method: 'POST',
          timeoutMs: 5000,
          baseToken: ctx.token,
          logContext: `pesquisarpessoas:${personId}`,
          body: JSON.stringify({
            Texto: personId,
            IdPessoa: Number(personId),
            Skip: 0,
            Take: 10,
          }),
          buildHeaders: (effectiveToken) => {
            const reqHeaders: Record<string, string> = {
              Accept: 'application/json, text/plain, */*',
              'Content-Type': 'application/json; charset=UTF-8',
              Origin: 'https://microworkcloud.com.br',
              Referer: 'https://microworkcloud.com.br/cloud/',
              'x-schema': normalizeMicroWorkSchema(ctx.schema),
            };
            const tok = effectiveToken || ctx.token;
            if (tok) reqHeaders.Authorization = `Bearer ${tok}`;
            if (ctx.cookie) reqHeaders.Cookie = ctx.cookie;
            return reqHeaders;
          },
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
const cachedConsultoresByFilter = new Map<
  string,
  {
    consultores: ConsultorPublicEntry[];
    expiresAt: number;
    lastSuccessAt: string;
  }
>();
const inFlightConsultoresByFilter = new Map<string, Promise<MicroWorkConsultoresResponse>>();

export function getCachedMicroWorkConsultoresSnapshot(): ConsultorPublicEntry[] {
  if (cachedConsultoresState && cachedConsultoresState.consultores.length > 0) {
    return cachedConsultoresState.consultores;
  }
  return getStaticFallbackConsultores();
}

function getStaticFallbackConsultores(): ConsultorPublicEntry[] {
  return CONSULTOR_CATALOG.map((c) => ({
    id: c.id,
    nome: c.nome,
    ...(c.apelido ? { apelido: c.apelido } : {}),
    cpf: c.cpf,
  })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

function filterConsultoresLocally(
  items: ConsultorPublicEntry[],
  filtro: string
): ConsultorPublicEntry[] {
  const normFiltro = normalizeForSearch(filtro);
  if (!normFiltro) return items;
  return items.filter((item) => {
    const haystack = [item.id, item.nome, item.apelido || '', item.cpf || '']
      .map((part) => normalizeForSearch(part))
      .join(' ');
    return haystack.includes(normFiltro);
  });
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
  forceRefresh = false,
  filtro = ''
): Promise<MicroWorkConsultoresResponse> {
  const cleanFiltro = String(filtro || '').trim().slice(0, 80);
  const filterKey = normalizeForSearch(cleanFiltro);
  const now = Date.now();

  if (!filterKey) {
    if (!forceRefresh && cachedConsultoresState && cachedConsultoresState.expiresAt > now) {
      return {
        ok: true,
        consultores: cachedConsultoresState.consultores,
        source: 'cache',
        lastSuccessAt: cachedConsultoresState.lastSuccessAt,
      };
    }
  } else {
    const cachedFiltered = cachedConsultoresByFilter.get(filterKey);
    if (!forceRefresh && cachedFiltered && cachedFiltered.expiresAt > now) {
      return {
        ok: true,
        consultores: cachedFiltered.consultores,
        source: 'cache',
        lastSuccessAt: cachedFiltered.lastSuccessAt,
      };
    }
  }

  const existingInFlight = inFlightConsultoresByFilter.get(filterKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const run = (async (): Promise<MicroWorkConsultoresResponse> => {
    const buildFallbackResult = (warning?: string): MicroWorkConsultoresResponse => {
      if (cachedConsultoresState && cachedConsultoresState.consultores.length > 0) {
        const list = filterKey
          ? filterConsultoresLocally(cachedConsultoresState.consultores, cleanFiltro)
          : cachedConsultoresState.consultores;
        return {
          ok: true,
          consultores: list,
          source: 'cache',
          lastSuccessAt: cachedConsultoresState.lastSuccessAt,
          ...(warning ? { warning } : {}),
        };
      }
      const fallbackList = filterKey
        ? filterConsultoresLocally(getStaticFallbackConsultores(), cleanFiltro)
        : getStaticFallbackConsultores();
      return {
        ok: true,
        consultores: fallbackList,
        source: 'fallback',
        lastSuccessAt: new Date().toISOString(),
        ...(warning ? { warning } : {}),
      };
    };

    try {
      await ensureDatabaseSeeded();
      const [row, panelDoc, panelSecrets] = await Promise.all([
        getIntegrationRow('microwork'),
        getStoredPanelModulesDocument(),
        getStoredPanelSecrets(),
      ]);
      const config = safeJsonParse<StoredMicroWorkConfig>(row?.configJson, {
        endpoint_url: DEFAULT_MICROWORK_BASE_URL,
        schema: DEFAULT_MICROWORK_SCHEMA,
      });

      const baseUrl = normalizeMicroWorkBaseUrl(
        (panelDoc.customized ? panelDoc.box.base_url : '') ||
          process.env.MICROWORK_BASE_URL?.trim() ||
          config.endpoint_url
      );
      const schema = normalizeMicroWorkSchema(
        (panelDoc.customized ? panelDoc.box.schema : '') ||
          process.env.MICROWORK_SCHEMA?.trim() ||
          config.schema
      );
      const baseToken = normalizeBearerToken(process.env.MICROWORK_TOKEN || row?.secretValue || '');
      const token = getEffectiveMicroWorkToken(row?.secretValue);
      const cookie = sanitizeMicroWorkCookie(panelSecrets.cookie || process.env.MICROWORK_COOKIE);

      if (!token && !cookie) {
        return buildFallbackResult(
          'Credenciais do MicroWork não configuradas; exibindo lista padrão de consultores.'
        );
      }

      const schemaHeader = schema;
      const consultoresUrlCheck =
        panelDoc.customized && panelDoc.box.consultores_url
          ? validateSafeExternalPanelUrl(panelDoc.box.consultores_url, { allowEmpty: false })
          : null;
      const consultoresBaseUrl =
        consultoresUrlCheck?.ok
          ? consultoresUrlCheck.value
          : `${baseUrl}/api/utilitario/pessoa/pesquisarpessoas`;
      const consultoresMethod = panelDoc.customized ? panelDoc.box.consultores_method : 'POST';
      const consultoresHeadersCheck = panelDoc.customized
        ? parseAndValidateHeadersJson(panelDoc.box.grid_headers_json)
        : null;
      const consultoresCustomHeaders = consultoresHeadersCheck?.ok
        ? consultoresHeadersCheck.headers
        : {};

      let consultoresPayload: unknown = {
        Limite: 50,
        Filtro: cleanFiltro || '',
        ListaIdPessoaFuncionarioTipoAtuacao: [3],
      };
      if (panelDoc.customized && panelDoc.box.consultores_body_json.trim()) {
        try {
          consultoresPayload = interpolateJsonTemplate(panelDoc.box.consultores_body_json, {
            filtro: cleanFiltro || '',
          });
        } catch {
          // fallback ao objeto padrão
        }
      }

      const consultoresTargetUrl =
        consultoresMethod === 'GET'
          ? appendJsonParamsToUrl(consultoresBaseUrl, consultoresPayload)
          : consultoresBaseUrl;
      const consultoresBody =
        consultoresMethod === 'POST' ? JSON.stringify(consultoresPayload) : undefined;

      const { resp, rawText } = await executeQueuedMicroWorkRequest({
        url: consultoresTargetUrl,
        method: consultoresMethod,
        timeoutMs: 10000,
        logContext: 'pesquisarpessoas:consultores',
        baseToken,
        dbSecretValue: row?.secretValue,
        ...(consultoresBody !== undefined ? { body: consultoresBody } : {}),
        buildHeaders: (effectiveToken) => {
          const reqHeaders: Record<string, string> = {
            Accept: 'application/json, text/plain, */*',
            ...(consultoresMethod === 'POST'
              ? { 'Content-Type': 'application/json; charset=UTF-8' }
              : {}),
            Origin: 'https://microworkcloud.com.br',
            Referer: 'https://microworkcloud.com.br/cloud/',
            'x-schema': schemaHeader,
            ...consultoresCustomHeaders,
          };
          const tok = effectiveToken || token;
          if (tok) reqHeaders.Authorization = `Bearer ${tok}`;
          if (cookie) reqHeaders.Cookie = cookie;
          return reqHeaders;
        },
      });

      if (!resp.ok) {
        return buildFallbackResult(`MicroWork retornou HTTP ${resp.status}; lista preservada.`);
      }

      if (!rawText.trim()) {
        return buildFallbackResult('Resposta vazia ao consultar consultores no MicroWork.');
      }

      const parsed = JSON.parse(rawText) as unknown;
      const liveConsultores = parseConsultoresSearchPayload(parsed);
      const nowIso = new Date().toISOString();

      if (filterKey) {
        const sortedFiltered = [...liveConsultores].sort((a, b) =>
          a.nome.localeCompare(b.nome, 'pt-BR')
        );
        cachedConsultoresByFilter.set(filterKey, {
          consultores: sortedFiltered,
          expiresAt: Date.now() + CONSULTORES_CACHE_TTL_MS,
          lastSuccessAt: nowIso,
        });
        if (cachedConsultoresByFilter.size > 40) {
          const oldestKey = cachedConsultoresByFilter.keys().next().value;
          if (oldestKey !== undefined) cachedConsultoresByFilter.delete(oldestKey);
        }
        return {
          ok: true,
          consultores: sortedFiltered,
          source: 'microwork-live',
          lastSuccessAt: nowIso,
        };
      }

      if (liveConsultores.length === 0) {
        return buildFallbackResult('Lista dinâmica de consultores vazia; utilizando fallback.');
      }

      const merged = mergeConsultoresWithFallback(liveConsultores);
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
    if (inFlightConsultoresByFilter.get(filterKey) === run) {
      inFlightConsultoresByFilter.delete(filterKey);
    }
  });

  inFlightConsultoresByFilter.set(filterKey, run);
  return run;
}
