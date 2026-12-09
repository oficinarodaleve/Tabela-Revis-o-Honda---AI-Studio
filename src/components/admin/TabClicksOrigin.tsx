import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bike,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  Filter,
  Globe,
  Info,
  Layers,
  MapPin,
  MessageCircle,
  MousePointerClick,
  RefreshCw,
  ShieldCheck,
  Tag,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { MotoModel } from '../../types';
import { adminFetch } from '../../utils/adminAuth';
import {
  AnalyticsPeriod,
  ClickAnalyticsDashboardResponse,
  buildAnalyticsCsv,
} from '../../utils/clickAnalytics';

interface TabClicksOriginProps {
  models: MotoModel[];
  onToast: (type: 'success' | 'error', msg: string) => void;
}

const PERIOD_OPTIONS: Array<{ value: AnalyticsPeriod; label: string }> = [
  { value: 'today', label: 'Hoje' },
  { value: '7d', label: '7 dias' },
  { value: '30d', label: '30 dias' },
  { value: 'all', label: 'Todo período' },
];

function getChannelColorClass(channel: string): string {
  const c = channel.toLowerCase();
  if (c.includes('instagram') || c.includes('facebook') || c.includes('meta')) {
    return 'bg-[#E1306C]';
  }
  if (c.includes('google')) {
    return 'bg-[#2563EB]';
  }
  if (c.includes('whatsapp')) {
    return 'bg-whatsapp';
  }
  if (c.includes('direto')) {
    return 'bg-[#111827] dark:bg-[#9CA3AF]';
  }
  return 'bg-brand';
}

function getChannelBadgeStyle(channel: string): string {
  const c = channel.toLowerCase();
  if (c.includes('instagram') || c.includes('facebook') || c.includes('meta')) {
    return 'border-[#E1306C]/30 bg-[#E1306C]/10 text-[#B81D53] dark:text-[#FF85AE]';
  }
  if (c.includes('google')) {
    return 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300';
  }
  if (c.includes('whatsapp')) {
    return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
  }
  if (c.includes('direto')) {
    return 'border-border bg-surface-neutral text-ink';
  }
  return 'border-brand/30 bg-brand-soft text-brand-text';
}

export function TabClicksOrigin({ models, onToast }: TabClicksOriginProps) {
  const [period, setPeriod] = useState<AnalyticsPeriod>('30d');
  const [channelFilter, setChannelFilter] = useState<string>('all');
  const [modelFilter, setModelFilter] = useState<string>('all');
  const [data, setData] = useState<ClickAnalyticsDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const modelLookup = useMemo(() => {
    const map = new Map<number, MotoModel>();
    for (const m of models) {
      map.set(m.id, m);
    }
    return map;
  }, [models]);

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = new URLSearchParams();
      qs.set('period', period);
      if (channelFilter !== 'all') qs.set('channel', channelFilter);
      if (modelFilter !== 'all') qs.set('modelId', modelFilter);
      const res = await adminFetch(`/api/admin/analytics/clicks?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json?.error || 'Falha ao carregar relatório de cliques.');
      }
      setData(json as ClickAnalyticsDashboardResponse);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao consultar métricas.');
    } finally {
      setLoading(false);
    }
  }, [period, channelFilter, modelFilter]);

  useEffect(() => {
    void fetchAnalytics();
  }, [fetchAnalytics]);

  const handleExportCsv = () => {
    if (!data || data.recentEvents.length === 0) {
      onToast('error', 'Não há registros no filtro selecionado para exportar.');
      return;
    }
    const csv = buildAnalyticsCsv(data.recentEvents);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rodaleve-cliques-origem-${period}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    onToast('success', 'Relatório CSV exportado com sucesso!');
  };

  const handleExportJson = () => {
    if (!data) {
      onToast('error', 'Nenhum dado carregado para exportar.');
      return;
    }
    const jsonPayload = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        filters: { period, channel: channelFilter, modelId: modelFilter },
        ...data,
      },
      null,
      2
    );
    const blob = new Blob([jsonPayload], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rodaleve-cliques-origem-${period}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    onToast('success', 'Relatório JSON exportado com sucesso!');
  };

  const handleClearRecords = async () => {
    setClearing(true);
    try {
      const res = await adminFetch('/api/admin/analytics/clicks', { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Erro ao limpar registros.');
      setConfirmClearOpen(false);
      onToast('success', 'Todos os registros de cliques e origem foram limpos.');
      await fetchAnalytics();
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Falha ao limpar registros.');
    } finally {
      setClearing(false);
    }
  };

  const channelOptions = useMemo(() => {
    const defaults = [
      'Instagram / Facebook Ads',
      'Instagram / Facebook',
      'Google Ads',
      'Google',
      'WhatsApp',
      'Acesso Direto',
    ];
    const merged = new Set<string>([...defaults, ...(data?.availableChannels || [])]);
    return Array.from(merged);
  }, [data?.availableChannels]);

  const topChannel = data?.channelDistribution?.[0] || null;
  const topModel = data?.modelRanking?.[0] || null;

  return (
    <div className="space-y-6">
      {/* Cabeçalho + Barra de Filtros Glass Board */}
      <section className="glass-card rounded-2xl border p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 border-b border-border/60 pb-5 lg:flex-row lg:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-brand/25 bg-brand-soft/80 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-brand-text">
              <TrendingUp className="h-3.5 w-3.5" />
              Inteligência de Tráfego &amp; Conversão
            </div>
            <h2 className="mt-2 font-display text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
              Cliques &amp; Origem por Modelo de Motocicleta
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted sm:text-sm">
              Acompanhe quais motos geram mais interesse, cliques no WhatsApp e de quais canais (Instagram/Facebook Ads, Google, WhatsApp ou acesso direto) os clientes estão chegando.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchAnalytics()}
              disabled={loading}
              className="glass-pill inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-brand hover:text-brand-text disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={loading || !data || data.recentEvents.length === 0}
              className="glass-pill inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-brand hover:text-brand-text disabled:opacity-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-brand-text" />
              Exportar CSV
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              disabled={loading || !data}
              className="glass-pill inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-brand hover:text-brand-text disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5 text-ink-muted" />
              Exportar JSON
            </button>
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              disabled={loading || clearing}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-brand/30 bg-brand-soft px-3 py-2 text-xs font-bold text-brand-text transition-colors hover:bg-brand hover:text-on-brand disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Limpar registros
            </button>
          </div>
        </div>

        {/* Filtros de Período, Origem e Modelo */}
        <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 inline-flex items-center gap-1 text-xs font-bold text-ink-muted">
              <Filter className="h-3.5 w-3.5 text-brand-text" />
              Período:
            </span>
            {PERIOD_OPTIONS.map((opt) => {
              const active = period === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPeriod(opt.value)}
                  className={`cursor-pointer rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all ${
                    active
                      ? 'bg-brand text-on-brand shadow-xs'
                      : 'glass-pill border text-ink-muted hover:text-ink'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:flex lg:items-center">
            <div className="flex items-center gap-2">
              <label htmlFor="analytics-channel-filter" className="text-xs font-semibold text-ink-muted whitespace-nowrap">
                Origem:
              </label>
              <select
                id="analytics-channel-filter"
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value)}
                className="w-full rounded-xl border border-border bg-card/90 px-3 py-1.5 text-xs font-semibold text-ink focus:border-brand focus:outline-none lg:w-52"
              >
                <option value="all">Todas as origens</option>
                {channelOptions.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="analytics-model-filter" className="text-xs font-semibold text-ink-muted whitespace-nowrap">
                Modelo:
              </label>
              <select
                id="analytics-model-filter"
                value={modelFilter}
                onChange={(e) => setModelFilter(e.target.value)}
                className="w-full rounded-xl border border-border bg-card/90 px-3 py-1.5 text-xs font-semibold text-ink focus:border-brand focus:outline-none lg:w-56"
              >
                <option value="all">Todos os modelos</option>
                {models.map((m) => (
                  <option key={m.id} value={String(m.id)}>
                    Honda {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </section>

      {errorMsg && (
        <div className="glass-card flex items-center justify-between gap-3 rounded-2xl border border-brand/35 p-4 text-xs font-semibold text-brand-text">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => void fetchAnalytics()}
            className="rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-on-brand"
          >
            Tentar novamente
          </button>
        </div>
      )}

      {/* Painel Superior: Status das Integrações & Eventos Padrão */}
      <section className="glass-card rounded-2xl border p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-3 border-b border-border/60 pb-4 lg:flex-row lg:items-center">
          <div>
            <h3 className="flex items-center gap-2 font-display text-base font-extrabold text-ink sm:text-lg">
              <Activity className="h-4.5 w-4.5 text-brand-text" />
              Status das Integrações &amp; Eventos Padrão
            </h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              Tags ativas em Integrações &amp; API e contagem unificada de PageView, ViewContent e Lead / Contact no período filtrado.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(data?.telemetryStatus?.providers && data.telemetryStatus.providers.length > 0
              ? data.telemetryStatus.providers
              : [
                  { key: 'gtm' as const, label: 'Google Tag Manager', enabled: false, id: '' },
                  { key: 'ga4' as const, label: 'GA4', enabled: false, id: '' },
                  { key: 'meta_pixel' as const, label: 'Meta Pixel', enabled: false, id: '' },
                ]
            ).map((prov) => (
              <span
                key={prov.key}
                title={
                  prov.enabled
                    ? `${prov.label} ativo (${prov.id}) recebendo PageView, ViewContent e Lead / Contact`
                    : `${prov.label} não configurado ou desativado em Integrações & API`
                }
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                  prov.enabled
                    ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                    : 'border-border bg-card/70 text-ink-muted'
                }`}
              >
                <CheckCircle2
                  className={`h-3.5 w-3.5 shrink-0 ${
                    prov.enabled ? 'text-emerald-600 dark:text-emerald-300' : 'opacity-40'
                  }`}
                />
                <span>{prov.label}:</span>
                <span className={prov.enabled ? 'font-mono text-[10px]' : ''}>
                  {prov.enabled ? prov.id : 'Inativo'}
                </span>
              </span>
            ))}

            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              Acessos /gestor filtrados
            </span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3.5 md:grid-cols-3">
          <div className="glass-soft rounded-xl border p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  PageView
                </p>
                <p className="text-xs font-semibold text-ink">Visualização de Página</p>
              </div>
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-500/15 text-blue-700 dark:text-blue-300">
                <Eye className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2.5 font-display text-2xl font-extrabold tracking-tight text-ink tabular-nums sm:text-3xl">
              {loading && !data
                ? '—'
                : (data?.standardEvents?.pageView ?? 0).toLocaleString('pt-BR')}
            </p>
            <p className="mt-1 text-[11px] text-ink-muted">
              Visitas registradas somente nas rotas públicas do site
            </p>
          </div>

          <div className="glass-soft rounded-xl border p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  ViewContent
                </p>
                <p className="text-xs font-semibold text-ink">Visualização de Produto/Modelo</p>
              </div>
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-text">
                <Layers className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2.5 font-display text-2xl font-extrabold tracking-tight text-ink tabular-nums sm:text-3xl">
              {loading && !data
                ? '—'
                : (data?.standardEvents?.viewContent ?? 0).toLocaleString('pt-BR')}
            </p>
            <p className="mt-1 text-[11px] text-ink-muted">
              Seleção de motos, troca de revisões e filtro de categorias
            </p>
          </div>

          <div className="glass-soft rounded-xl border p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  Lead / Contact
                </p>
                <p className="text-xs font-semibold text-ink">Conversão / Contato</p>
              </div>
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                <MessageCircle className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2.5 font-display text-2xl font-extrabold tracking-tight text-ink tabular-nums sm:text-3xl">
              {loading && !data
                ? '—'
                : (data?.standardEvents?.leadContact ?? 0).toLocaleString('pt-BR')}
            </p>
            <p className="mt-1 text-[11px] text-ink-muted">
              Cliques em Agendar no WhatsApp e Como chegar nas unidades
            </p>
          </div>
        </div>
      </section>

      {/* 4 KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="glass-card rounded-2xl border p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-ink-muted">
              Total de Cliques no Site
            </span>
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-brand-soft text-brand-text">
              <MousePointerClick className="h-4.5 w-4.5" />
            </span>
          </div>
          <p className="mt-3 font-display text-3xl font-extrabold tracking-tight text-ink tabular-nums">
            {loading && !data ? '—' : (data?.kpis.totalClicks ?? 0).toLocaleString('pt-BR')}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            {topChannel
              ? `Principal canal: ${topChannel.channel} (${topChannel.percentage}%)`
              : 'Interações registradas no período'}
          </p>
        </div>

        <div className="glass-card rounded-2xl border p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-ink-muted">
              Cliques em Modelos
            </span>
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-brand-soft text-brand-text">
              <Bike className="h-4.5 w-4.5" />
            </span>
          </div>
          <p className="mt-3 font-display text-3xl font-extrabold tracking-tight text-ink tabular-nums">
            {loading && !data ? '—' : (data?.kpis.modelClicks ?? 0).toLocaleString('pt-BR')}
          </p>
          <p className="mt-1 truncate text-xs text-ink-muted">
            {topModel
              ? `Mais procurada: ${topModel.modelName}`
              : 'Seleções e visualizações de motos'}
          </p>
        </div>

        <div className="glass-card rounded-2xl border p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-ink-muted">
              Cliques no WhatsApp
            </span>
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              <MessageCircle className="h-4.5 w-4.5" />
            </span>
          </div>
          <p className="mt-3 font-display text-3xl font-extrabold tracking-tight text-ink tabular-nums">
            {loading && !data ? '—' : (data?.kpis.whatsappClicks ?? 0).toLocaleString('pt-BR')}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            {data && data.kpis.modelClicks > 0
              ? `Conversão média sobre modelos: ${Math.min(
                  100,
                  Number(((data.kpis.whatsappClicks / data.kpis.modelClicks) * 100).toFixed(1))
                )}%`
              : 'Agendamentos iniciados no WhatsApp'}
          </p>
        </div>

        <div className="glass-card rounded-2xl border p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-ink-muted">
              Cliques em Como Chegar
            </span>
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/15 text-blue-700 dark:text-blue-300">
              <MapPin className="h-4.5 w-4.5" />
            </span>
          </div>
          <p className="mt-3 font-display text-3xl font-extrabold tracking-tight text-ink tabular-nums">
            {loading && !data ? '—' : (data?.kpis.unitsClicks ?? 0).toLocaleString('pt-BR')}
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            Acessos a unidades, mapa e rotas
          </p>
        </div>
      </section>

      {/* Bento Grid: Ranking de Motos Mais Clicadas + Distribuição por Origem */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Ranking de Motos Mais Clicadas */}
        <div className="glass-card rounded-2xl border p-5 sm:p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-4">
            <div>
              <h3 className="flex items-center gap-2 font-display text-base font-extrabold text-ink sm:text-lg">
                <BarChart3 className="h-4.5 w-4.5 text-brand-text" />
                Ranking de Motos Mais Clicadas
              </h3>
              <p className="mt-0.5 text-xs text-ink-muted">
                Cliques no modelo, conversões no WhatsApp e de onde vieram os acessos de cada motocicleta.
              </p>
            </div>
            {data && data.modelRanking.length > 0 && (
              <span className="glass-pill rounded-full border px-2.5 py-1 text-[11px] font-bold text-ink tabular-nums">
                {data.modelRanking.length} {data.modelRanking.length === 1 ? 'modelo' : 'modelos'}
              </span>
            )}
          </div>

          {!data || data.modelRanking.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
              <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft text-brand-text">
                <Bike className="h-6 w-6" />
              </span>
              <p className="mt-3 font-display text-sm font-bold text-ink">
                Nenhum clique em modelos registrado neste filtro
              </p>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-ink-muted">
                Assim que os clientes navegarem pelo carrossel, pesquisarem modelos, simularem na calculadora ou clicarem em Agendar no WhatsApp, o ranking detalhado por origem aparecerá aqui.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              {data.modelRanking.map((item, idx) => {
                const matchedModel = item.modelId ? modelLookup.get(item.modelId) : undefined;
                return (
                  <div
                    key={`${item.modelId ?? 'name'}-${item.modelName}`}
                    className="glass-soft rounded-2xl border p-4 transition-all hover:border-brand/35"
                  >
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-display text-xs font-extrabold tabular-nums ${
                            idx === 0
                              ? 'bg-brand text-on-brand'
                              : idx === 1
                                ? 'bg-ink text-on-ink'
                                : 'border border-border bg-card text-ink'
                          }`}
                        >
                          #{idx + 1}
                        </span>

                        {matchedModel?.image_url && (
                          <div className="hidden h-10 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-white p-0.5 sm:flex">
                            <img
                              src={matchedModel.image_url}
                              alt={item.modelName}
                              referrerPolicy="no-referrer"
                              className="h-full w-full object-contain"
                            />
                          </div>
                        )}

                        <div className="min-w-0">
                          <h4 className="truncate font-display text-sm font-extrabold text-ink sm:text-[15px]">
                            {item.modelName}
                          </h4>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted tabular-nums">
                            <span>
                              <strong className="font-bold text-ink">{item.modelViews}</strong> visualizações/seleções
                            </span>
                            <span>·</span>
                            <span className="text-emerald-700 dark:text-emerald-300">
                              <strong className="font-bold">{item.whatsappClicks}</strong> WhatsApp
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2 self-start sm:self-center">
                        <span className="rounded-xl border border-emerald-500/30 bg-emerald-500/12 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                          {item.conversionRate}% conv. WhatsApp
                        </span>
                      </div>
                    </div>

                    {/* Barra empilhada + Percentuais de Origem desta moto */}
                    {item.origins.length > 0 && (
                      <div className="mt-3 space-y-2 border-t border-border/50 pt-2.5">
                        <div className="flex h-2 w-full overflow-hidden rounded-full bg-surface-neutral">
                          {item.origins.map((orig) => (
                            <div
                              key={orig.channel}
                              style={{ width: `${Math.max(4, orig.percentage)}%` }}
                              title={`${orig.channel}: ${orig.percentage}% (${orig.count})`}
                              className={`h-full transition-all ${getChannelColorClass(orig.channel)}`}
                            />
                          ))}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-ink-muted">Origem:</span>
                          {item.origins.map((orig) => (
                            <span
                              key={orig.channel}
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${getChannelBadgeStyle(
                                orig.channel
                              )}`}
                            >
                              <span>{orig.percentage}%</span>
                              <span>{orig.channel}</span>
                              <span className="opacity-70">({orig.count})</span>
                            </span>
                          ))}
                        </div>
                        {item.topCampaigns.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-muted">
                              <Tag className="h-3 w-3 text-brand-text" />
                              Campanhas:
                            </span>
                            {item.topCampaigns.map((camp) => (
                              <span
                                key={camp.campaign}
                                className="rounded-md border border-border bg-card/85 px-2 py-0.5 font-mono text-[11px] font-medium text-ink tabular-nums"
                              >
                                {camp.campaign} ({camp.count})
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Distribuição Geral por Canal de Origem */}
        <div className="glass-card rounded-2xl border p-5 sm:p-6 lg:col-span-5">
          <div className="border-b border-border/60 pb-4">
            <h3 className="flex items-center gap-2 font-display text-base font-extrabold text-ink sm:text-lg">
              <Globe className="h-4.5 w-4.5 text-brand-text" />
              Distribuição Geral por Canal
            </h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              Canais que trazem mais volume de cliques e os que mais geram agendamentos no WhatsApp.
            </p>
          </div>

          {!data || data.channelDistribution.length === 0 ? (
            <div className="py-12 text-center text-xs text-ink-muted">
              Sem registros de canais neste período.
            </div>
          ) : (
            <div className="mt-4 space-y-3.5">
              {data.channelDistribution.map((ch) => (
                <div key={ch.channel} className="glass-soft rounded-xl border p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-extrabold text-ink sm:text-sm">
                      {ch.channel}
                    </span>
                    <span className="shrink-0 font-display text-sm font-extrabold text-ink tabular-nums">
                      {ch.percentage}%{' '}
                      <span className="text-xs font-normal text-ink-muted">
                        ({ch.totalClicks} cliques)
                      </span>
                    </span>
                  </div>

                  <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-surface-neutral">
                    <div
                      style={{ width: `${Math.max(4, ch.percentage)}%` }}
                      className={`h-full rounded-full transition-all ${getChannelColorClass(
                        ch.channel
                      )}`}
                    />
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted tabular-nums">
                    <span>
                      Modelos: <strong className="text-ink">{ch.modelViews}</strong> · Como chegar:{' '}
                      <strong className="text-ink">{ch.unitsClicks}</strong>
                    </span>
                    <span className="font-bold text-emerald-700 dark:text-emerald-300">
                      {ch.whatsappClicks} WhatsApp ({ch.conversionRate}% conv.)
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Dica prática de UTMs para campanhas pagas */}
          <div className="mt-5 rounded-xl border border-brand/20 bg-brand-soft/55 p-3.5 text-xs text-ink">
            <p className="flex items-center gap-1.5 font-bold text-brand-text">
              <Info className="h-3.5 w-3.5 shrink-0" />
              Dica para seus anúncios patrocinados
            </p>
            <p className="mt-1 leading-relaxed text-ink-muted">
              Nos links do Instagram, Facebook Ads ou Google Ads, adicione parâmetros UTM para identificar cada campanha com precisão:
            </p>
            <code className="mt-2 block overflow-x-auto rounded-lg border border-border bg-card/90 px-2.5 py-1.5 font-mono text-[11px] text-ink">
              ?utm_source=instagram&amp;utm_medium=ads&amp;utm_campaign=revisao_pop110i
            </code>
          </div>
        </div>
      </section>

      {/* Detalhamento de Campanhas UTM (quando houver tráfego tagueado) */}
      {data && data.campaignBreakdown.length > 0 && (
        <section className="glass-card rounded-2xl border p-5 sm:p-6">
          <div className="border-b border-border/60 pb-3.5">
            <h3 className="flex items-center gap-2 font-display text-base font-extrabold text-ink">
              <Tag className="h-4.5 w-4.5 text-brand-text" />
              Desempenho por Campanha (utm_campaign)
            </h3>
            <p className="mt-0.5 text-xs text-ink-muted">
              Acompanhamento direto dos links patrocinados e campanhas com parâmetros UTM identificados na sessão.
            </p>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead>
                <tr className="border-b border-border text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                  <th className="py-2.5 pr-4">Campanha</th>
                  <th className="py-2.5 pr-4">Canal</th>
                  <th className="py-2.5 pr-4">Origem / Mídia</th>
                  <th className="py-2.5 pr-4 text-right">Cliques Totais</th>
                  <th className="py-2.5 pr-4 text-right">Cliques Modelos</th>
                  <th className="py-2.5 pr-4 text-right">WhatsApp</th>
                  <th className="py-2.5 text-right">Conversão</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {data.campaignBreakdown.map((camp) => (
                  <tr
                    key={`${camp.campaign}-${camp.channel}-${camp.utmSource}-${camp.utmMedium}`}
                    className="hover:bg-surface/40"
                  >
                    <td className="py-2.5 pr-4 font-mono font-bold text-ink">{camp.campaign}</td>
                    <td className="py-2.5 pr-4">
                      <span
                        className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getChannelBadgeStyle(
                          camp.channel
                        )}`}
                      >
                        {camp.channel}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 text-ink-muted">
                      {[camp.utmSource, camp.utmMedium].filter(Boolean).join(' / ') || '—'}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-bold text-ink tabular-nums">
                      {camp.totalClicks}
                    </td>
                    <td className="py-2.5 pr-4 text-right text-ink tabular-nums">
                      {camp.modelViews}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                      {camp.whatsappClicks}
                    </td>
                    <td className="py-2.5 text-right font-bold text-ink tabular-nums">
                      {camp.conversionRate}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Modal de confirmação para limpar registros */}
      {confirmClearOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-4 backdrop-blur-xs"
          onClick={() => !clearing && setConfirmClearOpen(false)}
        >
          <div
            className="glass-card w-full max-w-md rounded-2xl border p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-text">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-base font-bold text-ink">
                  Limpar histórico de cliques e origem?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                  Todos os registros salvos na aba Cliques &amp; Origem serão removidos permanentemente do banco de dados. Recomendamos exportar CSV ou JSON antes caso queira guardar o histórico.
                </p>
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={clearing}
                onClick={() => setConfirmClearOpen(false)}
                className="glass-pill cursor-pointer rounded-xl border px-4 py-2 text-xs font-bold text-ink"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={clearing}
                onClick={() => void handleClearRecords()}
                className="cursor-pointer rounded-xl bg-brand px-4 py-2 text-xs font-bold text-on-brand hover:bg-brand-hover disabled:opacity-60"
              >
                {clearing ? 'Limpando...' : 'Sim, limpar tudo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
