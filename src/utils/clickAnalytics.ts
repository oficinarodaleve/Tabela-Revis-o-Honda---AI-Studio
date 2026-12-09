export type AnalyticsEventType =
  | 'page_view'
  | 'model_view'
  | 'whatsapp_click'
  | 'units_click'
  | 'top_whatsapp_click';

export const ALLOWED_ANALYTICS_EVENT_TYPES: readonly AnalyticsEventType[] = [
  'page_view',
  'model_view',
  'whatsapp_click',
  'units_click',
  'top_whatsapp_click',
];

export type AnalyticsPeriod = 'today' | '7d' | '30d' | 'all';

export interface StandardMarketingEventsSummary {
  pageView: number;
  viewContent: number;
  leadContact: number;
}

export interface TelemetryProviderBadge {
  key: 'gtm' | 'ga4' | 'meta_pixel' | 'google_ads' | 'tiktok_pixel';
  label: string;
  enabled: boolean;
  id: string;
}

export interface TelemetryIntegrationStatus {
  externalActive: boolean;
  activeProviders: string[];
  providers?: TelemetryProviderBadge[];
  gestorExcluded: boolean;
}

export interface SessionAttribution {
  sessionId: string;
  channel: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  referrerHost: string;
}

export interface TrackAnalyticsInput {
  eventType: AnalyticsEventType;
  modelId?: number | null;
  modelName?: string | null;
  revisionNumber?: number | null;
  pagePath?: string;
}

export interface AnalyticsEventRecord {
  id?: number;
  sessionId: string;
  eventType: AnalyticsEventType;
  modelId: number | null;
  modelName: string;
  revisionNumber: number | null;
  channel: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  referrerHost: string;
  pagePath: string;
  createdAt: string;
}

export interface ModelOriginShare {
  channel: string;
  count: number;
  percentage: number;
}

export interface ModelClickRankingItem {
  modelId: number | null;
  modelName: string;
  totalInteractions: number;
  modelViews: number;
  whatsappClicks: number;
  conversionRate: number;
  origins: ModelOriginShare[];
  topCampaigns: Array<{ campaign: string; count: number }>;
}

export interface ChannelDistributionItem {
  channel: string;
  totalClicks: number;
  percentage: number;
  modelViews: number;
  whatsappClicks: number;
  unitsClicks: number;
  conversionRate: number;
}

export interface CampaignBreakdownItem {
  campaign: string;
  channel: string;
  utmSource: string;
  utmMedium: string;
  totalClicks: number;
  modelViews: number;
  whatsappClicks: number;
  conversionRate: number;
}

export interface ClickAnalyticsDashboardResponse {
  period: AnalyticsPeriod;
  kpis: {
    totalClicks: number;
    modelClicks: number;
    whatsappClicks: number;
    unitsClicks: number;
  };
  standardEvents: StandardMarketingEventsSummary;
  telemetryStatus?: TelemetryIntegrationStatus;
  modelRanking: ModelClickRankingItem[];
  channelDistribution: ChannelDistributionItem[];
  campaignBreakdown: CampaignBreakdownItem[];
  availableChannels: string[];
  availableModels: Array<{ modelId: number | null; modelName: string }>;
  recentEvents: AnalyticsEventRecord[];
}

const ATTRIBUTION_STORAGE_KEY = 'rodaleve_attribution_v1';

export function isRestrictedTelemetryPath(
  pagePath?: string | null,
  search?: string | null
): boolean {
  const path = String(pagePath || '').trim().toLowerCase();
  if (
    path === '/gestor' ||
    path.startsWith('/gestor/') ||
    path.startsWith('/gestor?') ||
    path === '/box' ||
    path.startsWith('/box/') ||
    path === '/relatorio' ||
    path.startsWith('/relatorio/')
  ) {
    return true;
  }
  const query = String(search || '').trim().toLowerCase();
  if (
    query.includes('visual_editor=1') ||
    query.includes('html_editor=1') ||
    path.includes('visual_editor=1') ||
    path.includes('html_editor=1')
  ) {
    return true;
  }
  return false;
}

export function isAdminTelemetryBlocked(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    if (isRestrictedTelemetryPath(window.location.pathname, window.location.search)) {
      return true;
    }
    const hasAdminToken = Boolean(window.localStorage?.getItem('rodaleve_admin_token'));
    const hasAdminHint = window.localStorage?.getItem('rodaleve_admin_hint') === '1';
    if (hasAdminToken || hasAdminHint) {
      return true;
    }
  } catch {
    // Ignore storage errors and keep route check
    if (isRestrictedTelemetryPath(window.location?.pathname, window.location?.search)) {
      return true;
    }
  }
  return false;
}

function sanitizeShortString(value: unknown, maxLen = 120): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\r\n\t\0]+/g, ' ').trim().slice(0, maxLen);
}

export function extractReferrerHost(referrer: string | undefined | null, currentHost?: string): string {
  const raw = sanitizeShortString(referrer || '', 400);
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (!host) return '';
    if (currentHost) {
      const normalizedCurrent = currentHost.toLowerCase().replace(/^www\./, '');
      if (host === normalizedCurrent) return '';
    }
    return host.slice(0, 120);
  } catch {
    return '';
  }
}

export function classifyTrafficChannel(input: {
  utmSource?: string;
  utmMedium?: string;
  referrerHost?: string;
  hasFbclid?: boolean;
  hasGclid?: boolean;
}): string {
  const source = (input.utmSource || '').toLowerCase();
  const medium = (input.utmMedium || '').toLowerCase();
  const ref = (input.referrerHost || '').toLowerCase();

  const isMeta =
    Boolean(input.hasFbclid) ||
    /\b(ig|fb|instagram|facebook|meta)\b/.test(source) ||
    source.includes('instagram') ||
    source.includes('facebook') ||
    ref.includes('instagram.com') ||
    ref.includes('facebook.com') ||
    ref === 'fb.me' ||
    ref === 't.co' && source.includes('meta');

  if (isMeta) {
    if (
      Boolean(input.hasFbclid) ||
      /(cpc|ppc|paid|ads|meta_ads|social_paid|patrocinado)/.test(medium)
    ) {
      return 'Instagram / Facebook Ads';
    }
    return 'Instagram / Facebook';
  }

  const isGoogle =
    Boolean(input.hasGclid) ||
    source.includes('google') ||
    ref.includes('google.');
  if (isGoogle) {
    if (Boolean(input.hasGclid) || /(cpc|ppc|paid|ads|sem)/.test(medium)) {
      return 'Google Ads';
    }
    return 'Google';
  }

  const isWhatsApp =
    source.includes('whatsapp') ||
    source === 'wpp' ||
    ref.includes('whatsapp.com') ||
    ref === 'wa.me';
  if (isWhatsApp) {
    return 'WhatsApp';
  }

  if (source.includes('tiktok') || ref.includes('tiktok.com')) {
    return 'TikTok';
  }

  if (source.includes('youtube') || ref.includes('youtube.com') || ref === 'youtu.be') {
    return 'YouTube';
  }

  if (source) {
    return sanitizeShortString(input.utmSource, 60) || 'Campanha Externa';
  }

  if (ref) {
    return `Domínio Externo (${ref})`;
  }

  return 'Acesso Direto';
}

function generateSessionId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // fallback below
  }
  return `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function captureSessionAttribution(): SessionAttribution {
  if (typeof window === 'undefined') {
    return {
      sessionId: 'ssr',
      channel: 'Acesso Direto',
      utmSource: '',
      utmMedium: '',
      utmCampaign: '',
      utmContent: '',
      referrerHost: '',
    };
  }

  let existing: SessionAttribution | null = null;
  try {
    const raw = window.sessionStorage?.getItem(ATTRIBUTION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SessionAttribution>;
      if (parsed && typeof parsed.sessionId === 'string' && parsed.sessionId) {
        existing = {
          sessionId: sanitizeShortString(parsed.sessionId, 80),
          channel: sanitizeShortString(parsed.channel, 80) || 'Acesso Direto',
          utmSource: sanitizeShortString(parsed.utmSource, 120),
          utmMedium: sanitizeShortString(parsed.utmMedium, 120),
          utmCampaign: sanitizeShortString(parsed.utmCampaign, 120),
          utmContent: sanitizeShortString(parsed.utmContent, 120),
          referrerHost: sanitizeShortString(parsed.referrerHost, 120),
        };
      }
    }
  } catch {
    // ignore storage blocked
  }

  const params = new URLSearchParams(window.location.search || '');
  const utmSource = sanitizeShortString(params.get('utm_source'), 120);
  const utmMedium = sanitizeShortString(params.get('utm_medium'), 120);
  const utmCampaign = sanitizeShortString(params.get('utm_campaign'), 120);
  const utmContent = sanitizeShortString(params.get('utm_content'), 120);
  const hasFbclid = Boolean(params.get('fbclid'));
  const hasGclid = Boolean(params.get('gclid'));
  const hasUrlAttribution = Boolean(
    utmSource || utmMedium || utmCampaign || utmContent || hasFbclid || hasGclid
  );

  // Preserve original attribution during session navigation unless fresh campaign parameters are present
  if (existing && !hasUrlAttribution) {
    return existing;
  }

  const referrerHost = extractReferrerHost(
    typeof document !== 'undefined' ? document.referrer : '',
    window.location.hostname
  );

  const channel = classifyTrafficChannel({
    utmSource: utmSource || existing?.utmSource || '',
    utmMedium: utmMedium || existing?.utmMedium || '',
    referrerHost: referrerHost || existing?.referrerHost || '',
    hasFbclid,
    hasGclid,
  });

  const next: SessionAttribution = {
    sessionId: existing?.sessionId || generateSessionId(),
    channel,
    utmSource: utmSource || existing?.utmSource || '',
    utmMedium: utmMedium || existing?.utmMedium || '',
    utmCampaign: utmCampaign || existing?.utmCampaign || '',
    utmContent: utmContent || existing?.utmContent || '',
    referrerHost: referrerHost || existing?.referrerHost || '',
  };

  try {
    window.sessionStorage?.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage blocked
  }

  return next;
}

const recentSentMap = new Map<string, number>();

export function trackClickAnalyticsEvent(input: TrackAnalyticsInput): void {
  if (typeof window === 'undefined') return;
  if (!ALLOWED_ANALYTICS_EVENT_TYPES.includes(input.eventType)) return;
  if (isAdminTelemetryBlocked()) return;

  const resolvedPath = sanitizeShortString(input.pagePath || window.location.pathname || '/', 160);
  if (isRestrictedTelemetryPath(resolvedPath, window.location.search)) return;

  const dedupeKey =
    input.eventType === 'page_view'
      ? `page_view|${resolvedPath}`
      : `${input.eventType}|${input.modelId ?? ''}|${input.revisionNumber ?? ''}|${sanitizeShortString(input.modelName, 40)}`;
  const dedupeWindowMs = input.eventType === 'page_view' ? 10_000 : 650;
  const now = Date.now();
  const prev = recentSentMap.get(dedupeKey) ?? 0;
  if (now - prev < dedupeWindowMs) {
    return;
  }
  recentSentMap.set(dedupeKey, now);
  if (recentSentMap.size > 150) {
    const oldestKey = recentSentMap.keys().next().value;
    if (oldestKey) recentSentMap.delete(oldestKey);
  }

  const attr = captureSessionAttribution();
  const payload = {
    sessionId: attr.sessionId,
    eventType: input.eventType,
    modelId: typeof input.modelId === 'number' && Number.isFinite(input.modelId) ? input.modelId : null,
    modelName: sanitizeShortString(input.modelName, 120),
    revisionNumber:
      typeof input.revisionNumber === 'number' && Number.isFinite(input.revisionNumber)
        ? input.revisionNumber
        : null,
    channel: attr.channel,
    utmSource: attr.utmSource,
    utmMedium: attr.utmMedium,
    utmCampaign: attr.utmCampaign,
    utmContent: attr.utmContent,
    referrerHost: attr.referrerHost,
    pagePath: resolvedPath,
  };

  try {
    void fetch('/api/analytics/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Never interrupt customer navigation
  }
}

export function sanitizeIncomingAnalyticsPayload(raw: unknown): Omit<AnalyticsEventRecord, 'id' | 'createdAt'> | null {
  if (!raw || typeof raw !== 'object') return null;
  const body = raw as Record<string, unknown>;
  const rawType = typeof body.eventType === 'string' ? body.eventType.trim() : '';
  if (!ALLOWED_ANALYTICS_EVENT_TYPES.includes(rawType as AnalyticsEventType)) {
    return null;
  }

  const modelIdNum =
    typeof body.modelId === 'number' && Number.isInteger(body.modelId) && body.modelId > 0
      ? body.modelId
      : null;
  const revisionNum =
    typeof body.revisionNumber === 'number' &&
    Number.isInteger(body.revisionNumber) &&
    body.revisionNumber >= 1 &&
    body.revisionNumber <= 50
      ? body.revisionNumber
      : null;

  const utmSource = sanitizeShortString(body.utmSource, 120);
  const utmMedium = sanitizeShortString(body.utmMedium, 120);
  const utmCampaign = sanitizeShortString(body.utmCampaign, 120);
  const utmContent = sanitizeShortString(body.utmContent, 120);
  const referrerHost = sanitizeShortString(body.referrerHost, 120);
  const rawChannel = sanitizeShortString(body.channel, 80);

  const channel =
    rawChannel ||
    classifyTrafficChannel({
      utmSource,
      utmMedium,
      referrerHost,
    });

  return {
    sessionId: sanitizeShortString(body.sessionId, 80) || 'anon',
    eventType: rawType as AnalyticsEventType,
    modelId: modelIdNum,
    modelName: sanitizeShortString(body.modelName, 120),
    revisionNumber: revisionNum,
    channel,
    utmSource,
    utmMedium,
    utmCampaign,
    utmContent,
    referrerHost,
    pagePath: sanitizeShortString(body.pagePath, 160) || '/',
  };
}

export function aggregateAnalyticsDashboard(
  allPeriodRows: AnalyticsEventRecord[],
  options: {
    period: AnalyticsPeriod;
    channelFilter?: string;
    modelIdFilter?: number | null;
  }
): ClickAnalyticsDashboardResponse {
  // Garante exclusão absoluta de rotas administrativas (/gestor, /box, /relatorio, modo editor)
  const publicRows = allPeriodRows.filter((row) => !isRestrictedTelemetryPath(row.pagePath));

  const channelSet = new Set<string>();
  const modelMapForFilter = new Map<string, { modelId: number | null; modelName: string }>();

  for (const row of publicRows) {
    if (row.channel) channelSet.add(row.channel);
    if (row.modelId && row.modelName) {
      modelMapForFilter.set(String(row.modelId), {
        modelId: row.modelId,
        modelName: row.modelName,
      });
    }
  }

  const channelFilter = (options.channelFilter || '').trim();
  const modelIdFilter =
    typeof options.modelIdFilter === 'number' && options.modelIdFilter > 0
      ? options.modelIdFilter
      : null;

  const filtered = publicRows.filter((row) => {
    if (channelFilter && channelFilter !== 'all' && row.channel !== channelFilter) {
      return false;
    }
    if (modelIdFilter !== null && row.modelId !== modelIdFilter) {
      return false;
    }
    return true;
  });

  let pageViewCount = 0;
  let modelClicks = 0;
  let whatsappClicks = 0;
  let unitsClicks = 0;

  interface MutableModelAgg {
    modelId: number | null;
    modelName: string;
    totalInteractions: number;
    modelViews: number;
    whatsappClicks: number;
    byChannel: Map<string, number>;
    byCampaign: Map<string, number>;
  }

  interface MutableChannelAgg {
    channel: string;
    totalClicks: number;
    modelViews: number;
    whatsappClicks: number;
    unitsClicks: number;
  }

  interface MutableCampaignAgg {
    campaign: string;
    channel: string;
    utmSource: string;
    utmMedium: string;
    totalClicks: number;
    modelViews: number;
    whatsappClicks: number;
  }

  const modelAggMap = new Map<string, MutableModelAgg>();
  const channelAggMap = new Map<string, MutableChannelAgg>();
  const campaignAggMap = new Map<string, MutableCampaignAgg>();

  for (const row of filtered) {
    if (row.eventType === 'page_view') {
      pageViewCount += 1;
      continue;
    }
    if (row.eventType === 'model_view') modelClicks += 1;
    else if (row.eventType === 'whatsapp_click' || row.eventType === 'top_whatsapp_click') {
      whatsappClicks += 1;
    } else if (row.eventType === 'units_click') {
      unitsClicks += 1;
    }

    const ch = row.channel || 'Acesso Direto';
    let chAgg = channelAggMap.get(ch);
    if (!chAgg) {
      chAgg = {
        channel: ch,
        totalClicks: 0,
        modelViews: 0,
        whatsappClicks: 0,
        unitsClicks: 0,
      };
      channelAggMap.set(ch, chAgg);
    }
    chAgg.totalClicks += 1;
    if (row.eventType === 'model_view') chAgg.modelViews += 1;
    else if (row.eventType === 'whatsapp_click' || row.eventType === 'top_whatsapp_click') {
      chAgg.whatsappClicks += 1;
    } else if (row.eventType === 'units_click') {
      chAgg.unitsClicks += 1;
    }

    if (row.utmCampaign) {
      const campKey = `${row.utmCampaign}|${ch}|${row.utmSource}|${row.utmMedium}`;
      let campAgg = campaignAggMap.get(campKey);
      if (!campAgg) {
        campAgg = {
          campaign: row.utmCampaign,
          channel: ch,
          utmSource: row.utmSource,
          utmMedium: row.utmMedium,
          totalClicks: 0,
          modelViews: 0,
          whatsappClicks: 0,
        };
        campaignAggMap.set(campKey, campAgg);
      }
      campAgg.totalClicks += 1;
      if (row.eventType === 'model_view') campAgg.modelViews += 1;
      if (row.eventType === 'whatsapp_click' || row.eventType === 'top_whatsapp_click') {
        campAgg.whatsappClicks += 1;
      }
    }

    if (
      (row.eventType === 'model_view' || row.eventType === 'whatsapp_click') &&
      row.modelName
    ) {
      const mKey = row.modelId ? `id:${row.modelId}` : `name:${row.modelName.toLowerCase()}`;
      let mAgg = modelAggMap.get(mKey);
      if (!mAgg) {
        mAgg = {
          modelId: row.modelId,
          modelName: row.modelName,
          totalInteractions: 0,
          modelViews: 0,
          whatsappClicks: 0,
          byChannel: new Map<string, number>(),
          byCampaign: new Map<string, number>(),
        };
        modelAggMap.set(mKey, mAgg);
      }
      mAgg.totalInteractions += 1;
      if (row.eventType === 'model_view') mAgg.modelViews += 1;
      if (row.eventType === 'whatsapp_click') mAgg.whatsappClicks += 1;
      mAgg.byChannel.set(ch, (mAgg.byChannel.get(ch) ?? 0) + 1);
      if (row.utmCampaign) {
        mAgg.byCampaign.set(row.utmCampaign, (mAgg.byCampaign.get(row.utmCampaign) ?? 0) + 1);
      }
    }
  }

  const totalClicks = modelClicks + whatsappClicks + unitsClicks;

  const modelRanking: ModelClickRankingItem[] = Array.from(modelAggMap.values())
    .map((m) => {
      const denominator = m.modelViews > 0 ? m.modelViews : m.totalInteractions;
      const conversionRate =
        denominator > 0 ? Math.min(100, Number(((m.whatsappClicks / denominator) * 100).toFixed(1))) : 0;
      const origins: ModelOriginShare[] = Array.from(m.byChannel.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([channel, count]) => ({
          channel,
          count,
          percentage:
            m.totalInteractions > 0 ? Math.round((count / m.totalInteractions) * 100) : 0,
        }));
      const topCampaigns = Array.from(m.byCampaign.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([campaign, count]) => ({ campaign, count }));

      return {
        modelId: m.modelId,
        modelName: m.modelName,
        totalInteractions: m.totalInteractions,
        modelViews: m.modelViews,
        whatsappClicks: m.whatsappClicks,
        conversionRate,
        origins,
        topCampaigns,
      };
    })
    .sort((a, b) => {
      if (b.totalInteractions !== a.totalInteractions) {
        return b.totalInteractions - a.totalInteractions;
      }
      return b.whatsappClicks - a.whatsappClicks;
    });

  const channelDistribution: ChannelDistributionItem[] = Array.from(channelAggMap.values())
    .map((c) => {
      const denom = c.modelViews > 0 ? c.modelViews : c.totalClicks;
      return {
        channel: c.channel,
        totalClicks: c.totalClicks,
        percentage: totalClicks > 0 ? Number(((c.totalClicks / totalClicks) * 100).toFixed(1)) : 0,
        modelViews: c.modelViews,
        whatsappClicks: c.whatsappClicks,
        unitsClicks: c.unitsClicks,
        conversionRate:
          denom > 0 ? Math.min(100, Number(((c.whatsappClicks / denom) * 100).toFixed(1))) : 0,
      };
    })
    .sort((a, b) => b.totalClicks - a.totalClicks);

  const campaignBreakdown: CampaignBreakdownItem[] = Array.from(campaignAggMap.values())
    .map((c) => {
      const denom = c.modelViews > 0 ? c.modelViews : c.totalClicks;
      return {
        ...c,
        conversionRate:
          denom > 0 ? Math.min(100, Number(((c.whatsappClicks / denom) * 100).toFixed(1))) : 0,
      };
    })
    .sort((a, b) => b.totalClicks - a.totalClicks)
    .slice(0, 30);

  return {
    period: options.period,
    kpis: {
      totalClicks,
      modelClicks,
      whatsappClicks,
      unitsClicks,
    },
    standardEvents: {
      pageView: pageViewCount,
      viewContent: modelClicks,
      leadContact: whatsappClicks + unitsClicks,
    },
    modelRanking,
    channelDistribution,
    campaignBreakdown,
    availableChannels: Array.from(channelSet).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    availableModels: Array.from(modelMapForFilter.values()).sort((a, b) =>
      a.modelName.localeCompare(b.modelName, 'pt-BR')
    ),
    recentEvents: filtered.slice(0, 500),
  };
}

export function neutralizeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const cleaned = raw.replace(/\r?\n/g, ' ');
  const safe = /^[=+\-@\t\r]/.test(cleaned) ? `'${cleaned}` : cleaned;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildAnalyticsCsv(rows: AnalyticsEventRecord[]): string {
  const headers = [
    'Data/Hora',
    'Evento',
    'Modelo',
    'Revisão',
    'Canal de Origem',
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_content',
    'Referrer',
    'Página',
  ];

  const eventLabelMap: Record<AnalyticsEventType, string> = {
    page_view: 'Visualização de Página (PageView)',
    model_view: 'Visualização/Seleção de Modelo (ViewContent)',
    whatsapp_click: 'Clique WhatsApp (Lead / Contact)',
    top_whatsapp_click: 'Clique WhatsApp Cabeçalho/Geral (Lead / Contact)',
    units_click: 'Clique Como Chegar / Unidades (Lead / Contact)',
  };

  const lines = [headers.map(neutralizeCsvCell).join(';')];
  for (const r of rows) {
    const formattedDate = r.createdAt
      ? new Date(r.createdAt).toLocaleString('pt-BR', { timeZone: 'America/Bahia' })
      : '';
    lines.push(
      [
        formattedDate,
        eventLabelMap[r.eventType] || r.eventType,
        r.modelName || 'Geral',
        r.revisionNumber ? `${r.revisionNumber}ª` : '',
        r.channel,
        r.utmSource,
        r.utmMedium,
        r.utmCampaign,
        r.utmContent,
        r.referrerHost,
        r.pagePath,
      ]
        .map(neutralizeCsvCell)
        .join(';')
    );
  }
  return '\uFEFF' + lines.join('\r\n');
}
