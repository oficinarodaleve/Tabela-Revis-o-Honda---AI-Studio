export const STANDARD_PART_UNITS = [
  'UN',
  'ML',
  'L',
  'JG',
  'PAR',
  'KIT',
  'G',
  'SRV',
] as const;

export type StandardPartUnit = (typeof STANDARD_PART_UNITS)[number];
export type PartUnit = string;
export type PriceMode = 'auto' | 'manual';

export interface Segment {
  id: number;
  slug: string;
  name: string;
  visible: boolean;
  sort_order: number;
}

export interface RevisionTab {
  id: number;
  revision_number: number;
  label: string;
  subtitle: string;
  visible: boolean;
  sort_order: number;
}

export interface Part {
  code: string;
  description: string;
  unit: PartUnit;
  default_qty: number;
  price: number;
  mode: PriceMode;
  is_optional: boolean;
  descricao_recomendacao?: string;
  microwork_price: number | null;
  manual_fallback_price?: number | null;
  manual_fallback_updated_at?: string | null;
  sync_status: string;
  updated_at: string;
}

export interface PriceSyncErrorDetail {
  code: string;
  detail: string;
}

export interface PriceSyncLogResult {
  success: boolean;
  timestamp: string;
  updatedCount: number;
  preservedCount: number;
  manualCount?: number;
  contingencyCount?: number;
  contingencyCodes?: string[];
  updatedCodes?: string[];
  notFoundCodes?: string[];
  companyNotFoundCodes?: string[];
  zeroOrNullCodes?: string[];
  errorDetails?: PriceSyncErrorDetail[];
  message: string;
}

export interface RevisionPart {
  id: number;
  model_id: number;
  revision_number: number;
  part_code: string;
  quantity: number;
}

export interface RevisionTmo {
  id: number;
  model_id: number;
  revision_number: number;
  tmo_hours: number;
}

export interface UpcomingModelTemplate {
  key: string;
  name: string;
  segment_slug: string;
  image_url: string;
  modelo_3d_url?: string;
  imagens_360?: string[];
  oil_liters: number;
  oil_sale_mode: 'FRACIONADO' | 'LITRO';
  tmo_by_revision: number[];
  notes: string;
}

export type OilSaleMode = 'exact' | 'closed_bottle_1l';

export interface MotoModel {
  id: number;
  name: string;
  segment_slug: string;
  image_url: string;
  modelo_3d_url?: string;
  imagens_360?: string[];
  hidden: boolean;
  sort_order: number;
  labor_price?: number | null;
  oil_liters?: number | null;
  oil_sale_mode?: OilSaleMode;
}

export interface FaqItem {
  id: number;
  question: string;
  answer: string;
  sort_order: number;
}

export interface UnitLocation {
  id: string;
  name: string;
  cnpj: string;
  phone: string;
  whatsapp: string;
  hours: string;
  gmb_url: string;
  street: string;
  number: string;
  neighborhood: string;
  city: string;
  state: string;
  zip: string;
  rating: number;
  lat: number;
  lng: number;
}

export interface MetaPixelConfig {
  enabled: boolean;
  pixel_id: string;
  events: {
    page_view: boolean;
    view_content: boolean;
    lead_contact: boolean;
  };
  custom_code?: string;
}

export interface GoogleTagConfig {
  enabled: boolean;
  ga4_id: string;
  ads_id: string;
  conversion_label?: string;
  events: {
    page_view: boolean;
    view_content: boolean;
    lead_contact: boolean;
  };
  custom_code?: string;
}

export interface TikTokPixelConfig {
  enabled: boolean;
  pixel_id: string;
  events: {
    page_view: boolean;
    view_content: boolean;
    lead_contact: boolean;
  };
  custom_code?: string;
}

export type DomainType = 'root' | 'subdomain';
export type DomainDnsStatus = 'connected' | 'propagating' | 'not_configured';

export interface DomainConfig {
  custom_domain: string;
  domain_type: DomainType;
  enabled: boolean;
  last_checked_at?: string;
  last_status?: DomainDnsStatus;
  last_status_detail?: string;
}

export interface SeoSettings {
  favicon_url: string;
  logo_url: string;
  logo_alt: string;
  short_name?: string;
  gestor_logo_url?: string;
  gestor_title?: string;
  gestor_subtitle?: string;
  meta_title: string;
  meta_description: string;
  meta_keywords: string;
  author_brand: string;
  canonical_url: string;
  domain_config?: DomainConfig;
  og_same_title: boolean;
  og_title: string;
  og_same_description: boolean;
  og_description: string;
  og_image: string;
  og_type: 'website' | 'article' | 'product';
  twitter_card: 'summary_large_image' | 'summary';
  business_type: string;
  company_name: string;
  instagram_url: string;
  youtube_url: string;
  facebook_url: string;
  robots_policy: 'index, follow' | 'noindex, follow' | 'index, nofollow' | 'noindex, nofollow';
  robots_txt: string;
  sitemap_xml: string;
  head_scripts: string;
  body_scripts: string;
  meta_pixel?: MetaPixelConfig;
  google_tag?: GoogleTagConfig;
  tiktok_pixel?: TikTokPixelConfig;
  units: UnitLocation[];
}

export interface MicroWorkConfig {
  auto_sync_enabled: boolean;
  update_mode: 'manual' | 'auto_api';
  endpoint_url: string;
  schema: string;
  company_id: string;
  has_token: boolean;
  token_masked: string;
  frequency: 'daily' | 'weekly';
  last_sync_at: string;
  last_sync_result: string;
}

export interface GoogleMapsIntegration {
  active: boolean;
  custom_api_key: string;
}

export interface CustomIntegration {
  id: string;
  name: string;
  value: string;
  active: boolean;
}

export interface TrackingPixelsAdminConfig {
  gtm: {
    enabled: boolean;
    container_id: string;
  };
  ga4: {
    enabled: boolean;
    measurement_id: string;
  };
  google_ads: {
    enabled: boolean;
    ads_id: string;
    conversion_label: string;
  };
  meta_pixel: {
    enabled: boolean;
    pixel_id: string;
    has_capi_token: boolean;
    capi_token_masked: string;
    domain_verification: string;
  };
  tiktok_pixel: {
    enabled: boolean;
    pixel_id: string;
    has_events_token: boolean;
    events_token_masked: string;
  };
  google_search_console?: {
    verification_code: string;
  };
}

export interface PublicTrackingConfig {
  gtm: {
    enabled: boolean;
    container_id: string;
  };
  ga4: {
    enabled: boolean;
    measurement_id: string;
  };
  google_ads: {
    enabled: boolean;
    ads_id: string;
    conversion_label: string;
  };
  meta_pixel: {
    enabled: boolean;
    pixel_id: string;
    domain_verification: string;
  };
  tiktok_pixel: {
    enabled: boolean;
    pixel_id: string;
  };
  google_search_console?: {
    verification_code: string;
  };
}

export interface IntegrationsData {
  google_maps: GoogleMapsIntegration;
  microwork: MicroWorkConfig;
  custom_integrations: CustomIntegration[];
  tracking_pixels?: TrackingPixelsAdminConfig;
}

export type TextAlignOption = 'left' | 'center' | 'right';
export type TextWeightOption = 'normal' | 'semibold' | 'bold';
export type TextSizeOption = 'default' | 'xs' | 'sm' | 'base' | 'lg' | 'xl' | '2xl' | '3xl';

export interface EditableTextEntry {
  text: string;
  color?: string;
  size?: TextSizeOption;
  weight?: TextWeightOption;
  align?: TextAlignOption;
}

export type BuiltInSectionType =
  | 'hero'
  | 'revisions_selector'
  | 'notice_box'
  | 'filters_catalog'
  | 'revision_calculator'
  | 'faq_section'
  | 'units_map'
  | 'footer';

export type CustomBlockVariant = 'banner' | 'notice' | 'text';

export interface CustomBlockContent {
  variant: CustomBlockVariant;
  badge?: string;
  title: string;
  body: string;
  image_url?: string;
  cta_label?: string;
  cta_url?: string;
  theme?: 'light' | 'gray' | 'red';
}

export interface PageSectionBlock {
  id: string;
  type: BuiltInSectionType | 'custom';
  label: string;
  visible: boolean;
  customData?: CustomBlockContent;
}

export interface HeroImagePosition {
  x: number;
  y: number;
  zoom?: number;
}

export interface VisualBuilderConfig {
  sectionsVersion?: number;
  sections: PageSectionBlock[];
  siteContent: Record<string, EditableTextEntry>;
  modelOrder: number[];
  hiddenModelIds: number[];
  imageOverrides: Record<string, string>;
  htmlOverrides?: Record<string, string>;
  heroImagePosition?: HeroImagePosition;
}

export type WarrantyStatusState = 'on_track' | 'warning' | 'overdue';

export interface CalculatorSettings {
  first_revision_km: number;
  first_revision_months: number;
  subsequent_km_step: number;
  subsequent_months_step: number;
  warning_km_window: number;
  warning_days_window: number;
  eyebrow_text: string;
  title_text: string;
  subtitle_text: string;
  rule_badge_text: string;
  sale_date_help_text: string;
  warranty_ok_text: string;
  warranty_warning_text: string;
  warranty_overdue_text: string;
}

export interface CalculatorContextForWhatsApp {
  modelLabel: string;
  isGenericModel: boolean;
  currentKm: number;
  saleDateBR: string;
  revisionNumber: number;
  revisionSubtitle: string;
  warrantyState: WarrantyStatusState;
  warrantyStatusTitle: string;
  warrantyNotice: string;
  criterionLabel: string;
  targetDateBR: string;
  targetKm: number;
  hasCatalogEstimate: boolean;
}

export type PanelHttpMethod = 'POST' | 'GET';

export type PanelRobotsPolicy =
  | 'index, follow'
  | 'noindex, follow'
  | 'index, nofollow'
  | 'noindex, nofollow';

export interface PanelPageSeoConfig {
  meta_title: string;
  meta_description: string;
  meta_keywords: string;
  robots_policy: PanelRobotsPolicy;
  og_title: string;
  og_description: string;
  og_image: string;
  canonical_url: string;
}

export interface PanelAccessConfig {
  lock_enabled: boolean;
  box_title: string;
  relatorio_title: string;
  password_configured: boolean;
  has_db_password: boolean;
  env_password_override: boolean;
  password_updated_at: string;
}

export interface BoxModuleConfig {
  enabled: boolean;
  base_url: string;
  schema: string;
  company_id: string;
  grid_url: string;
  grid_method: PanelHttpMethod;
  grid_headers_json: string;
  grid_body_json: string;
  os_detail_url: string;
  os_detail_method: PanelHttpMethod;
  os_detail_body_json: string;
  apontamentos_url: string;
  apontamentos_method: PanelHttpMethod;
  consultores_url: string;
  consultores_method: PanelHttpMethod;
  consultores_body_json: string;
  timeout_ms: number;
}

export interface RelatorioModuleConfig {
  enabled: boolean;
  api_url: string;
  method: PanelHttpMethod;
  headers_json: string;
  body_json: string;
  timeout_ms: number;
}

export interface PanelCredentialsMeta {
  has_token: boolean;
  token_masked: string;
  has_cookie: boolean;
  cookie_masked: string;
  has_username: boolean;
  username_masked: string;
  has_password: boolean;
  login_url: string;
  token_source: 'gestor' | 'env' | 'none';
  cookie_source: 'gestor' | 'env' | 'none';
  token_expires_at?: string;
  token_session_expires_at?: string;
  token_expired?: boolean;
  token_session_expired?: boolean;
  login_url_has_path?: boolean;
}

export interface PanelModulesAdminConfig {
  access: PanelAccessConfig;
  box: BoxModuleConfig;
  relatorio: RelatorioModuleConfig;
  box_seo: PanelPageSeoConfig;
  relatorio_seo: PanelPageSeoConfig;
  credentials: PanelCredentialsMeta;
}

export interface PublicPanelSeoConfig {
  lock_enabled: boolean;
  box_title: string;
  relatorio_title: string;
  box_seo: PanelPageSeoConfig;
  relatorio_seo: PanelPageSeoConfig;
}

export interface PublicBootstrapData {
  models: MotoModel[];
  segments: Segment[];
  revision_tabs: RevisionTab[];
  parts: Part[];
  revision_parts: RevisionPart[];
  revision_tmo?: RevisionTmo[];
  faqs: FaqItem[];
  seo: SeoSettings;
  last_price_sync: string;
  maps_config: {
    active: boolean;
    api_key: string;
  };
  public_integrations: CustomIntegration[];
  tracking_config?: PublicTrackingConfig;
  visual_builder?: VisualBuilderConfig | null;
  calculator_settings?: CalculatorSettings | null;
  panel_modules?: PublicPanelSeoConfig | null;
}

export interface AdminUser {
  id: number;
  email: string;
  name: string;
  role: string;
}
