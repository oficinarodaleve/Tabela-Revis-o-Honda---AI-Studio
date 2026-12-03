import boxSyncConfig from '../../box-sync-config.json';
import {
  buildBrazilDayRangeIso,
  CONSULTOR_CATALOG,
  extractOrdersArrayFromPayload,
  formatIsoDateToBR,
  formatLastSuccessTimeBahia,
  formatReferenceDayBR,
  getTodayBahiaIsoDate,
  groupAndMapRows,
  isValidIsoDateString,
  OrdemServico,
  pickString,
  StatusOS,
} from './boxNormalize';
import { getPanelToken } from './panelAuth';

export type { OrdemServico, StatusOS };
export { getTodayBahiaIsoDate, normalizeForSearch } from './boxNormalize';

export type BoxSyncTriggerType = 'automatic' | 'manual';

export interface BoxConsultorItem {
  id: string;
  nome: string;
  apelido?: string;
  cpf?: string;
}

export interface BoxSyncResult {
  ordens: OrdemServico[];
  lastSuccessAt?: string;
  referenceDay?: string;
  referenceDate?: string;
  source?: 'microwork-proxy' | 'edge-fallback';
  consultores?: BoxConsultorItem[];
}

export class BoxSyncError extends Error {
  status?: number;
  code?: string;
  isTokenLocked: boolean;
  isForbidden: boolean;
  isAuthError: boolean;
  isCorsOrNetwork: boolean;
  isPanelAuthRequired: boolean;
  startedAt?: string;
  elapsedSeconds?: number;
  retryAfterSeconds?: number;

  constructor(
    message: string,
    options?: {
      status?: number;
      code?: string;
      isTokenLocked?: boolean;
      isForbidden?: boolean;
      isAuthError?: boolean;
      isCorsOrNetwork?: boolean;
      isPanelAuthRequired?: boolean;
      startedAt?: string;
      elapsedSeconds?: number;
      retryAfterSeconds?: number;
    }
  ) {
    super(message);
    this.name = 'BoxSyncError';
    this.status = options?.status;
    this.code = options?.code;
    this.isTokenLocked = Boolean(options?.isTokenLocked);
    this.isForbidden = Boolean(options?.isForbidden);
    this.isAuthError = Boolean(options?.isAuthError);
    this.isCorsOrNetwork = Boolean(options?.isCorsOrNetwork);
    this.isPanelAuthRequired = Boolean(options?.isPanelAuthRequired);
    this.startedAt = options?.startedAt;
    this.elapsedSeconds = options?.elapsedSeconds;
    this.retryAfterSeconds = options?.retryAfterSeconds;
  }
}

const EDGE_FALLBACK_URL = boxSyncConfig.syncUrl;
const EDGE_FALLBACK_ANON_KEY = boxSyncConfig.anonKey;

let activeSyncPromise: Promise<BoxSyncResult> | null = null;
let activeSyncDateKey: string | null = null;

export function isBoxSyncInFlight(): boolean {
  return activeSyncPromise !== null;
}

function resolveConfiguredPrimarySyncUrl(): string {
  const configured = (import.meta.env.VITE_BOX_SYNC_URL as string | undefined)?.trim();
  if (!configured) return '/api/box/sync';
  if (configured.startsWith('/')) return configured;
  try {
    const parsed = new URL(configured);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Fallback para rota proxy backend local
  }
  return '/api/box/sync';
}

function isTokenLockConflict(status: number | undefined, message: string): boolean {
  return status === 409 || /token\s+locked\s+due\s+to\s+concurrent\s+access/i.test(message);
}

function isCorsOrNetworkFailure(err: unknown): boolean {
  if (err instanceof TypeError) return true;
  if (err instanceof Error) {
    return /failed to fetch|networkerror|load failed|cors|err_failed|network request failed/i.test(
      err.message
    );
  }
  return false;
}

function extractLastSuccessAt(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return undefined;
  const obj = payload as Record<string, unknown>;
  const rawTs = pickString(obj, [
    'lastSuccessAt',
    'last_success_at',
    'updatedAt',
    'updated_at',
    'syncedAt',
    'synced_at',
  ]);
  return rawTs ? formatLastSuccessTimeBahia(rawTs) : undefined;
}

function extractReferenceDay(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return undefined;
  const obj = payload as Record<string, unknown>;
  const rawDate = pickString(obj, [
    'referenceDay',
    'reference_day',
    'snapshotDate',
    'snapshot_date',
    'data_snapshot',
  ]);
  return rawDate ? formatReferenceDayBR(rawDate) : undefined;
}

function extractReferenceDateIso(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return undefined;
  const obj = payload as Record<string, unknown>;
  const rawDate = pickString(obj, [
    'referenceDate',
    'reference_date',
    'snapshotDate',
    'snapshot_date',
  ]);
  if (isValidIsoDateString(rawDate)) return rawDate;
  return undefined;
}

function extractErrorMessage(payload: unknown, rawText: string, status: number): string {
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const msg = pickString(obj, ['error', 'message', 'msg', 'detail']);
    if (msg) {
      return /\bHTTP\s+\d{3}\b/i.test(msg) ? msg : `${msg} (HTTP ${status})`;
    }
  }
  const cleanText = rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (cleanText) {
    return `HTTP ${status}: ${cleanText.slice(0, 180)}`;
  }
  return `Falha ao consultar o BOX (HTTP ${status}).`;
}

function extractErrorCode(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const code = (payload as Record<string, unknown>).code;
  return typeof code === 'string' && code.trim() ? code.trim() : undefined;
}

function extractLockRetryMetadata(payload: unknown): {
  startedAt?: string;
  elapsedSeconds?: number;
  retryAfterSeconds?: number;
} {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return {};
  const obj = payload as Record<string, unknown>;
  const startedAt =
    typeof obj.started_at === 'string' && obj.started_at.trim()
      ? obj.started_at.trim()
      : typeof obj.startedAt === 'string' && obj.startedAt.trim()
        ? obj.startedAt.trim()
        : undefined;
  const elapsedRaw = Number(obj.elapsed_seconds ?? obj.elapsedSeconds);
  const retryRaw = Number(obj.retry_after_seconds ?? obj.retryAfterSeconds);
  return {
    ...(startedAt ? { startedAt } : {}),
    ...(Number.isFinite(elapsedRaw) && elapsedRaw >= 0 ? { elapsedSeconds: elapsedRaw } : {}),
    ...(Number.isFinite(retryRaw) && retryRaw > 0 ? { retryAfterSeconds: retryRaw } : {}),
  };
}

function normalizeConsultoresArray(raw: unknown): BoxConsultorItem[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;
  const list = raw
    .filter((item): item is BoxConsultorItem =>
      Boolean(item && typeof item === 'object' && typeof (item as BoxConsultorItem).nome === 'string')
    )
    .map((item) => ({
      id: String(item.id || '').trim(),
      nome: String(item.nome).trim(),
      ...(item.apelido ? { apelido: String(item.apelido).trim() } : {}),
      ...(item.cpf ? { cpf: String(item.cpf).trim() } : {}),
    }))
    .filter((item) => Boolean(item.nome) && item.nome !== '—');
  return list.length > 0 ? list : undefined;
}

function parseSnapshotPayloadObject(
  parsed: unknown,
  source: 'microwork-proxy' | 'edge-fallback',
  requestedDateIso: string
): BoxSyncResult | null {
  const rawArray = extractOrdersArrayFromPayload(parsed);
  if (!rawArray) return null;

  let ordens = groupAndMapRows(rawArray);
  const responseRefDay = extractReferenceDay(parsed);
  const responseRefDate = extractReferenceDateIso(parsed);
  const requestedBR = formatIsoDateToBR(requestedDateIso);

  // Se o fallback (ou payload agregado) retornar registros de outras datas quando o usuário escolheu uma data específica,
  // filtra por dataReferencia (derivada de data_referencia / previsao_entrega) para manter a consistência com a data selecionada.
  const hasMultipleDistinctDates =
    new Set(ordens.map((o) => o.dataReferencia).filter(Boolean)).size > 1;
  const isDifferentSnapshotDay =
    (responseRefDate && responseRefDate !== requestedDateIso) ||
    (source === 'edge-fallback' && responseRefDay && responseRefDay !== requestedBR);

  if (isDifferentSnapshotDay || hasMultipleDistinctDates) {
    const matching = ordens.filter((o) => o.dataReferencia === requestedDateIso);
    if (isDifferentSnapshotDay || matching.length > 0) {
      ordens = matching;
    }
  }

  const consultores =
    parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? normalizeConsultoresArray((parsed as Record<string, unknown>).consultores)
      : undefined;

  return {
    ordens,
    lastSuccessAt: extractLastSuccessAt(parsed),
    referenceDay: source === 'microwork-proxy' ? responseRefDay || requestedBR : requestedBR,
    referenceDate: requestedDateIso,
    source,
    ...(consultores ? { consultores } : {}),
  };
}

async function parseSyncResponse(
  res: Response,
  source: 'microwork-proxy' | 'edge-fallback',
  requestedDateIso: string
): Promise<BoxSyncResult> {
  const rawText = await res.text();
  let parsed: unknown = null;
  if (rawText.trim()) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      if (!res.ok) {
        const msg = extractErrorMessage(null, rawText, res.status);
        throw new BoxSyncError(msg, {
          status: res.status,
          isTokenLocked: isTokenLockConflict(res.status, msg),
          isForbidden: res.status === 403,
          isAuthError: res.status === 401,
        });
      }
      throw new BoxSyncError('A resposta da sincronização não retornou um JSON válido.', {
        status: res.status,
      });
    }
  }

  if (!res.ok) {
    const msg = extractErrorMessage(parsed, rawText, res.status);
    const code = extractErrorCode(parsed);
    const lockMeta = extractLockRetryMetadata(parsed);
    const isPanelRequired = res.status === 401 && code === 'PANEL_AUTH_REQUIRED';
    throw new BoxSyncError(msg, {
      status: res.status,
      code,
      isTokenLocked: isTokenLockConflict(res.status, msg),
      isForbidden:
        code === 'MICROWORK_FORBIDDEN' || (res.status === 403 && code !== 'CSRF_CHECK_FAILED'),
      isAuthError:
        code === 'MICROWORK_AUTH_ERROR' || (res.status === 401 && !isPanelRequired),
      isPanelAuthRequired: isPanelRequired,
      ...lockMeta,
    });
  }

  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    const obj = parsed as Record<string, unknown>;
    if (obj.ok === false || obj.success === false || obj.sucesso === false) {
      const msg = extractErrorMessage(obj, rawText, res.status);
      const code = extractErrorCode(obj);
      const lockMeta = extractLockRetryMetadata(obj);
      const isPanelRequired = res.status === 401 && code === 'PANEL_AUTH_REQUIRED';
      throw new BoxSyncError(msg, {
        status: res.status,
        code,
        isTokenLocked: isTokenLockConflict(res.status, msg),
        isForbidden:
          code === 'MICROWORK_FORBIDDEN' || (res.status === 403 && code !== 'CSRF_CHECK_FAILED'),
        isAuthError:
          code === 'MICROWORK_AUTH_ERROR' || (res.status === 401 && !isPanelRequired),
        isPanelAuthRequired: isPanelRequired,
        ...lockMeta,
      });
    }
  }

  const mapped = parseSnapshotPayloadObject(parsed, source, requestedDateIso);
  if (!mapped) {
    throw new BoxSyncError(
      'Formato de resposta inesperado na sincronização: lista de O.S. não encontrada.',
      { status: res.status }
    );
  }
  return mapped;
}

async function callPrimaryMicroWorkRoute(
  triggerType: BoxSyncTriggerType,
  selectedDateIso: string
): Promise<BoxSyncResult> {
  const { periodoInicial, periodoFinal } = buildBrazilDayRangeIso(selectedDateIso);
  const body = JSON.stringify({
    trigger_type: triggerType,
    date: selectedDateIso,
    Params: {},
    NumeroFrota: null,
    Prisma: null,
    Fabricante: null,
    Seguradora: null,
    Skip: 0,
    Take: 100,
    Sort: [],
    Group: [],
    IdOS: null,
    IdEmpresa: 3,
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
  });

  const endpoint = resolveConfiguredPrimarySyncUrl();
  const isLocalBackend = endpoint.startsWith('/');
  const panelToken = getPanelToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=UTF-8',
    Accept: 'application/json, text/plain, */*',
  };
  if (isLocalBackend) {
    headers['X-Requested-With'] = 'XMLHttpRequest';
    if (panelToken) {
      headers.Authorization = `Bearer ${panelToken}`;
    }
  }
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      ...(isLocalBackend ? { credentials: 'include' as RequestCredentials } : {}),
      body,
    });
    return await parseSyncResponse(res, 'microwork-proxy', selectedDateIso);
  } catch (err) {
    if (isCorsOrNetworkFailure(err)) {
      throw new BoxSyncError(
        'Bloqueio de origem (CORS) ou falha de conexão ao consultar a rota configurada para o MicroWork.',
        { isCorsOrNetwork: true }
      );
    }
    throw err;
  }
}

async function callEdgeFallbackSync(
  triggerType: BoxSyncTriggerType,
  selectedDateIso: string
): Promise<BoxSyncResult> {
  const body = JSON.stringify({
    action: 'sync',
    trigger_type: triggerType,
    date: selectedDateIso,
  });

  try {
    const res = await fetch(EDGE_FALLBACK_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: EDGE_FALLBACK_ANON_KEY,
        Authorization: `Bearer ${EDGE_FALLBACK_ANON_KEY}`,
      },
      body,
    });
    return await parseSyncResponse(res, 'edge-fallback', selectedDateIso);
  } catch (err) {
    if (!isCorsOrNetworkFailure(err)) {
      throw err;
    }

    // Fallback via backend local caso o navegador bloqueie CORS na Edge Function
    const fallbackHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };
    const panelToken = getPanelToken();
    if (panelToken) {
      fallbackHeaders.Authorization = `Bearer ${panelToken}`;
    }
    const proxyRes = await fetch('/api/box/sync-fallback', {
      method: 'POST',
      headers: fallbackHeaders,
      credentials: 'include',
      body,
    });
    return await parseSyncResponse(proxyRes, 'edge-fallback', selectedDateIso);
  }
}

async function executePrimaryOrFallbackSync(
  triggerType: BoxSyncTriggerType,
  selectedDateIso: string
): Promise<BoxSyncResult> {
  const hasExplicitViteUrl = Boolean(
    (import.meta.env.VITE_BOX_SYNC_URL as string | undefined)?.trim()
  );

  try {
    return await callPrimaryMicroWorkRoute(triggerType, selectedDateIso);
  } catch (err) {
    // Em caso de HTTP 409, propaga imediatamente com retryAfterSeconds para que a UI controle as 5 tentativas
    // Fallback automático para Edge Function sync-box apenas quando:
    // - token MicroWork ainda não foi configurado no backend (MICROWORK_TOKEN_MISSING)
    // - OU VITE_BOX_SYNC_URL customizada não está configurada/encontrada (404 / CORS / rede)
    const shouldFallbackToEdge =
      err instanceof BoxSyncError &&
      (err.code === 'MICROWORK_TOKEN_MISSING' ||
        (hasExplicitViteUrl && (err.status === 404 || err.isCorsOrNetwork)));

    if (shouldFallbackToEdge) {
      return await callEdgeFallbackSync(triggerType, selectedDateIso);
    }

    throw err;
  }
}

export async function syncBoxFromMicroWork(
  triggerType: BoxSyncTriggerType,
  selectedDate?: string
): Promise<BoxSyncResult> {
  const targetDate = isValidIsoDateString(selectedDate) ? selectedDate : getTodayBahiaIsoDate();

  if (activeSyncPromise && activeSyncDateKey === targetDate) {
    return activeSyncPromise;
  }

  const runPromise = executePrimaryOrFallbackSync(triggerType, targetDate).finally(() => {
    if (activeSyncPromise === runPromise) {
      activeSyncPromise = null;
      activeSyncDateKey = null;
    }
  });

  activeSyncPromise = runPromise;
  activeSyncDateKey = targetDate;
  return runPromise;
}

export async function fetchCachedBoxSnapshot(selectedDate?: string): Promise<BoxSyncResult | null> {
  const targetDate = isValidIsoDateString(selectedDate) ? selectedDate : getTodayBahiaIsoDate();
  const panelToken = getPanelToken();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (panelToken) {
    headers.Authorization = `Bearer ${panelToken}`;
  }

  try {
    const res = await fetch(`/api/box/snapshot?date=${encodeURIComponent(targetDate)}`, {
      method: 'GET',
      headers,
      credentials: 'include',
    });
    if (res.status === 401) {
      const errBody = (await res.json().catch(() => null)) as { code?: string } | null;
      if (errBody?.code === 'PANEL_AUTH_REQUIRED') {
        throw new BoxSyncError('Sessão do painel expirada.', {
          status: 401,
          code: errBody.code,
          isPanelAuthRequired: true,
        });
      }
      return null;
    }
    if (!res.ok) return null;
    const parsed = (await res.json().catch(() => null)) as { snapshot?: unknown } | null;
    if (!parsed?.snapshot) return null;
    return parseSnapshotPayloadObject(parsed.snapshot, 'microwork-proxy', targetDate);
  } catch (err) {
    if (err instanceof BoxSyncError && err.isPanelAuthRequired) {
      throw err;
    }
    return null;
  }
}

export function getFallbackConsultoresList(): BoxConsultorItem[] {
  return CONSULTOR_CATALOG.map((c) => ({
    id: c.id,
    nome: c.nome,
    ...(c.apelido ? { apelido: c.apelido } : {}),
    cpf: c.cpf,
  })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

export async function fetchBoxConsultores(forceRefresh = false): Promise<BoxConsultorItem[]> {
  const panelToken = getPanelToken();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (panelToken) {
    headers.Authorization = `Bearer ${panelToken}`;
  }

  try {
    const query = forceRefresh ? '?refresh=1' : '';
    const res = await fetch(`/api/box/consultores${query}`, {
      method: 'GET',
      headers,
      credentials: 'include',
    });

    if (res.status === 401) {
      let code: string | undefined;
      try {
        const errBody = (await res.json()) as { code?: string };
        code = errBody?.code;
      } catch {
        // Ignora erro de parse
      }
      if (code === 'PANEL_AUTH_REQUIRED') {
        throw new BoxSyncError('Sessão do painel expirada.', {
          status: 401,
          code,
          isPanelAuthRequired: true,
        });
      }
      return getFallbackConsultoresList();
    }

    if (!res.ok) {
      return getFallbackConsultoresList();
    }

    const parsed = (await res.json()) as { consultores?: unknown };
    if (!Array.isArray(parsed?.consultores) || parsed.consultores.length === 0) {
      return getFallbackConsultoresList();
    }

    return parsed.consultores
      .filter((item): item is BoxConsultorItem =>
        Boolean(item && typeof item === 'object' && typeof (item as BoxConsultorItem).nome === 'string')
      )
      .map((item) => ({
        id: String(item.id || '').trim(),
        nome: String(item.nome).trim(),
        ...(item.apelido ? { apelido: String(item.apelido).trim() } : {}),
        ...(item.cpf ? { cpf: String(item.cpf).trim() } : {}),
      }))
      .filter((item) => Boolean(item.nome) && item.nome !== '—');
  } catch (err) {
    if (err instanceof BoxSyncError && err.isPanelAuthRequired) {
      throw err;
    }
    return getFallbackConsultoresList();
  }
}

export async function fetchBoxOrderDetail(
  orderId: string,
  numeroOs?: string
): Promise<OrdemServico | null> {
  const cleanId = String(orderId || '').trim();
  if (!cleanId) return null;

  const panelToken = getPanelToken();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (panelToken) {
    headers.Authorization = `Bearer ${panelToken}`;
  }

  try {
    const query = numeroOs?.trim()
      ? `?numeroOs=${encodeURIComponent(numeroOs.trim())}`
      : '';
    const res = await fetch(`/api/box/os/${encodeURIComponent(cleanId)}${query}`, {
      method: 'GET',
      headers,
      credentials: 'include',
    });

    if (res.status === 401) {
      let code: string | undefined;
      try {
        const errBody = (await res.json()) as { code?: string };
        code = errBody?.code;
      } catch {
        // Ignora erro de parse
      }
      if (code === 'PANEL_AUTH_REQUIRED') {
        throw new BoxSyncError('Sessão do painel expirada.', {
          status: 401,
          code,
          isPanelAuthRequired: true,
        });
      }
      return null;
    }

    if (!res.ok) return null;
    const parsed = (await res.json().catch(() => null)) as {
      ok?: boolean;
      ordem?: OrdemServico;
    } | null;

    if (!parsed?.ok || !parsed.ordem || typeof parsed.ordem !== 'object') {
      return null;
    }

    return parsed.ordem;
  } catch (err) {
    if (err instanceof BoxSyncError && err.isPanelAuthRequired) {
      throw err;
    }
    return null;
  }
}
