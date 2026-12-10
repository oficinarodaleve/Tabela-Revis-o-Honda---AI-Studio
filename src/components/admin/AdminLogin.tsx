import React, { useEffect, useState } from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { ArrowLeft, Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { auth, googleAuthProvider } from '../../lib/firebase';
import { AdminUser } from '../../types';
import { adminFetch, clearAdminToken, setAdminToken } from '../../utils/adminAuth';

interface AdminLoginProps {
  onSuccess: (user: AdminUser) => void | Promise<void>;
  onBackToSite: () => void;
}

export function AdminLogin({ onSuccess, onBackToSite }: AdminLoginProps) {
  const [loadingGoogle, setLoadingGoogle] = useState(false);
  const [loadingPassword, setLoadingPassword] = useState(false);
  const [checkingPasswordStatus, setCheckingPasswordStatus] = useState(true);
  const [passwordConfigured, setPasswordConfigured] = useState(true);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetch('/api/auth/password-status', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { configured: true }))
      .then((data: { configured?: boolean }) => {
        if (!active) return;
        setPasswordConfigured(data.configured !== false);
      })
      .catch(() => {
        if (active) setPasswordConfigured(true);
      })
      .finally(() => {
        if (active) setCheckingPasswordStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmed = password.trim();
    if (!passwordConfigured) {
      if (trimmed.length < 6) {
        setError('Defina uma senha única com pelo menos 6 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        setError('A confirmação da senha não coincide.');
        return;
      }
    } else if (!trimmed) {
      setError('Digite a senha de acesso.');
      return;
    }

    setLoadingPassword(true);
    try {
      const endpoint = passwordConfigured ? '/api/auth/password-login' : '/api/auth/password-claim';
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ password }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        token?: string;
        user?: AdminUser;
        code?: string;
        error?: string;
      };

      if (!res.ok || !data.user) {
        if (data.code === 'PASSWORD_UNSET') {
          setPasswordConfigured(false);
        }
        setError(data.error || 'Não foi possível autenticar com a senha informada.');
        return;
      }

      if (data.token) {
        setAdminToken(data.token);
      }
      try {
        window.localStorage?.setItem('rodaleve_admin_hint', '1');
      } catch {
        // Ignore storage errors
      }
      await onSuccess(data.user);
    } catch {
      setError('Erro de conexão ao validar senha. Tente novamente.');
    } finally {
      setLoadingPassword(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLoadingGoogle(true);
    setError(null);
    try {
      const credential = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await credential.user.getIdToken();
      setAdminToken(idToken);

      const res = await adminFetch('/api/auth/me');
      const data = (await res.json().catch(() => ({}))) as {
        user?: AdminUser;
        error?: string;
      };

      if (!res.ok || !data.user) {
        clearAdminToken();
        try {
          window.localStorage?.removeItem('rodaleve_admin_hint');
        } catch {
          // Ignore storage errors
        }
        await signOut(auth).catch(() => {});
        setError(
          data.error ||
            'Esta conta Google não possui permissão de acesso ao painel administrativo.'
        );
        return;
      }

      try {
        window.localStorage?.setItem('rodaleve_admin_hint', '1');
      } catch {
        // Ignore storage errors
      }
      await onSuccess(data.user);
    } catch (err) {
      clearAdminToken();
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';

      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError('Login cancelado. Selecione sua conta Google autorizada para continuar.');
      } else if (code === 'auth/popup-blocked') {
        setError(
          'O navegador bloqueou a janela de login do Google. Permita pop-ups para este site e tente novamente.'
        );
      } else {
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Erro ao autenticar com o Google. Tente novamente.'
        );
      }
    } finally {
      setLoadingGoogle(false);
    }
  };

  const busy = loadingGoogle || loadingPassword;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-surface px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 shadow-sm">
        <div className="text-center">
          <p className="font-display text-2xl font-extrabold uppercase tracking-tight">
            <span className="text-ink">RODALEVE </span>
            <span className="text-brand-text">GESTOR</span>
          </p>
          <p className="mt-1.5 text-sm text-ink-muted">
            Acesso restrito a administradores autorizados
          </p>
        </div>

        <div className="mt-6 space-y-5">
          {error && (
            <div className="rounded-xl border border-brand/30 bg-brand-soft px-3.5 py-2.5 text-xs font-medium text-brand-text">
              {error}
            </div>
          )}

          {/* Opção 1: Entrar com a Senha Única (mesma senha do BOX e Relatório) */}
          <form onSubmit={(e) => void handlePasswordSubmit(e)} className="space-y-3">
            <div className="rounded-xl border border-border bg-surface-neutral p-3.5 text-xs leading-relaxed text-ink-muted">
              <div className="flex items-start gap-2.5">
                <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-brand-text" />
                <div>
                  <p className="font-bold text-ink">
                    {passwordConfigured
                      ? 'Entrar com Senha Única'
                      : 'Definir Senha Única (1º acesso)'}
                  </p>
                  <p className="mt-0.5">
                    {passwordConfigured
                      ? 'Utilize a mesma senha compartilhada dos painéis BOX e Relatório.'
                      : 'Defina a senha que será usada igualmente no Gestor, no BOX (/box) e no Relatório (/relatorio).'}
                  </p>
                </div>
              </div>
            </div>

            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={passwordConfigured ? 'current-password' : 'new-password'}
                disabled={busy || checkingPasswordStatus}
                placeholder={
                  passwordConfigured ? 'Digite a senha única' : 'Nova senha única (mín. 6 caracteres)'
                }
                className="w-full rounded-xl border border-border bg-surface py-2.5 pl-9 pr-10 text-sm text-ink placeholder:text-ink-muted/70 focus:border-brand focus:outline-none disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label="Mostrar ou ocultar senha"
                className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-ink-muted hover:text-ink"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            {!passwordConfigured && (
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                disabled={busy}
                placeholder="Confirmar nova senha única"
                className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted/70 focus:border-brand focus:outline-none disabled:opacity-60"
              />
            )}

            <button
              type="submit"
              disabled={busy || checkingPasswordStatus}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-on-brand transition-colors hover:bg-brand-hover disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" />
              {loadingPassword
                ? 'Entrando...'
                : passwordConfigured
                  ? 'Entrar com Senha'
                  : 'Definir Senha e Entrar'}
            </button>
          </form>

          <div className="relative flex items-center py-0.5">
            <div className="grow border-t border-border" />
            <span className="mx-3 shrink-0 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
              ou
            </span>
            <div className="grow border-t border-border" />
          </div>

          {/* Opção 2: Entrar com Google */}
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              disabled={busy}
              className="flex w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-bold text-ink transition-colors hover:border-brand/50 hover:bg-surface-neutral disabled:opacity-60"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
                />
              </svg>
              {loadingGoogle ? 'Autenticando...' : 'Entrar com Google'}
            </button>
            <p className="flex items-center justify-center gap-1.5 text-center text-[11px] text-ink-muted">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-brand-text" />
              Apenas contas Google autorizadas ou a senha única definida no Gestor.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onBackToSite}
          className="mt-5 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar para o site público
        </button>
      </div>
    </div>
  );
}
