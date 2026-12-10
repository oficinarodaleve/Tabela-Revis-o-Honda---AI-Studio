import assert from 'node:assert/strict';
import test from 'node:test';
import {
  acquireBoxSyncLock,
  BOX_SYNC_LOCK_STALE_MS,
  BOX_SYNC_RETRY_AFTER_SECONDS,
  getBoxSyncLockSnapshot,
  isBoxSyncLocked,
  releaseBoxSyncLock,
  resetBoxSyncLockOnStartup,
  runWithBoxSyncLock,
} from '../src/server/microwork.ts';
import { formatLastSuccessTimeBahia, getTodayBahiaIsoDate } from '../src/utils/boxNormalize.ts';

test('1) Sincronização que falha no meio libera o lock no finally', async () => {
  resetBoxSyncLockOnStartup();
  assert.equal(isBoxSyncLocked(), false);

  await assert.rejects(
    async () => {
      await runWithBoxSyncLock('manual', async () => {
        assert.equal(isBoxSyncLocked(), true);
        throw new Error('Falha simulada no meio da sincronização');
      });
    },
    /Falha simulada no meio da sincronização/
  );

  assert.equal(isBoxSyncLocked(), false);
  assert.equal(getBoxSyncLockSnapshot().locked, false);

  // Também garante liberação quando retorna erro HTTP estruturado (ex.: 504/502)
  const errResult = await runWithBoxSyncLock('automatic', async () => ({
    ok: false,
    status: 504,
    code: 'MICROWORK_NETWORK_ERROR',
    errorMessage: 'Timeout simulado',
  }));
  assert.equal(errResult.ok, false);
  assert.equal(errResult.status, 504);
  assert.equal(isBoxSyncLocked(), false);
});

test('2) Lock antigo acima do limite (stale > 3 min) é expirado, liberado e substituído', async () => {
  resetBoxSyncLockOnStartup();
  const t0 = 1_700_000_000_000;

  const first = acquireBoxSyncLock('manual', { nowMs: t0 });
  assert.equal(first.acquired, true);
  assert.equal(getBoxSyncLockSnapshot().locked, true);

  // Antes do limite de 3 minutos: ainda está ativo e bloqueia
  const tooEarly = acquireBoxSyncLock('manual', {
    nowMs: t0 + BOX_SYNC_LOCK_STALE_MS - 1000,
  });
  assert.equal(tooEarly.acquired, false);
  if (!tooEarly.acquired) {
    assert.equal(tooEarly.retryAfterSeconds, BOX_SYNC_RETRY_AFTER_SECONDS);
    assert.equal(tooEarly.elapsedSeconds, 179);
  }

  // Após o limite de 3 minutos: expirado (stale), libera e permite nova aquisição
  const staleReplaced = acquireBoxSyncLock('automatic', {
    nowMs: t0 + BOX_SYNC_LOCK_STALE_MS + 1000,
  });
  assert.equal(staleReplaced.acquired, true);
  if (staleReplaced.acquired) {
    assert.equal(staleReplaced.replacedStale, true);
    assert.notEqual(staleReplaced.lockId, first.acquired ? first.lockId : '');
    // Garantir que liberar o lockId antigo não derruba o lock novo
    if (first.acquired) {
      assert.equal(releaseBoxSyncLock(first.lockId), false);
    }
    assert.equal(getBoxSyncLockSnapshot().locked, true);
    assert.equal(releaseBoxSyncLock(staleReplaced.lockId), true);
  }

  // Reset na inicialização também limpa qualquer lock preso
  acquireBoxSyncLock('scheduled', { nowMs: t0 });
  assert.equal(getBoxSyncLockSnapshot().locked, true);
  resetBoxSyncLockOnStartup();
  assert.equal(getBoxSyncLockSnapshot().locked, false);
});

test('3) Duas requisições simultâneas: uma executa e a outra recebe 409 com retry_after_seconds', async () => {
  resetBoxSyncLockOnStartup();

  let resolveFirst!: () => void;
  const firstGate = new Promise<void>((resolve) => {
    resolveFirst = resolve;
  });

  const firstRunPromise = runWithBoxSyncLock('manual', async () => {
    await firstGate;
    return {
      ok: true,
      status: 200,
      data: { rows: [{ id: '1' }], totalCount: 1 },
    };
  });

  // Aguarda um microtask para confirmar que o lock está ativo
  await Promise.resolve();
  assert.equal(isBoxSyncLocked(), true);

  // Segunda chamada simultânea (ex.: automática ou clique duplicado) recebe 409 imediatamente
  const secondResult = await runWithBoxSyncLock('automatic', async () => ({
    ok: true,
    status: 200,
    data: { rows: [] },
  }));

  assert.equal(secondResult.ok, false);
  assert.equal(secondResult.status, 409);
  assert.equal(secondResult.code, 'MICROWORK_CONFLICT');
  assert.ok(typeof secondResult.startedAt === 'string' && secondResult.startedAt.length > 0);
  assert.ok(typeof secondResult.elapsedSeconds === 'number' && secondResult.elapsedSeconds >= 0);
  assert.equal(secondResult.retryAfterSeconds, BOX_SYNC_RETRY_AFTER_SECONDS);

  resolveFirst();
  const firstResult = await firstRunPromise;
  assert.equal(firstResult.ok, true);
  assert.equal(firstResult.status, 200);
  assert.equal(isBoxSyncLocked(), false);
});

test('4) Data atual e última atualização respeitam o fuso America/Bahia', () => {
  // 2026-12-02 02:59:59 UTC == 2026-12-01 23:59:59 America/Bahia
  assert.equal(getTodayBahiaIsoDate(Date.parse('2026-12-02T02:59:59Z')), '2026-12-01');
  // 2026-12-02 03:00:00 UTC == 2026-12-02 00:00:00 America/Bahia
  assert.equal(getTodayBahiaIsoDate(Date.parse('2026-12-02T03:00:00Z')), '2026-12-02');

  const formatted = formatLastSuccessTimeBahia('2026-12-02T10:45:12Z');
  assert.equal(formatted, '02/12/2026 07:45:12');
});

test('5) Normaliza técnicos (143111/72126/22202), soma TMO e extrai campos financeiros e de apontamento', async () => {
  const { groupAndMapRows, isAllowedTecnico, parsePrevisaoSortMinutes, sumTmoStrings } =
    await import('../src/utils/boxNormalize.ts');

  assert.equal(isAllowedTecnico('CLEITON', '143111'), true);
  assert.equal(sumTmoStrings(['00:45', '00:45']), '01:30');
  assert.equal(parsePrevisaoSortMinutes('08:30'), 510);
  assert.equal(parsePrevisaoSortMinutes('--:--'), Number.POSITIVE_INFINITY);

  const ordens = groupAndMapRows([
    {
      IdOS: 9991,
      NumeroOS: '45120',
      IdConsultor: 95,
      IdTecnico: 143111,
      SituacaoApontamento: 'Aguardando peça',
      PrevisaoEntrega: '2026-12-02T11:30:00.000Z',
      TotalServico: 'R$ 80,00',
      TotalMercadoria: '36,51',
      Servicos: [
        { SolicitacaoCliente: 'Trocar óleo', TmoHora: 0, TmoCentesimo: 75 },
        { SolicitacaoCliente: 'Revisar freio', TmoServico: '00:45' },
      ],
    },
    {
      IdOS: 9992,
      NumeroOS: '45121',
      Consultor: '76',
      Tecnico: '72126',
      PrevisaoEntrega: '2026-12-02T12:00:00.000Z',
    },
    {
      IdOS: 9993,
      NumeroOS: '45122',
      Consultor: '67',
      Tecnico: '22202',
      PrevisaoEntrega: '2026-12-02T13:00:00.000Z',
    },
  ]);

  assert.equal(ordens.length, 3);
  assert.equal(ordens[0].consultor, 'LAZARO VICTOR SANTOS SOUSA');
  assert.equal(ordens[0].tecnico, 'CLEITON');
  assert.equal(ordens[0].situacaoApontamento, 'Aguardando peça');
  assert.equal(ordens[0].tmo, '01:30');
  assert.equal(ordens[0].totalServico, 80);
  assert.equal(ordens[0].totalMercadoria, 36.51);
  assert.equal(ordens[0].valorTotal, 116.51);
  assert.match(ordens[0].solicitacao, /Trocar óleo/);
  assert.match(ordens[0].solicitacao, /Revisar freio/);

  assert.equal(ordens[1].consultor, 'ANA CAROLINE SILVA COQUEIRO');
  assert.equal(ordens[1].tecnico, 'DANILHO CUNHA AMORIM');
  assert.equal(ordens[2].consultor, 'RAFAEL SOUZA SERTAO');
  assert.equal(ordens[2].tecnico, 'DANILO');
});

test('6) Status dinâmico calcula ATRASADA e ENTREGA PRÓXIMA conforme relógio atual (preservando PRONTA)', async () => {
  const { computeDynamicBoxStatus } = await import('../src/utils/boxNormalize.ts');

  const todayIso = '2026-12-02';
  // 10:00 America/Bahia == 13:00 UTC
  const nowMs = Date.parse('2026-12-02T13:00:00Z');

  const atrasada = computeDynamicBoxStatus(
    {
      id: 'os-1',
      os: '1001',
      status: 'EM ANDAMENTO',
      previsao: '09:40',
      dataReferencia: todayIso,
      tipo: 'Revisão',
      cliente: 'Cliente A',
      veiculo: 'CG 160',
      placa: 'ABC1D23',
      consultor: 'LAZARO VICTOR SANTOS SOUSA',
      solicitacao: 'Revisão',
      tmo: '01:00',
      tecnico: 'CLEITON',
    },
    todayIso,
    todayIso,
    nowMs
  );
  assert.equal(atrasada.status, 'ATRASADA');
  assert.equal(atrasada.statusDetalhe, 'Atrasada há 20 min');

  const entregaProxima = computeDynamicBoxStatus(
    {
      id: 'os-2',
      os: '1002',
      status: 'PROGRAMADO',
      previsao: '10:35',
      dataReferencia: todayIso,
      tipo: 'Revisão',
      cliente: 'Cliente B',
      veiculo: 'BIZ 125',
      placa: 'DEF4G56',
      consultor: 'LAZARO VICTOR SANTOS SOUSA',
      solicitacao: 'Troca de kit',
      tmo: '00:45',
    },
    todayIso,
    todayIso,
    nowMs
  );
  assert.equal(entregaProxima.status, 'ENTREGA PRÓXIMA');
  assert.equal(entregaProxima.statusDetalhe, 'Entrega em 35 min');

  const pronta = computeDynamicBoxStatus(
    {
      id: 'os-3',
      os: '1003',
      status: 'PRONTA',
      isFinalizada: true,
      previsao: '08:00',
      dataReferencia: todayIso,
      tipo: 'Garantia',
      cliente: 'Cliente C',
      veiculo: 'NXR 160',
      placa: 'GHI7J89',
      consultor: 'ANA CAROLINE SILVA COQUEIRO',
      solicitacao: 'Pronta',
      tmo: '00:30',
      tecnico: 'DANILO',
    },
    todayIso,
    todayIso,
    nowMs
  );
  assert.equal(pronta.status, 'PRONTA');
});

test('7) Rota lógica de relatório nunca retorna HTTP 500 quando MICROWORK_RELATORIO_API_URL está ausente', async () => {
  const { fetchMicroWorkRelatorio } = await import('../src/server/relatorio.ts');
  const prevUrl = process.env.MICROWORK_RELATORIO_API_URL;
  delete process.env.MICROWORK_RELATORIO_API_URL;

  try {
    const res = await fetchMicroWorkRelatorio({
      mes: '2026-12',
      dataInicial: '2026-12-01',
      dataFinal: '2026-12-02',
    });
    assert.equal(res.ok, false);
    assert.notEqual(res.status, 500);
    assert.equal(res.status, 400);
    assert.ok(res.missingVars?.includes('MICROWORK_RELATORIO_API_URL'));
  } finally {
    if (prevUrl !== undefined) {
      process.env.MICROWORK_RELATORIO_API_URL = prevUrl;
    }
  }
});

test('8) Normalização avançada: TMO duplo (00:40/0,6667), remoção de apelido/CPF, Solicitação Cliente, Não informada e Responsaveis', async () => {
  const {
    formatTmo,
    groupAndMapRows,
    normalizeBoxRowsToCanonical,
    resolveConsultorInfo,
    sumTmoStrings,
  } = await import('../src/utils/boxNormalize.ts');

  assert.equal(formatTmo('00:40/0,6667'), '00:40');
  assert.equal(sumTmoStrings(['00:40/0,6667', '00:20/0,3333']), '01:00');

  assert.equal(
    resolveConsultorInfo('95 - LAZARO VICTOR (LAZARO) (055.029.665-42)').name,
    'LAZARO VICTOR SANTOS SOUSA'
  );
  assert.equal(
    resolveConsultorInfo('300 - FULANO DE TAL (FULANINHO) (111.222.333-44)').name,
    'FULANO DE TAL'
  );

  const canonical = normalizeBoxRowsToCanonical([
    {
      IdOS: 214355,
      NumeroOS: '214355',
      Consultor: '95 - LAZARO VICTOR (LAZARO) (055.029.665-42)',
      SolicitacaoCliente: 'Moto falhando na baixa\nVerificar freio traseiro',
      PrevisaoEntrega: '2026-12-02T14:00:00.000Z',
      Servicos: [
        {
          Descricao: 'REVISÃO 6000 KM',
          TmoTexto: '00:40/0,6667',
          Responsaveis: [{ Nome: 'WALLAS' }],
        },
        {
          Descricao: 'REGULAGEM FREIO',
          TmoTexto: '00:20/0,3333',
        },
      ],
    },
    {
      IdOS: 214356,
      NumeroOS: '214356',
      Consultor: '76',
      PrevisaoEntrega: '2026-12-02T15:00:00.000Z',
      Servicos: [
        { Descricao: 'TROCA DE ÓLEO', TmoTexto: '00:25/0,4167' },
        { Descricao: 'REVISÃO GERAL', TmoTexto: '00:35/0,5833' },
      ],
    },
  ]);

  assert.equal(canonical.length, 2);
  assert.equal(canonical[0].raw_id, '214355');
  assert.equal(canonical[0].consultor, 'LAZARO VICTOR SANTOS SOUSA');
  assert.equal(canonical[0].situacao_apontamento, 'Não informada');
  assert.equal(canonical[0].tecnico, 'WALLAS');
  assert.equal(canonical[0].tmo_servico, '01:00');
  assert.equal(
    canonical[0].solicitacao_cliente,
    'Moto falhando na baixa\nVerificar freio traseiro'
  );

  assert.equal(canonical[1].tecnico, 'SEM TÉCNICO');
  assert.equal(canonical[1].situacao_apontamento, 'Não informada');
  assert.equal(canonical[1].tmo_servico, '01:00');
  assert.equal(canonical[1].solicitacao_cliente, 'TROCA DE ÓLEO\nREVISÃO GERAL');

  const mapped = groupAndMapRows(canonical);
  assert.equal(mapped[0].rawId, '214355');
  assert.equal(mapped[0].situacaoApontamento, 'Não informada');
  assert.equal(mapped[0].tecnico, 'WALLAS');
  assert.equal(mapped[1].tecnico, undefined);
});

test('9) Extração de obterprincipal/{id}: readOrderRowId, normalizeOsDetailPayload e objetos aninhados', async () => {
  const { normalizeOsDetailPayload, readOrderRowId } = await import('../src/server/microwork.ts');
  const { groupAndMapRows, normalizeBoxRowsToCanonical } = await import(
    '../src/utils/boxNormalize.ts'
  );

  assert.equal(readOrderRowId({ Id: 88123 }), '88123');
  assert.equal(readOrderRowId({ IdOS: null, Id: 61412, NumeroOS: '214355' }), '61412');
  assert.equal(readOrderRowId({ IdOS: 0, Codigo: '61412' }), '61412');
  assert.equal(readOrderRowId({ IdOS: 99123 }), '99123');
  assert.equal(readOrderRowId({ Chave: 'OS-ABC-1' }), 'OS-ABC-1');
  assert.equal(readOrderRowId({ Codigo: '7744' }), '7744');
  assert.equal(readOrderRowId({ Numero: '214355' }), '214355');

  const obterPrincipalEnvelope = {
    sucesso: true,
    data: {
      Id: 214355,
      NumeroOS: '214355',
      Abertura: {
        SolicitacaoCliente: 'Barulho no freio dianteiro\nRevisão elétrica',
        PrevisaoEntrega: '2026-12-02T16:30:00.000Z',
        OSConsultores: [{ PessoaConsultor: { IdPessoa: 76, Nome: '76 - ANA CAROLINE (CAROL)' } }],
      },
      Veiculo: {
        Descricao: 'HONDA BIZ 125 EX',
        Placa: 'PKJ9A12',
      },
      Totais: {
        TempoTMO: '01:15/1,25',
        TotalServico: 180,
        TotalMercadoria: 65.5,
        ValorTotal: 245.5,
      },
      Apontamento: {
        Situacao: 'Em Execução',
      },
      Servicos: [
        {
          DescricaoServico: 'REVISÃO SISTEMA DE FREIO',
          Tmo: '00:45/0,75',
          IdTecnico: 143111,
        },
        {
          DescricaoServico: 'DIAGNÓSTICO ELÉTRICO',
          Tmo: '00:30/0,50',
        },
      ],
    },
  };

  const unwrapped = normalizeOsDetailPayload(obterPrincipalEnvelope);
  assert.ok(unwrapped);
  assert.ok(Array.isArray(unwrapped.Servicos), 'Servicos deve ser preservado');
  assert.ok(unwrapped.Abertura, 'Abertura deve ser preservado');

  // Também garante que payload direto com Servicos não descarta Consultor/Totais do topo
  const directPayload = {
    IdOS: 214356,
    Consultor: '67 - RAFAEL SOUZA SERTAO (RAFINHA) (073.105.465-20)',
    TotalTMO: '00:40/0,6667',
    Servicos: [{ Descricao: 'TROCA DE PASTILHA' }],
  };
  const directUnwrapped = normalizeOsDetailPayload(directPayload);
  assert.ok(directUnwrapped);
  assert.equal(directUnwrapped.Consultor, directPayload.Consultor);

  const canonical = normalizeBoxRowsToCanonical([unwrapped]);
  assert.equal(canonical.length, 1);
  assert.equal(canonical[0].consultor, 'ANA CAROLINE SILVA COQUEIRO');
  assert.equal(canonical[0].tecnico, 'CLEITON');
  assert.equal(canonical[0].modelo, 'HONDA BIZ 125 EX');
  assert.equal(canonical[0].placa, 'PKJ9A12');
  assert.equal(canonical[0].situacao_apontamento, 'Em Execução');
  assert.equal(canonical[0].tmo_servico, '01:15');
  assert.equal(
    canonical[0].solicitacao_cliente,
    'Barulho no freio dianteiro\nRevisão elétrica'
  );
  assert.equal(canonical[0].total_servico, 180);
  assert.equal(canonical[0].total_mercadoria, 65.5);
  assert.equal(canonical[0].valor_total, 245.5);

  const mapped = groupAndMapRows([unwrapped]);
  assert.equal(mapped[0].consultor, 'ANA CAROLINE SILVA COQUEIRO');
  assert.equal(mapped[0].tecnico, 'CLEITON');
  assert.equal(mapped[0].tmo, '01:15');
  assert.equal(mapped[0].situacaoApontamento, 'Em Execução');
});

test('10) Mapeamento exato do payload real de obterprincipal/{id} (O.S. 214373 / Id 61427)', async () => {
  const { normalizeOsDetailPayload } = await import('../src/server/microwork.ts');
  const {
    collectUnresolvedMicroWorkPersonIds,
    groupAndMapRows,
    normalizeBoxRowsToCanonical,
  } = await import('../src/utils/boxNormalize.ts');

  const realPayload61427 = {
    Id: 61427,
    Numero: 214373,
    OSSituacaoTexto: 'ABERTA',
    DataPrevisaoEntrega: '2026-12-02T12:20:00',
    IdPessoaConsultorAbertura: 95,
    IdPessoaConsultorInspecao: null,
    IdPessoaConsultorPreFechamento: null,
    IdPessoaConsultorFechamento: null,
    PreCheckListPessoaResponsavel: null,
    AutoCompletePessoaConsultorAbertura: {
      Id: 95,
      Texto: '95 - LAZARO VICTOR SANTOS SOUSA (055.029.665-42)',
    },
    AutoCompletePessoaConsultorInspecao: null,
    IdPessoaTecnico: null,
    AutoCompleteRevisaoPessoaTecnico: null,
    SolicitacaoCliente: 'troca de oleo',
    Servicos: null,
    _possuiitensdeservicogravados: false,
    Placa: 'TMP-2F33',
    Chassi: '9C2JB0100TR452035',
    ModeloTexto: '13154 - POP 110I ES',
    PessoaProprietarioTexto: '151489 - DIEGO LUIZ GOMES BRITO (075.581.355-32)',
    ValorTotalServicos: 0,
    ValorTotalMercadorias: 0,
    ValorTotal: 0,
    ValorTotalContaAReceber: 0,
  };

  const unwrapped = normalizeOsDetailPayload(realPayload61427);
  assert.ok(unwrapped);

  const canonical = normalizeBoxRowsToCanonical([unwrapped]);
  assert.equal(canonical.length, 1);
  assert.equal(canonical[0].raw_id, '61427');
  assert.equal(canonical[0].numero_os, '214373');
  assert.equal(canonical[0].previsao_hora, '12:20');
  assert.equal(canonical[0].consultor, 'LAZARO VICTOR SANTOS SOUSA');
  assert.equal(canonical[0].consultor_id, '95');
  assert.equal(canonical[0].tecnico, 'SEM TÉCNICO');
  assert.equal(canonical[0].solicitacao_cliente, 'troca de oleo');
  assert.equal(canonical[0].tmo_servico, '—');
  assert.equal(canonical[0].modelo, 'POP 110I ES');
  assert.equal(canonical[0].cliente, 'DIEGO LUIZ GOMES BRITO');
  assert.equal(canonical[0].placa, 'TMP-2F33');
  assert.equal(canonical[0].chassi, '9C2JB0100TR452035');

  const mapped = groupAndMapRows([unwrapped]);
  assert.equal(mapped[0].rawId, '61427');
  assert.equal(mapped[0].os, '214373');
  assert.equal(mapped[0].previsao, '12:20');
  assert.equal(mapped[0].consultor, 'LAZARO VICTOR SANTOS SOUSA');
  assert.equal(mapped[0].tecnico, undefined);
  assert.equal(mapped[0].solicitacao, 'troca de oleo');
  assert.equal(mapped[0].tmo, '—');
  assert.equal(mapped[0].veiculo, 'POP 110I ES');
  assert.equal(mapped[0].cliente, 'DIEGO LUIZ GOMES BRITO');
  assert.equal(mapped[0].placa, 'TMP-2F33');
  assert.equal(mapped[0].chassi, '9C2JB0100TR452035');

  // Fallback para IdPessoaConsultorInspecao, AutoCompleteRevisaoPessoaTecnico e ValorTotalContaAReceber
  const secondary = normalizeBoxRowsToCanonical([
    {
      Id: 61428,
      Numero: 214374,
      OSSituacaoTexto: 'ABERTA',
      DataPrevisaoEntrega: '2026-12-02T15:45:00',
      IdPessoaConsultorAbertura: null,
      IdPessoaConsultorInspecao: 136077,
      IdPessoaTecnico: 72126,
      AutoCompleteRevisaoPessoaTecnico: { Texto: '72126 - DANILHO CUNHA AMORIM' },
      ValorTotal: 0,
      ValorTotalContaAReceber: 199.9,
    },
  ]);
  assert.equal(secondary[0].previsao_hora, '15:45');
  assert.equal(secondary[0].consultor, 'KAILANE SOARES DE ALMEIDA');
  assert.equal(secondary[0].tecnico, 'DANILHO CUNHA AMORIM');
  assert.equal(secondary[0].valor_total, 199.9);

  // Coleta IDs desconhecidos de consultor/técnico para consulta dinâmica em pesquisarpessoas
  const unresolved = collectUnresolvedMicroWorkPersonIds([
    {
      Id: 61429,
      IdPessoaConsultorAbertura: 999888,
      IdPessoaTecnico: 777666,
    },
  ]);
  assert.deepEqual(unresolved.sort(), ['777666', '999888']);
});

test('11) Extração de obterapontamentos/{id}/3: múltiplos técnicos, TMOServico/TMOPrevisto, DataHoraInicial e status EM ANDAMENTO', async () => {
  const { normalizeOsApontamentosPayload } = await import('../src/server/microwork.ts');
  const {
    groupAndMapRows,
    matchesTecnicoFilter,
    normalizeBoxRowsToCanonical,
    splitUniqueTecnicoNames,
  } = await import('../src/utils/boxNormalize.ts');

  const rawApontamentos = [
    {
      IdOSItem: 901,
      Servico: 'REVISÃO 12.000 KM',
      TMOServico: '00:15/0,25',
      TempoGasto: '00:10',
      Programacao: '2026-12-02T09:00:00',
      Tecnicos: [
        {
          Tecnico: 'WANDERLEY SILVA SANTOS',
          TMOPrevisto: '00:15',
          OSApontamentoSituacao: 'EM ANDAMENTO',
          IdOSApontamentoItemSituacao: 2,
          Apontamentos: [
            {
              DataHoraInicial: '2026-12-02T09:15:00',
              DataHoraFinal: null,
              TipoPausa: null,
            },
          ],
        },
      ],
    },
    {
      IdOSItem: 902,
      Servico: 'TROCA DE PASTILHA DE FREIO',
      TMOServico: null,
      Programacao: '2026-12-02T10:00:00',
      Tecnicos: [
        {
          IdPessoaTecnico: 143111,
          Tecnico: '143111 - CLEITON',
          TMOPrevisto: '00:25',
          OSApontamentoSituacao: 'AGUARDANDO INÍCIO',
          IdOSApontamentoItemSituacao: 1,
          Apontamentos: [],
        },
      ],
    },
  ];

  const normalizedPayload = normalizeOsApontamentosPayload(rawApontamentos);
  assert.ok(normalizedPayload);
  assert.equal(normalizedPayload.length, 2);
  assert.deepEqual(normalizeOsApontamentosPayload([]), []);

  const rowWithApontamentos = {
    Id: 61427,
    Numero: 214373,
    OSSituacaoTexto: 'ABERTA',
    DataPrevisaoEntrega: '2099-12-03T17:30:00',
    IdPessoaConsultorAbertura: 95,
    SolicitacaoCliente: 'Revisão geral',
    ApontamentosDetalhes: normalizedPayload,
  };

  const canonical = normalizeBoxRowsToCanonical([rowWithApontamentos]);
  assert.equal(canonical.length, 1);
  assert.equal(canonical[0].tecnico, 'WANDERLEY SILVA SANTOS, CLEITON');
  assert.equal(canonical[0].tmo_servico, '00:40');
  assert.equal(canonical[0].situacao_apontamento, 'EM ANDAMENTO');
  assert.equal(canonical[0].status_box, 'EM ANDAMENTO');
  assert.equal(canonical[0].apontamentos_detalhes?.length, 2);

  const mapped = groupAndMapRows(canonical);
  assert.equal(mapped.length, 1);
  assert.equal(mapped[0].status, 'EM ANDAMENTO');
  assert.equal(mapped[0].tecnico, 'WANDERLEY SILVA SANTOS, CLEITON');
  assert.equal(mapped[0].tmo, '00:40');
  assert.equal(mapped[0].situacaoApontamento, 'EM ANDAMENTO');
  assert.equal(mapped[0].apontamentosDetalhes?.length, 2);
  assert.equal(mapped[0].apontamentosDetalhes?.[0].tecnicos[0].inicio, '2026-12-02T09:15:00');
  assert.deepEqual(splitUniqueTecnicoNames(mapped[0].tecnico), [
    'WANDERLEY SILVA SANTOS',
    'CLEITON',
  ]);
  assert.equal(matchesTecnicoFilter(mapped[0].tecnico, 'WANDERLEY SILVA SANTOS'), true);
  assert.equal(matchesTecnicoFilter(mapped[0].tecnico, 'CLEITON'), true);
  assert.equal(matchesTecnicoFilter(mapped[0].tecnico, 'WALLAS'), false);
});

test('12) TMO por revisão: normalização, formatação, computeModelRevision e mensagem WhatsApp', async () => {
  const { computeModelRevision, formatTmoHours, normalizeTmoHours } = await import(
    '../src/utils/pricing.ts'
  );
  const { buildWhatsAppScheduleMessage } = await import('../src/utils/whatsappSchedule.ts');

  assert.equal(normalizeTmoHours('1,35'), 1.35);
  assert.equal(normalizeTmoHours(2.5), 2.5);
  assert.equal(normalizeTmoHours(''), null);
  assert.equal(normalizeTmoHours(-1), null);
  assert.equal(formatTmoHours(1.35), '1,35 h');
  assert.equal(formatTmoHours(2), '2,0 h');
  assert.equal(formatTmoHours(0), '0,0 h');

  const partsMap = {
    '90401KRMR20': {
      code: '90401KRMR20',
      description: 'ARRUELA DRENO 12MM',
      unit: 'UN',
      default_qty: 1,
      price: 5.5,
      mode: 'manual' as const,
      is_optional: false,
      microwork_price: null,
      sync_status: 'Manual',
      updated_at: '2026-12-02T00:00:00Z',
    },
  };
  const revisionParts = [
    {
      id: 1,
      model_id: 10,
      revision_number: 3,
      part_code: '90401KRMR20',
      quantity: 1,
    },
  ];
  const summary = computeModelRevision(10, 3, revisionParts, partsMap, 120, {
    tmoHours: 1.35,
  });

  assert.equal(summary.tmoHours, 1.35);
  assert.equal(summary.partsTotalWithOptionals, 5.5);
  assert.equal(summary.laborCost, 120);
  assert.equal(summary.totalWithOptionals, 125.5);

  const msg = buildWhatsAppScheduleMessage({
    model: {
      id: 10,
      name: 'CG 160 Titan',
      segment_slug: 'street',
      image_url: '',
      labor_price: 120,
      hidden: false,
      sort_order: 1,
    },
    revisionNumber: 3,
    revisionLabel: '3ª Revisão',
    revisionSubtitle: '12.000 km ou 12 meses',
    summary,
    includeOptionals: true,
    includeDownloadedImageNote: false,
  });

  assert.match(msg, /TMO previsto \(tempo de serviço\):\* 1,35 h/);
  assert.match(msg, /CG 160 TITAN/);
});

test('13) Catálogo Honda Abril/2026: peças oficiais por revisão (1ª à 7ª), TMO padrão dos 14 modelos e 6 templates futuros', async () => {
  const {
    INITIAL_PARTS,
    UPCOMING_APRIL_2026_MODEL_TEMPLATES,
    getDefaultTmoByModelName,
    getOfficialRevisionPartsByModelName,
    normalizeCanonicalPartCode,
  } = await import('../src/server/seedData.ts');

  assert.equal(normalizeCanonicalPartCode('90401-KRM-R20'), '90401KRMR20');
  assert.ok(INITIAL_PARTS.length >= 60);

  const expectedModels = [
    'POP 110i',
    'BIZ 125',
    'ELITE 125',
    'PCX 160',
    'ADV 160',
    'CG 160',
    'NXR Bros 160',
    'XRE 190',
    'CB 300F Twister',
    'Sahara 300',
    'XR 300L Tornado',
    'CB 500X',
    'CB Hornet 500',
    'NX 500',
  ];

  for (const name of expectedModels) {
    const tmo = getDefaultTmoByModelName(name);
    assert.ok(tmo, `TMO padrão deve existir para ${name}`);
    assert.equal(tmo!.length, 7);
    let totalModelParts = 0;
    for (let rev = 1; rev <= 7; rev++) {
      assert.ok(
        typeof tmo![rev - 1] === 'number' && tmo![rev - 1] > 0,
        `TMO inválido em ${name} rev ${rev}`
      );
      const revParts = getOfficialRevisionPartsByModelName(name, rev);
      totalModelParts += revParts.length;
      if (!['CB 500X', 'CB Hornet 500', 'NX 500'].includes(name) || ![2, 6].includes(rev)) {
        assert.ok(revParts.length > 0, `Peças oficiais devem existir para ${name} rev ${rev}`);
      }
    }
    assert.ok(totalModelParts > 0, `Total de peças oficiais deve ser > 0 para ${name}`);
  }

  // Confere exemplo específico: POP 110i na 1ª e 2ª revisão
  const popRev1 = getOfficialRevisionPartsByModelName('POP 110i (2025~2026)', 1);
  const popRev2 = getOfficialRevisionPartsByModelName('POP 110i (2025~2026)', 2);
  assert.ok(popRev1.some((p) => normalizeCanonicalPartCode(p.part_code) === '90401KRMR20'));
  assert.ok(popRev2.some((p) => normalizeCanonicalPartCode(p.part_code) === '12365K1MT00'));

  // Confere os 6 templates futuros do Manual Abril/2026
  assert.equal(UPCOMING_APRIL_2026_MODEL_TEMPLATES.length, 6);
  for (const tpl of UPCOMING_APRIL_2026_MODEL_TEMPLATES) {
    assert.ok(tpl.name.length > 0);
    assert.ok(Array.isArray(tpl.tmo_by_revision) && tpl.tmo_by_revision.length === 7);
  }
});

test('14) Fila global MicroWork executa estritamente 1 requisição por vez e respeita intervalo mínimo', async () => {
  const {
    MICROWORK_MIN_GAP_MS,
    enqueueMicroWorkSessionCall,
  } = await import('../src/server/microwork.ts');

  assert.ok(MICROWORK_MIN_GAP_MS >= 300 && MICROWORK_MIN_GAP_MS <= 500);

  let active = 0;
  let maxActive = 0;
  const timestamps: number[] = [];

  await Promise.all(
    [0, 1, 2].map((idx) =>
      enqueueMicroWorkSessionCall(
        async () => {
          active += 1;
          maxActive = Math.max(maxActive, active);
          timestamps.push(Date.now());
          await new Promise((r) => setTimeout(r, 15));
          active -= 1;
          return idx;
        },
        { minGapMs: 80 }
      )
    )
  );

  assert.equal(maxActive, 1);
  assert.equal(timestamps.length, 3);
  assert.ok(timestamps[1] - timestamps[0] >= 75);
  assert.ok(timestamps[2] - timestamps[1] >= 75);
});

test('15) Backoff exponencial em HTTP 409 (2s/4s/8s) e captura automática de X-New-Token', async () => {
  const {
    MICROWORK_409_BACKOFF_DELAYS_MS,
    executeQueuedMicroWorkRequest,
    getEffectiveMicroWorkToken,
  } = await import('../src/server/microwork.ts');

  assert.deepEqual([...MICROWORK_409_BACKOFF_DELAYS_MS], [2000, 4000, 8000]);

  let callCount = 0;
  const seenAuthHeaders: string[] = [];

  const res = await executeQueuedMicroWorkRequest({
    url: 'https://microworkcloud.com.br/api/mercadoria/teste',
    method: 'GET',
    minGapMs: 0,
    backoffDelaysMs: [5, 10, 15],
    baseToken: 'token-inicial-abc',
    buildHeaders: (effectiveToken) => ({
      Authorization: `Bearer ${effectiveToken || 'token-inicial-abc'}`,
    }),
    fetchImpl: (async (_input: RequestInfo | URL, init?: RequestInit) => {
      callCount += 1;
      const headers = (init?.headers || {}) as Record<string, string>;
      seenAuthHeaders.push(headers.Authorization || '');

      if (callCount <= 2) {
        return new Response('Token locked due to concurrent access', {
          status: 409,
          headers: callCount === 2 ? { 'X-New-Token': 'Bearer token-renovado-xyz' } : {},
        });
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch,
  });

  assert.equal(callCount, 3);
  assert.equal(res.attempts, 3);
  assert.equal(res.resp.status, 200);
  assert.equal(seenAuthHeaders[2], 'Bearer token-renovado-xyz');
  assert.equal(getEffectiveMicroWorkToken(), 'token-renovado-xyz');

  // Garante também limite máximo de 3 retries (4 tentativas totais) quando 409 persiste
  let exhaustedCalls = 0;
  const exhausted = await executeQueuedMicroWorkRequest({
    url: 'https://microworkcloud.com.br/api/mercadoria/teste-409',
    method: 'GET',
    minGapMs: 0,
    backoffDelaysMs: [5, 5, 5],
    buildHeaders: () => ({ Authorization: 'Bearer token-renovado-xyz' }),
    fetchImpl: (async () => {
      exhaustedCalls += 1;
      return new Response('locked', { status: 409 });
    }) as typeof fetch,
  });
  assert.equal(exhaustedCalls, 4);
  assert.equal(exhausted.attempts, 4);
  assert.equal(exhausted.resp.status, 409);
});

test('16) Normalização de códigos de peças (com/sem hífen) e extração de ValorBaseVenda da empresa 3', async () => {
  const {
    extractValorBaseVendaForCompany,
    findExactMercadoriaMatch,
    normalizePartCodeForMatch,
  } = await import('../src/server/microwork.ts');

  assert.equal(normalizePartCodeForMatch('12365-K1M-T00'), '12365K1MT00');
  assert.equal(normalizePartCodeForMatch(' 90401-krm-r20 '), '90401KRMR20');

  const items = [
    { IdMercadoriaBase: 4412, Codigo: '12365K1MT00', Descricao: 'GUARNIÇÃO TAMPA VÁLVULA' },
    { IdMercadoriaBase: 4413, CodigoOriginal: '90401-KRM-R20', Descricao: 'ARRUELA DRENO 12MM' },
  ];

  const matchWithHyphens = findExactMercadoriaMatch(items, '12365-K1M-T00');
  assert.ok(matchWithHyphens);
  assert.equal(matchWithHyphens!.idMercadoriaBase, '4412');

  const matchWithoutHyphens = findExactMercadoriaMatch(items, '90401KRMR20');
  assert.ok(matchWithoutHyphens);
  assert.equal(matchWithoutHyphens!.idMercadoriaBase, '4413');

  const saldoPayload = [
    { IdEmpresa: 1, ValorBaseVenda: 99.9 },
    { IdEmpresa: 3, ValorBaseVenda: '42,75' },
  ];
  const company3 = extractValorBaseVendaForCompany(saldoPayload, '3');
  assert.equal(company3.companyMatched, true);
  assert.equal(company3.salePrice, 42.75);
});

test('17) Rota /relatorio valida URL antes de chamar MicroWork e consulta exclusivamente MICROWORK_RELATORIO_API_URL', async () => {
  const { fetchMicroWorkRelatorio } = await import('../src/server/relatorio.ts');

  const prevUrl = process.env.MICROWORK_RELATORIO_API_URL;
  const prevSchema = process.env.MICROWORK_SCHEMA;
  const prevToken = process.env.MICROWORK_TOKEN;
  const prevCookie = process.env.MICROWORK_COOKIE;
  const origFetch = globalThis.fetch;

  try {
    process.env.MICROWORK_SCHEMA = 'org000485';
    process.env.MICROWORK_TOKEN = 'test-token-relatorio';
    process.env.MICROWORK_COOKIE = 'session=ok';

    // 1. URL inválida ou local bloqueada não dispara chamadas HTTP e retorna 400
    let calledUrls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calledUrls.push(String(input));
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    process.env.MICROWORK_RELATORIO_API_URL = 'http://127.0.0.1:9000/interno';
    const blockedRes = await fetchMicroWorkRelatorio({
      mes: '2026-12',
      dataInicial: '2026-12-01',
      dataFinal: '2026-12-02',
    });
    assert.equal(blockedRes.ok, false);
    assert.equal(blockedRes.status, 400);
    assert.equal(calledUrls.length, 0);

    // 2. URL dedicada válida chama SOMENTE o endpoint de relatório (sem ObterMultiSelect / pesquisarpessoas)
    calledUrls = [];
    const targetEndpoint = 'https://microworkcloud.com.br/api/relatorio/oficina/consolidado';
    process.env.MICROWORK_RELATORIO_API_URL = targetEndpoint;

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calledUrls.push(String(input));
      return new Response(
        JSON.stringify({
          summary: {
            vendasGerais: 1500,
            vendasMaoDeObra: 600,
            vendasMercadorias: 900,
            passagens: 5,
            revisoes: 450,
          },
          mixMercadorias: [{ key: 'pecas', valor: 900, unidades: 10 }],
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }
      );
    }) as typeof fetch;

    const okRes = await fetchMicroWorkRelatorio({
      mes: '2026-12',
      dataInicial: '2026-12-01',
      dataFinal: '2026-12-03',
    });
    assert.equal(okRes.ok, true);
    assert.equal(okRes.status, 200);
    assert.deepEqual(calledUrls, [targetEndpoint]);
    assert.equal(okRes.data?.summary.vendasGerais, 1500);
    assert.equal(okRes.data?.summary.passagens, 5);
  } finally {
    globalThis.fetch = origFetch;
    if (prevUrl !== undefined) process.env.MICROWORK_RELATORIO_API_URL = prevUrl;
    else delete process.env.MICROWORK_RELATORIO_API_URL;
    if (prevSchema !== undefined) process.env.MICROWORK_SCHEMA = prevSchema;
    else delete process.env.MICROWORK_SCHEMA;
    if (prevToken !== undefined) process.env.MICROWORK_TOKEN = prevToken;
    else delete process.env.MICROWORK_TOKEN;
    if (prevCookie !== undefined) process.env.MICROWORK_COOKIE = prevCookie;
    else delete process.env.MICROWORK_COOKIE;
  }
});

test('18) Preço de contingência: resolveContingencyFallbackUpdate preserva/ativa valor salvo sem zerar em falhas do MicroWork', async () => {
  const { resolveContingencyFallbackUpdate } = await import('../src/server/microwork.ts');
  const nowIso = '2026-12-03T12:00:00.000Z';

  // 1. Usa manualFallbackPrice salvo quando ERP falha (401/403/sem resposta)
  const withStoredFallback = resolveContingencyFallbackUpdate(
    {
      code: '90401KRMR20',
      price: 12.5,
      mode: 'auto',
      manualFallbackPrice: 14.9,
      manualFallbackUpdatedAt: '2026-12-01T10:00:00.000Z',
    },
    'Falha HTTP 401 no MicroWork',
    nowIso
  );
  assert.equal(withStoredFallback.usedContingency, true);
  assert.equal(withStoredFallback.price, 14.9);
  assert.equal(withStoredFallback.manualFallbackPrice, 14.9);
  assert.equal(withStoredFallback.manualFallbackUpdatedAt, '2026-12-01T10:00:00.000Z');
  assert.match(withStoredFallback.syncStatus, /Contingência \(último preço salvo\)/);

  // 2. Faz backfill automático a partir de price positivo se manualFallbackPrice ainda for nulo
  const withBackfilledCurrent = resolveContingencyFallbackUpdate(
    {
      code: '12365K1MT00',
      price: 29.9,
      mode: 'auto',
      manualFallbackPrice: null,
      updatedAt: '2026-12-02T09:00:00.000Z',
    },
    'Preço não informado para empresa 3',
    nowIso
  );
  assert.equal(withBackfilledCurrent.usedContingency, true);
  assert.equal(withBackfilledCurrent.price, 29.9);
  assert.equal(withBackfilledCurrent.manualFallbackPrice, 29.9);
  assert.equal(withBackfilledCurrent.manualFallbackUpdatedAt, '2026-12-02T09:00:00.000Z');

  // 3. Sem fallback nem preço positivo, não gera NaN
  const withoutFallback = resolveContingencyFallbackUpdate(
    {
      code: 'SEM_PRECO',
      price: 0,
      mode: 'auto',
      manualFallbackPrice: null,
    },
    'Item não localizado',
    nowIso
  );
  assert.equal(withoutFallback.usedContingency, false);
  assert.equal(withoutFallback.price, 0);
  assert.equal(withoutFallback.manualFallbackPrice, null);
  assert.match(withoutFallback.syncStatus, /sem preço de contingência/);
});

test('19) Opção e filtro Garantia no BOX: reconhecimento por tipo/solicitação e presença garantida nas opções', async () => {
  const { getBoxTipoFilterOptions, isGarantiaOrder, matchesTipoFilter } = await import(
    '../src/utils/boxNormalize.ts'
  );

  const garantiaPorTipo = { tipo: 'Garantia Honda', solicitacao: 'Troca de retentor' };
  const garantiaPorSolicitacao = { tipo: '—', solicitacao: 'Atendimento em garantia de fábrica' };
  const revisaoComum = { tipo: 'Revisão', solicitacao: 'Revisão 6.000 km' };

  assert.equal(isGarantiaOrder(garantiaPorTipo), true);
  assert.equal(isGarantiaOrder(garantiaPorSolicitacao), true);
  assert.equal(isGarantiaOrder(revisaoComum), false);

  // Mesmo quando não há O.S. de Garantia no dia, a opção Garantia deve aparecer com contagem 0
  const emptyOptions = getBoxTipoFilterOptions([revisaoComum]);
  assert.equal(emptyOptions[0].value, 'GARANTIA');
  assert.equal(emptyOptions[0].label, 'Garantia');
  assert.equal(emptyOptions[0].count, 0);

  const mixedOptions = getBoxTipoFilterOptions([
    garantiaPorTipo,
    garantiaPorSolicitacao,
    revisaoComum,
  ]);
  assert.equal(mixedOptions[0].value, 'GARANTIA');
  assert.equal(mixedOptions[0].count, 2);
  assert.ok(mixedOptions.some((opt) => opt.label === 'Revisão' && opt.count === 1));

  assert.equal(matchesTipoFilter(garantiaPorTipo, 'GARANTIA'), true);
  assert.equal(matchesTipoFilter(garantiaPorSolicitacao, 'GARANTIA'), true);
  assert.equal(matchesTipoFilter(revisaoComum, 'GARANTIA'), false);
  assert.equal(matchesTipoFilter(revisaoComum, 'TODOS'), true);
  assert.equal(matchesTipoFilter(revisaoComum, 'TIPO:revisao'), true);
});

test('20) Enquadramento da imagem do hero: normalizeHeroImagePosition e persistência em mergeWithDefaultVisualConfig', async () => {
  const {
    DEFAULT_HERO_IMAGE_POSITION,
    mergeWithDefaultVisualConfig,
    normalizeHeroImagePosition,
  } = await import('../src/utils/visualBuilder.ts');

  assert.deepEqual(normalizeHeroImagePosition(undefined), DEFAULT_HERO_IMAGE_POSITION);
  assert.deepEqual(normalizeHeroImagePosition({ x: -15, y: 140, zoom: 250 }), {
    x: 0,
    y: 100,
    zoom: 160,
  });
  assert.deepEqual(normalizeHeroImagePosition({ x: 50, y: 50, zoom: 80 }), {
    x: 50,
    y: 50,
    zoom: 100,
  });

  const merged = mergeWithDefaultVisualConfig(
    { heroImagePosition: { x: 50, y: 38, zoom: 115 } },
    [1, 2]
  );
  assert.deepEqual(merged.heroImagePosition, { x: 50, y: 38, zoom: 115 });
});

test('21) Cooldown global de HTTP 409 bloqueia chamadas seguintes e resolveContingencyFallbackUpdate aproveita microworkPrice', async () => {
  const {
    MICROWORK_PRICE_SYNC_GAP_MS,
    enqueueMicroWorkSessionCall,
    executeQueuedMicroWorkRequest,
    isPriceSyncRunning,
    resolveContingencyFallbackUpdate,
  } = await import('../src/server/microwork.ts');

  assert.equal(MICROWORK_PRICE_SYNC_GAP_MS, 700);
  assert.equal(typeof isPriceSyncRunning(), 'boolean');

  let active = 0;
  let maxActive = 0;
  const callTimestamps: number[] = [];

  const firstPromise = executeQueuedMicroWorkRequest({
    url: 'https://microworkcloud.com.br/api/mercadoria/cooldown-1',
    method: 'GET',
    minGapMs: 0,
    backoffDelaysMs: [90],
    buildHeaders: () => ({ Authorization: 'Bearer token-cooldown' }),
    fetchImpl: (async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      callTimestamps.push(Date.now());
      try {
        if (callTimestamps.length === 1) {
          return new Response('Token locked due to concurrent access', { status: 409 });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      } finally {
        active -= 1;
      }
    }) as typeof fetch,
  });

  // Chamada concorrente na fila deve respeitar o cooldown de 90ms disparado pelo 409
  const secondPromise = enqueueMicroWorkSessionCall(
    async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      callTimestamps.push(Date.now());
      active -= 1;
      return 'queued-after-409';
    },
    { minGapMs: 0 }
  );

  const [firstRes, secondRes] = await Promise.all([firstPromise, secondPromise]);
  assert.equal(firstRes.resp.status, 200);
  assert.equal(secondRes, 'queued-after-409');
  assert.equal(maxActive, 1);
  assert.equal(callTimestamps.length, 3);
  assert.ok(callTimestamps[1] - callTimestamps[0] >= 75);

  const fromMicrowork = resolveContingencyFallbackUpdate(
    {
      code: '17211KWGB00',
      price: 0,
      mode: 'auto',
      microworkPrice: 54.8,
      manualFallbackPrice: null,
      updatedAt: '2026-12-03T10:00:00.000Z',
    },
    'HTTP 409',
    '2026-12-04T12:00:00.000Z'
  );
  assert.equal(fromMicrowork.usedContingency, true);
  assert.equal(fromMicrowork.price, 54.8);
  assert.equal(fromMicrowork.manualFallbackPrice, 54.8);
  assert.equal(fromMicrowork.manualFallbackUpdatedAt, '2026-12-03T10:00:00.000Z');
});

test('22) Endpoint obtermercadoria/{idMercadoria}: extração de idMercadoria, URL gerencial e leitura de ValorBaseVenda em objeto de detalhe', async () => {
  const {
    buildObterMercadoriaUrl,
    extractValorBaseVendaForCompany,
    findExactMercadoriaMatch,
  } = await import('../src/server/microwork.ts');

  const matchWithIdMercadoria = findExactMercadoriaMatch(
    [{ IdMercadoria: 98765, IdMercadoriaBase: 4412, Codigo: '90401KRMR20' }],
    '90401-KRM-R20'
  );
  assert.ok(matchWithIdMercadoria);
  assert.equal(matchWithIdMercadoria!.idMercadoria, '98765');
  assert.equal(matchWithIdMercadoria!.idMercadoriaBase, '4412');

  assert.equal(
    buildObterMercadoriaUrl('https://microworkcloud.com.br/', '98765'),
    'https://microworkcloud.com.br/api/mercadoria/consultagerencial/obtermercadoria/98765'
  );
  assert.equal(
    buildObterMercadoriaUrl('https://microworkcloud.com.br/', '98765', 'direct'),
    'https://microworkcloud.com.br/api/mercadoria/obtermercadoria/98765'
  );

  // 1. Objeto direto retornado por obtermercadoria/{idMercadoria}
  const directObj = extractValorBaseVendaForCompany(
    { IdMercadoria: 98765, Codigo: '90401KRMR20', ValorBaseVenda: '12,45' },
    '3'
  );
  assert.equal(directObj.companyMatched, true);
  assert.equal(directObj.salePrice, 12.45);

  // 2. Envelope { sucesso: true, data: { ... } } com Valores.ValorBaseVenda
  const wrappedObj = extractValorBaseVendaForCompany(
    { sucesso: true, data: { IdMercadoria: 98765, IdEmpresa: 3, Valores: { ValorBaseVenda: 68.9 } } },
    '3'
  );
  assert.equal(wrappedObj.companyMatched, true);
  assert.equal(wrappedObj.salePrice, 68.9);

  // 3. Array aninhado Saldos dentro do detalhe (priorizando empresa 3)
  const nestedSaldos = extractValorBaseVendaForCompany(
    {
      IdMercadoria: 98765,
      Saldos: [
        { IdEmpresa: 1, ValorBaseVenda: 99.0 },
        { IdEmpresa: 3, ValorBaseVenda: 54.3 },
      ],
    },
    '3'
  );
  assert.equal(nestedSaldos.companyMatched, true);
  assert.equal(nestedSaldos.salePrice, 54.3);

  // 4. ValorBaseVenda explícito igual a 0 não cai em aliases
  const zeroBase = extractValorBaseVendaForCompany(
    { IdMercadoria: 98765, IdEmpresa: 3, ValorBaseVenda: 0, ValorVenda: 25.0 },
    '3'
  );
  assert.equal(zeroBase.companyMatched, true);
  assert.equal(zeroBase.salePrice, null);
});

test('23) Impede execuções simultâneas entre teste de conexão e sincronização (HTTP 409 preventivo)', async () => {
  const {
    acquireBoxSyncLock,
    isMicroWorkTestRunning,
    releaseBoxSyncLock,
    resetBoxSyncLockOnStartup,
    testMicroWorkConnection,
  } = await import('../src/server/microwork.ts');

  assert.equal(isMicroWorkTestRunning(), false);
  resetBoxSyncLockOnStartup();

  // 1. Durante lock do BOX, testMicroWorkConnection é barrado imediatamente com status 409 sem disparar HTTP
  const lockAttempt = acquireBoxSyncLock('manual');
  assert.equal(lockAttempt.acquired, true);
  let blockedByBox;
  try {
    blockedByBox = await testMicroWorkConnection({
      baseUrl: 'https://microworkcloud.com.br',
      schema: 'org000485',
      companyId: '3',
      token: 'fake-token-for-concurrency-test',
    });
  } finally {
    if (lockAttempt.acquired) {
      releaseBoxSyncLock(lockAttempt.lockId);
    }
  }
  assert.equal(blockedByBox.ok, false);
  assert.equal(blockedByBox.status, 409);

  // 2. Dois testes de conexão simultâneos: o segundo é barrado imediatamente com status 409
  const origFetch = globalThis.fetch;
  let releaseFirstTest!: () => void;
  const gate = new Promise<void>((resolve) => {
    releaseFirstTest = resolve;
  });
  let fetchCalls = 0;
  globalThis.fetch = (async () => {
    fetchCalls += 1;
    await gate;
    return new Response(JSON.stringify([{ IdMercadoria: 101, Codigo: '90401' }]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const firstTestPromise = testMicroWorkConnection({
      baseUrl: 'https://microworkcloud.com.br',
      schema: 'org000485',
      companyId: '3',
      token: 'fake-token-for-concurrency-test',
    });

    // Aguarda microtask para inFlightConnectionTestPromise estar ativo
    await Promise.resolve();
    assert.equal(isMicroWorkTestRunning(), true);

    const secondTestResult = await testMicroWorkConnection({
      baseUrl: 'https://microworkcloud.com.br',
      schema: 'org000485',
      companyId: '3',
      token: 'fake-token-for-concurrency-test',
    });
    assert.equal(secondTestResult.ok, false);
    assert.equal(secondTestResult.status, 409);

    releaseFirstTest();
    const firstTestResult = await firstTestPromise;
    assert.equal(firstTestResult.ok, true);
    assert.equal(fetchCalls, 1);
    assert.equal(isMicroWorkTestRunning(), false);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('24) Bloqueio de peça duplicada na revisão e ignorar duplicadas em Copiar peças sem somar quantidades', async () => {
  const {
    DUPLICATE_REVISION_PART_MESSAGE,
    deduplicateRevisionItems,
    findRevisionPartIndexByCode,
    hasRevisionPartCode,
    mergeCopiedRevisionParts,
  } = await import('../src/utils/pricing.ts');

  assert.equal(
    DUPLICATE_REVISION_PART_MESSAGE,
    'Esta peça já foi adicionada nesta revisão. Caso precise de mais unidades, altere a quantidade na linha já existente.'
  );

  const existing = [
    { part_code: '90401KRMR20', quantity: 1 },
    { part_code: '12365-K1M-T00', quantity: 2 },
  ];

  // Reconhece código idêntico ou equivalente (com/sem hífen/espaço/maiúscula)
  assert.equal(hasRevisionPartCode(existing, '90401KRMR20'), true);
  assert.equal(hasRevisionPartCode(existing, ' 90401-krm-r20 '), true);
  assert.equal(findRevisionPartIndexByCode(existing, '12365K1MT00'), 1);
  assert.equal(hasRevisionPartCode(existing, '31916KRM841'), false);

  // Copiar peças mantém quantidades existentes intactas (não soma) e ignora códigos já presentes
  const copyResult = mergeCopiedRevisionParts(existing, [
    { part_code: '90401-KRM-R20', quantity: 5 },
    { part_code: '31916KRM841', quantity: 1 },
    { part_code: '12365-K1M-T00', quantity: 3 },
    { part_code: '17211KWGB00', quantity: 1 },
  ]);

  assert.equal(copyResult.addedCount, 2);
  assert.deepEqual(copyResult.skippedCodes, ['90401-KRM-R20', '12365-K1M-T00']);
  assert.deepEqual(copyResult.merged, [
    { part_code: '90401KRMR20', quantity: 1 },
    { part_code: '12365-K1M-T00', quantity: 2 },
    { part_code: '31916KRM841', quantity: 1 },
    { part_code: '17211KWGB00', quantity: 1 },
  ]);

  // Deduplicação defensiva mantém primeira ocorrência sem somar
  assert.deepEqual(
    deduplicateRevisionItems([
      { part_code: '90401KRMR20', quantity: 2 },
      { part_code: '90401-KRM-R20', quantity: 4 },
      { part_code: '31916KRM841', quantity: 1 },
    ]),
    [
      { part_code: '90401KRMR20', quantity: 2 },
      { part_code: '31916KRM841', quantity: 1 },
    ]
  );
});

test('25) Validação e classificação segura de modelo_3d_url (GLB/GLTF, iframe embed, bloqueio XSS) e bootstrap', async () => {
  const { classifyModel3dSource, isValidModel3dInput, normalizeModel3dInput } = await import(
    '../src/utils/model3d.ts'
  );
  const { normalizePublicBootstrapData } = await import('../src/utils/bootstrapNormalize.ts');

  // GLB / GLTF com e sem query string
  assert.deepEqual(classifyModel3dSource('https://cdn.exemplo.com/motos/cg160.glb?v=2'), {
    kind: 'gltf',
    src: 'https://cdn.exemplo.com/motos/cg160.glb?v=2',
  });
  assert.deepEqual(classifyModel3dSource('/uploads/biz125.gltf'), {
    kind: 'gltf',
    src: '/uploads/biz125.gltf',
  });

  // Extração de iframe embed + conversão de link Sketchfab
  assert.deepEqual(
    classifyModel3dSource('<iframe src="https://viewer.exemplo.com/embed/hornet"></iframe>'),
    {
      kind: 'embed',
      src: 'https://viewer.exemplo.com/embed/hornet',
    }
  );
  const sf = classifyModel3dSource(
    'https://sketchfab.com/3d-models/honda-cb-500-abcdef1234567890abcdef1234567890'
  );
  assert.ok(sf);
  assert.equal(sf!.kind, 'embed');
  assert.match(sf!.src, /^https:\/\/sketchfab\.com\/models\/abcdef1234567890abcdef1234567890\/embed/);

  // Bloqueio estrito de esquemas perigosos
  assert.equal(isValidModel3dInput(''), true);
  assert.equal(isValidModel3dInput('javascript:alert(1)'), false);
  assert.equal(isValidModel3dInput('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isValidModel3dInput('//protocol-relative.example/model.glb'), false);
  assert.equal(normalizeModel3dInput('javascript:alert(1)'), '');

  // Preservação em normalizePublicBootstrapData
  const normalized = normalizePublicBootstrapData({
    models: [
      {
        id: 7,
        name: 'SAHARA 300',
        segment_slug: 'street_trail',
        image_url: '/uploads/sahara.png',
        modelo_3d_url: 'https://cdn.exemplo.com/sahara.glb',
        hidden: false,
        sort_order: 7,
      },
    ],
  });
  assert.equal(normalized.models[0].modelo_3d_url, 'https://cdn.exemplo.com/sahara.glb');
});

test('26) computeRevisionTotalWithSelectedOptionals recalcula com seleção parcial ou vazia de opcionais', async () => {
  const { computeModelRevision, computeRevisionTotalWithSelectedOptionals } = await import(
    '../src/utils/pricing.ts'
  );

  const basePartFields = {
    default_qty: 1,
    mode: 'manual' as const,
    microwork_price: null,
    sync_status: 'ok',
    updated_at: '2026-12-01T00:00:00Z',
  };

  const partsMap = {
    OBRIG1: {
      ...basePartFields,
      code: 'OBRIG1',
      description: 'Vela de Ignição',
      unit: 'UN',
      price: 50,
      is_optional: false,
    },
    OPT1: {
      ...basePartFields,
      code: 'OPT1',
      description: 'Lubrificante de Corrente [Opcional]',
      unit: 'UN',
      price: 30,
      is_optional: true,
      descricao_recomendacao: 'Protege a relação contra desgaste.',
    },
    OPT2: {
      ...basePartFields,
      code: 'OPT2',
      description: 'Aditivo de Combustível [Opcional]',
      unit: 'UN',
      price: 25,
      is_optional: true,
      descricao_recomendacao: 'Limpa bicos injetores.',
    },
  };

  const revisionParts = [
    { id: 1, model_id: 10, revision_number: 3, part_code: 'OBRIG1', quantity: 1 },
    { id: 2, model_id: 10, revision_number: 3, part_code: 'OPT1', quantity: 1 },
    { id: 3, model_id: 10, revision_number: 3, part_code: 'OPT2', quantity: 2 },
  ];

  // 3a revisão inclui mão de obra (120)
  const summary = computeModelRevision(10, 3, revisionParts, partsMap, 120);
  assert.equal(summary.totalWithoutOptionals, 170); // 50 + 120
  assert.equal(summary.totalWithOptionals, 250); // 50 + 30 + (2*25) + 120

  // Nenhum opcional selecionado -> igual a totalWithoutOptionals
  assert.equal(computeRevisionTotalWithSelectedOptionals(summary, []), summary.totalWithoutOptionals);

  // Apenas OPT1 selecionado -> 170 + 30 = 200
  assert.equal(computeRevisionTotalWithSelectedOptionals(summary, ['OPT1']), 200);

  // Apenas OPT2 selecionado -> 170 + 50 = 220
  assert.equal(computeRevisionTotalWithSelectedOptionals(summary, ['OPT2']), 220);

  // Ambos selecionados -> igual a totalWithOptionals
  assert.equal(
    computeRevisionTotalWithSelectedOptionals(summary, ['OPT1', 'OPT2']),
    summary.totalWithOptionals
  );
});

test('27) buildWhatsAppScheduleMessage respeita selectedOptionalCodes e recalcula total e aviso de opcionais', async () => {
  const { computeModelRevision } = await import('../src/utils/pricing.ts');
  const { buildWhatsAppScheduleMessage } = await import('../src/utils/whatsappSchedule.ts');

  const basePartFields = {
    default_qty: 1,
    mode: 'manual' as const,
    microwork_price: null,
    sync_status: 'ok',
    updated_at: '2026-12-01T00:00:00Z',
  };

  const partsMap = {
    OBRIG1: {
      ...basePartFields,
      code: 'OBRIG1',
      description: 'Anel de Vedação',
      unit: 'UN',
      price: 10,
      is_optional: false,
    },
    OPT1: {
      ...basePartFields,
      code: 'OPT1',
      description: 'Fluido de Freio [Opcional]',
      unit: 'UN',
      price: 40,
      is_optional: true,
    },
    OPT2: {
      ...basePartFields,
      code: 'OPT2',
      description: 'Spray Corrente [Opcional]',
      unit: 'UN',
      price: 35,
      is_optional: true,
    },
  };

  const revisionParts = [
    { id: 1, model_id: 2, revision_number: 1, part_code: 'OBRIG1', quantity: 1 },
    { id: 2, model_id: 2, revision_number: 1, part_code: 'OPT1', quantity: 1 },
    { id: 3, model_id: 2, revision_number: 1, part_code: 'OPT2', quantity: 1 },
  ];

  const summary = computeModelRevision(2, 1, revisionParts, partsMap, 0);
  const model = {
    id: 2,
    name: 'CG 160 TITAN',
    segment_slug: 'city',
    image_url: '/uploads/cg.png',
    hidden: false,
    sort_order: 1,
  };

  const msgOnlyOpt1 = buildWhatsAppScheduleMessage({
    model,
    revisionNumber: 1,
    revisionLabel: '1ª Revisão',
    revisionSubtitle: '1.000 km ou 6 meses',
    summary,
    includeOptionals: true,
    selectedOptionalCodes: ['OPT1'],
  });

  assert.match(msgOnlyOpt1, /Anel de Vedação/);
  assert.match(msgOnlyOpt1, /Fluido de Freio \[Opcional\]/);
  assert.doesNotMatch(msgOnlyOpt1, /Spray Corrente/);
  assert.match(msgOnlyOpt1, /50,00/);
  assert.match(msgOnlyOpt1, /Inclui itens opcionais selecionados no simulador/);

  const msgNone = buildWhatsAppScheduleMessage({
    model,
    revisionNumber: 1,
    revisionLabel: '1ª Revisão',
    revisionSubtitle: '1.000 km ou 6 meses',
    summary,
    includeOptionals: true,
    selectedOptionalCodes: [],
  });

  assert.doesNotMatch(msgNone, /Fluido de Freio/);
  assert.doesNotMatch(msgNone, /Spray Corrente/);
  assert.match(msgNone, /10,00/);
  assert.match(msgNone, /somente com peças obrigatórias/);
});

test('28) collectOptionalRecommendations e stripOptionalTag filtram, deduplicam e ordenam peças opcionais', async () => {
  const { collectOptionalRecommendations, stripOptionalTag } = await import(
    '../src/utils/pricing.ts'
  );

  assert.equal(stripOptionalTag('Aditivo de Motor [Opcional]'), 'Aditivo de Motor');
  assert.equal(stripOptionalTag('Limpa Freio [Optional] Extra'), 'Limpa Freio Extra');

  const basePartFields = {
    default_qty: 1,
    mode: 'manual' as const,
    microwork_price: null,
    sync_status: 'ok',
    updated_at: '2026-12-01T00:00:00Z',
  };

  const list = collectOptionalRecommendations([
    {
      ...basePartFields,
      code: 'A1',
      description: 'Vela Ignição',
      unit: 'UN',
      price: 40,
      is_optional: false,
      descricao_recomendacao: 'Ignorada pois não é opcional',
    },
    {
      ...basePartFields,
      code: 'O1',
      description: 'Spray Lubrificante [Opcional]',
      unit: 'UN',
      price: 35,
      is_optional: true,
      descricao_recomendacao: 'Reduz atrito da corrente.',
    },
    {
      ...basePartFields,
      code: 'O2',
      description: 'Spray Lubrificante',
      unit: 'UN',
      price: 38,
      is_optional: true,
      descricao_recomendacao: 'Duplicada por nome normalizado.',
    },
    {
      ...basePartFields,
      code: 'O3',
      description: 'Aditivo Combustível [Opcional]',
      unit: 'UN',
      price: 25,
      is_optional: true,
      descricao_recomendacao: '   ',
    },
    {
      ...basePartFields,
      code: 'O4',
      description: 'Aditivo de Bico [Opcional]',
      unit: 'UN',
      price: 29,
      is_optional: true,
      descricao_recomendacao: 'Auxilia na limpeza do sistema de injeção.',
    },
  ]);

  assert.equal(list.length, 2);
  assert.deepEqual(list, [
    {
      code: 'O4',
      name: 'Aditivo de Bico',
      reason: 'Auxilia na limpeza do sistema de injeção.',
    },
    {
      code: 'O1',
      name: 'Spray Lubrificante',
      reason: 'Reduz atrito da corrente.',
    },
  ]);
});

test('29) normalizePublicBootstrapData preserva descricao_recomendacao em parts', async () => {
  const { normalizePublicBootstrapData } = await import('../src/utils/bootstrapNormalize.ts');

  const normalized = normalizePublicBootstrapData({
    parts: [
      {
        code: '06155LUB015',
        description: 'Lubrificante de Corrente [Opcional]',
        unit: 'UN',
        price: 35,
        is_optional: true,
        descricao_recomendacao: 'Previne corrosão e desgaste prematuro da transmissão.',
      },
    ],
  });

  assert.equal(normalized.parts.length, 1);
  assert.equal(
    normalized.parts[0].descricao_recomendacao,
    'Previne corrosão e desgaste prematuro da transmissão.'
  );
});

test('30) Galeria 360°: sanitização de URLs, deduplicação em ordem, ordenação natural de arquivos e bootstrap', async () => {
  const {
    isValidModel360Input,
    parseModel360Images,
    sanitizeModel360Url,
    serializeModel360Images,
    sortFilesNaturallyByName,
  } = await import('../src/utils/model360.ts');
  const { normalizePublicBootstrapData } = await import('../src/utils/bootstrapNormalize.ts');

  assert.equal(sanitizeModel360Url('uploads/pop-110i-360/01.png'), '/uploads/pop-110i-360/01.png');
  assert.equal(sanitizeModel360Url('/uploads/pop-110i-360/02.png'), '/uploads/pop-110i-360/02.png');
  assert.equal(sanitizeModel360Url('https://cdn.exemplo.com/03.png'), 'https://cdn.exemplo.com/03.png');
  assert.equal(sanitizeModel360Url('javascript:alert(1)'), '');
  assert.equal(sanitizeModel360Url('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(sanitizeModel360Url('//evil.example/01.png'), '');

  assert.equal(isValidModel360Input(''), true);
  assert.equal(isValidModel360Input('/uploads/01.png\nhttps://cdn.exemplo.com/02.png'), true);
  assert.equal(isValidModel360Input('/uploads/01.png\njavascript:alert(1)'), false);

  const parsed = parseModel360Images(
    'uploads/01.png\n/uploads/02.png\n/uploads/01.png\njavascript:alert(1)\nhttps://cdn.exemplo.com/03.png'
  );
  assert.deepEqual(parsed, [
    '/uploads/01.png',
    '/uploads/02.png',
    'https://cdn.exemplo.com/03.png',
  ]);

  assert.deepEqual(
    parseModel360Images(serializeModel360Images(['/uploads/a.png', '/uploads/b.png'])),
    ['/uploads/a.png', '/uploads/b.png']
  );

  // Ordenação numérica natural: 1.png, 2.png, 10.png, 24.png
  const fakeFiles = [
    { name: '10.png' },
    { name: '2.png' },
    { name: '24.png' },
    { name: '01.png' },
  ] as File[];
  assert.deepEqual(
    sortFilesNaturallyByName(fakeFiles).map((f) => f.name),
    ['01.png', '2.png', '10.png', '24.png']
  );

  const normalized = normalizePublicBootstrapData({
    models: [
      {
        id: 1,
        name: 'POP 110i',
        segment_slug: 'cub_scooter',
        image_url: '/uploads/pop.png',
        imagens_360: ['/uploads/01.png', '/uploads/02.png', 'javascript:alert(1)'],
        hidden: false,
        sort_order: 1,
      },
    ],
  });
  assert.deepEqual(normalized.models[0].imagens_360, ['/uploads/01.png', '/uploads/02.png']);
});

test('31) Cliques & Origem: classificação de canais, extração de referrer e sanitização de payload', async () => {
  const {
    classifyTrafficChannel,
    extractReferrerHost,
    sanitizeIncomingAnalyticsPayload,
  } = await import('../src/utils/clickAnalytics.ts');

  assert.equal(
    classifyTrafficChannel({ utmSource: 'instagram', utmMedium: 'cpc' }),
    'Instagram / Facebook Ads'
  );
  assert.equal(
    classifyTrafficChannel({ referrerHost: 'l.instagram.com', hasFbclid: true }),
    'Instagram / Facebook Ads'
  );
  assert.equal(
    classifyTrafficChannel({ referrerHost: 'instagram.com' }),
    'Instagram / Facebook'
  );
  assert.equal(
    classifyTrafficChannel({ utmSource: 'google', utmMedium: 'cpc', hasGclid: true }),
    'Google Ads'
  );
  assert.equal(
    classifyTrafficChannel({ referrerHost: 'google.com.br' }),
    'Google'
  );
  assert.equal(
    classifyTrafficChannel({ referrerHost: 'wa.me' }),
    'WhatsApp'
  );
  assert.equal(
    classifyTrafficChannel({}),
    'Acesso Direto'
  );
  assert.equal(
    classifyTrafficChannel({ referrerHost: 'moto.blog.br' }),
    'Domínio Externo (moto.blog.br)'
  );

  assert.equal(
    extractReferrerHost('https://www.instagram.com/rodalevehonda/', 'oficinarodaleve.ai.studio'),
    'instagram.com'
  );
  assert.equal(
    extractReferrerHost('https://oficinarodaleve.ai.studio/gestor', 'oficinarodaleve.ai.studio'),
    ''
  );

  assert.equal(sanitizeIncomingAnalyticsPayload({ eventType: 'invalid_event' }), null);

  const valid = sanitizeIncomingAnalyticsPayload({
    sessionId: 'sess_123456',
    eventType: 'whatsapp_click',
    modelId: 7,
    modelName: 'Honda POP 110i\n\r',
    revisionNumber: 2,
    channel: 'Instagram / Facebook Ads',
    utmSource: 'ig',
    utmMedium: 'paid_social',
    utmCampaign: 'campanha_pop_110i',
    utmContent: 'criativo_01',
    referrerHost: 'l.instagram.com',
    pagePath: '/',
  });

  assert.ok(valid);
  assert.equal(valid.eventType, 'whatsapp_click');
  assert.equal(valid.modelId, 7);
  assert.equal(valid.modelName, 'Honda POP 110i');
  assert.equal(valid.revisionNumber, 2);
  assert.equal(valid.channel, 'Instagram / Facebook Ads');
  assert.equal(valid.utmCampaign, 'campanha_pop_110i');
});

test('32) Cliques & Origem: agregação por modelo/canal/campanha, filtros e CSV seguro contra fórmulas', async () => {
  const {
    aggregateAnalyticsDashboard,
    buildAnalyticsCsv,
    neutralizeCsvCell,
  } = await import('../src/utils/clickAnalytics.ts');

  const events = [
    {
      id: 1,
      sessionId: 's1',
      eventType: 'model_view' as const,
      modelId: 10,
      modelName: 'Honda CG 160 Titan',
      revisionNumber: 1,
      channel: 'Instagram / Facebook Ads',
      utmSource: 'ig',
      utmMedium: 'cpc',
      utmCampaign: 'camp_cg_titan',
      utmContent: 'video1',
      referrerHost: 'instagram.com',
      pagePath: '/',
      createdAt: '2026-12-07T12:00:00Z',
    },
    {
      id: 2,
      sessionId: 's1',
      eventType: 'whatsapp_click' as const,
      modelId: 10,
      modelName: 'Honda CG 160 Titan',
      revisionNumber: 1,
      channel: 'Instagram / Facebook Ads',
      utmSource: 'ig',
      utmMedium: 'cpc',
      utmCampaign: 'camp_cg_titan',
      utmContent: 'video1',
      referrerHost: 'instagram.com',
      pagePath: '/',
      createdAt: '2026-12-07T12:02:00Z',
    },
    {
      id: 3,
      sessionId: 's2',
      eventType: 'model_view' as const,
      modelId: 20,
      modelName: 'Honda POP 110i',
      revisionNumber: 1,
      channel: 'Google Ads',
      utmSource: 'google',
      utmMedium: 'cpc',
      utmCampaign: 'camp_pop',
      utmContent: '',
      referrerHost: 'google.com',
      pagePath: '/',
      createdAt: '2026-12-07T13:00:00Z',
    },
    {
      id: 4,
      sessionId: 's3',
      eventType: 'units_click' as const,
      modelId: null,
      modelName: 'Unidades (directions:vitoria-da-conquista)',
      revisionNumber: null,
      channel: 'Acesso Direto',
      utmSource: '',
      utmMedium: '',
      utmCampaign: '',
      utmContent: '',
      referrerHost: '',
      pagePath: '/',
      createdAt: '2026-12-07T14:00:00Z',
    },
  ];

  const dashboard = aggregateAnalyticsDashboard(events, { period: '7d' });
  assert.equal(dashboard.kpis.totalClicks, 4);
  assert.equal(dashboard.kpis.modelClicks, 2);
  assert.equal(dashboard.kpis.whatsappClicks, 1);
  assert.equal(dashboard.kpis.unitsClicks, 1);

  assert.equal(dashboard.modelRanking.length, 2);
  assert.equal(dashboard.modelRanking[0].modelName, 'Honda CG 160 Titan');
  assert.equal(dashboard.modelRanking[0].modelViews, 1);
  assert.equal(dashboard.modelRanking[0].whatsappClicks, 1);
  assert.equal(dashboard.modelRanking[0].conversionRate, 100);
  assert.equal(dashboard.modelRanking[0].origins[0].channel, 'Instagram / Facebook Ads');
  assert.equal(dashboard.modelRanking[0].origins[0].percentage, 100);
  assert.equal(dashboard.modelRanking[0].topCampaigns[0].campaign, 'camp_cg_titan');

  const filteredByChannel = aggregateAnalyticsDashboard(events, {
    period: '7d',
    channelFilter: 'Google Ads',
  });
  assert.equal(filteredByChannel.kpis.totalClicks, 1);
  assert.equal(filteredByChannel.modelRanking[0].modelName, 'Honda POP 110i');

  assert.equal(neutralizeCsvCell('=CMD()'), `"'=CMD()"`);
  assert.equal(neutralizeCsvCell('+123'), `"'+123"`);
  assert.equal(neutralizeCsvCell('-123'), `"'-123"`);
  assert.equal(neutralizeCsvCell('@SUM'), `"'@SUM"`);

  const csv = buildAnalyticsCsv(dashboard.recentEvents);
  assert.match(csv, /Canal de Origem/);
  assert.match(csv, /Honda CG 160 Titan/);
  assert.match(csv, /Instagram \/ Facebook Ads/);
});

test('33) Schema.org @graph multi-unidades, openingHoursSpecification, Service/OfferCatalog e FAQPage', async () => {
  const { INITIAL_SEO_SETTINGS } = await import('../src/server/seedData.ts');
  const { buildJsonLdGraph, parseOpeningHoursSpecification } = await import(
    '../src/utils/seoSchema.ts'
  );

  const specs = parseOpeningHoursSpecification('Mo-Fr 07:30-18:00, Sa 07:30-12:00');
  assert.equal(specs.length, 2);
  assert.deepEqual(specs[0].dayOfWeek, ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);
  assert.equal(specs[0].opens, '07:30');
  assert.equal(specs[0].closes, '18:00');
  assert.deepEqual(specs[1].dayOfWeek, ['Saturday']);

  const seoFixture = {
    ...INITIAL_SEO_SETTINGS,
    canonical_url: 'https://oficinarodaleve.ai.studio',
    units: [
      {
        ...INITIAL_SEO_SETTINGS.units[0],
        gmb_url: '',
        lat: -14.8655,
        lng: -40.8385,
        hours: 'Mo-Fr 07:30-18:00, Sa 07:30-12:00',
      },
      {
        ...INITIAL_SEO_SETTINGS.units[1],
        gmb_url: 'https://maps.google.com/?q=Guanambi',
        lat: -14.2156,
        lng: -42.7758,
      },
    ],
  };

  const faqs = [
    { id: 1, question: 'Qual a garantia da revisão?', answer: 'Garantia Honda de peças genuínas.', sort_order: 1 },
    { id: 2, question: '   ', answer: 'Ignorada por estar vazia', sort_order: 2 },
  ];

  const models = [
    {
      id: 1,
      name: 'POP 110i',
      segment_slug: 'cub_scooter',
      image_url: '/pop.png',
      hidden: false,
      sort_order: 1,
    },
    {
      id: 2,
      name: 'Modelo Oculto',
      segment_slug: 'street',
      image_url: '/hidden.png',
      hidden: true,
      sort_order: 2,
    },
  ];

  const graphDoc = buildJsonLdGraph(seoFixture, faqs, models) as {
    '@context': string;
    '@graph': Array<Record<string, unknown>>;
  };

  assert.equal(graphDoc['@context'], 'https://schema.org');
  assert.ok(Array.isArray(graphDoc['@graph']));

  const dealers = graphDoc['@graph'].filter((n) => n['@type'] === 'MotorcycleDealer');
  assert.equal(dealers.length, 2);
  assert.match(String(dealers[0].hasMap), /-14\.8655,-40\.8385/);
  assert.equal(dealers[1].hasMap, 'https://maps.google.com/?q=Guanambi');
  assert.ok(Array.isArray(dealers[0].openingHoursSpecification));
  assert.equal((dealers[0].geo as Record<string, unknown>).latitude, -14.8655);

  const serviceNode = graphDoc['@graph'].find((n) => n['@type'] === 'Service') as Record<
    string,
    unknown
  >;
  assert.ok(serviceNode);
  const offerCatalog = serviceNode.hasOfferCatalog as {
    '@type': string;
    itemListElement: Array<{ itemOffered: { name: string } }>;
  };
  assert.equal(offerCatalog['@type'], 'OfferCatalog');
  assert.equal(offerCatalog.itemListElement.length, 1);
  assert.equal(offerCatalog.itemListElement[0].itemOffered.name, 'Revisão Honda POP 110i');

  const faqNode = graphDoc['@graph'].find((n) => n['@type'] === 'FAQPage') as {
    mainEntity: Array<{ name: string }>;
  };
  assert.ok(faqNode);
  assert.equal(faqNode.mainEntity.length, 1);
  assert.equal(faqNode.mainEntity[0].name, 'Qual a garantia da revisão?');
});

test('34) Helpers SEO: alerta Base64 em og:image, sugestão otimizada e sincronização sitemap/robots', async () => {
  const { INITIAL_SEO_SETTINGS } = await import('../src/server/seedData.ts');
  const {
    buildOptimizedSeoSuggestion,
    buildSyncedRobotsTxt,
    buildSyncedSitemapXml,
    isBase64DataImage,
  } = await import('../src/utils/seoSchema.ts');

  assert.equal(isBase64DataImage('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isBase64DataImage('https://oficinarodaleve.ai.studio/og.webp'), false);

  const suggestion = buildOptimizedSeoSuggestion(INITIAL_SEO_SETTINGS);
  assert.ok(suggestion.meta_title.length >= 50 && suggestion.meta_title.length <= 60);
  assert.ok(
    suggestion.meta_description.length >= 135 && suggestion.meta_description.length <= 155
  );
  assert.match(suggestion.meta_description, /Vitória da Conquista/);
  assert.match(suggestion.meta_description, /Guanambi/);

  const robots = buildSyncedRobotsTxt(
    'https://oficinarodaleve.ai.studio',
    'User-agent: *\nAllow: /\nSitemap: https://revisoes.rodaleve.com.br/sitemap.xml'
  );
  assert.match(robots, /Sitemap: https:\/\/oficinarodaleve\.ai\.studio\/sitemap\.xml/);
  assert.doesNotMatch(robots, /revisoes\.rodaleve\.com\.br/);

  const sitemap = buildSyncedSitemapXml(
    'https://oficinarodaleve.ai.studio',
    '<?xml version="1.0"?><urlset><url><loc>https://revisoes.rodaleve.com.br/</loc></url></urlset>'
  );
  assert.match(sitemap, /<loc>https:\/\/oficinarodaleve\.ai\.studio\/<\/loc>/);
  assert.doesNotMatch(sitemap, /revisoes\.rodaleve\.com\.br/);
});

test('35) Domínio personalizado: validação SSRF, inferência raiz/subdomínio, extração de host DNS e applyOfficialDomainToSeo', async () => {
  const { INITIAL_SEO_SETTINGS } = await import('../src/server/seedData.ts');
  const {
    applyOfficialDomainToSeo,
    buildJsonLdGraph,
    extractSubdomainHostLabel,
    inferDomainType,
    normalizeCustomDomainUrl,
    resolveCanonicalBaseUrl,
  } = await import('../src/utils/seoSchema.ts');
  const { isPrivateOrReservedIp, verifyDomainConnection } = await import(
    '../src/server/domainCheck.ts'
  );

  // Normalização e bloqueio SSRF
  assert.equal(
    normalizeCustomDomainUrl('http://revisao.rodalevehonda.com.br/'),
    'https://revisao.rodalevehonda.com.br'
  );
  assert.equal(normalizeCustomDomainUrl('rodalevehonda.com.br'), 'https://rodalevehonda.com.br');
  assert.equal(normalizeCustomDomainUrl('localhost:3000'), '');
  assert.equal(normalizeCustomDomainUrl('http://127.0.0.1/test'), '');
  assert.equal(normalizeCustomDomainUrl('https://169.254.169.254/latest'), '');
  assert.equal(normalizeCustomDomainUrl('https://intranet.local'), '');

  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrReservedIp('172.16.4.1'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.20'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('216.239.32.21'), false);

  // Inferência de tipo e extração de host para DNS
  assert.equal(inferDomainType('revisao.rodalevehonda.com.br'), 'subdomain');
  assert.equal(inferDomainType('rodalevehonda.com.br'), 'root');
  assert.equal(inferDomainType('rodaleve.com'), 'root');
  assert.equal(extractSubdomainHostLabel('revisao.rodalevehonda.com.br', 'subdomain'), 'revisao');
  assert.equal(extractSubdomainHostLabel('rodalevehonda.com.br', 'root'), '@');

  // Ativação oficial sincroniza URL canônica, robots.txt, sitemap.xml e Schema.org
  const syncedSeo = applyOfficialDomainToSeo(INITIAL_SEO_SETTINGS, {
    custom_domain: 'revisao.rodalevehonda.com.br',
    domain_type: 'subdomain',
    enabled: true,
  });

  assert.equal(syncedSeo.canonical_url, 'https://revisao.rodalevehonda.com.br');
  assert.equal(resolveCanonicalBaseUrl(syncedSeo), 'https://revisao.rodalevehonda.com.br');
  assert.match(syncedSeo.robots_txt, /Sitemap: https:\/\/revisao\.rodalevehonda\.com\.br\/sitemap\.xml/);
  assert.match(syncedSeo.sitemap_xml, /<loc>https:\/\/revisao\.rodalevehonda\.com\.br\/<\/loc>/);

  const jsonLd = buildJsonLdGraph(
    syncedSeo,
    [],
    [
      {
        id: 1,
        name: 'CG 160 Titan',
        segment_slug: 'cub_scooter',
        image_url: '/cg.png',
        hidden: false,
        sort_order: 1,
      },
    ]
  ) as { '@graph': Array<Record<string, unknown>> };
  const org = jsonLd['@graph'].find((node) => node['@type'] === 'Organization');
  assert.equal(org?.url, 'https://revisao.rodalevehonda.com.br/');

  // Desativação restaura domínio padrão
  const revertedSeo = applyOfficialDomainToSeo(syncedSeo, {
    custom_domain: 'https://revisao.rodalevehonda.com.br',
    domain_type: 'subdomain',
    enabled: false,
  });
  assert.equal(revertedSeo.canonical_url, 'https://oficinarodaleve.ai.studio');

  // Verificador retorna not_configured para entrada vazia/inválida
  const emptyCheck = await verifyDomainConnection('');
  assert.equal(emptyCheck.status, 'not_configured');
  const localCheck = await verifyDomainConnection('http://127.0.0.1');
  assert.equal(localCheck.status, 'not_configured');
});

test('36) Mensagem de agendamento WhatsApp inclui o link oficial sincronizado quando informado', async () => {
  const { buildWhatsAppScheduleMessage } = await import('../src/utils/whatsappSchedule.ts');
  const { INITIAL_SEO_SETTINGS } = await import('../src/server/seedData.ts');

  const msg = buildWhatsAppScheduleMessage({
    model: {
      id: 10,
      name: 'CG 160 Titan',
      segment_slug: 'cub_scooter',
      image_url: '/cg.jpg',
      hidden: false,
      sort_order: 1,
    },
    revisionNumber: 1,
    revisionLabel: '1ª Revisão',
    revisionSubtitle: '1.000 km',
    summary: {
      items: [],
      partsTotalWithOptionals: 85,
      partsTotalWithoutOptionals: 85,
      laborCost: 0,
      hasDefinedLabor: true,
      tmoHours: 0.4,
      totalWithoutOptionals: 85,
      totalWithOptionals: 85,
      oilSurplusNotice: null,
    },
    includeOptionals: false,
    unit: INITIAL_SEO_SETTINGS.units[0],
    siteUrl: 'https://revisao.rodalevehonda.com.br/',
  });

  assert.match(msg, /🔗 \*Tabela oficial:\* https:\/\/revisao\.rodalevehonda\.com\.br\/#model-card-10/);
});

test('37) Telemetria padrão (PageView, ViewContent, Lead/Contact): bloqueio de /gestor e status externo', async () => {
  const {
    aggregateAnalyticsDashboard,
    isRestrictedTelemetryPath,
  } = await import('../src/utils/clickAnalytics.ts');
  const { resolveExternalTelemetryStatus } = await import('../src/utils/metaPixel.ts');
  const { INITIAL_SEO_SETTINGS } = await import('../src/server/seedData.ts');

  // 1. Rotas administrativas e modos de edição bloqueados
  assert.equal(isRestrictedTelemetryPath('/gestor'), true);
  assert.equal(isRestrictedTelemetryPath('/gestor/dominio'), true);
  assert.equal(isRestrictedTelemetryPath('/gestor?tab=cliques'), true);
  assert.equal(isRestrictedTelemetryPath('/box'), true);
  assert.equal(isRestrictedTelemetryPath('/relatorio'), true);
  assert.equal(isRestrictedTelemetryPath('/', '?visual_editor=1'), true);
  assert.equal(isRestrictedTelemetryPath('/', '?html_editor=1'), true);
  assert.equal(isRestrictedTelemetryPath('/'), false);
  assert.equal(isRestrictedTelemetryPath('/politica-de-privacidade'), false);

  // 2. Agregação separa PageView/ViewContent/LeadContact e descarta registros de /gestor
  const dashboard = aggregateAnalyticsDashboard(
    [
      {
        sessionId: 's-public-1',
        eventType: 'page_view',
        modelId: null,
        modelName: '',
        revisionNumber: null,
        channel: 'Google Ads',
        utmSource: 'google',
        utmMedium: 'cpc',
        utmCampaign: 'campanha_cg',
        utmContent: '',
        referrerHost: 'google.com',
        pagePath: '/',
        createdAt: '2026-12-09T10:00:00.000Z',
      },
      {
        sessionId: 's-admin-leak',
        eventType: 'page_view',
        modelId: null,
        modelName: '',
        revisionNumber: null,
        channel: 'Acesso Direto',
        utmSource: '',
        utmMedium: '',
        utmCampaign: '',
        utmContent: '',
        referrerHost: '',
        pagePath: '/gestor',
        createdAt: '2026-12-09T10:01:00.000Z',
      },
      {
        sessionId: 's-public-1',
        eventType: 'model_view',
        modelId: 10,
        modelName: 'Honda CG 160 Titan',
        revisionNumber: 1,
        channel: 'Google Ads',
        utmSource: 'google',
        utmMedium: 'cpc',
        utmCampaign: 'campanha_cg',
        utmContent: '',
        referrerHost: 'google.com',
        pagePath: '/',
        createdAt: '2026-12-09T10:02:00.000Z',
      },
      {
        sessionId: 's-public-1',
        eventType: 'whatsapp_click',
        modelId: 10,
        modelName: 'Honda CG 160 Titan',
        revisionNumber: 1,
        channel: 'Google Ads',
        utmSource: 'google',
        utmMedium: 'cpc',
        utmCampaign: 'campanha_cg',
        utmContent: '',
        referrerHost: 'google.com',
        pagePath: '/',
        createdAt: '2026-12-09T10:03:00.000Z',
      },
      {
        sessionId: 's-public-1',
        eventType: 'units_click',
        modelId: null,
        modelName: 'Como chegar: Vitória da Conquista',
        revisionNumber: null,
        channel: 'Google Ads',
        utmSource: 'google',
        utmMedium: 'cpc',
        utmCampaign: 'campanha_cg',
        utmContent: '',
        referrerHost: 'google.com',
        pagePath: '/',
        createdAt: '2026-12-09T10:04:00.000Z',
      },
    ],
    { period: '30d' }
  );

  assert.equal(dashboard.standardEvents.pageView, 1);
  assert.equal(dashboard.standardEvents.viewContent, 1);
  assert.equal(dashboard.standardEvents.leadContact, 2);
  // totalClicks permanece focado em interações (não inflado por page_view)
  assert.equal(dashboard.kpis.totalClicks, 3);
  assert.equal(dashboard.kpis.modelClicks, 1);
  assert.equal(dashboard.kpis.whatsappClicks, 1);
  assert.equal(dashboard.kpis.unitsClicks, 1);

  // 3. Status externo detecta "Apenas Interno" vs "Ativo"
  const internalOnly = resolveExternalTelemetryStatus(INITIAL_SEO_SETTINGS, null);
  assert.equal(internalOnly.externalActive, false);
  assert.deepEqual(internalOnly.activeProviders, []);

  const externalActive = resolveExternalTelemetryStatus(INITIAL_SEO_SETTINGS, {
    gtm: { enabled: true, container_id: 'GTM-XYZ1234' },
    ga4: { enabled: true, measurement_id: 'G-ABC12345' },
    google_ads: { enabled: false, ads_id: '', conversion_label: '' },
    meta_pixel: { enabled: true, pixel_id: '123456789012345', domain_verification: '' },
    tiktok_pixel: { enabled: false, pixel_id: '' },
    google_search_console: { verification_code: '' },
  });
  assert.equal(externalActive.externalActive, true);
  assert.deepEqual(externalActive.activeProviders, [
    'Google Tag Manager',
    'GA4',
    'Meta Pixel',
  ]);
  const gtmProvider = externalActive.providers.find((p) => p.key === 'gtm');
  const ga4Provider = externalActive.providers.find((p) => p.key === 'ga4');
  const metaProvider = externalActive.providers.find((p) => p.key === 'meta_pixel');
  assert.equal(gtmProvider?.enabled, true);
  assert.equal(gtmProvider?.id, 'GTM-XYZ1234');
  assert.equal(ga4Provider?.enabled, true);
  assert.equal(ga4Provider?.id, 'G-ABC12345');
  assert.equal(metaProvider?.enabled, true);
  assert.equal(metaProvider?.id, '123456789012345');
});

test('46) Telemetria unificada: providers retorna status individual e rotas internas são bloqueadas', async () => {
  const { resolveExternalTelemetryStatus } = await import('../src/utils/metaPixel.ts');
  const { isRestrictedTelemetryPath } = await import('../src/utils/clickAnalytics.ts');
  const { INITIAL_SEO_SETTINGS } = await import('../src/server/seedData.ts');

  assert.equal(isRestrictedTelemetryPath('/gestor'), true);
  assert.equal(isRestrictedTelemetryPath('/gestor?tab=cliques_origem'), true);
  assert.equal(isRestrictedTelemetryPath('/box'), true);
  assert.equal(isRestrictedTelemetryPath('/relatorio'), true);
  assert.equal(isRestrictedTelemetryPath('/'), false);

  const partial = resolveExternalTelemetryStatus(INITIAL_SEO_SETTINGS, {
    gtm: { enabled: true, container_id: 'GTM-TEST99' },
    ga4: { enabled: false, measurement_id: 'G-DISABLED' },
    google_ads: { enabled: false, ads_id: '', conversion_label: '' },
    meta_pixel: { enabled: true, pixel_id: '998877665544', domain_verification: '' },
    tiktok_pixel: { enabled: false, pixel_id: '' },
    google_search_console: { verification_code: '' },
  });

  assert.equal(partial.externalActive, true);
  assert.equal(partial.providers.find((p) => p.key === 'gtm')?.enabled, true);
  assert.equal(partial.providers.find((p) => p.key === 'ga4')?.enabled, false);
  assert.equal(partial.providers.find((p) => p.key === 'meta_pixel')?.enabled, true);
});

test('47) Configuração BOX & Relatório: validação SSRF, cabeçalhos seguros e templates JSON GET/POST', async () => {
  const {
    validateSafeExternalPanelUrl,
    parseAndValidateHeadersJson,
    interpolateJsonTemplate,
    appendJsonParamsToUrl,
    DEFAULT_BOX_GRID_BODY_TEMPLATE,
    DEFAULT_RELATORIO_BODY_TEMPLATE,
    SAMPLE_BOX_GRID_TEMPLATE_VARS,
    SAMPLE_RELATORIO_TEMPLATE_VARS,
  } = await import('../src/utils/panelModuleConfig.ts');

  // Rejeita destinos internos / loopback / metadata
  for (const blockedUrl of [
    'http://localhost:3000/api',
    'http://127.0.0.1/admin',
    'http://169.254.169.254/latest/meta-data',
    'http://10.0.0.5/internal',
    'http://192.168.1.10/api',
    'https://user:pass@microworkcloud.com.br/api',
  ]) {
    const check = validateSafeExternalPanelUrl(blockedUrl);
    assert.equal(check.ok, false, `Deveria bloquear ${blockedUrl}`);
  }

  // Aceita URL válida externa com placeholders de O.S.
  const okUrl = validateSafeExternalPanelUrl(
    'https://microworkcloud.com.br/api/servico/os/apontamentos/{idOS}/{idEmpresa}',
    { allowTemplatePlaceholders: true }
  );
  assert.equal(okUrl.ok, true);

  // Cabeçalhos proibidos / inválidos são bloqueados
  assert.equal(parseAndValidateHeadersJson('{"Host":"evil.com"}').ok, false);
  assert.equal(parseAndValidateHeadersJson('{"Content-Length":"10"}').ok, false);
  assert.equal(parseAndValidateHeadersJson('{"X-Bad:Key":"val"}').ok, false);
  const validHeaders = parseAndValidateHeadersJson('{"X-Custom-Source":"rodaleve"}');
  assert.equal(validHeaders.ok, true);
  if (validHeaders.ok) {
    assert.equal(validHeaders.headers['X-Custom-Source'], 'rodaleve');
  }

  // Template POST/GET preserva tipos e serializa query params no GET
  const boxPayload = interpolateJsonTemplate(
    DEFAULT_BOX_GRID_BODY_TEMPLATE,
    SAMPLE_BOX_GRID_TEMPLATE_VARS
  ) as Record<string, unknown>;
  assert.equal(boxPayload.IdEmpresa, 3);
  assert.equal(boxPayload.Take, 100);
  assert.equal(boxPayload.PeriodoInicial, '2026-04-01T03:00:00.000Z');

  const relPayload = interpolateJsonTemplate(
    DEFAULT_RELATORIO_BODY_TEMPLATE,
    SAMPLE_RELATORIO_TEMPLATE_VARS
  ) as Record<string, unknown>;
  assert.equal(relPayload.mes, '2026-04');
  assert.equal(relPayload.consultor, null);
  assert.equal(relPayload.IdEmpresa, 3);

  const getUrl = appendJsonParamsToUrl(
    'https://microworkcloud.com.br/api/servico/relatorio/consultar',
    relPayload
  );
  const parsedGetUrl = new URL(getUrl);
  assert.equal(parsedGetUrl.searchParams.get('mes'), '2026-04');
  assert.equal(parsedGetUrl.searchParams.get('IdEmpresa'), '3');
  assert.equal(parsedGetUrl.searchParams.get('consultor'), null);
});

test('48) Extração e filtro de Tipo de O.S. no BOX suporta OSTipoTexto, TipoOSTexto e AutoCompleteOSTipo', async () => {
  const { parseSingleBoxRow, getBoxTipoFilterOptions, matchesTipoFilter } = await import(
    '../src/utils/boxNormalize.ts'
  );

  const r1 = parseSingleBoxRow({ IdOS: 1, NumeroOS: '1001', OSTipoTexto: 'Revisão Programada' }, 0);
  const r2 = parseSingleBoxRow(
    { IdOS: 2, NumeroOS: '1002', AutoCompleteOSTipo: { Texto: 'Garantia Honda' } },
    1
  );
  const r3 = parseSingleBoxRow({ IdOS: 3, NumeroOS: '1003', TipoOSTexto: 'Serviço Normal' }, 2);

  assert.equal(r1?.tipo, 'Revisão Programada');
  assert.equal(r2?.tipo, 'Garantia Honda');
  assert.equal(r3?.tipo, 'Serviço Normal');

  const options = getBoxTipoFilterOptions([r1!, r2!, r3!]);
  assert.equal(options[0].value, 'GARANTIA');
  assert.equal(options[0].count, 1);
  assert.ok(options.some((o) => o.label === 'Revisão Programada' && o.count === 1));
  assert.ok(options.some((o) => o.label === 'Serviço Normal' && o.count === 1));

  assert.equal(matchesTipoFilter(r1!, 'TIPO:revisao programada'), true);
  assert.equal(matchesTipoFilter(r2!, 'GARANTIA'), true);
  assert.equal(matchesTipoFilter(r3!, 'GARANTIA'), false);
});

test('49) decodeMicroWorkJwtMeta detecta sessão MicroWork expirada sem expor dados sensíveis', async () => {
  const { decodeMicroWorkJwtMeta } = await import('../src/server/panelConfig.ts');

  const encodeJwt = (payload: Record<string, unknown>) => {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return `${header}.${body}.sig`;
  };

  // Sessão expirada em 04/12/2026 mesmo com exp futuro em 12/12/2026
  const expiredSessionJwt = encodeJwt({
    expiressession: '04/12/2026 23:45:01 -03:00',
    exp: Math.floor(Date.parse('2026-12-12T02:13:30Z') / 1000),
  });
  const nowAfterSession = Date.parse('2026-12-10T15:00:00Z');
  const expiredMeta = decodeMicroWorkJwtMeta(expiredSessionJwt, nowAfterSession);
  assert.equal(expiredMeta.token_session_expired, true);
  assert.equal(expiredMeta.token_expired, true);
  assert.ok(expiredMeta.token_session_expires_at?.startsWith('2026-12-05'));

  // Sessão ativa no futuro
  const activeJwt = encodeJwt({
    expiressession: '15/12/2026 23:45:01 -03:00',
    exp: Math.floor(Date.parse('2026-12-20T02:13:30Z') / 1000),
  });
  const activeMeta = decodeMicroWorkJwtMeta(activeJwt, nowAfterSession);
  assert.equal(activeMeta.token_session_expired, false);
  assert.equal(activeMeta.token_expired, false);
});

test('50) Subdomínio oficina.rodaleve.com.br é composto e extraído corretamente para CNAME e SEO', async () => {
  const {
    composeSubdomainUrl,
    extractSubdomainHostLabel,
    inferDomainType,
    applyOfficialDomainToSeo,
  } = await import('../src/utils/seoSchema.ts');
  const { INITIAL_SEO_SETTINGS } = await import('../src/server/seedData.ts');

  assert.equal(composeSubdomainUrl('oficina', 'https://rodaleve.com.br'), 'https://oficina.rodaleve.com.br');
  assert.equal(composeSubdomainUrl('oficina', 'rodaleve.com.br'), 'https://oficina.rodaleve.com.br');
  assert.equal(inferDomainType('https://rodaleve.com.br'), 'root');
  assert.equal(inferDomainType('https://oficina.rodaleve.com.br'), 'subdomain');
  assert.equal(extractSubdomainHostLabel('https://oficina.rodaleve.com.br', 'subdomain'), 'oficina');

  const synced = applyOfficialDomainToSeo(INITIAL_SEO_SETTINGS, {
    custom_domain: 'https://oficina.rodaleve.com.br',
    domain_type: 'subdomain',
    enabled: true,
  });
  assert.equal(synced.canonical_url, 'https://oficina.rodaleve.com.br');
  assert.match(synced.robots_txt, /Sitemap: https:\/\/oficina\.rodaleve\.com\.br\/sitemap\.xml/);
  assert.match(synced.sitemap_xml, /<loc>https:\/\/oficina\.rodaleve\.com\.br\/<\/loc>/);
});

test('51) Tokens de senha única separam escopo admin_access e panel_access com segurança', async () => {
  const {
    issueAdminPasswordToken,
    issuePanelToken,
    verifyAdminPasswordToken,
    verifyPanelToken,
  } = await import('../src/server/panelAuth.ts');

  const adminToken = issueAdminPasswordToken();
  const panelToken = issuePanelToken();

  assert.equal(verifyAdminPasswordToken(adminToken), true);
  assert.equal(verifyPanelToken(panelToken), true);

  // Escopos não devem ser intercambiáveis
  assert.equal(verifyPanelToken(adminToken), false);
  assert.equal(verifyAdminPasswordToken(panelToken), false);
  assert.equal(verifyAdminPasswordToken('invalid.token'), false);
});










