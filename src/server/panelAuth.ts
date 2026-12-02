import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { ensureDatabaseSeeded, getSettingValue, hashPassword } from '../db/repository.ts';
import { siteSettings } from '../db/schema.ts';

const PANEL_HASH_SETTING_KEY = 'panel_access_password_hash';
const PANEL_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

// Chave de assinatura HMAC mantida exclusivamente em memória (ou PANEL_SESSION_SECRET do ambiente)
const EPHEMERAL_SIGNING_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const envSecret = process.env.PANEL_SESSION_SECRET?.trim();
  return envSecret || EPHEMERAL_SIGNING_SECRET;
}

function getEnvPanelPassword(): string {
  return (process.env.PANEL_ACCESS_PASSWORD || '').trim();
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

export async function isPanelPasswordConfigured(): Promise<boolean> {
  if (getEnvPanelPassword()) {
    return true;
  }
  const storedHash = await getSettingValue(PANEL_HASH_SETTING_KEY);
  return Boolean(storedHash && storedHash.includes(':'));
}

export async function verifyPanelPassword(candidate: string): Promise<boolean> {
  const envPass = getEnvPanelPassword();
  if (envPass) {
    return constantTimeCompareStrings(candidate, envPass);
  }
  const storedHash = await getSettingValue(PANEL_HASH_SETTING_KEY);
  if (!storedHash) return false;
  return verifyScryptHash(candidate, storedHash);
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

export function issuePanelToken(): string {
  const now = Date.now();
  const payloadObj = {
    scope: 'panel_access',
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
      exp?: unknown;
    };
    if (decoded.scope !== 'panel_access') return false;
    if (typeof decoded.exp !== 'number' || decoded.exp <= Date.now()) return false;
    return true;
  } catch {
    return false;
  }
}

export function extractBearerFromRequest(req: Request): string {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return '';
  return authHeader.slice('Bearer '.length).trim();
}

export function requirePanelAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerFromRequest(req);
  if (!verifyPanelToken(token)) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(401).json({
      code: 'PANEL_AUTH_REQUIRED',
      error: 'Acesso bloqueado. Digite a senha do painel para continuar.',
    });
    return;
  }
  next();
}
