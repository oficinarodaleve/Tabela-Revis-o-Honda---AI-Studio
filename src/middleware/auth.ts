import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { findAuthorizedAdminByEmail, getOrCreateUser } from '../db/repository.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  ensurePanelSessionVersionLoaded,
  extractAdminCookieFromRequest,
  extractBearerFromRequest,
  isSameOriginOrCustomHeader,
  verifyAdminPasswordToken,
} from '../server/panelAuth.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  adminAuthMethod?: 'firebase' | 'password';
  adminUser?: {
    id: number;
    email: string;
    name: string;
    role: string;
  };
}

function drainIncomingBody(req: AuthRequest) {
  if (req.readable && !req.readableEnded) {
    req.resume();
  }
}

const PASSWORD_ADMIN_USER = {
  id: 1,
  email: 'gestor@rodaleve.com.br',
  name: 'Gestor Rodaleve',
  role: 'admin',
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  await ensurePanelSessionVersionLoaded();

  const bearerToken = extractBearerFromRequest(req);
  if (bearerToken && verifyAdminPasswordToken(bearerToken)) {
    req.adminAuthMethod = 'password';
    req.adminUser = { ...PASSWORD_ADMIN_USER };
    next();
    return;
  }

  if (!bearerToken) {
    const cookieToken = extractAdminCookieFromRequest(req);
    if (cookieToken && verifyAdminPasswordToken(cookieToken)) {
      const method = req.method.toUpperCase();
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && !isSameOriginOrCustomHeader(req)) {
        drainIncomingBody(req);
        res.status(403).json({
          code: 'CSRF_CHECK_FAILED',
          error: 'Origem da requisição não autorizada.',
        });
        return;
      }
      req.adminAuthMethod = 'password';
      req.adminUser = { ...PASSWORD_ADMIN_USER };
      next();
      return;
    }

    drainIncomingBody(req);
    res.status(401).json({ error: 'Não autorizado. Faça login para continuar.' });
    return;
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(bearerToken);
    req.user = decodedToken;

    const email = (decodedToken.email || '').trim().toLowerCase();
    const displayName = typeof decodedToken.name === 'string' ? decodedToken.name : '';

    await getOrCreateUser(decodedToken.uid, email, displayName);

    const adminRecord = await findAuthorizedAdminByEmail(email);
    if (!adminRecord) {
      drainIncomingBody(req);
      res.status(403).json({
        error: 'Acesso restrito: este e-mail Google não possui permissão administrativa.',
      });
      return;
    }

    req.adminAuthMethod = 'firebase';
    req.adminUser = {
      id: adminRecord.id,
      email: adminRecord.email,
      name: displayName || adminRecord.name,
      role: adminRecord.role,
    };

    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    drainIncomingBody(req);
    res.status(401).json({ error: 'Sessão expirada ou inválida. Entre novamente com Google ou senha.' });
  }
};
