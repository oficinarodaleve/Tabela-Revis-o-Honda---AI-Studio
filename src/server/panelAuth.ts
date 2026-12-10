import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  ensureDatabaseSeeded,
  getSettingValue,
  hashPassword,
  upsertSettingValue,
} from '../db/repository.ts';
import { siteSettings } from '../db/schema.ts';

const PANEL_HASH_SETTING_KEY = 'panel_access_password_hash';
const PANEL_PASSWORD_UPDATED_AT_KEY = 'panel_access_password_updated_at';
const PANEL_SESSION_VERSION_KEY = 'panel_access_session_version';
const PANEL_LOCK_CONFIG_KEY = 'panel_box_relatorio_config';
const PANEL_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const ADMIN_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
export const PANEL_SESSION_COOKIE_NAME = 'rodaleve_panel_session';
export const ADMIN_SESSION_COOKIE_NAME = 'rodaleve_admin_session';

// Chave de assinatura HMAC mantida exclusivamente em memória (ou PANEL_SESSION_SECRET do ambiente)
const EPHEMERAL_SIGNING_SECRET = crypto.randomBytes(32).toString('hex');

let cachedSessionVersion = 1;
let sessionVersionLoaded = false;

function getSigningSecret(): string {
  const envSecret = process.env.PANEL_SESSION_SECRET?.trim();
  return envSecret || EPHEMERAL_SIGNING_SECRET;
}

function getEnvPanelPassword(): string {
  return (process.env.PANEL_ACCESS_PASSWORD || '').trim();
}

export function normalizePanelAccessTitle(raw: unknown, fallback: string): string {
  const trimmed = typeof raw === 'string' ? raw.replace(/[\r\n\0]/g, '').trim().slice(0, 80) : '';
  return trimmed || fallback;
}

async function getCurrentSessionVersion(): Promise<number> {
  if (sessionVersionLoaded) return cachedSessionVersion;
  try {
    const raw = await getSettingValue(PANEL_SESSION_VERSION_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : 1;
    cachedSessionVersion = Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
  } catch {
    cachedSessionVersion = 1;
  }
  sessionVersionLoaded = true;
  return cachedSessionVersion;
}

export async function revokeAllPanelSessions(): Promise<number> {
  await ensureDatabaseSeeded();
  const current = await getCurrentSessionVersion();
  const next = current + 1;
  cachedSessionVersion = next;
  sessionVersionLoaded = true;
  await upsertSettingValue(PANEL_SESSION_VERSION_KEY, String(next));
  return next;
}

function constantTimeCompareStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function verifyScryptHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

// Limite simples em memória contra tentativas repetidas de senha
const failedAttemptsByIp = new Map<string, { count: number; resetAt: number }>();
const MAX_ATTEMPTS = 15;
const WINDOW_MS = 10 * 60 * 1000;

export function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = failedAttemptsByIp.get(ip);
  if (!entry) return false;
  if (now > entry.resetAt) {
    failedAttemptsByIp.delete(ip);
    return false;
  }
  return entry.count >= MAX_ATTEMPTS;
}

export function recordFailedAttempt(ip: string): void {
  const now = Date.now();
  const entry = failedAttemptsByIp.get(ip);
  if (!entry || now > entry.resetAt) {
    failedAttemptsByIp.set(ip, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearFailedAttempts(ip: string): void {
  failedAttemptsByIp.delete(ip);
}

const failedAdminAttemptsByIp = new Map<string, { count: number; resetAt: number }>();
const ADMIN_MAX_ATTEMPTS = 10;

export function isAdminRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = failedAdminAttemptsByIp.get(ip);
  if (!entry) return false;
  if (now > entry.resetAt) {
    failedAdminAttemptsByIp.delete(ip);
    return false;
  }
  return entry.count >= ADMIN_MAX_ATTEMPTS;
}

export function recordAdminFailedAttempt(ip: string): void {
  const now = Date.now();
  const entry = failedAdminAttemptsByIp.get(ip);
  if (!entry || now > entry.resetAt) {
    failedAdminAttemptsByIp.set(ip, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearAdminFailedAttempts(ip: string): void {
  failedAdminAttemptsByIp.delete(ip);
}

export async function isPanelLockEnabled(): Promise<boolean> {
  try {
    const raw = await getSettingValue(PANEL_LOCK_CONFIG_KEY);
    if (!raw) return true;
    const parsed = JSON.parse(raw) as { lock_enabled?: unknown };
    return parsed?.lock_enabled !== false;
  } catch {
    return true;
  }
}

export async function getPanelPasswordMeta(): Promise<{
  configured: boolean;
  hasDbPassword: boolean;
  envConfigured: boolean;
  updatedAt: string;
}> {
  const [storedHash, updatedAt] = await Promise.all([
    getSettingValue(PANEL_HASH_SETTING_KEY),
    getSettingValue(PANEL_PASSWORD_UPDATED_AT_KEY),
  ]);
  await getCurrentSessionVersion();
  const hasDbPassword = Boolean(storedHash && storedHash.includes(':'));
  const envConfigured = Boolean(getEnvPanelPassword());
  return {
    configured: hasDbPassword || envConfigured,
    hasDbPassword,
    envConfigured,
    updatedAt: (updatedAt || '').trim(),
  };
}

export async function isPanelPasswordConfigured(): Promise<boolean> {
  const meta = await getPanelPasswordMeta();
  return meta.configured;
}

export async function verifyPanelPassword(candidate: string): Promise<boolean> {
  const storedHash = await getSettingValue(PANEL_HASH_SETTING_KEY);
  if (storedHash && storedHash.includes(':')) {
    return verifyScryptHash(candidate, storedHash);
  }
  const envPass = getEnvPanelPassword();
  if (envPass) {
    return constantTimeCompareStrings(candidate, envPass);
  }
  return false;
}

export async function claimInitialPanelPassword(
  password: string
): Promise<{ ok: boolean; error?: string; status?: number }> {
  if (getEnvPanelPassword()) {
    return {
      ok: false,
      status: 409,
      error: 'A senha de acesso já está configurada nas variáveis do servidor.',
    };
  }

  const trimmed = password.trim();
  if (trimmed.length < 6 || trimmed.length > 128) {
    return {
      ok: false,
      status: 400,
      error: 'Defina uma senha com pelo menos 6 caracteres.',
    };
  }

  await ensureDatabaseSeeded();
  const saltedHash = hashPassword(trimmed);
  const nowIso = new Date().toISOString();

  const inserted = await db.transaction(async (tx) => {
    const existing = await tx
      .select({ key: siteSettings.key })
      .from(siteSettings)
      .where(eq(siteSettings.key, PANEL_HASH_SETTING_KEY));
    if (existing.length > 0) {
      return false;
    }
    await tx
      .insert(siteSettings)
      .values({ key: PANEL_HASH_SETTING_KEY, value: saltedHash })
      .onConflictDoNothing();
    await tx
      .insert(siteSettings)
      .values({ key: PANEL_PASSWORD_UPDATED_AT_KEY, value: nowIso })
      .onConflictDoUpdate({
        target: siteSettings.key,
        set: { value: nowIso },
      });
    return true;
  });

  if (!inserted) {
    return {
      ok: false,
      status: 409,
      error: 'A senha inicial de acesso já foi definida anteriormente.',
    };
  }

  return { ok: true };
}

export async function setAdminPanelPassword(
  password: string
): Promise<{ ok: true; updatedAt: string } | { ok: false; error: string }> {
  const trimmed = password.trim();
  if (trimmed.length < 6 || trimmed.length > 128) {
    return { ok: false, error: 'A senha do painel deve ter entre 6 e 128 caracteres.' };
  }
  await ensureDatabaseSeeded();
  const saltedHash = hashPassword(trimmed);
  const nowIso = new Date().toISOString();
  await Promise.all([
    upsertSettingValue(PANEL_HASH_SETTING_KEY, saltedHash),
    upsertSettingValue(PANEL_PASSWORD_UPDATED_AT_KEY, nowIso),
  ]);
  await revokeAllPanelSessions();
  return { ok: true, updatedAt: nowIso };
}

export async function clearAdminPanelPassword(): Promise<{ ok: true }> {
  await ensureDatabaseSeeded();
  await db.delete(siteSettings).where(eq(siteSettings.key, PANEL_HASH_SETTING_KEY));
  await db.delete(siteSettings).where(eq(siteSettings.key, PANEL_PASSWORD_UPDATED_AT_KEY));
  await revokeAllPanelSessions();
  return { ok: true };
}

export function issuePanelToken(): string {
  const now = Date.now();
  const payloadObj = {
    scope: 'panel_access',
    ver: cachedSessionVersion,
    iat: now,
    exp: now + PANEL_TOKEN_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

export function verifyPanelToken(rawToken?: string | null): boolean {
  if (!rawToken || typeof rawToken !== 'string') return false;
  const parts = rawToken.trim().split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return false;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest();

  let actualSig: Buffer;
  try {
    actualSig = Buffer.from(sigB64, 'base64url');
  } catch {
    return false;
  }

  if (actualSig.length !== expectedSig.length || !crypto.timingSafeEqual(actualSig, expectedSig)) {
    return false;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      scope?: unknown;
      ver?: unknown;
      exp?: unknown;
    };
    if (decoded.scope !== 'panel_access') return false;
    if (typeof decoded.exp !== 'number' || decoded.exp <= Date.now()) return false;
    if (typeof decoded.ver === 'number' && decoded.ver !== cachedSessionVersion) return false;
    return true;
  } catch {
    return false;
  }
}

export function issueAdminPasswordToken(): string {
  const now = Date.now();
  const payloadObj = {
    scope: 'admin_access',
    ver: cachedSessionVersion,
    iat: now,
    exp: now + ADMIN_TOKEN_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

export function verifyAdminPasswordToken(rawToken?: string | null): boolean {
  if (!rawToken || typeof rawToken !== 'string') return false;
  const parts = rawToken.trim().split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return false;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest();

  let actualSig: Buffer;
  try {
    actualSig = Buffer.from(sigB64, 'base64url');
  } catch {
    return false;
  }

  if (actualSig.length !== expectedSig.length || !crypto.timingSafeEqual(actualSig, expectedSig)) {
    return false;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      scope?: unknown;
      ver?: unknown;
      exp?: unknown;
    };
    if (decoded.scope !== 'admin_access') return false;
    if (typeof decoded.exp !== 'number' || decoded.exp <= Date.now()) return false;
    if (typeof decoded.ver === 'number' && decoded.ver !== cachedSessionVersion) return false;
    return true;
  } catch {
    return false;
  }
}

export function parseCookieHeader(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

export function extractBearerFromRequest(req: Request): string {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return '';
  return authHeader.slice('Bearer '.length).trim();
}

export function extractPanelCookieFromRequest(req: Request): string {
  const cookies = parseCookieHeader(req.headers.cookie);
  return (cookies[PANEL_SESSION_COOKIE_NAME] || '').trim();
}

export function extractPanelTokenFromRequest(req: Request): string {
  return extractBearerFromRequest(req) || extractPanelCookieFromRequest(req);
}

export function setPanelSessionCookie(res: Response, token: string): void {
  const maxAgeSec = Math.floor(PANEL_TOKEN_TTL_MS / 1000);
  res.setHeader(
    'Set-Cookie',
    `${PANEL_SESSION_COOKIE_NAME}=${encodeURIComponent(
      token
    )}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function clearPanelSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${PANEL_SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function extractAdminCookieFromRequest(req: Request): string {
  const cookies = parseCookieHeader(req.headers.cookie);
  return (cookies[ADMIN_SESSION_COOKIE_NAME] || '').trim();
}

export function setAdminSessionCookie(res: Response, token: string): void {
  const maxAgeSec = Math.floor(ADMIN_TOKEN_TTL_MS / 1000);
  res.setHeader(
    'Set-Cookie',
    `${ADMIN_SESSION_COOKIE_NAME}=${encodeURIComponent(
      token
    )}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function clearAdminSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${ADMIN_SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export async function ensurePanelSessionVersionLoaded(): Promise<number> {
  return getCurrentSessionVersion();
}

export function isSameOriginOrCustomHeader(req: Request): boolean {
  const requestedWith = req.headers['x-requested-with'];
  if (typeof requestedWith === 'string' && requestedWith.trim().toLowerCase() === 'xmlhttprequest') {
    return true;
  }
  const forwardedHost =
    typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : '';
  const expectedHost = forwardedHost || (typeof req.headers.host === 'string' ? req.headers.host.trim() : '');
  if (!expectedHost) return false;

  const originOrReferer =
    (typeof req.headers.origin === 'string' && req.headers.origin.trim()) ||
    (typeof req.headers.referer === 'string' && req.headers.referer.trim()) ||
    '';
  if (!originOrReferer) return false;

  try {
    const parsed = new URL(originOrReferer);
    return parsed.host.toLowerCase() === expectedHost.toLowerCase();
  } catch {
    return false;
  }
}

export async function requirePanelAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  await getCurrentSessionVersion();
  const lockEnabled = await isPanelLockEnabled();
  if (!lockEnabled) {
    next();
    return;
  }

  const bearerToken = extractBearerFromRequest(req);
  if (bearerToken && verifyPanelToken(bearerToken)) {
    next();
    return;
  }

  const cookieToken = extractPanelCookieFromRequest(req);
  if (cookieToken && verifyPanelToken(cookieToken)) {
    const method = req.method.toUpperCase();
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && !isSameOriginOrCustomHeader(req)) {
      res.setHeader('Cache-Control', 'no-store');
      res.status(403).json({
        code: 'CSRF_CHECK_FAILED',
        error: 'Origem da requisição não autorizada.',
      });
      return;
    }
    next();
    return;
  }

  res.setHeader('Cache-Control', 'no-store');
  res.status(401).json({
    code: 'PANEL_AUTH_REQUIRED',
    error: 'Acesso bloqueado. Digite a senha do painel para continuar.',
  });
}
