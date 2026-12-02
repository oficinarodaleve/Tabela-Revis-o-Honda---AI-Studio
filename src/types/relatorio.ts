export type MixCategoryKey =
  | 'pecas'
  | 'boutique'
  | 'acessorios_originais'
  | 'acessorios_nao_originais'
  | 'pneus'
  | 'staff'
  | 'lubrificantes'
  | 'nao_classificado';

export interface RelatorioFilters {
  mes: string; // 'YYYY-MM' ou 'ALL'
  dataInicial: string; // 'YYYY-MM-DD'
  dataFinal: string; // 'YYYY-MM-DD'
  consultor: string; // 'TODOS' ou nome
  tecnico: string; // 'TODOS' ou nome
  tipoOs: string; // 'TODOS' ou tipo
}

export interface RelatorioSummaryCards {
  vendasGerais: number;
  vendasMaoDeObra: number;
  vendasMercadorias: number;
  passagens: number;
  ticketPorPassagem: number;
  revisoes: number;
}

export interface MixMercadoriaItem {
  key: MixCategoryKey;
  label: string;
  valor: number;
  unidades: number;
}

export interface DailyMetricPoint {
  dateIso: string; // 'YYYY-MM-DD'
  label: string; // 'DD/MM'
  faturamento: number;
  passagens: number;
}

export interface PerformancePersonRow {
  nome: string;
  passagens: number;
  vendas: number;
  maoDeObra: number;
  mercadorias: number;
}

export interface TopProdutoRow {
  produto: string;
  categoria: string;
  quantidade: number;
  faturamento: number;
}

export interface RentabilidadePecas {
  faturamentoPecas: number;
  cmvPecas: number;
  lucroPecas: number;
  rentabilidadePercent: number;
}

export interface RelatorioFilterOptions {
  consultores: string[];
  tecnicos: string[];
  tiposOs: string[];
}

export interface RelatorioPayload {
  summary: RelatorioSummaryCards;
  mixMercadorias: MixMercadoriaItem[];
  serieDiaria: DailyMetricPoint[];
  performanceConsultor: PerformancePersonRow[];
  performanceTecnico: PerformancePersonRow[];
  topProdutos: TopProdutoRow[];
  rentabilidadePecas: RentabilidadePecas;
  filterOptions: RelatorioFilterOptions;
  lastUpdatedAt: string; // ISO string
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
}
