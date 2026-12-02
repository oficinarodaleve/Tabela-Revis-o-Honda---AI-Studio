// Token assinado pelo servidor mantido estritamente em memória JS (nunca em localStorage/sessionStorage)
let inMemoryPanelToken = '';

export function getPanelToken(): string {
  return inMemoryPanelToken;
}

export function setPanelToken(token: string): void {
  inMemoryPanelToken = token.trim();
}

export function clearPanelToken(): void {
  inMemoryPanelToken = '';
}

export interface PanelStatusResponse {
  configured: boolean;
  unlocked: boolean;
}

export async function fetchPanelStatus(): Promise<PanelStatusResponse> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (inMemoryPanelToken) {
    headers.Authorization = `Bearer ${inMemoryPanelToken}`;
  }
  const res = await fetch('/api/panel/status', { headers });
  if (!res.ok) {
    throw new Error('Não foi possível verificar o bloqueio de acesso do painel.');
  }
  return (await res.json()) as PanelStatusResponse;
}

export async function unlockPanelWithPassword(password: string): Promise<{
  ok: boolean;
  token?: string;
  needsSetup?: boolean;
  error?: string;
}> {
  const res = await fetch('/api/panel/unlock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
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
  return { ok: true, token: data.token };
}

export async function claimInitialPanelPassword(password: string): Promise<{
  ok: boolean;
  token?: string;
  error?: string;
}> {
  const res = await fetch('/api/panel/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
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
  return { ok: true, token: data.token };
}
