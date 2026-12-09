import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Code2,
  Crosshair,
  Eye,
  EyeOff,
  GripVertical,
  HelpCircle,
  Image as ImageIcon,
  LayoutGrid,
  MapPin,
  Moon,
  Move,
  Paintbrush,
  RotateCcw,
  Search,
  ShieldCheck,
  Sun,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  CalculatorContextForWhatsApp,
  CustomBlockVariant,
  EditableTextEntry,
  HeroImagePosition,
  MotoModel,
  PageSectionBlock,
  PublicBootstrapData,
  VisualBuilderConfig,
} from '../types';
import { adminFetch } from '../utils/adminAuth';
import { getAutoSavePreference } from '../utils/gestorBackup';
import {
  buildHtmlEditableTargets,
  buildModelDefaultHtml,
  buildNoticeBoxDefaultHtml,
  buildSectionDefaultHtml,
} from '../utils/htmlTargets';
import {
  ComputedRevisionSummary,
  LABOR_POLICY_TEXTS,
  collectOptionalRecommendations,
  computeModelRevision,
  computeRevisionTotalWithSelectedOptionals,
  formatBRL,
  formatExactOilQuantity,
  formatLitersPT,
  formatPartQuantity,
  formatTmoHours,
  getLaborBadgeText,
  isFreeLaborRevision,
  stripOptionalTag,
} from '../utils/pricing';
import {
  formatKmPT,
  getTargetKmForRevision,
  getTargetMonthsForRevision,
  normalizeCalculatorSettings,
} from '../utils/revisionCalculator';
import {
  CURRENT_SECTIONS_VERSION,
  DEFAULT_HERO_IMAGE_POSITION,
  DEFAULT_SITE_CONTENT,
  clearLocalVisualConfig,
  createCustomBlock,
  createDefaultVisualConfig,
  loadLocalVisualConfig,
  mergeWithDefaultVisualConfig,
  normalizeHeroImagePosition,
  restoreDefaultSectionOrder,
  saveLocalVisualConfig,
} from '../utils/visualBuilder';
import {
  ensureEarlyTrackingQueues,
  initAllTrackingPixels,
  trackAllPixelsLeadContact,
  trackAllPixelsPageView,
  trackAllPixelsViewContent,
} from '../utils/metaPixel';
import {
  captureSessionAttribution,
  isAdminTelemetryBlocked,
  trackClickAnalyticsEvent,
} from '../utils/clickAnalytics';
import { classifyModel3dSource } from '../utils/model3d';
import { parseModel360Images } from '../utils/model360';
import { resolveCanonicalBaseUrl } from '../utils/seoSchema';
import { CookieConsentBanner, triggerOpenCookieBanner } from './CookieConsentBanner';
import { ErrorBoundary } from './ErrorBoundary';
import { FloatingWhatsApp } from './FloatingWhatsApp';
import { Viewer360Moto } from './Viewer360Moto';
import { LanguageSelector } from './LanguageSelector';
import { RevisionCalculatorSection } from './RevisionCalculatorSection';
import { SafeHtml } from './SafeHtml';
import {
  WhatsAppIcon,
  buildWhatsAppHref,
  getUnitWhatsAppNumber,
} from './WhatsAppIcon';
import { EditableText, HtmlEditorProvider } from './editor/EditableText';
import type { HtmlModalTarget } from './editor/HtmlEditorModal';
import { DropPosition, SectionEditorWrapper } from './editor/SectionEditorWrapper';

const Moto3DViewer = lazy(() =>
  import('./Moto3DViewer').then((m) => ({ default: m.Moto3DViewer }))
);
const UnitsMapSection = lazy(() =>
  import('./UnitsMapSection').then((m) => ({ default: m.UnitsMapSection }))
);
const WhatsAppScheduleModal = lazy(() =>
  import('./WhatsAppScheduleModal').then((m) => ({ default: m.WhatsAppScheduleModal }))
);
const AddBlockModal = lazy(() =>
  import('./editor/AddBlockModal').then((m) => ({ default: m.AddBlockModal }))
);
const ImageSwapModal = lazy(() =>
  import('./editor/ImageSwapModal').then((m) => ({ default: m.ImageSwapModal }))
);
const VisualEditorToolbar = lazy(() =>
  import('./editor/VisualEditorToolbar').then((m) => ({ default: m.VisualEditorToolbar }))
);
const HtmlEditorModal = lazy(() =>
  import('./editor/HtmlEditorModal').then((m) => ({ default: m.HtmlEditorModal }))
);
import {
  SITE_CONTENT_TRANSLATIONS,
  SiteLanguage,
  UI_TRANSLATIONS,
  translateFaqItem,
  translatePartDescription,
  translateRevisionLabel,
  translateRevisionSubtitle,
} from '../utils/i18n';

interface PublicPageProps {
  data: PublicBootstrapData;
  currentPath?: string;
  language: SiteLanguage;
  onChangeLanguage: (lang: SiteLanguage) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onNavigate: (path: string) => void;
  isAdminLoggedIn: boolean;
  isEditMode: boolean;
  isHtmlEditMode?: boolean;
  onEnterEditMode: () => void;
  onEnterHtmlEditMode?: () => void;
  onExitHtmlEditMode?: () => void;
  onExitHtmlEditModeToGestor?: () => void;
  onExitEditModeToGestor: () => void;
  onPublicDataChanged: () => Promise<void>;
}

function buildWhatsAppUrl(
  rawPhone: string | undefined,
  modelName?: string,
  revisionLabel?: string
): string {
  const text =
    modelName && revisionLabel
      ? `Olá, Rodaleve! Gostaria de agendar a ${revisionLabel} da minha Honda ${modelName}.`
      : `Olá, Rodaleve! Gostaria de agendar uma revisão da minha moto Honda.`;
  return buildWhatsAppHref(rawPhone, text);
}

function formatFooterDateTimeBR(date: Date): string {
  const datePart = date.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const timePart = date.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  return `${datePart} • ${timePart}`;
}

function FooterClock() {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <time
      dateTime={now.toISOString()}
      className="block text-center text-xs font-normal text-ink-muted tabular-nums"
    >
      {formatFooterDateTimeBR(now)}
    </time>
  );
}

const FALLBACK_EDITORIAL_FAQS = [
  {
    id: 1,
    sort_order: 1,
    question: 'Quando devo fazer a primeira revisão?',
    answer:
      'A 1ª revisão programada deve ser realizada ao atingir 1.000 km rodados ou 6 meses após a data da compra da motocicleta (o que ocorrer primeiro), garantindo a preservação da garantia Honda.',
  },
  {
    id: 2,
    sort_order: 2,
    question: 'Existe tolerância de quilometragem ou de data?',
    answer:
      'Sim. Conforme o manual do proprietário da rede autorizada Honda, há uma tolerância padrão de quilometragem e prazo prevista para cada modelo. Recomendamos agendar com antecedência na Rodaleve para não comprometer a cobertura da garantia.',
  },
  {
    id: 3,
    sort_order: 3,
    question: 'Posso fazer a revisão em outra oficina?',
    answer:
      'Para manter a garantia de fábrica Honda e o histórico oficial de revisões válido no sistema da montadora, todas as revisões periódicas devem ser realizadas exclusivamente em uma concessionária autorizada Honda, como a Rodaleve.',
  },
  {
    id: 4,
    sort_order: 4,
    question: 'Perco a garantia se atrasar uma revisão?',
    answer:
      'Realizar a revisão fora dos prazos ou limites de quilometragem previstos no manual pode impactar a garantia do conjunto afetado. Caso tenha ocorrido algum atraso, consulte a equipe técnica da Rodaleve para avaliação individual do seu caso.',
  },
  {
    id: 5,
    sort_order: 5,
    question: 'Qual o prazo da garantia da minha moto?',
    answer:
      'A garantia padrão Honda é de 3 anos sem limite de quilometragem para a maioria dos modelos urbanos e de alta cilindrada, variando conforme a linha da motocicleta. Consulte sempre o manual do proprietário e o termo de garantia do seu modelo.',
  },
  {
    id: 6,
    sort_order: 6,
    question: 'A revisão é gratuita?',
    answer:
      'Na 1ª e na 2ª revisão programada, a mão de obra é gratuita (custeada pela Honda), havendo cobrança apenas das peças, lubrificantes e itens de desgaste natural substituídos. A partir da 3ª revisão aplicam-se peças e mão de obra conforme tabela vigente.',
  },
];

type ActiveImageModalTarget =
  | { kind: 'logo'; title: string; currentUrl: string }
  | { kind: 'favicon'; title: string; currentUrl: string }
  | { kind: 'model'; modelId: number; title: string; currentUrl: string }
  | { kind: 'custom_block'; blockId: string; title: string; currentUrl: string };

function getFallbackMotoImage(segmentSlug: string): string {
  switch (segmentSlug) {
    case 'street_trail':
      return '/src/assets/images/moto_trail_adventure_1795147025806.jpg';
    case 'off_road':
      return '/src/assets/images/moto_offroad_crf_1795147026744.jpg';
    default:
      return '/src/assets/images/moto_street_cg_1795147025649.jpg';
  }
}

function getOptimizedMotoImageSources(
  rawUrl: string,
  forceFallbackSegment?: string
): { webpSrc?: string; fallbackSrc: string } {
  const clean = forceFallbackSegment
    ? getFallbackMotoImage(forceFallbackSegment)
    : (rawUrl || '').trim();
  if (!clean) return { fallbackSrc: '' };
  if (/^\/src\/assets\/images\/moto_[^/?#]+\.jpe?g$/i.test(clean)) {
    return {
      webpSrc: clean.replace(/\.jpe?g$/i, '.webp'),
      fallbackSrc: clean,
    };
  }
  return { fallbackSrc: clean };
}

const DYNAMIC_OPTIONALS_FAQ_ID = -9001;

function getFaqDisplayPriority(question: string): number {
  const norm = (question || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (
    norm.includes('revisao e gratuita') ||
    norm.includes('is the service free') ||
    norm.includes('revision es gratuita')
  ) {
    return 0;
  }
  if (
    norm.includes('quanto custa a revisao') ||
    norm.includes('how much does my motorcycle service cost') ||
    norm.includes('cuanto cuesta la revision')
  ) {
    return 1;
  }
  return 2;
}

export function PublicPage({
  data,
  currentPath = '/',
  language,
  onChangeLanguage,
  darkMode,
  onToggleDarkMode,
  onNavigate,
  isAdminLoggedIn,
  isEditMode,
  isHtmlEditMode = false,
  onEnterEditMode,
  onEnterHtmlEditMode,
  onExitHtmlEditMode,
  onExitHtmlEditModeToGestor,
  onExitEditModeToGestor,
  onPublicDataChanged,
}: PublicPageProps) {
  const activeHtmlEditMode = Boolean(isHtmlEditMode && isAdminLoggedIn && !isEditMode);
  const dict = UI_TRANSLATIONS[language];
  const [activeNav, setActiveNav] = useState<'revisoes' | 'calculadora' | 'faq' | 'unidades'>(
    'revisoes'
  );
  const [heroTab, setHeroTab] = useState<'tabela' | 'calculadora' | 'faq'>('tabela');
  const [selectedRevision, setSelectedRevision] = useState<number>(
    () =>
      (data.revision_tabs || []).find((t) => t.visible !== false)?.revision_number ??
      data.revision_tabs?.[0]?.revision_number ??
      1
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSegment, setSelectedSegment] = useState<string>('all');
  const [activeCarouselIndex, setActiveCarouselIndex] = useState(0);
  const [isRevisionDropdownOpen, setIsRevisionDropdownOpen] = useState(false);
  const revisionDropdownRef = useRef<HTMLDivElement | null>(null);
  const [isModelPickerOpen, setIsModelPickerOpen] = useState(false);
  const modelPickerRef = useRef<HTMLDivElement | null>(null);
  const [expandedCardDetailsIds, setExpandedCardDetailsIds] = useState<Record<number, boolean>>({});
  const toggleCardDetails = useCallback((modelId: number) => {
    setExpandedCardDetailsIds((prev) => ({ ...prev, [modelId]: !prev[modelId] }));
  }, []);
  const [optionalOverridesByKey, setOptionalOverridesByKey] = useState<
    Record<string, Record<string, boolean>>
  >({});
  const isOptionalPartSelected = useCallback(
    (modelId: number, revisionNumber: number, partCode: string): boolean => {
      const key = `${modelId}_${revisionNumber}`;
      const map = optionalOverridesByKey[key];
      if (!map || map[partCode] === undefined) return true;
      return map[partCode];
    },
    [optionalOverridesByKey]
  );
  const toggleOptionalPartSelection = useCallback(
    (modelId: number, revisionNumber: number, partCode: string) => {
      const key = `${modelId}_${revisionNumber}`;
      setOptionalOverridesByKey((prev) => {
        const currentMap = prev[key] || {};
        const currentVal = currentMap[partCode] !== undefined ? currentMap[partCode] : true;
        return {
          ...prev,
          [key]: {
            ...currentMap,
            [partCode]: !currentVal,
          },
        };
      });
    },
    []
  );
  const [highlightedModelId, setHighlightedModelId] = useState<number | null>(null);
  const [scheduleTarget, setScheduleTarget] = useState<{
    model: MotoModel;
    summary: ComputedRevisionSummary;
    includeOptionals: boolean;
    selectedOptionalCodes?: string[];
    revisionNumber?: number;
    revisionLabel?: string;
    revisionSubtitle?: string;
    calculatorContext?: CalculatorContextForWhatsApp;
  } | null>(null);
  const optionalRecommendations = useMemo(
    () => collectOptionalRecommendations(data.parts || []),
    [data.parts]
  );
  const orderedDisplayFaqs = useMemo(() => {
    const base = data.faqs && data.faqs.length > 0 ? data.faqs : FALLBACK_EDITORIAL_FAQS;
    const sortedBase = base
      .filter((faq) => {
        const normQ = (faq.question || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        return !(normQ.includes('recomendados / opcionais') && normQ.includes('finalidade'));
      })
      .map((faq, idx) => ({
        faq,
        priority: getFaqDisplayPriority(faq.question),
        idx,
      }));

    const dynamicAnswerParts = [
      dict.dynamicOptionalsFaqIntro,
      ...optionalRecommendations.map((item) => `• ${item.name}: ${item.reason}`),
      dict.dynamicOptionalsFaqClosing,
    ];
    sortedBase.push({
      faq: {
        id: DYNAMIC_OPTIONALS_FAQ_ID,
        sort_order: 2,
        question: dict.dynamicOptionalsFaqQuestion,
        answer: dynamicAnswerParts.join('\n'),
      },
      priority: 1.5,
      idx: sortedBase.length,
    });

    return sortedBase
      .sort((a, b) => (a.priority !== b.priority ? a.priority - b.priority : a.idx - b.idx))
      .map((entry) => entry.faq);
  }, [
    data.faqs,
    optionalRecommendations,
    dict.dynamicOptionalsFaqQuestion,
    dict.dynamicOptionalsFaqIntro,
    dict.dynamicOptionalsFaqClosing,
  ]);
  const [openFaqId, setOpenFaqId] = useState<number | null>(
    () => orderedDisplayFaqs[0]?.id ?? FALLBACK_EDITORIAL_FAQS[0].id
  );
  const [faqSearchQuery, setFaqSearchQuery] = useState('');
  const [showAllFaqs, setShowAllFaqs] = useState(false);
  const faqButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | null>(() =>
    currentPath.replace(/\/+$/, '') === '/privacidade' ? 'privacy' : null
  );
  const [isScrolled, setIsScrolled] = useState(false);
  const railRef = useRef<HTMLDivElement | null>(null);
  const railRafRef = useRef<number | null>(null);
  const programmaticScrollRef = useRef<{ index: number; until: number } | null>(null);
  const pendingJumpModelIdRef = useRef<number | null>(null);
  const lastActiveModelIdRef = useRef<number | null>(null);
  const [shouldMountUnits, setShouldMountUnits] = useState(isEditMode);
  const [logoLoadFailed, setLogoLoadFailed] = useState(false);
  const [failedModelImageIds, setFailedModelImageIds] = useState<Record<number, string>>({});
  const [failedModel3dIds, setFailedModel3dIds] = useState<Record<number, string>>({});

  useEffect(() => {
    if (currentPath.replace(/\/+$/, '') === '/privacidade') {
      setLegalModal('privacy');
    }
  }, [currentPath]);

  const openPrivacyPolicyModal = useCallback(() => {
    setLegalModal('privacy');
    if (currentPath.replace(/\/+$/, '') !== '/privacidade') {
      onNavigate('/privacidade');
    }
  }, [currentPath, onNavigate]);

  const closeLegalModal = useCallback(() => {
    setLegalModal(null);
    if (currentPath.replace(/\/+$/, '') === '/privacidade') {
      onNavigate('/');
    }
  }, [currentPath, onNavigate]);

  useEffect(() => {
    if (isEditMode) {
      setShouldMountUnits(true);
    }
  }, [isEditMode]);

  useEffect(() => {
    if (shouldMountUnits) return;
    const el = document.getElementById('unidades');
    if (!el || typeof IntersectionObserver === 'undefined') {
      setShouldMountUnits(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldMountUnits(true);
          observer.disconnect();
        }
      },
      { rootMargin: '550px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [shouldMountUnits]);

  // Captura origem/UTM da sessão na entrada do visitante e dispara PageView unificado
  useEffect(() => {
    if (isEditMode || activeHtmlEditMode || isAdminLoggedIn || isAdminTelemetryBlocked()) return;
    ensureEarlyTrackingQueues(data.seo, data.tracking_config);
    const attr = captureSessionAttribution();
    const resolvedPath =
      currentPath || (typeof window !== 'undefined' ? window.location.pathname : '/') || '/';
    trackAllPixelsPageView(
      data.seo,
      {
        page_path: resolvedPath,
        page_title: typeof document !== 'undefined' ? document.title : '',
        utm_source: attr.utmSource,
        utm_medium: attr.utmMedium,
        utm_campaign: attr.utmCampaign,
        utm_content: attr.utmContent,
        traffic_channel: attr.channel,
        referrer:
          typeof document !== 'undefined' && document.referrer
            ? document.referrer
            : attr.referrerHost,
      },
      data.tracking_config
    );
    trackClickAnalyticsEvent({
      eventType: 'page_view',
      pagePath: resolvedPath,
    });
  }, [
    currentPath,
    data.seo,
    data.tracking_config,
    isEditMode,
    activeHtmlEditMode,
    isAdminLoggedIn,
  ]);

  // Pixels, Tags (GTM, GA4, Google Ads, Meta Pixel, TikTok Pixel): adiado até 1ª interação ou pós-carga para priorizar LCP mobile
  useEffect(() => {
    if (isEditMode || activeHtmlEditMode || isAdminLoggedIn || isAdminTelemetryBlocked()) return;
    let triggered = false;
    let timerId: number | null = null;
    const cleanupListeners = () => {
      window.removeEventListener('pointerdown', trigger);
      window.removeEventListener('keydown', trigger);
      window.removeEventListener('touchstart', trigger);
      window.removeEventListener('scroll', trigger);
    };
    const trigger = () => {
      if (triggered) return;
      triggered = true;
      cleanupListeners();
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      try {
        initAllTrackingPixels(data.seo, data.tracking_config);
      } catch {
        // Ignore tracking script errors so the public page never fails to render
      }
    };

    window.addEventListener('pointerdown', trigger, { passive: true, once: true });
    window.addEventListener('keydown', trigger, { passive: true, once: true });
    window.addEventListener('touchstart', trigger, { passive: true, once: true });
    window.addEventListener('scroll', trigger, { passive: true, once: true });
    timerId = window.setTimeout(trigger, 2600);

    return () => {
      cleanupListeners();
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [data.seo, data.tracking_config, isEditMode, activeHtmlEditMode, isAdminLoggedIn]);

  // Glassmorphism scroll shadow + scroll-spy batido via requestAnimationFrame (evita forced reflow)
  useEffect(() => {
    if (isEditMode) return;
    let rafId: number | null = null;

    const measureScroll = () => {
      rafId = null;
      const y = window.scrollY;
      setIsScrolled(y > 10);

      const unitsEl = document.getElementById('unidades');
      const faqEl = document.getElementById('perguntas-frequentes');
      const calcEl = document.getElementById('calculadora-revisoes');
      const unitsTop = unitsEl ? unitsEl.getBoundingClientRect().top : Infinity;
      const faqTop = faqEl ? faqEl.getBoundingClientRect().top : Infinity;
      const calcTop = calcEl ? calcEl.getBoundingClientRect().top : Infinity;

      if (unitsTop <= 190) {
        setActiveNav('unidades');
      } else if (faqTop <= 190 || heroTab === 'faq') {
        setActiveNav('faq');
      } else if (calcTop <= 190 || heroTab === 'calculadora') {
        setActiveNav('calculadora');
      } else {
        setActiveNav('revisoes');
      }
    };

    const handleScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(measureScroll);
    };

    measureScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener('scroll', handleScroll);
    };
  }, [isEditMode, heroTab]);

  // Visual Builder state + Undo/Redo stacks
  const allModelIds = useMemo(() => (data.models || []).map((m) => m.id), [data.models]);
  const buildInitialConfig = useCallback(() => {
    const localSaved = loadLocalVisualConfig();
    const serverSaved = data.visual_builder;
    return mergeWithDefaultVisualConfig(localSaved || serverSaved, allModelIds);
  }, [data.visual_builder, allModelIds]);

  const [vbConfig, setVbConfig] = useState<VisualBuilderConfig>(() => buildInitialConfig());
  const [undoStack, setUndoStack] = useState<VisualBuilderConfig[]>([]);
  const [redoStack, setRedoStack] = useState<VisualBuilderConfig[]>([]);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [savingVisual, setSavingVisual] = useState(false);
  const [visualToast, setVisualToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(
    null
  );

  // Visual Builder auto-save state (synced with Gestor preference)
  const [autoSaveEnabled, setAutoSaveEnabled] = useState<boolean>(() => getAutoSavePreference());
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    'idle'
  );
  const autoSaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (isEditMode) {
      setAutoSaveEnabled(getAutoSavePreference());
    }
  }, [isEditMode]);

  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, []);

  // Drag & Drop state for sections and model cards
  const [dragSectionIdx, setDragSectionIdx] = useState<number | null>(null);
  const [dragOverSectionTarget, setDragOverSectionTarget] = useState<{
    index: number;
    position: DropPosition;
  } | null>(null);
  const [dragModelId, setDragModelId] = useState<number | null>(null);
  const [dragOverModelId, setDragOverModelId] = useState<number | null>(null);

  // Modals for visual & HTML editor
  const [addBlockAfterIndex, setAddBlockAfterIndex] = useState<number | null>(null);
  const [isAddBlockOpen, setIsAddBlockOpen] = useState(false);
  const [imageModal, setImageModal] = useState<ActiveImageModalTarget | null>(null);
  const [htmlModalTarget, setHtmlModalTarget] = useState<HtmlModalTarget | null>(null);
  const [savingHtmlModal, setSavingHtmlModal] = useState(false);

  // Hero image drag / center / zoom state
  const [isRepositioningHero, setIsRepositioningHero] = useState(false);
  const [savingHeroPosition, setSavingHeroPosition] = useState(false);
  const [isDraggingHeroPhoto, setIsDraggingHeroPhoto] = useState(false);
  const heroPositionSnapshotRef = useRef<Required<HeroImagePosition> | null>(null);
  const heroDragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    width: number;
    height: number;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    originX: DEFAULT_HERO_IMAGE_POSITION.x,
    originY: DEFAULT_HERO_IMAGE_POSITION.y,
    width: 800,
    height: 360,
  });

  // Pending image syncs (applied cleanly on Save & Publish to SEO & Model tables)
  const [pendingLogoUrl, setPendingLogoUrl] = useState<string | undefined>(undefined);
  const [pendingFaviconUrl, setPendingFaviconUrl] = useState<string | undefined>(undefined);
  const [pendingModelImageById, setPendingModelImageById] = useState<Record<number, string>>({});

  // Re-sync default config when underlying data changes and there are no unsaved edits
  useEffect(() => {
    if (!hasUnsavedChanges) {
      setVbConfig(buildInitialConfig());
    }
  }, [buildInitialConfig, hasUnsavedChanges]);

  const showVisualToast = useCallback((type: 'success' | 'error', msg: string) => {
    setVisualToast({ type, msg });
    setTimeout(() => {
      setVisualToast((curr) => (curr?.msg === msg ? null : curr));
    }, 4000);
  }, []);

  const scheduleVisualAutoSave = useCallback(
    (nextConfig: VisualBuilderConfig) => {
      saveLocalVisualConfig(nextConfig);
      const shouldAutoSave = getAutoSavePreference();
      setAutoSaveEnabled(shouldAutoSave);
      if (!shouldAutoSave || !isAdminLoggedIn) return;

      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
      setAutoSaveStatus('saving');
      autoSaveTimerRef.current = window.setTimeout(async () => {
        try {
          const vbRes = await adminFetch('/api/admin/visual-builder', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(nextConfig),
          });
          if (!vbRes.ok) throw new Error('Falha no auto-save do layout');
          setAutoSaveStatus('saved');
          setHasUnsavedChanges(false);
          await onPublicDataChanged();
        } catch {
          setAutoSaveStatus('error');
        }
      }, 450);
    },
    [isAdminLoggedIn, onPublicDataChanged]
  );

  const commitVisualChange = useCallback(
    (updater: (prev: VisualBuilderConfig) => VisualBuilderConfig) => {
      setVbConfig((curr) => {
        const next = {
          ...updater(curr),
          sectionsVersion: CURRENT_SECTIONS_VERSION,
        };
        setUndoStack((u) => [...u.slice(-39), curr]);
        setRedoStack([]);
        setHasUnsavedChanges(true);
        scheduleVisualAutoSave(next);
        return next;
      });
    },
    [scheduleVisualAutoSave]
  );

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      setVbConfig((curr) => {
        setRedoStack((r) => [...r, curr]);
        return previous;
      });
      setHasUnsavedChanges(true);
      scheduleVisualAutoSave(previous);
      return prev.slice(0, -1);
    });
  }, [scheduleVisualAutoSave]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setVbConfig((curr) => {
        setUndoStack((u) => [...u, curr]);
        return next;
      });
      setHasUnsavedChanges(true);
      scheduleVisualAutoSave(next);
      return prev.slice(0, -1);
    });
  }, [scheduleVisualAutoSave]);

  // Keyboard shortcuts Ctrl+Z / Ctrl+Y in Visual Edit Mode
  useEffect(() => {
    if (!isEditMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      const isCtrl = e.ctrlKey || e.metaKey;
      if (!isCtrl) return;
      if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (
        e.key.toLowerCase() === 'y' ||
        (e.key.toLowerCase() === 'z' && e.shiftKey)
      ) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isEditMode, handleUndo, handleRedo]);

  const handleCommitText = useCallback(
    (key: string, entry: EditableTextEntry) => {
      commitVisualChange((prev) => ({
        ...prev,
        siteContent: {
          ...prev.siteContent,
          [key]: entry,
        },
      }));
    },
    [commitVisualChange]
  );

  const htmlTargetsMap = useMemo(() => {
    const list = buildHtmlEditableTargets({
      sections: vbConfig.sections,
      models: data.models || [],
      faqs: data.faqs || [],
      vbConfig,
    });
    return new Map(list.map((t) => [t.key, t]));
  }, [vbConfig, data.models, data.faqs]);

  const openHtmlModalForKey = useCallback(
    (key: string, fallbackInitial?: string) => {
      if (!isAdminLoggedIn) return;
      const meta = htmlTargetsMap.get(key);
      const currentOverride = vbConfig.htmlOverrides?.[key];
      const hasOverride = typeof currentOverride === 'string' && currentOverride.trim().length > 0;
      setHtmlModalTarget({
        key,
        label: meta?.label || key,
        categoryLabel: meta?.categoryLabel,
        description: meta?.description,
        initialHtml: hasOverride ? currentOverride! : fallbackInitial ?? meta?.defaultHtml ?? '',
        hasOverride,
      });
    },
    [isAdminLoggedIn, htmlTargetsMap, vbConfig.htmlOverrides]
  );

  const handleSaveHtmlOverride = useCallback(
    async (key: string, nextHtml: string) => {
      if (!isAdminLoggedIn) return;
      setSavingHtmlModal(true);
      try {
        const nextOverrides = { ...(vbConfig.htmlOverrides || {}) };
        if (nextHtml.trim()) {
          nextOverrides[key] = nextHtml;
        } else {
          delete nextOverrides[key];
        }
        const nextConfig: VisualBuilderConfig = {
          ...vbConfig,
          sectionsVersion: CURRENT_SECTIONS_VERSION,
          htmlOverrides: nextOverrides,
        };
        setVbConfig(nextConfig);
        saveLocalVisualConfig(nextConfig);
        const res = await adminFetch('/api/admin/visual-builder', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(nextConfig),
        });
        if (!res.ok) {
          throw new Error(`Erro HTTP ${res.status} ao salvar HTML.`);
        }
        await onPublicDataChanged();
        setHtmlModalTarget(null);
        showVisualToast('success', 'Código HTML salvo e aplicado na página!');
      } catch (e) {
        showVisualToast(
          'error',
          e instanceof Error
            ? `${e.message} (Salvo localmente no navegador.)`
            : 'Erro ao salvar HTML no servidor.'
        );
      } finally {
        setSavingHtmlModal(false);
      }
    },
    [isAdminLoggedIn, vbConfig, onPublicDataChanged, showVisualToast]
  );

  const handleResetHtmlOverride = useCallback(
    async (key: string) => {
      if (!isAdminLoggedIn) return;
      setSavingHtmlModal(true);
      try {
        const nextOverrides = { ...(vbConfig.htmlOverrides || {}) };
        delete nextOverrides[key];
        const nextConfig: VisualBuilderConfig = {
          ...vbConfig,
          sectionsVersion: CURRENT_SECTIONS_VERSION,
          htmlOverrides: nextOverrides,
        };
        setVbConfig(nextConfig);
        saveLocalVisualConfig(nextConfig);
        const res = await adminFetch('/api/admin/visual-builder', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(nextConfig),
        });
        if (!res.ok) {
          throw new Error(`Erro HTTP ${res.status} ao restaurar HTML padrão.`);
        }
        await onPublicDataChanged();
        setHtmlModalTarget(null);
        showVisualToast('success', 'Bloco restaurado para o conteúdo padrão original.');
      } catch (e) {
        showVisualToast(
          'error',
          e instanceof Error ? e.message : 'Erro ao restaurar bloco.'
        );
      } finally {
        setSavingHtmlModal(false);
      }
    },
    [isAdminLoggedIn, vbConfig, onPublicDataChanged, showVisualToast]
  );

  const handleRestoreDefault = async () => {
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    const resetCfg = createDefaultVisualConfig(allModelIds);
    setUndoStack((u) => [...u.slice(-39), vbConfig]);
    setRedoStack([]);
    setVbConfig(resetCfg);
    setPendingLogoUrl(undefined);
    setPendingFaviconUrl(undefined);
    setPendingModelImageById({});
    clearLocalVisualConfig();
    if (isAdminLoggedIn) {
      try {
        await adminFetch('/api/admin/visual-builder', { method: 'DELETE' });
        await onPublicDataChanged();
      } catch {
        // Ignore network error during reset
      }
    }
    setAutoSaveStatus('idle');
    setHasUnsavedChanges(false);
    showVisualToast('success', 'Layout e textos restaurados para o padrão original.');
  };

  const handleSaveAndPublish = async () => {
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    setSavingVisual(true);
    try {
      // 1. Always save locally in localStorage (+ memory fallback)
      saveLocalVisualConfig(vbConfig);

      // 2. Persist Visual Builder config on server if authenticated
      if (isAdminLoggedIn) {
        const vbRes = await adminFetch('/api/admin/visual-builder', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(vbConfig),
        });
        if (!vbRes.ok) throw new Error('Erro ao salvar layout visual.');

        // 3. Sync Logo & Favicon with SEO & Identidade tab
        if (pendingLogoUrl !== undefined || pendingFaviconUrl !== undefined) {
          const nextSeo = {
            ...data.seo,
            logo_url: pendingLogoUrl !== undefined ? pendingLogoUrl : data.seo.logo_url,
            favicon_url:
              pendingFaviconUrl !== undefined ? pendingFaviconUrl : data.seo.favicon_url,
          };
          const seoRes = await adminFetch('/api/admin/seo', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(nextSeo),
          });
          if (!seoRes.ok) throw new Error('Erro ao sincronizar logo/favicon com SEO.');
        }

        // 4. Sync Model photos with Modelos e fotos tab
        const modelIdsToSync = Object.keys(pendingModelImageById).map(Number);
        for (const modelId of modelIdsToSync) {
          const modelObj = data.models.find((m) => m.id === modelId);
          if (!modelObj) continue;
          await adminFetch(`/api/admin/models/${modelId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...modelObj,
              image_url: pendingModelImageById[modelId],
            }),
          });
        }
      }

      setPendingLogoUrl(undefined);
      setPendingFaviconUrl(undefined);
      setPendingModelImageById({});
      setHasUnsavedChanges(false);
      await onPublicDataChanged();
      showVisualToast('success', 'Alterações salvas e publicadas no site com sucesso!');
    } catch (e) {
      showVisualToast(
        'error',
        e instanceof Error ? e.message : 'Erro ao salvar e publicar.'
      );
    } finally {
      setSavingVisual(false);
    }
  };

  const handleRestoreDefaultOrder = () => {
    commitVisualChange((prev) => restoreDefaultSectionOrder(prev));
    showVisualToast('success', 'Ordem padrão dos blocos restaurada!');
  };

  const heroImagePos = useMemo(
    () => normalizeHeroImagePosition(vbConfig.heroImagePosition),
    [vbConfig.heroImagePosition]
  );

  const updateHeroImagePosition = useCallback(
    (updater: (curr: Required<HeroImagePosition>) => HeroImagePosition) => {
      setVbConfig((curr) => {
        const currentPos = normalizeHeroImagePosition(curr.heroImagePosition);
        const nextPos = normalizeHeroImagePosition(updater(currentPos));
        const nextConfig: VisualBuilderConfig = {
          ...curr,
          sectionsVersion: CURRENT_SECTIONS_VERSION,
          heroImagePosition: nextPos,
        };
        saveLocalVisualConfig(nextConfig);
        return nextConfig;
      });
      setHasUnsavedChanges(true);
    },
    []
  );

  const handleOpenHeroReposition = useCallback(() => {
    heroPositionSnapshotRef.current = normalizeHeroImagePosition(vbConfig.heroImagePosition);
    setIsRepositioningHero(true);
  }, [vbConfig.heroImagePosition]);

  const handleCancelHeroReposition = useCallback(() => {
    const snap = heroPositionSnapshotRef.current;
    if (snap) {
      setVbConfig((curr) => {
        const reverted: VisualBuilderConfig = {
          ...curr,
          sectionsVersion: CURRENT_SECTIONS_VERSION,
          heroImagePosition: snap,
        };
        saveLocalVisualConfig(reverted);
        return reverted;
      });
    }
    heroPositionSnapshotRef.current = null;
    setIsDraggingHeroPhoto(false);
    setIsRepositioningHero(false);
  }, []);

  const handleSaveHeroReposition = useCallback(async () => {
    const normalizedPos = normalizeHeroImagePosition(vbConfig.heroImagePosition);
    const nextConfig: VisualBuilderConfig = {
      ...vbConfig,
      sectionsVersion: CURRENT_SECTIONS_VERSION,
      heroImagePosition: normalizedPos,
    };
    setSavingHeroPosition(true);
    try {
      saveLocalVisualConfig(nextConfig);
      if (isAdminLoggedIn) {
        const res = await adminFetch('/api/admin/visual-builder', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(nextConfig),
        });
        if (!res.ok) {
          throw new Error(`Falha ao salvar posição da imagem (HTTP ${res.status}).`);
        }
        await onPublicDataChanged();
      }
      heroPositionSnapshotRef.current = null;
      setHasUnsavedChanges(false);
      setIsRepositioningHero(false);
      showVisualToast('success', 'Posição da foto da fachada salva!');
    } catch (e) {
      showVisualToast(
        'error',
        e instanceof Error ? e.message : 'Erro ao salvar posição da foto.'
      );
    } finally {
      setSavingHeroPosition(false);
    }
  }, [vbConfig, isAdminLoggedIn, onPublicDataChanged, showVisualToast]);

  const handleHeroPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isRepositioningHero) return;
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.preventDefault();
      e.stopPropagation();
      const rect = e.currentTarget.getBoundingClientRect();
      const currentPos = normalizeHeroImagePosition(vbConfig.heroImagePosition);
      heroDragRef.current = {
        active: true,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        originX: currentPos.x,
        originY: currentPos.y,
        width: Math.max(160, rect.width),
        height: Math.max(140, rect.height),
      };
      setIsDraggingHeroPhoto(true);
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    [isRepositioningHero, vbConfig.heroImagePosition]
  );

  const handleHeroPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = heroDragRef.current;
      if (!drag.active || drag.pointerId !== e.pointerId) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      const deltaPctX = (dx / (drag.width * 0.65)) * 100;
      const deltaPctY = (dy / (drag.height * 0.65)) * 100;
      updateHeroImagePosition((curr) => ({
        ...curr,
        x: drag.originX - deltaPctX,
        y: drag.originY - deltaPctY,
      }));
    },
    [updateHeroImagePosition]
  );

  const handleHeroPointerEnd = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const drag = heroDragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;
    heroDragRef.current.active = false;
    setIsDraggingHeroPhoto(false);
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }, []);

  // Section manipulation handlers
  const moveSection = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= vbConfig.sections.length || fromIndex === toIndex) return;
    commitVisualChange((prev) => {
      const copy = [...prev.sections];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);
      return { ...prev, sections: copy };
    });
  };

  const moveSectionByDrop = (
    fromIndex: number,
    targetIndex: number,
    position: DropPosition
  ) => {
    let insertAt = position === 'after' ? targetIndex + 1 : targetIndex;
    if (fromIndex < insertAt) {
      insertAt -= 1;
    }
    if (insertAt < 0 || insertAt >= vbConfig.sections.length || insertAt === fromIndex) return;
    moveSection(fromIndex, insertAt);
  };

  const toggleSectionVisibility = (blockId: string) => {
    commitVisualChange((prev) => ({
      ...prev,
      sections: prev.sections.map((s) =>
        s.id === blockId ? { ...s, visible: !s.visible } : s
      ),
    }));
  };

  const duplicateSection = (index: number) => {
    const source = vbConfig.sections[index];
    if (!source) return;
    const newId = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    let duplicated: PageSectionBlock;
    if (source.type === 'custom' && source.customData) {
      duplicated = {
        ...source,
        id: newId,
        label: `${source.label} (cópia)`,
        customData: { ...source.customData },
      };
    } else {
      // Create an independently editable custom copy representing the duplicated section
      const titleFallback =
        source.type === 'hero'
          ? vbConfig.siteContent.hero_title?.text || DEFAULT_SITE_CONTENT.hero_title
          : source.type === 'notice_box'
            ? 'Aviso Informativo (Cópia)'
            : source.type === 'faq_section'
              ? vbConfig.siteContent.faq_title?.text || DEFAULT_SITE_CONTENT.faq_title
              : source.label;
      const bodyFallback =
        source.type === 'hero'
          ? vbConfig.siteContent.hero_subtitle?.text || DEFAULT_SITE_CONTENT.hero_subtitle
          : source.type === 'notice_box'
            ? vbConfig.siteContent.notice_line_1?.text || DEFAULT_SITE_CONTENT.notice_line_1
            : 'Bloco duplicado. Clique em qualquer texto para personalizar livremente.';

      duplicated = {
        id: newId,
        type: 'custom',
        label: `${source.label} (cópia)`,
        visible: true,
        customData: {
          variant: source.type === 'notice_box' ? 'notice' : 'banner',
          badge: 'DESTAQUE RODALEVE',
          title: titleFallback,
          body: bodyFallback,
          theme: source.type === 'notice_box' ? 'gray' : 'light',
        },
      };
    }

    commitVisualChange((prev) => {
      const next = [...prev.sections];
      next.splice(index + 1, 0, duplicated);
      return { ...prev, sections: next };
    });
  };

  const deleteSection = (blockId: string) => {
    commitVisualChange((prev) => ({
      ...prev,
      sections: prev.sections.filter((s) => s.id !== blockId),
    }));
  };

  const handleInsertCustomBlock = (variant: CustomBlockVariant) => {
    const block = createCustomBlock(variant);
    commitVisualChange((prev) => {
      const next = [...prev.sections];
      if (addBlockAfterIndex !== null && addBlockAfterIndex >= 0) {
        next.splice(addBlockAfterIndex + 1, 0, block);
      } else {
        // Insert before footer by default
        const footerIdx = next.findIndex((s) => s.type === 'footer');
        if (footerIdx >= 0) next.splice(footerIdx, 0, block);
        else next.push(block);
      }
      return { ...prev, sections: next };
    });
    setAddBlockAfterIndex(null);
  };

  const updateCustomBlockData = (
    blockId: string,
    patch: Partial<NonNullable<PageSectionBlock['customData']>>
  ) => {
    commitVisualChange((prev) => ({
      ...prev,
      sections: prev.sections.map((s) =>
        s.id === blockId && s.customData
          ? { ...s, customData: { ...s.customData, ...patch } }
          : s
      ),
    }));
  };

  // Model card reordering & visibility in visual mode
  const moveModelCard = (modelId: number, delta: number) => {
    commitVisualChange((prev) => {
      const order = [...prev.modelOrder];
      const idx = order.indexOf(modelId);
      if (idx === -1) return prev;
      const target = idx + delta;
      if (target < 0 || target >= order.length) return prev;
      const [moved] = order.splice(idx, 1);
      order.splice(target, 0, moved);
      return { ...prev, modelOrder: order };
    });
  };

  const reorderModelCards = (sourceId: number, targetId: number) => {
    if (sourceId === targetId) return;
    commitVisualChange((prev) => {
      const order = [...prev.modelOrder];
      const from = order.indexOf(sourceId);
      const to = order.indexOf(targetId);
      if (from === -1 || to === -1) return prev;
      const [moved] = order.splice(from, 1);
      order.splice(to, 0, moved);
      return { ...prev, modelOrder: order };
    });
  };

  const toggleModelCardHidden = (modelId: number) => {
    commitVisualChange((prev) => {
      const hiddenSet = new Set(prev.hiddenModelIds);
      if (hiddenSet.has(modelId)) hiddenSet.delete(modelId);
      else hiddenSet.add(modelId);
      return { ...prev, hiddenModelIds: Array.from(hiddenSet) };
    });
  };

  const effectiveLogoUrl =
    pendingLogoUrl !== undefined
      ? pendingLogoUrl
      : vbConfig.imageOverrides?.['site_logo'] !== undefined
        ? vbConfig.imageOverrides['site_logo']
        : data.seo?.logo_url || '';

  useEffect(() => {
    setLogoLoadFailed(false);
  }, [effectiveLogoUrl]);

  const effectiveFaviconUrl =
    pendingFaviconUrl !== undefined
      ? pendingFaviconUrl
      : vbConfig.imageOverrides?.['site_favicon'] !== undefined
        ? vbConfig.imageOverrides['site_favicon']
        : data.seo?.favicon_url || '';

  const segmentNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const seg of data.segments || []) {
      map[seg.slug] = seg.name;
    }
    return map;
  }, [data.segments]);

  const partsMap = useMemo(() => {
    const map: Record<string, (typeof data.parts)[number]> = {};
    for (const part of data.parts || []) {
      map[part.code] = part;
    }
    return map;
  }, [data.parts]);

  const visibleRevisionTabs = useMemo(
    () =>
      (data.revision_tabs || [])
        .filter((t) => t.visible !== false)
        .sort(
          (a, b) =>
            (a.sort_order ?? a.revision_number) - (b.sort_order ?? b.revision_number)
        ),
    [data.revision_tabs]
  );

  useEffect(() => {
    if (visibleRevisionTabs.length === 0) return;
    if (!visibleRevisionTabs.some((t) => t.revision_number === selectedRevision)) {
      setSelectedRevision(visibleRevisionTabs[0].revision_number);
    }
  }, [visibleRevisionTabs, selectedRevision]);

  useEffect(() => {
    if (!isRevisionDropdownOpen && !isModelPickerOpen) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (
        isRevisionDropdownOpen &&
        revisionDropdownRef.current &&
        !revisionDropdownRef.current.contains(ev.target as Node)
      ) {
        setIsRevisionDropdownOpen(false);
      }
      if (
        isModelPickerOpen &&
        modelPickerRef.current &&
        !modelPickerRef.current.contains(ev.target as Node)
      ) {
        setIsModelPickerOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setIsRevisionDropdownOpen(false);
        setIsModelPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isRevisionDropdownOpen, isModelPickerOpen]);

  const activeRevisionIndex = useMemo(() => {
    const idx = visibleRevisionTabs.findIndex((t) => t.revision_number === selectedRevision);
    return idx >= 0 ? idx : 0;
  }, [visibleRevisionTabs, selectedRevision]);

  const activeRevisionObj = useMemo(
    () => visibleRevisionTabs[activeRevisionIndex] || visibleRevisionTabs[0],
    [visibleRevisionTabs, activeRevisionIndex]
  );

  const resolveModelRevisionValue = useCallback(
    (model: MotoModel, revNum: number): number => {
      const tmoMatch = (data.revision_tmo || []).find(
        (row) => row.model_id === model.id && row.revision_number === revNum
      );
      const summary = computeModelRevision(
        model.id,
        revNum,
        data.revision_parts || [],
        partsMap,
        model.labor_price,
        {
          oilLiters: model.oil_liters,
          oilSaleMode: model.oil_sale_mode,
          tmoHours: tmoMatch?.tmo_hours ?? null,
        }
      );
      return summary.totalWithOptionals || summary.totalWithoutOptionals;
    },
    [data.revision_parts, data.revision_tmo, partsMap]
  );

  const selectRevisionTab = useCallback(
    (tab: (typeof visibleRevisionTabs)[number]) => {
      setSelectedRevision(tab.revision_number);
      setIsRevisionDropdownOpen(false);
      if (isEditMode || activeHtmlEditMode || isAdminLoggedIn || isAdminTelemetryBlocked()) {
        return;
      }
      const activeModel =
        (data.models || []).find((m) => m.id === lastActiveModelIdRef.current) ||
        data.models?.[0];
      const activeValue = activeModel
        ? resolveModelRevisionValue(activeModel, tab.revision_number)
        : undefined;
      trackAllPixelsViewContent(
        data.seo,
        {
          content_name: activeModel ? `Honda ${activeModel.name}` : tab.label,
          content_category: tab.label,
          revision_label: tab.label,
          segment_name: activeModel
            ? segmentNameMap[activeModel.segment_slug] || 'Revisão Programada'
            : 'Revisão Programada',
          ...(activeModel ? { content_ids: [String(activeModel.id)] } : {}),
          ...(activeValue !== undefined ? { value: activeValue } : {}),
          revision_number: tab.revision_number,
        },
        data.tracking_config
      );
      trackClickAnalyticsEvent({
        eventType: 'model_view',
        modelId: activeModel?.id ?? null,
        modelName: activeModel ? `Honda ${activeModel.name}` : tab.label,
        revisionNumber: tab.revision_number,
      });
    },
    [
      data.seo,
      data.tracking_config,
      data.models,
      segmentNameMap,
      resolveModelRevisionValue,
      isEditMode,
      activeHtmlEditMode,
      isAdminLoggedIn,
    ]
  );

  const stepRevision = useCallback(
    (delta: -1 | 1) => {
      if (visibleRevisionTabs.length <= 1) return;
      const nextIdx =
        (activeRevisionIndex + delta + visibleRevisionTabs.length) % visibleRevisionTabs.length;
      const targetTab = visibleRevisionTabs[nextIdx];
      if (targetTab) {
        selectRevisionTab(targetTab);
      }
    },
    [visibleRevisionTabs, activeRevisionIndex, selectRevisionTab]
  );

  const revisionLabel = translateRevisionLabel(
    selectedRevision,
    activeRevisionObj?.label || `${selectedRevision}ª Revisão`,
    language
  );
  const revisionSubtitle = translateRevisionSubtitle(
    activeRevisionObj?.subtitle || '',
    language
  );

  const getLocalizedContent = useCallback(
    (key: string, fallbackPt?: string) => {
      const basePt = fallbackPt ?? DEFAULT_SITE_CONTENT[key] ?? '';
      const savedEntry = vbConfig.siteContent?.[key];
      if (language === 'pt') {
        return { defaultText: basePt, entry: savedEntry };
      }
      const translated = SITE_CONTENT_TRANSLATIONS[language]?.[key];
      if (!translated) {
        return { defaultText: basePt, entry: savedEntry };
      }
      const savedText = typeof savedEntry?.text === 'string' ? savedEntry.text : '';
      const matchesDefaultPt = !savedEntry || savedText.trim() === basePt.trim();
      return {
        defaultText: translated,
        entry: savedEntry
          ? {
              ...savedEntry,
              text: matchesDefaultPt ? translated : savedText,
            }
          : undefined,
      };
    },
    [language, vbConfig.siteContent]
  );

  const orderedModels = useMemo(() => {
    const posMap = new Map<number, number>();
    (vbConfig.modelOrder || []).forEach((id, idx) => posMap.set(id, idx));
    return [...(data.models || [])].sort((a, b) => {
      const pa = posMap.has(a.id) ? (posMap.get(a.id) as number) : 9999;
      const pb = posMap.has(b.id) ? (posMap.get(b.id) as number) : 9999;
      return pa - pb;
    });
  }, [data.models, vbConfig.modelOrder]);

  const computedModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const hiddenSet = new Set(vbConfig.hiddenModelIds || []);
    const tmoMap: Record<string, number> = {};
    for (const row of data.revision_tmo || []) {
      tmoMap[`${row.model_id}_${row.revision_number}`] = row.tmo_hours;
    }

    return orderedModels
      .map((model) => {
        const effectiveImage =
          pendingModelImageById[model.id] ??
          vbConfig.imageOverrides?.[`model_${model.id}`] ??
          model.image_url;
        const summary = computeModelRevision(
          model.id,
          selectedRevision,
          data.revision_parts || [],
          partsMap,
          model.labor_price,
          {
            oilLiters: model.oil_liters,
            oilSaleMode: model.oil_sale_mode,
            tmoHours: tmoMap[`${model.id}_${selectedRevision}`] ?? null,
          }
        );
        return {
          model: { ...model, image_url: effectiveImage },
          summary,
          isVisuallyHidden: hiddenSet.has(model.id),
        };
      })
      .filter(({ model, summary, isVisuallyHidden }) => {
        if (!isEditMode && isVisuallyHidden) return false;
        if (selectedSegment !== 'all' && model.segment_slug !== selectedSegment) {
          return false;
        }
        if (!q) return true;
        if ((model.name || '').toLowerCase().includes(q)) return true;
        return summary.items.some(
          ({ part }) =>
            (part.description || '').toLowerCase().includes(q) ||
            (part.code || '').toLowerCase().includes(q)
        );
      });
  }, [
    orderedModels,
    vbConfig.hiddenModelIds,
    vbConfig.imageOverrides,
    pendingModelImageById,
    selectedRevision,
    data.revision_parts,
    data.revision_tmo,
    partsMap,
    selectedSegment,
    searchQuery,
    isEditMode,
  ]);

  const primaryWhatsAppNumber = useMemo(
    () => getUnitWhatsAppNumber(data.seo?.units?.[0]),
    [data.seo?.units]
  );

  const quickJumpModels = useMemo(() => {
    const hiddenSet = new Set(vbConfig.hiddenModelIds);
    return orderedModels.filter((m) => isEditMode || !hiddenSet.has(m.id));
  }, [orderedModels, vbConfig.hiddenModelIds, isEditMode]);

  const smartDropdownModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return quickJumpModels;
    const computedIds = new Set(computedModels.map((item) => item.model.id));
    return quickJumpModels.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (segmentNameMap[m.segment_slug] || '').toLowerCase().includes(q) ||
        computedIds.has(m.id)
    );
  }, [quickJumpModels, searchQuery, computedModels, segmentNameMap]);

  const scrollToSection = useCallback((elementId: string) => {
    if (elementId === 'unidades') {
      setShouldMountUnits(true);
    }
    const el = document.getElementById(elementId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const handleJumpToOptionalsFaq = useCallback(() => {
    setFaqSearchQuery('');
    setShowAllFaqs(true);
    setOpenFaqId(DYNAMIC_OPTIONALS_FAQ_ID);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const triggerEl =
          document.getElementById(`faq-trigger-${DYNAMIC_OPTIONALS_FAQ_ID}`) ||
          document.getElementById('perguntas-frequentes');
        if (triggerEl) {
          const topTarget = Math.max(0, window.scrollY + triggerEl.getBoundingClientRect().top - 110);
          window.scrollTo({ top: topTarget, behavior: 'smooth' });
        }
      });
    });
  }, []);

  const safeCarouselIndex =
    computedModels.length > 0
      ? Math.max(0, Math.min(activeCarouselIndex, computedModels.length - 1))
      : 0;
  const activeCarouselModelId = computedModels[safeCarouselIndex]?.model.id ?? null;

  useEffect(() => {
    if (activeCarouselModelId !== null) {
      lastActiveModelIdRef.current = activeCarouselModelId;
    }
  }, [activeCarouselModelId]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) return;
    if (isEditMode || activeHtmlEditMode || isAdminLoggedIn || isAdminTelemetryBlocked()) return;
    const matchedEntry = computedModels[0];
    if (!matchedEntry) return;
    const timer = window.setTimeout(() => {
      const modelValue =
        matchedEntry.summary.totalWithOptionals || matchedEntry.summary.totalWithoutOptionals;
      trackAllPixelsViewContent(
        data.seo,
        {
          content_name: `Honda ${matchedEntry.model.name}`,
          content_category: revisionLabel,
          revision_label: revisionLabel,
          search_query: q,
          content_ids: [String(matchedEntry.model.id)],
          value: modelValue,
          revision_number: selectedRevision,
        },
        data.tracking_config
      );
      trackClickAnalyticsEvent({
        eventType: 'model_view',
        modelId: matchedEntry.model.id,
        modelName: `Honda ${matchedEntry.model.name}`,
        revisionNumber: selectedRevision,
      });
    }, 650);
    return () => window.clearTimeout(timer);
  }, [
    searchQuery,
    computedModels,
    revisionLabel,
    selectedRevision,
    data.seo,
    data.tracking_config,
    isEditMode,
    activeHtmlEditMode,
    isAdminLoggedIn,
  ]);

  const scrollCarouselToIndex = useCallback(
    (idx: number, behavior: ScrollBehavior = 'smooth') => {
      const maxIdx = Math.max(0, computedModels.length - 1);
      const clamped = Math.max(0, Math.min(idx, maxIdx));
      setActiveCarouselIndex(clamped);
      const el = railRef.current;
      if (!el) return;
      const width = el.clientWidth;
      if (width <= 0) return;
      programmaticScrollRef.current = {
        index: clamped,
        until: Date.now() + (behavior === 'smooth' ? 550 : 80),
      };
      el.scrollTo({ left: clamped * width, behavior });
    },
    [computedModels.length]
  );

  const stepCarouselBy = useCallback(
    (direction: -1 | 1) => {
      if (computedModels.length <= 1) return;
      const nextIdx = Math.max(0, Math.min(computedModels.length - 1, safeCarouselIndex + direction));
      const targetEntry = computedModels[nextIdx];
      const targetModel = targetEntry?.model;
      if (
        targetModel &&
        nextIdx !== safeCarouselIndex &&
        !isEditMode &&
        !activeHtmlEditMode &&
        !isAdminLoggedIn &&
        !isAdminTelemetryBlocked()
      ) {
        const modelValue =
          targetEntry.summary.totalWithOptionals || targetEntry.summary.totalWithoutOptionals;
        trackAllPixelsViewContent(
          data.seo,
          {
            content_name: `Honda ${targetModel.name}`,
            content_category: revisionLabel,
            revision_label: revisionLabel,
            segment_name: segmentNameMap[targetModel.segment_slug] || 'Honda',
            content_ids: [String(targetModel.id)],
            value: modelValue,
            revision_number: selectedRevision,
          },
          data.tracking_config
        );
        trackClickAnalyticsEvent({
          eventType: 'model_view',
          modelId: targetModel.id,
          modelName: `Honda ${targetModel.name}`,
          revisionNumber: selectedRevision,
        });
      }
      scrollCarouselToIndex(nextIdx, 'smooth');
    },
    [
      computedModels,
      safeCarouselIndex,
      scrollCarouselToIndex,
      isEditMode,
      activeHtmlEditMode,
      isAdminLoggedIn,
      selectedRevision,
      revisionLabel,
      data.seo,
      data.tracking_config,
      segmentNameMap,
    ]
  );

  const handleCarouselScroll = useCallback(() => {
    if (railRafRef.current !== null) return;
    railRafRef.current = window.requestAnimationFrame(() => {
      railRafRef.current = null;
      const el = railRef.current;
      if (!el || el.clientWidth <= 0 || computedModels.length === 0) return;
      const prog = programmaticScrollRef.current;
      if (prog && Date.now() < prog.until) {
        const targetLeft = prog.index * el.clientWidth;
        if (Math.abs(el.scrollLeft - targetLeft) > 4) {
          return;
        }
        programmaticScrollRef.current = null;
        return;
      }
      programmaticScrollRef.current = null;
      const nextIdx = Math.max(
        0,
        Math.min(computedModels.length - 1, Math.round(el.scrollLeft / el.clientWidth))
      );
      setActiveCarouselIndex((curr) => {
        if (curr !== nextIdx) {
          const swipedEntry = computedModels[nextIdx];
          const swipedModel = swipedEntry?.model;
          if (
            swipedModel &&
            !isEditMode &&
            !activeHtmlEditMode &&
            !isAdminLoggedIn &&
            !isAdminTelemetryBlocked()
          ) {
            const modelValue =
              swipedEntry.summary.totalWithOptionals || swipedEntry.summary.totalWithoutOptionals;
            trackAllPixelsViewContent(
              data.seo,
              {
                content_name: `Honda ${swipedModel.name}`,
                content_category: revisionLabel,
                revision_label: revisionLabel,
                segment_name: segmentNameMap[swipedModel.segment_slug] || 'Honda',
                content_ids: [String(swipedModel.id)],
                value: modelValue,
                revision_number: selectedRevision,
              },
              data.tracking_config
            );
            trackClickAnalyticsEvent({
              eventType: 'model_view',
              modelId: swipedModel.id,
              modelName: `Honda ${swipedModel.name}`,
              revisionNumber: selectedRevision,
            });
          }
        }
        return curr === nextIdx ? curr : nextIdx;
      });
    });
  }, [
    computedModels,
    isEditMode,
    activeHtmlEditMode,
    isAdminLoggedIn,
    selectedRevision,
    revisionLabel,
    data.seo,
    data.tracking_config,
    segmentNameMap,
  ]);

  useEffect(() => {
    const syncSlidePosition = () => {
      const el = railRef.current;
      if (!el || el.clientWidth <= 0) return;
      el.scrollTo({ left: safeCarouselIndex * el.clientWidth, behavior: 'auto' });
    };
    window.addEventListener('resize', syncSlidePosition, { passive: true });
    return () => {
      window.removeEventListener('resize', syncSlidePosition);
      if (railRafRef.current !== null) {
        window.cancelAnimationFrame(railRafRef.current);
        railRafRef.current = null;
      }
    };
  }, [safeCarouselIndex]);

  useEffect(() => {
    if (computedModels.length === 0) {
      if (activeCarouselIndex !== 0) setActiveCarouselIndex(0);
      return;
    }

    const pendingId = pendingJumpModelIdRef.current;
    if (pendingId !== null) {
      const targetIdx = computedModels.findIndex((item) => item.model.id === pendingId);
      if (targetIdx >= 0) {
        pendingJumpModelIdRef.current = null;
        window.requestAnimationFrame(() => {
          scrollCarouselToIndex(targetIdx, 'smooth');
          const catalogEl = document.getElementById('catalogo-revisoes-card');
          if (catalogEl) {
            const rect = catalogEl.getBoundingClientRect();
            if (rect.top < 88 || rect.bottom > window.innerHeight) {
              const topTarget = Math.max(0, window.scrollY + rect.top - 108);
              window.scrollTo({ top: topTarget, behavior: 'smooth' });
            }
          }
        });
        return;
      }
    }

    if (activeCarouselIndex >= computedModels.length) {
      scrollCarouselToIndex(0, 'auto');
      return;
    }

    const prevId = lastActiveModelIdRef.current;
    if (prevId !== null && computedModels[activeCarouselIndex]?.model.id !== prevId) {
      const preservedIdx = computedModels.findIndex((item) => item.model.id === prevId);
      if (preservedIdx >= 0) {
        scrollCarouselToIndex(preservedIdx, 'auto');
      } else {
        scrollCarouselToIndex(0, 'auto');
      }
    }
  }, [computedModels, activeCarouselIndex, scrollCarouselToIndex]);

  const handleQuickSelectModel = useCallback(
    (modelIdStr: string) => {
      const id = Number(modelIdStr);
      if (!id) return;
      const matchedModel = orderedModels.find((m) => m.id === id);
      if (
        matchedModel &&
        !isEditMode &&
        !activeHtmlEditMode &&
        !isAdminLoggedIn &&
        !isAdminTelemetryBlocked()
      ) {
        const modelValue = resolveModelRevisionValue(matchedModel, selectedRevision);
        trackAllPixelsViewContent(
          data.seo,
          {
            content_name: `Honda ${matchedModel.name}`,
            content_category: revisionLabel,
            revision_label: revisionLabel,
            segment_name: segmentNameMap[matchedModel.segment_slug] || 'Honda',
            content_ids: [String(matchedModel.id)],
            value: modelValue,
            revision_number: selectedRevision,
          },
          data.tracking_config
        );
        trackClickAnalyticsEvent({
          eventType: 'model_view',
          modelId: matchedModel.id,
          modelName: `Honda ${matchedModel.name}`,
          revisionNumber: selectedRevision,
        });
      }
      pendingJumpModelIdRef.current = id;
      setHeroTab('tabela');
      setSearchQuery('');
      setSelectedSegment('all');
      setHighlightedModelId(id);

      const directIdx = computedModels.findIndex((item) => item.model.id === id);
      if (directIdx >= 0) {
        pendingJumpModelIdRef.current = null;
        window.requestAnimationFrame(() => {
          scrollCarouselToIndex(directIdx, 'smooth');
          const catalogEl = document.getElementById('catalogo-revisoes-card');
          if (catalogEl) {
            const rect = catalogEl.getBoundingClientRect();
            if (rect.top < 88 || rect.bottom > window.innerHeight) {
              const topTarget = Math.max(0, window.scrollY + rect.top - 108);
              window.scrollTo({ top: topTarget, behavior: 'smooth' });
            }
          }
        });
      }

      window.setTimeout(() => {
        setHighlightedModelId((curr) => (curr === id ? null : curr));
      }, 2400);
    },
    [
      orderedModels,
      computedModels,
      data.seo,
      data.tracking_config,
      segmentNameMap,
      resolveModelRevisionValue,
      scrollCarouselToIndex,
      isEditMode,
      activeHtmlEditMode,
      isAdminLoggedIn,
      selectedRevision,
      revisionLabel,
    ]
  );

  const handleNavClick = (target: 'revisoes' | 'calculadora' | 'faq' | 'unidades') => {
    setActiveNav(target);
    if (target === 'revisoes') {
      setHeroTab('tabela');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (target === 'calculadora') {
      setHeroTab('calculadora');
      setTimeout(() => scrollToSection('calculadora-revisoes'), 40);
    } else if (target === 'faq') {
      setHeroTab('tabela');
      setTimeout(() => scrollToSection('perguntas-frequentes'), 40);
    } else if (target === 'unidades') {
      if (!isEditMode && !activeHtmlEditMode && !isAdminLoggedIn && !isAdminTelemetryBlocked()) {
        const activeEntry = computedModels[safeCarouselIndex] ?? null;
        const activeValue = activeEntry
          ? activeEntry.summary.totalWithOptionals || activeEntry.summary.totalWithoutOptionals
          : undefined;
        trackAllPixelsLeadContact(
          data.seo,
          {
            content_name: activeEntry
              ? `Honda ${activeEntry.model.name}`
              : 'Menu: Unidades e Como Chegar',
            content_category: 'Unidades',
            model_name: activeEntry ? `Honda ${activeEntry.model.name}` : 'Geral',
            revision: revisionLabel,
            revision_number: selectedRevision,
            unit_name: data.seo?.units?.[0]?.name || 'Unidades Rodaleve',
            ...(activeValue !== undefined ? { value: activeValue } : {}),
            event_category: 'Como Chegar',
          },
          data.tracking_config
        );
        trackClickAnalyticsEvent({
          eventType: 'units_click',
          modelId: activeEntry?.model.id ?? null,
          modelName: activeEntry ? `Honda ${activeEntry.model.name}` : 'Menu: Unidades',
          revisionNumber: selectedRevision,
        });
      }
      scrollToSection('unidades');
    }
  };

  const handleFaqKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>, index: number, total: number) => {
      const targetEl = e.target as HTMLElement | null;
      if (
        targetEl &&
        (targetEl.tagName === 'INPUT' ||
          targetEl.tagName === 'TEXTAREA' ||
          targetEl.isContentEditable)
      ) {
        return;
      }
      if (total <= 0) return;

      let nextIndex: number | null = null;
      if (e.key === 'ArrowDown') {
        nextIndex = (index + 1) % total;
      } else if (e.key === 'ArrowUp') {
        nextIndex = (index - 1 + total) % total;
      } else if (e.key === 'Home') {
        nextIndex = 0;
      } else if (e.key === 'End') {
        nextIndex = total - 1;
      }

      if (nextIndex !== null) {
        e.preventDefault();
        faqButtonRefs.current[nextIndex]?.focus();
      }
    },
    []
  );

  const renderSectionContent = (block: PageSectionBlock) => {
    switch (block.type) {
      case 'hero': {
        const heroEyebrow = getLocalizedContent('hero_eyebrow');
        const heroTitle = getLocalizedContent('hero_title');
        const heroSubtitle = getLocalizedContent('hero_subtitle');
        const heroTabTable = getLocalizedContent('hero_tab_table');
        const heroTabCalculator = getLocalizedContent('hero_tab_calculator');
        const heroTabFaq = getLocalizedContent('hero_tab_faq');
        const canAdjustHeroPhoto = isAdminLoggedIn || isEditMode;
        const heroImgStyle: React.CSSProperties = {
          objectPosition: `${heroImagePos.x}% ${heroImagePos.y}%`,
          ...(heroImagePos.zoom !== 100
            ? {
                transform: `scale(${heroImagePos.zoom / 100})`,
                transformOrigin: `${heroImagePos.x}% ${heroImagePos.y}%`,
              }
            : {}),
        };

        return (
          <section
            id="hero-tabs"
            className="relative w-full overflow-hidden border-b border-border bg-[#f8f7f4] pt-8 pb-0 md:py-14 lg:py-16 dark:bg-[#0F1115]"
          >
            {/* Desktop/Tablet: Fachada real Honda Rodaleve posicionada do centro para a direita */}
            <div
              onPointerDown={handleHeroPointerDown}
              onPointerMove={handleHeroPointerMove}
              onPointerUp={handleHeroPointerEnd}
              onPointerCancel={handleHeroPointerEnd}
              className={`absolute inset-y-0 right-0 left-[26%] hidden overflow-hidden md:block lg:left-[28%] ${
                isRepositioningHero
                  ? `z-20 touch-none select-none border-2 border-dashed border-brand/80 ${
                      isDraggingHeroPhoto ? 'cursor-grabbing' : 'cursor-grab'
                    }`
                  : 'pointer-events-none'
              }`}
            >
              <img
                src="/assets/aistudio/WhatsApp_Image_2026-12-03_at_11.54.27_df3bc791.jpeg"
                alt="Fachada da concessionária autorizada Rodaleve Honda — oficina de revisão programada para motos em Vitória da Conquista e Guanambi"
                loading="eager"
                decoding="async"
                fetchPriority="high"
                draggable={false}
                referrerPolicy="no-referrer"
                style={heroImgStyle}
                className="h-full w-full select-none object-cover"
              />
              {isRepositioningHero && (
                <div className="pointer-events-none absolute top-3 right-3 rounded-lg bg-[#111827]/80 px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm backdrop-blur">
                  Arraste para cima, baixo ou lados · {heroImagePos.x}% × {heroImagePos.y}%
                </div>
              )}
            </div>

            {/* Degradê horizontal suave da esquerda para o centro para manter leitura limpa dos textos e botões */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 hidden bg-[linear-gradient(90deg,#f8f7f4_0%,#f8f7f4_32%,rgba(248,247,244,0.75)_45%,rgba(248,247,244,0)_60%)] md:block dark:bg-[linear-gradient(90deg,#0f1115_0%,#0f1115_32%,rgba(15,17,21,0.75)_45%,rgba(15,17,21,0)_60%)] ${
                isRepositioningHero ? 'z-20 opacity-85' : ''
              }`}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 hidden h-8 bg-gradient-to-t from-[#f8f7f4]/40 to-transparent md:block dark:from-[#0F1115]/45"
            />

            {/* Coluna de conteúdo à esquerda */}
            <div
              className={`relative mx-auto w-full max-w-7xl px-4 pb-6 sm:px-6 md:pb-0 lg:px-8 ${
                isRepositioningHero ? 'pointer-events-none z-10' : 'z-10'
              }`}
            >
              <div className="max-w-xl md:max-w-[560px]">
                <EditableText
                  as="p"
                  textKey="hero_eyebrow"
                  defaultText={heroEyebrow.defaultText}
                  entry={heroEyebrow.entry}
                  isEditMode={isEditMode}
                  onCommit={handleCommitText}
                  className="text-xs font-bold uppercase tracking-widest text-brand-text"
                />
                <EditableText
                  as="h1"
                  textKey="hero_title"
                  defaultText={heroTitle.defaultText}
                  entry={heroTitle.entry}
                  isEditMode={isEditMode}
                  onCommit={handleCommitText}
                  className="mt-2 block text-balance font-display text-3xl font-extrabold tracking-tight text-ink sm:text-4xl lg:text-[48px] lg:leading-[1.08]"
                />
                <EditableText
                  as="p"
                  textKey="hero_subtitle"
                  defaultText={heroSubtitle.defaultText}
                  entry={heroSubtitle.entry}
                  isEditMode={isEditMode}
                  onCommit={handleCommitText}
                  className="mt-3 block max-w-lg text-base font-medium text-ink/85"
                />

                {/* Botões horizontais translúcidos logo abaixo do texto na coluna esquerda */}
                <div className="mt-6 flex max-w-full flex-wrap items-center gap-2 pb-1 sm:flex-nowrap sm:gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setHeroTab('tabela');
                      setActiveNav('revisoes');
                    }}
                    className={`inline-flex shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full border px-3.5 py-2 text-xs font-semibold backdrop-blur-[8px] transition-all duration-150 sm:px-4 sm:py-2 sm:text-[13px] ${
                      heroTab === 'tabela'
                        ? 'border-[#C8102E]/40 bg-[#C8102E]/16 text-[#9E0B23] shadow-xs dark:border-[#FF6B81]/50 dark:bg-[#C8102E]/30 dark:text-[#FFE4E8]'
                        : 'border-white/65 bg-white/45 text-ink hover:border-white/85 hover:bg-white/65 dark:border-white/20 dark:bg-[#171A21]/55 dark:text-ink dark:hover:bg-[#171A21]/75'
                    }`}
                  >
                    <EditableText
                      textKey="hero_tab_table"
                      defaultText={heroTabTable.defaultText}
                      entry={heroTabTable.entry}
                      isEditMode={isEditMode}
                      onCommit={handleCommitText}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHeroTab('calculadora');
                      setActiveNav('calculadora');
                    }}
                    className={`inline-flex shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full border px-3.5 py-2 text-xs font-semibold backdrop-blur-[8px] transition-all duration-150 sm:px-4 sm:py-2 sm:text-[13px] ${
                      heroTab === 'calculadora'
                        ? 'border-[#C8102E]/40 bg-[#C8102E]/16 text-[#9E0B23] shadow-xs dark:border-[#FF6B81]/50 dark:bg-[#C8102E]/30 dark:text-[#FFE4E8]'
                        : 'border-white/65 bg-white/45 text-ink hover:border-white/85 hover:bg-white/65 dark:border-white/20 dark:bg-[#171A21]/55 dark:text-ink dark:hover:bg-[#171A21]/75'
                    }`}
                  >
                    <EditableText
                      textKey="hero_tab_calculator"
                      defaultText={heroTabCalculator.defaultText}
                      entry={heroTabCalculator.entry}
                      isEditMode={isEditMode}
                      onCommit={handleCommitText}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHeroTab('faq');
                      setActiveNav('faq');
                    }}
                    className={`inline-flex shrink-0 cursor-pointer items-center whitespace-nowrap rounded-full border px-3.5 py-2 text-xs font-semibold backdrop-blur-[8px] transition-all duration-150 sm:px-4 sm:py-2 sm:text-[13px] ${
                      heroTab === 'faq'
                        ? 'border-[#C8102E]/40 bg-[#C8102E]/16 text-[#9E0B23] shadow-xs dark:border-[#FF6B81]/50 dark:bg-[#C8102E]/30 dark:text-[#FFE4E8]'
                        : 'border-white/65 bg-white/45 text-ink hover:border-white/85 hover:bg-white/65 dark:border-white/20 dark:bg-[#171A21]/55 dark:text-ink dark:hover:bg-[#171A21]/75'
                    }`}
                  >
                    <EditableText
                      textKey="hero_tab_faq"
                      defaultText={heroTabFaq.defaultText}
                      entry={heroTabFaq.entry}
                      isEditMode={isEditMode}
                      onCommit={handleCommitText}
                    />
                  </button>
                </div>
              </div>
            </div>

            {/* Mobile: Fachada da loja empilhada logo abaixo dos textos e botões com transição suave */}
            <div
              onPointerDown={handleHeroPointerDown}
              onPointerMove={handleHeroPointerMove}
              onPointerUp={handleHeroPointerEnd}
              onPointerCancel={handleHeroPointerEnd}
              className={`relative h-56 w-full overflow-hidden sm:h-72 md:hidden ${
                isRepositioningHero
                  ? `touch-none select-none border-2 border-dashed border-brand/80 ${
                      isDraggingHeroPhoto ? 'cursor-grabbing' : 'cursor-grab'
                    }`
                  : ''
              }`}
            >
              <img
                src="/assets/aistudio/WhatsApp_Image_2026-12-03_at_11.54.27_df3bc791.jpeg"
                alt="Fachada da concessionária autorizada Rodaleve Honda — oficina de revisão programada para motos em Vitória da Conquista e Guanambi"
                loading="eager"
                decoding="async"
                draggable={false}
                referrerPolicy="no-referrer"
                style={heroImgStyle}
                className="h-full w-full select-none object-cover"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-[#f8f7f4] via-[#f8f7f4]/40 to-transparent dark:from-[#0F1115] dark:via-[#0F1115]/40"
              />
            </div>

            {/* Controles de enquadramento da foto (visível apenas para admin/editor) */}
            {canAdjustHeroPhoto && !isRepositioningHero && (
              <button
                type="button"
                onClick={handleOpenHeroReposition}
                title="Arrastar, centralizar e ajustar enquadramento da foto da fachada"
                className="absolute right-3 bottom-3 z-20 inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/60 bg-[#111827]/75 px-3 py-1.5 text-xs font-semibold text-white shadow-md backdrop-blur-md transition hover:bg-[#111827]/95"
              >
                <Move className="h-3.5 w-3.5" />
                <span>Ajustar foto</span>
              </button>
            )}

            {canAdjustHeroPhoto && isRepositioningHero && (
              <div className="absolute right-3 bottom-3 left-3 z-30 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/20 bg-[#111827]/92 px-3 py-2 text-xs text-white shadow-2xl backdrop-blur-md md:left-auto">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      updateHeroImagePosition((curr) => ({ ...curr, x: 50, y: 50 }))
                    }
                    title="Centralizar foto horizontal e verticalmente"
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 font-semibold text-white transition hover:bg-white/20"
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                    <span>Centralizar</span>
                  </button>

                  <div className="inline-flex items-center gap-0.5 rounded-lg border border-white/15 bg-white/5 p-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateHeroImagePosition((curr) => ({ ...curr, y: curr.y - 6 }))
                      }
                      title="Mover foto para baixo (mostrar mais acima)"
                      aria-label="Mover enquadramento para cima"
                      className="cursor-pointer rounded p-1 text-white/90 transition hover:bg-white/15"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateHeroImagePosition((curr) => ({ ...curr, y: curr.y + 6 }))
                      }
                      title="Mover foto para cima (mostrar mais abaixo)"
                      aria-label="Mover enquadramento para baixo"
                      className="cursor-pointer rounded p-1 text-white/90 transition hover:bg-white/15"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateHeroImagePosition((curr) => ({ ...curr, x: curr.x - 6 }))
                      }
                      title="Mover foto para direita"
                      aria-label="Mover enquadramento para esquerda"
                      className="cursor-pointer rounded p-1 text-white/90 transition hover:bg-white/15"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateHeroImagePosition((curr) => ({ ...curr, x: curr.x + 6 }))
                      }
                      title="Mover foto para esquerda"
                      aria-label="Mover enquadramento para direita"
                      className="cursor-pointer rounded p-1 text-white/90 transition hover:bg-white/15"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 py-1">
                    <button
                      type="button"
                      onClick={() =>
                        updateHeroImagePosition((curr) => ({ ...curr, zoom: curr.zoom - 5 }))
                      }
                      title="Reduzir zoom"
                      aria-label="Reduzir zoom"
                      className="cursor-pointer rounded p-0.5 text-white/80 hover:text-white"
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <input
                      type="range"
                      min={100}
                      max={160}
                      step={2}
                      value={heroImagePos.zoom}
                      aria-label="Zoom da imagem do topo"
                      onChange={(e) =>
                        updateHeroImagePosition((curr) => ({
                          ...curr,
                          zoom: Number(e.target.value),
                        }))
                      }
                      className="w-16 accent-[#C8102E] cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateHeroImagePosition((curr) => ({ ...curr, zoom: curr.zoom + 5 }))
                      }
                      title="Aumentar zoom"
                      aria-label="Aumentar zoom"
                      className="cursor-pointer rounded p-0.5 text-white/80 hover:text-white"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                    </button>
                    <span className="ml-0.5 text-[11px] tabular-nums text-white/75">
                      {heroImagePos.zoom}%
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      updateHeroImagePosition(() => ({ ...DEFAULT_HERO_IMAGE_POSITION }))
                    }
                    title="Restaurar enquadramento padrão à direita"
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2 py-1.5 text-[11px] font-semibold text-white/85 transition hover:bg-white/15"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Padrão</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingHeroPosition}
                    onClick={handleCancelHeroReposition}
                    className="cursor-pointer rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-white/85 transition hover:bg-white/15 disabled:opacity-50"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={savingHeroPosition}
                    onClick={() => void handleSaveHeroReposition()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#C8102E] px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-[#A50D25] disabled:opacity-60"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>{savingHeroPosition ? 'Salvando...' : 'Salvar'}</span>
                  </button>
                </div>
              </div>
            )}
          </section>
        );
      }

      case 'revisions_selector': {
        if (!isEditMode) return null;
        return (
          <section className="w-full bg-surface">
            <div className="mx-auto w-full max-w-7xl px-4 py-2 sm:px-6 lg:px-8">
              <p className="rounded-xl border border-dashed border-border bg-card/70 px-3.5 py-2 text-xs text-ink-muted">
                O seletor compacto de revisões (▲ / ▼) agora está integrado diretamente no cabeçalho do carrossel de modelos logo abaixo.
              </p>
            </div>
          </section>
        );
      }

      case 'notice_box': {
        if (heroTab !== 'tabela' && !isEditMode) return null;
        const noticeSectionHtml = vbConfig.htmlOverrides?.['section_html_notice_box']?.trim();
        const noticeLine1 = getLocalizedContent('notice_line_1');
        const noticeLine2 = getLocalizedContent('notice_line_2');
        return (
          <section className="w-full bg-transparent">
            <div className="mx-auto w-full max-w-7xl px-4 pt-3 pb-1 sm:px-6 lg:px-8">
              <div
                onClick={
                  activeHtmlEditMode
                    ? () =>
                        openHtmlModalForKey(
                          'section_html_notice_box',
                          noticeSectionHtml || buildNoticeBoxDefaultHtml(vbConfig)
                        )
                    : undefined
                }
                className={`glass-soft relative rounded-xl border px-3.5 py-2 ${
                  activeHtmlEditMode
                    ? 'cursor-pointer border-dashed border-brand/60 hover:border-brand hover:bg-brand-soft/25'
                    : ''
                }`}
              >
                {noticeSectionHtml ? (
                  <SafeHtml
                    html={noticeSectionHtml}
                    className="space-y-1 text-xs leading-snug text-ink-muted [&_a]:text-brand-text [&_a]:underline [&_strong]:font-bold [&_strong]:text-ink"
                  />
                ) : (
                  <div className="flex flex-col gap-1.5 md:flex-row md:items-center md:gap-0 md:divide-x md:divide-border">
                    <div className="flex min-w-0 flex-1 items-center gap-2 md:pr-4">
                      <ShieldCheck className="h-4 w-4 shrink-0 text-brand-text" />
                      <EditableText
                        as="p"
                        textKey="notice_line_1"
                        defaultText={noticeLine1.defaultText}
                        entry={noticeLine1.entry}
                        isEditMode={isEditMode}
                        onCommit={handleCommitText}
                        className="text-xs font-medium leading-snug text-ink"
                      />
                    </div>

                    <div className="flex min-w-0 flex-1 items-center gap-2 md:pl-4">
                      <Wrench className="h-4 w-4 shrink-0 text-brand-text" />
                      <EditableText
                        as="p"
                        textKey="notice_line_2"
                        defaultText={noticeLine2.defaultText}
                        entry={noticeLine2.entry}
                        isEditMode={isEditMode}
                        onCommit={handleCommitText}
                        className="text-xs leading-snug text-ink-muted"
                      />
                    </div>
                  </div>
                )}
                {activeHtmlEditMode && (
                  <div className="mt-1.5 flex justify-end">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openHtmlModalForKey(
                          'section_html_notice_box',
                          noticeSectionHtml || buildNoticeBoxDefaultHtml(vbConfig)
                        );
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-brand px-2.5 py-1 text-[10px] font-bold text-on-brand shadow-xs hover:bg-brand-hover"
                    >
                      <Code2 className="h-3 w-3" />
                      HTML do Aviso
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>
        );
      }

      case 'filters_catalog': {
        if (heroTab !== 'tabela' && !isEditMode) return null;
        const visibleModels = computedModels;
        const totalModels = visibleModels.length;
        const isFreeLabor = isFreeLaborRevision(selectedRevision);
        const laborBadgeText = getLaborBadgeText(selectedRevision, language);
        const laborTexts = LABOR_POLICY_TEXTS[language] || LABOR_POLICY_TEXTS.pt;
        const activeModelEntry = visibleModels[safeCarouselIndex] ?? null;

        const filterAllContent = getLocalizedContent('filter_all_label');
        const promptAbove = getLocalizedContent('revisions_prompt_above');
        const promptBelow = getLocalizedContent('revisions_prompt_below');

        const activeSavedTabLabel = activeRevisionObj
          ? vbConfig.siteContent[`rev_tab_label_${activeRevisionObj.revision_number}`]
          : undefined;
        const activeSavedTabSub = activeRevisionObj
          ? vbConfig.siteContent[`rev_tab_sub_${activeRevisionObj.revision_number}`]
          : undefined;
        const activeLabelEntry =
          activeRevisionObj &&
          (language === 'pt'
            ? activeSavedTabLabel
            : activeSavedTabLabel &&
                activeSavedTabLabel.text.trim() !== activeRevisionObj.label.trim()
              ? activeSavedTabLabel
              : undefined);
        const activeSubEntry =
          activeRevisionObj &&
          (language === 'pt'
            ? activeSavedTabSub
            : activeSavedTabSub &&
                activeSavedTabSub.text.trim() !== activeRevisionObj.subtitle.trim()
              ? activeSavedTabSub
              : undefined);

        const canPrevModel = safeCarouselIndex > 0;
        const canNextModel = safeCarouselIndex < totalModels - 1;

        const maxVisibleDots = 7;
        let dotStart = 0;
        if (totalModels > maxVisibleDots) {
          dotStart = Math.max(
            0,
            Math.min(safeCarouselIndex - Math.floor(maxVisibleDots / 2), totalModels - maxVisibleDots)
          );
        }
        const dotIndices = Array.from(
          { length: Math.min(totalModels, maxVisibleDots) },
          (_, i) => dotStart + i
        );

        return (
          <section id="catalogo-revisoes-card" className="w-full scroll-mt-24 bg-transparent">
            <main className="mx-auto w-full max-w-7xl px-4 pt-2.5 pb-5 sm:px-6 sm:pb-7 lg:px-8">
              {/* Barra integrada: Seletor de Revisão (▲ / ▼) + Seletor Inteligente Unificado + Atalhos + Segmentos */}
              <div className="glass-card relative z-30 rounded-2xl border p-3">
                <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:gap-2.5">
                  {/* Seletor compacto de Revisão Desejada com setas ▲ e ▼ */}
                  {visibleRevisionTabs.length > 0 && (
                    <div
                      ref={revisionDropdownRef}
                      className="relative flex w-full shrink-0 flex-col sm:flex-row sm:items-center sm:gap-2 lg:w-auto"
                    >
                      <EditableText
                        as="span"
                        textKey="revisions_prompt_above"
                        defaultText={promptAbove.defaultText}
                        entry={promptAbove.entry}
                        isEditMode={isEditMode}
                        onCommit={handleCommitText}
                        className="mb-1 block shrink-0 text-[11px] font-bold uppercase tracking-wider text-brand-text sm:mb-0"
                      />

                      <div className="flex items-stretch overflow-hidden rounded-xl border border-brand/35 bg-brand-soft/45 shadow-2xs">
                        <button
                          type="button"
                          onClick={() => {
                            if (visibleRevisionTabs.length > 1) {
                              setIsRevisionDropdownOpen((open) => !open);
                              setIsModelPickerOpen(false);
                            }
                          }}
                          aria-expanded={visibleRevisionTabs.length > 1 ? isRevisionDropdownOpen : undefined}
                          aria-haspopup={visibleRevisionTabs.length > 1 ? 'listbox' : undefined}
                          aria-label={dict.selectRevisionAria}
                          className={`flex min-w-0 flex-1 items-center justify-between gap-2.5 px-3 py-1.5 text-left transition-colors ${
                            visibleRevisionTabs.length > 1
                              ? 'cursor-pointer hover:bg-brand-soft/75'
                              : 'cursor-default'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-xs font-extrabold text-ink sm:text-[13px]">
                              <EditableText
                                textKey={`rev_tab_label_${selectedRevision}`}
                                defaultText={revisionLabel}
                                entry={activeLabelEntry}
                                isEditMode={isEditMode}
                                onCommit={handleCommitText}
                                className="whitespace-nowrap font-display text-brand-text"
                              />
                              {revisionSubtitle && (
                                <>
                                  <span aria-hidden="true" className="text-ink-muted">
                                    —
                                  </span>
                                  <EditableText
                                    textKey={`rev_tab_sub_${selectedRevision}`}
                                    defaultText={revisionSubtitle}
                                    entry={activeSubEntry}
                                    isEditMode={isEditMode}
                                    onCommit={handleCommitText}
                                    className="truncate text-[11px] font-semibold text-ink/80 sm:text-xs"
                                  />
                                </>
                              )}
                            </div>
                          </div>
                          {visibleRevisionTabs.length > 1 && (
                            <ChevronDown
                              className={`h-3.5 w-3.5 shrink-0 text-brand-text transition-transform duration-150 ${
                                isRevisionDropdownOpen ? 'rotate-180' : ''
                              }`}
                            />
                          )}
                        </button>

                        {visibleRevisionTabs.length > 1 && (
                          <div className="flex shrink-0 flex-col border-l border-brand/25 bg-card">
                            <button
                              type="button"
                              onClick={() => stepRevision(-1)}
                              aria-label={dict.prevRevision}
                              title={dict.prevRevision}
                              className="flex flex-1 cursor-pointer items-center justify-center border-b border-border px-2 py-0.5 text-ink transition-colors hover:bg-brand hover:text-on-brand"
                            >
                              <ChevronUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => stepRevision(1)}
                              aria-label={dict.nextRevision}
                              title={dict.nextRevision}
                              className="flex flex-1 cursor-pointer items-center justify-center px-2 py-0.5 text-ink transition-colors hover:bg-brand hover:text-on-brand"
                            >
                              <ChevronDown className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      {isRevisionDropdownOpen && visibleRevisionTabs.length > 1 && (
                        <div
                          role="listbox"
                          aria-label={dict.selectRevisionAria}
                          className="absolute top-full left-0 z-40 mt-1.5 w-full min-w-[270px] overflow-hidden rounded-xl border border-border bg-card py-1 shadow-xl sm:left-auto sm:right-0 sm:w-80"
                        >
                          {visibleRevisionTabs.map((tab) => {
                            const isTabSelected = tab.revision_number === selectedRevision;
                            const tabLabel = translateRevisionLabel(
                              tab.revision_number,
                              tab.label,
                              language
                            );
                            const tabSub = translateRevisionSubtitle(tab.subtitle, language);
                            return (
                              <button
                                key={tab.revision_number}
                                type="button"
                                role="option"
                                aria-selected={isTabSelected}
                                onClick={() => selectRevisionTab(tab)}
                                className={`flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2 text-left text-xs transition-colors ${
                                  isTabSelected
                                    ? 'bg-brand text-on-brand'
                                    : 'text-ink hover:bg-surface'
                                }`}
                              >
                                <span className="font-display font-bold whitespace-nowrap">
                                  {tabLabel}
                                </span>
                                {tabSub && (
                                  <span
                                    className={`truncate text-[11px] ${
                                      isTabSelected ? 'text-on-brand/90' : 'text-ink-muted'
                                    }`}
                                  >
                                    {tabSub}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Seletor Inteligente Unificado (Pesquisa + Seleção Direta de Modelo) + Atalhos na mesma linha */}
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 lg:flex-nowrap">
                    <div ref={modelPickerRef} className="relative min-w-[200px] flex-1">
                      <div className="flex items-center overflow-hidden rounded-xl border border-border bg-surface transition-colors focus-within:border-brand focus-within:bg-card">
                        <Search className="ml-3 h-4 w-4 shrink-0 text-ink-muted pointer-events-none" />
                        <input
                          type="text"
                          value={searchQuery}
                          onFocus={() => {
                            setIsRevisionDropdownOpen(false);
                            setIsModelPickerOpen(true);
                          }}
                          onChange={(e) => {
                            setSearchQuery(e.target.value);
                            setIsModelPickerOpen(true);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && smartDropdownModels.length > 0) {
                              e.preventDefault();
                              handleQuickSelectModel(String(smartDropdownModels[0].id));
                              setIsModelPickerOpen(false);
                            }
                          }}
                          placeholder={dict.smartSelectorPlaceholder}
                          aria-label={promptBelow.defaultText || dict.quickSelectPlaceholder}
                          aria-expanded={isModelPickerOpen}
                          aria-haspopup="listbox"
                          className="w-full min-w-0 bg-transparent px-2.5 py-2 text-xs text-ink placeholder:text-ink-muted focus:outline-none sm:text-sm"
                        />
                        {searchQuery && (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery('');
                              setIsModelPickerOpen(true);
                            }}
                            aria-label={dict.clearSearch}
                            className="mr-1 rounded-md p-1 text-ink-muted hover:text-ink"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setIsRevisionDropdownOpen(false);
                            setIsModelPickerOpen((open) => !open);
                          }}
                          aria-label={dict.quickSelectPlaceholder}
                          title={dict.quickSelectPlaceholder}
                          className="flex shrink-0 cursor-pointer items-center gap-1.5 border-l border-border bg-card/80 px-2.5 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface hover:text-brand-text"
                        >
                          {!searchQuery && activeModelEntry && (
                            <span className="hidden max-w-[115px] truncate xl:inline">
                              {activeModelEntry.model.name}
                            </span>
                          )}
                          <ChevronDown
                            className={`h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform duration-150 ${
                              isModelPickerOpen ? 'rotate-180 text-brand-text' : ''
                            }`}
                          />
                        </button>
                      </div>

                      {isModelPickerOpen && (
                        <div
                          role="listbox"
                          aria-label={dict.smartSelectorListAria}
                          className="absolute top-full left-0 right-0 z-40 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-border bg-card py-1 shadow-xl"
                        >
                          {searchQuery.trim() && (
                            <button
                              type="button"
                              onClick={() => {
                                setSearchQuery('');
                                setSelectedSegment('all');
                                setIsModelPickerOpen(false);
                              }}
                              className="flex w-full cursor-pointer items-center justify-between border-b border-border/70 px-3.5 py-2 text-left text-xs font-semibold text-brand-text hover:bg-brand-soft/45"
                            >
                              <span>{dict.smartSelectorAllModels}</span>
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {smartDropdownModels.length === 0 ? (
                            <p className="px-3.5 py-3 text-xs text-ink-muted">
                              {dict.noModelsTitle}
                            </p>
                          ) : (
                            smartDropdownModels.map((m) => {
                              const isCurrent = activeModelEntry?.model.id === m.id;
                              const segName = segmentNameMap[m.segment_slug] || '';
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  role="option"
                                  aria-selected={isCurrent}
                                  onClick={() => {
                                    handleQuickSelectModel(String(m.id));
                                    setIsModelPickerOpen(false);
                                  }}
                                  className={`flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2 text-left text-xs transition-colors ${
                                    isCurrent
                                      ? 'bg-brand text-on-brand'
                                      : 'text-ink hover:bg-surface'
                                  }`}
                                >
                                  <span className="font-semibold">{m.name}</span>
                                  <span className="flex items-center gap-1.5">
                                    {segName && (
                                      <span
                                        className={`text-[11px] ${
                                          isCurrent ? 'text-on-brand/85' : 'text-ink-muted'
                                        }`}
                                      >
                                        {segName}
                                      </span>
                                    )}
                                    {isCurrent && <Check className="h-3.5 w-3.5 shrink-0" />}
                                  </span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => scrollToSection('perguntas-frequentes')}
                        className="glass-pill inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-brand hover:text-brand-text"
                      >
                        <HelpCircle className="h-3.5 w-3.5 text-brand-text" />
                        {dict.shortcutFaq}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (
                            !isEditMode &&
                            !activeHtmlEditMode &&
                            !isAdminLoggedIn &&
                            !isAdminTelemetryBlocked()
                          ) {
                            const activeEntry = computedModels[safeCarouselIndex] ?? null;
                            const activeValue = activeEntry
                              ? activeEntry.summary.totalWithOptionals ||
                                activeEntry.summary.totalWithoutOptionals
                              : undefined;
                            trackAllPixelsLeadContact(
                              data.seo,
                              {
                                content_name: activeEntry
                                  ? `Honda ${activeEntry.model.name}`
                                  : 'Atalho: Unidades e Como Chegar',
                                content_category: 'Unidades',
                                model_name: activeEntry
                                  ? `Honda ${activeEntry.model.name}`
                                  : 'Geral',
                                revision: revisionLabel,
                                revision_number: selectedRevision,
                                unit_name: data.seo?.units?.[0]?.name || 'Unidades Rodaleve',
                                ...(activeValue !== undefined ? { value: activeValue } : {}),
                                event_category: 'Como Chegar',
                              },
                              data.tracking_config
                            );
                            trackClickAnalyticsEvent({
                              eventType: 'units_click',
                              modelId: activeEntry?.model.id ?? null,
                              modelName: activeEntry
                                ? `Honda ${activeEntry.model.name}`
                                : 'Atalho: Unidades e Como Chegar',
                              revisionNumber: selectedRevision,
                            });
                          }
                          scrollToSection('unidades');
                        }}
                        className="glass-pill inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-brand hover:text-brand-text"
                      >
                        <MapPin className="h-3.5 w-3.5 text-brand-text" />
                        {dict.shortcutUnits}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Linha 2 horizontal: Apenas filtros de Segmentos (sem setas/contador duplicados) */}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2">
                  <div className="no-scrollbar flex max-w-full items-center gap-1.5 overflow-x-auto">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSegment('all');
                        if (
                          !isEditMode &&
                          !activeHtmlEditMode &&
                          !isAdminLoggedIn &&
                          !isAdminTelemetryBlocked()
                        ) {
                          const firstModel = orderedModels[0];
                          const firstVal = firstModel
                            ? resolveModelRevisionValue(firstModel, selectedRevision)
                            : undefined;
                          trackAllPixelsViewContent(
                            data.seo,
                            {
                              content_name: firstModel ? `Honda ${firstModel.name}` : 'Todos os Modelos',
                              content_category: revisionLabel,
                              revision_label: revisionLabel,
                              segment_name: 'Todos os Modelos',
                              ...(firstModel ? { content_ids: [String(firstModel.id)] } : {}),
                              ...(firstVal !== undefined ? { value: firstVal } : {}),
                              revision_number: selectedRevision,
                            },
                            data.tracking_config
                          );
                          trackClickAnalyticsEvent({
                            eventType: 'model_view',
                            modelId: firstModel?.id ?? null,
                            modelName: 'Categoria: Todos os modelos',
                            revisionNumber: selectedRevision,
                          });
                        }
                      }}
                      className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                        selectedSegment === 'all'
                          ? 'border border-ink bg-ink text-on-ink'
                          : 'glass-pill border text-ink hover:border-brand/45'
                      }`}
                    >
                      <EditableText
                        textKey="filter_all_label"
                        defaultText={filterAllContent.defaultText}
                        entry={filterAllContent.entry}
                        isEditMode={isEditMode}
                        onCommit={handleCommitText}
                      />
                    </button>
                    {data.segments.map((seg) => (
                      <button
                        key={seg.slug}
                        type="button"
                        onClick={() => {
                          setSelectedSegment(seg.slug);
                          if (
                            !isEditMode &&
                            !activeHtmlEditMode &&
                            !isAdminLoggedIn &&
                            !isAdminTelemetryBlocked()
                          ) {
                            const firstSegModel = orderedModels.find(
                              (m) => m.segment_slug === seg.slug
                            );
                            const segValue = firstSegModel
                              ? resolveModelRevisionValue(firstSegModel, selectedRevision)
                              : undefined;
                            trackAllPixelsViewContent(
                              data.seo,
                              {
                                content_name: firstSegModel
                                  ? `Honda ${firstSegModel.name}`
                                  : seg.name,
                                content_category: revisionLabel,
                                revision_label: revisionLabel,
                                segment_name: seg.name,
                                ...(firstSegModel
                                  ? { content_ids: [String(firstSegModel.id)] }
                                  : {}),
                                ...(segValue !== undefined ? { value: segValue } : {}),
                                revision_number: selectedRevision,
                              },
                              data.tracking_config
                            );
                            trackClickAnalyticsEvent({
                              eventType: 'model_view',
                              modelId: firstSegModel?.id ?? null,
                              modelName: `Categoria: ${seg.name}`,
                              revisionNumber: selectedRevision,
                            });
                          }
                        }}
                        className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                          selectedSegment === seg.slug
                            ? 'border border-ink bg-ink text-on-ink'
                            : 'glass-pill border text-ink hover:border-brand/45'
                        }`}
                      >
                        <EditableText
                          textKey={`segment_${seg.slug}`}
                          defaultText={seg.name}
                          entry={vbConfig.siteContent[`segment_${seg.slug}`]}
                          isEditMode={isEditMode}
                          onCommit={handleCommitText}
                        />
                      </button>
                    ))}
                  </div>

                  {isEditMode && (
                    <div className="flex shrink-0 items-center">
                      <EditableText
                        as="span"
                        textKey="revisions_prompt_below"
                        defaultText={promptBelow.defaultText}
                        entry={promptBelow.entry}
                        isEditMode={isEditMode}
                        onCommit={handleCommitText}
                        className="text-xs font-semibold text-ink-muted"
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Carrossel Horizontal — 1 card amplo de motocicleta por vez */}
              {totalModels === 0 ? (
                <div className="glass-card mt-4 rounded-2xl border p-10 text-center">
                  <p className="text-base font-semibold text-ink">{dict.noModelsTitle}</p>
                  <p className="mt-1 text-sm text-ink-muted">{dict.noModelsDesc}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedSegment('all');
                    }}
                    className="mt-4 rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-on-ink"
                  >
                    {dict.clearFilters}
                  </button>
                </div>
              ) : (
                <div className="mt-4">
                  <div className="relative md:px-14">
                    {/* Seta lateral esquerda (desktop) */}
                    <button
                      type="button"
                      onClick={() => stepCarouselBy(-1)}
                      disabled={!canPrevModel}
                      aria-label={dict.prevModel}
                      title={dict.prevModel}
                      className="glass-card hidden md:flex absolute left-0 top-1/2 z-20 h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border text-ink transition-all hover:border-brand hover:text-brand-text disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>

                    {/* Trilho snap horizontal com 1 card amplo por slide */}
                    <div
                      ref={railRef}
                      onScroll={handleCarouselScroll}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        const target = e.target as HTMLElement | null;
                        if (
                          target &&
                          (target.tagName === 'INPUT' ||
                            target.tagName === 'TEXTAREA' ||
                            target.tagName === 'SELECT')
                        ) {
                          return;
                        }
                        if (e.key === 'ArrowLeft') {
                          e.preventDefault();
                          stepCarouselBy(-1);
                        } else if (e.key === 'ArrowRight') {
                          e.preventDefault();
                          stepCarouselBy(1);
                        }
                      }}
                      className="no-scrollbar flex flex-row items-stretch overflow-x-auto snap-x snap-mandatory scroll-smooth focus:outline-none"
                    >
                      {visibleModels.map(({ model, summary, isVisuallyHidden }, slideIdx) => {
                        const categoryLabel = segmentNameMap[model.segment_slug] || 'Street';
                        const revTitleUpper = `${dict.totalOfPrefix} ${revisionLabel.toUpperCase()}`;
                        const mandatoryItems = summary.items.filter(({ part }) => !part.is_optional);
                        const optionalItems = summary.items.filter(({ part }) => part.is_optional);
                        const selectedOptionalCodes = optionalItems
                          .filter(({ part }) =>
                            isOptionalPartSelected(model.id, selectedRevision, part.code)
                          )
                          .map(({ part }) => part.code);
                        const selectedOptionalSet = new Set(selectedOptionalCodes);
                        const includeOptionals = selectedOptionalCodes.length > 0;
                        const activeTotal = computeRevisionTotalWithSelectedOptionals(
                          summary,
                          selectedOptionalSet
                        );
                        const activeItemsCount =
                          mandatoryItems.length + selectedOptionalCodes.length;
                        const isHighlighted = highlightedModelId === model.id;
                        const failedUrl = failedModelImageIds[model.id];
                        const useFallbackImg = Boolean(failedUrl && failedUrl === model.image_url);
                        const imgSources = getOptimizedMotoImageSources(
                          model.image_url,
                          useFallbackImg ? model.segment_slug : undefined
                        );
                        const rawModel3dUrl = (model.modelo_3d_url || '').trim();
                        const failed3dUrl = failedModel3dIds[model.id];
                        const is3dFailed = Boolean(failed3dUrl && failed3dUrl === rawModel3dUrl);
                        const model3dSource = !is3dFailed
                          ? classifyModel3dSource(rawModel3dUrl)
                          : null;
                        const isNearActiveSlide = Math.abs(slideIdx - safeCarouselIndex) <= 1;
                        const mount3dViewer = Boolean(model3dSource && isNearActiveSlide);
                        const frames360 = parseModel360Images(model.imagens_360);
                        const viewer360Frames =
                          frames360.length > 0
                            ? frames360
                            : imgSources.fallbackSrc
                              ? [imgSources.fallbackSrc]
                              : [];

                        const staticPhotoStage = (
                          <Viewer360Moto
                            frames={viewer360Frames}
                            alt={`Preço da revisão Honda ${model.name} - Concessionária Rodaleve`}
                            modelKey={model.id}
                            webpSrc={imgSources.webpSrc}
                            fallbackSrc={imgSources.fallbackSrc}
                            badgeText={dict.model3dBadge}
                            rotateLeftLabel={dict.rotate360Left}
                            rotateRightLabel={dict.rotate360Right}
                            preloadFrames={isNearActiveSlide}
                            emptyLabel={`Honda ${model.name}`}
                            onImageError={(failedSrc) => {
                              if (
                                !useFallbackImg &&
                                model.image_url &&
                                failedSrc === imgSources.fallbackSrc
                              ) {
                                setFailedModelImageIds((prev) => ({
                                  ...prev,
                                  [model.id]: model.image_url,
                                }));
                              }
                            }}
                          />
                        );

                        return (
                          <div key={model.id} className="w-full shrink-0 snap-center px-0.5 py-1">
                            <article
                              id={`model-card-${model.id}`}
                              draggable={isEditMode}
                              onDragStart={(e) => {
                                if (!isEditMode) return;
                                e.stopPropagation();
                                setDragModelId(model.id);
                              }}
                              onDragOver={(e) => {
                                if (!isEditMode || dragModelId === null) return;
                                e.preventDefault();
                                e.stopPropagation();
                                setDragOverModelId(model.id);
                              }}
                              onDrop={(e) => {
                                if (!isEditMode || dragModelId === null) return;
                                e.preventDefault();
                                e.stopPropagation();
                                reorderModelCards(dragModelId, model.id);
                                setDragModelId(null);
                                setDragOverModelId(null);
                              }}
                              className={`moto-card-animated-border relative overflow-hidden rounded-2xl shadow-[0_2px_12px_rgba(17,24,39,0.06)] transition-shadow duration-200 ${
                                isEditMode && dragOverModelId === model.id
                                  ? 'ring-2 ring-brand'
                                  : isHighlighted
                                    ? 'ring-2 ring-brand/60 shadow-lg'
                                    : ''
                              } ${isVisuallyHidden ? 'opacity-45 grayscale' : ''}`}
                            >
                              <div className="flex h-full w-full flex-col overflow-hidden rounded-[14px] bg-card/85 backdrop-blur-md lg:min-h-[426px] lg:flex-row">
                                {/* Esquerda (38% desktop): Visualizador 3D, sequência 360° interativa ou foto ampliada em fundo branco */}
                                <div className="group/img relative flex w-full shrink-0 flex-col items-center justify-center border-b border-border bg-white p-0 lg:w-[38%] xl:w-[40%] lg:border-r lg:border-b-0">
                                  {isEditMode && (
                                    <div
                                      data-html2canvas-ignore="true"
                                      className="m-3 mb-0 flex w-[calc(100%-1.5rem)] items-center justify-between gap-1 rounded-lg border border-border bg-brand-soft px-3 py-1.5 text-[11px] text-ink"
                                    >
                                      <span className="inline-flex cursor-grab items-center gap-1 font-bold active:cursor-grabbing">
                                        <GripVertical className="h-3.5 w-3.5 text-brand-text" />
                                        Arrastar card
                                      </span>
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => moveModelCard(model.id, -1)}
                                          title="Mover para esquerda"
                                          className="rounded bg-card p-1 hover:bg-surface"
                                        >
                                          <ArrowLeft className="h-3 w-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => moveModelCard(model.id, 1)}
                                          title="Mover para direita"
                                          className="rounded bg-card p-1 hover:bg-surface"
                                        >
                                          <ArrowRight className="h-3 w-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => toggleModelCardHidden(model.id)}
                                          title={isVisuallyHidden ? 'Exibir card' : 'Ocultar card'}
                                          className="rounded bg-card p-1 hover:bg-surface"
                                        >
                                          {isVisuallyHidden ? (
                                            <EyeOff className="h-3 w-3 text-brand-text" />
                                          ) : (
                                            <Eye className="h-3 w-3" />
                                          )}
                                        </button>
                                      </div>
                                    </div>
                                  )}

                                  {mount3dViewer && model3dSource ? (
                                    <div className="h-full w-full flex-1">
                                      <ErrorBoundary
                                        screenName={`3D ${model.name}`}
                                        fallback={staticPhotoStage}
                                        onError={() => {
                                          if (rawModel3dUrl) {
                                            setFailedModel3dIds((prev) => ({
                                              ...prev,
                                              [model.id]: rawModel3dUrl,
                                            }));
                                          }
                                        }}
                                      >
                                        <Suspense fallback={staticPhotoStage}>
                                          <Moto3DViewer
                                            source={model3dSource}
                                            modelName={model.name}
                                            badgeText={dict.model3dBadge}
                                            resetCameraLabel={dict.model3dResetCamera}
                                            loadingText={dict.model3dLoading}
                                            onError={() => {
                                              if (rawModel3dUrl) {
                                                setFailedModel3dIds((prev) => ({
                                                  ...prev,
                                                  [model.id]: rawModel3dUrl,
                                                }));
                                              }
                                            }}
                                          />
                                        </Suspense>
                                      </ErrorBoundary>
                                    </div>
                                  ) : (
                                    staticPhotoStage
                                  )}

                                  {isEditMode && (
                                    <button
                                      type="button"
                                      data-html2canvas-ignore="true"
                                      onClick={() =>
                                        setImageModal({
                                          kind: 'model',
                                          modelId: model.id,
                                          title: `Foto de ${model.name}`,
                                          currentUrl: model.image_url,
                                        })
                                      }
                                      className="my-2.5 inline-flex items-center gap-1.5 rounded-full bg-ink/85 px-3.5 py-1.5 text-xs font-bold text-on-ink shadow-lg backdrop-blur transition-all hover:bg-brand hover:text-on-brand"
                                    >
                                      <ImageIcon className="h-3.5 w-3.5" />
                                      Trocar Imagem
                                    </button>
                                  )}
                                </div>

                                {/* Direita: Dados do modelo, destaque de mão de obra, peças obrigatórias vs opcionais interativos, total e WhatsApp */}
                                <div className="flex min-w-0 flex-1 flex-col justify-between bg-transparent">
                                  <div className="border-b border-border/70 px-5 pt-4 pb-3">
                                    <div className="flex items-start justify-between gap-3">
                                      <div className="min-w-0">
                                        <EditableText
                                          as="h2"
                                          textKey={`model_name_${model.id}`}
                                          defaultText={model.name}
                                          entry={vbConfig.siteContent[`model_name_${model.id}`]}
                                          isEditMode={isEditMode}
                                          onCommit={handleCommitText}
                                          className="truncate font-display text-lg font-extrabold tracking-tight text-ink sm:text-2xl"
                                        />
                                        <EditableText
                                          as="p"
                                          textKey={`model_cat_${model.id}`}
                                          defaultText={categoryLabel}
                                          entry={vbConfig.siteContent[`model_cat_${model.id}`]}
                                          isEditMode={isEditMode}
                                          onCommit={handleCommitText}
                                          className="block text-xs font-medium text-ink-muted"
                                        />
                                      </div>
                                      <div className="shrink-0 text-right">
                                        <p className="font-display text-xl font-extrabold text-brand-text tabular-nums sm:text-2xl">
                                          {formatBRL(activeTotal)}
                                        </p>
                                        <p className="text-[11px] font-semibold text-ink/75 tabular-nums">
                                          {activeItemsCount}{' '}
                                          {activeItemsCount === 1
                                            ? dict.itemSingular
                                            : dict.itemPlural}
                                        </p>
                                      </div>
                                    </div>

                                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                      <span
                                        className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] leading-tight ${
                                          isFreeLabor
                                            ? 'border-brand/30 bg-brand-soft font-bold text-brand-text'
                                            : 'border-border bg-surface-neutral font-semibold text-ink/85'
                                        }`}
                                      >
                                        <Wrench className="h-3 w-3 shrink-0 text-brand-text" />
                                        <span>{laborBadgeText}</span>
                                      </span>

                                      <span className="inline-flex items-center gap-1 rounded-md bg-surface-neutral px-2.5 py-1 text-[11px] font-semibold text-ink/80">
                                        <Clock className="h-3 w-3 shrink-0" />
                                        {isFreeLabor ? dict.walkInBadge : dict.appointmentBadge}
                                      </span>

                                      {summary.tmoHours !== null && summary.tmoHours > 0 && (
                                        <span className="inline-flex items-center gap-1 rounded-md bg-surface-neutral px-2.5 py-1 text-[11px] font-semibold text-ink tabular-nums">
                                          <Clock className="h-3 w-3 shrink-0 text-brand-text" />
                                          TMO: {formatTmoHours(summary.tmoHours)}
                                        </span>
                                      )}

                                      {summary.items.length > 0 && (
                                        <button
                                          type="button"
                                          data-html2canvas-ignore="true"
                                          onClick={() => toggleCardDetails(model.id)}
                                          className="inline-flex items-center gap-0.5 rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-semibold text-brand-text transition-colors hover:bg-brand-soft md:hidden"
                                        >
                                          {expandedCardDetailsIds[model.id]
                                            ? dict.hideDetails
                                            : dict.viewDetails}
                                        </button>
                                      )}
                                    </div>

                                    {(vbConfig.htmlOverrides?.[`model_html_${model.id}`]?.trim() ||
                                      activeHtmlEditMode) && (
                                      <div className="mt-2.5">
                                        {vbConfig.htmlOverrides?.[`model_html_${model.id}`]?.trim() && (
                                          <SafeHtml
                                            html={vbConfig.htmlOverrides[`model_html_${model.id}`]}
                                            onClick={
                                              activeHtmlEditMode
                                                ? (e) => {
                                                    e.stopPropagation();
                                                    openHtmlModalForKey(
                                                      `model_html_${model.id}`,
                                                      buildModelDefaultHtml(model)
                                                    );
                                                  }
                                                : undefined
                                            }
                                            className={`text-xs leading-snug text-ink [&_a]:text-brand-text [&_a]:underline ${
                                              activeHtmlEditMode
                                                ? 'cursor-pointer rounded-lg outline-2 outline-dashed outline-brand/50 hover:outline-brand'
                                                : ''
                                            }`}
                                          />
                                        )}
                                        {activeHtmlEditMode && (
                                          <button
                                            type="button"
                                            data-html2canvas-ignore="true"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              openHtmlModalForKey(
                                                `model_html_${model.id}`,
                                                buildModelDefaultHtml(model)
                                              );
                                            }}
                                            className="mt-1.5 inline-flex items-center gap-1 rounded-lg border border-brand/40 bg-brand-soft px-2.5 py-1 text-[10px] font-bold text-brand-text hover:bg-brand hover:text-on-brand"
                                          >
                                            <Code2 className="h-3 w-3" />
                                            Editar HTML ({model.name})
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>

                                  {/* Lista de peças obrigatórias + seção interativa de Itens Recomendados / Opcionais */}
                                  <div
                                    data-capture-scroll-list="true"
                                    className="max-h-[260px] flex-1 overflow-y-auto px-5"
                                  >
                                    {summary.items.length === 0 &&
                                    (isFreeLabor || summary.laborCost <= 0) ? (
                                      <p className="py-8 text-center text-xs text-ink-muted">
                                        {dict.noPartsLinked}
                                      </p>
                                    ) : (
                                      <>
                                        {optionalItems.length > 0 &&
                                          (mandatoryItems.length > 0 ||
                                            (!isFreeLabor && summary.laborCost > 0)) && (
                                            <div className="pt-2.5 pb-1">
                                              <span className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                                                {dict.mandatoryItemsHeading}
                                              </span>
                                            </div>
                                          )}

                                        <div className="divide-y divide-border">
                                          {mandatoryItems.map(
                                            ({ revisionPart, part, lineTotal, oilMeta }) => {
                                              const translatedDesc = translatePartDescription(
                                                part.description,
                                                language
                                              );
                                              const oilCodeSubtext = oilMeta?.isEngineOil
                                                ? oilMeta.saleMode === 'closed_bottle_1l'
                                                  ? oilMeta.surplusMl > 0
                                                    ? `${dict.codePrefix} ${part.code} • ${oilMeta.bottles} ${oilMeta.bottles === 1 ? 'frasco' : 'frascos'} de 1L (${formatLitersPT(oilMeta.oilLiters)}L no motor + ${oilMeta.surplusMl}ml de sobra entregue ao cliente)`
                                                    : `${dict.codePrefix} ${part.code} • ${oilMeta.bottles} ${oilMeta.bottles === 1 ? 'frasco' : 'frascos'} de 1L (${formatLitersPT(oilMeta.oilLiters)}L)`
                                                  : `${dict.codePrefix} ${part.code} · ${formatExactOilQuantity(oilMeta.oilLiters)}`
                                                : `${dict.codePrefix} ${part.code}${
                                                    part.unit === 'ML' || revisionPart.quantity > 1
                                                      ? ` · ${formatPartQuantity(part, revisionPart.quantity)}`
                                                      : ''
                                                  }`;
                                              return (
                                                <div
                                                  key={`${revisionPart.id}-${part.code}`}
                                                  className="flex items-start justify-between gap-3 py-2"
                                                >
                                                  <div className="min-w-0">
                                                    <p className="text-xs font-medium leading-snug text-ink sm:text-[13px]">
                                                      {translatedDesc}
                                                    </p>
                                                    <p
                                                      className={`part-code-mono mt-0.5 leading-snug ${
                                                        expandedCardDetailsIds[model.id]
                                                          ? 'block'
                                                          : 'hidden md:block'
                                                      }`}
                                                    >
                                                      {oilCodeSubtext}
                                                    </p>
                                                  </div>
                                                  <span className="shrink-0 text-xs font-bold text-ink tabular-nums sm:text-[13px]">
                                                    {formatBRL(lineTotal)}
                                                  </span>
                                                </div>
                                              );
                                            }
                                          )}

                                          {!isFreeLabor && summary.laborCost > 0 && (
                                            <div className="flex items-center justify-between gap-3 py-2">
                                              <p className="text-xs font-semibold leading-snug text-ink sm:text-[13px]">
                                                {laborTexts.laborShortLabel}
                                              </p>
                                              <span className="shrink-0 text-xs font-bold text-ink tabular-nums sm:text-[13px]">
                                                {formatBRL(summary.laborCost)}
                                              </span>
                                            </div>
                                          )}
                                        </div>

                                        {optionalItems.length > 0 && (
                                          <div className="mt-1 border-t border-border pt-2 pb-1">
                                            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                                              <div className="flex items-center gap-2">
                                                <span className="text-[10px] font-bold uppercase tracking-wider text-brand-text">
                                                  {dict.recommendedItemsHeading}
                                                </span>
                                                <span className="rounded bg-surface-neutral px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted tabular-nums">
                                                  {dict.optionalSelectedCount(
                                                    selectedOptionalCodes.length,
                                                    optionalItems.length
                                                  )}
                                                </span>
                                              </div>
                                              <button
                                                type="button"
                                                data-html2canvas-ignore="true"
                                                onClick={handleJumpToOptionalsFaq}
                                                className="cursor-pointer text-[11px] font-semibold text-brand-text underline-offset-2 hover:underline"
                                              >
                                                {dict.whyRecommendedLink}
                                              </button>
                                            </div>

                                            <div className="divide-y divide-border/70">
                                              {optionalItems.map(
                                                ({ revisionPart, part, lineTotal }) => {
                                                  const isChecked = selectedOptionalSet.has(
                                                    part.code
                                                  );
                                                  const translatedDesc = stripOptionalTag(
                                                    translatePartDescription(
                                                      part.description,
                                                      language
                                                    )
                                                  );
                                                  const subtext = `${dict.codePrefix} ${part.code}${
                                                    part.unit === 'ML' || revisionPart.quantity > 1
                                                      ? ` · ${formatPartQuantity(part, revisionPart.quantity)}`
                                                      : ''
                                                  }`;
                                                  return (
                                                    <label
                                                      key={`${revisionPart.id}-${part.code}`}
                                                      className={`flex cursor-pointer items-start justify-between gap-3 py-2 transition-opacity ${
                                                        isChecked ? '' : 'opacity-50'
                                                      }`}
                                                    >
                                                      <div className="flex min-w-0 items-start gap-2.5">
                                                        <input
                                                          type="checkbox"
                                                          checked={isChecked}
                                                          onChange={() =>
                                                            toggleOptionalPartSelection(
                                                              model.id,
                                                              selectedRevision,
                                                              part.code
                                                            )
                                                          }
                                                          className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded accent-brand"
                                                        />
                                                        <div className="min-w-0">
                                                          <p
                                                            className={`text-xs font-medium leading-snug text-ink sm:text-[13px] ${
                                                              isChecked ? '' : 'line-through'
                                                            }`}
                                                          >
                                                            {translatedDesc}
                                                          </p>
                                                          <p
                                                            className={`part-code-mono mt-0.5 leading-snug ${
                                                              expandedCardDetailsIds[model.id]
                                                                ? 'block'
                                                                : 'hidden md:block'
                                                            }`}
                                                          >
                                                            {subtext}
                                                          </p>
                                                        </div>
                                                      </div>
                                                      <span
                                                        className={`shrink-0 text-xs font-bold text-ink tabular-nums sm:text-[13px] ${
                                                          isChecked ? '' : 'line-through'
                                                        }`}
                                                      >
                                                        {formatBRL(lineTotal)}
                                                      </span>
                                                    </label>
                                                  );
                                                }
                                              )}
                                            </div>
                                          </div>
                                        )}
                                      </>
                                    )}
                                  </div>

                                  {summary.oilSurplusNotice &&
                                    summary.oilSurplusNotice.surplusMl > 0 && (
                                      <p className="border-t border-border bg-surface/75 px-5 py-2 text-[11px] leading-snug text-ink/80">
                                        Óleo comercializado apenas em frascos fechados de 1L. O
                                        excedente ({summary.oilSurplusNotice.surplusMl}ml) é
                                        entregue ao cliente para reposição.
                                      </p>
                                    )}

                                  {/* Rodapé do card: Barra vermelha de total + CTA verde Agendar no WhatsApp */}
                                  <div className="flex flex-col overflow-hidden sm:flex-row sm:items-stretch">
                                    <div
                                      data-capture-footer-gradient="true"
                                      className="flex flex-1 items-center justify-between gap-3 bg-gradient-to-r from-brand to-brand-hover px-5 py-3 text-on-brand"
                                    >
                                      <div>
                                        <p className="text-[11px] font-bold uppercase tracking-wider text-on-brand">
                                          {revTitleUpper}
                                        </p>
                                        <p className="text-[11px] text-on-brand/90 tabular-nums">
                                          {dict.withoutOptionals}:{' '}
                                          {formatBRL(summary.totalWithoutOptionals)}
                                        </p>
                                      </div>
                                      <p className="font-display text-lg font-extrabold tracking-tight tabular-nums sm:text-xl">
                                        {formatBRL(activeTotal)}
                                      </p>
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (isEditMode) return;
                                        if (
                                          !activeHtmlEditMode &&
                                          !isAdminLoggedIn &&
                                          !isAdminTelemetryBlocked()
                                        ) {
                                          trackAllPixelsLeadContact(
                                            data.seo,
                                            {
                                              content_name: `Honda ${model.name}`,
                                              content_category: revisionLabel,
                                              model_name: `Honda ${model.name}`,
                                              revision: revisionLabel,
                                              unit_name:
                                                data.seo?.units?.[0]?.name || 'Unidades Rodaleve',
                                              value: activeTotal,
                                              event_category: 'WhatsApp',
                                              revision_number: selectedRevision,
                                            },
                                            data.tracking_config
                                          );
                                          trackClickAnalyticsEvent({
                                            eventType: 'whatsapp_click',
                                            modelId: model.id,
                                            modelName: `Honda ${model.name}`,
                                            revisionNumber: selectedRevision,
                                          });
                                        }
                                        setScheduleTarget({
                                          model,
                                          summary,
                                          includeOptionals,
                                          selectedOptionalCodes,
                                        });
                                      }}
                                      className="flex shrink-0 cursor-pointer items-center justify-center gap-2 bg-whatsapp px-5 py-3.5 text-sm font-bold text-on-whatsapp transition-colors hover:bg-whatsapp-hover sm:min-w-[235px]"
                                    >
                                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-on-whatsapp/10">
                                        <WhatsAppIcon className="h-4 w-4" />
                                      </span>
                                      {language === 'pt' ? (
                                        <EditableText
                                          textKey={`model_cta_${model.id}`}
                                          defaultText={dict.bookModelWhatsApp}
                                          entry={vbConfig.siteContent[`model_cta_${model.id}`]}
                                          isEditMode={isEditMode}
                                          onCommit={handleCommitText}
                                        />
                                      ) : (
                                        <span>{dict.bookModelWhatsApp}</span>
                                      )}
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </article>
                          </div>
                        );
                      })}
                    </div>

                    {/* Seta lateral direita (desktop) */}
                    <button
                      type="button"
                      onClick={() => stepCarouselBy(1)}
                      disabled={!canNextModel}
                      aria-label={dict.nextModel}
                      title={dict.nextModel}
                      className="glass-card hidden md:flex absolute right-0 top-1/2 z-20 h-11 w-11 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border text-ink transition-all hover:border-brand hover:text-brand-text disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                  </div>

                  {/* Paginação discreta abaixo do carrossel (funcional no desktop e mobile) */}
                  {totalModels > 1 && (
                    <div className="mt-3 flex items-center justify-between gap-3 md:px-14">
                      <button
                        type="button"
                        onClick={() => stepCarouselBy(-1)}
                        disabled={!canPrevModel}
                        className="glass-pill inline-flex cursor-pointer items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-brand hover:text-brand-text disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        <span>{dict.previousLabel}</span>
                      </button>

                      <div className="flex items-center gap-2.5">
                        <div className="hidden items-center gap-1.5 sm:flex" aria-hidden="true">
                          {dotIndices.map((dotIdx) => {
                            const isCurrent = dotIdx === safeCarouselIndex;
                            const dotModel = visibleModels[dotIdx]?.model;
                            return (
                              <button
                                key={dotIdx}
                                type="button"
                                tabIndex={-1}
                                onClick={() => {
                                  const dotEntry = visibleModels[dotIdx];
                                  if (
                                    dotModel &&
                                    dotIdx !== safeCarouselIndex &&
                                    !isEditMode &&
                                    !activeHtmlEditMode &&
                                    !isAdminLoggedIn &&
                                    !isAdminTelemetryBlocked()
                                  ) {
                                    const dotValue =
                                      dotEntry?.summary.totalWithOptionals ||
                                      dotEntry?.summary.totalWithoutOptionals;
                                    trackAllPixelsViewContent(
                                      data.seo,
                                      {
                                        content_name: `Honda ${dotModel.name}`,
                                        content_category: revisionLabel,
                                        revision_label: revisionLabel,
                                        segment_name:
                                          segmentNameMap[dotModel.segment_slug] || 'Honda',
                                        content_ids: [String(dotModel.id)],
                                        ...(dotValue !== undefined ? { value: dotValue } : {}),
                                        revision_number: selectedRevision,
                                      },
                                      data.tracking_config
                                    );
                                    trackClickAnalyticsEvent({
                                      eventType: 'model_view',
                                      modelId: dotModel.id,
                                      modelName: `Honda ${dotModel.name}`,
                                      revisionNumber: selectedRevision,
                                    });
                                  }
                                  scrollCarouselToIndex(dotIdx, 'smooth');
                                }}
                                className={`h-2 cursor-pointer rounded-full transition-all duration-150 ${
                                  isCurrent
                                    ? 'w-5 bg-brand'
                                    : 'w-2 bg-border hover:bg-ink-muted/60'
                                }`}
                              />
                            );
                          })}
                        </div>
                        <span className="text-xs font-semibold text-ink-muted tabular-nums">
                          {dict.carouselPosition(safeCarouselIndex + 1, totalModels)}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => stepCarouselBy(1)}
                        disabled={!canNextModel}
                        className="glass-pill inline-flex cursor-pointer items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-brand hover:text-brand-text disabled:cursor-not-allowed disabled:opacity-35"
                      >
                        <span>{dict.nextLabel}</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </main>
          </section>
        );
      }

      case 'revision_calculator': {
        if (heroTab === 'faq' && !isEditMode) return null;
        const normalizedCalcSettings = normalizeCalculatorSettings(data.calculator_settings);
        const noticeOil = getLocalizedContent('notice_oil_condition');
        return (
          <>
            <div className="w-full border-t border-border/60 bg-transparent pt-4 pb-1">
              <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="glass-soft flex items-start gap-2.5 rounded-xl border px-4 py-2.5 text-xs leading-relaxed text-ink-muted sm:items-center">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-brand-text sm:mt-0" />
                  <EditableText
                    as="p"
                    textKey="notice_oil_condition"
                    defaultText={noticeOil.defaultText}
                    entry={noticeOil.entry}
                    isEditMode={isEditMode}
                    onCommit={handleCommitText}
                    className="flex-1"
                  />
                </div>
              </div>
            </div>
            <RevisionCalculatorSection
              models={quickJumpModels}
              segments={data.segments || []}
              revisionTabs={visibleRevisionTabs}
              partsMap={partsMap}
              revisionParts={data.revision_parts || []}
              revisionTmo={data.revision_tmo || []}
              units={data.seo?.units || []}
              language={language}
              calculatorSettings={normalizedCalcSettings}
              logoUrl={effectiveLogoUrl}
              logoAlt={data.seo.logo_alt || 'RODALEVE'}
              onSelectModel={(modelId, modelName) => {
                if (
                  isEditMode ||
                  activeHtmlEditMode ||
                  isAdminLoggedIn ||
                  isAdminTelemetryBlocked()
                ) {
                  return;
                }
                const calcModel = orderedModels.find((m) => m.id === modelId);
                const calcVal = calcModel
                  ? resolveModelRevisionValue(calcModel, selectedRevision)
                  : undefined;
                trackAllPixelsViewContent(
                  data.seo,
                  {
                    content_name: modelName,
                    content_category: revisionLabel,
                    revision_label: revisionLabel,
                    segment_name: calcModel
                      ? segmentNameMap[calcModel.segment_slug] || 'Calculadora de Revisões'
                      : 'Calculadora de Revisões',
                    content_ids: [String(modelId)],
                    ...(calcVal !== undefined ? { value: calcVal } : {}),
                    revision_number: selectedRevision,
                  },
                  data.tracking_config
                );
                trackClickAnalyticsEvent({
                  eventType: 'model_view',
                  modelId,
                  modelName,
                  revisionNumber: selectedRevision,
                });
              }}
              onOpenScheduleModal={(model, revNum, summary, calculatorContext) => {
                const matched = (data.revision_tabs || []).find(
                  (t) => t.revision_number === revNum
                );
                const revLab = translateRevisionLabel(
                  revNum,
                  matched?.label || `${revNum}ª Revisão`,
                  language
                );
                const fallbackSub = `${formatKmPT(
                  getTargetKmForRevision(revNum, normalizedCalcSettings)
                )} km ou ${getTargetMonthsForRevision(revNum, normalizedCalcSettings)} meses`;
                const revSub = translateRevisionSubtitle(
                  calculatorContext?.revisionSubtitle || matched?.subtitle || fallbackSub,
                  language
                );
                if (
                  !isEditMode &&
                  !activeHtmlEditMode &&
                  !isAdminLoggedIn &&
                  !isAdminTelemetryBlocked()
                ) {
                  const calcModelLabel =
                    model.id > 0
                      ? `Honda ${model.name}`
                      : calculatorContext?.modelLabel || 'Modelo Honda Genérico';
                  const calcLeadValue =
                    summary.totalWithOptionals || summary.totalWithoutOptionals;
                  trackAllPixelsLeadContact(
                    data.seo,
                    {
                      content_name: calcModelLabel,
                      content_category: revLab,
                      model_name: calcModelLabel,
                      revision: revLab,
                      unit_name: data.seo?.units?.[0]?.name || 'Unidades Rodaleve',
                      ...(calcLeadValue > 0 ? { value: calcLeadValue } : {}),
                      event_category: 'WhatsApp Calculadora',
                      revision_number: revNum,
                    },
                    data.tracking_config
                  );
                  trackClickAnalyticsEvent({
                    eventType: 'whatsapp_click',
                    modelId: model.id > 0 ? model.id : null,
                    modelName: calcModelLabel,
                    revisionNumber: revNum,
                  });
                }
                setScheduleTarget({
                  model,
                  summary,
                  includeOptionals: true,
                  revisionNumber: revNum,
                  revisionLabel: revLab,
                  revisionSubtitle: revSub,
                  calculatorContext,
                });
              }}
              onViewModelInTable={(modelId, revNum) => {
                if (visibleRevisionTabs.some((t) => t.revision_number === revNum)) {
                  setSelectedRevision(revNum);
                }
                handleQuickSelectModel(String(modelId));
              }}
              onTrackLead={(name, cat) => {
                if (
                  isEditMode ||
                  activeHtmlEditMode ||
                  isAdminLoggedIn ||
                  isAdminTelemetryBlocked()
                ) {
                  return;
                }
                trackAllPixelsLeadContact(
                  data.seo,
                  {
                    content_name: name,
                    content_category: cat || 'Calculadora de Revisões',
                    event_category: 'WhatsApp',
                  },
                  data.tracking_config
                );
              }}
            />
          </>
        );
      }

      case 'faq_section': {
        const faqTitleContent = getLocalizedContent('faq_title');
        const faqSubtitleContent = getLocalizedContent('faq_subtitle');
        const faqItems = orderedDisplayFaqs;
        const normalizeFaqText = (value: string) =>
          (value || '')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');
        const trimmedFaqSearch = normalizeFaqText(faqSearchQuery.trim());
        const searchTokens = trimmedFaqSearch
          .split(/[\s,;:.!?/\\|-]+/)
          .filter(Boolean);
        const indexedFaqs = faqItems.map((faq, idx) => {
          const isDynamicOptionalsFaq = faq.id === DYNAMIC_OPTIONALS_FAQ_ID;
          const translatedFaq = isDynamicOptionalsFaq
            ? { question: faq.question, answer: faq.answer }
            : translateFaqItem(faq.question, faq.answer, language);
          const savedFaqQ = isDynamicOptionalsFaq
            ? undefined
            : vbConfig.siteContent[`faq_q_${faq.id}`];
          const savedFaqA = isDynamicOptionalsFaq
            ? undefined
            : vbConfig.siteContent[`faq_a_${faq.id}`];
          const qEntry =
            language === 'pt'
              ? savedFaqQ
              : savedFaqQ && savedFaqQ.text.trim() !== faq.question.trim()
                ? savedFaqQ
                : undefined;
          const aEntry =
            language === 'pt'
              ? savedFaqA
              : savedFaqA && savedFaqA.text.trim() !== faq.answer.trim()
                ? savedFaqA
                : undefined;
          const displayQ = qEntry?.text?.trim() ? qEntry.text : translatedFaq.question;
          const displayA = aEntry?.text?.trim() ? aEntry.text : translatedFaq.answer;
          return {
            faq,
            isDynamicOptionalsFaq,
            originalIndex: idx,
            translatedFaq,
            savedFaqQ,
            savedFaqA,
            searchHaystack: normalizeFaqText(`${displayQ} ${displayA}`),
          };
        });
        const filteredFaqs =
          searchTokens.length > 0
            ? indexedFaqs.filter((item) =>
                searchTokens.every((token) => item.searchHaystack.includes(token))
              )
            : indexedFaqs;
        const FAQ_INITIAL_LIMIT = 10;
        const hasMoreThanLimit = !trimmedFaqSearch && !isEditMode && filteredFaqs.length > FAQ_INITIAL_LIMIT;
        const visibleFaqs =
          hasMoreThanLimit && !showAllFaqs
            ? filteredFaqs.slice(0, FAQ_INITIAL_LIMIT)
            : filteredFaqs;
        const hiddenFaqCount = Math.max(0, filteredFaqs.length - FAQ_INITIAL_LIMIT);

        const faqSearchPlaceholder =
          language === 'en'
            ? 'Search your question (e.g. warranty, mileage, oil...)'
            : language === 'es'
              ? 'Buscar tu duda (ej.: garantía, plazo, aceite...)'
              : 'Pesquisar dúvida (ex.: garantia, prazo, óleo...)';
        const faqShowMoreLabel =
          language === 'en'
            ? `Show more questions (+${hiddenFaqCount})`
            : language === 'es'
              ? `Ver más preguntas (+${hiddenFaqCount})`
              : `Ver mais perguntas (+${hiddenFaqCount})`;
        const faqShowLessLabel =
          language === 'en'
            ? 'Show fewer questions'
            : language === 'es'
              ? 'Ver menos preguntas'
              : 'Ver menos perguntas';
        const faqEmptyText =
          language === 'en'
            ? 'No questions matched your search.'
            : language === 'es'
              ? 'No se encontraron preguntas para tu búsqueda.'
              : 'Nenhuma dúvida encontrada para essa pesquisa.';
        const faqClearSearchText =
          language === 'en'
            ? 'Clear search'
            : language === 'es'
              ? 'Limpiar búsqueda'
              : 'Limpar pesquisa';

        return (
          <section
            id="perguntas-frequentes"
            aria-labelledby="faq-section-heading"
            className="w-full scroll-mt-24 border-t border-border/60 bg-transparent py-10 sm:py-14"
          >
            <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mb-7 flex flex-col gap-4 border-b border-border/70 pb-5 md:flex-row md:items-end md:justify-between">
              <div id="faq-section-heading" className="min-w-0 flex-1">
                <EditableText
                  as="h2"
                  textKey="faq_title"
                  defaultText={faqTitleContent.defaultText}
                  entry={faqTitleContent.entry}
                  isEditMode={isEditMode}
                  onCommit={handleCommitText}
                  className="block font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl"
                />
                <EditableText
                  as="p"
                  textKey="faq_subtitle"
                  defaultText={faqSubtitleContent.defaultText}
                  entry={faqSubtitleContent.entry}
                  isEditMode={isEditMode}
                  onCommit={handleCommitText}
                  className="mt-1.5 block text-sm leading-relaxed text-ink-muted sm:text-base"
                />
              </div>

              {/* Balão de pesquisa ao lado de Dúvidas Frequentes */}
              <div className="w-full shrink-0 md:w-80 lg:w-[340px]">
                <label htmlFor="faq-search-input" className="sr-only">
                  {faqSearchPlaceholder}
                </label>
                <div className="glass-card flex items-center gap-2 rounded-full border px-4 py-2.5 transition-all focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/15">
                  <Search className="h-4 w-4 shrink-0 text-gray-600 dark:text-gray-300" />
                  <input
                    id="faq-search-input"
                    type="search"
                    value={faqSearchQuery}
                    onChange={(e) => setFaqSearchQuery(e.target.value)}
                    placeholder={faqSearchPlaceholder}
                    className="w-full min-w-0 bg-transparent text-sm font-normal text-ink placeholder:text-gray-600 dark:placeholder:text-gray-300 focus:outline-none"
                  />
                  {faqSearchQuery.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={() => setFaqSearchQuery('')}
                      aria-label={faqClearSearchText}
                      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-gray-600 transition-colors hover:bg-surface hover:text-ink dark:text-gray-300"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {visibleFaqs.length === 0 ? (
              <div className="glass-card rounded-2xl border p-6 text-center">
                <p className="text-sm font-normal text-gray-600 dark:text-gray-300">
                  {faqEmptyText}
                </p>
                <button
                  type="button"
                  onClick={() => setFaqSearchQuery('')}
                  className="glass-pill mt-3 inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-brand hover:text-brand-text"
                >
                  {faqClearSearchText}
                </button>
              </div>
            ) : (
              <div className="space-y-3.5" role="presentation">
                {visibleFaqs.map(
                  (
                    {
                      faq,
                      isDynamicOptionalsFaq,
                      originalIndex,
                      translatedFaq,
                      savedFaqQ,
                      savedFaqA,
                    },
                    visibleIdx
                  ) => {
                    const isOpen = openFaqId === faq.id;
                    const itemNumber = String(originalIndex + 1).padStart(2, '0');
                    const triggerId = `faq-trigger-${faq.id}`;
                    const panelId = `faq-panel-${faq.id}`;
                    const qEntry =
                      language === 'pt'
                        ? savedFaqQ
                        : savedFaqQ && savedFaqQ.text.trim() !== faq.question.trim()
                          ? savedFaqQ
                          : undefined;
                    const aEntry =
                      language === 'pt'
                        ? savedFaqA
                        : savedFaqA && savedFaqA.text.trim() !== faq.answer.trim()
                          ? savedFaqA
                          : undefined;
                    return (
                      <article
                        key={faq.id}
                        className={`glass-card rounded-2xl border transition-all duration-200 ${
                          isOpen
                            ? 'faq-item-active'
                            : 'hover:border-brand/45'
                        }`}
                      >
                        <h3 className="m-0">
                          <button
                            ref={(el) => {
                              faqButtonRefs.current[visibleIdx] = el;
                            }}
                            id={triggerId}
                            type="button"
                            aria-expanded={isOpen}
                            aria-controls={panelId}
                            onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                            onKeyDown={(e) => handleFaqKeyDown(e, visibleIdx, visibleFaqs.length)}
                            className="group flex w-full cursor-pointer items-center justify-between gap-4 rounded-2xl px-4 py-4 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-card sm:gap-5 sm:px-6 sm:py-5"
                          >
                            <div className="flex min-w-0 flex-1 items-center gap-3.5 sm:gap-5">
                              <span
                                aria-hidden="true"
                                className={`shrink-0 font-display text-2xl font-extrabold leading-none tracking-tight tabular-nums transition-all duration-200 sm:min-w-[2.75rem] sm:text-[28px] ${
                                  isOpen
                                    ? 'translate-x-0.5 text-brand-text'
                                    : 'text-ink-muted/65 group-hover:translate-x-0.5 group-hover:text-brand-text group-focus-visible:translate-x-0.5 group-focus-visible:text-brand-text'
                                }`}
                              >
                                {itemNumber}
                              </span>
                              {isDynamicOptionalsFaq ? (
                                <span
                                  className={`flex-1 text-sm font-bold leading-snug transition-colors sm:text-base ${
                                    isOpen
                                      ? 'text-brand-text'
                                      : 'text-ink group-hover:text-brand-text group-focus-visible:text-brand-text'
                                  }`}
                                >
                                  {translatedFaq.question}
                                </span>
                              ) : (
                                <EditableText
                                  textKey={`faq_q_${faq.id}`}
                                  defaultText={translatedFaq.question}
                                  entry={qEntry}
                                  isEditMode={isEditMode}
                                  onCommit={handleCommitText}
                                  className={`flex-1 text-sm font-bold leading-snug transition-colors sm:text-base ${
                                    isOpen
                                      ? 'text-brand-text'
                                      : 'text-ink group-hover:text-brand-text group-focus-visible:text-brand-text'
                                  }`}
                                />
                              )}
                            </div>
                            <span
                              aria-hidden="true"
                              className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-all duration-200 ${
                                isOpen
                                  ? 'border-brand/35 bg-brand-soft text-brand-text'
                                  : 'border-border bg-surface text-ink-muted group-hover:border-brand/35 group-hover:bg-brand-soft/60 group-hover:text-brand-text group-focus-visible:border-brand/35 group-focus-visible:text-brand-text'
                              }`}
                            >
                              <ChevronDown
                                className={`faq-chevron h-4 w-4 transition-transform duration-300 ease-out ${
                                  isOpen ? 'rotate-180' : ''
                                }`}
                              />
                            </span>
                          </button>
                        </h3>
                        <div
                          id={panelId}
                          role="region"
                          aria-labelledby={triggerId}
                          aria-hidden={!isOpen}
                          className={`faq-accordion-panel ${
                            isOpen ? 'faq-accordion-panel--open' : ''
                          }`}
                        >
                          <div className="overflow-hidden">
                            <div className="border-t border-border/75 px-4 pt-3.5 pb-5 text-sm leading-relaxed text-ink-muted sm:px-6 sm:pl-[5.5rem] sm:pb-6">
                              {isDynamicOptionalsFaq ? (
                                <div className="space-y-2.5">
                                  <p>{dict.dynamicOptionalsFaqIntro}</p>
                                  {optionalRecommendations.length > 0 && (
                                    <ul className="list-disc space-y-1.5 pl-5">
                                      {optionalRecommendations.map((item) => (
                                        <li key={item.code}>
                                          <strong className="font-semibold text-ink">
                                            {translatePartDescription(item.name, language)}:
                                          </strong>{' '}
                                          <span>{item.reason}</span>
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                  <p>{dict.dynamicOptionalsFaqClosing}</p>
                                </div>
                              ) : (
                                <EditableText
                                  as="p"
                                  textKey={`faq_a_${faq.id}`}
                                  defaultText={translatedFaq.answer}
                                  entry={aEntry}
                                  isEditMode={isEditMode}
                                  onCommit={handleCommitText}
                                />
                              )}
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  }
                )}
              </div>
            )}

            {hasMoreThanLimit && (
              <div className="mt-6 flex justify-center">
                <button
                  type="button"
                  onClick={() => setShowAllFaqs((prev) => !prev)}
                  className="glass-pill inline-flex items-center gap-2 whitespace-nowrap rounded-full border px-5 py-2.5 text-sm font-semibold text-ink shadow-xs transition-colors hover:border-brand hover:text-brand-text"
                >
                  <span>{showAllFaqs ? faqShowLessLabel : faqShowMoreLabel}</span>
                  <ChevronDown
                    className={`h-4 w-4 transition-transform duration-200 ${
                      showAllFaqs ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              </div>
            )}
            </div>
          </section>
        );
      }

      case 'units_map': {
        const unitsEyebrow = getLocalizedContent('units_eyebrow');
        const unitsTitle = getLocalizedContent('units_title');
        const unitsSubtitle = getLocalizedContent('units_subtitle');
        return (
          <ErrorBoundary compact screenName="Unidades e Mapa" fallback={null}>
            {shouldMountUnits ? (
              <Suspense
                fallback={
                  <section
                    id="unidades"
                    className="min-h-[540px] border-t border-border/60 bg-transparent py-16"
                  />
                }
              >
                <UnitsMapSection
                  units={data.seo?.units || []}
                  mapsActive={data.maps_config?.active ?? true}
                  mapsApiKey={data.maps_config?.api_key || ''}
                  language={language}
                  onTrackUnitsClick={(detail) => {
                    if (
                      isEditMode ||
                      activeHtmlEditMode ||
                      isAdminLoggedIn ||
                      isAdminTelemetryBlocked()
                    ) {
                      return;
                    }
                    const unitSlug = detail?.includes(':') ? detail.split(':')[1] : '';
                    const matchedUnit = unitSlug
                      ? (data.seo?.units || []).find((u) => u.id === unitSlug)
                      : undefined;
                    const activeEntry = computedModels[safeCarouselIndex] ?? null;
                    const activeValue = activeEntry
                      ? activeEntry.summary.totalWithOptionals ||
                        activeEntry.summary.totalWithoutOptionals
                      : undefined;
                    trackAllPixelsLeadContact(
                      data.seo,
                      {
                        content_name: matchedUnit
                          ? `Como chegar - ${matchedUnit.name}`
                          : detail
                            ? `Unidades (${detail})`
                            : 'Unidades e Como Chegar',
                        content_category: matchedUnit?.city || 'Unidades',
                        model_name: activeEntry ? `Honda ${activeEntry.model.name}` : 'Geral',
                        revision: revisionLabel,
                        revision_number: selectedRevision,
                        unit_name: matchedUnit?.name || detail || 'Unidades',
                        ...(activeValue !== undefined ? { value: activeValue } : {}),
                        event_category: 'Como Chegar',
                      },
                      data.tracking_config
                    );
                    trackClickAnalyticsEvent({
                      eventType: 'units_click',
                      modelId: activeEntry?.model.id ?? null,
                      modelName: matchedUnit
                        ? `Como chegar: ${matchedUnit.name}`
                        : detail
                          ? `Unidades (${detail})`
                          : 'Unidades e Mapa',
                      revisionNumber: selectedRevision,
                    });
                  }}
                  renderEyebrow={() => (
                    <EditableText
                      as="p"
                      textKey="units_eyebrow"
                      defaultText={unitsEyebrow.defaultText}
                      entry={unitsEyebrow.entry}
                      isEditMode={isEditMode}
                      onCommit={handleCommitText}
                      className="text-xs font-bold uppercase tracking-widest text-brand-text"
                    />
                  )}
                  renderTitle={() => (
                    <EditableText
                      as="h2"
                      textKey="units_title"
                      defaultText={unitsTitle.defaultText}
                      entry={unitsTitle.entry}
                      isEditMode={isEditMode}
                      onCommit={handleCommitText}
                      className="mt-1 block text-2xl font-bold tracking-tight text-ink sm:text-3xl"
                    />
                  )}
                  renderSubtitle={() => (
                    <EditableText
                      as="p"
                      textKey="units_subtitle"
                      defaultText={unitsSubtitle.defaultText}
                      entry={unitsSubtitle.entry}
                      isEditMode={isEditMode}
                      onCommit={handleCommitText}
                      className="mt-1.5 block text-sm text-ink-muted"
                    />
                  )}
                />
              </Suspense>
            ) : (
              <section
                id="unidades"
                className="w-full min-h-[540px] border-t border-border/60 bg-transparent py-16"
              >
                <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
                  <p className="text-xs font-bold uppercase tracking-widest text-brand-text">
                    {unitsEyebrow.entry?.text || unitsEyebrow.defaultText}
                  </p>
                  <h2 className="mt-1 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                    {unitsTitle.entry?.text || unitsTitle.defaultText}
                  </h2>
                  <p className="mt-1.5 text-sm text-ink-muted">
                    {unitsSubtitle.entry?.text || unitsSubtitle.defaultText}
                  </p>
                </div>
              </section>
            )}
          </ErrorBoundary>
        );
      }

      case 'footer': {
        const footerSocial = getLocalizedContent('footer_social_label');
        const footerHoursTitle = getLocalizedContent('footer_hours_title');
        const footerHoursWeekdays = getLocalizedContent('footer_hours_weekdays');
        const footerHoursSaturday = getLocalizedContent('footer_hours_saturday');
        const footerPoliciesTitle = getLocalizedContent('footer_policies_title');
        const footerDisclaimer = getLocalizedContent('footer_disclaimer');
        const footerSlogan = getLocalizedContent('footer_slogan');
        const footerCredits = getLocalizedContent('footer_credits');
        const unitCnpjsText = (data.seo?.units || [])
          .filter((u) => u.cnpj && u.cnpj.trim())
          .map((u) => `${u.city || u.name}: CNPJ ${u.cnpj.trim()}`)
          .join(' · ');
        return (
          <footer className="w-full border-t border-border/70 bg-card/55 backdrop-blur-md text-ink-muted">
            <div className="mx-auto w-full max-w-7xl px-4 pt-12 pb-24 sm:px-6 sm:pb-20 lg:px-8">
              <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
                {/* Coluna 1: Logo + Redes + Tema escuro */}
                <div>
                  <div className="inline-flex items-center gap-3">
                    {effectiveLogoUrl && !logoLoadFailed ? (
                      <img
                        src={effectiveLogoUrl}
                        alt={data.seo.logo_alt || 'RODALEVE'}
                        width={147}
                        height={36}
                        loading="lazy"
                        decoding="async"
                        onError={() => setLogoLoadFailed(true)}
                        className="h-9 w-auto object-contain"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <EditableText
                        textKey="footer_brand_text"
                        defaultText={DEFAULT_SITE_CONTENT.footer_brand_text}
                        entry={vbConfig.siteContent.footer_brand_text}
                        isEditMode={isEditMode}
                        onCommit={handleCommitText}
                        className="font-display text-2xl font-extrabold tracking-tight text-brand-text"
                      />
                    )}
                    {isEditMode && (
                      <button
                        type="button"
                        onClick={() =>
                          setImageModal({
                            kind: 'logo',
                            title: 'Logo Principal (Cabeçalho e Rodapé)',
                            currentUrl: effectiveLogoUrl,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-ink px-2.5 py-1 text-[11px] font-bold text-on-ink hover:bg-brand hover:text-on-brand"
                      >
                        <ImageIcon className="h-3 w-3" />
                        Trocar Imagem
                      </button>
                    )}
                  </div>
                  <EditableText
                    as="p"
                    textKey="footer_social_label"
                    defaultText={footerSocial.defaultText}
                    entry={footerSocial.entry}
                    isEditMode={isEditMode}
                    onCommit={handleCommitText}
                    className="mt-3 block text-sm text-ink-muted"
                  />
                  <div className="mt-2.5 flex items-center gap-3">
                    <a
                      href={data.seo.instagram_url || 'https://instagram.com'}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Instagram Rodaleve"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-card transition-all hover:-translate-y-0.5 hover:border-[#E1306C]/50 hover:shadow-sm"
                    >
                      <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                        <defs>
                          <linearGradient id="rodaleve-ig-grad" x1="0%" y1="100%" x2="100%" y2="0%">
                            <stop offset="0%" stopColor="#F58529" />
                            <stop offset="35%" stopColor="#DD2A7B" />
                            <stop offset="70%" stopColor="#8134AF" />
                            <stop offset="100%" stopColor="#515BD4" />
                          </linearGradient>
                        </defs>
                        <rect x="2" y="2" width="20" height="20" rx="5.5" fill="url(#rodaleve-ig-grad)" />
                        <rect
                          x="5.5"
                          y="5.5"
                          width="13"
                          height="13"
                          rx="3.6"
                          fill="none"
                          stroke="#FFFFFF"
                          strokeWidth="1.7"
                        />
                        <circle
                          cx="12"
                          cy="12"
                          r="3.1"
                          fill="none"
                          stroke="#FFFFFF"
                          strokeWidth="1.7"
                        />
                        <circle cx="15.8" cy="8.2" r="0.95" fill="#FFFFFF" />
                      </svg>
                    </a>
                    <a
                      href={data.seo.youtube_url || 'https://youtube.com'}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="YouTube Rodaleve"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-card transition-all hover:-translate-y-0.5 hover:border-[#FF0000]/50 hover:shadow-sm"
                    >
                      <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#FF0000"
                          d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 12a29 29 0 0 0 .46 5.58 2.78 2.78 0 0 0 1.94 2c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2A29 29 0 0 0 23 12a29 29 0 0 0-.46-5.58Z"
                        />
                        <path fill="#FFFFFF" d="M9.75 15.02 15.5 12 9.75 8.98v6.04Z" />
                      </svg>
                    </a>
                    <a
                      href={
                        data.seo.facebook_url ||
                        'https://www.facebook.com/concessionariarodaleve/'
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Facebook Rodaleve"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-card transition-all hover:-translate-y-0.5 hover:border-[#1877F2]/50 hover:shadow-sm"
                    >
                      <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                        <circle cx="12" cy="12" r="10" fill="#1877F2" />
                        <path
                          fill="#FFFFFF"
                          d="M15.12 12.78l.45-2.9h-2.78V8c0-.8.39-1.57 1.64-1.57h1.27V3.96s-1.15-.2-2.26-.2c-2.3 0-3.81 1.4-3.81 3.92v2.2H7.08v2.9h2.55v7.02a10.2 10.2 0 0 0 3.16 0v-7.02h2.33Z"
                        />
                      </svg>
                    </a>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleDarkMode}
                    className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-ink-muted underline-offset-4 hover:text-ink hover:underline"
                  >
                    {darkMode ? (
                      <>
                        <Sun className="h-3.5 w-3.5" />
                        {dict.lightTheme}
                      </>
                    ) : (
                      <>
                        <Moon className="h-3.5 w-3.5" />
                        {dict.darkTheme}
                      </>
                    )}
                  </button>
                </div>

                {/* Coluna 2: Horários de Funcionamento */}
                <div>
                  <EditableText
                    as="h3"
                    textKey="footer_hours_title"
                    defaultText={footerHoursTitle.defaultText}
                    entry={footerHoursTitle.entry}
                    isEditMode={isEditMode}
                    onCommit={handleCommitText}
                    className="text-sm font-bold text-ink"
                  />
                  <ul className="mt-3 space-y-1.5 text-sm text-ink-muted">
                    <li>
                      <EditableText
                        textKey="footer_hours_weekdays"
                        defaultText={footerHoursWeekdays.defaultText}
                        entry={footerHoursWeekdays.entry}
                        isEditMode={isEditMode}
                        onCommit={handleCommitText}
                      />
                    </li>
                    <li>
                      <EditableText
                        textKey="footer_hours_saturday"
                        defaultText={footerHoursSaturday.defaultText}
                        entry={footerHoursSaturday.entry}
                        isEditMode={isEditMode}
                        onCommit={handleCommitText}
                      />
                    </li>
                    <li className="pt-1 font-semibold text-ink">
                      WhatsApp:{' '}
                      <a
                        href={buildWhatsAppUrl(primaryWhatsAppNumber)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          if (
                            isEditMode ||
                            activeHtmlEditMode ||
                            isAdminLoggedIn ||
                            isAdminTelemetryBlocked()
                          ) {
                            return;
                          }
                          const activeEntry = computedModels[safeCarouselIndex] ?? null;
                          const activeValue = activeEntry
                            ? activeEntry.summary.totalWithOptionals ||
                              activeEntry.summary.totalWithoutOptionals
                            : undefined;
                          trackAllPixelsLeadContact(
                            data.seo,
                            {
                              content_name: activeEntry
                                ? `Honda ${activeEntry.model.name}`
                                : 'WhatsApp Rodapé',
                              content_category: revisionLabel,
                              model_name: activeEntry
                                ? `Honda ${activeEntry.model.name}`
                                : 'WhatsApp Rodapé',
                              revision: revisionLabel,
                              revision_number: selectedRevision,
                              unit_name: data.seo?.units?.[0]?.name || 'Unidades Rodaleve',
                              ...(activeValue !== undefined ? { value: activeValue } : {}),
                              event_category: 'WhatsApp',
                            },
                            data.tracking_config
                          );
                          trackClickAnalyticsEvent({
                            eventType: 'top_whatsapp_click',
                            modelId: activeEntry?.model.id ?? null,
                            modelName: activeEntry
                              ? `Honda ${activeEntry.model.name}`
                              : 'WhatsApp Rodapé',
                            revisionNumber: selectedRevision,
                          });
                        }}
                        className="tabular-nums text-brand-text hover:underline"
                      >
                        {primaryWhatsAppNumber}
                      </a>
                    </li>
                  </ul>
                </div>

                {/* Coluna 3: Políticas e Termos */}
                <div>
                  <EditableText
                    as="h3"
                    textKey="footer_policies_title"
                    defaultText={footerPoliciesTitle.defaultText}
                    entry={footerPoliciesTitle.entry}
                    isEditMode={isEditMode}
                    onCommit={handleCommitText}
                    className="text-sm font-bold text-ink"
                  />
                  <div className="mt-3 flex flex-wrap gap-4 text-sm">
                    <a
                      href="/privacidade"
                      onClick={(e) => {
                        e.preventDefault();
                        openPrivacyPolicyModal();
                      }}
                      className="text-ink-muted underline-offset-4 hover:text-brand-text hover:underline"
                    >
                      {dict.privacyPolicy}
                    </a>
                    <button
                      type="button"
                      onClick={() => setLegalModal('terms')}
                      className="cursor-pointer text-ink-muted underline-offset-4 hover:text-brand-text hover:underline"
                    >
                      {dict.termsOfUse}
                    </button>
                    <button
                      type="button"
                      onClick={triggerOpenCookieBanner}
                      className="cursor-pointer text-ink-muted underline-offset-4 hover:text-brand-text hover:underline"
                    >
                      {dict.manageCookies}
                    </button>
                  </div>
                  <EditableText
                    as="p"
                    textKey="footer_disclaimer"
                    defaultText={footerDisclaimer.defaultText}
                    entry={footerDisclaimer.entry}
                    isEditMode={isEditMode}
                    onCommit={handleCommitText}
                    className="mt-3 block text-xs leading-relaxed text-ink-muted"
                  />
                  {unitCnpjsText && (
                    <p className="mt-2 font-mono text-[11px] leading-relaxed text-ink-muted/80">
                      {unitCnpjsText}
                    </p>
                  )}
                </div>
              </div>

              {/* Faixa inferior */}
              <div className="mt-10 grid grid-cols-1 items-center gap-3 border-t border-border pt-6 text-center text-xs text-ink-muted sm:grid-cols-3">
                <div className="sm:text-left">
                  <EditableText
                    as="p"
                    textKey="footer_slogan"
                    defaultText={footerSlogan.defaultText}
                    entry={footerSlogan.entry}
                    isEditMode={isEditMode}
                    onCommit={handleCommitText}
                    className="font-bold tracking-wide text-ink"
                  />
                </div>
                <div className="flex justify-center">
                  <FooterClock />
                </div>
                <p className="sm:text-right">
                  <EditableText
                    textKey="footer_credits"
                    defaultText={footerCredits.defaultText}
                    entry={
                      language === 'pt'
                        ? vbConfig.siteContent?.footer_credits
                          ? {
                              ...vbConfig.siteContent.footer_credits,
                              text:
                                (vbConfig.siteContent.footer_credits.text || '')
                                  .replace(/\s*Zarvic Marketing\s*[–-]?\s*/gi, '')
                                  .trim() || DEFAULT_SITE_CONTENT.footer_credits,
                            }
                          : undefined
                        : footerCredits.entry
                    }
                    isEditMode={isEditMode}
                    onCommit={handleCommitText}
                  />{' '}
                  <a
                    href="https://api.whatsapp.com/send?phone=5577981677591&text=Ola%20tudo%20bem%20Vi%20o%20site%20da%20Rodaleve%20e%20achei%20muito%20bem%20estruturado%20Tenho%20um%20negocio%20e%20gostaria%20de%20solicitar%20um%20orcamento%20para%20criar%20um%20site%20completo%20para%20a%20minha%20empresa%20Podemos%20conversar%20sobre%20possibilidades%20prazos%20e%20valores"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-ink-muted underline-offset-4 transition-colors hover:text-brand-text hover:underline"
                  >
                    Zarvic Marketing
                  </a>
                  {isAdminLoggedIn && (
                    <>
                      {' · '}
                      <a
                        href="/gestor"
                        onClick={(e) => {
                          e.preventDefault();
                          onNavigate('/gestor');
                        }}
                        className="font-semibold text-ink-muted underline-offset-4 hover:text-brand-text hover:underline"
                      >
                        {dict.gestorLink}
                      </a>
                    </>
                  )}
                </p>
              </div>
            </div>
          </footer>
        );
      }

      case 'custom': {
        const custom = block.customData;
        if (!custom) return null;
        const isRed = custom.theme === 'red';
        const isGray = custom.theme === 'gray';
        const customSectionHtml = vbConfig.htmlOverrides?.[`section_html_${block.id}`]?.trim();
        return (
          <section className="w-full bg-transparent py-6">
            <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
              <div
              className={`overflow-hidden rounded-2xl border p-6 sm:p-8 ${
                isRed
                  ? 'border-brand bg-brand text-on-brand'
                  : isGray
                    ? 'glass-soft text-ink'
                    : 'glass-card text-ink'
              }`}
            >
              <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
                {customSectionHtml ? (
                  <SafeHtml
                    html={customSectionHtml}
                    className={`min-w-0 flex-1 space-y-2 text-sm leading-relaxed [&_a]:underline ${
                      isRed ? 'text-on-brand' : 'text-ink [&_a]:text-brand-text'
                    }`}
                  />
                ) : (
                <div className="flex-1 space-y-2">
                  {custom.badge !== undefined && (
                    <EditableText
                      as="p"
                      textKey={`custom_badge_${block.id}`}
                      defaultText={custom.badge}
                      entry={vbConfig.siteContent[`custom_badge_${block.id}`]}
                      isEditMode={isEditMode}
                      onCommit={handleCommitText}
                      className={`text-xs font-bold uppercase tracking-widest ${
                        isRed ? 'text-on-brand' : 'text-brand-text'
                      }`}
                    />
                  )}
                  <EditableText
                    as="h2"
                    textKey={`custom_title_${block.id}`}
                    defaultText={custom.title}
                    entry={vbConfig.siteContent[`custom_title_${block.id}`]}
                    isEditMode={isEditMode}
                    onCommit={handleCommitText}
                    className="block font-display text-2xl font-extrabold tracking-tight"
                  />
                  <EditableText
                    as="p"
                    textKey={`custom_body_${block.id}`}
                    defaultText={custom.body}
                    entry={vbConfig.siteContent[`custom_body_${block.id}`]}
                    isEditMode={isEditMode}
                    onCommit={handleCommitText}
                    className={`block text-sm leading-relaxed ${
                      isRed ? 'text-on-brand' : 'text-ink-muted'
                    }`}
                  />
                  {custom.cta_label && (
                    <div className="pt-2">
                      <a
                        href={custom.cta_url || buildWhatsAppUrl(primaryWhatsAppNumber)}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => {
                          if (isEditMode) e.preventDefault();
                        }}
                        className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold transition-colors ${
                          isRed
                            ? 'bg-card text-brand-text hover:bg-surface'
                            : 'bg-brand text-on-brand hover:bg-brand-hover'
                        }`}
                      >
                        <EditableText
                          textKey={`custom_cta_${block.id}`}
                          defaultText={custom.cta_label}
                          entry={vbConfig.siteContent[`custom_cta_${block.id}`]}
                          isEditMode={isEditMode}
                          onCommit={handleCommitText}
                        />
                      </a>
                    </div>
                  )}
                </div>
                )}

                {(custom.image_url || isEditMode) && (
                  <div className="relative flex w-full shrink-0 flex-col items-center justify-center md:w-64">
                    {custom.image_url ? (
                      <img
                        src={custom.image_url}
                        alt={custom.title}
                        width={512}
                        height={352}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="max-h-44 w-full rounded-xl object-contain"
                      />
                    ) : (
                      isEditMode && (
                        <div className="flex h-28 w-full items-center justify-center rounded-xl border border-dashed border-current/30 text-xs opacity-70">
                          Imagem opcional
                        </div>
                      )
                    )}
                    {isEditMode && (
                      <button
                        type="button"
                        onClick={() =>
                          setImageModal({
                            kind: 'custom_block',
                            blockId: block.id,
                            title: `Imagem do bloco "${block.label}"`,
                            currentUrl: custom.image_url || '',
                          })
                        }
                        className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1 text-[11px] font-bold text-on-ink shadow hover:bg-brand hover:text-on-brand"
                      >
                        <ImageIcon className="h-3 w-3" />
                        Trocar Imagem
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
            </div>
          </section>
        );
      }

      default:
        return null;
    }
  };

  return (
    <HtmlEditorProvider
      value={{
        isHtmlEditMode: activeHtmlEditMode,
        htmlOverrides: vbConfig.htmlOverrides || {},
        onOpenHtmlEditor: (key, text) => openHtmlModalForKey(key, text),
      }}
    >
      <div
        className={`relative min-h-screen transition-colors ${
          isEditMode || activeHtmlEditMode
            ? 'bg-surface-neutral pt-[54px]'
            : 'bg-surface text-ink'
        }`}
      >
        {/* Halos ambientais suaves Glass Board */}
        <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
          <div className="absolute -top-28 -left-24 h-80 w-80 rounded-full bg-brand/[0.045] blur-[110px]" />
          <div className="absolute top-1/3 right-[-6rem] h-80 w-80 rounded-full bg-sky-400/[0.045] blur-[110px]" />
          <div className="absolute bottom-[-6rem] left-1/3 h-72 w-72 rounded-full bg-amber-300/[0.035] blur-[110px]" />
        </div>
        {/* Visual Editor Fixed Top Toolbar */}
        {isEditMode && (
          <Suspense fallback={null}>
            <VisualEditorToolbar
              canUndo={undoStack.length > 0}
              canRedo={redoStack.length > 0}
              viewport={viewport}
              saving={savingVisual}
              hasUnsavedChanges={hasUnsavedChanges}
              autoSaveEnabled={autoSaveEnabled}
              autoSaveStatus={autoSaveStatus}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onChangeViewport={setViewport}
              onOpenAddBlock={() => {
                setAddBlockAfterIndex(null);
                setIsAddBlockOpen(true);
              }}
              onEditFavicon={() =>
                setImageModal({
                  kind: 'favicon',
                  title: 'Favicon do Site (ícone da aba)',
                  currentUrl: effectiveFaviconUrl,
                })
              }
              onRestoreDefaultOrder={handleRestoreDefaultOrder}
              onRestoreDefault={handleRestoreDefault}
              onBackToGestor={onExitEditModeToGestor}
              onSaveAndPublish={handleSaveAndPublish}
            />
          </Suspense>
        )}

        {/* In-Page HTML Editor Fixed Top Toolbar (Admin Only) */}
        {activeHtmlEditMode && (
          <div className="fixed inset-x-0 top-0 z-50 border-b border-border/30 bg-[#111827]/95 text-white shadow-xl backdrop-blur">
            <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-2 px-3 py-2 sm:px-5">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="inline-flex items-center gap-2 rounded-lg border border-brand/40 bg-brand/20 px-2.5 py-1.5 text-xs font-bold text-white">
                  <Code2 className="h-3.5 w-3.5 text-brand" />
                  <span>Modo Edição HTML na Página</span>
                </div>
                <span className="hidden text-xs text-white/75 md:inline">
                  Clique em qualquer texto, aviso, seção ou modelo do site para editar o HTML e salvar na hora.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onExitHtmlEditModeToGestor
                      ? onExitHtmlEditModeToGestor()
                      : onNavigate('/gestor?tab=editor_html')
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  Editor HTML no Gestor
                </button>
                <button
                  type="button"
                  onClick={() => (onExitHtmlEditMode ? onExitHtmlEditMode() : onNavigate('/'))}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-bold text-on-brand shadow-sm transition-colors hover:bg-brand-hover"
                >
                  <X className="h-3.5 w-3.5" />
                  Sair do Modo HTML
                </button>
              </div>
            </div>
          </div>
        )}

      {/* Main Preview Canvas (switches width smoothly between Desktop and Mobile in edit mode) */}
      <div
        className={
          isEditMode && viewport === 'mobile'
            ? 'relative z-10 mx-auto my-6 max-w-[390px] overflow-x-hidden rounded-[28px] border-4 border-ink bg-surface text-ink shadow-2xl'
            : 'relative z-10 min-h-screen bg-transparent text-ink'
        }
      >
        {/* 1. Cabeçalho fixo no topo com Glassmorphism */}
        <header
          className={`${
            isEditMode ? 'relative' : 'sticky top-0'
          } glass-header z-50 w-full border-b transition-shadow duration-200 ${
            isScrolled && !isEditMode ? 'shadow-sm' : ''
          }`}
        >
          <div
            className={`mx-auto flex w-full max-w-7xl items-center justify-between gap-2 px-4 sm:h-16 sm:gap-4 sm:px-6 lg:px-8 ${
              isAdminLoggedIn ? 'min-h-16 flex-wrap py-2 sm:flex-nowrap sm:py-0' : 'h-16'
            }`}
          >
            <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
              <a
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  if (!isEditMode) handleNavClick('revisoes');
                }}
                className="flex items-center gap-2"
              >
                {effectiveLogoUrl && !logoLoadFailed ? (
                  <img
                    src={effectiveLogoUrl}
                    alt={data.seo.logo_alt || 'RODALEVE'}
                    width={131}
                    height={32}
                    loading="eager"
                    decoding="async"
                    fetchPriority="high"
                    onError={() => setLogoLoadFailed(true)}
                    className="h-8 w-auto object-contain"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <EditableText
                    textKey="header_brand_text"
                    defaultText={DEFAULT_SITE_CONTENT.header_brand_text}
                    entry={vbConfig.siteContent.header_brand_text}
                    isEditMode={isEditMode}
                    onCommit={handleCommitText}
                    className="font-display text-xl font-extrabold tracking-tight text-brand-text"
                  />
                )}
              </a>
              {isEditMode && (
                <button
                  type="button"
                  onClick={() =>
                    setImageModal({
                      kind: 'logo',
                      title: 'Logo Principal do Site',
                      currentUrl: effectiveLogoUrl,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-neutral px-2 py-1 text-[10px] font-bold text-ink hover:bg-brand hover:text-on-brand"
                >
                  <ImageIcon className="h-3 w-3" />
                  Trocar Imagem
                </button>
              )}
            </div>

            <nav className="hidden items-center gap-3 md:flex lg:gap-6">
              {(() => {
                const navRev = getLocalizedContent('nav_revisions');
                const navCalc = getLocalizedContent('nav_calculator');
                const navFaq = getLocalizedContent('nav_faq');
                const navUnits = getLocalizedContent('nav_units');
                return (
                  <>
                    <button
                      type="button"
                      onClick={() => handleNavClick('revisoes')}
                      className={`whitespace-nowrap border-b-2 py-5 text-sm font-semibold transition-colors ${
                        activeNav === 'revisoes' && heroTab === 'tabela'
                          ? 'border-brand text-ink'
                          : 'border-transparent text-ink-muted hover:text-ink'
                      }`}
                    >
                      <EditableText
                        textKey="nav_revisions"
                        defaultText={navRev.defaultText}
                        entry={navRev.entry}
                        isEditMode={isEditMode}
                        onCommit={handleCommitText}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavClick('calculadora')}
                      className={`whitespace-nowrap border-b-2 py-5 text-sm font-semibold transition-colors ${
                        activeNav === 'calculadora' || heroTab === 'calculadora'
                          ? 'border-brand text-ink'
                          : 'border-transparent text-ink-muted hover:text-ink'
                      }`}
                    >
                      <EditableText
                        textKey="nav_calculator"
                        defaultText={navCalc.defaultText}
                        entry={navCalc.entry}
                        isEditMode={isEditMode}
                        onCommit={handleCommitText}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavClick('faq')}
                      className={`whitespace-nowrap border-b-2 py-5 text-sm font-semibold transition-colors ${
                        activeNav === 'faq' || heroTab === 'faq'
                          ? 'border-brand text-ink'
                          : 'border-transparent text-ink-muted hover:text-ink'
                      }`}
                    >
                      <EditableText
                        textKey="nav_faq"
                        defaultText={navFaq.defaultText}
                        entry={navFaq.entry}
                        isEditMode={isEditMode}
                        onCommit={handleCommitText}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavClick('unidades')}
                      className={`whitespace-nowrap border-b-2 py-5 text-sm font-semibold transition-colors ${
                        activeNav === 'unidades'
                          ? 'border-brand text-ink'
                          : 'border-transparent text-ink-muted hover:text-ink'
                      }`}
                    >
                      <EditableText
                        textKey="nav_units"
                        defaultText={navUnits.defaultText}
                        entry={navUnits.entry}
                        isEditMode={isEditMode}
                        onCommit={handleCommitText}
                      />
                    </button>
                    {isAdminLoggedIn && (
                      <>
                        <a
                          href="/box"
                          onClick={(e) => {
                            e.preventDefault();
                            if (isEditMode) return;
                            onNavigate('/box');
                          }}
                          className="whitespace-nowrap border-b-2 border-transparent py-5 text-sm font-semibold text-ink-muted transition-colors hover:text-ink"
                        >
                          BOX
                        </a>
                        <a
                          href="/relatorio"
                          onClick={(e) => {
                            e.preventDefault();
                            if (isEditMode) return;
                            onNavigate('/relatorio');
                          }}
                          className="whitespace-nowrap border-b-2 border-transparent py-5 text-sm font-semibold text-ink-muted transition-colors hover:text-ink"
                        >
                          Relatório
                        </a>
                      </>
                    )}
                  </>
                );
              })()}
            </nav>

            <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
              <LanguageSelector language={language} onChange={onChangeLanguage} />
              <a
                href={buildWhatsAppUrl(primaryWhatsAppNumber)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  if (isEditMode) {
                    e.preventDefault();
                    return;
                  }
                  if (!activeHtmlEditMode && !isAdminLoggedIn && !isAdminTelemetryBlocked()) {
                    const activeEntry = computedModels[safeCarouselIndex] ?? null;
                    const activeValue = activeEntry
                      ? activeEntry.summary.totalWithOptionals ||
                        activeEntry.summary.totalWithoutOptionals
                      : undefined;
                    trackAllPixelsLeadContact(
                      data.seo,
                      {
                        content_name: activeEntry
                          ? `Honda ${activeEntry.model.name}`
                          : 'Botão Agendar Revisão (Header)',
                        content_category: revisionLabel,
                        model_name: activeEntry
                          ? `Honda ${activeEntry.model.name}`
                          : 'Botão Agendar Revisão (Header)',
                        revision: revisionLabel,
                        revision_number: selectedRevision,
                        unit_name: data.seo?.units?.[0]?.name || 'Unidades Rodaleve',
                        ...(activeValue !== undefined ? { value: activeValue } : {}),
                        event_category: 'WhatsApp',
                      },
                      data.tracking_config
                    );
                    trackClickAnalyticsEvent({
                      eventType: 'top_whatsapp_click',
                      modelId: activeEntry?.model.id ?? null,
                      modelName: activeEntry
                        ? `Honda ${activeEntry.model.name}`
                        : 'WhatsApp Header',
                      revisionNumber: selectedRevision,
                    });
                  }
                }}
                className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-gradient-to-r from-brand to-brand-hover px-3.5 py-2 text-xs font-bold text-on-brand shadow-sm transition-all hover:from-brand-hover hover:to-brand-hover sm:px-5 sm:py-2.5 sm:text-sm"
              >
                <WhatsAppIcon className="h-4 w-4 shrink-0" />
                {(() => {
                  const headerCta = getLocalizedContent('header_cta');
                  return (
                    <EditableText
                      textKey="header_cta"
                      defaultText={headerCta.defaultText}
                      entry={headerCta.entry}
                      isEditMode={isEditMode}
                      onCommit={handleCommitText}
                    />
                  );
                })()}
              </a>
              {isAdminLoggedIn && (
                <button
                  type="button"
                  onClick={() => (isEditMode ? onExitEditModeToGestor() : onNavigate('/gestor'))}
                  title="Ir para o Gestor"
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-surface-neutral px-3 py-2 text-xs font-bold text-ink shadow-xs transition-colors hover:border-brand hover:bg-brand-soft hover:text-brand-text sm:px-4 sm:py-2.5 sm:text-sm"
                >
                  <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-brand-text sm:h-4 sm:w-4" />
                  <span className="hidden sm:inline md:hidden lg:inline">Ir para o Gestor</span>
                  <span className="sm:hidden md:inline lg:hidden">Gestor</span>
                </button>
              )}
            </div>
          </div>

          {/* Navegação mobile compacta dentro do header glass */}
          <nav className="flex items-center justify-around border-t border-border px-2 md:hidden">
            <button
              type="button"
              onClick={() => handleNavClick('revisoes')}
              className={`whitespace-nowrap border-b-2 px-1.5 py-2 text-xs font-semibold transition-colors ${
                activeNav === 'revisoes' && heroTab === 'tabela'
                  ? 'border-brand text-ink'
                  : 'border-transparent text-ink-muted'
              }`}
            >
              {getLocalizedContent('nav_revisions').entry?.text ||
                getLocalizedContent('nav_revisions').defaultText}
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('calculadora')}
              className={`whitespace-nowrap border-b-2 px-1.5 py-2 text-xs font-semibold transition-colors ${
                activeNav === 'calculadora' || heroTab === 'calculadora'
                  ? 'border-brand text-ink'
                  : 'border-transparent text-ink-muted'
              }`}
            >
              {getLocalizedContent('nav_calculator').entry?.text ||
                getLocalizedContent('nav_calculator').defaultText}
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('faq')}
              className={`whitespace-nowrap border-b-2 px-1.5 py-2 text-xs font-semibold transition-colors ${
                activeNav === 'faq' || heroTab === 'faq'
                  ? 'border-brand text-ink'
                  : 'border-transparent text-ink-muted'
              }`}
            >
              {getLocalizedContent('nav_faq').entry?.text ||
                getLocalizedContent('nav_faq').defaultText}
            </button>
            <button
              type="button"
              onClick={() => handleNavClick('unidades')}
              className={`whitespace-nowrap border-b-2 px-1.5 py-2 text-xs font-semibold transition-colors ${
                activeNav === 'unidades'
                  ? 'border-brand text-ink'
                  : 'border-transparent text-ink-muted'
              }`}
            >
              {getLocalizedContent('nav_units').entry?.text ||
                getLocalizedContent('nav_units').defaultText}
            </button>
            {isAdminLoggedIn && (
              <>
                <a
                  href="/box"
                  onClick={(e) => {
                    e.preventDefault();
                    if (isEditMode) return;
                    onNavigate('/box');
                  }}
                  className="whitespace-nowrap border-b-2 border-transparent px-1.5 py-2 text-xs font-semibold text-ink-muted transition-colors hover:text-ink"
                >
                  BOX
                </a>
                <a
                  href="/relatorio"
                  onClick={(e) => {
                    e.preventDefault();
                    if (isEditMode) return;
                    onNavigate('/relatorio');
                  }}
                  className="whitespace-nowrap border-b-2 border-transparent px-1.5 py-2 text-xs font-semibold text-ink-muted transition-colors hover:text-ink"
                >
                  Relatório
                </a>
              </>
            )}
          </nav>
        </header>

        {/* Render Dynamic Section Blocks */}
        {vbConfig.sections.map((block, index) => {
          const content = renderSectionContent(block);
          if (!content && !isEditMode) return null;
          const isDropTarget =
            dragOverSectionTarget && dragOverSectionTarget.index === index;
          const sectionCustomHtml =
            block.type !== 'custom' && block.id !== 'notice_box'
              ? vbConfig.htmlOverrides?.[`section_html_${block.id}`]?.trim()
              : undefined;
          return (
            <SectionEditorWrapper
              key={block.id}
              block={block}
              index={index}
              total={vbConfig.sections.length}
              isEditMode={isEditMode}
              isDraggingSelf={dragSectionIdx === index}
              dropPosition={isDropTarget ? dragOverSectionTarget.position : null}
              onDragStart={(idx) => setDragSectionIdx(idx)}
              onDragOver={(_e, idx, position) =>
                setDragOverSectionTarget((prev) =>
                  prev && prev.index === idx && prev.position === position
                    ? prev
                    : { index: idx, position }
                )
              }
              onDragEnd={() => {
                setDragSectionIdx(null);
                setDragOverSectionTarget(null);
              }}
              onDrop={(idx, position) => {
                if (dragSectionIdx !== null) {
                  moveSectionByDrop(dragSectionIdx, idx, position);
                }
                setDragSectionIdx(null);
                setDragOverSectionTarget(null);
              }}
              onMoveUp={(idx) => moveSection(idx, idx - 1)}
              onMoveDown={(idx) => moveSection(idx, idx + 1)}
              onToggleVisibility={toggleSectionVisibility}
              onDuplicate={duplicateSection}
              onInsertBelow={(idx) => {
                setAddBlockAfterIndex(idx);
                setIsAddBlockOpen(true);
              }}
              onDelete={deleteSection}
            >
              {activeHtmlEditMode && (
                <div className="mx-auto flex w-full max-w-7xl justify-end px-4 pt-2 sm:px-6 lg:px-8">
                  <button
                    type="button"
                    onClick={() =>
                      openHtmlModalForKey(
                        `section_html_${block.id}`,
                        buildSectionDefaultHtml(block, vbConfig)
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-full border border-brand/40 bg-brand-soft px-3 py-1 text-[11px] font-bold text-brand-text shadow-xs transition-colors hover:bg-brand hover:text-on-brand"
                  >
                    <Code2 className="h-3 w-3" />
                    Editar HTML da Seção: {block.label}
                  </button>
                </div>
              )}
              {sectionCustomHtml && (
                <div className="mx-auto w-full max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
                  <SafeHtml
                    html={sectionCustomHtml}
                    onClick={
                      activeHtmlEditMode
                        ? () =>
                            openHtmlModalForKey(
                              `section_html_${block.id}`,
                              buildSectionDefaultHtml(block, vbConfig)
                            )
                        : undefined
                    }
                    className={`text-sm leading-relaxed text-ink [&_a]:text-brand-text [&_a]:underline ${
                      activeHtmlEditMode
                        ? 'cursor-pointer rounded-xl outline-2 outline-dashed outline-brand/50 hover:outline-brand'
                        : ''
                    }`}
                  />
                </div>
              )}
              {content}
            </SectionEditorWrapper>
          );
        })}
      </div>

      {/* Botão flutuante e arrastável do WhatsApp */}
      <FloatingWhatsApp
        href={buildWhatsAppUrl(primaryWhatsAppNumber)}
        isEditMode={isEditMode}
        ariaLabel={dict.floatingWhatsAppAria}
        titleText={dict.floatingWhatsAppTitle}
        onTrackClick={() => {
          if (
            isEditMode ||
            activeHtmlEditMode ||
            isAdminLoggedIn ||
            isAdminTelemetryBlocked()
          ) {
            return;
          }
          const activeEntry = computedModels[safeCarouselIndex] ?? null;
          const activeValue = activeEntry
            ? activeEntry.summary.totalWithOptionals ||
              activeEntry.summary.totalWithoutOptionals
            : undefined;
          trackAllPixelsLeadContact(
            data.seo,
            {
              content_name: activeEntry
                ? `Honda ${activeEntry.model.name}`
                : 'Botão Flutuante WhatsApp',
              content_category: revisionLabel,
              model_name: activeEntry
                ? `Honda ${activeEntry.model.name}`
                : 'Botão Flutuante WhatsApp',
              revision: revisionLabel,
              revision_number: selectedRevision,
              unit_name: data.seo?.units?.[0]?.name || 'Unidades Rodaleve',
              ...(activeValue !== undefined ? { value: activeValue } : {}),
              event_category: 'WhatsApp',
            },
            data.tracking_config
          );
          trackClickAnalyticsEvent({
            eventType: 'top_whatsapp_click',
            modelId: activeEntry?.model.id ?? null,
            modelName: activeEntry
              ? `Honda ${activeEntry.model.name}`
              : 'WhatsApp Flutuante',
            revisionNumber: selectedRevision,
          });
        }}
      />

      {/* Modal rápido de escolha de unidade para agendamento via WhatsApp */}
      {scheduleTarget && (
        <Suspense fallback={null}>
          <WhatsAppScheduleModal
            model={scheduleTarget.model}
            revisionNumber={scheduleTarget.revisionNumber ?? selectedRevision}
            revisionLabel={scheduleTarget.revisionLabel ?? revisionLabel}
            revisionSubtitle={scheduleTarget.revisionSubtitle ?? revisionSubtitle}
            summary={scheduleTarget.summary}
            initialIncludeOptionals={scheduleTarget.includeOptionals}
            initialSelectedOptionalCodes={scheduleTarget.selectedOptionalCodes}
            units={data.seo?.units || []}
            language={language}
            darkMode={darkMode}
            calculatorContext={scheduleTarget.calculatorContext}
            siteUrl={resolveCanonicalBaseUrl(
              data.seo,
              typeof window !== 'undefined' ? window.location.origin : undefined
            )}
            onClose={() => setScheduleTarget(null)}
            onTrackLead={(unitName) => {
              if (
                isEditMode ||
                activeHtmlEditMode ||
                isAdminLoggedIn ||
                isAdminTelemetryBlocked()
              ) {
                return;
              }
              const modalValue = scheduleTarget.includeOptionals
                ? scheduleTarget.summary.totalWithOptionals
                : scheduleTarget.summary.totalWithoutOptionals;
              const targetModelLabel =
                scheduleTarget.calculatorContext?.modelLabel ||
                `Honda ${scheduleTarget.model.name}`;
              const targetRevLabel = scheduleTarget.revisionLabel ?? revisionLabel;
              trackAllPixelsLeadContact(
                data.seo,
                {
                  content_name: targetModelLabel,
                  content_category: unitName,
                  model_name: targetModelLabel,
                  revision: targetRevLabel,
                  revision_number: scheduleTarget.revisionNumber ?? selectedRevision,
                  unit_name: unitName,
                  event_category: 'WhatsApp',
                  ...(modalValue > 0 ? { value: modalValue } : {}),
                },
                data.tracking_config
              );
              trackClickAnalyticsEvent({
                eventType: 'whatsapp_click',
                modelId: scheduleTarget.model.id > 0 ? scheduleTarget.model.id : null,
                modelName: targetModelLabel,
                revisionNumber: scheduleTarget.revisionNumber ?? selectedRevision,
              });
            }}
          />
        </Suspense>
      )}

      {/* Botão flutuante discreto visível EXCLUSIVAMENTE para o administrador autenticado */}
      {isAdminLoggedIn && !isEditMode && !activeHtmlEditMode && (
        <div className="fixed bottom-24 right-5 z-40 flex flex-wrap items-center justify-end gap-2">
          <a
            href="/box"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/box');
            }}
            className="rounded-full border border-border bg-card/95 px-3.5 py-2 text-xs font-semibold text-ink shadow-md backdrop-blur transition-colors hover:border-brand hover:bg-brand-soft hover:text-brand-text"
          >
            BOX
          </a>
          <a
            href="/relatorio"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/relatorio');
            }}
            className="rounded-full border border-border bg-card/95 px-3.5 py-2 text-xs font-semibold text-ink shadow-md backdrop-blur transition-colors hover:border-brand hover:bg-brand-soft hover:text-brand-text"
          >
            Relatório
          </a>
          <button
            type="button"
            onClick={() => onNavigate('/gestor')}
            className="rounded-full border border-border bg-card/95 px-3.5 py-2 text-xs font-semibold text-ink shadow-md backdrop-blur transition-colors hover:bg-surface"
          >
            Gestor
          </button>
          <button
            type="button"
            onClick={() =>
              onEnterHtmlEditMode ? onEnterHtmlEditMode() : onNavigate('/?html_editor=1')
            }
            className="inline-flex items-center gap-1.5 rounded-full border border-brand/40 bg-brand-soft px-3.5 py-2 text-xs font-bold text-brand-text shadow-md backdrop-blur transition-colors hover:bg-brand hover:text-on-brand"
          >
            <Code2 className="h-3.5 w-3.5" />
            Editar HTML na Página
          </button>
          <button
            type="button"
            onClick={onEnterEditMode}
            className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-bold text-on-ink shadow-lg backdrop-blur transition-all hover:bg-brand hover:text-on-brand"
          >
            <Paintbrush className="h-3.5 w-3.5" />
            Editar Site Visualmente
          </button>
        </div>
      )}

      {/* Modal do Editor HTML na Página (apenas admin autenticado) */}
      {isAdminLoggedIn && htmlModalTarget && (
        <Suspense fallback={null}>
          <HtmlEditorModal
            target={htmlModalTarget}
            saving={savingHtmlModal}
            onClose={() => !savingHtmlModal && setHtmlModalTarget(null)}
            onSave={handleSaveHtmlOverride}
            onReset={handleResetHtmlOverride}
          />
        </Suspense>
      )}

      {/* Visual Editor Toast */}
      {visualToast && (
        <div
          className={`fixed right-5 top-16 z-50 rounded-xl border px-4 py-2.5 text-xs font-bold shadow-xl ${
            visualToast.type === 'success'
              ? 'border-border bg-card text-ink'
              : 'border-brand bg-brand-soft text-brand-text'
          }`}
        >
          {visualToast.msg}
        </div>
      )}

      {/* Modais do Editor Visual */}
      {isAddBlockOpen && (
        <Suspense fallback={null}>
          <AddBlockModal
            onSelect={handleInsertCustomBlock}
            onClose={() => {
              setIsAddBlockOpen(false);
              setAddBlockAfterIndex(null);
            }}
          />
        </Suspense>
      )}

      {imageModal && (
        <Suspense fallback={null}>
          <ImageSwapModal
            title={imageModal.title}
            currentUrl={imageModal.currentUrl}
            onClose={() => setImageModal(null)}
            onApply={(nextUrl) => {
              if (imageModal.kind === 'logo') {
                setPendingLogoUrl(nextUrl);
                commitVisualChange((prev) => ({
                  ...prev,
                  imageOverrides: { ...prev.imageOverrides, site_logo: nextUrl },
                }));
              } else if (imageModal.kind === 'favicon') {
                setPendingFaviconUrl(nextUrl);
                commitVisualChange((prev) => ({
                  ...prev,
                  imageOverrides: { ...prev.imageOverrides, site_favicon: nextUrl },
                }));
              } else if (imageModal.kind === 'model') {
                const targetModelId = imageModal.modelId;
                setPendingModelImageById((prev) => ({ ...prev, [targetModelId]: nextUrl }));
                commitVisualChange((prev) => ({
                  ...prev,
                  imageOverrides: {
                    ...prev.imageOverrides,
                    [`model_${targetModelId}`]: nextUrl,
                  },
                }));
              } else if (imageModal.kind === 'custom_block') {
                updateCustomBlockData(imageModal.blockId, { image_url: nextUrl });
              }
            }}
          />
        </Suspense>
      )}

      {/* Modal Políticas e Termos */}
      {legalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-[2px]">
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h4 className="font-display text-lg font-bold text-ink">
                {legalModal === 'privacy' ? dict.privacyPolicy : dict.termsOfUse}
              </h4>
              <button
                type="button"
                onClick={closeLegalModal}
                aria-label={dict.modalCloseAria}
                className="cursor-pointer rounded-lg p-1 text-ink-muted hover:bg-surface"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-sm leading-relaxed text-ink-muted">
              {legalModal === 'privacy' ? (
                <>
                  <p>{dict.privacyParagraph1}</p>
                  <p>{dict.privacyParagraph2}</p>
                  <p>{dict.privacyParagraph3}</p>
                </>
              ) : (
                <>
                  <p>{dict.termsParagraph1}</p>
                  <p>{dict.termsParagraph2}</p>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {!isEditMode && !activeHtmlEditMode && (
        <CookieConsentBanner language={language} onOpenPrivacy={openPrivacyPolicyModal} />
      )}
    </div>
    </HtmlEditorProvider>
  );
}
