import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { DailyMetricPoint, RelatorioFilters, RelatorioPayload } from "../../types/relatorio";
import {
  createDefaultRelatorioFilters,
  createEmptyRelatorioPayload,
  formatCurrencyBRL,
  formatRelatorioLastUpdated,
  getMonthRangeBahia,
  RelatorioSyncError,
  syncRelatorioFromServer,
} from "../../utils/relatorioSync";
import { getTodayBahiaIsoDate, isAllowedTecnico, isValidIsoDateString } from "../../utils/boxNormalize";
import type { PanelPageSeoConfig } from "../../types";

export interface RelatorioPageProps {
  logoUrl?: string;
  isAdminLoggedIn?: boolean;
  seoConfig?: PanelPageSeoConfig | null;
  onNavigate: (path: string) => void;
  onPanelAuthExpired?: () => void;
  onLogoutPanel?: () => void;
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

function RodaleveLogoFallback() {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div
        aria-hidden="true"
        className="h-9 w-9 rounded-lg bg-[#C8102E] flex items-center justify-center shrink-0"
      >
        <span className="text-white font-black text-lg leading-none tracking-tight">R</span>
      </div>
      <div className="flex flex-col leading-none">
        <span className="text-xl font-black tracking-tight text-[#C8102E]">RODALEVE</span>
        <span className="text-[8px] font-bold uppercase tracking-widest text-slate-400 mt-0.5">
          ESPECIALISTA EM CONSÓRCIO
        </span>
      </div>
    </div>
  );
}

function buildMonthOptions(): Array<{ value: string; label: string }> {
  const today = getTodayBahiaIsoDate();
  const [currYear, currMonth] = today.split("-").map(Number);
  const formatter = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric" });
  const options: Array<{ value: string; label: string }> = [{ value: "ALL", label: "Todos" }];

  for (let i = 0; i < 18; i += 1) {
    const d = new Date(Date.UTC(currYear, currMonth - 1 - i, 15));
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const rawLabel = formatter.format(d);
    const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
    options.push({ value: `${y}-${m}`, label });
  }
  return options;
}

interface DailyBarChartProps {
  title: string;
  subtitle: string;
  data: DailyMetricPoint[];
  mode: "currency" | "integer";
  accentColor: string;
}

function DailyBarChart({ title, subtitle, data, mode, accentColor }: DailyBarChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const values = useMemo(
    () => data.map((d) => (mode === "currency" ? d.faturamento : d.passagens)),
    [data, mode]
  );
  const maxVal = useMemo(() => {
    const rawMax = Math.max(0, ...values);
    if (rawMax <= 0) return mode === "currency" ? 1000 : 10;
    return rawMax * 1.12;
  }, [values, mode]);

  const hasNonZero = useMemo(() => values.some((v) => v > 0), [values]);
  const hoveredPoint = hoveredIdx !== null ? data[hoveredIdx] : null;

  const formatAxisTick = (val: number) => {
    if (mode === "integer") return String(Math.round(val));
    if (val >= 1000) return `R$ ${(val / 1000).toFixed(val >= 10000 ? 0 : 1)}k`;
    return `R$ ${Math.round(val)}`;
  };

  const chartHeight = 200;
  const chartWidth = Math.max(560, data.length * 24);
  const barWidth = data.length > 0 ? Math.max(8, Math.min(24, (chartWidth - 24) / data.length - 6)) : 16;

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>
        {hoveredPoint ? (
          <div className="text-xs font-semibold text-slate-800 tabular-nums">
            {hoveredPoint.label} ·{" "}
            {mode === "currency"
              ? formatCurrencyBRL(hoveredPoint.faturamento)
              : `${hoveredPoint.passagens} ${hoveredPoint.passagens === 1 ? "passagem" : "passagens"}`}
          </div>
        ) : (
          <div className="text-xs text-slate-400 tabular-nums">
            {data.length > 0 ? `${data.length} dia(s)` : "Sem período"}
          </div>
        )}
      </div>

      {!hasNonZero ? (
        <div className="h-[220px] flex items-center justify-center rounded-md border border-dashed border-slate-200 bg-slate-50/50 text-xs text-slate-400">
          Nenhum dado diário registrado para o período e filtros selecionados.
        </div>
      ) : (
        <div className="flex gap-3 items-stretch">
          <div className="flex flex-col justify-between text-[10px] text-slate-400 tabular-nums py-1 text-right shrink-0 w-14">
            <span>{formatAxisTick(maxVal)}</span>
            <span>{formatAxisTick(maxVal * 0.5)}</span>
            <span>{mode === "currency" ? "R$ 0" : "0"}</span>
          </div>

          <div className="flex-1 overflow-x-auto pb-1">
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight + 28}`}
              className="w-full min-w-[440px] h-[228px] overflow-visible"
              role="img"
              aria-label={title}
            >
              {[0, 0.5, 1].map((ratio) => {
                const y = Math.round(chartHeight - chartHeight * ratio) + 0.5;
                return (
                  <line
                    key={ratio}
                    x1={0}
                    y1={y}
                    x2={chartWidth}
                    y2={y}
                    stroke="#e2e8f0"
                    strokeDasharray={ratio === 0 ? undefined : "3 3"}
                  />
                );
              })}

              {data.map((point, idx) => {
                const val = mode === "currency" ? point.faturamento : point.passagens;
                const slotW = chartWidth / data.length;
                const x = idx * slotW + (slotW - barWidth) / 2;
                const barH = val > 0 ? Math.max(3, (val / maxVal) * chartHeight) : 0;
                const y = chartHeight - barH;
                const isHovered = hoveredIdx === idx;
                const showLabel =
                  data.length <= 16 || idx === 0 || idx === data.length - 1 || idx % 3 === 0;

                return (
                  <g
                    key={point.dateIso}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={idx * slotW}
                      y={0}
                      width={slotW}
                      height={chartHeight}
                      fill="transparent"
                    />
                    {barH > 0 && (
                      <rect
                        x={x}
                        y={y}
                        width={barWidth}
                        height={barH}
                        rx={3}
                        fill={accentColor}
                        opacity={hoveredIdx === null || isHovered ? 1 : 0.45}
                      />
                    )}
                    {showLabel && (
                      <text
                        x={idx * slotW + slotW / 2}
                        y={chartHeight + 18}
                        textAnchor="middle"
                        fontSize="10"
                        fill={isHovered ? "#0f172a" : "#64748b"}
                        fontWeight={isHovered ? "600" : "400"}
                      >
                        {point.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}

export function RelatorioPage({
  logoUrl,
  seoConfig,
  onNavigate,
  onLogoutPanel,
}: RelatorioPageProps) {
  const [filters, setFilters] = useState<RelatorioFilters>(() => createDefaultRelatorioFilters());
  const [draftFilters, setDraftFilters] = useState<RelatorioFilters>(() => createDefaultRelatorioFilters());
  const [reportData, setReportData] = useState<RelatorioPayload>(() =>
    createEmptyRelatorioPayload(createDefaultRelatorioFilters())
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{
    kind: "warning" | "error";
    title: string;
    message: string;
  } | null>(null);
  const [logoImgFailed, setLogoImgFailed] = useState(false);

  const mountedRef = useRef(true);
  const syncInFlightRef = useRef(false);
  const pendingFiltersRef = useRef<RelatorioFilters | null>(null);
  const filtersRef = useRef<RelatorioFilters>(filters);
  filtersRef.current = filters;
  const draftFiltersRef = useRef<RelatorioFilters>(draftFilters);
  draftFiltersRef.current = draftFilters;

  const monthOptions = useMemo(() => buildMonthOptions(), []);
  const resolvedLogoSrc = useMemo(() => resolveSafeLogoSrc(logoUrl), [logoUrl]);

  useEffect(() => {
    setLogoImgFailed(false);
  }, [resolvedLogoSrc]);

  const executarSync = useCallback(async (targetFilters?: RelatorioFilters) => {
    const activeFilters = targetFilters || filtersRef.current;

    if (syncInFlightRef.current) {
      pendingFiltersRef.current = activeFilters;
      return;
    }

    syncInFlightRef.current = true;
    setIsSyncing(true);

    try {
      const payload = await syncRelatorioFromServer(activeFilters);
      if (!mountedRef.current) return;
      setReportData(payload);
      setSyncNotice(null);
    } catch (err) {
      if (!mountedRef.current) return;

      if (err instanceof RelatorioSyncError && err.isPanelAuthRequired) {
        setSyncNotice({
          kind: "warning",
          title: "Sessão do painel expirada: ",
          message:
            "Os indicadores exibidos foram mantidos. Recarregue a página ou clique em Sair para autenticar novamente.",
        });
        return;
      }

      if (err instanceof RelatorioSyncError && err.partialFilterOptions) {
        const partial = err.partialFilterOptions;
        setReportData((prev) => ({
          ...prev,
          filterOptions: {
            consultores: partial.consultores?.length
              ? Array.from(new Set([...prev.filterOptions.consultores, ...partial.consultores])).sort(
                  (a, b) => a.localeCompare(b, "pt-BR")
                )
              : prev.filterOptions.consultores,
            tecnicos: partial.tecnicos?.length
              ? Array.from(new Set([...prev.filterOptions.tecnicos, ...partial.tecnicos])).sort(
                  (a, b) => a.localeCompare(b, "pt-BR")
                )
              : prev.filterOptions.tecnicos,
            tiposOs: partial.tiposOs?.length
              ? Array.from(new Set([...prev.filterOptions.tiposOs, ...partial.tiposOs])).sort(
                  (a, b) => a.localeCompare(b, "pt-BR")
                )
              : prev.filterOptions.tiposOs,
          },
        }));
      }

      const isTokenLocked =
        (err instanceof RelatorioSyncError && err.isTokenLocked) ||
        (err instanceof Error && /409|locked/i.test(err.message));
      const isAuthOrConfig =
        (err instanceof RelatorioSyncError &&
          (err.isAuthError || err.isForbidden || err.isTokenMissing || err.isConfigMissing)) ||
        (err instanceof Error && /\b401\b|\b403\b|expirad|não configurad/i.test(err.message));

      if (isTokenLocked) {
        setSyncNotice({
          kind: "warning",
          title: "Sincronização ocupada (HTTP 409): ",
          message:
            "Uma atualização já está em andamento no MicroWork. Os indicadores exibidos foram mantidos — tente novamente em instantes.",
        });
      } else if (isAuthOrConfig) {
        const errMsg = err instanceof Error ? err.message : "Falha de autenticação no MicroWork.";
        const stagePrefix =
          err instanceof RelatorioSyncError && err.stage ? `[Etapa: ${err.stage}] ` : "";
        setSyncNotice({
          kind: "warning",
          title: "Integração MicroWork requer atenção: ",
          message: `${stagePrefix}${errMsg} Os dados exibidos permanecem preservados.`,
        });
      } else {
        const stagePrefix =
          err instanceof RelatorioSyncError && err.stage ? `[Etapa: ${err.stage}] ` : "";
        const errMsg =
          err instanceof Error && err.message
            ? err.message
            : "Não foi possível atualizar os dados da oficina no momento.";
        setSyncNotice({
          kind: "error",
          title: "Erro ao atualizar relatório: ",
          message: `${stagePrefix}${errMsg} Os dados anteriores na tela foram preservados.`,
        });
      }
    } finally {
      syncInFlightRef.current = false;
      if (mountedRef.current) {
        setIsSyncing(false);
        const queued = pendingFiltersRef.current;
        pendingFiltersRef.current = null;
        if (queued) {
          void executarSync(queued);
        }
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    document.title = seoConfig?.meta_title?.trim() || "Oficina — Relatório | Rodaleve";
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute(
        "content",
        seoConfig?.meta_description?.trim() ||
          "Oficina Rodaleve — Performance da oficina, serviços, mercadorias e rentabilidade de peças."
      );
    }
    const metaRobots = document.querySelector('meta[name="robots"]');
    if (metaRobots) {
      metaRobots.setAttribute("content", seoConfig?.robots_policy || "noindex, nofollow");
    }

    void executarSync(filtersRef.current);

    return () => {
      mountedRef.current = false;
    };
  }, [executarSync]);

  const applyFiltersAndSync = (nextFilters: RelatorioFilters) => {
    setFilters(nextFilters);
    setDraftFilters(nextFilters);
    filtersRef.current = nextFilters;
    draftFiltersRef.current = nextFilters;
    void executarSync(nextFilters);
  };

  const handleMonthChange = (nextMes: string) => {
    if (nextMes === "ALL") {
      setDraftFilters((prev) => ({
        ...prev,
        mes: "ALL",
      }));
      return;
    }
    const { dataInicial, dataFinal } = getMonthRangeBahia(nextMes);
    setDraftFilters((prev) => ({
      ...prev,
      mes: nextMes,
      dataInicial,
      dataFinal,
    }));
  };

  const handleDataInicialChange = (nextStart: string) => {
    if (!isValidIsoDateString(nextStart)) return;
    setDraftFilters((prev) => ({
      ...prev,
      mes: "ALL",
      dataInicial: nextStart,
      dataFinal: nextStart > prev.dataFinal ? nextStart : prev.dataFinal,
    }));
  };

  const handleDataFinalChange = (nextEnd: string) => {
    if (!isValidIsoDateString(nextEnd)) return;
    setDraftFilters((prev) => ({
      ...prev,
      mes: "ALL",
      dataInicial: nextEnd < prev.dataInicial ? nextEnd : prev.dataInicial,
      dataFinal: nextEnd,
    }));
  };

  const handleApplyFiltersSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    applyFiltersAndSync(draftFiltersRef.current);
  };

  const handleResetFilters = () => {
    const defaults = createDefaultRelatorioFilters();
    applyFiltersAndSync(defaults);
  };

  const defaultFilters = useMemo(() => createDefaultRelatorioFilters(), []);
  const hasCustomFilters =
    draftFilters.mes !== defaultFilters.mes ||
    draftFilters.dataInicial !== defaultFilters.dataInicial ||
    draftFilters.dataFinal !== defaultFilters.dataFinal ||
    draftFilters.consultor !== "TODOS" ||
    draftFilters.tecnico !== "TODOS" ||
    draftFilters.tipoOs !== "TODOS";

  const hasPendingFilterChanges =
    draftFilters.mes !== filters.mes ||
    draftFilters.dataInicial !== filters.dataInicial ||
    draftFilters.dataFinal !== filters.dataFinal ||
    draftFilters.consultor !== filters.consultor ||
    draftFilters.tecnico !== filters.tecnico ||
    draftFilters.tipoOs !== filters.tipoOs;

  const handleAtualizarDados = () => {
    if (syncInFlightRef.current || isSyncing) return;
    applyFiltersAndSync(draftFiltersRef.current);
  };

  const { summary, mixMercadorias, serieDiaria, performanceConsultor, performanceTecnico, topProdutos, rentabilidadePecas, filterOptions } =
    reportData;

  return (
    <div className="min-h-screen bg-[#f8f9fa] text-slate-800 flex flex-col font-sans antialiased">
      {/* Cabeçalho Top Bar */}
      <header className="bg-white border-b border-slate-200 px-6 py-3.5">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-6">
          {/* Zona 1: Marca Rodaleve + Título Oficina */}
          <div className="flex items-center gap-4 min-w-0">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                onNavigate("/");
              }}
              className="flex items-center shrink-0"
            >
              {resolvedLogoSrc && !logoImgFailed ? (
                <img
                  src={resolvedLogoSrc}
                  alt="Rodaleve"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoImgFailed(true)}
                  className="h-10 w-auto max-w-[180px] object-contain select-none"
                />
              ) : (
                <RodaleveLogoFallback />
              )}
            </a>
            <div className="h-8 w-px bg-slate-200 shrink-0" />
            <div className="min-w-0">
              <h1 className="text-lg font-bold tracking-tight text-slate-900 leading-tight whitespace-nowrap">
                Oficina
              </h1>
              <p className="text-xs text-slate-500 truncate">
                Performance da oficina, serviços e mercadorias
              </p>
            </div>
          </div>

          {/* Zona 2: Navegação limpa */}
          <nav className="flex items-center gap-5 text-sm font-medium text-slate-600 overflow-x-auto no-scrollbar">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                onNavigate("/");
              }}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent"
            >
              Voltar para o Site (Tabela de Revisões)
            </a>
            <a
              href="/box"
              onClick={(e) => {
                e.preventDefault();
                onNavigate("/box");
              }}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent"
            >
              BOX
            </a>
            <a
              href="/relatorio"
              onClick={(e) => {
                e.preventDefault();
                onNavigate("/relatorio");
              }}
              className="text-slate-900 font-semibold whitespace-nowrap shrink-0 py-1 border-b-2 border-[#C8102E]"
            >
              Relatório
            </a>
            <a
              href="/gestor"
              onClick={(e) => {
                e.preventDefault();
                onNavigate("/gestor");
              }}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 border-transparent"
            >
              Ir para o Gestor
            </a>
          </nav>

          {/* Zona 3: Última atualização + Botão Atualizar Dados */}
          <div className="flex items-center gap-4 shrink-0">
            <div className="text-right leading-tight">
              <div className="text-[11px] text-slate-400">Última atualização</div>
              <div className="text-xs font-semibold text-slate-700 tabular-nums">
                {formatRelatorioLastUpdated(reportData.lastUpdatedAt)}
              </div>
            </div>

            <button
              type="button"
              onClick={handleAtualizarDados}
              disabled={isSyncing}
              aria-busy={isSyncing}
              className="h-9 px-4 rounded-md bg-[#C8102E] hover:bg-[#A50D25] disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`} />
              {isSyncing ? "Atualizando..." : "Atualizar Dados"}
            </button>
            {onLogoutPanel && (
              <button
                type="button"
                onClick={onLogoutPanel}
                title="Encerrar sessão do painel Relatório"
                className="h-9 px-3 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                Sair
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Conteúdo Principal */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6 space-y-6">
        {/* Barra de Filtros */}
        <section className="bg-white border border-slate-200 rounded-lg p-4">
          <form onSubmit={handleApplyFiltersSubmit} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 items-end">
              <div className="flex flex-col gap-1">
                <label htmlFor="relatorio-mes" className="text-[11px] font-semibold text-slate-500">
                  MÊS
                </label>
                <select
                  id="relatorio-mes"
                  value={draftFilters.mes}
                  onChange={(e) => handleMonthChange(e.target.value)}
                  className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-slate-400"
                >
                  {monthOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="relatorio-inicio" className="text-[11px] font-semibold text-slate-500">
                  DATA INICIAL
                </label>
                <input
                  id="relatorio-inicio"
                  type="date"
                  value={draftFilters.dataInicial}
                  onChange={(e) => handleDataInicialChange(e.target.value)}
                  className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 tabular-nums focus:outline-none focus:border-slate-400"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="relatorio-fim" className="text-[11px] font-semibold text-slate-500">
                  DATA FINAL
                </label>
                <input
                  id="relatorio-fim"
                  type="date"
                  value={draftFilters.dataFinal}
                  onChange={(e) => handleDataFinalChange(e.target.value)}
                  className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 tabular-nums focus:outline-none focus:border-slate-400"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="relatorio-consultor" className="text-[11px] font-semibold text-slate-500">
                  CONSULTOR
                </label>
                <select
                  id="relatorio-consultor"
                  value={draftFilters.consultor}
                  onChange={(e) =>
                    setDraftFilters((prev) => ({ ...prev, consultor: e.target.value }))
                  }
                  className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-slate-400"
                >
                  <option value="TODOS">Todos</option>
                  {filterOptions.consultores.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="relatorio-tecnico" className="text-[11px] font-semibold text-slate-500">
                  TÉCNICO
                </label>
                <select
                  id="relatorio-tecnico"
                  value={draftFilters.tecnico}
                  onChange={(e) =>
                    setDraftFilters((prev) => ({ ...prev, tecnico: e.target.value }))
                  }
                  className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-slate-400"
                >
                  <option value="TODOS">Todos</option>
                  {filterOptions.tecnicos
                    .filter((t) => isAllowedTecnico(t))
                    .map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <label htmlFor="relatorio-tipo-os" className="text-[11px] font-semibold text-slate-500">
                    TIPO DE O.S.
                  </label>
                  {hasCustomFilters && (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="text-[11px] font-medium text-[#C8102E] hover:underline cursor-pointer"
                    >
                      Restaurar
                    </button>
                  )}
                </div>
                <select
                  id="relatorio-tipo-os"
                  value={draftFilters.tipoOs}
                  onChange={(e) =>
                    setDraftFilters((prev) => ({ ...prev, tipoOs: e.target.value }))
                  }
                  className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-slate-400"
                >
                  <option value="TODOS">Todos</option>
                  {filterOptions.tiposOs.map((tp) => (
                    <option key={tp} value={tp}>
                      {tp}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={isSyncing}
                  className={`h-9 w-full rounded-md px-3 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
                    hasPendingFilterChanges
                      ? "bg-[#C8102E] hover:bg-[#A50D25] text-white"
                      : "bg-slate-900 hover:bg-slate-800 text-white"
                  }`}
                >
                  {isSyncing ? "Consultando..." : "Aplicar filtros"}
                </button>
              </div>
            </div>
          </form>
        </section>

        {syncNotice && (
          <section
            role={syncNotice.kind === "warning" ? "status" : "alert"}
            className={`rounded-lg px-4 py-3 flex items-center justify-between gap-4 text-xs border ${
              syncNotice.kind === "warning"
                ? "bg-amber-50 border-amber-200 text-amber-800"
                : "bg-red-50 border-red-200 text-red-700"
            }`}
          >
            <div>
              <span className="font-bold">{syncNotice.title}</span>
              <span>{syncNotice.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setSyncNotice(null)}
              className="font-semibold shrink-0 cursor-pointer hover:underline"
            >
              Fechar
            </button>
          </section>
        )}

        {/* 6 Cards Principais */}
        <section aria-label="Resumo financeiro da oficina">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold tracking-wide text-slate-500">
                VENDAS GERAIS
              </div>
              <div className="text-xl font-bold text-slate-900 tabular-nums mt-2">
                {formatCurrencyBRL(summary.vendasGerais)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">Total faturado no período</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold tracking-wide text-slate-500">
                VENDAS DE MÃO DE OBRA
              </div>
              <div className="text-xl font-bold text-slate-900 tabular-nums mt-2">
                {formatCurrencyBRL(summary.vendasMaoDeObra)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">Serviços + revisões</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold tracking-wide text-slate-500">
                VENDAS DE MERCADORIAS
              </div>
              <div className="text-xl font-bold text-slate-900 tabular-nums mt-2">
                {formatCurrencyBRL(summary.vendasMercadorias)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">Peças e itens vendidos</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold tracking-wide text-slate-500">
                PASSAGENS
              </div>
              <div className="text-xl font-bold text-slate-900 tabular-nums mt-2">
                {summary.passagens.toLocaleString("pt-BR")}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                Quantidade informada pelo MicroWork
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold tracking-wide text-slate-500">
                TICKET POR PASSAGEM
              </div>
              <div className="text-xl font-bold text-slate-900 tabular-nums mt-2">
                {formatCurrencyBRL(summary.ticketPorPassagem)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">Vendas gerais ÷ passagens</div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-[11px] font-semibold tracking-wide text-slate-500">
                REVISÕES
              </div>
              <div className="text-xl font-bold text-slate-900 tabular-nums mt-2">
                {formatCurrencyBRL(summary.revisoes)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">Receita de revisão</div>
            </div>
          </div>
        </section>

        {/* Mix de Mercadorias */}
        <section className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-bold text-slate-900">Mix de Mercadorias</h2>
            <span className="text-xs text-slate-400">Distribuição por categoria e unidades</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {mixMercadorias.map((cat) => (
              <div
                key={cat.key}
                className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col justify-between"
              >
                <div className="text-[11px] font-semibold tracking-wide text-slate-500">
                  {cat.label}
                </div>
                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <span className="text-lg font-bold text-slate-900 tabular-nums">
                    {formatCurrencyBRL(cat.valor)}
                  </span>
                  <span className="text-xs font-medium text-slate-500 tabular-nums">
                    {cat.unidades.toLocaleString("pt-BR")} un.
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Gráficos Diários */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <DailyBarChart
            title="Faturamento por dia"
            subtitle="Valores consolidados por dia em moeda (R$)"
            data={serieDiaria}
            mode="currency"
            accentColor="#C8102E"
          />
          <DailyBarChart
            title="Passagens por dia"
            subtitle="Contagem diária de passagens na oficina"
            data={serieDiaria}
            mode="integer"
            accentColor="#0f172a"
          />
        </section>

        {/* Tabelas de Performance (Consultor e Técnico) */}
        <section className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {/* Performance por Consultor */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Performance por Consultor</h2>
              <span className="text-xs text-slate-400 tabular-nums">
                {performanceConsultor.length} registro(s)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Consultor</th>
                    <th className="py-2.5 px-3 text-right">Passagens</th>
                    <th className="py-2.5 px-3 text-right">Vendas</th>
                    <th className="py-2.5 px-3 text-right">Mão de Obra</th>
                    <th className="py-2.5 px-4 text-right">Mercadorias</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {performanceConsultor.map((row) => (
                    <tr key={row.nome} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-4 font-medium text-slate-800">{row.nome}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                        {row.passagens.toLocaleString("pt-BR")}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-slate-900">
                        {formatCurrencyBRL(row.vendas)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                        {formatCurrencyBRL(row.maoDeObra)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-slate-700">
                        {formatCurrencyBRL(row.mercadorias)}
                      </td>
                    </tr>
                  ))}
                  {performanceConsultor.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400 text-xs">
                        {isSyncing
                          ? "Carregando performance por consultor..."
                          : "Nenhum registro por consultor encontrado no período."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Performance por Técnico */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Performance por Técnico</h2>
              <span className="text-xs text-slate-400 tabular-nums">
                {performanceTecnico.length} registro(s)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Técnico</th>
                    <th className="py-2.5 px-3 text-right">Passagens</th>
                    <th className="py-2.5 px-3 text-right">Vendas</th>
                    <th className="py-2.5 px-3 text-right">Mão de Obra</th>
                    <th className="py-2.5 px-4 text-right">Mercadorias</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {performanceTecnico.map((row) => (
                    <tr key={row.nome} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-4 font-medium text-slate-800">{row.nome}</td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                        {row.passagens.toLocaleString("pt-BR")}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-slate-900">
                        {formatCurrencyBRL(row.vendas)}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                        {formatCurrencyBRL(row.maoDeObra)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-slate-700">
                        {formatCurrencyBRL(row.mercadorias)}
                      </td>
                    </tr>
                  ))}
                  {performanceTecnico.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-400 text-xs">
                        {isSyncing
                          ? "Carregando performance por técnico..."
                          : "Nenhum registro por técnico encontrado no período."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Top Produtos */}
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Top Produtos</h2>
            <span className="text-xs text-slate-400 tabular-nums">
              {topProdutos.length} produto(s)
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4">Produto</th>
                  <th className="py-2.5 px-3">Categoria</th>
                  <th className="py-2.5 px-3 text-right">Quantidade</th>
                  <th className="py-2.5 px-4 text-right">Faturamento</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {topProdutos.map((prod, idx) => (
                  <tr
                    key={`${prod.produto}-${prod.categoria}-${idx}`}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-2.5 px-4 font-medium text-slate-800">{prod.produto}</td>
                    <td className="py-2.5 px-3 text-slate-600">{prod.categoria}</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                      {prod.quantidade.toLocaleString("pt-BR")}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-semibold text-slate-900">
                      {formatCurrencyBRL(prod.faturamento)}
                    </td>
                  </tr>
                ))}
                {topProdutos.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400 text-xs">
                      {isSyncing
                        ? "Carregando Top Produtos..."
                        : "Nenhum produto detalhado encontrado no período."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Rentabilidade de Peças */}
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">Rentabilidade de Peças</h2>
            <span className="text-xs text-slate-400">Apuração exclusiva da categoria Peças</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 pt-1">
            <div className="pt-3 sm:pt-0 sm:pr-4">
              <div className="text-[11px] font-semibold tracking-wide text-slate-500">
                FATURAMENTO DE PEÇAS
              </div>
              <div className="text-xl font-bold text-slate-900 tabular-nums mt-2">
                {formatCurrencyBRL(rentabilidadePecas.faturamentoPecas)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">Somente categoria Peças</div>
            </div>

            <div className="pt-3 sm:pt-0 sm:px-4">
              <div className="text-[11px] font-semibold tracking-wide text-slate-500">
                CMV DE PEÇAS
              </div>
              <div className="text-xl font-bold text-slate-900 tabular-nums mt-2">
                {formatCurrencyBRL(rentabilidadePecas.cmvPecas)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">Custo médio contábil</div>
            </div>

            <div className="pt-3 sm:pt-0 sm:px-4">
              <div className="text-[11px] font-semibold tracking-wide text-slate-500">
                LUCRO DE PEÇAS
              </div>
              <div className="text-xl font-bold text-emerald-700 tabular-nums mt-2">
                {formatCurrencyBRL(rentabilidadePecas.lucroPecas)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">Lucro informado pelo MicroWork</div>
            </div>

            <div className="pt-3 sm:pt-0 sm:pl-4">
              <div className="text-[11px] font-semibold tracking-wide text-slate-500">
                RENTABILIDADE DE PEÇAS
              </div>
              <div className="text-xl font-bold text-slate-900 tabular-nums mt-2">
                {rentabilidadePecas.rentabilidadePercent.toLocaleString("pt-BR", {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                })}
                %
              </div>
              <div className="text-[11px] text-slate-400 mt-1">Lucro ÷ faturamento</div>
            </div>
          </div>

          <p className="text-xs text-slate-500 pt-1 border-t border-slate-100">
            Nota: Os grupos <strong>Boutique</strong>, <strong>Acessórios</strong> (Originais e
            Não Originais), <strong>Pneus</strong>, <strong>Lubrificantes</strong> e{" "}
            <strong>Staff</strong> entram separadamente no Mix de Mercadorias e não compõem os
            indicadores de Rentabilidade de Peças.
          </p>
        </section>
      </main>

      {/* Rodapé discreto */}
      <footer className="border-t border-slate-200 bg-white px-6 py-3 text-[11px] text-slate-400">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>Rodaleve Honda · Relatório de Performance da Oficina</span>
          <span className="tabular-nums">
            Período: {filters.dataInicial} a {filters.dataFinal}
          </span>
        </div>
      </footer>
    </div>
  );
}

export default RelatorioPage;
