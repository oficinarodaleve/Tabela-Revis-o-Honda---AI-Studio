import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  Monitor,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  XCircle,
} from 'lucide-react';
import type {
  BoxModuleConfig,
  PanelHttpMethod,
  PanelModulesAdminConfig,
  PanelPageSeoConfig,
  PanelRobotsPolicy,
  RelatorioModuleConfig,
} from '../../types';
import { adminFetch, setAdminToken } from '../../utils/adminAuth';
import {
  DEFAULT_BOX_CONSULTORES_BODY_TEMPLATE,
  DEFAULT_BOX_GRID_BODY_TEMPLATE,
  DEFAULT_BOX_MODULE_CONFIG,
  DEFAULT_BOX_OS_DETAIL_BODY_TEMPLATE,
  DEFAULT_BOX_SEO_CONFIG,
  DEFAULT_RELATORIO_BODY_TEMPLATE,
  DEFAULT_RELATORIO_MODULE_CONFIG,
  DEFAULT_RELATORIO_SEO_CONFIG,
} from '../../utils/panelModuleConfig';

type SubTab = 'box' | 'relatorio' | 'acesso' | 'seo';

interface EndpointTestResult {
  ok: boolean;
  status?: number;
  latencyMs?: number;
  method?: string;
  url?: string;
  contentType?: string;
  recordCount?: number | null;
  preview?: string;
  message: string;
}

interface TabBoxRelatorioProps {
  initialConfig?: PanelModulesAdminConfig | null;
  onSaved: () => Promise<void>;
  onNavigate: (path: string) => void;
  onToast: (type: 'success' | 'error', msg: string) => void;
  autoSaveEnabled?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onAutoSaveStart?: () => void;
  onAutoSaveComplete?: () => void;
  onAutoSaveError?: (msg?: string) => void;
}

const FALLBACK_ADMIN_CONFIG: PanelModulesAdminConfig = {
  access: {
    lock_enabled: true,
    box_title: 'Painel BOX',
    relatorio_title: 'Painel de Relatório',
    password_configured: false,
    has_db_password: false,
    env_password_override: false,
    password_updated_at: '',
  },
  box: { ...DEFAULT_BOX_MODULE_CONFIG },
  relatorio: { ...DEFAULT_RELATORIO_MODULE_CONFIG },
  box_seo: { ...DEFAULT_BOX_SEO_CONFIG },
  relatorio_seo: { ...DEFAULT_RELATORIO_SEO_CONFIG },
  credentials: {
    has_token: false,
    token_masked: '',
    has_cookie: false,
    cookie_masked: '',
    has_username: false,
    username_masked: '',
    has_password: false,
    login_url: '',
    token_source: 'none',
    cookie_source: 'none',
  },
};

function MethodToggle({
  value,
  onChange,
  label,
}: {
  value: PanelHttpMethod;
  onChange: (next: PanelHttpMethod) => void;
  label: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex rounded-xl border border-border bg-surface p-0.5"
    >
      {(['POST', 'GET'] as const).map((m) => {
        const active = value === m;
        return (
          <button
            key={m}
            type="button"
            onClick={() => onChange(m)}
            className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold tracking-wide transition-all ${
              active
                ? 'bg-brand text-on-brand shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            {m}
          </button>
        );
      })}
    </div>
  );
}

function tryPrettyJson(raw: string): { ok: true; text: string } | { ok: false } {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, text: '{}' };
  try {
    const parsed = JSON.parse(trimmed);
    return { ok: true, text: JSON.stringify(parsed, null, 2) };
  } catch {
    return { ok: false };
  }
}

function formatCredentialDatePt(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function TabBoxRelatorio({
  initialConfig,
  onSaved,
  onNavigate,
  onToast,
  autoSaveEnabled = true,
  onDirtyChange,
  onAutoSaveStart,
  onAutoSaveComplete,
  onAutoSaveError,
}: TabBoxRelatorioProps) {
  const seed = initialConfig || FALLBACK_ADMIN_CONFIG;

  const [subTab, setSubTab] = useState<SubTab>('box');
  const [loadingRemote, setLoadingRemote] = useState(!initialConfig);

  // Access & Titles
  const [lockEnabled, setLockEnabled] = useState<boolean>(seed.access.lock_enabled);
  const [boxTitle, setBoxTitle] = useState<string>(seed.access.box_title);
  const [relatorioTitle, setRelatorioTitle] = useState<string>(seed.access.relatorio_title);
  const [passwordMeta, setPasswordMeta] = useState(seed.access);

  // BOX config
  const [boxCfg, setBoxCfg] = useState<BoxModuleConfig>(seed.box);

  // Relatorio config
  const [relCfg, setRelCfg] = useState<RelatorioModuleConfig>(seed.relatorio);

  // SEO configs
  const [boxSeo, setBoxSeo] = useState<PanelPageSeoConfig>(seed.box_seo);
  const [relSeo, setRelSeo] = useState<PanelPageSeoConfig>(seed.relatorio_seo);

  // Masked credentials meta + transient input fields
  const [credMeta, setCredMeta] = useState(seed.credentials);
  const [newToken, setNewToken] = useState('');
  const [showNewToken, setShowNewToken] = useState(false);
  const [newCookie, setNewCookie] = useState('');
  const [showNewCookie, setShowNewCookie] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newMwPassword, setNewMwPassword] = useState('');
  const [showNewMwPassword, setShowNewMwPassword] = useState(false);
  const [loginUrl, setLoginUrl] = useState(seed.credentials.login_url || '');

  // Password management state (explicit submit only)
  const [panelNewPassword, setPanelNewPassword] = useState('');
  const [panelConfirmPassword, setPanelConfirmPassword] = useState('');
  const [showPanelPassword, setShowPanelPassword] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);

  // Save & Test state
  const [saving, setSaving] = useState(false);
  const [testingTarget, setTestingTarget] = useState<
    'box_grid' | 'box_consultores' | 'relatorio' | null
  >(null);
  const [boxTestResult, setBoxTestResult] = useState<EndpointTestResult | null>(null);
  const [relTestResult, setRelTestResult] = useState<EndpointTestResult | null>(null);

  const applyServerConfig = useCallback((cfg: PanelModulesAdminConfig) => {
    setLockEnabled(cfg.access.lock_enabled);
    setBoxTitle(cfg.access.box_title);
    setRelatorioTitle(cfg.access.relatorio_title);
    setPasswordMeta(cfg.access);
    setBoxCfg(cfg.box);
    setRelCfg(cfg.relatorio);
    setBoxSeo(cfg.box_seo);
    setRelSeo(cfg.relatorio_seo);
    setCredMeta(cfg.credentials);
    setLoginUrl(cfg.credentials.login_url || '');
  }, []);

  useEffect(() => {
    if (initialConfig) {
      applyServerConfig(initialConfig);
      setLoadingRemote(false);
      return;
    }
    let active = true;
    void (async () => {
      try {
        const res = await adminFetch('/api/admin/box-relatorio-config');
        if (!res.ok) return;
        const json = (await res.json()) as PanelModulesAdminConfig;
        if (active) applyServerConfig(json);
      } catch {
        // fallback já carregado
      } finally {
        if (active) setLoadingRemote(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [initialConfig, applyServerConfig]);

  const configSnapshot = useMemo(
    () =>
      JSON.stringify({
        lockEnabled,
        boxTitle,
        relatorioTitle,
        boxCfg,
        relCfg,
        boxSeo,
        relSeo,
        loginUrl,
      }),
    [lockEnabled, boxTitle, relatorioTitle, boxCfg, relCfg, boxSeo, relSeo, loginUrl]
  );

  const savedSnapshotRef = useRef<string>(configSnapshot);
  const hydratedRef = useRef(false);

  useEffect(() => {
    if (!hydratedRef.current) {
      hydratedRef.current = true;
      savedSnapshotRef.current = configSnapshot;
      onDirtyChange?.(false);
      return;
    }
    const isDirty =
      configSnapshot !== savedSnapshotRef.current ||
      Boolean(newToken.trim() || newCookie.trim() || newUsername.trim() || newMwPassword.trim());
    onDirtyChange?.(isDirty);
  }, [configSnapshot, newToken, newCookie, newUsername, newMwPassword, onDirtyChange]);

  const persistConfig = useCallback(
    async (options?: { silent?: boolean; clearField?: 'token' | 'cookie' | 'username' | 'password' }) => {
      const isSilent = Boolean(options?.silent);
      if (!isSilent) {
        setSaving(true);
      } else {
        onAutoSaveStart?.();
      }
      try {
        const payload = {
          access: {
            lock_enabled: lockEnabled,
            box_title: boxTitle.trim() || 'Painel BOX',
            relatorio_title: relatorioTitle.trim() || 'Painel de Relatório',
          },
          box: boxCfg,
          relatorio: relCfg,
          box_seo: boxSeo,
          relatorio_seo: relSeo,
          credentials: {
            login_url: loginUrl.trim(),
            ...(newToken.trim() ? { new_token: newToken.trim() } : {}),
            ...(options?.clearField === 'token' ? { clear_token: true } : {}),
            ...(newCookie.trim() ? { new_cookie: newCookie.trim() } : {}),
            ...(options?.clearField === 'cookie' ? { clear_cookie: true } : {}),
            ...(newUsername.trim() ? { new_username: newUsername.trim() } : {}),
            ...(options?.clearField === 'username' ? { clear_username: true } : {}),
            ...(newMwPassword.trim() ? { new_password: newMwPassword.trim() } : {}),
            ...(options?.clearField === 'password' ? { clear_password: true } : {}),
          },
        };

        const res = await adminFetch('/api/admin/box-relatorio-config', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const json = (await res.json()) as { ok?: boolean; error?: string; config?: PanelModulesAdminConfig };
        if (!res.ok || !json.config) {
          throw new Error(json.error || 'Falha ao salvar configurações de BOX e Relatório.');
        }

        applyServerConfig(json.config);
        setNewToken('');
        setNewCookie('');
        setNewUsername('');
        setNewMwPassword('');

        savedSnapshotRef.current = JSON.stringify({
          lockEnabled: json.config.access.lock_enabled,
          boxTitle: json.config.access.box_title,
          relatorioTitle: json.config.access.relatorio_title,
          boxCfg: json.config.box,
          relCfg: json.config.relatorio,
          boxSeo: json.config.box_seo,
          relSeo: json.config.relatorio_seo,
          loginUrl: json.config.credentials.login_url || '',
        });
        onDirtyChange?.(false);
        await onSaved();

        if (isSilent) {
          onAutoSaveComplete?.();
        } else {
          onToast('success', 'Configurações de BOX & Relatório salvas com sucesso!');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erro ao salvar configurações.';
        if (isSilent) {
          onAutoSaveError?.(msg);
        } else {
          onToast('error', msg);
        }
      } finally {
        if (!isSilent) setSaving(false);
      }
    },
    [
      applyServerConfig,
      boxCfg,
      boxSeo,
      boxTitle,
      lockEnabled,
      loginUrl,
      newCookie,
      newMwPassword,
      newToken,
      newUsername,
      onAutoSaveComplete,
      onAutoSaveError,
      onAutoSaveStart,
      onDirtyChange,
      onSaved,
      onToast,
      relCfg,
      relSeo,
      relatorioTitle,
    ]
  );

  // Debounced auto-save for structural fields (excluding half-typed secrets/passwords)
  useEffect(() => {
    if (!autoSaveEnabled) return;
    if (configSnapshot === savedSnapshotRef.current) return;
    const timer = window.setTimeout(() => {
      void persistConfig({ silent: true });
    }, 1100);
    return () => window.clearTimeout(timer);
  }, [autoSaveEnabled, configSnapshot, persistConfig]);

  const handlePasswordAction = async (action: 'set' | 'clear' | 'revoke') => {
    if (action === 'set') {
      if (panelNewPassword.trim().length < 6) {
        onToast('error', 'A senha deve ter pelo menos 6 caracteres.');
        return;
      }
      if (panelNewPassword !== panelConfirmPassword) {
        onToast('error', 'A confirmação da senha não coincide.');
        return;
      }
    }
    setUpdatingPassword(true);
    try {
      const res = await adminFetch('/api/admin/box-relatorio-config/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          ...(action === 'set' ? { new_password: panelNewPassword } : {}),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        message?: string;
        config?: PanelModulesAdminConfig;
        adminToken?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || 'Falha ao atualizar a senha de acesso.');
      }
      if (json.adminToken) {
        setAdminToken(json.adminToken);
      }
      if (json.config) {
        applyServerConfig(json.config);
      }
      setPanelNewPassword('');
      setPanelConfirmPassword('');
      await onSaved();
      onToast('success', json.message || 'Configuração de senha atualizada!');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Erro ao atualizar senha.');
    } finally {
      setUpdatingPassword(false);
    }
  };

  const handleTestEndpoint = async (target: 'box_grid' | 'box_consultores' | 'relatorio') => {
    setTestingTarget(target);
    try {
      const bodyPayload =
        target === 'relatorio'
          ? {
              target,
              url: relCfg.api_url,
              method: relCfg.method,
              headers_json: relCfg.headers_json,
              body_json: relCfg.body_json,
              schema: boxCfg.schema,
              company_id: boxCfg.company_id,
              timeout_ms: relCfg.timeout_ms,
            }
          : target === 'box_consultores'
            ? {
                target,
                url: boxCfg.consultores_url,
                method: boxCfg.consultores_method,
                headers_json: boxCfg.grid_headers_json,
                body_json: boxCfg.consultores_body_json,
                schema: boxCfg.schema,
                company_id: boxCfg.company_id,
                timeout_ms: boxCfg.timeout_ms,
              }
            : {
                target,
                url: boxCfg.grid_url,
                method: boxCfg.grid_method,
                headers_json: boxCfg.grid_headers_json,
                body_json: boxCfg.grid_body_json,
                schema: boxCfg.schema,
                company_id: boxCfg.company_id,
                timeout_ms: boxCfg.timeout_ms,
              };

      const res = await adminFetch('/api/admin/box-relatorio-config/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      const json = (await res.json()) as EndpointTestResult & { error?: string };
      const normalizedResult: EndpointTestResult = {
        ok: Boolean(json.ok),
        status: json.status,
        latencyMs: json.latencyMs,
        method: json.method,
        url: json.url,
        contentType: json.contentType,
        recordCount: json.recordCount,
        preview: json.preview,
        message: json.message || json.error || 'Teste concluído.',
      };
      if (target === 'relatorio') {
        setRelTestResult(normalizedResult);
      } else {
        setBoxTestResult(normalizedResult);
      }
      onToast(
        normalizedResult.ok ? 'success' : 'error',
        normalizedResult.message
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao testar endpoint.';
      const errRes: EndpointTestResult = { ok: false, message: msg };
      if (target === 'relatorio') setRelTestResult(errRes);
      else setBoxTestResult(errRes);
      onToast('error', msg);
    } finally {
      setTestingTarget(null);
    }
  };

  if (loadingRemote) {
    return (
      <div className="glass-card rounded-2xl border p-8 text-center text-sm text-ink-muted">
        Carregando configurações de BOX & Relatório...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho Glass Board + Ações Rápidas */}
      <div className="glass-card flex flex-col justify-between gap-4 rounded-2xl border p-5 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <Monitor className="h-5 w-5 text-brand-text" />
            <h2 className="font-display text-lg font-bold text-ink">
              BOX & Relatório — Endpoints, Acesso & SEO
            </h2>
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            Configure URLs, métodos GET/POST, cabeçalhos e corpos JSON da API, senha de acesso de{' '}
            <code className="rounded bg-surface px-1 py-0.5 font-mono text-[11px] text-ink">
              /box
            </code>{' '}
            e{' '}
            <code className="rounded bg-surface px-1 py-0.5 font-mono text-[11px] text-ink">
              /relatorio
            </code>{' '}
            e metadados de SEO de cada painel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('/box')}
            className="glass-pill inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold text-ink transition-colors hover:border-brand hover:text-brand-text"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Abrir /box
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/relatorio')}
            className="glass-pill inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold text-ink transition-colors hover:border-brand hover:text-brand-text"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Abrir /relatorio
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void persistConfig({ silent: false })}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-on-brand shadow-xs transition-colors hover:bg-brand-hover disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Salvando...' : 'Salvar Alterações'}
          </button>
        </div>
      </div>

      {/* Navegação por Sub-Abas */}
      <div className="glass-card flex flex-wrap items-center gap-2 rounded-2xl border p-2">
        {(
          [
            { id: 'box', label: 'BOX (URL, GET/POST & JSON)', icon: Monitor },
            { id: 'relatorio', label: 'Relatório (URL, GET/POST & JSON)', icon: Sparkles },
            { id: 'acesso', label: 'Acesso, Senha & Credenciais', icon: KeyRound },
            { id: 'seo', label: 'SEO (/box e /relatorio)', icon: Globe },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${
                active
                  ? 'bg-brand text-on-brand shadow-[0_4px_12px_rgba(200,16,46,0.22)]'
                  : 'text-ink-muted hover:bg-surface-neutral hover:text-ink'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* SUB-ABA 1: BOX */}
      {subTab === 'box' && (
        <div className="space-y-5">
          {/* Diagnóstico rápido de autenticação MicroWork na própria aba BOX */}
          <div
            className={`glass-card rounded-2xl border p-4 ${
              !credMeta.has_token || credMeta.token_expired
                ? 'border-amber-500/40 bg-amber-500/10'
                : 'border-emerald-500/30 bg-emerald-500/5'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-2.5">
                {!credMeta.has_token || credMeta.token_expired ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-300" />
                )}
                <div className="min-w-0 text-xs">
                  <p className="font-bold text-ink">
                    {!credMeta.has_token
                      ? 'Token Bearer MicroWork não configurado — o /box não conseguirá puxar as O.S.'
                      : credMeta.token_expired
                        ? `Sessão do Token Bearer expirada${
                            credMeta.token_session_expires_at || credMeta.token_expires_at
                              ? ` em ${formatCredentialDatePt(
                                  credMeta.token_session_expires_at || credMeta.token_expires_at
                                )}`
                              : ''
                          } — o MicroWork pode retornar HTTP 409/401.`
                        : `Token Bearer MicroWork configurado (${credMeta.token_masked})${
                            credMeta.has_cookie ? ' + Cookie ativo' : ' (sem Cookie salvo)'
                          }.`}
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    {!credMeta.has_token || credMeta.token_expired
                      ? 'Cole um novo Token Bearer (ou Token API gerado no MicroWork) em Acesso, Senha & Credenciais. Evite manter o mesmo usuário logado em outra aba para não gerar erro HTTP 409 (Token locked due to concurrent access).'
                      : 'Se o /box acusar HTTP 409 (Token locked due to concurrent access), renove o Token Bearer em Acesso, Senha & Credenciais e evite usar o mesmo login simultaneamente no navegador.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={testingTarget !== null}
                  onClick={() => void handleTestEndpoint('box_grid')}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-bold text-ink hover:border-brand hover:text-brand-text disabled:opacity-50"
                >
                  {testingTarget === 'box_grid' ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5 text-brand-text" />
                  )}
                  Testar Grade BOX
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('acesso')}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-3 py-1.5 text-xs font-bold text-on-brand hover:bg-brand-hover"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Renovar Token / Credenciais
                </button>
              </div>
            </div>
          </div>

          {/* Status & Base Compartilhada */}
          <div className="glass-card rounded-2xl border p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-4">
              <div>
                <h3 className="font-display text-sm font-bold text-ink">
                  Conexão Base do Painel BOX (/box)
                </h3>
                <p className="text-xs text-ink-muted">
                  Defina o servidor base, tenant (x-schema), empresa e tempo limite das consultas ao vivo.
                </p>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-bold text-ink">
                <input
                  type="checkbox"
                  checked={boxCfg.enabled}
                  onChange={(e) => setBoxCfg((p) => ({ ...p, enabled: e.target.checked }))}
                  className="h-4 w-4 accent-[#da251d]"
                />
                Módulo BOX ativo
              </label>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-12">
              <div className="md:col-span-5">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  URL Base do Servidor MicroWork
                </label>
                <input
                  type="url"
                  value={boxCfg.base_url}
                  onChange={(e) => setBoxCfg((p) => ({ ...p, base_url: e.target.value }))}
                  placeholder="https://microworkcloud.com.br"
                  className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  Schema (x-schema)
                </label>
                <input
                  type="text"
                  value={boxCfg.schema}
                  onChange={(e) => setBoxCfg((p) => ({ ...p, schema: e.target.value }))}
                  placeholder="org000485"
                  className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  IdEmpresa
                </label>
                <input
                  type="text"
                  value={boxCfg.company_id}
                  onChange={(e) => setBoxCfg((p) => ({ ...p, company_id: e.target.value }))}
                  placeholder="3"
                  className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs tabular-nums text-ink focus:border-brand focus:outline-none"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  Timeout (ms)
                </label>
                <input
                  type="number"
                  min={3000}
                  max={120000}
                  step={1000}
                  value={boxCfg.timeout_ms}
                  onChange={(e) =>
                    setBoxCfg((p) => ({ ...p, timeout_ms: Number(e.target.value) || 75000 }))
                  }
                  className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs tabular-nums text-ink focus:border-brand focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Endpoint Principal: Grade de OS */}
          <div className="glass-card rounded-2xl border p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-4">
              <div>
                <h3 className="font-display text-sm font-bold text-ink">
                  Endpoint Principal — Grade de O.S. (obtergrid)
                </h3>
                <p className="text-xs text-ink-muted">
                  No modo <strong className="text-ink">POST</strong> o JSON abaixo vai no corpo da requisição; no modo{' '}
                  <strong className="text-ink">GET</strong> as chaves preenchidas são enviadas como parâmetros na URL.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <MethodToggle
                  label="Método HTTP da Grade BOX"
                  value={boxCfg.grid_method}
                  onChange={(m) => setBoxCfg((p) => ({ ...p, grid_method: m }))}
                />
                <button
                  type="button"
                  disabled={testingTarget !== null}
                  onClick={() => void handleTestEndpoint('box_grid')}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-bold text-ink hover:border-brand hover:text-brand-text disabled:opacity-50"
                >
                  {testingTarget === 'box_grid' ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5 text-brand-text" />
                  )}
                  Testar Grade BOX
                </button>
              </div>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  URL Completa da Grade de O.S.
                </label>
                <input
                  type="url"
                  value={boxCfg.grid_url}
                  onChange={(e) => setBoxCfg((p) => ({ ...p, grid_url: e.target.value }))}
                  placeholder="https://microworkcloud.com.br/api/servico/os/grid/obtergrid"
                  className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="lg:col-span-5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      Cabeçalhos Extras (JSON)
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const fmt = tryPrettyJson(boxCfg.grid_headers_json);
                        if (fmt.ok) setBoxCfg((p) => ({ ...p, grid_headers_json: fmt.text }));
                        else onToast('error', 'JSON de cabeçalhos inválido.');
                      }}
                      className="cursor-pointer text-[11px] font-semibold text-brand-text hover:underline"
                    >
                      Formatar JSON
                    </button>
                  </div>
                  <textarea
                    rows={11}
                    value={boxCfg.grid_headers_json}
                    onChange={(e) =>
                      setBoxCfg((p) => ({ ...p, grid_headers_json: e.target.value }))
                    }
                    spellCheck={false}
                    placeholder='{"X-Custom-Header": "valor"}'
                    className="mt-1.5 w-full rounded-xl border border-border bg-surface p-3 font-mono text-[11px] leading-relaxed text-ink focus:border-brand focus:outline-none"
                  />
                  <p className="mt-1.5 text-[11px] text-ink-muted">
                    <code className="font-mono">Authorization</code>, <code className="font-mono">Cookie</code> e{' '}
                    <code className="font-mono">x-schema</code> são injetados automaticamente pelo servidor.
                  </p>
                </div>

                <div className="lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      Template JSON do Corpo / Parâmetros
                    </label>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          const fmt = tryPrettyJson(boxCfg.grid_body_json);
                          if (fmt.ok) setBoxCfg((p) => ({ ...p, grid_body_json: fmt.text }));
                          else onToast('error', 'Sintaxe JSON inválida.');
                        }}
                        className="cursor-pointer text-[11px] font-semibold text-brand-text hover:underline"
                      >
                        Formatar JSON
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setBoxCfg((p) => ({
                            ...p,
                            grid_body_json: DEFAULT_BOX_GRID_BODY_TEMPLATE,
                          }))
                        }
                        className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-ink-muted hover:text-ink"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Restaurar padrão
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={11}
                    value={boxCfg.grid_body_json}
                    onChange={(e) => setBoxCfg((p) => ({ ...p, grid_body_json: e.target.value }))}
                    spellCheck={false}
                    className="mt-1.5 w-full rounded-xl border border-border bg-surface p-3 font-mono text-[11px] leading-relaxed text-ink focus:border-brand focus:outline-none"
                  />
                  <p className="mt-1.5 text-[11px] text-ink-muted">
                    Variáveis dinâmicas:{' '}
                    <code className="font-mono text-ink">{'{{skip}}'}</code>,{' '}
                    <code className="font-mono text-ink">{'{{take}}'}</code>,{' '}
                    <code className="font-mono text-ink">{'{{idEmpresa}}'}</code>,{' '}
                    <code className="font-mono text-ink">{'{{periodoInicial}}'}</code>,{' '}
                    <code className="font-mono text-ink">{'{{periodoFinal}}'}</code>.
                  </p>
                </div>
              </div>

              {boxTestResult && (
                <div
                  className={`rounded-xl border p-3.5 text-xs ${
                    boxTestResult.ok
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                      : 'border-brand/30 bg-brand-soft text-brand-text'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                    <span className="inline-flex items-center gap-1.5">
                      {boxTestResult.ok ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                      ) : (
                        <XCircle className="h-4 w-4 shrink-0" />
                      )}
                      {boxTestResult.message}
                    </span>
                    {typeof boxTestResult.recordCount === 'number' && (
                      <span className="font-mono text-[11px] tabular-nums">
                        {boxTestResult.recordCount} registros detectados
                      </span>
                    )}
                  </div>
                  {boxTestResult.preview && (
                    <pre className="mt-2 max-h-36 overflow-auto rounded-lg border border-border/50 bg-card/80 p-2 font-mono text-[10px] text-ink">
                      {boxTestResult.preview}
                    </pre>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Endpoints Auxiliares: Detalhe OS, Apontamentos e Consultores */}
          <div className="glass-card rounded-2xl border p-5">
            <h3 className="font-display text-sm font-bold text-ink">
              Endpoints Complementares do BOX (Detalhes, Apontamentos e Consultores)
            </h3>
            <p className="mt-1 text-xs text-ink-muted">
              Deixe a URL de Detalhes em branco para usar a descoberta automática padrão da API MicroWork.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-2">
              {/* Detalhes O.S. */}
              <div className="glass-soft space-y-3 rounded-xl border p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink">Detalhes da O.S. (Opcional)</span>
                  <MethodToggle
                    label="Método de Detalhes O.S."
                    value={boxCfg.os_detail_method}
                    onChange={(m) => setBoxCfg((p) => ({ ...p, os_detail_method: m }))}
                  />
                </div>
                <input
                  type="url"
                  value={boxCfg.os_detail_url}
                  onChange={(e) => setBoxCfg((p) => ({ ...p, os_detail_url: e.target.value }))}
                  placeholder="https://microworkcloud.com.br/api/servico/os/obterprincipal/{idOS}"
                  className="w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
                {boxCfg.os_detail_method === 'POST' && (
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-ink-muted">
                        Corpo JSON (POST) — variáveis: {'{{idOS}}'}, {'{{idEmpresa}}'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setBoxCfg((p) => ({
                            ...p,
                            os_detail_body_json: DEFAULT_BOX_OS_DETAIL_BODY_TEMPLATE,
                          }))
                        }
                        className="cursor-pointer text-[11px] font-semibold text-brand-text hover:underline"
                      >
                        Padrão
                      </button>
                    </div>
                    <textarea
                      rows={4}
                      value={boxCfg.os_detail_body_json}
                      onChange={(e) =>
                        setBoxCfg((p) => ({ ...p, os_detail_body_json: e.target.value }))
                      }
                      spellCheck={false}
                      className="mt-1 w-full rounded-xl border border-border bg-surface p-2.5 font-mono text-[11px] text-ink focus:border-brand focus:outline-none"
                    />
                  </div>
                )}

                <div className="border-t border-border/60 pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-ink">Apontamentos dos Mecânicos</span>
                    <MethodToggle
                      label="Método de Apontamentos"
                      value={boxCfg.apontamentos_method}
                      onChange={(m) => setBoxCfg((p) => ({ ...p, apontamentos_method: m }))}
                    />
                  </div>
                  <input
                    type="url"
                    value={boxCfg.apontamentos_url}
                    onChange={(e) =>
                      setBoxCfg((p) => ({ ...p, apontamentos_url: e.target.value }))
                    }
                    placeholder="https://microworkcloud.com.br/api/servico/os/apontamentos/obterapontamentos/{idOS}/{idEmpresa}"
                    className="mt-2 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-ink-muted">
                    Suporta placeholders <code className="font-mono">{'{idOS}'}</code> e{' '}
                    <code className="font-mono">{'{idEmpresa}'}</code>.
                  </p>
                </div>
              </div>

              {/* Consultores */}
              <div className="glass-soft space-y-3 rounded-xl border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink">Lista de Consultores</span>
                  <div className="flex items-center gap-2">
                    <MethodToggle
                      label="Método de Consultores"
                      value={boxCfg.consultores_method}
                      onChange={(m) => setBoxCfg((p) => ({ ...p, consultores_method: m }))}
                    />
                    <button
                      type="button"
                      disabled={testingTarget !== null}
                      onClick={() => void handleTestEndpoint('box_consultores')}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-border bg-card px-2.5 py-1 text-[11px] font-bold text-ink hover:border-brand hover:text-brand-text disabled:opacity-50"
                    >
                      <Play className="h-3 w-3 text-brand-text" />
                      Testar
                    </button>
                  </div>
                </div>
                <input
                  type="url"
                  value={boxCfg.consultores_url}
                  onChange={(e) => setBoxCfg((p) => ({ ...p, consultores_url: e.target.value }))}
                  placeholder="https://microworkcloud.com.br/api/utilitario/pessoa/pesquisarpessoas"
                  className="w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-ink-muted">
                    JSON Consultores — variável: <code className="font-mono">{'{{filtro}}'}</code>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setBoxCfg((p) => ({
                        ...p,
                        consultores_body_json: DEFAULT_BOX_CONSULTORES_BODY_TEMPLATE,
                      }))
                    }
                    className="cursor-pointer text-[11px] font-semibold text-brand-text hover:underline"
                  >
                    Restaurar padrão
                  </button>
                </div>
                <textarea
                  rows={6}
                  value={boxCfg.consultores_body_json}
                  onChange={(e) =>
                    setBoxCfg((p) => ({ ...p, consultores_body_json: e.target.value }))
                  }
                  spellCheck={false}
                  className="w-full rounded-xl border border-border bg-surface p-2.5 font-mono text-[11px] text-ink focus:border-brand focus:outline-none"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-ABA 2: RELATÓRIO */}
      {subTab === 'relatorio' && (
        <div className="space-y-5">
          <div className="glass-card rounded-2xl border p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-4">
              <div>
                <h3 className="font-display text-sm font-bold text-ink">
                  API do Painel de Relatório (/relatorio)
                </h3>
                <p className="text-xs text-ink-muted">
                  Substitui ou complementa a variável <code className="font-mono">MICROWORK_RELATORIO_API_URL</code>.
                  Suporta <strong className="text-ink">POST</strong> (corpo JSON) e{' '}
                  <strong className="text-ink">GET</strong> (parâmetros na query string).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-bold text-ink">
                  <input
                    type="checkbox"
                    checked={relCfg.enabled}
                    onChange={(e) => setRelCfg((p) => ({ ...p, enabled: e.target.checked }))}
                    className="h-4 w-4 accent-[#da251d]"
                  />
                  Relatório ativo
                </label>
                <MethodToggle
                  label="Método HTTP do Relatório"
                  value={relCfg.method}
                  onChange={(m) => setRelCfg((p) => ({ ...p, method: m }))}
                />
                <button
                  type="button"
                  disabled={testingTarget !== null || !relCfg.api_url.trim()}
                  onClick={() => void handleTestEndpoint('relatorio')}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-xs font-bold text-ink hover:border-brand hover:text-brand-text disabled:opacity-50"
                >
                  {testingTarget === 'relatorio' ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5 text-brand-text" />
                  )}
                  Testar Relatório
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-12">
              <div className="md:col-span-9">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  URL Completa da API de Relatório
                </label>
                <input
                  type="url"
                  value={relCfg.api_url}
                  onChange={(e) => setRelCfg((p) => ({ ...p, api_url: e.target.value }))}
                  placeholder="https://microworkcloud.com.br/api/servico/relatorio/..."
                  className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  Timeout (ms)
                </label>
                <input
                  type="number"
                  min={3000}
                  max={120000}
                  step={1000}
                  value={relCfg.timeout_ms}
                  onChange={(e) =>
                    setRelCfg((p) => ({ ...p, timeout_ms: Number(e.target.value) || 30000 }))
                  }
                  className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs tabular-nums text-ink focus:border-brand focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    Cabeçalhos Extras (JSON)
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const fmt = tryPrettyJson(relCfg.headers_json);
                      if (fmt.ok) setRelCfg((p) => ({ ...p, headers_json: fmt.text }));
                      else onToast('error', 'JSON de cabeçalhos inválido.');
                    }}
                    className="cursor-pointer text-[11px] font-semibold text-brand-text hover:underline"
                  >
                    Formatar JSON
                  </button>
                </div>
                <textarea
                  rows={12}
                  value={relCfg.headers_json}
                  onChange={(e) => setRelCfg((p) => ({ ...p, headers_json: e.target.value }))}
                  spellCheck={false}
                  placeholder='{"Accept": "application/json"}'
                  className="mt-1.5 w-full rounded-xl border border-border bg-surface p-3 font-mono text-[11px] leading-relaxed text-ink focus:border-brand focus:outline-none"
                />
              </div>

              <div className="lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    Corpo / Parâmetros JSON do Relatório
                  </label>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        const fmt = tryPrettyJson(relCfg.body_json);
                        if (fmt.ok) setRelCfg((p) => ({ ...p, body_json: fmt.text }));
                        else onToast('error', 'Sintaxe JSON inválida.');
                      }}
                      className="cursor-pointer text-[11px] font-semibold text-brand-text hover:underline"
                    >
                      Formatar JSON
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setRelCfg((p) => ({ ...p, body_json: DEFAULT_RELATORIO_BODY_TEMPLATE }))
                      }
                      className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-ink-muted hover:text-ink"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Restaurar padrão
                    </button>
                  </div>
                </div>
                <textarea
                  rows={12}
                  value={relCfg.body_json}
                  onChange={(e) => setRelCfg((p) => ({ ...p, body_json: e.target.value }))}
                  spellCheck={false}
                  className="mt-1.5 w-full rounded-xl border border-border bg-surface p-3 font-mono text-[11px] leading-relaxed text-ink focus:border-brand focus:outline-none"
                />
                <p className="mt-1.5 text-[11px] leading-relaxed text-ink-muted">
                  Variáveis:{' '}
                  <code className="font-mono text-ink">{'{{mes}}'}</code>,{' '}
                  <code className="font-mono text-ink">{'{{dataInicial}}'}</code>,{' '}
                  <code className="font-mono text-ink">{'{{dataFinal}}'}</code>,{' '}
                  <code className="font-mono text-ink">{'{{consultor}}'}</code>,{' '}
                  <code className="font-mono text-ink">{'{{tecnico}}'}</code>,{' '}
                  <code className="font-mono text-ink">{'{{tipoOs}}'}</code>,{' '}
                  <code className="font-mono text-ink">{'{{idEmpresa}}'}</code>,{' '}
                  <code className="font-mono text-ink">{'{{periodoInicial}}'}</code>,{' '}
                  <code className="font-mono text-ink">{'{{periodoFinal}}'}</code>.
                </p>
              </div>
            </div>

            {relTestResult && (
              <div
                className={`mt-4 rounded-xl border p-3.5 text-xs ${
                  relTestResult.ok
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                    : 'border-brand/30 bg-brand-soft text-brand-text'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                  <span className="inline-flex items-center gap-1.5">
                    {relTestResult.ok ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                    ) : (
                      <XCircle className="h-4 w-4 shrink-0" />
                    )}
                    {relTestResult.message}
                  </span>
                  {typeof relTestResult.recordCount === 'number' && (
                    <span className="font-mono text-[11px] tabular-nums">
                      {relTestResult.recordCount} registros detectados
                    </span>
                  )}
                </div>
                {relTestResult.preview && (
                  <pre className="mt-2 max-h-36 overflow-auto rounded-lg border border-border/50 bg-card/80 p-2 font-mono text-[10px] text-ink">
                    {relTestResult.preview}
                  </pre>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-ABA 3: ACESSO, SENHA & CREDENCIAIS */}
      {subTab === 'acesso' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Controle de Acesso e Senha do Painel */}
          <div className="glass-card space-y-5 rounded-2xl border p-5">
            <div className="flex items-start justify-between gap-3 border-b border-border/70 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  {lockEnabled ? (
                    <Lock className="h-4 w-4 text-brand-text" />
                  ) : (
                    <Unlock className="h-4 w-4 text-ink-muted" />
                  )}
                  <h3 className="font-display text-sm font-bold text-ink">
                    Senha Única de Acesso (Gestor, /box e /relatorio)
                  </h3>
                </div>
                <p className="mt-1 text-xs text-ink-muted">
                  A mesma senha definida aqui libera os painéis <strong className="text-ink">/box</strong> e{' '}
                  <strong className="text-ink">/relatorio</strong> e também permite entrar no{' '}
                  <strong className="text-ink">Gestor (/gestor)</strong> via &ldquo;Entrar com Senha&rdquo;.
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                  passwordMeta.password_configured
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {passwordMeta.password_configured ? 'Senha configurada' : 'Aguardando 1º acesso'}
              </span>
            </div>

            <div className="space-y-4">
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3.5">
                <div>
                  <p className="text-xs font-bold text-ink">Exigir senha ao abrir /box e /relatorio</p>
                  <p className="text-[11px] text-ink-muted">
                    Quando desativado, os painéis abrem diretamente sem tela de bloqueio.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={lockEnabled}
                  onChange={(e) => setLockEnabled(e.target.checked)}
                  className="h-4 w-4 shrink-0 accent-[#da251d]"
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    Título na Tela de Acesso (/box)
                  </label>
                  <input
                    type="text"
                    value={boxTitle}
                    onChange={(e) => setBoxTitle(e.target.value)}
                    placeholder="Painel BOX"
                    className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    Título na Tela de Acesso (/relatorio)
                  </label>
                  <input
                    type="text"
                    value={relatorioTitle}
                    onChange={(e) => setRelatorioTitle(e.target.value)}
                    placeholder="Painel de Relatório"
                    className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              <div className="glass-soft space-y-3 rounded-xl border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink">Definir ou Alterar Senha de Acesso</span>
                  {passwordMeta.password_updated_at && (
                    <span className="text-[11px] tabular-nums text-ink-muted">
                      Atualizada em{' '}
                      {new Date(passwordMeta.password_updated_at).toLocaleString('pt-BR')}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="relative">
                    <input
                      type={showPanelPassword ? 'text' : 'password'}
                      value={panelNewPassword}
                      onChange={(e) => setPanelNewPassword(e.target.value)}
                      autoComplete="new-password"
                      placeholder="Nova senha (mín. 6 caracteres)"
                      className="w-full rounded-xl border border-border bg-card py-2 pl-3 pr-9 text-xs text-ink focus:border-brand focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPanelPassword((v) => !v)}
                      aria-label="Mostrar ou ocultar senha"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-ink-muted hover:text-ink"
                    >
                      {showPanelPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>

                  <input
                    type={showPanelPassword ? 'text' : 'password'}
                    value={panelConfirmPassword}
                    onChange={(e) => setPanelConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    placeholder="Confirmar nova senha"
                    className="w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                  />
                </div>

                {passwordMeta.env_password_override && !passwordMeta.has_db_password && (
                  <p className="text-[11px] text-ink-muted">
                    Atualmente em uso via variável <code className="font-mono">PANEL_ACCESS_PASSWORD</code>.
                    Definir uma senha aqui passa a priorizar a senha cadastrada no Gestor.
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={updatingPassword || !panelNewPassword.trim()}
                    onClick={() => void handlePasswordAction('set')}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-3.5 py-2 text-xs font-bold text-on-brand hover:bg-brand-hover disabled:opacity-50"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    {updatingPassword ? 'Aplicando...' : 'Atualizar Senha'}
                  </button>

                  {passwordMeta.has_db_password && (
                    <button
                      type="button"
                      disabled={updatingPassword}
                      onClick={() => void handlePasswordAction('clear')}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-ink-muted hover:border-brand hover:text-brand-text disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remover Senha do Banco
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={updatingPassword}
                    onClick={() => void handlePasswordAction('revoke')}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-neutral disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Encerrar Sessões Ativas
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Credenciais MicroWork & Auto-Renovação */}
          <div className="glass-card space-y-4 rounded-2xl border p-5">
            <div className="border-b border-border/70 pb-4">
              <h3 className="font-display text-sm font-bold text-ink">
                Credenciais de Autenticação MicroWork (Servidor)
              </h3>
              <p className="mt-1 text-xs text-ink-muted">
                As chaves e cookies ficam criptografados/isolados no servidor e nunca são exibidos no navegador após salvos.
              </p>
            </div>

            <div className="space-y-3.5">
              {/* Token Bearer */}
              <div className="glass-soft rounded-xl border p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    Token Bearer MicroWork
                  </label>
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    {credMeta.has_token ? (
                      credMeta.token_expired ? (
                        <span className="font-mono font-semibold text-amber-700 dark:text-amber-300">
                          Sessão expirada
                          {credMeta.token_session_expires_at || credMeta.token_expires_at
                            ? ` em ${formatCredentialDatePt(
                                credMeta.token_session_expires_at || credMeta.token_expires_at
                              )}`
                            : ''}{' '}
                          ({credMeta.token_masked})
                        </span>
                      ) : (
                        <span className="font-mono text-emerald-700 dark:text-emerald-300">
                          Ativo ({credMeta.token_source === 'gestor' ? 'Gestor' : 'Servidor'} ·{' '}
                          {credMeta.token_masked})
                        </span>
                      )
                    ) : (
                      <span className="text-ink-muted">Não configurado</span>
                    )}
                    {credMeta.has_token && credMeta.token_source === 'gestor' && (
                      <button
                        type="button"
                        onClick={() => void persistConfig({ silent: false, clearField: 'token' })}
                        className="cursor-pointer font-semibold text-brand-text hover:underline"
                      >
                        Limpar
                      </button>
                    )}
                  </div>
                </div>
                <div className="relative mt-2">
                  <input
                    type={showNewToken ? 'text' : 'password'}
                    value={newToken}
                    onChange={(e) => setNewToken(e.target.value)}
                    autoComplete="off"
                    placeholder="Cole o novo Token Bearer para substituir..."
                    className="w-full rounded-xl border border-border bg-card py-2 pl-3 pr-9 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewToken((v) => !v)}
                    aria-label="Mostrar token digitado"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-ink-muted hover:text-ink"
                  >
                    {showNewToken ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              {/* Cookie de Sessão */}
              <div className="glass-soft rounded-xl border p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    Cookie de Sessão (MICROWORK_COOKIE)
                  </label>
                  <div className="flex items-center gap-2 text-[11px]">
                    {credMeta.has_cookie ? (
                      <span className="font-mono text-emerald-700 dark:text-emerald-300">
                        Ativo ({credMeta.cookie_source === 'gestor' ? 'Gestor' : 'Servidor'} ·{' '}
                        {credMeta.cookie_masked})
                      </span>
                    ) : (
                      <span className="text-ink-muted">Não configurado</span>
                    )}
                    {credMeta.has_cookie && credMeta.cookie_source === 'gestor' && (
                      <button
                        type="button"
                        onClick={() => void persistConfig({ silent: false, clearField: 'cookie' })}
                        className="cursor-pointer font-semibold text-brand-text hover:underline"
                      >
                        Limpar
                      </button>
                    )}
                  </div>
                </div>
                <div className="relative mt-2">
                  <input
                    type={showNewCookie ? 'text' : 'password'}
                    value={newCookie}
                    onChange={(e) => setNewCookie(e.target.value)}
                    autoComplete="off"
                    placeholder="Cole o Cookie de sessão (opcional)..."
                    className="w-full rounded-xl border border-border bg-card py-2 pl-3 pr-9 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewCookie((v) => !v)}
                    aria-label="Mostrar cookie digitado"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-ink-muted hover:text-ink"
                  >
                    {showNewCookie ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              {/* Auto-login MicroWork */}
              <div className="glass-soft space-y-2.5 rounded-xl border p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    Renovação Automática (Login MicroWork)
                  </span>
                  {credMeta.has_username && (
                    <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
                      Usuário ativo: {credMeta.username_masked}
                    </span>
                  )}
                </div>
                <input
                  type="url"
                  value={loginUrl}
                  onChange={(e) => setLoginUrl(e.target.value)}
                  placeholder="https://microworkcloud.com.br/api/autenticacao/login (opcional)"
                  className="w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    autoComplete="off"
                    placeholder={credMeta.has_username ? 'Substituir usuário...' : 'Usuário MicroWork'}
                    className="w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                  />
                  <div className="relative">
                    <input
                      type={showNewMwPassword ? 'text' : 'password'}
                      value={newMwPassword}
                      onChange={(e) => setNewMwPassword(e.target.value)}
                      autoComplete="new-password"
                      placeholder={credMeta.has_password ? 'Substituir senha...' : 'Senha MicroWork'}
                      className="w-full rounded-xl border border-border bg-card py-2 pl-3 pr-9 text-xs text-ink focus:border-brand focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewMwPassword((v) => !v)}
                      aria-label="Mostrar senha MicroWork"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer text-ink-muted hover:text-ink"
                    >
                      {showNewMwPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
                {loginUrl.trim() && credMeta.login_url_has_path === false && (
                  <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                    A URL informada aponta apenas para a raiz do site (sem caminho de API de login). Além disso, o portal{' '}
                    <code className="font-mono">login.microworkcloud.com.br</code> utiliza proteção Cloudflare contra login automático pelo servidor — para restaurar o BOX imediatamente, cole um novo{' '}
                    <strong>Token Bearer / Token API</strong> acima.
                  </p>
                )}
                {(!loginUrl.trim() || credMeta.login_url_has_path !== false) && (
                  <p className="text-[11px] text-ink-muted">
                    Observação: o login web do MicroWork (<code className="font-mono">login.microworkcloud.com.br</code>) utiliza verificação Cloudflare. Caso ocorra erro 409/401, gere um{' '}
                    <strong>Token API / Token Bearer</strong> no MicroWork (sem manter a mesma sessão aberta no navegador) e cole no campo acima.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-ABA 4: SEO (/box e /relatorio) */}
      {subTab === 'seo' && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          {(
            [
              {
                key: 'box',
                heading: 'SEO da Rota /box',
                subtitle: 'Metadados exclusivos exibidos quando o usuário acessa o Painel BOX.',
                value: boxSeo,
                onChange: setBoxSeo,
                defaults: DEFAULT_BOX_SEO_CONFIG,
              },
              {
                key: 'relatorio',
                heading: 'SEO da Rota /relatorio',
                subtitle:
                  'Metadados exclusivos exibidos quando o usuário acessa o Painel de Relatório.',
                value: relSeo,
                onChange: setRelSeo,
                defaults: DEFAULT_RELATORIO_SEO_CONFIG,
              },
            ] as const
          ).map((card) => (
            <div key={card.key} className="glass-card space-y-4 rounded-2xl border p-5">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border/70 pb-3">
                <div>
                  <h3 className="font-display text-sm font-bold text-ink">{card.heading}</h3>
                  <p className="text-xs text-ink-muted">{card.subtitle}</p>
                </div>
                <button
                  type="button"
                  onClick={() => card.onChange({ ...card.defaults })}
                  className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-ink-muted hover:text-ink"
                >
                  <RotateCcw className="h-3 w-3" />
                  Restaurar padrão
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    Meta Title (Título da Aba)
                  </label>
                  <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                    {card.value.meta_title.length}/60
                  </span>
                </div>
                <input
                  type="text"
                  value={card.value.meta_title}
                  onChange={(e) =>
                    card.onChange({ ...card.value, meta_title: e.target.value })
                  }
                  className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    Meta Description
                  </label>
                  <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                    {card.value.meta_description.length}/160
                  </span>
                </div>
                <textarea
                  rows={2}
                  value={card.value.meta_description}
                  onChange={(e) =>
                    card.onChange({ ...card.value, meta_description: e.target.value })
                  }
                  className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    Política de Indexação (Robots)
                  </label>
                  <select
                    value={card.value.robots_policy}
                    onChange={(e) =>
                      card.onChange({
                        ...card.value,
                        robots_policy: e.target.value as PanelRobotsPolicy,
                      })
                    }
                    className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-ink focus:border-brand focus:outline-none"
                  >
                    <option value="noindex, nofollow">noindex, nofollow (Recomendado p/ interno)</option>
                    <option value="noindex, follow">noindex, follow</option>
                    <option value="index, nofollow">index, nofollow</option>
                    <option value="index, follow">index, follow</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    Meta Keywords
                  </label>
                  <input
                    type="text"
                    value={card.value.meta_keywords}
                    onChange={(e) =>
                      card.onChange({ ...card.value, meta_keywords: e.target.value })
                    }
                    className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    OpenGraph Title (og:title)
                  </label>
                  <input
                    type="text"
                    value={card.value.og_title}
                    onChange={(e) =>
                      card.onChange({ ...card.value, og_title: e.target.value })
                    }
                    className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    Canonical URL (Opcional)
                  </label>
                  <input
                    type="url"
                    value={card.value.canonical_url}
                    onChange={(e) =>
                      card.onChange({ ...card.value, canonical_url: e.target.value })
                    }
                    placeholder={`https://seu-dominio.com.br/${card.key}`}
                    className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  OpenGraph Description (og:description)
                </label>
                <input
                  type="text"
                  value={card.value.og_description}
                  onChange={(e) =>
                    card.onChange({ ...card.value, og_description: e.target.value })
                  }
                  className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  OpenGraph Image (og:image — Opcional)
                </label>
                <input
                  type="url"
                  value={card.value.og_image}
                  onChange={(e) =>
                    card.onChange({ ...card.value, og_image: e.target.value })
                  }
                  placeholder="/og-image.jpg ou https://..."
                  className="mt-1.5 w-full rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
