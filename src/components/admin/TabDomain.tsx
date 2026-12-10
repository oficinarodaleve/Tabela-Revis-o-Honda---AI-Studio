import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Link2,
  RefreshCw,
  Save,
  Server,
  ShieldCheck,
} from 'lucide-react';
import type { DomainConfig, DomainDnsStatus, DomainType, SeoSettings } from '../../types';
import { adminFetch } from '../../utils/adminAuth';
import { saveGestorDraftCache } from '../../utils/gestorBackup';
import {
  applyOfficialDomainToSeo,
  composeSubdomainUrl,
  DEFAULT_DOMAIN_CONFIG,
  DEFAULT_PUBLIC_ORIGIN,
  extractHostnameFromDomainInput,
  extractSubdomainHostLabel,
  inferDomainType,
  isValidPublicDomainHostname,
  normalizeCustomDomainUrl,
  normalizeDomainConfig,
  resolveCanonicalBaseUrl,
} from '../../utils/seoSchema';

interface TabDomainProps {
  seo: SeoSettings;
  onSaved: () => Promise<void>;
  onToast: (type: 'success' | 'error', msg: string) => void;
  onExportZip?: () => void;
  exportingZip?: boolean;
  autoSaveEnabled?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onAutoSaveStart?: () => void;
  onAutoSaveComplete?: () => void;
  onAutoSaveError?: (msg?: string) => void;
}

type HostingProvider = 'cloud_run' | 'vercel' | 'netlify';

interface DomainCheckResponse {
  ok: boolean;
  status: DomainDnsStatus;
  statusLabel: string;
  detail: string;
  normalizedUrl: string;
  hostname: string;
  domainType: DomainType;
  dnsRecords: {
    a: string[];
    cname: string[];
  };
  httpStatus: number | null;
  checkedAt: string;
}

interface DnsRecordRow {
  id: string;
  type: 'CNAME' | 'A';
  host: string;
  value: string;
  ttl: string;
  note?: string;
}

const PROVIDER_META: Record<
  HostingProvider,
  {
    label: string;
    subtitle: string;
    cnameTarget: string;
    rootARecords: string[];
    steps: string[];
  }
> = {
  cloud_run: {
    label: 'Google Cloud Run',
    subtitle: 'Publicação nativa full-stack (Node.js + PostgreSQL + SSR)',
    cnameTarget: 'ghs.googlehosted.com',
    rootARecords: ['216.239.32.21', '216.239.34.21', '216.239.36.21', '216.239.38.21'],
    steps: [
      'No Google Cloud Console, acesse Cloud Run → Manage Custom Domains (ou Load Balancing com SSL gerenciado).',
      'Informe o domínio ou subdomínio exatamente como configurado acima e confirme a propriedade via Google Search Console.',
      'Copie os registros DNS ao lado para o painel do seu registrador (Registro.br, Cloudflare, GoDaddy ou Hostinger).',
    ],
  },
  vercel: {
    label: 'Vercel',
    subtitle: 'Importação do projeto exportado ou repositório Git',
    cnameTarget: 'cname.vercel-dns.com',
    rootARecords: ['76.76.21.21'],
    steps: [
      'Exporte o projeto ou conecte o repositório na Vercel com build Vite/Node configurado.',
      'Em Project Settings → Domains, adicione o domínio principal (ex.: revisao.rodalevehonda.com.br).',
      'Cadastre o registro CNAME (subdomínio) ou A (domínio raiz) abaixo no seu provedor DNS até o certificado SSL ficar ativo.',
    ],
  },
  netlify: {
    label: 'Netlify',
    subtitle: 'Hospedagem estática via Exportar Site ZIP ou deploy contínuo',
    cnameTarget: 'seu-projeto.netlify.app',
    rootARecords: ['75.2.60.5'],
    steps: [
      'Clique em Exportar Site ZIP no topo do Gestor e faça upload da pasta publicada ou conecte o build na Netlify.',
      'Em Domain management → Add custom domain, cadastre o domínio desejado.',
      'Aponte o registro DNS indicado ao lado no seu provedor e aguarde o provisionamento automático do HTTPS.',
    ],
  },
};

function formatDateTimePt(iso?: string): string {
  if (!iso) return 'Ainda não verificado';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Ainda não verificado';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getStatusBadgeMeta(status?: DomainDnsStatus) {
  if (status === 'connected') {
    return {
      label: 'Online / Conectado',
      icon: CheckCircle2,
      badgeClass:
        'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300',
    };
  }
  if (status === 'propagating') {
    return {
      label: 'Aguardando propagação DNS',
      icon: Clock,
      badgeClass:
        'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300',
    };
  }
  return {
    label: 'Não configurado',
    icon: AlertCircle,
    badgeClass:
      'border-border bg-surface-neutral text-ink-muted',
  };
}

export function TabDomain({
  seo,
  onSaved,
  onToast,
  onExportZip,
  exportingZip = false,
  autoSaveEnabled = false,
  onDirtyChange,
  onAutoSaveStart,
  onAutoSaveComplete,
  onAutoSaveError,
}: TabDomainProps) {
  const initialDomain = useMemo(
    () => normalizeDomainConfig(seo.domain_config || DEFAULT_DOMAIN_CONFIG),
    [seo.domain_config]
  );

  const [domainInput, setDomainInput] = useState<string>(initialDomain.custom_domain);
  const [domainType, setDomainType] = useState<DomainType>(initialDomain.domain_type);
  const [enabled, setEnabled] = useState<boolean>(initialDomain.enabled);
  const [lastStatus, setLastStatus] = useState<DomainDnsStatus | undefined>(
    initialDomain.last_status
  );
  const [lastStatusDetail, setLastStatusDetail] = useState<string>(
    initialDomain.last_status_detail || ''
  );
  const [lastCheckedAt, setLastCheckedAt] = useState<string>(initialDomain.last_checked_at || '');
  const [checkResult, setCheckResult] = useState<DomainCheckResponse | null>(null);

  const [provider, setProvider] = useState<HostingProvider>('cloud_run');
  const [subdomainPrefix, setSubdomainPrefix] = useState<string>('oficina');
  const [saving, setSaving] = useState<boolean>(false);
  const [checkingDns, setCheckingDns] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const typeManuallyTouchedRef = useRef<boolean>(false);

  const baselineRef = useRef<string>(
    JSON.stringify({
      custom_domain: initialDomain.custom_domain,
      domain_type: initialDomain.domain_type,
      enabled: initialDomain.enabled,
    })
  );

  useEffect(() => {
    const synced = normalizeDomainConfig(seo.domain_config || DEFAULT_DOMAIN_CONFIG);
    setDomainInput(synced.custom_domain);
    setDomainType(synced.domain_type);
    setEnabled(synced.enabled);
    setLastStatus(synced.last_status);
    setLastStatusDetail(synced.last_status_detail || '');
    setLastCheckedAt(synced.last_checked_at || '');
    typeManuallyTouchedRef.current = false;
    baselineRef.current = JSON.stringify({
      custom_domain: synced.custom_domain,
      domain_type: synced.domain_type,
      enabled: synced.enabled,
    });
  }, [seo.domain_config]);

  const parsedHostname = useMemo(() => extractHostnameFromDomainInput(domainInput), [domainInput]);
  const normalizedDomainUrl = useMemo(() => normalizeCustomDomainUrl(domainInput), [domainInput]);
  const hasInputText = domainInput.trim().length > 0;
  const isDomainValid = hasInputText && Boolean(normalizedDomainUrl) && isValidPublicDomainHostname(parsedHostname);
  const isRootEnteredAsSubdomain =
    domainType === 'subdomain' && isDomainValid && inferDomainType(parsedHostname) === 'root';
  const suggestedSubdomainUrl = useMemo(
    () => (isRootEnteredAsSubdomain ? composeSubdomainUrl(subdomainPrefix || 'oficina', parsedHostname) : ''),
    [isRootEnteredAsSubdomain, parsedHostname, subdomainPrefix]
  );

  const liveFallbackOrigin = useMemo(() => {
    if (typeof window === 'undefined' || !window.location?.origin) return DEFAULT_PUBLIC_ORIGIN;
    return /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(window.location.origin)
      ? DEFAULT_PUBLIC_ORIGIN
      : window.location.origin;
  }, []);

  const currentDomainConfig: DomainConfig = useMemo(
    () => ({
      custom_domain: normalizedDomainUrl || domainInput.trim(),
      domain_type: domainType,
      enabled: Boolean(enabled && isDomainValid),
      last_checked_at: lastCheckedAt || undefined,
      last_status: lastStatus,
      last_status_detail: lastStatusDetail || undefined,
    }),
    [domainInput, domainType, enabled, isDomainValid, lastCheckedAt, lastStatus, lastStatusDetail, normalizedDomainUrl]
  );

  const currentSignature = useMemo(
    () =>
      JSON.stringify({
        custom_domain: currentDomainConfig.custom_domain,
        domain_type: currentDomainConfig.domain_type,
        enabled: currentDomainConfig.enabled,
      }),
    [currentDomainConfig]
  );

  const dirty = currentSignature !== baselineRef.current;

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const effectiveOfficialUrl = useMemo(() => {
    const previewSeo = applyOfficialDomainToSeo(seo, currentDomainConfig, liveFallbackOrigin);
    return resolveCanonicalBaseUrl(previewSeo, liveFallbackOrigin);
  }, [currentDomainConfig, liveFallbackOrigin, seo]);

  const handleDomainInputChange = (value: string) => {
    setDomainInput(value);
    if (!typeManuallyTouchedRef.current) {
      const host = extractHostnameFromDomainInput(value);
      if (host && host.includes('.')) {
        setDomainType(inferDomainType(host));
      }
    }
    if (!value.trim()) {
      setEnabled(false);
    }
  };

  const handleSelectDomainType = (nextType: DomainType) => {
    typeManuallyTouchedRef.current = true;
    setDomainType(nextType);
  };

  const handleToggleEnabled = () => {
    if (!enabled && !isDomainValid) {
      onToast('error', 'Informe um domínio válido (ex.: https://revisao.rodalevehonda.com.br) antes de ativá-lo.');
      return;
    }
    setEnabled((prev) => !prev);
  };

  const persistDomainConfig = useCallback(
    async (configToSave: DomainConfig, isAuto = false) => {
      if (configToSave.enabled && !normalizeCustomDomainUrl(configToSave.custom_domain)) {
        if (!isAuto) {
          onToast('error', 'Informe um domínio público válido antes de ativar.');
        }
        return false;
      }

      if (isAuto) {
        onAutoSaveStart?.();
      } else {
        setSaving(true);
      }

      try {
        const nextSeo = applyOfficialDomainToSeo(seo, configToSave, liveFallbackOrigin);
        saveGestorDraftCache('seo', nextSeo);

        const res = await adminFetch('/api/admin/seo', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(nextSeo),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const msg = data.error || 'Falha ao salvar configuração de domínio.';
          if (isAuto) {
            onAutoSaveError?.(msg);
          } else {
            onToast('error', msg);
          }
          return false;
        }

        const savedDomain = normalizeDomainConfig(data.seo?.domain_config || configToSave);
        setDomainInput(savedDomain.custom_domain);
        setDomainType(savedDomain.domain_type);
        setEnabled(savedDomain.enabled);
        baselineRef.current = JSON.stringify({
          custom_domain: savedDomain.custom_domain,
          domain_type: savedDomain.domain_type,
          enabled: savedDomain.enabled,
        });

        await onSaved();
        if (isAuto) {
          onAutoSaveComplete?.();
        } else {
          onToast(
            'success',
            savedDomain.enabled
              ? `Domínio oficial ${savedDomain.custom_domain} salvo e sincronizado com SEO, sitemap.xml e links.`
              : 'Configuração de domínio salva e sincronizada.'
          );
        }
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erro ao salvar domínio.';
        if (isAuto) {
          onAutoSaveError?.(msg);
        } else {
          onToast('error', msg);
        }
        return false;
      } finally {
        if (!isAuto) setSaving(false);
      }
    },
    [
      liveFallbackOrigin,
      onAutoSaveComplete,
      onAutoSaveError,
      onAutoSaveStart,
      onSaved,
      onToast,
      seo,
    ]
  );

  // Auto-save debounce compatível com o padrão do Gestor
  useEffect(() => {
    if (!autoSaveEnabled || !dirty || saving || checkingDns) return;
    if (hasInputText && !isDomainValid) return;

    const timer = window.setTimeout(() => {
      void persistDomainConfig(currentDomainConfig, true);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [
    autoSaveEnabled,
    checkingDns,
    currentDomainConfig,
    dirty,
    hasInputText,
    isDomainValid,
    persistDomainConfig,
    saving,
  ]);

  const handleTestDnsConnection = async () => {
    if (!hasInputText) {
      setLastStatus('not_configured');
      setLastStatusDetail('Nenhum domínio personalizado cadastrado ainda.');
      setLastCheckedAt(new Date().toISOString());
      setCheckResult(null);
      onToast('error', 'Digite um domínio para testar a conexão DNS.');
      return;
    }
    if (!isDomainValid) {
      onToast('error', 'Formato de domínio inválido. Exemplo: https://revisao.rodalevehonda.com.br');
      return;
    }

    setCheckingDns(true);
    try {
      const res = await adminFetch('/api/admin/domain/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain: normalizedDomainUrl || domainInput.trim(),
          domain_type: domainType,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as DomainCheckResponse & { error?: string };
      if (!res.ok) {
        onToast('error', data.error || 'Erro ao verificar propagação DNS do domínio.');
        return;
      }

      setCheckResult(data);
      setLastStatus(data.status);
      setLastStatusDetail(data.detail);
      setLastCheckedAt(data.checkedAt);

      if (data.status === 'connected') {
        onToast('success', 'Domínio online e respondendo via HTTPS!');
      } else if (data.status === 'propagating') {
        onToast('error', 'Domínio encontrado, aguardando propagação DNS / SSL concluir.');
      } else {
        onToast('error', data.detail);
      }

      // Persiste metadados da última verificação sem alterar a URL ativa se não estiver sujo
      if (!dirty) {
        const nextConfig: DomainConfig = {
          ...currentDomainConfig,
          last_checked_at: data.checkedAt,
          last_status: data.status,
          last_status_detail: data.detail,
        };
        const nextSeo = applyOfficialDomainToSeo(seo, nextConfig, liveFallbackOrigin);
        await adminFetch('/api/admin/seo', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(nextSeo),
        }).catch(() => {});
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Falha na verificação DNS.');
    } finally {
      setCheckingDns(false);
    }
  };

  const handleCopy = async (id: string, value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      onToast('success', `${label} copiado: ${value}`);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1800);
    } catch {
      onToast('error', 'Não foi possível copiar automaticamente.');
    }
  };

  const dnsRecords = useMemo<DnsRecordRow[]>(() => {
    const prov = PROVIDER_META[provider];
    const subLabel = extractSubdomainHostLabel(
      normalizedDomainUrl || domainInput || 'https://revisao.rodalevehonda.com.br',
      domainType
    );

    if (domainType === 'subdomain') {
      return [
        {
          id: `cname-${provider}`,
          type: 'CNAME',
          host: subLabel === '@' ? 'revisao' : subLabel,
          value: prov.cnameTarget,
          ttl: '3600',
          note:
            provider === 'netlify'
              ? 'Substitua "seu-projeto" pelo identificador real do seu site na Netlify.'
              : 'Apontamento recomendado para subdomínios com SSL automático.',
        },
      ];
    }

    const aRows: DnsRecordRow[] = prov.rootARecords.map((ip, idx) => ({
      id: `a-${provider}-${idx}`,
      type: 'A',
      host: '@',
      value: ip,
      ttl: '3600',
      note: idx === 0 ? 'Registro principal na raiz do domínio (@).' : 'IP complementar de redundância.',
    }));

    aRows.push({
      id: `cname-www-${provider}`,
      type: 'CNAME',
      host: 'www',
      value: parsedHostname || prov.cnameTarget,
      ttl: '3600',
      note: 'Opcional: redireciona visitantes com www para o domínio raiz.',
    });

    return aRows;
  }, [domainInput, domainType, normalizedDomainUrl, parsedHostname, provider]);

  const statusMeta = getStatusBadgeMeta(
    !hasInputText ? 'not_configured' : checkResult?.status || lastStatus || 'not_configured'
  );
  const StatusIcon = statusMeta.icon;
  const provMeta = PROVIDER_META[provider];

  return (
    <div className="space-y-6">
      {/* Cabeçalho da Aba */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5 sm:p-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-lg font-extrabold tracking-tight text-ink sm:text-xl">
              Domínio Oficial &amp; Publicação
            </h2>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold ${statusMeta.badgeClass}`}
            >
              <StatusIcon className="h-3.5 w-3.5 shrink-0" />
              {statusMeta.label}
            </span>
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            Configure o endereço web oficial da oficina e sincronize automaticamente URL Canônica,{' '}
            <span className="font-mono">sitemap.xml</span>, <span className="font-mono">robots.txt</span>,{' '}
            Open Graph, Schema.org e links de agendamento no WhatsApp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onExportZip && (
            <button
              type="button"
              disabled={exportingZip}
              onClick={onExportZip}
              className="glass-pill inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:border-brand/40 hover:text-brand-text disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-brand-text" />
              {exportingZip ? 'Exportando ZIP...' : 'Exportar Site ZIP'}
            </button>
          )}
          <button
            type="button"
            disabled={saving || (hasInputText && !isDomainValid)}
            onClick={() => void persistDomainConfig(currentDomainConfig, false)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-brand px-4 py-2 text-xs font-bold text-on-brand shadow-sm transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Salvando...' : 'Salvar Domínio Oficial'}
          </button>
        </div>
      </div>

      {/* Grid Principal: Configuração + Verificador de Status */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* 1. Configuração do Domínio Principal */}
        <section className="glass-card space-y-5 rounded-2xl border p-5 sm:p-6 xl:col-span-7">
          <div className="flex items-start justify-between gap-3 border-b border-border/60 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-text">
                <Globe className="h-4.5 w-4.5" />
              </div>
              <div>
                <h3 className="font-display text-sm font-bold text-ink">
                  Configuração do Domínio Principal
                </h3>
                <p className="text-xs text-ink-muted">
                  Defina o domínio raiz ou subdomínio que será usado como endereço oficial.
                </p>
              </div>
            </div>
          </div>

          {/* Campo URL do Domínio */}
          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="custom-domain-input" className="text-xs font-bold text-ink">
                Domínio personalizado (HTTPS)
              </label>
              {parsedHostname && isDomainValid && (
                <span className="font-mono text-[11px] font-semibold text-ink-muted">
                  Host: {parsedHostname}
                </span>
              )}
            </div>
            <div className="relative mt-1.5">
              <input
                id="custom-domain-input"
                type="url"
                value={domainInput}
                onChange={(e) => handleDomainInputChange(e.target.value)}
                placeholder="https://revisao.rodalevehonda.com.br"
                className="w-full rounded-xl border border-border bg-card/90 px-3.5 py-2.5 pr-24 font-mono text-xs text-ink placeholder:text-ink-muted/60 focus:border-brand focus:outline-none"
              />
              {domainInput.trim() && (
                <button
                  type="button"
                  onClick={() => handleDomainInputChange('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded-lg px-2 py-1 text-[11px] font-semibold text-ink-muted hover:bg-surface-neutral hover:text-ink"
                >
                  Limpar
                </button>
              )}
            </div>
            {hasInputText && !isDomainValid ? (
              <p className="mt-1.5 text-[11px] font-medium text-red-700 dark:text-red-300">
                Informe um domínio público válido (ex.: https://oficina.rodaleve.com.br ou
                https://rodaleve.com.br). Endereços locais ou IPs não são permitidos.
              </p>
            ) : (
              <p className="mt-1.5 text-[11px] text-ink-muted">
                Exemplo de subdomínio: <span className="font-mono">https://oficina.rodaleve.com.br</span>{' '}
                · Domínio raiz: <span className="font-mono">https://rodaleve.com.br</span>
              </p>
            )}

            {isRootEnteredAsSubdomain && (
              <div className="mt-3 rounded-xl border border-amber-400/50 bg-amber-50/90 p-3.5 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100">
                <p className="font-bold">
                  Você digitou o domínio raiz ({parsedHostname}) com a opção Subdomínio (CNAME) marcada.
                </p>
                <p className="mt-1 text-[11px] opacity-90">
                  Para publicar em um subdomínio sem alterar seu site principal, informe o prefixo desejado (ex.:{' '}
                  <span className="font-mono font-semibold">oficina</span>) para compor{' '}
                  <span className="font-mono font-semibold">
                    {suggestedSubdomainUrl || `https://oficina.${parsedHostname}`}
                  </span>
                  :
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <div className="flex items-center overflow-hidden rounded-lg border border-amber-400/60 bg-white/90 dark:bg-card">
                    <input
                      type="text"
                      value={subdomainPrefix}
                      onChange={(e) =>
                        setSubdomainPrefix(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))
                      }
                      aria-label="Prefixo do subdomínio"
                      placeholder="oficina"
                      className="w-28 px-2.5 py-1.5 font-mono text-xs font-semibold text-ink focus:outline-none"
                    />
                    <span className="border-l border-border/60 bg-surface px-2.5 py-1.5 font-mono text-xs text-ink-muted">
                      .{parsedHostname}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={!suggestedSubdomainUrl}
                    onClick={() => {
                      if (!suggestedSubdomainUrl) return;
                      typeManuallyTouchedRef.current = true;
                      setDomainType('subdomain');
                      setDomainInput(suggestedSubdomainUrl);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-on-brand hover:bg-brand-hover disabled:opacity-50"
                  >
                    Aplicar {suggestedSubdomainUrl ? suggestedSubdomainUrl.replace('https://', '') : ''}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Seletor de Tipo: Subdomínio vs Domínio Raiz */}
          <div>
            <span className="block text-xs font-bold text-ink">Tipo de domínio</span>
            <div className="mt-1.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => handleSelectDomainType('subdomain')}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-left transition-all ${
                  domainType === 'subdomain'
                    ? 'border-brand bg-brand-soft/60 ring-1 ring-brand/40'
                    : 'border-border bg-card/70 hover:border-ink-muted/40'
                }`}
              >
                <Link2
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    domainType === 'subdomain' ? 'text-brand-text' : 'text-ink-muted'
                  }`}
                />
                <div>
                  <span className="block text-xs font-bold text-ink">Subdomínio (CNAME)</span>
                  <span className="mt-0.5 block text-[11px] text-ink-muted">
                    Ex.: <span className="font-mono">revisao.rodalevehonda.com.br</span> — mais rápido
                    de apontar sem alterar seu site institucional.
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectDomainType('root')}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-left transition-all ${
                  domainType === 'root'
                    ? 'border-brand bg-brand-soft/60 ring-1 ring-brand/40'
                    : 'border-border bg-card/70 hover:border-ink-muted/40'
                }`}
              >
                <Server
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    domainType === 'root' ? 'text-brand-text' : 'text-ink-muted'
                  }`}
                />
                <div>
                  <span className="block text-xs font-bold text-ink">Domínio Raiz (Registro A)</span>
                  <span className="mt-0.5 block text-[11px] text-ink-muted">
                    Ex.: <span className="font-mono">rodalevehonda.com.br</span> — usa o domínio
                    principal via registro tipo A.
                  </span>
                </div>
              </button>
            </div>
          </div>

          {/* Toggle Ativar como URL Oficial */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/80 bg-surface/60 px-4 py-3.5">
            <div className="min-w-0 flex-1">
              <span className="block text-xs font-bold text-ink">
                Usar domínio personalizado como URL oficial do site
              </span>
              <span className="mt-0.5 block text-[11px] text-ink-muted">
                Quando ativado, substitui a URL Canônica em SEO, <span className="font-mono">sitemap.xml</span>,{' '}
                <span className="font-mono">robots.txt</span>, Open Graph, Schema.org e links do WhatsApp.
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={enabled && isDomainValid}
              onClick={handleToggleEnabled}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                enabled && isDomainValid
                  ? 'border-brand bg-brand'
                  : 'border-border bg-surface-neutral'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                  enabled && isDomainValid ? 'translate-x-5.5' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Resumo da URL Oficial em Vigor */}
          <div className="rounded-xl border border-border/70 bg-card/75 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                URL Oficial Sincronizada em Vigor
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                SEO + WhatsApp sincronizados
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
              <code className="font-mono text-xs font-semibold text-ink break-all">
                {effectiveOfficialUrl}
              </code>
              <button
                type="button"
                onClick={() => void handleCopy('official-url', effectiveOfficialUrl, 'URL Oficial')}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-brand hover:text-brand-text"
              >
                {copiedId === 'official-url' ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                Copiar URL
              </button>
            </div>
          </div>
        </section>

        {/* 2. Verificador de Status do Domínio */}
        <section className="glass-card flex flex-col justify-between space-y-5 rounded-2xl border p-5 sm:p-6 xl:col-span-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-border/60 pb-4">
              <div>
                <h3 className="font-display text-sm font-bold text-ink">
                  Verificador de Status do Domínio
                </h3>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Consulta registros DNS reais (A / CNAME) e testa a resposta HTTPS do domínio.
                </p>
              </div>
              <span
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold ${statusMeta.badgeClass}`}
              >
                <StatusIcon className="h-3.5 w-3.5 shrink-0" />
                {statusMeta.label}
              </span>
            </div>

            <div className="rounded-xl border border-border/70 bg-surface/65 p-4">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-ink-muted">Última verificação</span>
                <span className="font-mono text-[11px] font-semibold text-ink tabular-nums">
                  {formatDateTimePt(lastCheckedAt)}
                </span>
              </div>

              <p className="mt-2.5 text-xs leading-relaxed text-ink">
                {lastStatusDetail ||
                  (hasInputText
                    ? 'Clique em "Testar Conexão / Verificar DNS" para consultar se o apontamento e o HTTPS já estão respondendo.'
                    : 'Cadastre um domínio personalizado ao lado para verificar propagação DNS e disponibilidade HTTPS.')}
              </p>

              {checkResult && (
                <dl className="mt-3.5 grid grid-cols-1 gap-2 border-t border-border/60 pt-3 text-[11px]">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="font-semibold text-ink-muted">Registros A encontrados</dt>
                    <dd className="font-mono text-ink tabular-nums">
                      {checkResult.dnsRecords.a.length > 0
                        ? checkResult.dnsRecords.a.join(', ')
                        : '—'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="font-semibold text-ink-muted">CNAME encontrado</dt>
                    <dd className="font-mono text-ink break-all">
                      {checkResult.dnsRecords.cname.length > 0
                        ? checkResult.dnsRecords.cname.join(', ')
                        : '—'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="font-semibold text-ink-muted">Resposta HTTPS</dt>
                    <dd className="font-mono font-semibold text-ink tabular-nums">
                      {checkResult.httpStatus !== null ? `HTTP ${checkResult.httpStatus}` : 'Sem resposta SSL'}
                    </dd>
                  </div>
                </dl>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 border-t border-border/60 pt-4">
            <button
              type="button"
              disabled={checkingDns}
              onClick={() => void handleTestDnsConnection()}
              className="inline-flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-brand/40 bg-brand-soft px-4 py-2.5 text-xs font-bold text-brand-text transition-colors hover:bg-brand hover:text-on-brand disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checkingDns ? 'animate-spin' : ''}`} />
              {checkingDns ? 'Verificando DNS...' : 'Testar Conexão / Verificar DNS'}
            </button>

            {isDomainValid && (
              <a
                href={normalizedDomainUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="glass-pill inline-flex items-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold text-ink hover:border-brand/40 hover:text-brand-text"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Abrir
              </a>
            )}
          </div>
        </section>
      </div>

      {/* 3. Guia Rápido de Apontamento DNS & Publicação */}
      <section className="glass-card space-y-5 rounded-2xl border p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/60 pb-4">
          <div>
            <h3 className="font-display text-base font-bold text-ink">
              Guia Rápido de Apontamento DNS &amp; Publicação
            </h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              Escolha onde você irá hospedar o projeto exportado (<span className="font-semibold">Exportar Site ZIP</span>{' '}
              ou deploy em nuvem) e copie os registros DNS exatos para o seu domínio.
            </p>
          </div>

          {/* Seletor de Plataforma de Publicação */}
          <div className="inline-flex flex-wrap gap-1.5 rounded-xl border border-border bg-surface/75 p-1">
            {(Object.keys(PROVIDER_META) as HostingProvider[]).map((key) => {
              const active = provider === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setProvider(key)}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                    active
                      ? 'bg-brand text-on-brand shadow-xs'
                      : 'text-ink-muted hover:bg-card hover:text-ink'
                  }`}
                >
                  {PROVIDER_META[key].label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Passos de publicação */}
          <div className="space-y-3 lg:col-span-5">
            <div className="rounded-xl border border-border/75 bg-surface/60 p-4">
              <p className="text-xs font-bold text-ink">{provMeta.label}</p>
              <p className="mt-0.5 text-[11px] text-ink-muted">{provMeta.subtitle}</p>
              <ol className="mt-3 space-y-2.5 text-xs text-ink">
                {provMeta.steps.map((step, index) => (
                  <li key={step} className="flex items-start gap-2.5">
                    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-soft font-mono text-[11px] font-bold text-brand-text tabular-nums">
                      {index + 1}
                    </span>
                    <span className="leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          {/* Tabela dinâmica de Registros DNS */}
          <div className="lg:col-span-7">
            <div className="overflow-hidden rounded-xl border border-border bg-card/85">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-surface/60 px-4 py-2.5">
                <span className="text-xs font-bold text-ink">
                  Registros DNS recomendados ({domainType === 'subdomain' ? 'Subdomínio · CNAME' : 'Domínio Raiz · Registro A'})
                </span>
                <span className="font-mono text-[11px] text-ink-muted">
                  Propagação padrão: 5 min a 24h
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-border/70 text-[11px] uppercase tracking-wider text-ink-muted">
                      <th className="px-4 py-2.5 font-bold">Tipo</th>
                      <th className="px-4 py-2.5 font-bold">Nome / Host</th>
                      <th className="px-4 py-2.5 font-bold">Valor / Destino</th>
                      <th className="px-4 py-2.5 font-bold">TTL</th>
                      <th className="px-4 py-2.5 text-right font-bold">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {dnsRecords.map((row) => (
                      <tr key={row.id} className="hover:bg-surface/40">
                        <td className="px-4 py-3">
                          <span className="inline-flex rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-[11px] font-bold text-brand-text">
                            {row.type}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-ink">
                          <div className="flex items-center gap-1.5">
                            <span>{row.host}</span>
                            <button
                              type="button"
                              onClick={() => void handleCopy(`${row.id}-host`, row.host, 'Host DNS')}
                              title="Copiar Host"
                              className="cursor-pointer rounded p-1 text-ink-muted hover:bg-surface-neutral hover:text-ink"
                            >
                              {copiedId === `${row.id}-host` ? (
                                <Check className="h-3 w-3 text-emerald-600" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <code className="font-mono text-xs font-semibold text-ink">
                            {row.value}
                          </code>
                          {row.note && (
                            <p className="mt-0.5 text-[11px] text-ink-muted">{row.note}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-ink-muted tabular-nums">
                          {row.ttl}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => void handleCopy(row.id, row.value, `Registro ${row.type}`)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink transition-colors hover:border-brand hover:text-brand-text"
                          >
                            {copiedId === row.id ? (
                              <>
                                <Check className="h-3 w-3 text-emerald-600" />
                                Copiado
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" />
                                Copiar valor
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
