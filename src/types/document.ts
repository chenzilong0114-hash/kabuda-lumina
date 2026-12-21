/**
 * Lumina Jewelry Studio (Route B) — Canonical Document & Domain Contracts
 * Frozen in Wave 1. Consumed by GPU Canvas, Precision Worker, BFF, and Studio UI.
 */

export type WorkspaceMode = 'studio' | 'matrix';

/** Wave 4 UI Edition: default 'canva' guided multi-page e-commerce suite vs 'pro' full retouching workbench. */
export type UiEdition = 'canva' | 'pro';

/** Active left drawer tab in Canva Edition (`null` when collapsed). */
export type CanvaLeftTab = 'templates' | 'text' | 'uploads' | 'pages' | null;

/** Center canvas presentation mode in Kabuda Lumina. */
export type CanvaViewMode =
  | 'flow_waterfall'
  | 'suite_grid'
  | 'single'
  | 'detail_html'
  | 'projects_assets';

/** Built-in canonical + extended e-commerce suite shot roles. */
export type BuiltinSuiteRole =
  | 'hero_cover'
  | 'macro_detail'
  | 'model_wearing'
  | 'gift_scene'
  | 'promo_poster'
  | 'white_bg_clean'
  | 'size_scale'
  | 'multi_angle'
  | 'flat_lay_styling'
  | 'ingredient_texture'
  | 'lifestyle_outdoor'
  | 'comparison_effect';

/** Canonical + extended e-commerce suite roles (plus unlimited user custom shots). */
export type SuiteRole = BuiltinSuiteRole | 'custom' | `custom_${string}`;

/** Target e-commerce platform & aspect-ratio specification. */
export type EcommercePlatform =
  | 'taobao_1_1'
  | 'xiaohongshu_3_4'
  | 'amazon_white'
  | 'douyin_9_16';

/** Art-direction visual style preset for 1-click multi-page suite generation. */
export type VisualStyleId =
  | 'obsidian_luxury'
  | 'cartier_warm'
  | 'natural_morning'
  | 'oriental_jade';

export type JewelryCategory =
  | 'ring'
  | 'necklace'
  | 'earring'
  | 'bracelet'
  | 'brooch'
  | 'gemstone';

export type ToolId =
  | 'select'
  | 'roi'
  | 'mask_brush'
  | 'caliper'
  | 'relight'
  | 'text'
  | 'hand';

export type BlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'soft-light'
  | 'hard-light'
  | 'darken'
  | 'lighten'
  | 'color'
  | 'luminosity';

export type LayerType = 'raster' | 'vector_text' | 'svg_overlay' | 'adjustment';

export type LayerRole =
  | 'background'
  | 'jewelry_subject'
  | 'model_base'
  | 'ai_composite'
  | 'promo_overlay'
  | 'text'
  | 'adjustment';

export type PreciousMetalPreset =
  | 'silver_925'
  | 'platinum_950'
  | 'gold_18k'
  | 'gold_14k'
  | 'rose_gold_18k'
  | 'gold_24k';

export type TriZoneMode = 'strict' | 'metal_edge' | 'gem_refract';

export interface TriZoneConfig {
  enabled: boolean;
  mode: TriZoneMode;
  /** Zone B transition width in document pixels (typically 2 - 16 px). */
  edgeAbsorptionPx: number;
  /** Zone A high-frequency engraving / facet detail restoration strength (0 - 1). */
  hfStrength: number;
  /** CIE Lab (a*, b*) chroma lock strength inside Zone A (0 - 1). */
  chromaLockStrength: number;
  /** Ambient luminance harmony blending ratio (0 - 1). */
  ambientLumaBlend: number;
  /** Reference precious metal chromatic guardrail. */
  metalPreset: PreciousMetalPreset;
}

export type BuiltinRelightPresetName =
  | 'custom'
  | 'studio_softbox'
  | 'black_card_metal'
  | 'diamond_glint'
  | 'editorial_warm'
  | 'museum_cool';

export type RelightPresetName = BuiltinRelightPresetName | (string & {});

export interface RelightConfig {
  enabled: boolean;
  /** Normalized horizontal key-light position (-1 left .. +1 right). */
  lightX: number;
  /** Normalized vertical key-light position (-1 top .. +1 bottom). */
  lightY: number;
  /** Diffused studio softbox fill intensity (0 - 1). */
  softbox: number;
  /** Negative fill / black card specular edge carving (0 - 1). */
  blackCard: number;
  /** Edge separation rim light intensity (0 - 1). */
  rim: number;
  /** Specular micro-contrast / facet sharpness (0 - 1). */
  sharpness: number;
  /** Color temperature bias (-1 cool platinum .. +1 warm gold). */
  temperature: number;
  /** Preserve precious metal CIE Lab hue during relighting. */
  hueLock: boolean;
  /** Normalized depth focus plane (0 near .. 1 far). */
  focusDepth: number;
  /** Shallow depth-of-field bokeh intensity (0 - 1). */
  bokeh: number;
  /** Diamond star-glint bloom intensity (0 - 1). */
  glint: number;
  /** Active preset identifier. */
  presetName: RelightPresetName;
}

export type ColorGuardStatus = 'green' | 'yellow' | 'red';

export interface ColorGuardMetrics {
  /** Mean CIEDE2000 full delta-E on raw AI output vs pristine jewelry (Zone A). */
  deltaE00RawFull: number;
  /** Mean CIEDE2000 chroma-only (a*, b*) delta-E on raw AI output (Zone A). */
  deltaE00RawChroma: number;
  /** Mean CIEDE2000 full delta-E after Tri-Zone Lab Color Lock (Zone A). */
  deltaE00LockedFull: number;
  /** Mean CIEDE2000 chroma-only (a*, b*) delta-E after Tri-Zone Lab Color Lock (Zone A). */
  deltaE00LockedChroma: number;
  /** Structural PSNR (dB) inside Zone A prior to HF restoration. */
  zoneAPsnrBefore: number;
  /** Structural PSNR (dB) inside Zone A after HF restoration. */
  zoneAPsnrAfter: number;
  /** Traffic-light verdict: green (<=1.8), yellow (1.8-3.5), red (>3.5) on locked chroma ΔE00. */
  status: ColorGuardStatus;
  /** Optional sample count & timestamp for telemetry. */
  samplePixels?: number;
  computedAt?: number;
}

export interface LayerTransform {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  /** Clockwise rotation in degrees. */
  rotation: number;
}

export interface TextLayerData {
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number | string;
  color: string;
  letterSpacing: number;
  lineHeight: number;
  align: 'left' | 'center' | 'right';
  backgroundColor?: string;
  padding?: number;
  borderRadius?: number;
}

export interface AdjustmentData {
  exposure: number;
  contrast: number;
  highlights: number;
  shadows: number;
  saturation: number;
  temperature: number;
  tint: number;
  clarity: number;
}

export interface LayerNode {
  id: string;
  name: string;
  type: LayerType;
  visible: boolean;
  locked: boolean;
  /** Opacity in [0, 1]. */
  opacity: number;
  blendMode: BlendMode;
  transform: LayerTransform;
  /** Active display image URL or data URL (for raster layers). */
  imageDataUrl?: string;
  /** Optional pristine source image backup for A/B split wipe & Tri-Zone re-lock. */
  originalImageDataUrl?: string;
  /** Surface normal map URL/dataURL (RGB tangent-space) for GPU Relight. */
  normalMapUrl?: string;
  /** Depth map URL/dataURL (grayscale) for GPU Relight DoF & occlusion. */
  depthMapUrl?: string;
  /** Single-channel alpha matte URL/dataURL (white = Zone A subject, black = background). */
  alphaMaskUrl?: string;
  /** Raw SVG markup for `svg_overlay` promotional badges / watermarks. */
  svgContent?: string;
  /** Typography payload for `vector_text` layers. */
  textData?: TextLayerData;
  /** Color grading adjustments (for `adjustment` layers or per-layer non-destructive grade). */
  adjustments?: AdjustmentData;
  /** Optional per-layer Tri-Zone override. */
  triZone?: TriZoneConfig;
  /** Optional per-layer Relight override. */
  relight?: RelightConfig;
  /** Physical width of the jewelry piece in millimeters (for physical scale enforcement). */
  realWidthMm?: number;
  /** Intrinsic bitmap dimensions in pixels when known. */
  naturalWidth?: number;
  naturalHeight?: number;
  /** Semantic role hint for AI pipelines, PSD bridge, and UI icons. */
  role?: LayerRole;
}

export interface RoiBox {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Physical width of the jewelry SKU in mm. */
  jewelryMm: number;
  /** Physical width of the anatomical reference (finger/wrist/neck) in mm. */
  bodyRefMm: number;
  /** Measured pixel span of the anatomical reference on the canvas. */
  bodyRefPx: number;
}

export interface CaliperMeasurement {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  refMm: number;
}

export interface QaJudgeReport {
  structureScore: number;
  colorScore: number;
  shadowScore: number;
  ready: boolean;
  defects: string[];
  summary?: string;
}

export interface StagingCandidate {
  id: string;
  model: string;
  /** Final (post Tri-Zone Color Lock) image URL or data URL. */
  imageUrl: string;
  /** Unprocessed raw AI generation URL or data URL (for A/B wipe & metrics). */
  rawImageUrl: string;
  prompt: string;
  costCny: number;
  latencySec: number;
  metrics?: ColorGuardMetrics;
  qaJudge?: QaJudgeReport;
  createdAt: number;
  kind?: 'scene' | 'roi_wear' | 'decompose' | 'variant';
}

export type BodyPartKind = 'hand' | 'ear' | 'neck' | 'half_body';

export interface BrandAsset {
  id: string;
  kind: 'jewelry' | 'model';
  name: string;
  thumbnailUrl: string;
  refUrls: string[];
  realWidthMm?: number;
  metalPreset?: PreciousMetalPreset;
  bodyPart?: BodyPartKind;
  skuCode?: string;
  tags?: string[];
}

export interface ViewportState {
  panX: number;
  panY: number;
  zoom: number;
}

export interface ProductConsistencyResult {
  checking?: boolean;
  score: number;
  passed: boolean;
  summaryZh: string;
  issuesZh?: string[];
  fixInstructionEn?: string;
  defectBox?: { x: number; y: number; width: number; height: number };
}

export interface StudioDocument {
  id: string;
  name: string;
  width: number;
  height: number;
  /** Painter's order: index 0 is bottom-most background, last index is top-most layer. */
  layers: LayerNode[];
  roiBox: RoiBox | null;
  stagingCandidates: StagingCandidate[];
  activeCandidateId: string | null;
  /** Split-wipe comparison divider position in [0, 1]. */
  splitWipeRatio: number;
  /** Whether A/B split-wipe comparison overlay is active. */
  splitWipeEnabled: boolean;
  /** Whether the 200%-400% precision inspection loupe is enabled. */
  loupeEnabled: boolean;
  relight: RelightConfig;
  triZone: TriZoneConfig;
  lastColorMetrics: ColorGuardMetrics | null;
  caliper: CaliperMeasurement | null;
  /** Optional e-commerce suite role when part of a multi-page Canva suite. */
  suiteRole?: SuiteRole;
  /** Optional human-friendly page title shown in Canva filmstrip & grid view. */
  pageTitle?: string;
  /** Optional human-friendly page subtitle tailored to the detected product industry. */
  pageSubtitle?: string;
  /** Optional Color Guard / QA quality badge label. */
  qualityBadge?: string;
  /** Real VLM consistency verification result comparing this generated page against original product photos. */
  consistencyCheck?: ProductConsistencyResult;
}

/* ============================================================================
 * Wave 4 — Canva Multi-Page Suite & Conversational AI Agent Contracts
 * ============================================================================ */

/**
 * Structured E-Commerce Brand DNA & KV Visual System Profile
 * Grounded in Kapferer's Brand Identity Prism, Laura Ries's Visual Hammer,
 * W3C DTCG `brand.json` tokens, and To Summer / Songmont KV Art Direction specs.
 */
export interface BrandDnaProfile {
  id: string;
  brandName: string;
  positioningTagline: string;
  /** 1) Color Palette Tokens (locks both AI scene grading & Canva vector typography!) */
  palette: {
    surfaceHex: string;
    primaryTextHex: string;
    secondaryTextHex: string;
    accentBgHex: string;
    accentTextHex: string;
  };
  /** 2) Typography & Grid Composition Rules */
  typography: {
    headingFontFamily: string;
    headingWeight: number;
    letterSpacing: number;
    layoutAlign: 'left' | 'center';
    negativeSpaceRuleZh: string;
  };
  /** 3) Visual Hammer — Signature Surfaces, Props, Lighting & Camera Film Mood */
  visualHammer: {
    summaryZh: string;
    scenePromptDirectiveEn: string;
    lightingSignatureEn: string;
  };
  /** 4) Copywriting Voice & Tone */
  copyTone: {
    toneZh: string;
  };
  /** 5) Brand Guardrails — Prohibited Visual Elements */
  prohibitedElementsEn: string;
  /** === Brand DNA 2.0: Full Visual Production SOP & Bound Brand Assets === */
  /** 6) Bound Exclusive Brand Visual Assets (saved to local asset vault, auto-injected per shot!) */
  modelReferenceUrl?: string;
  modelStyleNoteZh?: string;
  packagingReferenceUrl?: string;
  packagingStyleNoteZh?: string;
  styleReferenceUrl?: string;
  brandLogoUrl?: string;
  logoPlacement?: 'none' | 'corner_subtle' | 'packaging_only' | 'all_main_subtle';
  /** 7) Standard Main-Photo Shot Blueprint & Per-Shot Custom Directives */
  defaultShotRoles?: SuiteRole[];
  shotStyleNotes?: Partial<Record<SuiteRole, string>>;
  /** 8) Default Target Platform, Studio Lighting, Cross-Border Language & Zero-Text Rule */
  defaultPlatform?: EcommercePlatform;
  defaultLightingPreset?: StudioLightingPreset;
  defaultLanguage?: ContentLanguageCode;
  defaultIncludeOverlayText?: boolean;
  /** 9) Detail Page Channel & Full-Package Automation */
  autoIncludeDetailPage?: boolean;
  defaultDetailChannel?: DetailChannelStyle;
  /** 10) Extra Commercial Guardrails: Camera/Film Tone, Subject Scale Ratio, Brand Metadata & Custom Directives */
  brandEnglishName?: string;
  brandSloganZh?: string;
  targetAudienceZh?: string;
  customDirectiveZh?: string;
  cameraStyleNoteZh?: string;
  compositionRuleZh?: string;
  bannedCopyWordsZh?: string;
  /** 11) LunarXuan/image-prompt-reverse 12-dimension visual-evidence reverse extraction */
  reverseVisualAnchors?: string[];
  reverseAnalysisZh?: {
    categoryZh: string;
    lightingEvidenceZh: string;
    colorHierarchyZh: string;
    materialityEvidenceZh: string;
    compositionEvidenceZh: string;
    postProcessingEvidenceZh: string;
    decoupledSubjectNoteZh: string;
  };
  reverseStylePromptZh?: string;
  isCustomExtracted?: boolean;
  referenceThumbUrl?: string;
  /** Up to 3 original Brand DNA KV reference photos (persisted locally & injected strictly as STYLE-ONLY references). */
  referenceImageUrls?: string[];
}

export type ImageResolutionTier = '1K' | '2K' | '4K' | '8K';

export interface ImageModelResolutionPricing {
  resolutions: ReadonlyArray<ImageResolutionTier>;
  defaultResolution: ImageResolutionTier;
  /** Estimated unit price in CNY per resolution tier (for transparent user cost preview). */
  priceByRes: Partial<Record<ImageResolutionTier, number>>;
  priceNoteZh?: string;
}

export const IMAGE_MODEL_RESOLUTION_SPECS: Record<string, ImageModelResolutionPricing> = {
  'banana-3': {
    resolutions: ['1K', '2K', '4K', '8K'],
    defaultResolution: '2K',
    priceByRes: { '1K': 0.27, '2K': 0.27, '4K': 0.45, '8K': 0.9 },
    priceNoteZh: '1K/2K 高性价比 · 4K/8K 超清细节（按上游实际阶梯结算）',
  },
  'banana-pro': {
    resolutions: ['1K', '2K', '4K'],
    defaultResolution: '2K',
    priceByRes: { '1K': 0.23, '2K': 0.23, '4K': 0.38 },
    priceNoteZh: '支持 1K–4K 商业摄影级画质',
  },
  'banana-2.1': {
    resolutions: ['1K', '2K', '4K'],
    defaultResolution: '2K',
    priceByRes: { '1K': 0.22, '2K': 0.22, '4K': 0.36 },
    priceNoteZh: '支持 1K–4K 固定模特连拍',
  },
  'gpt-image-2.6-sunburst-特价': {
    resolutions: ['1K', '2K', '4K'],
    defaultResolution: '2K',
    priceByRes: { '1K': 0.09, '2K': 0.09, '4K': 0.09 },
    priceNoteZh: '1K / 2K / 4K 全档位特价同价 ¥0.09/张',
  },
  'gpt-image-2.6-flare-特价': {
    resolutions: ['1K', '2K', '4K'],
    defaultResolution: '1K',
    priceByRes: { '1K': 0.09, '2K': 0.09, '4K': 0.09 },
    priceNoteZh: '1K / 2K / 4K 极速草图同价 ¥0.09/张',
  },
  'tt-image-2.6': {
    resolutions: ['1K', '2K', '4K'],
    defaultResolution: '1K',
    priceByRes: { '1K': 0.065, '2K': 0.09, '4K': 0.13 },
    priceNoteZh: '1K 低至 ¥0.065/张，支持原生透明底 PNG',
  },
  'muse-image': {
    resolutions: ['1K', '2K'],
    defaultResolution: '1K',
    priceByRes: { '1K': 0.1, '2K': 0.14 },
    priceNoteZh: '支持 1K / 2K 超宽横幅与长图',
  },
  'doubao-seedream-5-5-261028': {
    resolutions: ['2K'],
    defaultResolution: '2K',
    priceByRes: { '2K': 0.33 },
    priceNoteZh: '固定 2K 超清直出 · ¥0.33/张',
  },
};

export function getSupportedImageResolutions(modelId: string): ReadonlyArray<ImageResolutionTier> {
  return IMAGE_MODEL_RESOLUTION_SPECS[modelId]?.resolutions ?? ['1K', '2K', '4K'];
}

export function clampImageResolutionForModel(
  modelId: string,
  requested: string | undefined,
): ImageResolutionTier {
  const spec = IMAGE_MODEL_RESOLUTION_SPECS[modelId];
  const supported = spec?.resolutions ?? (['1K', '2K', '4K'] as const);
  const candidate = (requested ?? spec?.defaultResolution ?? '2K').toUpperCase() as ImageResolutionTier;
  if ((supported as readonly string[]).includes(candidate)) {
    return candidate;
  }
  if ((supported as readonly string[]).includes('2K')) return '2K';
  return supported[supported.length - 1] ?? '2K';
}

export function estimateImageUnitPriceCny(
  modelId: string,
  resolution?: ImageResolutionTier,
): number {
  const spec = IMAGE_MODEL_RESOLUTION_SPECS[modelId];
  if (!spec) return 0.27;
  const clamped = clampImageResolutionForModel(modelId, resolution);
  return spec.priceByRes[clamped] ?? spec.priceByRes['2K'] ?? spec.priceByRes['1K'] ?? 0.27;
}

export function formatCnyUnitPrice(price: number): string {
  if (price < 0.1) return `¥${price.toFixed(3).replace(/0$/, '')}`;
  return `¥${price.toFixed(2)}`;
}

/** Studio commercial lighting mood preset for main photos & detail pages. */
export type StudioLightingPreset =
  | 'natural_raking'
  | 'luxury_softbox'
  | 'sunlit_dappled'
  | 'crisp_editorial';

export interface StudioLightingPresetSpec {
  id: StudioLightingPreset;
  labelZh: string;
  shortDescZh: string;
  opticsDirectiveEn: string;
}

export const STUDIO_LIGHTING_PRESETS: Record<StudioLightingPreset, StudioLightingPresetSpec> = {
  natural_raking: {
    id: 'natural_raking',
    labelZh: '自然侧逆光',
    shortDescZh: '立体塑形 · 真实接触影',
    opticsDirectiveEn:
      'Shot on Hasselblad X2D 100C medium format (80mm f/2.8 prime, 120mm f/4 for macro), sculpted 40-degree side-raking natural directional key light carving crisp 3D volume and tactile micro-grain, subtle rim kicker separating silhouette from backdrop, physically grounded two-stage contact shadow (tight dark ambient-occlusion contact crease + soft feathered directional cast shadow), authentic specular micro-highlights on lacquer/glass/metal and warm internal subsurface glow — zero flat plastic AI lighting.',
  },
  luxury_softbox: {
    id: 'luxury_softbox',
    labelZh: '高奢影棚柔箱',
    shortDescZh: '丝滑渐变高光 · 广告级质感',
    opticsDirectiveEn:
      'Shot on Hasselblad X2D 100C medium format commercial studio prime, overhead feathered silk scrim softbox paired with precision black-card negative fill for dramatic dark-to-gold metallic edge reflections and razor-sharp pinpoint specular catchlights, crisp grounded ambient-occlusion shadow directly beneath the product, ultra-high micro-contrast and rich optical depth — luxury Maison campaign photography standard.',
  },
  sunlit_dappled: {
    id: 'sunlit_dappled',
    labelZh: '午后窗影光斑',
    shortDescZh: '树影通透 · 温润呼吸感',
    opticsDirectiveEn:
      'Shot on Hasselblad X2D 100C medium format in warm golden-hour window sunlight, organic dappled botanical/window-lattice shadow patterns falling softly across the backdrop surface while keeping clean luminous directional sunlight on the product itself, sparkling warm specular glints, subtle translucent bounce light, and realistic grounded double-layer contact shadows.',
  },
  crisp_editorial: {
    id: 'crisp_editorial',
    labelZh: '清冷极简高光',
    shortDescZh: '干净通透 · 杂志级锐度',
    opticsDirectiveEn:
      'Shot on Phase One IQ4 150MP medium format with crisp diffused architectural skylight and controlled directional silver bounce fill, razor-sharp optical micro-acutance on material textures, ultra-clean neutral color accuracy, crisp sculpted edge highlights, and grounded realistic contact shadow — contemporary gallery editorial standard.',
  },
};

export interface DetailPagePhotoSlot {
  slotKey: 'PHOTO_HERO' | 'PHOTO_MACRO' | 'PHOTO_WEARING' | 'PHOTO_SPEC' | 'PHOTO_GIFT';
  labelZh: string;
  descZh: string;
  aspectRatio: '3:4' | '4:3' | '1:1';
  promptEn: string;
  imageUrl?: string;
  status: 'pending' | 'generating' | 'done' | 'error';
  latencySec?: number;
  costCny?: number;
  errorMsg?: string;
}

export interface DetailPageModuleMeta {
  id: string;
  titleZh: string;
  subtitleZh: string;
}

export type DetailChannelStyle = 'taobao_tmall' | 'douyin_xhs';

export interface DetailIntakeField {
  key: string;
  labelZh: string;
  placeholderZh: string;
  value: string;
}

export interface DetailIntakeExtraAssetSlot {
  slotKey: 'SIZE_CHART' | 'DETAIL_CERT' | 'GIFT_BOX';
  labelZh: string;
  hintZh: string;
  imageUrl?: string;
  fileName?: string;
}

export interface DetailIntakePayload {
  channel: DetailChannelStyle;
  summaryZh: string;
  fields: DetailIntakeField[];
  extraAssets: DetailIntakeExtraAssetSlot[];
  userNote?: string;
  submitted?: boolean;
}

export interface DetailPageSectionBlock {
  id: string;
  order: number;
  titleZh: string;
  subtitleZh: string;
  slotKey?: DetailPagePhotoSlot['slotKey'];
  html: string;
  status: 'pending' | 'building' | 'done';
  updating?: boolean;
}

/**
 * Pinpoint visual target inside a Detail Page section:
 * - `'element'`: User clicked a specific DOM node (headline, price tag, callout pin, ruler pill, image, etc.)
 * - `'region'`:  User dragged a marquee box across an area of a section (may cover 1+ elements or an image zone)
 * - `'section'`: User selected the entire screen module from the left rail or section badge
 */
export interface DetailPinpointTarget {
  mode: 'element' | 'region' | 'section';
  sectionId: string;
  sectionTitleZh: string;
  /** Deterministic child-index path inside `<section>`, e.g. "1.0.2" */
  elementPath?: string;
  elementTag?: string;
  elementRoleZh?: string;
  elementText?: string;
  elementOuterHtml?: string;
  isTextEditable?: boolean;
  isImage?: boolean;
  /** Normalized bounding box inside the section (0..100%) */
  boxPct?: { x: number; y: number; w: number; h: number };
  /** All semantic elements intersecting a marquee box */
  regionElements?: Array<{
    elementPath: string;
    roleZh: string;
    text: string;
    tag: string;
    outerHtml: string;
  }>;
  /** Whether the marquee box overlaps a commercial photo slot */
  overlapsPhoto?: boolean;
}

export interface DetailCreativeConcept {
  conceptTitleZh: string;
  designRationaleZh: string;
  visualDirectionEn?: string;
  sectionCount?: number;
  authoredByAi?: boolean;
}

export type DetailFontPreset =
  | 'luxury_serif'
  | 'editorial_playfair'
  | 'modern_minimal'
  | 'oriental_editorial';

export interface DetailFontPresetSpec {
  id: DetailFontPreset;
  labelZh: string;
  shortLabelZh: string;
  descZh: string;
  sampleEn: string;
}

export const DETAIL_FONT_PRESET_ORDER: DetailFontPreset[] = [
  'luxury_serif',
  'editorial_playfair',
  'modern_minimal',
  'oriental_editorial',
];

export const DETAIL_FONT_PRESETS: Record<DetailFontPreset, DetailFontPresetSpec> = {
  luxury_serif: {
    id: 'luxury_serif',
    labelZh: '高定杂志衬线 · Cormorant',
    shortLabelZh: '高定衬线',
    descZh: '纤细优雅大牌杂志感（Cartier / Vogue / Celine 风格）',
    sampleEn: 'Cormorant Garamond',
  },
  editorial_playfair: {
    id: 'editorial_playfair',
    labelZh: '经典画册衬线 · Playfair',
    shortLabelZh: '画册衬线',
    descZh: '经典精致衬线对比（珠宝、香氛、轻奢礼盒）',
    sampleEn: 'Playfair Display',
  },
  modern_minimal: {
    id: 'modern_minimal',
    labelZh: '现代极简无衬线 · Sans',
    shortLabelZh: '现代极简',
    descZh: '干净建筑几何无衬线（Aesop / Apple / 极简箱包数码）',
    sampleEn: 'Plus Jakarta Sans',
  },
  oriental_editorial: {
    id: 'oriental_editorial',
    labelZh: '东方宋韵雅集 · Song',
    shortLabelZh: '东方宋韵',
    descZh: '宋体主标题配纤细西文衬线（新中式 / 玉石 / 东方器物）',
    sampleEn: 'Songti × Cormorant',
  },
};

export type AgentThinkingLevel = 'none' | 'low' | 'medium' | 'high';

export interface AgentThinkingLevelSpec {
  id: AgentThinkingLevel;
  labelZh: string;
  shortLabelZh: string;
  descZh: string;
}

export const AGENT_THINKING_LEVEL_ORDER: AgentThinkingLevel[] = [
  'none',
  'low',
  'medium',
  'high',
];

export const AGENT_THINKING_LEVELS: Record<AgentThinkingLevel, AgentThinkingLevelSpec> = {
  none: {
    id: 'none',
    labelZh: '关闭思考',
    shortLabelZh: '极速',
    descZh: '关闭推理直出最快，适合简单问答、改字与单步操作',
  },
  low: {
    id: 'low',
    labelZh: '轻量思考',
    shortLabelZh: '轻量',
    descZh: '轻度推理响应迅速，适合日常出图与快速修图',
  },
  medium: {
    id: 'medium',
    labelZh: '均衡思考',
    shortLabelZh: '均衡',
    descZh: '默认推荐：速度与视觉策划、识图质量兼顾',
  },
  high: {
    id: 'high',
    labelZh: '深度思考',
    shortLabelZh: '深度',
    descZh: '深度构图推演、品牌 DNA 逆向拆解与复杂详情页策展',
  },
};

export interface DetailPageProjectState {
  html: string;
  globalCss?: string;
  sections?: DetailPageSectionBlock[];
  creativeConcept?: DetailCreativeConcept;
  channel?: DetailChannelStyle;
  fontPreset?: DetailFontPreset;
  intakeFields?: DetailIntakeField[];
  photos: DetailPagePhotoSlot[];
  modules: DetailPageModuleMeta[];
  lightingPreset: StudioLightingPreset;
  updatedAt: number;
  totalCostCny?: number;
  totalLatencySec?: number;
}

export type ContentLanguageCode =
  | 'zh'
  | 'zh-TW'
  | 'en'
  | 'ja'
  | 'ko'
  | 'es'
  | 'de'
  | 'fr'
  | 'th';

export interface ContentLanguageSpec {
  code: ContentLanguageCode;
  labelZh: string;
  shortLabel: string;
  marketplaceHint: string;
  currencySymbol: string;
  promptInstructionEn: string;
  fontFamily: string;
}

export const CONTENT_LANGUAGE_SPECS: Record<ContentLanguageCode, ContentLanguageSpec> = {
  zh: {
    code: 'zh',
    labelZh: '简体中文（淘宝 / 抖音 / 小红书）',
    shortLabel: '简体中文',
    marketplaceHint: '淘宝 / 天猫 / 抖音 / 小红书',
    currencySymbol: '¥',
    promptInstructionEn: 'Write all headlines, subheads, selling points, and detail copy in natural, elevated Simplified Chinese (简体中文) suitable for Tmall/Taobao/Xiaohongshu flagship stores.',
    fontFamily: '"PingFang SC", "Noto Sans SC", "Inter", sans-serif',
  },
  en: {
    code: 'en',
    labelZh: 'English（Amazon / TikTok Shop 美英区）',
    shortLabel: 'English',
    marketplaceHint: 'Amazon US/UK · TikTok Shop',
    currencySymbol: '$',
    promptInstructionEn: 'Write ALL headlines, subheads, product names, selling points, spec labels, and A+/TikTok detail copy in native, crisp, conversion-focused American/British English (NO Chinese characters anywhere in the output copy). Use USD ($) pricing where appropriate.',
    fontFamily: '"Inter", "SF Pro Display", -apple-system, sans-serif',
  },
  'zh-TW': {
    code: 'zh-TW',
    labelZh: '繁體中文（蝦皮 / 港澳台）',
    shortLabel: '繁體中文',
    marketplaceHint: 'Shopee 台灣 / 港澳',
    currencySymbol: 'NT$',
    promptInstructionEn: 'Write ALL copy in natural, refined Traditional Chinese (繁體中文) tailored for Taiwan / Hong Kong e-commerce shoppers.',
    fontFamily: '"PingFang TC", "Noto Sans TC", sans-serif',
  },
  ja: {
    code: 'ja',
    labelZh: '日本語（Amazon JP / 楽天）',
    shortLabel: '日本語',
    marketplaceHint: 'Amazon JP / Rakuten',
    currencySymbol: '¥',
    promptInstructionEn: 'Write ALL headlines, product copy, bullet points, and spec labels in polite, refined native Japanese (日本語) suitable for Amazon Japan and Rakuten flagship listings (ZERO Simplified Chinese characters).',
    fontFamily: '"Hiragino Sans", "Noto Sans JP", sans-serif',
  },
  ko: {
    code: 'ko',
    labelZh: '한국어（Coupang / Naver）',
    shortLabel: '한국어',
    marketplaceHint: 'Coupang / Naver',
    currencySymbol: '₩',
    promptInstructionEn: 'Write ALL headlines, selling points, and detail copy in natural, modern Korean (한국어) tailored for Coupang and Korean boutique brands.',
    fontFamily: '"Apple SD Gothic Neo", "Noto Sans KR", sans-serif',
  },
  es: {
    code: 'es',
    labelZh: 'Español（Amazon ES / TikTok 西语区）',
    shortLabel: 'Español',
    marketplaceHint: 'Amazon ES / LatAm / TikTok',
    currencySymbol: '€',
    promptInstructionEn: 'Write ALL headlines, bullet points, and detail copy in fluent, compelling Spanish (Español) for European & LatAm e-commerce.',
    fontFamily: '"Inter", -apple-system, sans-serif',
  },
  de: {
    code: 'de',
    labelZh: 'Deutsch（Amazon DE 德国站）',
    shortLabel: 'Deutsch',
    marketplaceHint: 'Amazon DE / EU',
    currencySymbol: '€',
    promptInstructionEn: 'Write ALL headlines, specs, and detail copy in precise, trustworthy native German (Deutsch) tailored for Amazon Germany buyers.',
    fontFamily: '"Inter", -apple-system, sans-serif',
  },
  fr: {
    code: 'fr',
    labelZh: 'Français（Amazon FR 法国站）',
    shortLabel: 'Français',
    marketplaceHint: 'Amazon FR / EU',
    currencySymbol: '€',
    promptInstructionEn: 'Write ALL headlines, editorial copy, and detail specs in elegant, idiomatic French (Français) suitable for French boutique/Amazon FR shoppers.',
    fontFamily: '"Inter", Georgia, serif',
  },
  th: {
    code: 'th',
    labelZh: 'ภาษาไทย（TikTok TH / Shopee 泰国）',
    shortLabel: 'ไทย',
    marketplaceHint: 'TikTok Shop TH / Shopee',
    currencySymbol: '฿',
    promptInstructionEn: 'Write ALL headlines, selling points, and detail copy in natural, friendly commercial Thai (ภาษาไทย) for TikTok Shop Thailand and Shopee Thailand.',
    fontFamily: '"Thonburi", "Noto Sans Thai", sans-serif',
  },
};

export interface ProductAnalysisBrief {
  /** Recognized or user-edited jewelry product title (e.g., "18K 黄金四爪星耀钻戒"). */
  productName: string;
  /** Recognized jewelry category. */
  category: JewelryCategory;
  /** Detected precious metal preset for CIE Lab Tri-Zone Color Guard. */
  detectedMetal: PreciousMetalPreset;
  /** Human-readable metal description (e.g., "18K 黄金 (Au750)"). */
  metalLabel: string;
  /** Gemstone cut/carat/material summary (e.g., "主石 50分 八心八箭圆钻"). */
  gemstoneSummary: string;
  /** Estimated physical width/diameter in millimeters for realistic wearing scale. */
  estimatedSizeMm: number;
  /** Craftsmanship & structural selling highlights (e.g., ["四爪皇冠镶嵌", "高抛光戒臂", "八心八箭切面"]). */
  craftHighlights: string[];
  /** Suggested primary poster/hero headline. */
  suggestedHeadline: string;
  /** Suggested secondary editorial subheadline. */
  suggestedSubhead: string;
  /** Suggested formatted promotional price string (e.g., "¥1,999"). */
  suggestedPrice: string;
  /** Bullet selling points for promo poster & detail cards. */
  suggestedSellingPoints: string[];
  /** Selected e-commerce platform & aspect ratio. */
  platform: EcommercePlatform;
  /** Selected art-direction visual style preset. */
  styleId: VisualStyleId;
  /** Enabled suite roles to generate (defaults to all 5 core roles). */
  selectedRoles: SuiteRole[];
  /** Transparent cutout image URL / DataURL of the uploaded product. */
  productCutoutUrl: string;
  /** Optional 2.5D tangent-space normal map URL / DataURL for GPU Relight. */
  productNormalUrl?: string;
  /** Optional 2.5D depth map URL / DataURL for GPU Relight DoF. */
  productDepthUrl?: string;
  /** Optional single-channel alpha mask URL / DataURL for Tri-Zone Color Lock. */
  productAlphaMaskUrl?: string;
  /** Optional pristine original uploaded image URL / DataURL. */
  sourceImageUrl?: string;
  /** Optional multi-angle real uploaded reference photos (up to 6 views) for live banana-3 fidelity. */
  referenceImageUrls?: string[];
  /** Detailed English structural fingerprint extracted across all reference views by VLM. */
  visualIdentityAnchor?: string;
  /** Optional isolated transparent PNG DataURL of ONLY the product (cached for manual split & resize). */
  isolatedCutoutUrl?: string;
  /** 0-based index into referenceImageUrls pointing to a real on-body wearing / real-scale photo, if provided. */
  wearingReferenceIndex?: number | null;
  /** True when the product itself is predominantly green/jade/emerald so chroma-key split uses magenta instead of green. */
  hasGreenDominantColor?: boolean;
  /** Detected e-commerce industry & sub-category in plain Chinese (e.g. "时尚饰品 · 国风毛衣链", "美妆护肤 · 精华液", "数码家电 · 蓝牙耳机"). */
  industryLabel?: string;
  /** Industry-tailored 5-shot titles & descriptions recommended by the AI Agent for this specific product! */
  recommendedRoleSpecs?: Partial<
    Record<SuiteRole, { titleZh: string; descZh: string; scenePromptEn?: string }>
  >;
  /** Optional style reference image DataURL ("爆款参考图抄作业") uploaded by merchant. */
  styleReferenceImageUrl?: string;
  /** Optional commercial studio lighting mood preset applied to main & detail photography. */
  lightingPreset?: StudioLightingPreset;
  /** Optional locked store Brand DNA KV profile applied across copy, scene & typography. */
  brandDna?: BrandDnaProfile;
  /** Whether to overlay editable typography on promo_poster (defaults to false = pure unobstructed photography). */
  includeOverlayText?: boolean;
  /** Target marketplace content language (default 'zh'; supports Amazon/TikTok English, Japanese, Korean, European & SEA languages). */
  targetLanguage?: ContentLanguageCode;
}

export type AgentChatMessageKind =
  | 'welcome'
  | 'analysis_form'
  | 'detail_intake'
  | 'suite_progress'
  | 'edit_receipt'
  | 'generated_image'
  | 'browser_research'
  | 'harness_run'
  | 'plain';

export type HarnessRunStatus =
  | 'planning'
  | 'running'
  | 'verifying'
  | 'repairing'
  | 'paused_for_user'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type HarnessStepStatus =
  | 'pending'
  | 'running'
  | 'verifying'
  | 'retrying'
  | 'done'
  | 'skipped'
  | 'failed'
  | 'waiting_user';

export type HarnessToolName =
  | 'research_brand_dna'
  | 'analyze_product'
  | 'generate_flow_images'
  | 'evaluate_flow_images'
  | 'generate_ecommerce_suite'
  | 'verify_and_repair_suite'
  | 'generate_detail_page'
  | 'export_detail_png'
  | 'ask_user_input';

export type HarnessPauseActionKind =
  | 'upload_product'
  | 'confirm_answer'
  | 'approve_budget';

export interface HarnessStepArtifactPreview {
  assetId?: string;
  url: string;
  label: string;
  score?: number;
  isWinner?: boolean;
  localFilePath?: string;
  publicImageUrl?: string;
}

export interface HarnessStepView {
  id: string;
  index: number;
  tool: HarnessToolName;
  titleZh: string;
  rationaleZh: string;
  status: HarnessStepStatus;
  observationZh?: string;
  score?: number;
  attempt: number;
  maxAttempts: number;
  costCny: number;
  latencySec?: number;
  previews?: HarnessStepArtifactPreview[];
  error?: string;
  startedAt?: number;
  finishedAt?: number;
}

export type StudioMemoryCategory =
  | 'preference'
  | 'avoid'
  | 'proportion'
  | 'brand_rule'
  | 'qa_lesson';

export interface StudioStoreProfile {
  shopName: string;
  primaryIndustry: string;
  defaultPlatform: EcommercePlatform;
  defaultLighting: StudioLightingPreset;
  defaultQualityThreshold: number;
  defaultBudgetCny: number;
  targetAudienceZh: string;
  visualToneZh: string;
  defaultBrandDna?: BrandDnaProfile | null;
  savedBrandDnas?: BrandDnaProfile[];
  defaultLanguage?: ContentLanguageCode;
}

export interface StudioMemoryEntry {
  id: string;
  category: StudioMemoryCategory;
  contentZh: string;
  promptDirectiveEn?: string;
  source: 'user_explicit' | 'harness_qa_auto' | 'brand_dna' | 'system_seed';
  pinned: boolean;
  tags: string[];
  hitCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface StudioSkuEpisode {
  id: string;
  productName: string;
  industryLabel?: string;
  styleSummaryZh: string;
  brandDnaName?: string;
  avgScore?: number;
  keyLessonZh?: string;
  assetIds: string[];
  createdAt: number;
}

export interface StudioMemorySnapshot {
  version: number;
  memoryFilePath: string;
  updatedAt: number;
  storeProfile: StudioStoreProfile;
  entries: StudioMemoryEntry[];
  episodes: StudioSkuEpisode[];
}

export interface AgentSoulSnapshot {
  filePath: string;
  content: string;
  updatedAt: number;
  roleTitleZh: string;
  isCustomized: boolean;
  boundPipelines: Array<'agent_chat' | 'main_suite' | 'detail_page'>;
}

export interface HarnessRunView {
  id: string;
  goal: string;
  status: HarnessRunStatus;
  createdAt: number;
  updatedAt: number;
  finishedAt?: number;
  maxBudgetCny: number;
  spentCny: number;
  qualityThreshold: number;
  currentStepIndex: number;
  steps: HarnessStepView[];
  activeLabelZh?: string;
  pauseReasonZh?: string;
  pauseActionKind?: HarnessPauseActionKind;
  finalSummaryZh?: string;
  error?: string;
  bestFlowAssetId?: string;
  hasBrandDna?: boolean;
  hasProductBrief?: boolean;
  suiteCount?: number;
  hasDetailPage?: boolean;
  flowAssetIds?: string[];
  exportedDetailAssetIds?: string[];
  recalledMemoryCount?: number;
  recalledMemorySnippets?: string[];
  newlyLearnedMemories?: string[];
}

export interface BrowserSearchCitation {
  title: string;
  url: string;
  snippet?: string;
}

export interface BrowserStyleBreakdown {
  brandOrShopName: string;
  visualPositioning: string;
  colorSystemZh: string;
  compositionAndGridZh: string;
  lightingAndPropsZh: string;
  copywritingToneZh: string;
}

export interface BrowserResearchPayload {
  mode:
    | 'inspect_url'
    | 'web_search'
    | 'taobao_search'
    | 'inspect_active_tab'
    | 'operate_browser';
  engineUsed:
    | 'builtin-chromium'
    | 'ego-browser'
    | 'agent-browser'
    | 'http-fetch';
  sourceUrl?: string;
  sourceTitle?: string;
  platformLabel?: string;
  query?: string;
  heroScreenshotUrl?: string;
  detailScreenshotUrl?: string;
  extractedImageUrls?: string[];
  citations?: BrowserSearchCitation[];
  styleBreakdown?: BrowserStyleBreakdown;
  extractedBrandDna?: BrandDnaProfile;
  autoLockedDna?: boolean;
  needsUserBrowserAction?: boolean;
  userActionHintZh?: string;
}

export interface SuiteProgressItem {
  role: SuiteRole;
  title: string;
  status: 'pending' | 'running' | 'done' | 'failed';
  pageIndex: number;
}

export interface AgentToolCallTrace {
  id: string;
  name: string;
  labelZh: string;
  status: 'running' | 'success' | 'error' | 'interrupted';
  argsSummary?: string;
  summaryZh?: string;
  args?: Record<string, unknown>;
  resultSummary?: string;
  costCny?: number;
}

export interface AgentChatMessage {
  id: string;
  role: 'assistant' | 'user' | 'system';
  content: string;
  timestamp: number;
  kind?: AgentChatMessageKind;
  quickReplies?: string[];
  toolCalls?: AgentToolCallTrace[];
  generatedImages?: Array<{
    imageUrl: string;
    labelZh: string;
    prompt: string;
    aspectRatio?: string;
    assetId?: string;
  }>;
  progressItems?: Array<{
    role: SuiteRole;
    title: string;
    status: 'pending' | 'running' | 'done' | 'failed';
    pageIndex: number;
  }>;
  appliedCommandsSummary?: string[];
  targetPageIndex?: number;
  attachmentThumbs?: string[];
  generatedImage?: {
    imageUrl: string;
    prompt: string;
    labelZh?: string;
    aspectRatio?: string;
  };
  browserResearch?: BrowserResearchPayload;
  detailIntake?: DetailIntakePayload;
  harnessRunId?: string;
  harnessRun?: HarnessRunView;
}

/* ============================================================================
 * Frozen Domain Presets & Defaults (Shared by GPU Shader, Worker & UI)
 * ============================================================================ */

export interface PreciousMetalSpec {
  id: PreciousMetalPreset;
  labelZh: string;
  labelEn: string;
  swatchHex: string;
  /** Target CIE Lab reference range (D65) for guardrail calibration. */
  targetLab: { L: number; a: number; b: number };
  /** Max allowed chroma drift (ΔE00 chroma) before yellow/red warning. */
  chromaTolerance: number;
}

export const PRECIOUS_METAL_SPECS: Record<PreciousMetalPreset, PreciousMetalSpec> = {
  silver_925: {
    id: 'silver_925',
    labelZh: '925 纯银',
    labelEn: '925 Sterling Silver',
    swatchHex: '#d8dce2',
    targetLab: { L: 86.5, a: -0.4, b: 1.2 },
    chromaTolerance: 1.6,
  },
  platinum_950: {
    id: 'platinum_950',
    labelZh: 'PT950 铂金',
    labelEn: 'PT950 Platinum',
    swatchHex: '#cfd4dc',
    targetLab: { L: 83.2, a: -0.6, b: -0.8 },
    chromaTolerance: 1.5,
  },
  gold_18k: {
    id: 'gold_18k',
    labelZh: '18K 黄金',
    labelEn: '18K Yellow Gold',
    swatchHex: '#e6c27a',
    targetLab: { L: 80.4, a: 4.5, b: 32.0 },
    chromaTolerance: 2.0,
  },
  gold_14k: {
    id: 'gold_14k',
    labelZh: '14K 浅金',
    labelEn: '14K Pale Gold',
    swatchHex: '#e5cd99',
    targetLab: { L: 83.0, a: 3.1, b: 23.5 },
    chromaTolerance: 2.0,
  },
  rose_gold_18k: {
    id: 'rose_gold_18k',
    labelZh: '18K 玫瑰金',
    labelEn: '18K Rose Gold',
    swatchHex: '#dfb1a3',
    targetLab: { L: 75.8, a: 14.5, b: 15.8 },
    chromaTolerance: 1.8,
  },
  gold_24k: {
    id: 'gold_24k',
    labelZh: '24K 足金',
    labelEn: '24K Pure Gold',
    swatchHex: '#f1be48',
    targetLab: { L: 79.2, a: 8.2, b: 46.5 },
    chromaTolerance: 2.0,
  },
};

export const DEFAULT_TRIZONE_CONFIG: TriZoneConfig = {
  enabled: true,
  mode: 'metal_edge',
  edgeAbsorptionPx: 6,
  hfStrength: 0.72,
  chromaLockStrength: 0.88,
  ambientLumaBlend: 0.35,
  metalPreset: 'gold_18k',
};

export const DEFAULT_ADJUSTMENT_DATA: AdjustmentData = {
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  saturation: 0,
  temperature: 0,
  tint: 0,
  clarity: 0,
};

export const RELIGHT_PRESETS: Record<
  Exclude<BuiltinRelightPresetName, 'custom'>,
  Omit<RelightConfig, 'enabled'>
> = {
  studio_softbox: {
    lightX: -0.35,
    lightY: -0.45,
    softbox: 0.78,
    blackCard: 0.32,
    rim: 0.45,
    sharpness: 0.55,
    temperature: 0.05,
    hueLock: true,
    focusDepth: 0.5,
    bokeh: 0.12,
    glint: 0.35,
    presetName: 'studio_softbox',
  },
  black_card_metal: {
    lightX: 0.42,
    lightY: -0.38,
    softbox: 0.45,
    blackCard: 0.82,
    rim: 0.74,
    sharpness: 0.78,
    temperature: -0.08,
    hueLock: true,
    focusDepth: 0.48,
    bokeh: 0.18,
    glint: 0.42,
    presetName: 'black_card_metal',
  },
  diamond_glint: {
    lightX: -0.18,
    lightY: -0.62,
    softbox: 0.62,
    blackCard: 0.54,
    rim: 0.68,
    sharpness: 0.88,
    temperature: -0.12,
    hueLock: true,
    focusDepth: 0.52,
    bokeh: 0.24,
    glint: 0.86,
    presetName: 'diamond_glint',
  },
  editorial_warm: {
    lightX: 0.55,
    lightY: -0.25,
    softbox: 0.68,
    blackCard: 0.4,
    rim: 0.58,
    sharpness: 0.5,
    temperature: 0.38,
    hueLock: true,
    focusDepth: 0.45,
    bokeh: 0.32,
    glint: 0.48,
    presetName: 'editorial_warm',
  },
  museum_cool: {
    lightX: 0.0,
    lightY: -0.7,
    softbox: 0.84,
    blackCard: 0.48,
    rim: 0.52,
    sharpness: 0.64,
    temperature: -0.26,
    hueLock: true,
    focusDepth: 0.5,
    bokeh: 0.1,
    glint: 0.3,
    presetName: 'museum_cool',
  },
};

export const DEFAULT_RELIGHT_CONFIG: RelightConfig = {
  enabled: false,
  ...RELIGHT_PRESETS.studio_softbox,
};

/* ============================================================================
 * Wave 4 — Canonical Suite Roles, E-Commerce Platforms & Visual Style Specs
 * ============================================================================ */

export const DEFAULT_SUITE_ROLES: BuiltinSuiteRole[] = [
  'hero_cover',
  'macro_detail',
  'model_wearing',
  'gift_scene',
  'promo_poster',
];

export const EXTENDED_SUITE_ROLES: BuiltinSuiteRole[] = [
  'white_bg_clean',
  'size_scale',
  'multi_angle',
  'flat_lay_styling',
  'ingredient_texture',
  'lifestyle_outdoor',
  'comparison_effect',
];

export const ALL_PRESET_SUITE_ROLES: BuiltinSuiteRole[] = [
  ...DEFAULT_SUITE_ROLES,
  ...EXTENDED_SUITE_ROLES,
];

export interface SuiteRoleSpec {
  role: SuiteRole;
  orderLabel: string;
  titleZh: string;
  shortTitleZh: string;
  descriptionZh: string;
  defaultRelightPreset: Exclude<BuiltinRelightPresetName, 'custom'>;
  isCore?: boolean;
}

export const SUITE_ROLE_SPECS: Record<BuiltinSuiteRole | 'custom', SuiteRoleSpec> = {
  hero_cover: {
    role: 'hero_cover',
    orderLabel: '01',
    titleZh: '01 主图封面',
    shortTitleZh: '主图封面',
    descriptionZh: '高点击静物首图 · 锁定品牌 DNA 主视觉',
    defaultRelightPreset: 'black_card_metal',
    isCore: true,
  },
  macro_detail: {
    role: 'macro_detail',
    orderLabel: '02',
    titleZh: '02 细节/工艺特写',
    shortTitleZh: '细节特写',
    descriptionZh: '100mm 微距特写 · 放大材质肌理与手工做工',
    defaultRelightPreset: 'diamond_glint',
    isCore: true,
  },
  model_wearing: {
    role: 'model_wearing',
    orderLabel: '03',
    titleZh: '03 佩戴/使用场景',
    shortTitleZh: '佩戴使用',
    descriptionZh: '真人佩戴或手持使用 · 100% 锁定真实比例',
    defaultRelightPreset: 'editorial_warm',
    isCore: true,
  },
  gift_scene: {
    role: 'gift_scene',
    orderLabel: '04',
    titleZh: '04 礼盒/氛围场景',
    shortTitleZh: '礼盒氛围',
    descriptionZh: '开箱仪式与高定陈列 · 凸显送礼与收藏感',
    defaultRelightPreset: 'editorial_warm',
    isCore: true,
  },
  promo_poster: {
    role: 'promo_poster',
    orderLabel: '05',
    titleZh: '05 核心卖点大片',
    shortTitleZh: '卖点大片',
    descriptionZh: '高转化卖点陈列大片 · 默认纯净无遮挡',
    defaultRelightPreset: 'studio_softbox',
    isCore: true,
  },
  white_bg_clean: {
    role: 'white_bg_clean',
    orderLabel: '06',
    titleZh: '06 纯白底标准图',
    shortTitleZh: '纯白底图',
    descriptionZh: 'Amazon / 天猫合规纯白底棚拍 + 真实接触阴影',
    defaultRelightPreset: 'studio_softbox',
  },
  size_scale: {
    role: 'size_scale',
    orderLabel: '07',
    titleZh: '07 尺寸/大小参照',
    shortTitleZh: '尺寸参照',
    descriptionZh: '自然手握或参照比例展示 · 降低尺寸误解退货',
    defaultRelightPreset: 'studio_softbox',
  },
  multi_angle: {
    role: 'multi_angle',
    orderLabel: '08',
    titleZh: '08 多角度三视图',
    shortTitleZh: '多角度图',
    descriptionZh: '正面 / 侧面 / 45° 立体多视角展示结构细节',
    defaultRelightPreset: 'museum_cool',
  },
  flat_lay_styling: {
    role: 'flat_lay_styling',
    orderLabel: '09',
    titleZh: '09 穿搭/桌面平拍',
    shortTitleZh: '平拍搭配',
    descriptionZh: '小红书 / TikTok 高赞俯拍 OOTD 搭配氛围',
    defaultRelightPreset: 'editorial_warm',
  },
  ingredient_texture: {
    role: 'ingredient_texture',
    orderLabel: '10',
    titleZh: '10 材质/成分解构',
    shortTitleZh: '材质解构',
    descriptionZh: '原料意象、水滴质感、面料或天然矿石肌理烘托',
    defaultRelightPreset: 'diamond_glint',
  },
  lifestyle_outdoor: {
    role: 'lifestyle_outdoor',
    orderLabel: '11',
    titleZh: '11 户外自然光实拍',
    shortTitleZh: '户外自然光',
    descriptionZh: '窗边阳光 / 街头自然光随拍 · 真实松弛种草感',
    defaultRelightPreset: 'editorial_warm',
  },
  comparison_effect: {
    role: 'comparison_effect',
    orderLabel: '12',
    titleZh: '12 工艺/质感亮点图',
    shortTitleZh: '质感亮点',
    descriptionZh: '突出核心工艺结构、层次细节或双视角对比',
    defaultRelightPreset: 'black_card_metal',
  },
  custom: {
    role: 'custom',
    orderLabel: '+',
    titleZh: '自定义镜头',
    shortTitleZh: '自定义镜头',
    descriptionZh: '按你的自定义画面描述与品牌 DNA 拍摄',
    defaultRelightPreset: 'studio_softbox',
  },
};

export function getSuiteRoleSpec(role: SuiteRole): SuiteRoleSpec {
  if (role in SUITE_ROLE_SPECS) {
    return SUITE_ROLE_SPECS[role as keyof typeof SUITE_ROLE_SPECS];
  }
  return SUITE_ROLE_SPECS.custom;
}

export interface EcommercePlatformSpec {
  id: EcommercePlatform;
  labelZh: string;
  shortLabelZh: string;
  ratioLabel: string;
  aspectRatio: '1:1' | '3:4' | '9:16';
  width: number;
  height: number;
  descriptionZh: string;
}

export const ECOMMERCE_PLATFORM_SPECS: Record<EcommercePlatform, EcommercePlatformSpec> = {
  taobao_1_1: {
    id: 'taobao_1_1',
    labelZh: '天猫 / 淘宝主图 (1:1)',
    shortLabelZh: '天猫淘宝 1:1',
    ratioLabel: '1:1',
    aspectRatio: '1:1',
    width: 1024,
    height: 1024,
    descriptionZh: '1024×1024 标准电商方形主图与详情首屏',
  },
  xiaohongshu_3_4: {
    id: 'xiaohongshu_3_4',
    labelZh: '小红书种草封面 (3:4)',
    shortLabelZh: '小红书 3:4',
    ratioLabel: '3:4',
    aspectRatio: '3:4',
    width: 1080,
    height: 1440,
    descriptionZh: '1080×1440 竖版满屏高点击种草笔记套图',
  },
  amazon_white: {
    id: 'amazon_white',
    labelZh: '亚马逊 / 跨境纯净白底 (1:1)',
    shortLabelZh: '亚马逊白底 1:1',
    ratioLabel: '1:1',
    aspectRatio: '1:1',
    width: 1024,
    height: 1024,
    descriptionZh: '1024×1024 纯净白底首图 + 极简高奢卖点附图',
  },
  douyin_9_16: {
    id: 'douyin_9_16',
    labelZh: '抖音商城 / 直播竖屏海报 (9:16)',
    shortLabelZh: '抖音竖屏 9:16',
    ratioLabel: '9:16',
    aspectRatio: '9:16',
    width: 1080,
    height: 1920,
    descriptionZh: '1080×1920 全屏沉浸式橱窗与直播间背景卡',
  },
};

export interface VisualStyleSpec {
  id: VisualStyleId;
  labelZh: string;
  subtitleZh: string;
  accentHex: string;
  surfaceHex: string;
  relightPreset: Exclude<BuiltinRelightPresetName, 'custom'>;
  promptDirective: string;
}

export const VISUAL_STYLE_SPECS: Record<VisualStyleId, VisualStyleSpec> = {
  obsidian_luxury: {
    id: 'obsidian_luxury',
    labelZh: '黑曜石高奢影棚',
    subtitleZh: '暗调丝绒 · 黑卡勾边 · 璀璨火彩',
    accentHex: '#e6c27a',
    surfaceHex: '#12141c',
    relightPreset: 'black_card_metal',
    promptDirective:
      'dark obsidian velvet haute joaillerie studio pedestal, dramatic negative-fill rim reflections, subtle caustic bokeh',
  },
  cartier_warm: {
    id: 'cartier_warm',
    labelZh: '卡地亚暖金礼赞',
    subtitleZh: '香槟金调 · 红丝绒礼盒 · 节日仪式感',
    accentHex: '#f3cf8a',
    surfaceHex: '#261419',
    relightPreset: 'editorial_warm',
    promptDirective:
      'warm champagne gold & deep burgundy velvet luxury jewelry boutique ambiance, soft golden hour highlights, refined editorial glow',
  },
  natural_morning: {
    id: 'natural_morning',
    labelZh: '清晨自然柔光',
    subtitleZh: '亚麻洞石 · 阳光斑驳 · 小红书高赞松弛感',
    accentHex: '#d4b483',
    surfaceHex: '#eae3d9',
    relightPreset: 'studio_softbox',
    promptDirective:
      'creamy travertine stone and warm ivory linen morning sunlight, dappled soft botanical shadow, airy editorial jewelry photography',
  },
  oriental_jade: {
    id: 'oriental_jade',
    labelZh: '新中式东方雅韵',
    subtitleZh: '青玉宣纸 · 留白竹影 · 东方高定珠宝美学',
    accentHex: '#9ec5b2',
    surfaceHex: '#172220',
    relightPreset: 'museum_cool',
    promptDirective:
      'contemporary oriental haute joaillerie celadon stone and dark silk, tranquil bamboo shadow silhouette, museum-grade soft diffused light',
  },
};
