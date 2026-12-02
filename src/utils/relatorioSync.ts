import type {
  MixMercadoriaItem,
  RelatorioFilterOptions,
  RelatorioFilters,
  RelatorioPayload,
} from '../types/relatorio';
import { CONSULTOR_CATALOG, getTodayBahiaIsoDate, TECNICO_CATALOG } from './boxNormalize';
import { getPanelToken } from './panelAuth';

export class RelatorioSyncError extends Error {
  status?: number;
  code?: string;
  stage?: string;
  missingVars?: string[];
  partialFilterOptions?: Partial<RelatorioFilterOptions>;
  isTokenLocked: boolean;
  isAuthError: boolean;
  isForbidden: boolean;
  isTokenMissing: boolean;
  isConfigMissing: boolean;
  isPanelAuthRequired: boolean;

  constructor(
    message: string,
    options?: {
      status?: number;
      code?: string;
      stage?: string;
      missingVars?: string[];
      partialFilterOptions?: Partial<RelatorioFilterOptions>;
      isTokenLocked?: boolean;
      isAuthError?: boolean;
      isForbidden?: boolean;
      isTokenMissing?: boolean;
      isConfigMissing?: boolean;
      isPanelAuthRequired?: boolean;
    }
  ) {
    super(message);
    this.name = 'RelatorioSyncError';
    this.status = options?.status;
    this.code = options?.code;
    this.stage = options?.stage;
    this.missingVars = options?.missingVars;
    this.partialFilterOptions = options?.partialFilterOptions;
    this.isTokenLocked = Boolean(options?.isTokenLocked);
    this.isAuthError = Boolean(options?.isAuthError);
    this.isForbidden = Boolean(options?.isForbidden);
    this.isTokenMissing = Boolean(options?.isTokenMissing);
    this.isConfigMissing = Boolean(options?.isConfigMissing);
    this.isPanelAuthRequired = Boolean(options?.isPanelAuthRequired);
  }
}

export const EMPTY_MIX_MERCADORIAS: MixMercadoriaItem[] = [
  { key: 'pecas', label: 'PEÇAS', valor: 0, unidades: 0 },
  { key: 'boutique', label: 'BOUTIQUE', valor: 0, unidades: 0 },
  { key: 'acessorios_originais', label: 'ACESSÓRIOS ORIGINAIS', valor: 0, unidades: 0 },
  { key: 'acessorios_nao_originais', label: 'ACESSÓRIOS NÃO ORIGINAIS', valor: 0, unidades: 0 },
  { key: 'pneus', label: 'PNEUS', valor: 0, unidades: 0 },
  { key: 'staff', label: 'STAFF', valor: 0, unidades: 0 },
  { key: 'lubrificantes', label: 'LUBRIFICANTES', valor: 0, unidades: 0 },
  { key: 'nao_classificado', label: 'NÃO CLASSIFICADO', valor: 0, unidades: 0 },
];

export function getMonthRangeBahia(mes: string): { dataInicial: string; dataFinal: string } {
  const match = /^(\d{4})-(\d{2})$/.exec(mes);
  if (!match) {
    const today = getTodayBahiaIsoDate();
    return {
      dataInicial: `${today.slice(0, 7)}-01`,
      dataFinal: today,
    };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    dataInicial: `${match[1]}-${match[2]}-01`,
    dataFinal: `${match[1]}-${match[2]}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function createDefaultRelatorioFilters(): RelatorioFilters {
  const today = getTodayBahiaIsoDate();
  const mes = today.slice(0, 7);
  const { dataInicial, dataFinal } = getMonthRangeBahia(mes);
  return {
    mes,
    dataInicial,
    dataFinal,
    consultor: 'TODOS',
    tecnico: 'TODOS',
    tipoOs: 'TODOS',
  };
}

export function createEmptyRelatorioPayload(filters: RelatorioFilters): RelatorioPayload {
  return {
    summary: {
      vendasGerais: 0,
      vendasMaoDeObra: 0,
      vendasMercadorias: 0,
      passagens: 0,
      ticketPorPassagem: 0,
      revisoes: 0,
    },
    mixMercadorias: EMPTY_MIX_MERCADORIAS.map((item) => ({ ...item })),
    serieDiaria: [],
    performanceConsultor: [],
    performanceTecnico: [],
    topProdutos: [],
    rentabilidadePecas: {
      faturamentoPecas: 0,
      cmvPecas: 0,
      lucroPecas: 0,
      rentabilidadePercent: 0,
    },
    filterOptions: {
      consultores: CONSULTOR_CATALOG.map((c) => c.nome).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      tecnicos: TECNICO_CATALOG.map((t) => t.nome).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      tiposOs: [],
    },
    lastUpdatedAt: '',
    periodStart: filters.dataInicial,
    periodEnd: filters.dataFinal,
  };
}

export function formatRelatorioLastUpdated(isoTimestamp?: string): string {
  if (!isoTimestamp) return '--/--/----, --:--';
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return '--/--/----, --:--';
  const datePart = parsed.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'America/Bahia',
  });
  const timePart = parsed.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Bahia',
  });
  return `${datePart}, ${timePart}`;
}

export function formatCurrencyBRL(value: number): string {
  return (Number.isFinite(value) ? value : 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

let inFlightPromise: Promise<RelatorioPayload> | null = null;
let inFlightKey = '';

async function performSyncRequest(filters: RelatorioFilters): Promise<RelatorioPayload> {
  const panelToken = getPanelToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (panelToken) {
    headers.Authorization = `Bearer ${panelToken}`;
  }

  const res = await fetch('/api/relatorio/sync', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      mes: filters.mes,
      dataInicial: filters.dataInicial,
      dataFinal: filters.dataFinal,
      consultor: filters.consultor,
      tecnico: filters.tecnico,
      tipoOs: filters.tipoOs,
    }),
  });

  const rawText = await res.text();
  let parsed: unknown = null;
  if (rawText.trim()) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const obj = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    const code = typeof obj.code === 'string' ? obj.code : undefined;
    const stage = typeof obj.stage === 'string' ? obj.stage : undefined;
    const missingVars = Array.isArray(obj.missingVars)
      ? obj.missingVars.filter((x): x is string => typeof x === 'string')
      : undefined;
    const partialFilterOptions =
      obj.partialFilterOptions && typeof obj.partialFilterOptions === 'object'
        ? (obj.partialFilterOptions as Partial<RelatorioFilterOptions>)
        : undefined;
    const msg =
      typeof obj.error === 'string' && obj.error.trim()
        ? obj.error.trim()
        : `Falha ao atualizar relatório (HTTP ${res.status}).`;

    throw new RelatorioSyncError(msg, {
      status: res.status,
      code,
      stage,
      missingVars,
      partialFilterOptions,
      isTokenLocked:
        res.status === 409 ||
        code === 'MICROWORK_CONFLICT' ||
        /token\s+locked\s+due\s+to\s+concurrent\s+access/i.test(msg),
      isAuthError: res.status === 401 || code === 'MICROWORK_AUTH_ERROR',
      isForbidden: res.status === 403 || code === 'MICROWORK_FORBIDDEN',
      isTokenMissing: code === 'MICROWORK_TOKEN_MISSING',
      isConfigMissing: code === 'MICROWORK_CONFIG_MISSING',
      isPanelAuthRequired: code === 'PANEL_AUTH_REQUIRED',
    });
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new RelatorioSyncError('Resposta inválida recebida do servidor do relatório.', {
      status: res.status,
    });
  }

  return parsed as RelatorioPayload;
}

export async function syncRelatorioFromServer(filters: RelatorioFilters): Promise<RelatorioPayload> {
  const key = JSON.stringify(filters);
  if (inFlightPromise && inFlightKey === key) {
    return inFlightPromise;
  }

  const run = (async () => {
    try {
      return await performSyncRequest(filters);
    } catch (err) {
      if (err instanceof RelatorioSyncError && err.isTokenLocked) {
        await new Promise((resolve) => setTimeout(resolve, 4000));
        return await performSyncRequest(filters);
      }
      throw err;
    }
  })().finally(() => {
    if (inFlightPromise === run) {
      inFlightPromise = null;
      inFlightKey = '';
    }
  });

  inFlightPromise = run;
  inFlightKey = key;
  return run;
}
