import React, { useEffect, useMemo, useState } from "react";

export type StatusOS =
  | "ATRASADO"
  | "ENTREGA PRÓXIMA"
  | "EM ANDAMENTO"
  | "PROGRAMADO"
  | "PRONTO";

export interface OrdemServico {
  id: string;
  status: StatusOS;
  statusDetalhe?: string;
  previsao: string;
  os: string;
  itensQtd?: string;
  tipo: string;
  cliente: string;
  veiculo: string;
  placa: string;
  consultor: string;
  solicitacao: string;
  tmo: string;
  tecnico?: string;
}

const ORDENS_EXEMPLO: OrdemServico[] = [
  {
    id: "1",
    status: "ATRASADO",
    statusDetalhe: "1h 34min de atraso",
    previsao: "12:32",
    os: "214335",
    tipo: "EXTERNO",
    cliente: "ISRAEL SILVA SOUSA",
    veiculo: "POP 100",
    placa: "OUO-2678",
    consultor: "CLARA OLIVEIRA VASCONCELO SILVA",
    solicitacao: "peças para motos seminovas.",
    tmo: "01:00",
    tecnico: "TÉCNICO 01",
  },
  {
    id: "2",
    status: "ENTREGA PRÓXIMA",
    statusDetalhe: "Entrega em 54 min",
    previsao: "15:00",
    os: "214340",
    tipo: "1ª REVISÃO GRATUITA EXPRESSO",
    cliente: "YURI RESENDE GUSMAO",
    veiculo: "POP 110I ES",
    placa: "UKU-1A22",
    consultor: "KAILANE SOARES DE ALMEIDA",
    solicitacao: "REVISÃO 1.000 KM RODADOS (DRENAGEM...",
    tmo: "00:40",
    tecnico: "TÉCNICO 02",
  },
  {
    id: "3",
    status: "EM ANDAMENTO",
    previsao: "17:00",
    os: "214318",
    itensQtd: "2 itens",
    tipo: "EXTERNO / EXTERNO EXPRESSO",
    cliente: "WASHINGTON ROGERIO DIAS PORTO",
    veiculo: "XRE 300 SAHARA RALLY",
    placa: "SKI-8B85",
    consultor: "KAILANE SOARES DE ALMEIDA",
    solicitacao: "troca de óleo (cliente não autorizou a...",
    tmo: "03:00 / 00:15",
    tecnico: "TÉCNICO 01",
  },
  {
    id: "4",
    status: "PROGRAMADO",
    previsao: "15:30",
    os: "214333",
    tipo: "2ª REVISÃO GRATUITA EXPRESSO",
    cliente: "MAURICIO FERREIRA DOS SANTOS",
    veiculo: "PCX 160 CBS",
    placa: "TML-4E04",
    consultor: "LAZARO VICTOR SANTOS SOUSA",
    solicitacao: "revisão 6 mil km",
    tmo: "01:00",
  },
  {
    id: "5",
    status: "PROGRAMADO",
    previsao: "16:40",
    os: "214314",
    itensQtd: "2 itens",
    tipo: "ÓLEO 3G / REVISÃO PERIÓDICA",
    cliente: "SUZIDARLEI ALVES DOS SANTOS",
    veiculo: "NOVA CG 160 TITAN",
    placa: "THB-2I56",
    consultor: "KAILANE SOARES DE ALMEIDA",
    solicitacao: "revisão 12.000 km rodados cliente r...",
    tmo: "00:15 / 02:20",
  },
  {
    id: "6",
    status: "PROGRAMADO",
    previsao: "17:00",
    os: "214321",
    itensQtd: "2 itens",
    tipo: "REVISÃO PERIÓDICA / ÓLEO 3G",
    cliente: "KAREN LORHANA AMORIM SANTOS",
    veiculo: "ELITE 125",
    placa: "TGU-0D83",
    consultor: "ANA CAROLINE SILVA COQUEIRO",
    solicitacao: "Revisão de 18 meses (liberada por Ra...",
    tmo: "02:00 / 00:01",
  },
  {
    id: "7",
    status: "PROGRAMADO",
    previsao: "17:00",
    os: "214324",
    itensQtd: "2 itens",
    tipo: "ÓLEO 3G / REVISÃO PERIÓDICA",
    cliente: "LUIZ ROBERTO SANTOS SANTANA",
    veiculo: "POP 110I ES",
    placa: "TGY-8D48",
    consultor: "ANA CAROLINE SILVA COQUEIRO",
    solicitacao: "Revisão de 18.000km",
    tmo: "00:01 / 00:07",
  },
  {
    id: "8",
    status: "PROGRAMADO",
    previsao: "17:00",
    os: "214334",
    tipo: "1ª REVISÃO GRATUITA EXPRESSO",
    cliente: "REGINA GRAÇA SAMPAIO",
    veiculo: "NOVA BIZ 125 EX",
    placa: "TNA-8I46",
    consultor: "LAZARO VICTOR SANTOS SOUSA",
    solicitacao: "revisão 1 mil km",
    tmo: "01:00",
  },
  {
    id: "9",
    status: "PROGRAMADO",
    previsao: "17:00",
    os: "214339",
    itensQtd: "2 itens",
    tipo: "2ª REVISÃO GRATUITA EXPRESSO / EXTERNO EXPRESSO",
    cliente: "EDILENE RODRIGUES GOMES",
    veiculo: "NOVA BIZ 125 EX",
    placa: "TMN-2J76",
    consultor: "ANA CAROLINE SILVA COQUEIRO",
    solicitacao: "Revisão de 12 meses Substituição da ...",
    tmo: "02:00 / 00:01",
  },
  {
    id: "10",
    status: "PROGRAMADO",
    previsao: "17:30",
    os: "214338",
    tipo: "2ª REVISÃO GRATUITA EXPRESSO",
    cliente: "GRASIELLY NOVAES DE OLIVEIRA",
    veiculo: "NOVA BIZ 125 EX",
    placa: "TML-1D05",
    consultor: "ANA CAROLINE SILVA COQUEIRO",
    solicitacao: "Revisão de 12 meses Verificar bateria...",
    tmo: "00:06",
  },
  {
    id: "11",
    status: "PROGRAMADO",
    previsao: "18:00",
    os: "214328",
    tipo: "SEGURADORA",
    cliente: "SIMONE RODRIGUES LIMA",
    veiculo: "POP 110I ES",
    placa: "TGZ-2F36",
    consultor: "KAILANE SOARES DE ALMEIDA",
    solicitacao: "sinistro allianz cliente não quer substi...",
    tmo: "01:00",
  },
  {
    id: "12",
    status: "PROGRAMADO",
    previsao: "11:00",
    os: "214337",
    tipo: "REVISÃO PERIÓDICA",
    cliente: "PEDRO LUIS SILVA BIDU",
    veiculo: "NOVA CG 160 TITAN",
    placa: "TWU-0A01",
    consultor: "ANA CAROLINE SILVA COQUEIRO",
    solicitacao: "Revisão de 18.000km (fora do prazo d...",
    tmo: "01:02",
  },
  {
    id: "13",
    status: "PROGRAMADO",
    previsao: "18:00",
    os: "214329",
    itensQtd: "2 itens",
    tipo: "EXTERNO / REVISÃO PERIÓDICA",
    cliente: "JOSE HENRIQUE OLIVEIRA CONCEICAO",
    veiculo: "CG 160 FAN ESDI",
    placa: "PJQ-3549",
    consultor: "KAILANE SOARES DE ALMEIDA",
    solicitacao: "revisão geral e verificação de diagnó...",
    tmo: "01:00 / 05:00",
  },
  {
    id: "14",
    status: "PROGRAMADO",
    previsao: "09:43",
    os: "214325",
    tipo: "EXTERNO EXPRESSO",
    cliente: "MAINE SILVA QUEIROZ",
    veiculo: "NOVA BIZ 125 EX",
    placa: "THB-4E17",
    consultor: "KAILANE SOARES DE ALMEIDA",
    solicitacao: "troca de peças",
    tmo: "02:00",
  },
  {
    id: "15",
    status: "PRONTO",
    previsao: "16:00",
    os: "214309",
    itensQtd: "2 itens",
    tipo: "ÓLEO 3G / REVISÃO PERIÓDICA",
    cliente: "VERONILDO FERREIRA DOS SANTOS",
    veiculo: "NOVA CG 160 START",
    placa: "SKQ-9F09",
    consultor: "KAILANE SOARES DE ALMEIDA",
    solicitacao: "REVISÃO 18.000 KM RODADOS",
    tmo: "00:15 / 01:20",
    tecnico: "TÉCNICO 02",
  },
];

function obterDataHoraFormatada() {
  const agora = new Date();
  return {
    hora: agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
    segundos: agora.toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }),
    data: agora.toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }),
  };
}

export default function BoxPage() {
  const [ordens, setOrdens] = useState<OrdemServico[]>(ORDENS_EXEMPLO);
  const [busca, setBusca] = useState("");
  const [filtroStatus, setFiltroStatus] = useState<string>("TODOS");
  const [filtroConsultor, setFiltroConsultor] = useState<string>("TODOS");
  const [filtroTecnico, setFiltroTecnico] = useState<string>("TODOS");
  const [relogio, setRelogio] = useState(obterDataHoraFormatada);
  const [ultimaAtualizacao, setUltimaAtualizacao] = useState(() => obterDataHoraFormatada().segundos);
  const [atualizando, setAtualizando] = useState(false);

  useEffect(() => {
    document.title = "BOX | Rodaleve";
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute("content", "BOX — Previsão e acompanhamento da oficina Rodaleve.");
    }

    const intervalo = setInterval(() => {
      setRelogio(obterDataHoraFormatada());
    }, 1000);

    return () => clearInterval(intervalo);
  }, []);

  const consultores = useMemo(() => {
    const lista = Array.from(new Set(ordens.map((o) => o.consultor).filter(Boolean)));
    return ["TODOS", ...lista];
  }, [ordens]);

  const tecnicos = useMemo(() => {
    const lista = Array.from(new Set(ordens.map((o) => o.tecnico).filter(Boolean) as string[]));
    return ["TODOS", ...lista];
  }, [ordens]);

  const ordensFiltradas = useMemo(() => {
    return ordens.filter((item) => {
      if (filtroStatus !== "TODOS" && item.status !== filtroStatus) return false;
      if (filtroConsultor !== "TODOS" && item.consultor !== filtroConsultor) return false;
      if (filtroTecnico !== "TODOS" && (item.tecnico || "") !== filtroTecnico) return false;

      if (busca.trim()) {
        const termo = busca.trim().toLowerCase();
        const textoBusca =
          `${item.os} ${item.placa} ${item.cliente} ${item.veiculo} ${item.tipo}`.toLowerCase();
        if (!textoBusca.includes(termo)) return false;
      }
      return true;
    });
  }, [ordens, busca, filtroStatus, filtroConsultor, filtroTecnico]);

  const kpis = useMemo(() => {
    return {
      total: ordens.length,
      atrasadas: ordens.filter((o) => o.status === "ATRASADO").length,
      entregaProxima: ordens.filter((o) => o.status === "ENTREGA PRÓXIMA").length,
      emAndamento: ordens.filter((o) => o.status === "EM ANDAMENTO").length,
      prontas: ordens.filter((o) => o.status === "PRONTO").length,
      semTecnico: ordens.filter((o) => !o.tecnico).length,
    };
  }, [ordens]);

  const handleAtualizarAgora = () => {
    setAtualizando(true);
    const agora = obterDataHoraFormatada();
    setRelogio(agora);
    setUltimaAtualizacao(agora.segundos);
    // Aqui você pode chamar seu fetch/API do MicroWork para atualizar setOrdens(...)
    setTimeout(() => setAtualizando(false), 350);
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
      <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="flex flex-col leading-none select-none">
            <span className="text-xl font-black tracking-tight text-red-600">RODALEVE</span>
            <span className="text-[8px] font-bold uppercase tracking-widest text-slate-400 mt-0.5">
              ESPECIALISTA EM CONSÓRCIO
            </span>
          </div>
          <div className="h-7 w-px bg-slate-200" />
          <div>
            <h1 className="text-lg font-bold tracking-tight text-slate-900 leading-tight">BOX</h1>
            <p className="text-xs text-slate-500">Previsão e acompanhamento da oficina</p>
          </div>
        </div>

        <div className="flex items-center gap-5">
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

        {/* Filtros e Busca */}
        <section className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px] max-w-sm">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none">
              🔍
            </span>
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar O.S., placa ou cliente"
              className="w-full h-9 rounded-md border border-slate-200 bg-white pl-8 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-slate-400"
            />
          </div>

          <select
            value={filtroStatus}
            onChange={(e) => setFiltroStatus(e.target.value)}
            className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:outline-none"
          >
            <option value="TODOS">Status: Todos</option>
            <option value="ATRASADO">Atrasado</option>
            <option value="ENTREGA PRÓXIMA">Entrega próxima</option>
            <option value="EM ANDAMENTO">Em andamento</option>
            <option value="PROGRAMADO">Programado</option>
            <option value="PRONTO">Pronto</option>
          </select>

          <select
            value={filtroConsultor}
            onChange={(e) => setFiltroConsultor(e.target.value)}
            className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:outline-none"
          >
            {consultores.map((c) => (
              <option key={c} value={c}>
                {c === "TODOS" ? "Consultor: Todos" : c}
              </option>
            ))}
          </select>

          <select
            value={filtroTecnico}
            onChange={(e) => setFiltroTecnico(e.target.value)}
            className="h-9 rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 focus:outline-none"
          >
            {tecnicos.map((t) => (
              <option key={t} value={t}>
                {t === "TODOS" ? "Técnico: Todos" : t}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleAtualizarAgora}
            className="h-9 px-4 rounded-md bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
          >
            <span className={atualizando ? "inline-block animate-spin" : "inline-block"}>↻</span>
            Atualizar agora
          </button>
        </section>

        {/* Tabela de Ordens de Serviço */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Ordens de serviço</h2>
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
                    <td className="py-3.5 px-3 align-top font-medium text-slate-700 max-w-[160px]">
                      {item.tipo}
                    </td>
                    <td className="py-3.5 px-3 align-top font-medium text-slate-800 max-w-[180px]">
                      {item.cliente}
                    </td>
                    <td className="py-3.5 px-3 align-top font-medium text-slate-700 max-w-[150px]">
                      {item.veiculo}
                    </td>
                    <td className="py-3.5 px-3 align-top font-medium text-slate-700 tabular-nums whitespace-nowrap">
                      {item.placa}
                    </td>
                    <td className="py-3.5 px-3 align-top text-slate-700 max-w-[170px]">
                      {item.consultor}
                    </td>
                    <td className="py-3.5 px-3 align-top text-slate-600 max-w-[230px]">
                      {item.solicitacao}
                    </td>
                    <td className="py-3.5 px-4 align-top text-right text-slate-600 tabular-nums whitespace-nowrap">
                      {item.tmo}
                    </td>
                  </tr>
                ))}

                {ordensFiltradas.length === 0 && (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-slate-400 text-xs">
                      Nenhuma ordem de serviço encontrada com os filtros atuais.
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
          <span>Snapshot MicroWork · {relogio.data}</span>
        </div>
        <span>BOX · VCA</span>
      </footer>
    </div>
  );
}