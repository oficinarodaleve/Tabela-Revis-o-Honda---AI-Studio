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
    DataPrevisaoEntrega: '2026-12-03T17:30:00',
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

