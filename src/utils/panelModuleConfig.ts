import type {
  BoxModuleConfig,
  PanelHttpMethod,
  PanelPageSeoConfig,
  PanelRobotsPolicy,
  PublicPanelSeoConfig,
  RelatorioModuleConfig,
} from '../types';

export const DEFAULT_BOX_GRID_BODY_TEMPLATE = JSON.stringify(
  {
    Params: {},
    NumeroFrota: null,
    Prisma: null,
    Fabricante: null,
    Seguradora: null,
    Skip: '{{skip}}',
    Take: '{{take}}',
    Sort: [],
    Group: [],
    IdOS: null,
    IdEmpresa: '{{idEmpresa}}',
    NumeroOS: '',
    Placa: '',
    Chassi: null,
    MercadoriaAEntregar: false,
    Pessoa: null,
    IdOSSituacoes: [],
    IdConsultores: [],
    IdPeriodoSelecionado: 1,
    PeriodoInicial: '{{periodoInicial}}',
    PeriodoFinal: '{{periodoFinal}}',
    IdsOSTipoBase: [],
    IdOSRecepcaoTipo: null,
    NumeroColeta: null,
  },
  null,
  2
);

export const DEFAULT_BOX_OS_DETAIL_BODY_TEMPLATE = JSON.stringify(
  {
    IdOS: '{{idOS}}',
    IdEmpresa: '{{idEmpresa}}',
  },
  null,
  2
);

export const DEFAULT_BOX_CONSULTORES_BODY_TEMPLATE = JSON.stringify(
  {
    Limite: 50,
    Filtro: '{{filtro}}',
    ListaIdPessoaFuncionarioTipoAtuacao: [3],
  },
  null,
  2
);

export const DEFAULT_RELATORIO_BODY_TEMPLATE = JSON.stringify(
  {
    mes: '{{mes}}',
    dataInicial: '{{dataInicial}}',
    dataFinal: '{{dataFinal}}',
    consultor: '{{consultor}}',
    tecnico: '{{tecnico}}',
    tipoOs: '{{tipoOs}}',
    IdEmpresa: '{{idEmpresa}}',
    PeriodoInicial: '{{periodoInicial}}',
    PeriodoFinal: '{{periodoFinal}}',
  },
  null,
  2
);

export const DEFAULT_BOX_SEO_CONFIG: PanelPageSeoConfig = {
  meta_title: 'BOX | Rodaleve',
  meta_description: 'BOX — Previsão e acompanhamento da oficina Rodaleve.',
  meta_keywords: 'box oficina, rodaleve honda, acompanhamento os, oficina motocicletas',
  robots_policy: 'noindex, nofollow',
  og_title: 'BOX | Rodaleve',
  og_description: 'Acompanhamento em tempo real dos boxes e ordens de serviço da oficina Rodaleve.',
  og_image: '',
  canonical_url: '',
};

export const DEFAULT_RELATORIO_SEO_CONFIG: PanelPageSeoConfig = {
  meta_title: 'Oficina — Relatório | Rodaleve',
  meta_description:
    'Oficina Rodaleve — Performance da oficina, serviços, mercadorias e rentabilidade de peças.',
  meta_keywords: 'relatório oficina, performance oficina, rodaleve honda, faturamento oficina',
  robots_policy: 'noindex, nofollow',
  og_title: 'Oficina — Relatório | Rodaleve',
  og_description:
    'Indicadores gerenciais da oficina Rodaleve: serviços, mercadorias, produtividade e rentabilidade.',
  og_image: '',
  canonical_url: '',
};

export const DEFAULT_BOX_MODULE_CONFIG: BoxModuleConfig = {
  enabled: true,
  base_url: 'https://microworkcloud.com.br',
  schema: 'org000485',
  company_id: '3',
  grid_url: 'https://microworkcloud.com.br/api/servico/os/grid/obtergrid',
  grid_method: 'POST',
  grid_headers_json: '{}',
  grid_body_json: DEFAULT_BOX_GRID_BODY_TEMPLATE,
  os_detail_url: '',
  os_detail_method: 'GET',
  os_detail_body_json: DEFAULT_BOX_OS_DETAIL_BODY_TEMPLATE,
  apontamentos_url:
    'https://microworkcloud.com.br/api/servico/os/apontamentos/obterapontamentos/{idOS}/{idEmpresa}',
  apontamentos_method: 'GET',
  consultores_url: 'https://microworkcloud.com.br/api/utilitario/pessoa/pesquisarpessoas',
  consultores_method: 'POST',
  consultores_body_json: DEFAULT_BOX_CONSULTORES_BODY_TEMPLATE,
  timeout_ms: 75000,
};

export const DEFAULT_RELATORIO_MODULE_CONFIG: RelatorioModuleConfig = {
  enabled: true,
  api_url: '',
  method: 'POST',
  headers_json: '{}',
  body_json: DEFAULT_RELATORIO_BODY_TEMPLATE,
  timeout_ms: 30000,
};

export const DEFAULT_PUBLIC_PANEL_SEO: PublicPanelSeoConfig = {
  lock_enabled: true,
  box_title: 'Painel BOX',
  relatorio_title: 'Painel de Relatório',
  box_seo: DEFAULT_BOX_SEO_CONFIG,
  relatorio_seo: DEFAULT_RELATORIO_SEO_CONFIG,
};

const FORBIDDEN_CUSTOM_HEADER_NAMES = new Set([
  'host',
  'content-length',
  'transfer-encoding',
  'connection',
  'upgrade',
  'te',
  'trailer',
]);

export function normalizeHttpMethod(value: unknown, fallback: PanelHttpMethod = 'POST'): PanelHttpMethod {
  if (typeof value !== 'string') return fallback;
  const upper = value.trim().toUpperCase();
  return upper === 'GET' ? 'GET' : upper === 'POST' ? 'POST' : fallback;
}

export function normalizePanelRobotsPolicy(
  value: unknown,
  fallback: PanelRobotsPolicy = 'noindex, nofollow'
): PanelRobotsPolicy {
  if (
    value === 'index, follow' ||
    value === 'noindex, follow' ||
    value === 'index, nofollow' ||
    value === 'noindex, nofollow'
  ) {
    return value;
  }
  return fallback;
}

export function isBlockedPanelHostname(rawHostname: string): boolean {
  const host = rawHostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return true;
  }

  // IPv6 checks (including IPv4-mapped IPv6 addresses)
  if (host.includes(':')) {
    if (host === '::' || host === '::1') return true;
    const normalizedV6 = host.toLowerCase();
    if (
      normalizedV6.startsWith('fe80:') ||
      normalizedV6.startsWith('fc') ||
      normalizedV6.startsWith('fd') ||
      normalizedV6.startsWith('::ffff:')
    ) {
      return true;
    }
    return false;
  }

  // Must be either valid dotted domain or public IPv4
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const octets = ipv4Match.slice(1).map((v) => Number(v));
    if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = octets;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  if (!host.includes('.')) return true;
  return false;
}

export function validateSafeExternalPanelUrl(
  rawUrl: unknown,
  options?: { allowEmpty?: boolean; allowTemplatePlaceholders?: boolean; fieldLabel?: string }
): { ok: true; value: string } | { ok: false; error: string } {
  const label = options?.fieldLabel || 'URL';
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) {
    if (options?.allowEmpty) {
      return { ok: true, value: '' };
    }
    return { ok: false, error: `${label} é obrigatória.` };
  }

  if (/[\r\n\0]/.test(trimmed)) {
    return { ok: false, error: `${label} contém caracteres inválidos.` };
  }

  const candidateForParse = options?.allowTemplatePlaceholders
    ? trimmed.replace(/\{(idOS|id|idEmpresa)\}/g, '1').replace(/\{\{[a-zA-Z0-9_]+\}\}/g, '1')
    : trimmed;

  let parsed: URL;
  try {
    parsed = new URL(candidateForParse);
  } catch {
    return { ok: false, error: `${label} inválida. Informe uma URL completa começando com https://.` };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: `${label} deve usar protocolo http:// ou https://.` };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: `${label} não pode conter usuário ou senha embutidos na URL.` };
  }

  if (isBlockedPanelHostname(parsed.hostname)) {
    return {
      ok: false,
      error: `${label} aponta para um endereço interno ou não permitido (${parsed.hostname}).`,
    };
  }

  return { ok: true, value: trimmed };
}

export function parseAndValidateHeadersJson(
  rawJson: unknown,
  fieldLabel = 'Cabeçalhos JSON'
): { ok: true; formatted: string; headers: Record<string, string> } | { ok: false; error: string } {
  const trimmed = typeof rawJson === 'string' ? rawJson.trim() : '';
  if (!trimmed) {
    return { ok: true, formatted: '{}', headers: {} };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: `${fieldLabel} deve ser um objeto JSON válido (ex.: {"Accept": "application/json"}).` };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: `${fieldLabel} deve ser um objeto JSON chave-valor.` };
  }

  const cleanHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
    const key = k.trim();
    if (!key) continue;
    if (/[\r\n:]/.test(key) || !/^[A-Za-z0-9-]+$/.test(key)) {
      return { ok: false, error: `Nome de cabeçalho inválido em ${fieldLabel}: "${key}".` };
    }
    if (FORBIDDEN_CUSTOM_HEADER_NAMES.has(key.toLowerCase())) {
      return { ok: false, error: `Cabeçalho "${key}" não é permitido em ${fieldLabel}.` };
    }
    if (v === null || v === undefined) continue;
    if (typeof v === 'object') {
      return { ok: false, error: `Valor do cabeçalho "${key}" deve ser texto ou número.` };
    }
    const valStr = String(v).replace(/[\r\n]/g, '').trim();
    cleanHeaders[key] = valStr;
  }

  return {
    ok: true,
    formatted: Object.keys(cleanHeaders).length > 0 ? JSON.stringify(cleanHeaders, null, 2) : '{}',
    headers: cleanHeaders,
  };
}

export function interpolateJsonTemplate(
  templateJson: string,
  variables: Record<string, string | number | boolean | null>
): unknown {
  const trimmed = (templateJson || '').trim() || '{}';
  // Replace quoted placeholders first ("{{key}}") so numbers/booleans/null substitute with exact JSON types
  let rendered = trimmed.replace(/"\{\{([a-zA-Z0-9_]+)\}\}"/g, (fullMatch, key: string) => {
    if (!(key in variables)) return fullMatch;
    return JSON.stringify(variables[key]);
  });

  // Replace unquoted placeholders ({{key}})
  rendered = rendered.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (fullMatch, key: string) => {
    if (!(key in variables)) return fullMatch;
    return JSON.stringify(variables[key]);
  });

  return JSON.parse(rendered) as unknown;
}

export function validateJsonBodyTemplate(
  rawJson: unknown,
  sampleVariables: Record<string, string | number | boolean | null>,
  fieldLabel = 'Corpo JSON'
): { ok: true; formatted: string } | { ok: false; error: string } {
  const trimmed = typeof rawJson === 'string' ? rawJson.trim() : '';
  if (!trimmed) {
    return { ok: true, formatted: '{}' };
  }
  try {
    const parsedSample = interpolateJsonTemplate(trimmed, sampleVariables);
    if (!parsedSample || typeof parsedSample !== 'object') {
      return { ok: false, error: `${fieldLabel} deve resultar em um objeto ou array JSON válido.` };
    }
    return { ok: true, formatted: trimmed };
  } catch {
    return {
      ok: false,
      error: `${fieldLabel} possui sintaxe JSON inválida. Verifique aspas, chaves e vírgulas.`,
    };
  }
}

export function appendJsonParamsToUrl(baseUrl: string, payload: unknown): string {
  const parsed = new URL(baseUrl);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return parsed.toString();
  }
  for (const [k, v] of Object.entries(payload as Record<string, unknown>)) {
    if (v === null || v === undefined || v === '') continue;
    if (Array.isArray(v)) {
      if (v.length === 0) continue;
      parsed.searchParams.set(k, JSON.stringify(v));
    } else if (typeof v === 'object') {
      if (Object.keys(v).length === 0) continue;
      parsed.searchParams.set(k, JSON.stringify(v));
    } else {
      parsed.searchParams.set(k, String(v));
    }
  }
  return parsed.toString();
}

export function normalizePanelPageSeo(
  raw: unknown,
  fallback: PanelPageSeoConfig
): PanelPageSeoConfig {
  const s = (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Partial<PanelPageSeoConfig>;
  return {
    meta_title: String(s.meta_title ?? '').trim() || fallback.meta_title,
    meta_description:
      s.meta_description !== undefined ? String(s.meta_description).trim() : fallback.meta_description,
    meta_keywords:
      s.meta_keywords !== undefined ? String(s.meta_keywords).trim() : fallback.meta_keywords,
    robots_policy: normalizePanelRobotsPolicy(s.robots_policy, fallback.robots_policy),
    og_title: s.og_title !== undefined ? String(s.og_title).trim() : fallback.og_title,
    og_description:
      s.og_description !== undefined ? String(s.og_description).trim() : fallback.og_description,
    og_image: s.og_image !== undefined ? String(s.og_image).trim() : fallback.og_image,
    canonical_url: s.canonical_url !== undefined ? String(s.canonical_url).trim() : fallback.canonical_url,
  };
}

export function normalizePublicPanelSeoConfig(raw: unknown): PublicPanelSeoConfig {
  const r = (raw && typeof raw === 'object' && !Array.isArray(raw)
    ? raw
    : {}) as Partial<PublicPanelSeoConfig>;
  return {
    lock_enabled: r.lock_enabled !== false,
    box_title: String(r.box_title ?? '').trim() || DEFAULT_PUBLIC_PANEL_SEO.box_title,
    relatorio_title:
      String(r.relatorio_title ?? '').trim() || DEFAULT_PUBLIC_PANEL_SEO.relatorio_title,
    box_seo: normalizePanelPageSeo(r.box_seo, DEFAULT_BOX_SEO_CONFIG),
    relatorio_seo: normalizePanelPageSeo(r.relatorio_seo, DEFAULT_RELATORIO_SEO_CONFIG),
  };
}

export function clampTimeoutMs(value: unknown, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(3000, Math.min(120000, Math.round(n)));
}

export const SAMPLE_BOX_GRID_TEMPLATE_VARS: Record<string, string | number | boolean | null> = {
  skip: 0,
  take: 100,
  idEmpresa: 3,
  periodoInicial: '2026-04-01T03:00:00.000Z',
  periodoFinal: '2026-04-02T02:59:59.999Z',
};

export const SAMPLE_BOX_OS_DETAIL_TEMPLATE_VARS: Record<string, string | number | boolean | null> = {
  idOS: 1000,
  idEmpresa: 3,
};

export const SAMPLE_BOX_CONSULTORES_TEMPLATE_VARS: Record<string, string | number | boolean | null> = {
  filtro: '',
};

export const SAMPLE_RELATORIO_TEMPLATE_VARS: Record<string, string | number | boolean | null> = {
  mes: '2026-04',
  dataInicial: '2026-04-01',
  dataFinal: '2026-04-30',
  consultor: null,
  tecnico: null,
  tipoOs: null,
  idEmpresa: 3,
  periodoInicial: '2026-04-01T03:00:00.000Z',
  periodoFinal: '2026-05-01T02:59:59.999Z',
};
