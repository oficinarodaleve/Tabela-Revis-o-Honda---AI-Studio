// Token assinado pelo servidor mantido estritamente em memória JS (nunca em localStorage/sessionStorage).
// Persistência entre recarregamentos é garantida pelo cookie HttpOnly emitido pelo servidor;
// localStorage guarda apenas um marcador booleano não-sensível de UI.
let inMemoryPanelToken = '';

const PANEL_UNLOCKED_HINT_KEY = 'rodaleve_panel_unlocked_hint';

export function hasPanelUnlockedHint(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage?.getItem(PANEL_UNLOCKED_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setPanelUnlockedHint(unlocked: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (unlocked) {
      window.localStorage?.setItem(PANEL_UNLOCKED_HINT_KEY, '1');
    } else {
      window.localStorage?.removeItem(PANEL_UNLOCKED_HINT_KEY);
    }
  } catch {
    // Ignora bloqueio de storage
  }
}

export function getPanelToken(): string {
  return inMemoryPanelToken;
}

export function setPanelToken(token: string): void {
  inMemoryPanelToken = token.trim();
}

export function clearPanelToken(): void {
  inMemoryPanelToken = '';
  setPanelUnlockedHint(false);
}

import type { PublicPanelSeoConfig } from '../types';

export interface PanelStatusResponse {
  configured: boolean;
  unlocked: boolean;
  lockEnabled?: boolean;
  panelModules?: PublicPanelSeoConfig;
  token?: string;
}

export async function fetchPanelStatus(): Promise<PanelStatusResponse> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (inMemoryPanelToken) {
    headers.Authorization = `Bearer ${inMemoryPanelToken}`;
  }
  const res = await fetch('/api/panel/status', {
    headers,
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error('Não foi possível verificar o bloqueio de acesso do painel.');
  }
  const data = (await res.json()) as PanelStatusResponse;
  if (data.unlocked) {
    if (data.token) {
      setPanelToken(data.token);
    }
    setPanelUnlockedHint(true);
  } else {
    clearPanelToken();
  }
  return data;
}

export async function unlockPanelWithPassword(password: string): Promise<{
  ok: boolean;
  token?: string;
  needsSetup?: boolean;
  error?: string;
}> {
  const res = await fetch('/api/panel/unlock', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    credentials: 'include',
    body: JSON.stringify({ password }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    token?: string;
    code?: string;
    error?: string;
  };
  if (!res.ok || !data.token) {
    return {
      ok: false,
      needsSetup: data.code === 'PANEL_PASSWORD_UNSET',
      error: data.error || 'Senha incorreta. Tente novamente.',
    };
  }
  setPanelToken(data.token);
  setPanelUnlockedHint(true);
  return { ok: true, token: data.token };
}

export async function claimInitialPanelPassword(password: string): Promise<{
  ok: boolean;
  token?: string;
  error?: string;
}> {
  const res = await fetch('/api/panel/claim', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    credentials: 'include',
    body: JSON.stringify({ password }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    token?: string;
    error?: string;
  };
  if (!res.ok || !data.token) {
    return {
      ok: false,
      error: data.error || 'Não foi possível definir a senha inicial.',
    };
  }
  setPanelToken(data.token);
  setPanelUnlockedHint(true);
  return { ok: true, token: data.token };
}

export async function logoutPanelSession(): Promise<void> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (inMemoryPanelToken) {
    headers.Authorization = `Bearer ${inMemoryPanelToken}`;
  }
  try {
    await fetch('/api/panel/logout', {
      method: 'POST',
      headers,
      credentials: 'include',
    });
  } catch {
    // Limpa estado local mesmo em falha de rede durante saída explícita
  } finally {
    clearPanelToken();
  }
}
