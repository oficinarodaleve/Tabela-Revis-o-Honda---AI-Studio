import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  ensureDatabaseSeeded,
  getIntegrationRow,
  getSettingValue,
  upsertSettingValue,
} from '../db/repository.ts';
import { integrations } from '../db/schema.ts';
import type {
  BoxModuleConfig,
  PanelModulesAdminConfig,
  PanelPageSeoConfig,
  PublicPanelSeoConfig,
  RelatorioModuleConfig,
} from '../types.ts';
import {
  clampTimeoutMs,
  DEFAULT_BOX_MODULE_CONFIG,
  DEFAULT_BOX_SEO_CONFIG,
  DEFAULT_PUBLIC_PANEL_SEO,
  DEFAULT_RELATORIO_MODULE_CONFIG,
  DEFAULT_RELATORIO_SEO_CONFIG,
  normalizeHttpMethod,
  normalizePanelPageSeo,
  parseAndValidateHeadersJson,
  SAMPLE_BOX_CONSULTORES_TEMPLATE_VARS,
  SAMPLE_BOX_GRID_TEMPLATE_VARS,
  SAMPLE_BOX_OS_DETAIL_TEMPLATE_VARS,
  SAMPLE_RELATORIO_TEMPLATE_VARS,
  validateJsonBodyTemplate,
  validateSafeExternalPanelUrl,
} from '../utils/panelModuleConfig.ts';
import {
  getPanelPasswordMeta,
  normalizePanelAccessTitle,
} from './panelAuth.ts';

export const PANEL_BOX_RELATORIO_CONFIG_KEY = 'panel_box_relatorio_config';
export const PANEL_SECRETS_INTEGRATION_KEY = 'panel_box_relatorio_secrets';

export interface StoredPanelSecrets {
  cookie: string;
  username: string;
  password: string;
  login_url: string;
}

export interface StoredPanelModulesDocument {
  customized: boolean;
  lock_enabled: boolean;
  box_title: string;
  relatorio_title: string;
  box: BoxModuleConfig;
  relatorio: RelatorioModuleConfig;
  box_seo: PanelPageSeoConfig;
  relatorio_seo: PanelPageSeoConfig;
}

function maskSecretValue(raw: string): string {
  const s = (raw || '').trim();
  if (!s) return '';
  if (s.length <= 6) return '••••••';
  return `••••••${s.slice(-4)}`;
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export async function getStoredPanelSecrets(): Promise<StoredPanelSecrets> {
  const row = await getIntegrationRow(PANEL_SECRETS_INTEGRATION_KEY);
  const parsed = safeParseJson<Partial<StoredPanelSecrets>>(row?.secretValue, {});
  return {
    cookie: typeof parsed.cookie === 'string' ? parsed.cookie.replace(/[\r\n]/g, '').trim() : '',
    username: typeof parsed.username === 'string' ? parsed.username.trim() : '',
    password: typeof parsed.password === 'string' ? parsed.password.trim() : '',
    login_url: typeof parsed.login_url === 'string' ? parsed.login_url.trim() : '',
  };
}

export async function getStoredPanelModulesDocument(): Promise<StoredPanelModulesDocument> {
  await ensureDatabaseSeeded();
  const [rawDoc, mwRow] = await Promise.all([
    getSettingValue(PANEL_BOX_RELATORIO_CONFIG_KEY),
    getIntegrationRow('microwork'),
  ]);

  const mwCfg = safeParseJson<{
    endpoint_url?: string;
    schema?: string;
    company_id?: string | number;
  }>(mwRow?.configJson, {});

  const envBase = process.env.MICROWORK_BASE_URL?.trim();
  const envGridUrl =
    process.env.MICROWORK_API_URL?.trim() || process.env.MICROWORK_BOX_GRID_URL?.trim() || '';
  const envRelatorioUrl = process.env.MICROWORK_RELATORIO_API_URL?.trim() || '';
  const envOsDetailUrl = process.env.MICROWORK_OS_DETAIL_URL?.trim() || '';

  const fallbackBaseUrl = (
    envBase ||
    mwCfg.endpoint_url ||
    DEFAULT_BOX_MODULE_CONFIG.base_url
  )
    .trim()
    .replace(/\/+$/, '');
  const fallbackSchema = (process.env.MICROWORK_SCHEMA?.trim() || mwCfg.schema || DEFAULT_BOX_MODULE_CONFIG.schema).trim();
  const fallbackCompanyId = String(
    process.env.MICROWORK_COMPANY_ID?.trim() || mwCfg.company_id || DEFAULT_BOX_MODULE_CONFIG.company_id
  ).trim();

  const baseDefaults: BoxModuleConfig = {
    ...DEFAULT_BOX_MODULE_CONFIG,
    base_url: fallbackBaseUrl,
    schema: fallbackSchema,
    company_id: fallbackCompanyId,
    grid_url: envGridUrl || `${fallbackBaseUrl}/api/servico/os/grid/obtergrid`,
    os_detail_url: envOsDetailUrl,
    apontamentos_url: `${fallbackBaseUrl}/api/servico/os/apontamentos/obterapontamentos/{idOS}/{idEmpresa}`,
    consultores_url: `${fallbackBaseUrl}/api/utilitario/pessoa/pesquisarpessoas`,
  };

  const relDefaults: RelatorioModuleConfig = {
    ...DEFAULT_RELATORIO_MODULE_CONFIG,
    api_url: envRelatorioUrl,
  };

  if (!rawDoc) {
    return {
      customized: false,
      lock_enabled: true,
      box_title: DEFAULT_PUBLIC_PANEL_SEO.box_title,
      relatorio_title: DEFAULT_PUBLIC_PANEL_SEO.relatorio_title,
      box: baseDefaults,
      relatorio: relDefaults,
      box_seo: { ...DEFAULT_BOX_SEO_CONFIG },
      relatorio_seo: { ...DEFAULT_RELATORIO_SEO_CONFIG },
    };
  }

  const parsed = safeParseJson<Partial<StoredPanelModulesDocument>>(rawDoc, {});
  const rawBox = (parsed.box || {}) as Partial<BoxModuleConfig>;
  const rawRel = (parsed.relatorio || {}) as Partial<RelatorioModuleConfig>;

  const resolvedBaseUrl = String(rawBox.base_url ?? '').trim() || baseDefaults.base_url;

  return {
    customized: Boolean(parsed.customized),
    lock_enabled: parsed.lock_enabled !== false,
    box_title: normalizePanelAccessTitle(parsed.box_title, DEFAULT_PUBLIC_PANEL_SEO.box_title),
    relatorio_title: normalizePanelAccessTitle(
      parsed.relatorio_title,
      DEFAULT_PUBLIC_PANEL_SEO.relatorio_title
    ),
    box: {
      enabled: rawBox.enabled !== false,
      base_url: resolvedBaseUrl,
      schema: String(rawBox.schema ?? '').trim() || baseDefaults.schema,
      company_id: String(rawBox.company_id ?? '').trim() || baseDefaults.company_id,
      grid_url: String(rawBox.grid_url ?? '').trim() || baseDefaults.grid_url,
      grid_method: normalizeHttpMethod(rawBox.grid_method, 'POST'),
      grid_headers_json: String(rawBox.grid_headers_json ?? '').trim() || '{}',
      grid_body_json:
        String(rawBox.grid_body_json ?? '').trim() || DEFAULT_BOX_MODULE_CONFIG.grid_body_json,
      os_detail_url: String(rawBox.os_detail_url ?? '').trim(),
      os_detail_method: normalizeHttpMethod(rawBox.os_detail_method, 'GET'),
      os_detail_body_json:
        String(rawBox.os_detail_body_json ?? '').trim() ||
        DEFAULT_BOX_MODULE_CONFIG.os_detail_body_json,
      apontamentos_url:
        String(rawBox.apontamentos_url ?? '').trim() || baseDefaults.apontamentos_url,
      apontamentos_method: normalizeHttpMethod(rawBox.apontamentos_method, 'GET'),
      consultores_url:
        String(rawBox.consultores_url ?? '').trim() || baseDefaults.consultores_url,
      consultores_method: normalizeHttpMethod(rawBox.consultores_method, 'POST'),
      consultores_body_json:
        String(rawBox.consultores_body_json ?? '').trim() ||
        DEFAULT_BOX_MODULE_CONFIG.consultores_body_json,
      timeout_ms: clampTimeoutMs(rawBox.timeout_ms, DEFAULT_BOX_MODULE_CONFIG.timeout_ms),
    },
    relatorio: {
      enabled: rawRel.enabled !== false,
      api_url: String(rawRel.api_url ?? '').trim() || envRelatorioUrl,
      method: normalizeHttpMethod(rawRel.method, 'POST'),
      headers_json: String(rawRel.headers_json ?? '').trim() || '{}',
      body_json:
        String(rawRel.body_json ?? '').trim() || DEFAULT_RELATORIO_MODULE_CONFIG.body_json,
      timeout_ms: clampTimeoutMs(rawRel.timeout_ms, DEFAULT_RELATORIO_MODULE_CONFIG.timeout_ms),
    },
    box_seo: normalizePanelPageSeo(parsed.box_seo, DEFAULT_BOX_SEO_CONFIG),
    relatorio_seo: normalizePanelPageSeo(parsed.relatorio_seo, DEFAULT_RELATORIO_SEO_CONFIG),
  };
}

export async function getPublicPanelSeoConfig(): Promise<PublicPanelSeoConfig> {
  const doc = await getStoredPanelModulesDocument();
  return {
    lock_enabled: doc.lock_enabled,
    box_title: doc.box_title,
    relatorio_title: doc.relatorio_title,
    box_seo: doc.box_seo,
    relatorio_seo: doc.relatorio_seo,
  };
}

export interface MicroWorkJwtExpiryMeta {
  token_expires_at?: string;
  token_session_expires_at?: string;
  token_expired: boolean;
  token_session_expired: boolean;
}

function parseMicroWorkBrDateTime(raw: string): Date | null {
  // Format examples: "04/12/2026 23:45:01 -03:00" or "04/12/2026 23:45:01"
  const m = /^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2}):(\d{2})(?:\s*([+-]\d{2}:\d{2}))?$/.exec(
    raw.trim()
  );
  if (!m) {
    const fallback = new Date(raw.trim());
    return Number.isNaN(fallback.getTime()) ? null : fallback;
  }
  const [, dd, mm, yyyy, hh, min, ss, tz] = m;
  const iso = `${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}${tz || '-03:00'}`;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function decodeMicroWorkJwtMeta(
  token: string,
  nowMs: number = Date.now()
): MicroWorkJwtExpiryMeta {
  const clean = (token || '').trim().replace(/^Bearer\s+/i, '').trim();
  const parts = clean.split('.');
  if (parts.length !== 3 || !parts[1]) {
    return { token_expired: false, token_session_expired: false };
  }
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64.padEnd(Math.ceil(b64.length / 4) * 4, '=');
    const payload = JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as Record<
      string,
      unknown
    >;

    let tokenExpiresAt: string | undefined;
    let jwtExpired = false;
    if (typeof payload.exp === 'number' && Number.isFinite(payload.exp)) {
      const expMs = payload.exp * 1000;
      tokenExpiresAt = new Date(expMs).toISOString();
      jwtExpired = expMs <= nowMs;
    }

    let sessionExpiresAt: string | undefined;
    let sessionExpired = false;
    const rawSessionExp = payload.expiressession ?? payload.expiresSession ?? payload.expires_session;
    if (typeof rawSessionExp === 'string' && rawSessionExp.trim()) {
      const parsedSession = parseMicroWorkBrDateTime(rawSessionExp);
      if (parsedSession) {
        sessionExpiresAt = parsedSession.toISOString();
        sessionExpired = parsedSession.getTime() <= nowMs;
      }
    }

    return {
      ...(tokenExpiresAt ? { token_expires_at: tokenExpiresAt } : {}),
      ...(sessionExpiresAt ? { token_session_expires_at: sessionExpiresAt } : {}),
      token_expired: jwtExpired || sessionExpired,
      token_session_expired: sessionExpired,
    };
  } catch {
    return { token_expired: false, token_session_expired: false };
  }
}

function hasNonRootUrlPath(rawUrl: string): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.pathname.replace(/\/+$/, '').length > 0;
  } catch {
    return false;
  }
}

export async function getAdminPanelModulesConfig(): Promise<PanelModulesAdminConfig> {
  const [doc, passwordMeta, secrets, mwRow] = await Promise.all([
    getStoredPanelModulesDocument(),
    getPanelPasswordMeta(),
    getStoredPanelSecrets(),
    getIntegrationRow('microwork'),
  ]);

  const dbToken = (mwRow?.secretValue || '').trim();
  const envToken = (process.env.MICROWORK_TOKEN || '').trim();
  const effectiveToken = dbToken || envToken;

  const dbCookie = secrets.cookie;
  const envCookie = (process.env.MICROWORK_COOKIE || '').replace(/[\r\n]/g, '').trim();
  const effectiveCookie = dbCookie || envCookie;

  const dbUser = secrets.username;
  const envUser = (process.env.MICROWORK_USERNAME || '').trim();
  const effectiveUser = dbUser || envUser;

  const dbPass = secrets.password;
  const envPass = (process.env.MICROWORK_PASSWORD || '').trim();
  const effectivePass = dbPass || envPass;

  const envLoginUrl = (
    process.env.MICROWORK_AUTH_URL ||
    process.env.MICROWORK_LOGIN_URL ||
    ''
  ).trim();
  const effectiveLoginUrl = secrets.login_url || envLoginUrl;
  const jwtMeta = decodeMicroWorkJwtMeta(effectiveToken);

  return {
    access: {
      lock_enabled: doc.lock_enabled,
      box_title: doc.box_title,
      relatorio_title: doc.relatorio_title,
      password_configured: passwordMeta.configured,
      has_db_password: passwordMeta.hasDbPassword,
      env_password_override: passwordMeta.envConfigured,
      password_updated_at: passwordMeta.updatedAt,
    },
    box: doc.box,
    relatorio: doc.relatorio,
    box_seo: doc.box_seo,
    relatorio_seo: doc.relatorio_seo,
    credentials: {
      has_token: Boolean(effectiveToken),
      token_masked: maskSecretValue(effectiveToken),
      has_cookie: Boolean(effectiveCookie),
      cookie_masked: maskSecretValue(effectiveCookie),
      has_username: Boolean(effectiveUser),
      username_masked: maskSecretValue(effectiveUser),
      has_password: Boolean(effectivePass),
      login_url: effectiveLoginUrl,
      token_source: dbToken ? 'gestor' : envToken ? 'env' : 'none',
      cookie_source: dbCookie ? 'gestor' : envCookie ? 'env' : 'none',
      token_expires_at: jwtMeta.token_expires_at,
      token_session_expires_at: jwtMeta.token_session_expires_at,
      token_expired: jwtMeta.token_expired,
      token_session_expired: jwtMeta.token_session_expired,
      login_url_has_path: hasNonRootUrlPath(effectiveLoginUrl),
    },
  };
}

export interface SavePanelModulesInput {
  access?: {
    lock_enabled?: boolean;
    box_title?: string;
    relatorio_title?: string;
  };
  box?: Partial<BoxModuleConfig>;
  relatorio?: Partial<RelatorioModuleConfig>;
  box_seo?: Partial<PanelPageSeoConfig>;
  relatorio_seo?: Partial<PanelPageSeoConfig>;
  credentials?: {
    new_token?: string;
    clear_token?: boolean;
    new_cookie?: string;
    clear_cookie?: boolean;
    new_username?: string;
    clear_username?: boolean;
    new_password?: string;
    clear_password?: boolean;
    login_url?: string;
  };
}

export async function saveAdminPanelModulesConfig(
  input: SavePanelModulesInput
): Promise<{ ok: true; config: PanelModulesAdminConfig } | { ok: false; error: string }> {
  const current = await getStoredPanelModulesDocument();
  const currentSecrets = await getStoredPanelSecrets();

  const nextBoxInput = input.box || {};
  const nextRelInput = input.relatorio || {};

  // Validate URLs (strict SSRF protection)
  const baseUrlCheck = validateSafeExternalPanelUrl(
    nextBoxInput.base_url ?? current.box.base_url,
    { allowEmpty: false, fieldLabel: 'URL Base do MicroWork (BOX)' }
  );
  if (!baseUrlCheck.ok) return baseUrlCheck;

  const gridUrlCheck = validateSafeExternalPanelUrl(
    nextBoxInput.grid_url ?? current.box.grid_url,
    { allowEmpty: false, fieldLabel: 'URL da Grade de O.S. (BOX)' }
  );
  if (!gridUrlCheck.ok) return gridUrlCheck;

  const osDetailUrlCheck = validateSafeExternalPanelUrl(
    nextBoxInput.os_detail_url ?? current.box.os_detail_url,
    {
      allowEmpty: true,
      allowTemplatePlaceholders: true,
      fieldLabel: 'URL de Detalhes da O.S. (BOX)',
    }
  );
  if (!osDetailUrlCheck.ok) return osDetailUrlCheck;

  const apontUrlCheck = validateSafeExternalPanelUrl(
    nextBoxInput.apontamentos_url ?? current.box.apontamentos_url,
    {
      allowEmpty: true,
      allowTemplatePlaceholders: true,
      fieldLabel: 'URL de Apontamentos da O.S. (BOX)',
    }
  );
  if (!apontUrlCheck.ok) return apontUrlCheck;

  const consultoresUrlCheck = validateSafeExternalPanelUrl(
    nextBoxInput.consultores_url ?? current.box.consultores_url,
    { allowEmpty: false, fieldLabel: 'URL de Consultores (BOX)' }
  );
  if (!consultoresUrlCheck.ok) return consultoresUrlCheck;

  const relUrlCheck = validateSafeExternalPanelUrl(
    nextRelInput.api_url ?? current.relatorio.api_url,
    { allowEmpty: true, fieldLabel: 'URL da API do Relatório' }
  );
  if (!relUrlCheck.ok) return relUrlCheck;

  const loginUrlCheck = validateSafeExternalPanelUrl(
    input.credentials?.login_url ?? currentSecrets.login_url,
    { allowEmpty: true, fieldLabel: 'URL de Login/Renovação MicroWork' }
  );
  if (!loginUrlCheck.ok) return loginUrlCheck;

  // Validate headers JSON
  const boxHeadersCheck = parseAndValidateHeadersJson(
    nextBoxInput.grid_headers_json ?? current.box.grid_headers_json,
    'Cabeçalhos JSON do BOX'
  );
  if (!boxHeadersCheck.ok) return boxHeadersCheck;

  const relHeadersCheck = parseAndValidateHeadersJson(
    nextRelInput.headers_json ?? current.relatorio.headers_json,
    'Cabeçalhos JSON do Relatório'
  );
  if (!relHeadersCheck.ok) return relHeadersCheck;

  // Validate JSON templates
  const boxGridBodyCheck = validateJsonBodyTemplate(
    nextBoxInput.grid_body_json ?? current.box.grid_body_json,
    SAMPLE_BOX_GRID_TEMPLATE_VARS,
    'Corpo JSON da Grade (BOX)'
  );
  if (!boxGridBodyCheck.ok) return boxGridBodyCheck;

  const boxDetailBodyCheck = validateJsonBodyTemplate(
    nextBoxInput.os_detail_body_json ?? current.box.os_detail_body_json,
    SAMPLE_BOX_OS_DETAIL_TEMPLATE_VARS,
    'Corpo JSON de Detalhes da O.S. (BOX)'
  );
  if (!boxDetailBodyCheck.ok) return boxDetailBodyCheck;

  const boxConsultoresBodyCheck = validateJsonBodyTemplate(
    nextBoxInput.consultores_body_json ?? current.box.consultores_body_json,
    SAMPLE_BOX_CONSULTORES_TEMPLATE_VARS,
    'Corpo JSON de Consultores (BOX)'
  );
  if (!boxConsultoresBodyCheck.ok) return boxConsultoresBodyCheck;

  const relBodyCheck = validateJsonBodyTemplate(
    nextRelInput.body_json ?? current.relatorio.body_json,
    SAMPLE_RELATORIO_TEMPLATE_VARS,
    'Corpo JSON do Relatório'
  );
  if (!relBodyCheck.ok) return relBodyCheck;

  const cleanSchema = String(nextBoxInput.schema ?? current.box.schema)
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleanSchema) {
    return { ok: false, error: 'Schema (Tenant) do MicroWork inválido.' };
  }

  const cleanCompanyId = String(nextBoxInput.company_id ?? current.box.company_id)
    .trim()
    .replace(/\D/g, '');
  if (!cleanCompanyId) {
    return { ok: false, error: 'ID da Empresa (IdEmpresa) deve ser numérico.' };
  }

  const cleanBaseUrl = baseUrlCheck.value.replace(/\/+$/, '');

  const nextDoc: StoredPanelModulesDocument = {
    customized: true,
    lock_enabled:
      input.access?.lock_enabled !== undefined
        ? Boolean(input.access.lock_enabled)
        : current.lock_enabled,
    box_title: normalizePanelAccessTitle(input.access?.box_title, current.box_title),
    relatorio_title: normalizePanelAccessTitle(
      input.access?.relatorio_title,
      current.relatorio_title
    ),
    box: {
      enabled:
        nextBoxInput.enabled !== undefined ? Boolean(nextBoxInput.enabled) : current.box.enabled,
      base_url: cleanBaseUrl,
      schema: cleanSchema,
      company_id: cleanCompanyId,
      grid_url: gridUrlCheck.value,
      grid_method: normalizeHttpMethod(nextBoxInput.grid_method, current.box.grid_method),
      grid_headers_json: boxHeadersCheck.formatted,
      grid_body_json: boxGridBodyCheck.formatted,
      os_detail_url: osDetailUrlCheck.value,
      os_detail_method: normalizeHttpMethod(
        nextBoxInput.os_detail_method,
        current.box.os_detail_method
      ),
      os_detail_body_json: boxDetailBodyCheck.formatted,
      apontamentos_url: apontUrlCheck.value,
      apontamentos_method: normalizeHttpMethod(
        nextBoxInput.apontamentos_method,
        current.box.apontamentos_method
      ),
      consultores_url: consultoresUrlCheck.value,
      consultores_method: normalizeHttpMethod(
        nextBoxInput.consultores_method,
        current.box.consultores_method
      ),
      consultores_body_json: boxConsultoresBodyCheck.formatted,
      timeout_ms: clampTimeoutMs(nextBoxInput.timeout_ms, current.box.timeout_ms),
    },
    relatorio: {
      enabled:
        nextRelInput.enabled !== undefined
          ? Boolean(nextRelInput.enabled)
          : current.relatorio.enabled,
      api_url: relUrlCheck.value,
      method: normalizeHttpMethod(nextRelInput.method, current.relatorio.method),
      headers_json: relHeadersCheck.formatted,
      body_json: relBodyCheck.formatted,
      timeout_ms: clampTimeoutMs(nextRelInput.timeout_ms, current.relatorio.timeout_ms),
    },
    box_seo: input.box_seo
      ? normalizePanelPageSeo(input.box_seo, current.box_seo)
      : current.box_seo,
    relatorio_seo: input.relatorio_seo
      ? normalizePanelPageSeo(input.relatorio_seo, current.relatorio_seo)
      : current.relatorio_seo,
  };

  await upsertSettingValue(PANEL_BOX_RELATORIO_CONFIG_KEY, JSON.stringify(nextDoc));

  // Update shared MicroWork schema/company/base if edited, plus optional token/cookie secrets
  const nowIso = new Date().toISOString();
  const mwRow = await getIntegrationRow('microwork');
  const existingMwCfg = safeParseJson<Record<string, unknown>>(mwRow?.configJson, {});

  if (input.credentials?.clear_token) {
    if (mwRow) {
      await db
        .update(integrations)
        .set({ secretValue: '', updatedAt: nowIso })
        .where(eq(integrations.key, 'microwork'));
    }
  } else if (typeof input.credentials?.new_token === 'string' && input.credentials.new_token.trim()) {
    const cleanedToken = input.credentials.new_token
      .trim()
      .replace(/^Bearer\s+/i, '')
      .replace(/[\r\n]/g, '')
      .trim();
    const nextCfgJson = JSON.stringify({
      ...existingMwCfg,
      endpoint_url: cleanBaseUrl,
      schema: cleanSchema,
      company_id: cleanCompanyId,
    });
    await db
      .insert(integrations)
      .values({
        key: 'microwork',
        name: 'ERP MicroWork',
        configJson: nextCfgJson,
        secretValue: cleanedToken,
        active: 1,
        updatedAt: nowIso,
      })
      .onConflictDoUpdate({
        target: integrations.key,
        set: {
          configJson: nextCfgJson,
          secretValue: cleanedToken,
          updatedAt: nowIso,
        },
      });
  }

  // Persist panel-specific secrets (cookie, login credentials) strictly server-side
  const nextSecrets: StoredPanelSecrets = {
    cookie: input.credentials?.clear_cookie
      ? ''
      : typeof input.credentials?.new_cookie === 'string' && input.credentials.new_cookie.trim()
        ? input.credentials.new_cookie.replace(/[\r\n]/g, '').trim()
        : currentSecrets.cookie,
    username: input.credentials?.clear_username
      ? ''
      : typeof input.credentials?.new_username === 'string' && input.credentials.new_username.trim()
        ? input.credentials.new_username.trim()
        : currentSecrets.username,
    password: input.credentials?.clear_password
      ? ''
      : typeof input.credentials?.new_password === 'string' && input.credentials.new_password.trim()
        ? input.credentials.new_password.trim()
        : currentSecrets.password,
    login_url: loginUrlCheck.value,
  };

  await db
    .insert(integrations)
    .values({
      key: PANEL_SECRETS_INTEGRATION_KEY,
      name: 'Credenciais BOX & Relatório',
      configJson: '{}',
      secretValue: JSON.stringify(nextSecrets),
      active: 1,
      updatedAt: nowIso,
    })
    .onConflictDoUpdate({
      target: integrations.key,
      set: {
        secretValue: JSON.stringify(nextSecrets),
        updatedAt: nowIso,
      },
    });

  return { ok: true, config: await getAdminPanelModulesConfig() };
}
