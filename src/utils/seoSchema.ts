import type {
  DomainConfig,
  DomainDnsStatus,
  DomainType,
  FaqItem,
  MotoModel,
  SeoSettings,
  UnitLocation,
} from '../types.ts';

export const DEFAULT_PUBLIC_ORIGIN = 'https://oficinarodaleve.ai.studio';
export const LEGACY_CANONICAL_HOST = 'revisoes.rodaleve.com.br';

export const DEFAULT_DOMAIN_CONFIG: DomainConfig = {
  custom_domain: '',
  domain_type: 'subdomain',
  enabled: false,
};

const DAY_ORDER = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] as const;
const DAY_SCHEMA_MAP: Record<(typeof DAY_ORDER)[number], string> = {
  Mo: 'Monday',
  Tu: 'Tuesday',
  We: 'Wednesday',
  Th: 'Thursday',
  Fr: 'Friday',
  Sa: 'Saturday',
  Su: 'Sunday',
};

const BR_SECOND_LEVEL_TLDS = new Set([
  'adm',
  'adv',
  'agr',
  'am',
  'arq',
  'art',
  'ato',
  'b',
  'bio',
  'blog',
  'bmd',
  'cim',
  'cng',
  'cnt',
  'com',
  'coop',
  'ecn',
  'eco',
  'edu',
  'emp',
  'eng',
  'esp',
  'etc',
  'eti',
  'far',
  'flog',
  'fm',
  'fnd',
  'fot',
  'fst',
  'g12',
  'ggf',
  'gov',
  'imb',
  'ind',
  'inf',
  'jor',
  'jus',
  'leg',
  'lel',
  'mat',
  'med',
  'mil',
  'mp',
  'mus',
  'net',
  'nom',
  'not',
  'ntr',
  'odo',
  'org',
  'ppg',
  'pro',
  'psc',
  'psi',
  'qsl',
  'radio',
  'rec',
  'slg',
  'srv',
  'taxi',
  'teo',
  'tmp',
  'trd',
  'tur',
  'tv',
  'vet',
  'vlog',
  'wiki',
  'zlg',
]);

export interface OpeningHoursSpecificationNode {
  '@type': 'OpeningHoursSpecification';
  dayOfWeek: string[];
  opens: string;
  closes: string;
}

export function isBase64DataImage(value?: string | null): boolean {
  const trimmed = (value || '').trim().toLowerCase();
  return trimmed.startsWith('data:image/') || trimmed.startsWith('data:');
}

export function extractHostnameFromDomainInput(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.hostname.toLowerCase().replace(/\.+$/, '');
  } catch {
    return '';
  }
}

export function isValidPublicDomainHostname(hostname: string): boolean {
  const host = String(hostname || '').trim().toLowerCase().replace(/\.+$/, '');
  if (!host || host.length > 253) return false;
  if (host === 'localhost' || host.includes(':')) return false;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return false;
  if (
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host.endsWith('.arpa') ||
    host.endsWith('.lan') ||
    host.endsWith('.home')
  ) {
    return false;
  }

  const labels = host.split('.');
  if (labels.length < 2) return false;

  for (const label of labels) {
    if (!label || label.length > 63) return false;
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) return false;
  }

  const tld = labels[labels.length - 1];
  if (!(/^[a-z]{2,}$/.test(tld) || /^xn--[a-z0-9-]+$/.test(tld))) {
    return false;
  }

  return true;
}

export function normalizeCustomDomainUrl(raw?: string | null): string {
  const hostname = extractHostnameFromDomainInput(raw);
  if (!hostname || !isValidPublicDomainHostname(hostname)) return '';
  return `https://${hostname}`;
}

export function inferDomainType(rawOrHostname?: string | null): DomainType {
  const hostname = extractHostnameFromDomainInput(rawOrHostname);
  if (!hostname) return 'subdomain';
  const parts = hostname.split('.');
  if (parts.length <= 2) return 'root';
  if (
    parts.length === 3 &&
    parts[2] === 'br' &&
    BR_SECOND_LEVEL_TLDS.has(parts[1])
  ) {
    return 'root';
  }
  if (
    parts.length === 3 &&
    parts[2] === 'uk' &&
    (parts[1] === 'co' || parts[1] === 'org' || parts[1] === 'gov')
  ) {
    return 'root';
  }
  return 'subdomain';
}

export function extractSubdomainHostLabel(
  rawOrHostname?: string | null,
  domainType?: DomainType
): string {
  const hostname = extractHostnameFromDomainInput(rawOrHostname);
  const resolvedType = domainType || inferDomainType(hostname);
  if (resolvedType === 'root') return '@';
  if (!hostname) return 'revisao';

  const parts = hostname.split('.');
  const isTwoPartRegistry =
    parts.length >= 3 &&
    ((parts[parts.length - 1] === 'br' && BR_SECOND_LEVEL_TLDS.has(parts[parts.length - 2])) ||
      (parts[parts.length - 1] === 'uk' &&
        (parts[parts.length - 2] === 'co' || parts[parts.length - 2] === 'org')));

  const rootLabelCount = isTwoPartRegistry ? 3 : 2;
  if (parts.length <= rootLabelCount) return '@';
  return parts.slice(0, parts.length - rootLabelCount).join('.');
}

export function composeSubdomainUrl(prefixInput: string, domainOrUrl: string): string {
  const cleanPrefix = String(prefixInput || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '');
  const hostname = extractHostnameFromDomainInput(domainOrUrl);
  if (!cleanPrefix || !hostname || !isValidPublicDomainHostname(hostname)) return '';

  const parts = hostname.split('.');
  const isTwoPartRegistry =
    parts.length >= 3 &&
    ((parts[parts.length - 1] === 'br' && BR_SECOND_LEVEL_TLDS.has(parts[parts.length - 2])) ||
      (parts[parts.length - 1] === 'uk' &&
        (parts[parts.length - 2] === 'co' || parts[parts.length - 2] === 'org')));
  const rootLabelCount = isTwoPartRegistry ? 3 : 2;
  const rootHost = parts.slice(-rootLabelCount).join('.');
  return normalizeCustomDomainUrl(`${cleanPrefix}.${rootHost}`);
}

export function normalizeDomainConfig(raw?: Partial<DomainConfig> | null): DomainConfig {
  const customDomainRaw = typeof raw?.custom_domain === 'string' ? raw.custom_domain.trim() : '';
  const normalizedUrl = normalizeCustomDomainUrl(customDomainRaw);
  const domainType: DomainType =
    raw?.domain_type === 'root' || raw?.domain_type === 'subdomain'
      ? raw.domain_type
      : inferDomainType(normalizedUrl || customDomainRaw);
  const status: DomainDnsStatus | undefined =
    raw?.last_status === 'connected' ||
    raw?.last_status === 'propagating' ||
    raw?.last_status === 'not_configured'
      ? raw.last_status
      : undefined;

  return {
    custom_domain: normalizedUrl || customDomainRaw,
    domain_type: domainType,
    enabled: Boolean(raw?.enabled),
    last_checked_at: typeof raw?.last_checked_at === 'string' ? raw.last_checked_at : undefined,
    last_status: status,
    last_status_detail:
      typeof raw?.last_status_detail === 'string' ? raw.last_status_detail : undefined,
  };
}

export function resolveCanonicalBaseUrl(
  seo?: Pick<SeoSettings, 'canonical_url' | 'domain_config'> | null,
  currentOrigin?: string
): string {
  if (seo?.domain_config?.enabled && seo.domain_config.custom_domain) {
    const officialCustom = normalizeCustomDomainUrl(seo.domain_config.custom_domain);
    if (officialCustom) {
      return officialCustom;
    }
  }

  const rawCanonical = (seo?.canonical_url || '').trim();
  if (rawCanonical) {
    try {
      const parsed = new URL(
        /^https?:\/\//i.test(rawCanonical) ? rawCanonical : `https://${rawCanonical}`
      );
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin.replace(/\/+$/, '');
      }
    } catch {
      // Ignora URL malformada e segue fallback
    }
  }

  if (
    currentOrigin &&
    /^https?:\/\//i.test(currentOrigin) &&
    !/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(currentOrigin)
  ) {
    return currentOrigin.replace(/\/+$/, '');
  }

  return DEFAULT_PUBLIC_ORIGIN;
}

export function resolveAbsoluteMediaUrl(
  rawUrl: string | undefined,
  canonicalBase?: string,
  currentOrigin?: string
): string {
  const origin = resolveCanonicalBaseUrl({ canonical_url: canonicalBase || '' }, currentOrigin);
  const trimmed = (rawUrl || '').trim();

  if (!trimmed) {
    return `${origin}/assets/aistudio/open-graph_0af5280d.webp`;
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  if (trimmed.startsWith('data:')) {
    return trimmed;
  }

  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  if (normalizedPath.includes('rodaleve_og_banner')) {
    return `${origin}/assets/aistudio/open-graph_0af5280d.webp`;
  }
  return `${origin}${normalizedPath}`;
}

export function resolveUnitMapUrl(unit: Partial<UnitLocation>): string | undefined {
  const gmb = (unit.gmb_url || '').trim();
  if (gmb) return gmb;
  if (
    typeof unit.lat === 'number' &&
    typeof unit.lng === 'number' &&
    Number.isFinite(unit.lat) &&
    Number.isFinite(unit.lng) &&
    (unit.lat !== 0 || unit.lng !== 0)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${unit.lat},${unit.lng}`;
  }
  return undefined;
}

export function parseOpeningHoursSpecification(
  hoursStr?: string | null
): OpeningHoursSpecificationNode[] {
  const raw = (hoursStr || '').trim();
  if (!raw) return [];

  const specs: OpeningHoursSpecificationNode[] = [];
  const chunks = raw
    .split(/[;,\n]+/)
    .map((c) => c.trim())
    .filter(Boolean);

  for (const chunk of chunks) {
    const match = chunk.match(/^([A-Za-zÀ-ÿ\-\s/]+?)\s+(\d{1,2}:\d{2})\s*[-–àa]+\s*(\d{1,2}:\d{2})$/i);
    if (!match) continue;

    const daysExpr = match[1].trim();
    const opens = match[2].padStart(5, '0');
    const closes = match[3].padStart(5, '0');
    const dayOfWeek: string[] = [];

    const rangeParts = daysExpr.split(/\s*[-–]\s*/);
    if (rangeParts.length === 2) {
      const startCode = normalizeDayCode(rangeParts[0]);
      const endCode = normalizeDayCode(rangeParts[1]);
      if (startCode && endCode) {
        const startIdx = DAY_ORDER.indexOf(startCode);
        const endIdx = DAY_ORDER.indexOf(endCode);
        if (startIdx >= 0 && endIdx >= startIdx) {
          for (let i = startIdx; i <= endIdx; i += 1) {
            dayOfWeek.push(DAY_SCHEMA_MAP[DAY_ORDER[i]]);
          }
        }
      }
    } else {
      const tokens = daysExpr.split(/[\s/]+/).filter(Boolean);
      for (const tok of tokens) {
        const code = normalizeDayCode(tok);
        if (code) {
          dayOfWeek.push(DAY_SCHEMA_MAP[code]);
        }
      }
    }

    if (dayOfWeek.length > 0) {
      specs.push({
        '@type': 'OpeningHoursSpecification',
        dayOfWeek,
        opens,
        closes,
      });
    }
  }

  return specs;
}

function normalizeDayCode(token: string): (typeof DAY_ORDER)[number] | null {
  const clean = token
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (clean.startsWith('mo') || clean.startsWith('seg')) return 'Mo';
  if (clean.startsWith('tu') || clean.startsWith('ter')) return 'Tu';
  if (clean.startsWith('we') || clean.startsWith('qua')) return 'We';
  if (clean.startsWith('th') || clean.startsWith('qui')) return 'Th';
  if (clean.startsWith('fr') || clean.startsWith('sex')) return 'Fr';
  if (clean.startsWith('sa') || clean.startsWith('sab')) return 'Sa';
  if (clean.startsWith('su') || clean.startsWith('dom')) return 'Su';
  return null;
}

function sanitizeJsonLdObject<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as T;
}

export function buildJsonLdGraph(
  seo: SeoSettings,
  faqs: FaqItem[] = [],
  models: MotoModel[] = [],
  currentOrigin?: string
) {
  const baseUrl = resolveCanonicalBaseUrl(seo, currentOrigin);
  const pageUrl = `${baseUrl}/`;
  const dealerType = (seo.business_type || 'MotorcycleDealer').trim() || 'MotorcycleDealer';
  const sameAs = [seo.instagram_url, seo.facebook_url, seo.youtube_url]
    .map((url) => (url || '').trim())
    .filter(Boolean);

  const rawLogoCandidate = isBase64DataImage(seo.logo_url) ? '' : seo.logo_url;
  const resolvedLogo = resolveAbsoluteMediaUrl(rawLogoCandidate, baseUrl, currentOrigin);
  const rawOgCandidate = isBase64DataImage(seo.og_image) ? '' : seo.og_image;
  const resolvedImage = resolveAbsoluteMediaUrl(rawOgCandidate, baseUrl, currentOrigin);

  const orgId = `${baseUrl}/#organization`;
  const serviceId = `${baseUrl}/#revisao-programada`;

  const graph: Record<string, unknown>[] = [
    sanitizeJsonLdObject({
      '@type': 'Organization',
      '@id': orgId,
      name: seo.company_name || 'Rodaleve Honda',
      alternateName: seo.short_name || 'Rodaleve',
      url: pageUrl,
      logo: resolvedLogo,
      sameAs: sameAs.length > 0 ? sameAs : undefined,
    }),
  ];

  const units = seo.units || [];
  units.forEach((u, index) => {
    const unitSlug = (u.id || `unidade-${index + 1}`)
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '-');
    const openingSpecs = parseOpeningHoursSpecification(u.hours);
    const streetAddress = `${u.street || ''}${u.number ? `, ${u.number}` : ''}${
      u.neighborhood ? ` - ${u.neighborhood}` : ''
    }`.trim();

    graph.push(
      sanitizeJsonLdObject({
        '@type': dealerType,
        '@id': `${baseUrl}/#${unitSlug}`,
        name: u.name || `${seo.company_name || 'Rodaleve Honda'} - ${u.city || 'Unidade'}`,
        url: pageUrl,
        image: resolvedImage,
        telephone: (u.phone || u.whatsapp || '').trim() || undefined,
        priceRange: '$$',
        parentOrganization: { '@id': orgId },
        hasMap: resolveUnitMapUrl(u),
        address: sanitizeJsonLdObject({
          '@type': 'PostalAddress',
          streetAddress: streetAddress || undefined,
          addressLocality: u.city || undefined,
          addressRegion: u.state || 'BA',
          postalCode: u.zip || undefined,
          addressCountry: 'BR',
        }),
        geo:
          typeof u.lat === 'number' &&
          typeof u.lng === 'number' &&
          Number.isFinite(u.lat) &&
          Number.isFinite(u.lng)
            ? {
                '@type': 'GeoCoordinates',
                latitude: u.lat,
                longitude: u.lng,
              }
            : undefined,
        openingHours: u.hours || undefined,
        openingHoursSpecification: openingSpecs.length > 0 ? openingSpecs : undefined,
        aggregateRating: u.rating
          ? {
              '@type': 'AggregateRating',
              ratingValue: u.rating,
              bestRating: 5,
              reviewCount: 120,
            }
          : undefined,
      })
    );
  });

  const activeModels = (models || []).filter((m) => !m.hidden && m.name?.trim());
  const cityNames = Array.from(
    new Set(units.map((u) => (u.city || '').trim()).filter(Boolean))
  );

  if (activeModels.length > 0 || units.length > 0) {
    graph.push(
      sanitizeJsonLdObject({
        '@type': 'Service',
        '@id': serviceId,
        name: 'Revisão Programada Honda Rodaleve',
        serviceType: 'Manutenção e Revisão Programada de Motocicletas Honda',
        provider: { '@id': orgId },
        areaServed:
          cityNames.length > 0
            ? cityNames.map((city) => ({ '@type': 'City', name: city }))
            : undefined,
        hasOfferCatalog:
          activeModels.length > 0
            ? {
                '@type': 'OfferCatalog',
                name: 'Tabela de Revisão Programada por Modelo Honda',
                itemListElement: activeModels.map((model, idx) => ({
                  '@type': 'Offer',
                  position: idx + 1,
                  url: `${baseUrl}/#model-card-${model.id}`,
                  itemOffered: {
                    '@type': 'Service',
                    name: `Revisão Honda ${model.name}`,
                    category: model.segment_slug,
                  },
                })),
              }
            : undefined,
      })
    );
  }

  const activeFaqs = (faqs || []).filter(
    (faq) => faq.question && faq.question.trim() && faq.answer && faq.answer.trim()
  );
  if (activeFaqs.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${baseUrl}/#faq`,
      mainEntity: activeFaqs.map((faq) => ({
        '@type': 'Question',
        name: faq.question.trim(),
        acceptedAnswer: {
          '@type': 'Answer',
          text: faq.answer.trim(),
        },
      })),
    });
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildSyncedRobotsTxt(baseUrl: string, existingRobots?: string | null): string {
  const cleanBase = resolveCanonicalBaseUrl({ canonical_url: baseUrl });
  const sitemapLine = `Sitemap: ${cleanBase}/sitemap.xml`;
  const raw = (existingRobots || '').trim();

  if (!raw) {
    return `User-agent: *\nAllow: /\nDisallow: /gestor\n\n${sitemapLine}`;
  }

  if (/^Sitemap:/im.test(raw)) {
    return raw.replace(/^Sitemap:\s*.*$/gim, sitemapLine);
  }
  return `${raw}\n\n${sitemapLine}`;
}

export function buildSyncedSitemapXml(
  baseUrl: string,
  existingSitemap?: string | null,
  lastmodDate?: string
): string {
  const cleanBase = resolveCanonicalBaseUrl({ canonical_url: baseUrl });
  const today = lastmodDate || new Date().toISOString().slice(0, 10);
  const raw = (existingSitemap || '').trim();

  if (raw && /<urlset\b/i.test(raw) && /<loc>/i.test(raw)) {
    const replacedLocs = raw.replace(/<loc>([^<]+)<\/loc>/gi, (_full, locVal: string) => {
      try {
        const parsed = new URL(locVal.trim());
        const nextHref = `${cleanBase}${parsed.pathname || '/'}${parsed.search}${parsed.hash}`;
        return `<loc>${escapeXml(nextHref)}</loc>`;
      } catch {
        return `<loc>${escapeXml(`${cleanBase}/`)}</loc>`;
      }
    });
    return replacedLocs;
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    '  <url>',
    `    <loc>${escapeXml(`${cleanBase}/`)}</loc>`,
    `    <lastmod>${escapeXml(today)}</lastmod>`,
    '    <changefreq>weekly</changefreq>',
    '    <priority>1.0</priority>',
    '  </url>',
    '</urlset>',
  ].join('\n');
}

export function applyOfficialDomainToSeo(
  seo: SeoSettings,
  nextDomainConfig: DomainConfig,
  fallbackOrigin?: string
): SeoSettings {
  const normalizedDomain = normalizeDomainConfig(nextDomainConfig);
  const customOfficial = normalizedDomain.enabled
    ? normalizeCustomDomainUrl(normalizedDomain.custom_domain)
    : '';

  const fallbackSafe =
    fallbackOrigin &&
    /^https?:\/\//i.test(fallbackOrigin) &&
    !/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(fallbackOrigin)
      ? fallbackOrigin.replace(/\/+$/, '')
      : DEFAULT_PUBLIC_ORIGIN;

  let nextCanonical = (seo.canonical_url || '').trim();
  if (customOfficial) {
    nextCanonical = customOfficial;
  } else {
    const prevCustom = normalizeCustomDomainUrl(seo.domain_config?.custom_domain || '');
    const prevCanonical = normalizeCustomDomainUrl(seo.canonical_url || '');
    if (!prevCanonical || (prevCustom && prevCanonical === prevCustom)) {
      nextCanonical = fallbackSafe;
    }
  }

  const effectiveBase = resolveCanonicalBaseUrl(
    { canonical_url: nextCanonical, domain_config: normalizedDomain },
    fallbackSafe
  );

  return {
    ...seo,
    domain_config: normalizedDomain,
    canonical_url: nextCanonical,
    robots_txt: buildSyncedRobotsTxt(effectiveBase, seo.robots_txt),
    sitemap_xml: buildSyncedSitemapXml(effectiveBase, seo.sitemap_xml),
  };
}

function formatCitiesPt(units: UnitLocation[]): string {
  const cities = Array.from(new Set(units.map((u) => (u.city || '').trim()).filter(Boolean)));
  if (cities.length === 0) return 'Vitória da Conquista e Guanambi';
  if (cities.length === 1) return cities[0];
  if (cities.length === 2) return `${cities[0]} e ${cities[1]}`;
  return `${cities.slice(0, -1).join(', ')} e ${cities[cities.length - 1]}`;
}

export function buildOptimizedSeoSuggestion(seo: SeoSettings): {
  meta_title: string;
  meta_description: string;
} {
  const brandShort = (seo.short_name || seo.company_name || 'Rodaleve').trim();
  const brandFull = (seo.company_name || `${brandShort} Honda`).trim();
  const cities = formatCitiesPt(seo.units || []);

  // Ideal Meta Title: 50-60 caracteres com preço + oficina autorizada Honda
  let metaTitle = `Preços de Revisão Honda | Oficina Autorizada ${brandShort}`;
  if (metaTitle.length > 60) {
    metaTitle = `Preços Revisão Honda | Oficina Autorizada ${brandShort}`;
  }
  if (metaTitle.length < 50) {
    metaTitle = `Tabela de Preços Revisão Honda | ${brandFull}`.slice(0, 60);
  }

  // Ideal Meta Description: 140-155 caracteres citando cidades das unidades
  let metaDesc = `Consulte o preço da revisão Honda com peças genuínas na oficina autorizada ${brandShort} em ${cities}. Agende online!`;
  if (metaDesc.length < 140) {
    metaDesc = `Veja o preço da revisão programada Honda por modelo com peças genuínas na oficina autorizada ${brandShort} em ${cities}. Agende!`;
  }
  if (metaDesc.length > 155) {
    metaDesc = `Consulte preços da revisão Honda e peças genuínas na oficina autorizada ${brandShort} em ${cities}. Agende já!`;
  }
  if (metaDesc.length > 155) {
    metaDesc = metaDesc.slice(0, 152).replace(/\s+\S*$/, '') + '...';
  }

  return {
    meta_title: metaTitle,
    meta_description: metaDesc,
  };
}
