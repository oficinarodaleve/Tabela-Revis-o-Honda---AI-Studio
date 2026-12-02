import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BoxConsultorItem,
  BoxSyncError,
  BoxSyncTriggerType,
  fetchBoxConsultores,
  getFallbackConsultoresList,
  getTodayBahiaIsoDate,
  normalizeForSearch,
  OrdemServico,
  StatusOS,
  syncBoxFromMicroWork,
} from "../../utils/boxSync";
import {
  ALLOWED_TECNICO_NAMES,
  buildConsultorPeopleMap,
  type ExtraPersonLookupEntry,
  formatIsoDateToBR,
  getConsultorSearchTokens,
  getTecnicoSearchTokens,
  isAllowedTecnico,
  isValidIsoDateString,
  matchesConsultorFilter,
  matchesTecnicoFilter,
} from "../../utils/boxNormalize";

export type { OrdemServico, StatusOS };

export interface BoxPageProps {
  logoUrl?: string;
  onPanelAuthExpired?: () => void;
}

export type FilterColumnKey =
  | "ALL"
  | "status"
  | "previsao"
  | "os"
  | "tipo"
  | "cliente"
  | "veiculo"
  | "placa"
  | "consultor"
  | "solicitacao"
  | "tmo";

const FILTER_COLUMN_OPTIONS: Array<{ value: FilterColumnKey; label: string }> = [
  { value: "ALL", label: "Todas as colunas" },
  { value: "status", label: "STATUS" },
  { value: "previsao", label: "PREVISÃO" },
  { value: "os", label: "O.S." },
  { value: "tipo", label: "TIPO" },
  { value: "cliente", label: "CLIENTE" },
  { value: "veiculo", label: "VEÍCULO" },
  { value: "placa", label: "PLACA" },
  { value: "consultor", label: "CONSULTOR" },
  { value: "solicitacao", label: "SOLICITAÇÃO CLIENTE" },
  { value: "tmo", label: "TMO" },
];

const DEFAULT_RODALEVE_LOGO_SRC = "/rodaleve-gestor-logo.svg";
const AUTO_SYNC_INTERVAL_MS = 120_000;
const BOX_TIMEZONE = "America/Bahia";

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
    // Fallback para logo padrão do projeto
  }
  return DEFAULT_RODALEVE_LOGO_SRC;
}

function RodaleveLogoFallback() {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div
        aria-hidden="true"
        className="h-9 w-9 rounded-lg bg-[#C8102E] flex items-center justify-center shadow-2xs shrink-0"
      >
        <span className="text-white font-black text-lg leading-none tracking-tight">R</span>
      </div>
      <div className="flex flex-col leading-none">
        <span className="text-xl font-black tracking-tight text-red-600">RODALEVE</span>
        <span className="text-[8px] font-bold uppercase tracking-widest text-slate-400 mt-0.5">
          ESPECIALISTA EM CONSÓRCIO
        </span>
      </div>
    </div>
  );
}

function obterDataHoraFormatada() {
  const agora = new Date();
  return {
    hora: agora.toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: BOX_TIMEZONE,
    }),
    segundos: agora.toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      timeZone: BOX_TIMEZONE,
    }),
    data: agora.toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: BOX_TIMEZONE,
    }),
  };
}

function getColumnSearchText(
  item: OrdemServico,
  column: FilterColumnKey,
  extraPeopleMap?: Map<string, ExtraPersonLookupEntry>
): string {
  switch (column) {
    case "status":
      return `${item.status} ${item.statusDetalhe || ""}`;
    case "previsao":
      return item.previsao;
    case "os":
      return `${item.os} ${item.itensQtd || ""}`;
    case "tipo":
      return item.tipo;
    case "cliente":
      return item.cliente;
    case "veiculo":
      return item.veiculo;
    case "placa":
      return item.placa;
    case "consultor":
      return getConsultorSearchTokens(
        item.consultor || "—",
        item.consultorId,
        item.consultorCpf,
        item.consultorApelido,
        extraPeopleMap
      ).join(" ");
    case "solicitacao":
      return item.solicitacao;
    case "tmo":
      return item.tmo;
    default:
      return [
        item.status,
        item.statusDetalhe || "",
        item.previsao,
        item.os,
        item.itensQtd || "",
        item.tipo,
        item.cliente,
        item.veiculo,
        item.placa,
        ...getConsultorSearchTokens(
          item.consultor || "—",
          item.consultorId,
          item.consultorCpf,
          item.consultorApelido,
          extraPeopleMap
        ),
        item.solicitacao,
        item.tmo,
        ...getTecnicoSearchTokens(item.tecnico, item.tecnicoId),
      ].join(" ");
  }
}

export function BoxPage({ logoUrl, onPanelAuthExpired }: BoxPageProps) {
  const [ordens, setOrdens] = useState<OrdemServico[]>([]);
  const [consultoresCatalog, setConsultoresCatalog] = useState<BoxConsultorItem[]>(() =>
    getFallbackConsultoresList()
  );
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayBahiaIsoDate());
  const [filtroColuna, setFiltroColuna] = useState<FilterColumnKey>("ALL");
  const [busca, setBusca] = useState("");
  const [filtroStatus, setFiltroStatus] = useState<string>("TODOS");
  const [filtroConsultor, setFiltroConsultor] = useState<string>("TODOS");
  const [filtroTecnico, setFiltroTecnico] = useState<string>("TODOS");
  const [relogio, setRelogio] = useState(obterDataHoraFormatada);
  const [ultimaAtualizacao, setUltimaAtualizacao] = useState<string>("--:--:--");
  const [snapshotDate, setSnapshotDate] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [carregandoInicial, setCarregandoInicial] = useState(true);
  const [syncNotice, setSyncNotice] = useState<{
    kind: "warning" | "error";
    title: string;
    message: string;
  } | null>(null);
  const [logoImgFailed, setLogoImgFailed] = useState(false);

  const mountedRef = useRef(true);
  const syncInFlightRef = useRef(false);
  const autoSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectedDateRef = useRef<string>(selectedDate);
  const pendingDateSyncRef = useRef<string | null>(null);

  selectedDateRef.current = selectedDate;

  const resolvedLogoSrc = useMemo(() => resolveSafeLogoSrc(logoUrl), [logoUrl]);
  const extraPeopleMap = useMemo(
    () => buildConsultorPeopleMap(consultoresCatalog),
    [consultoresCatalog]
  );
  const todayIso = getTodayBahiaIsoDate();
  const isTodaySelected = selectedDate === todayIso;

  useEffect(() => {
    setLogoImgFailed(false);
  }, [resolvedLogoSrc]);

  const loadDynamicConsultores = useCallback(
    async (forceRefresh = false) => {
      try {
        const lista = await fetchBoxConsultores(forceRefresh);
        if (mountedRef.current && lista.length > 0) {
          setConsultoresCatalog(lista);
        }
      } catch (err) {
        if (err instanceof BoxSyncError && err.isPanelAuthRequired) {
          onPanelAuthExpired?.();
        }
      }
    },
    [onPanelAuthExpired]
  );

  const clearScheduledAutoSync = useCallback(() => {
    if (autoSyncTimerRef.current !== null) {
      clearTimeout(autoSyncTimerRef.current);
      autoSyncTimerRef.current = null;
    }
  }, []);

  const scheduleNextAutoSync = useCallback(
    (runner: () => void) => {
      clearScheduledAutoSync();
      if (!mountedRef.current) return;
      autoSyncTimerRef.current = setTimeout(() => {
        autoSyncTimerRef.current = null;
        if (!mountedRef.current || syncInFlightRef.current) return;
        runner();
      }, AUTO_SYNC_INTERVAL_MS);
    },
    [clearScheduledAutoSync]
  );

  const executarSincronizacao = useCallback(
    async (triggerType: BoxSyncTriggerType, targetDateOverride?: string) => {
      const targetDate = isValidIsoDateString(targetDateOverride)
        ? targetDateOverride
        : selectedDateRef.current;

      // Trava anti-concorrência: nunca dispara nova requisição enquanto há uma em andamento
      if (syncInFlightRef.current) {
        if (targetDateOverride && targetDateOverride !== selectedDateRef.current) {
          pendingDateSyncRef.current = targetDate;
        } else if (triggerType === "manual") {
          pendingDateSyncRef.current = targetDate;
        }
        return;
      }

      // Reinicia/adia qualquer timer automático pendente ao iniciar uma nova sincronização
      clearScheduledAutoSync();

      syncInFlightRef.current = true;
      setIsSyncing(true);
      setSyncNotice(null);

      try {
        if (triggerType === "manual") {
          void loadDynamicConsultores(false);
        }
        const resultado = await syncBoxFromMicroWork(triggerType, targetDate);
        if (!mountedRef.current) return;

        // Se o usuário já mudou para outra data durante a requisição, evita sobrescrever com data antiga
        if (targetDate !== selectedDateRef.current) {
          pendingDateSyncRef.current = selectedDateRef.current;
          return;
        }

        const agora = obterDataHoraFormatada();
        setOrdens(resultado.ordens);
        setRelogio(agora);
        setUltimaAtualizacao(resultado.lastSuccessAt || agora.segundos);
        setSnapshotDate(resultado.referenceDay || formatIsoDateToBR(targetDate));
        setSyncNotice(null);
      } catch (err) {
        if (!mountedRef.current) return;

        if (err instanceof BoxSyncError && err.isPanelAuthRequired) {
          onPanelAuthExpired?.();
          return;
        }

        const isLockConflict =
          (err instanceof BoxSyncError && err.isTokenLocked) ||
          (err instanceof Error &&
            /token\s+locked\s+due\s+to\s+concurrent\s+access|HTTP\s+409/i.test(err.message));

        const isForbidden =
          (err instanceof BoxSyncError && (err.isForbidden || err.status === 403)) ||
          (err instanceof Error && /\b403\b|forbidden|acesso restrito/i.test(err.message));

        const isAuthError =
          (err instanceof BoxSyncError && (err.isAuthError || err.status === 401)) ||
          (err instanceof Error && /\b401\b|expirad|unauthorized/i.test(err.message));

        const isCorsOrNetwork =
          (err instanceof BoxSyncError && err.isCorsOrNetwork) ||
          (err instanceof Error && /cors|bloqueio de origem|failed to fetch/i.test(err.message));

        if (isLockConflict) {
          setSyncNotice({
            kind: "warning",
            title: "Sincronização ocupada (HTTP 409): ",
            message:
              "Uma sincronização já está em andamento no momento. Os dados atuais foram mantidos — tente novamente em alguns instantes.",
          });
        } else if (isForbidden || isAuthError || isCorsOrNetwork) {
          const reasonLabel = isForbidden
            ? "Acesso restrito no MicroWork (HTTP 403)."
            : isAuthError
              ? "Sessão ou token do MicroWork expirado/inválido (HTTP 401)."
              : "Bloqueio de origem (CORS) ou falha de conexão com o endpoint.";
          setSyncNotice({
            kind: "warning",
            title: `${reasonLabel} `,
            message:
              "Os dados exibidos na tela foram mantidos. Para renovar a integração, atualize as variáveis MICROWORK_TOKEN e MICROWORK_COOKIE nos segredos do servidor (Settings → Secrets) ou o Bearer Token no painel Gestor → Integrações → MicroWork.",
          });
        } else {
          const msg =
            err instanceof Error && err.message
              ? err.message
              : "Não foi possível sincronizar os dados do BOX no momento.";
          setSyncNotice({
            kind: "error",
            title: "Erro ao sincronizar BOX: ",
            message: `${msg} Os dados exibidos na tela foram mantidos.`,
          });
        }
      } finally {
        syncInFlightRef.current = false;
        if (mountedRef.current) {
          setIsSyncing(false);
          setCarregandoInicial(false);

          const queuedDate = pendingDateSyncRef.current;
          pendingDateSyncRef.current = null;
          if (queuedDate) {
            void executarSincronizacao("manual", queuedDate);
          } else {
            scheduleNextAutoSync(() => {
              void executarSincronizacao("automatic", selectedDateRef.current);
            });
          }
        }
      }
    },
    [clearScheduledAutoSync, loadDynamicConsultores, onPanelAuthExpired, scheduleNextAutoSync]
  );

  useEffect(() => {
    mountedRef.current = true;
    document.title = "BOX | Rodaleve";
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute("content", "BOX — Previsão e acompanhamento da oficina Rodaleve.");
    }
    const metaRobots = document.querySelector('meta[name="robots"]');
    if (metaRobots) {
      metaRobots.setAttribute("content", "noindex, nofollow");
    }

    const intervalo = setInterval(() => {
      setRelogio(obterDataHoraFormatada());
    }, 1000);

    void loadDynamicConsultores(false);
    void executarSincronizacao("automatic", selectedDateRef.current);

    return () => {
      mountedRef.current = false;
      clearInterval(intervalo);
      clearScheduledAutoSync();
    };
  }, [clearScheduledAutoSync, executarSincronizacao, loadDynamicConsultores]);

  const consultores = useMemo(() => {
    const lista = Array.from(
      new Set([
        ...consultoresCatalog.map((c) => (c.nome || "").trim()),
        ...ordens.map((o) => (o.consultor || "—").trim()),
      ].filter((c) => Boolean(c) && c !== "—"))
    ).sort((a, b) => a.localeCompare(b, "pt-BR"));
    return ["TODOS", ...lista];
  }, [consultoresCatalog, ordens]);

  const tecnicos = useMemo(() => {
    const lista = Array.from(
      new Set([
        ...ALLOWED_TECNICO_NAMES,
        ...ordens
          .filter((o) => isAllowedTecnico(o.tecnico, o.tecnicoId))
          .map((o) => (o.tecnico || "").trim())
          .filter((t) => Boolean(t) && t !== "—" && isAllowedTecnico(t)),
      ])
    ).sort((a, b) => a.localeCompare(b, "pt-BR"));
    return ["TODOS", ...lista];
  }, [ordens]);

  const ordensFiltradas = useMemo(() => {
    const termoNormalizado = normalizeForSearch(busca);
    const hasConsultorSelectFilter = filtroConsultor !== "TODOS";
    const hasTecnicoSelectFilter = filtroTecnico !== "TODOS";

    return ordens.filter((item) => {
      if (filtroStatus !== "TODOS" && item.status !== filtroStatus) return false;
      if (
        hasConsultorSelectFilter &&
        !matchesConsultorFilter(
          item.consultor || "—",
          filtroConsultor,
          item.consultorId,
          item.consultorCpf,
          extraPeopleMap
        )
      ) {
        return false;
      }
      if (
        hasTecnicoSelectFilter &&
        !matchesTecnicoFilter(item.tecnico, filtroTecnico, item.tecnicoId)
      ) {
        return false;
      }

      if (termoNormalizado) {
        const textoAlvo = normalizeForSearch(
          getColumnSearchText(item, filtroColuna, extraPeopleMap)
        );
        if (!textoAlvo.includes(termoNormalizado)) return false;
      }
      return true;
    });
  }, [ordens, busca, filtroColuna, filtroStatus, filtroConsultor, filtroTecnico, extraPeopleMap]);

  const kpis = useMemo(() => {
    return {
      total: ordens.length,
      atrasadas: ordens.filter((o) => o.status === "ATRASADO").length,
      entregaProxima: ordens.filter((o) => o.status === "ENTREGA PRÓXIMA").length,
      emAndamento: ordens.filter((o) => o.status === "EM ANDAMENTO").length,
      prontas: ordens.filter((o) => o.status === "PRONTO").length,
      semTecnico: ordens.filter((o) => !o.tecnico || o.tecnico === "—").length,
    };
  }, [ordens]);

  const hasActiveTextOrSelectFilters =
    busca.trim().length > 0 ||
    filtroColuna !== "ALL" ||
    filtroStatus !== "TODOS" ||
    filtroConsultor !== "TODOS" ||
    filtroTecnico !== "TODOS";

  const selectedColumnLabel = useMemo(() => {
    return (
      FILTER_COLUMN_OPTIONS.find((opt) => opt.value === filtroColuna)?.label || "Todas as colunas"
    );
  }, [filtroColuna]);

  const handleDateChange = (nextDate: string) => {
    if (!isValidIsoDateString(nextDate)) return;
    setSelectedDate(nextDate);
    selectedDateRef.current = nextDate;
    setSnapshotDate(formatIsoDateToBR(nextDate));
    if (syncInFlightRef.current) {
      pendingDateSyncRef.current = nextDate;
      return;
    }
    void executarSincronizacao("manual", nextDate);
  };

  const handleResetToToday = () => {
    const hoje = getTodayBahiaIsoDate();
    setSelectedDate(hoje);
    selectedDateRef.current = hoje;
    setSnapshotDate(formatIsoDateToBR(hoje));
    if (syncInFlightRef.current) {
      pendingDateSyncRef.current = hoje;
      return;
    }
    void executarSincronizacao("manual", hoje);
  };

  const handleClearFilters = () => {
    setBusca("");
    setFiltroColuna("ALL");
    setFiltroStatus("TODOS");
    setFiltroConsultor("TODOS");
    setFiltroTecnico("TODOS");
  };

  const handleAtualizarAgora = () => {
    if (syncInFlightRef.current || isSyncing) return;
    void executarSincronizacao("manual", selectedDateRef.current);
  };

  const handleTelaCheia = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const renderStatus = (item: OrdemServico) => {
    switch (item.status) {
      case "ATRASADO":
        return (
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-red-600">
              <span className="h-1.5 w-1.5 rounded-full bg-red-600 inline-block" />
              ATRASADO
            </div>
            {item.statusDetalhe && (
              <div className="text-[11px] text-slate-400 mt-0.5">{item.statusDetalhe}</div>
            )}
          </div>
        );
      case "ENTREGA PRÓXIMA":
        return (
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-600">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500 inline-block" />
              ENTREGA PRÓXIMA
            </div>
            {item.statusDetalhe && (
              <div className="text-[11px] text-slate-400 mt-0.5">{item.statusDetalhe}</div>
            )}
          </div>
        );
      case "EM ANDAMENTO":
        return (
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-blue-600">
            <span className="h-1.5 w-1.5 rounded-full bg-blue-600 inline-block" />
            EM ANDAMENTO
          </div>
        );
      case "PRONTO":
        return (
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-600">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 inline-block" />
            PRONTO
          </div>
        );
      default:
        return (
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
            <span className="h-1.5 w-1.5 rounded-full bg-slate-400 inline-block" />
            PROGRAMADO
          </div>
        );
    }
  };

  return (
    <div className="min-h-screen bg-[#f8f9fa] text-slate-800 flex flex-col font-sans antialiased">
      {/* Cabeçalho Superior */}
      <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="flex items-center shrink-0">
            {resolvedLogoSrc && !logoImgFailed ? (
              <img
                src={resolvedLogoSrc}
                alt="Rodaleve"
                onError={() => setLogoImgFailed(true)}
                className="h-10 w-auto max-w-[190px] object-contain select-none"
              />
            ) : (
              <RodaleveLogoFallback />
            )}
          </div>
          <div className="h-8 w-px bg-slate-200 shrink-0" />
          <div className="min-w-0">
            <h1 className="text-lg font-bold tracking-tight text-slate-900 leading-tight">BOX</h1>
            <p className="text-xs text-slate-500">Previsão e acompanhamento da oficina</p>
          </div>
        </div>

        <div className="flex items-center gap-5 shrink-0">
          <div className="text-right leading-tight">
            <div className="text-[11px] text-slate-400">Última atualização</div>
            <div className="text-xs font-bold text-slate-700 tabular-nums">
              {ultimaAtualizacao}
            </div>
          </div>
          <div className="text-right leading-tight">
            <div className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums">
              {relogio.hora}
            </div>
            <div className="text-[11px] text-slate-400 tabular-nums">{relogio.data}</div>
          </div>
          <button
            type="button"
            onClick={handleTelaCheia}
            title="Alternar tela cheia"
            className="h-8 w-8 rounded-md border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-600 text-xs cursor-pointer transition"
          >
            ⤢
          </button>
        </div>
      </header>

      {/* Conteúdo Principal */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-6 py-5 space-y-5">
        {/* Barra de 6 Indicadores (KPIs) */}
        <section className="bg-white border border-slate-200 rounded-lg px-5 py-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="px-2">
            <div className="border-l-2 border-slate-800 pl-2.5 text-2xl font-bold text-slate-800 tabular-nums">
              {String(kpis.total).padStart(2, "0")}
            </div>
            <div className="text-xs text-slate-500 mt-1 pl-2.5">O.S. em acompanhamento</div>
          </div>

          <div className="px-2 pt-3 sm:pt-0 sm:pl-5">
            <div className="border-l-2 border-red-600 pl-2.5 text-2xl font-bold text-red-600 tabular-nums">
              {String(kpis.atrasadas).padStart(2, "0")}
            </div>
            <div className="text-xs text-slate-500 mt-1 pl-2.5">Atrasadas</div>
          </div>

          <div className="px-2 pt-3 sm:pt-0 sm:pl-5">
            <div className="border-l-2 border-amber-500 pl-2.5 text-2xl font-bold text-amber-600 tabular-nums">
              {String(kpis.entregaProxima).padStart(2, "0")}
            </div>
            <div className="text-xs text-slate-500 mt-1 pl-2.5">Entrega próxima</div>
          </div>

          <div className="px-2 pt-3 sm:pt-0 sm:pl-5">
            <div className="border-l-2 border-blue-600 pl-2.5 text-2xl font-bold text-blue-600 tabular-nums">
              {String(kpis.emAndamento).padStart(2, "0")}
            </div>
            <div className="text-xs text-slate-500 mt-1 pl-2.5">Em andamento</div>
          </div>

          <div className="px-2 pt-3 sm:pt-0 sm:pl-5">
            <div className="border-l-2 border-emerald-600 pl-2.5 text-2xl font-bold text-emerald-600 tabular-nums">
              {String(kpis.prontas).padStart(2, "0")}
            </div>
            <div className="text-xs text-slate-500 mt-1 pl-2.5">Prontas</div>
          </div>

          <div className="px-2 pt-3 sm:pt-0 sm:pl-5">
            <div className="border-l-2 border-slate-500 pl-2.5 text-2xl font-bold text-slate-700 tabular-nums">
              {String(kpis.semTecnico).padStart(2, "0")}
            </div>
            <div className="text-xs text-slate-500 mt-1 pl-2.5">Sem técnico</div>
          </div>
        </section>

        {/* Barra de Filtros, Seletor de Coluna e Data */}
        <section className="flex flex-wrap items-center gap-2.5">
          {/* Seletor de coluna + Busca textual */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-[280px]">
            <div className="flex items-center gap-1.5 shrink-0">
              <label
                htmlFor="box-filter-column"
                className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 whitespace-nowrap"
              >
                Filtrar em
              </label>
              <select
                id="box-filter-column"
                aria-label="Filtrar em"
                value={filtroColuna}
                onChange={(e) => setFiltroColuna(e.target.value as FilterColumnKey)}
                className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-slate-400"
              >
                {FILTER_COLUMN_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative flex-1 min-w-[210px] max-w-sm">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none">
                🔍
              </span>
              <input
                type="text"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder={
                  filtroColuna === "ALL"
                    ? "Buscar em todas as colunas..."
                    : `Buscar em ${selectedColumnLabel}...`
                }
                className="w-full h-9 rounded-md border border-slate-200 bg-white pl-8 pr-8 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
              />
              {busca && (
                <button
                  type="button"
                  onClick={() => setBusca("")}
                  title="Limpar texto da busca"
                  aria-label="Limpar texto da busca"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs px-1 cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* Filtros rápidos de Status, Consultor e Técnico */}
          <select
            aria-label="Filtrar por status"
            value={filtroStatus}
            onChange={(e) => setFiltroStatus(e.target.value)}
            className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:outline-none focus:border-slate-400"
          >
            <option value="TODOS">Status: Todos</option>
            <option value="ATRASADO">Atrasado</option>
            <option value="ENTREGA PRÓXIMA">Entrega próxima</option>
            <option value="EM ANDAMENTO">Em andamento</option>
            <option value="PROGRAMADO">Programado</option>
            <option value="PRONTO">Pronto</option>
          </select>

          <select
            aria-label="Filtrar por consultor"
            value={filtroConsultor}
            onChange={(e) => setFiltroConsultor(e.target.value)}
            className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:outline-none focus:border-slate-400"
          >
            {consultores.map((c) => (
              <option key={c} value={c}>
                {c === "TODOS" ? "Consultor: Todos" : c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por técnico"
            value={filtroTecnico}
            onChange={(e) => setFiltroTecnico(e.target.value)}
            className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:outline-none focus:border-slate-400"
          >
            {tecnicos.map((t) => (
              <option key={t} value={t}>
                {t === "TODOS" ? "Técnico: Todos" : t}
              </option>
            ))}
          </select>

          {/* Filtro por Data (padrão = dia atual em America/Bahia) + Botão Hoje */}
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="box-date-filter"
              className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 whitespace-nowrap"
            >
              Data
            </label>
            <input
              id="box-date-filter"
              type="date"
              aria-label="Data das O.S."
              value={selectedDate}
              onChange={(e) => handleDateChange(e.target.value)}
              className="h-9 rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 tabular-nums focus:outline-none focus:border-slate-400"
            />
            <button
              type="button"
              onClick={handleResetToToday}
              disabled={isTodaySelected && !isSyncing}
              className={`h-9 px-3 rounded-md border text-xs font-semibold transition cursor-pointer ${
                isTodaySelected
                  ? "border-slate-200 bg-slate-100 text-slate-400 cursor-default"
                  : "border-slate-300 bg-white hover:bg-slate-50 text-slate-700"
              }`}
            >
              Hoje
            </button>
          </div>

          {hasActiveTextOrSelectFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="h-9 px-3 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-medium cursor-pointer transition"
            >
              Limpar filtros
            </button>
          )}

          <button
            type="button"
            onClick={handleAtualizarAgora}
            disabled={isSyncing}
            aria-busy={isSyncing}
            className="h-9 px-4 rounded-md bg-red-600 hover:bg-red-700 disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
          >
            <span className={isSyncing ? "inline-block animate-spin" : "inline-block"}>↻</span>
            {isSyncing ? "Atualizando..." : "Atualizar agora"}
          </button>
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
              className={`font-semibold shrink-0 cursor-pointer ${
                syncNotice.kind === "warning"
                  ? "text-amber-700 hover:text-amber-900"
                  : "text-red-600 hover:text-red-800"
              }`}
            >
              Fechar
            </button>
          </section>
        )}

        {/* Tabela de Ordens de Serviço */}
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <h2 className="text-sm font-bold text-slate-900">Ordens de serviço</h2>
              <span className="text-[11px] font-medium text-slate-500 bg-slate-100 border border-slate-200 rounded px-2 py-0.5 tabular-nums">
                {formatIsoDateToBR(selectedDate)}
              </span>
            </div>
            <span className="text-xs text-slate-400 tabular-nums">
              {ordensFiltradas.length} de {ordens.length} O.S.
            </span>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto shadow-2xs">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500 bg-slate-50/70">
                  <th className="py-3 px-4">STATUS</th>
                  <th className="py-3 px-3">PREVISÃO</th>
                  <th className="py-3 px-3">O.S.</th>
                  <th className="py-3 px-3">TIPO</th>
                  <th className="py-3 px-3">CLIENTE</th>
                  <th className="py-3 px-3">VEÍCULO</th>
                  <th className="py-3 px-3">PLACA</th>
                  <th className="py-3 px-3">CONSULTOR</th>
                  <th className="py-3 px-3">SOLICITAÇÃO CLIENTE</th>
                  <th className="py-3 px-4 text-right">TMO</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {ordensFiltradas.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/90 transition">
                    <td className="py-3.5 px-4 align-top whitespace-nowrap">
                      {renderStatus(item)}
                    </td>
                    <td className="py-3.5 px-3 align-top font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {item.previsao}
                    </td>
                    <td className="py-3.5 px-3 align-top whitespace-nowrap">
                      <div className="font-bold text-slate-900 tabular-nums">{item.os}</div>
                      {item.itensQtd && (
                        <div className="text-[11px] text-slate-400 mt-0.5">{item.itensQtd}</div>
                      )}
                    </td>
                    <td className="py-3.5 px-3 align-top font-medium text-slate-700 max-w-[160px] break-words">
                      {item.tipo || "—"}
                    </td>
                    <td className="py-3.5 px-3 align-top font-medium text-slate-800 max-w-[180px] break-words">
                      {item.cliente || "—"}
                    </td>
                    <td className="py-3.5 px-3 align-top font-medium text-slate-700 max-w-[150px] break-words">
                      {item.veiculo || "—"}
                    </td>
                    <td className="py-3.5 px-3 align-top font-medium text-slate-700 tabular-nums whitespace-nowrap">
                      {item.placa || "—"}
                    </td>
                    <td className="py-3.5 px-3 align-top text-slate-700 max-w-[170px] break-words">
                      {item.consultor || "—"}
                    </td>
                    <td className="py-3.5 px-3 align-top text-slate-600 min-w-[200px] max-w-[300px] whitespace-pre-line break-words leading-relaxed">
                      {item.solicitacao || "—"}
                    </td>
                    <td className="py-3.5 px-4 align-top text-right font-medium text-slate-700 tabular-nums whitespace-nowrap">
                      {item.tmo || "—"}
                    </td>
                  </tr>
                ))}

                {ordensFiltradas.length === 0 && (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-slate-400 text-xs">
                      {carregandoInicial && isSyncing
                        ? "Sincronizando ordens de serviço..."
                        : `Nenhuma ordem de serviço encontrada para ${formatIsoDateToBR(
                            selectedDate
                          )} com os filtros atuais.`}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* Rodapé */}
      <footer className="border-t border-slate-200 bg-white px-6 py-2.5 text-[11px] text-slate-400 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <span className="text-emerald-600 font-bold">✓</span>
          <span>Snapshot MicroWork · {snapshotDate || formatIsoDateToBR(selectedDate)}</span>
        </div>
        <span>BOX · VCA</span>
      </footer>
    </div>
  );
}

export default BoxPage;
