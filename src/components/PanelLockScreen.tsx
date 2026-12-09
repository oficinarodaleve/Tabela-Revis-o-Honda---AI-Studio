import React, { useEffect, useMemo, useState } from "react";
import { Lock } from "lucide-react";
import {
  claimInitialPanelPassword,
  fetchPanelStatus,
  unlockPanelWithPassword,
} from "../utils/panelAuth";
import type { PanelPageSeoConfig } from "../types";

export interface PanelLockScreenProps {
  title: string;
  logoUrl?: string;
  seoConfig?: PanelPageSeoConfig | null;
  onUnlocked: () => void;
}

const DEFAULT_RODALEVE_LOGO_SRC = "/rodaleve-gestor-logo.svg";

function resolveSafeLogoSrc(rawUrl?: string): string {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return DEFAULT_RODALEVE_LOGO_SRC;
  if (trimmed.startsWith("/") || trimmed.startsWith("data:image/")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    // Fallback para logo padrão
  }
  return DEFAULT_RODALEVE_LOGO_SRC;
}

function RodaleveBrandFallback() {
  return (
    <div className="flex items-center justify-center gap-2.5 select-none">
      <div
        aria-hidden="true"
        className="h-10 w-10 rounded-lg bg-[#C8102E] flex items-center justify-center shrink-0"
      >
        <span className="text-white font-black text-xl leading-none tracking-tight">R</span>
      </div>
      <div className="flex flex-col text-left leading-none">
        <span className="text-2xl font-black tracking-tight text-[#dc2626]">RODALEVE</span>
        <span className="text-[9px] font-bold uppercase tracking-widest text-slate-400 mt-1">
          ESPECIALISTA EM CONSÓRCIO
        </span>
      </div>
    </div>
  );
}

export function PanelLockScreen({ title, logoUrl, seoConfig, onUnlocked }: PanelLockScreenProps) {
  const [checking, setChecking] = useState(true);
  const [isSetupMode, setIsSetupMode] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);

  const resolvedLogoSrc = useMemo(() => resolveSafeLogoSrc(logoUrl), [logoUrl]);

  useEffect(() => {
    setLogoFailed(false);
  }, [resolvedLogoSrc]);

  useEffect(() => {
    let active = true;
    document.title = seoConfig?.meta_title?.trim() || `${title} | Rodaleve`;

    const check = async () => {
      try {
        const status = await fetchPanelStatus();
        if (!active) return;
        if (status.unlocked) {
          onUnlocked();
          return;
        }
        setIsSetupMode(!status.configured);
      } catch {
        if (!active) return;
        setIsSetupMode(false);
      } finally {
        if (active) setChecking(false);
      }
    };

    void check();
    return () => {
      active = false;
    };
  }, [onUnlocked, seoConfig?.meta_title, title]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (!password) {
      setErrorMessage("Digite sua senha de acesso.");
      return;
    }

    if (isSetupMode) {
      if (password.trim().length < 6) {
        setErrorMessage("A senha inicial deve ter pelo menos 6 caracteres.");
        return;
      }
      if (password !== confirmPassword) {
        setErrorMessage("As senhas digitadas não coincidem.");
        return;
      }
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      if (isSetupMode) {
        const res = await claimInitialPanelPassword(password);
        if (!res.ok) {
          setErrorMessage(res.error || "Não foi possível definir a senha inicial.");
          return;
        }
        onUnlocked();
        return;
      }

      const res = await unlockPanelWithPassword(password);
      if (!res.ok) {
        if (res.needsSetup) {
          setIsSetupMode(true);
          setErrorMessage("Defina a senha inicial de acesso para continuar.");
          return;
        }
        setErrorMessage(res.error || "Senha incorreta. Tente novamente.");
        return;
      }
      onUnlocked();
    } catch {
      setErrorMessage("Erro de comunicação ao validar a senha. Tente novamente.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f3f4f6] flex items-center justify-center px-4 py-10 font-sans antialiased">
      <div className="w-full max-w-[400px] bg-white border border-slate-200 rounded-xl shadow-sm px-8 py-9">
        <div className="flex flex-col items-center text-center">
          <div className="mb-5 flex flex-col items-center">
            {resolvedLogoSrc && !logoFailed ? (
              <img
                src={resolvedLogoSrc}
                alt="Rodaleve"
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                className="h-11 w-auto max-w-[200px] object-contain select-none"
              />
            ) : (
              <RodaleveBrandFallback />
            )}
            <span className="text-[9px] font-bold uppercase tracking-widest text-slate-400 mt-1.5">
              ESPECIALISTA EM CONSÓRCIO
            </span>
          </div>

          <h1 className="text-xl font-bold tracking-tight text-slate-900">{title}</h1>
          <p className="text-sm text-slate-500 mt-1.5">
            {checking
              ? "Verificando acesso..."
              : isSetupMode
                ? "Defina a senha inicial de acesso"
                : "Digite sua senha de acesso"}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-3.5" noValidate>
          <div className="relative">
            <Lock
              aria-hidden="true"
              className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="password"
              name="panel_password"
              autoComplete={isSetupMode ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="Senha"
              aria-label="Senha"
              disabled={checking || submitting}
              autoFocus
              className="w-full h-11 rounded-lg border border-slate-300 bg-white pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200 transition disabled:bg-slate-50"
            />
          </div>

          {isSetupMode && (
            <div className="relative">
              <Lock
                aria-hidden="true"
                className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              />
              <input
                type="password"
                name="panel_password_confirm"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="Confirmar senha"
                aria-label="Confirmar senha"
                disabled={checking || submitting}
                className="w-full h-11 rounded-lg border border-slate-300 bg-white pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-500 focus:ring-2 focus:ring-slate-200 transition disabled:bg-slate-50"
              />
            </div>
          )}

          {errorMessage && (
            <p role="alert" className="text-xs font-medium text-red-600 px-0.5">
              {errorMessage}
            </p>
          )}

          <button
            type="submit"
            disabled={checking || submitting}
            className="w-full h-11 rounded-lg bg-[#dc2626] hover:bg-[#b91c1c] disabled:opacity-60 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            {submitting
              ? "Validando..."
              : isSetupMode
                ? "Definir senha e entrar"
                : "Entrar"}
          </button>
        </form>
      </div>
    </div>
  );
}

export default PanelLockScreen;
