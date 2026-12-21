/**
 * Lumina Jewelry Studio (Route B) — Typed Frontend BFF Client
 * All Kabuda AI Studio calls route exclusively through our Express BFF (`/api/*`)
 * so API keys and upstream TLS settings never leak to the browser.
 */

import type { StudioCommand } from '../types/commands';
import type { Director3DSettings } from './director3dPrompt';
import type {
  AgentChatMessage,
  AgentSoulSnapshot,
  AgentThinkingLevel,
  BlendMode,
  BodyPartKind,
  BrandDnaProfile,
  BrowserResearchPayload,
  BuiltinRelightPresetName,
  ColorGuardMetrics,
  ContentLanguageCode,
  DetailChannelStyle,
  DetailFontPreset,
  DetailIntakeExtraAssetSlot,
  DetailIntakeField,
  DetailIntakePayload,
  DetailPageModuleMeta,
  DetailPagePhotoSlot,
  DetailPageSectionBlock,
  DetailPinpointTarget,
  EcommercePlatform,
  HarnessRunView,
  ImageResolutionTier,
  LayerRole,
  LayerTransform,
  LayerType,
  PreciousMetalPreset,
  ProductAnalysisBrief,
  ProductConsistencyResult,
  QaJudgeReport,
  RelightConfig,
  RoiBox,
  StudioLightingPreset,
  StudioMemoryCategory,
  StudioMemoryEntry,
  StudioMemorySnapshot,
  StudioStoreProfile,
  SuiteRole,
  TextLayerData,
  TriZoneConfig,
  VisualStyleId,
} from '../types/document';

export type { AgentChatMessage };

export interface RequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(message: string, status: number, code = 'API_ERROR', details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/* ============================================================================
 * BFF Endpoint Contracts
 * ============================================================================ */

export interface HealthResponse {
  ok: boolean;
  service: string;
  version: string;
  kabudaBaseUrl: string;
  kabudaConfigured: boolean;
  verifySsl: boolean;
  uptimeSec: number;
  timestamp: string;
}

export interface KabudaBalanceResponse {
  ok: boolean;
  configured: boolean;
  mode: 'live' | 'mock';
  currency: 'CNY' | 'USD';
  balance: number;
  quotaUsed?: number;
  quotaRemaining?: number;
  userLabel?: string;
  updatedAt: string;
  raw?: Record<string, unknown>;
}

export type KabudaModelCategory =
  | 'image_gen'
  | 'image_edit'
  | 'vision_qa'
  | 'agent_llm'
  | 'svg_design';

export interface KabudaModelInfo {
  id: string;
  label: string;
  category: KabudaModelCategory;
  recommended?: boolean;
  estimatedCostCny?: number;
  supportsRefImages?: boolean;
  supports4K?: boolean;
  provider?: string;
}

export interface KabudaModelsResponse {
  ok: boolean;
  mode: 'live' | 'mock';
  models: KabudaModelInfo[];
  rawModelIds?: string[];
}

export interface GenerateSceneRequest {
  prompt: string;
  model?: string;
  aspectRatio?: '1:1' | '3:4' | '4:3' | '4:5' | '9:16' | '16:9';
  resolution?: ImageResolutionTier;
  refImageDataUrls?: string[];
  negativePrompt?: string;
  metalPreset?: PreciousMetalPreset;
  stylePreset?: string;
  count?: number;
}

export interface GeneratedImageItem {
  imageUrl: string;
  revisedPrompt?: string;
}

export interface GenerateSceneResponse {
  ok: boolean;
  mode: 'live' | 'mock';
  model: string;
  images: GeneratedImageItem[];
  costCny: number;
  latencySec: number;
  requestId?: string;
}

export interface RoiWearRequest {
  baseImageDataUrl: string;
  jewelryImageDataUrl: string;
  alphaMaskDataUrl?: string;
  roiBox: RoiBox;
  prompt: string;
  model?: string;
  metalPreset?: PreciousMetalPreset;
  bodyPart?: BodyPartKind;
  keepSkinTexture?: boolean;
  castShadowStrength?: number;
}

export interface RoiWearResponse {
  ok: boolean;
  mode: 'live' | 'mock';
  model: string;
  imageUrl: string;
  roiCropImageUrl?: string;
  costCny: number;
  latencySec: number;
  effectiveScalePxPerMm?: number;
  requestId?: string;
}

export interface DecomposeBgRequest {
  imageDataUrl: string;
  model?: string;
  preserveShadows?: boolean;
}

export interface DecomposeBgResponse {
  ok: boolean;
  mode: 'live' | 'mock';
  model: string;
  subjectImageUrl: string;
  backgroundImageUrl: string;
  alphaMaskUrl: string;
  costCny: number;
  latencySec: number;
}

export interface PerceptionRequest {
  imageDataUrl: string;
  alphaMaskUrl?: string;
  model?: string;
  generateNormal?: boolean;
  generateDepth?: boolean;
}

export interface PerceptionResponse {
  ok: boolean;
  mode: 'live' | 'mock';
  model: string;
  normalMapUrl: string;
  depthMapUrl: string;
  dominantLightDir?: { x: number; y: number; z: number };
  materialTags?: string[];
  costCny: number;
  latencySec: number;
}

export type SvgPromoStyle =
  | 'luxury_minimal'
  | 'champagne_gold'
  | 'editorial_serif'
  | 'campaign_ribbon';

export interface SvgPromoRequest {
  headline: string;
  subheadline?: string;
  priceTag?: string;
  badgeText?: string;
  style?: SvgPromoStyle;
  width?: number;
  height?: number;
  model?: string;
}

export interface SvgPromoResponse {
  ok: boolean;
  mode: 'live' | 'mock';
  model: string;
  svgContent: string;
  title: string;
  costCny: number;
  latencySec: number;
}

export interface QaJudgeRequest {
  pristineJewelryUrl: string;
  candidateImageUrl: string;
  prompt?: string;
  metalPreset?: PreciousMetalPreset;
  colorMetrics?: ColorGuardMetrics;
  model?: string;
}

export interface QaJudgeResponse {
  ok: boolean;
  mode: 'live' | 'mock';
  model: string;
  report: QaJudgeReport;
  costCny: number;
  latencySec: number;
}

export interface AgentLayerSummary {
  id: string;
  name: string;
  type: LayerType;
  role?: LayerRole;
  visible: boolean;
  opacity: number;
  blendMode: BlendMode;
  transform: LayerTransform;
  naturalWidth?: number;
  naturalHeight?: number;
  realWidthMm?: number;
  textData?: TextLayerData;
}

export interface AgentDocumentSnapshot {
  documentName: string;
  pageTitle?: string;
  suiteRole?: SuiteRole;
  width: number;
  height: number;
  selectedLayerId: string | null;
  layers: AgentLayerSummary[];
  roiBox: RoiBox | null;
  relight: RelightConfig;
  triZone: TriZoneConfig;
  lastColorMetrics: ColorGuardMetrics | null;
  activeAssetNames?: string[];
}

export interface AgentChatHistoryTurn {
  role: 'assistant' | 'user' | 'system';
  content: string;
}

export interface AgentPlanRequest {
  instruction: string;
  documentSnapshot: AgentDocumentSnapshot;
  previewDataUrl?: string;
  history?: AgentChatHistoryTurn[];
  model?: string;
}

export interface AgentPlanResponse {
  ok: boolean;
  mode: 'live' | 'mock';
  model: string;
  assistantReply: string;
  rationale?: string;
  commands: StudioCommand[];
  warnings?: string[];
  costCny: number;
  latencySec: number;
}

/* ============================================================================
 * Wave 4 — Canva Multi-Page Suite & Conversational Agent Dialog Endpoints
 * ============================================================================ */

export interface AnalyzeProductRequest {
  /** Uploaded or demo jewelry image DataURL / URL. */
  imageDataUrl: string;
  /** Optional multi-angle product reference photos (DataURLs / URLs). */
  referenceImageUrls?: string[];
  /** Optional transparent cutout DataURL pre-computed by local matting worker. */
  cutoutDataUrl?: string;
  /** Optional single-channel alpha matte DataURL from local matting worker. */
  alphaMaskDataUrl?: string;
  /** Optional 2.5D normal map DataURL pre-computed by perception worker. */
  normalMapDataUrl?: string;
  /** Optional 2.5D depth map DataURL pre-computed by perception worker. */
  depthMapDataUrl?: string;
  /** Optional initial e-commerce platform preference. */
  preferredPlatform?: EcommercePlatform;
  /** Optional initial visual style preference. */
  preferredStyleId?: VisualStyleId;
  /** Optional filename or user note hint. */
  hintText?: string;
  /** Optional locked store Brand DNA KV profile. */
  brandDna?: BrandDnaProfile;
  /** Optional target marketplace language (e.g. 'ja', 'en', 'zh'). */
  targetLanguage?: ContentLanguageCode;
  /** Optional VLM/LLM model override. */
  model?: string;
  /** Optional model thinking effort level (`none` | `low` | `medium` | `high`). */
  thinkingLevel?: AgentThinkingLevel;
}

export interface ExtractBrandDnaRequest {
  referenceImageUrls: string[];
  brandNameHint?: string;
  model?: string;
  thinkingLevel?: AgentThinkingLevel;
}

export interface ExtractBrandDnaResponse {
  ok: boolean;
  mode: 'live' | 'mock';
  model: string;
  brandDna: BrandDnaProfile;
  costCny: number;
  latencySec: number;
}

export interface AnalyzeProductResponse {
  ok: boolean;
  mode: 'live' | 'mock';
  model: string;
  brief: ProductAnalysisBrief;
  /** Warm conversational summary from the AI Jewelry Design Director. */
  directorSummary: string;
  quickReplies?: string[];
  costCny: number;
  latencySec: number;
}

export interface SuiteSuggestedTextSpec {
  name: string;
  text: string;
  x: number;
  y: number;
  fontSize: number;
  fontFamily?: string;
  fontWeight?: number | string;
  color: string;
  letterSpacing?: number;
  lineHeight?: number;
  align?: 'left' | 'center' | 'right';
  backgroundColor?: string;
  padding?: number;
  borderRadius?: number;
}

export interface GeneratedSuiteBackdropItem {
  role: SuiteRole;
  pageTitle: string;
  width: number;
  height: number;
  /** Clean scene / model / gift-box backdrop URL or DataURL for the bottom layer. */
  backdropImageUrl: string;
  /** Optional full AI composite URL or DataURL when subject is fused in-scene. */
  compositeImageUrl?: string;
  promptUsed: string;
  /** Recommended placement transform for the pristine jewelry cutout layer on this page. */
  subjectPlacement: LayerTransform;
  /** Recommended 2.5D GPU Relight preset matching this backdrop's lighting environment. */
  recommendedRelightPreset: BuiltinRelightPresetName;
  /** Pre-positioned editable Canva vector text layers (headline, selling points, price). */
  suggestedTexts: SuiteSuggestedTextSpec[];
  qualityBadge?: string;
  costCny: number;
  latencySec: number;
}

export interface GenerateSuiteRequest {
  brief: ProductAnalysisBrief;
  /** Specific suite roles to generate; defaults to `brief.selectedRoles`. */
  roles?: SuiteRole[];
  /** Optional image generation model override (e.g. 'banana-3'). */
  model?: string;
  /** Output resolution tier (default '2K'). */
  resolution?: ImageResolutionTier;
}

export interface GenerateSuiteResponse {
  ok: boolean;
  mode: 'live' | 'mock';
  model: string;
  platform: EcommercePlatform;
  styleId: VisualStyleId;
  pages: GeneratedSuiteBackdropItem[];
  /** Present when server auto-localized brief copy to match targetLanguage (e.g. ja/en). */
  localizedBriefPatch?: Partial<ProductAnalysisBrief>;
  costCny: number;
  latencySec: number;
}

export interface SuitePageOverview {
  pageIndex: number;
  documentId: string;
  pageTitle: string;
  suiteRole: SuiteRole;
  width: number;
  height: number;
  layerCount: number;
  headlineText?: string;
  qualityBadge?: string;
}

export interface AgentChatRequest {
  message: string;
  history: AgentChatHistoryTurn[];
  activePageIndex: number;
  pagesOverview: SuitePageOverview[];
  documentSnapshot: AgentDocumentSnapshot;
  productBrief: ProductAnalysisBrief | null;
  /** Optional snapshots for all suite pages so cross-page edits resolve exact layer IDs. */
  allPageSnapshots?: AgentDocumentSnapshot[];
  previewDataUrl?: string;
  model?: string;
}

export interface RegenerateSinglePageRequest {
  brief: ProductAnalysisBrief;
  role: SuiteRole;
  pageIndex: number;
  userInstruction?: string;
  resolution?: ImageResolutionTier;
  model?: string;
}

export interface RegenerateSinglePageResponse {
  ok: boolean;
  mode: 'live' | 'mock';
  model: string;
  page: GeneratedSuiteBackdropItem;
  costCny: number;
  latencySec: number;
}

export interface SplitJewelryLayerRequest {
  currentPageImageUrl: string;
  brief: ProductAnalysisBrief;
  aspectRatio?: '1:1' | '3:4' | '4:3' | '9:16' | '16:9';
  needIsolatedProduct?: boolean;
}

export interface SplitJewelryLayerResponse {
  ok: boolean;
  mode: 'live' | 'mock';
  model: string;
  /** Clean model/scene background with the old product cleanly erased. */
  cleanBackgroundUrl: string;
  /** Pixel-aligned in-place foreground product extracted directly from currentPageImageUrl on solid chroma backdrop. */
  isolatedForegroundUrl?: string;
  /** Chroma key color used for isolatedForegroundUrl ('green' = #00FF00, 'magenta' = #FF00FF, 'white' = #FFFFFF). */
  chromaKeyColor?: 'green' | 'magenta' | 'white';
  /** Legacy alias kept for backwards compatibility. */
  isolatedWhiteBgProductUrl?: string;
  costCny: number;
  latencySec: number;
}

export interface ReblendResizedJewelryRequest {
  /** Flattened layout guide showing cleanBackground + user-resized & positioned product cutout. */
  compositeGuideImageUrl: string;
  brief: ProductAnalysisBrief;
  role?: SuiteRole;
  aspectRatio?: '1:1' | '3:4' | '4:3' | '9:16' | '16:9';
  /** Explicit user-chosen scale percentage relative to the original split product (e.g. 65 means 65% of original). */
  scalePercent?: number;
  userNote?: string;
}

export interface ReblendResizedJewelryResponse {
  ok: boolean;
  mode: 'live' | 'mock';
  model: string;
  fusedImageUrl: string;
  costCny: number;
  latencySec: number;
}

export interface InpaintLocalRegionRequest {
  /** Clean current page image without UI/text overlays. */
  currentImageUrl: string;
  /** Current page image annotated with bright magenta (#FF00AA) marker showing the exact target region. */
  annotatedGuideImageUrl: string;
  /** Normalized bounding box [0..1] of the user-selected region. */
  regionNormBox: { x: number; y: number; width: number; height: number };
  prompt: string;
  brief?: ProductAnalysisBrief | null;
  includeProductRefs?: boolean;
  /** Optional 1–3 custom reference images attached specifically for this region edit (e.g. brand logo, prop, pattern, label). */
  customReferenceImageUrls?: string[];
  aspectRatio?: '1:1' | '3:4' | '4:3' | '9:16' | '16:9';
}

export interface InpaintLocalRegionResponse {
  ok: boolean;
  mode: 'live' | 'mock';
  model: string;
  regeneratedFullFrameUrl: string;
  costCny: number;
  latencySec: number;
}

export interface CheckConsistencyRequest {
  candidateImageUrl: string;
  referenceImageUrls: string[];
  productName: string;
  visualIdentityAnchor?: string;
  role?: SuiteRole;
  model?: string;
}

export interface CheckConsistencyResponse {
  ok: boolean;
  mode: 'live' | 'mock';
  model: string;
  result: ProductConsistencyResult;
  costCny: number;
  latencySec: number;
}

export interface FreeAgentStreamPayload {
  message: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  attachments?: Array<{
    dataUrl: string;
    role: 'product' | 'underlay' | 'append_product';
    name?: string;
  }>;
  workspace?: {
    productBrief?: ProductAnalysisBrief | null;
    activeBrandDna?: BrandDnaProfile | null;
    styleReferenceImageUrl?: string | null;
    recentUploadedProductUrls?: string[];
    suitePages?: Array<{
      pageIndex: number;
      role: SuiteRole;
      title: string;
      imageUrl?: string;
      hasTextLayers?: boolean;
      consistencyScore?: number;
    }>;
    activePageIndex?: number;
    lightingPreset?: StudioLightingPreset;
    selectedImageModel?: string;
    selectedImageResolution?: ImageResolutionTier;
    selectedAgentModel?: string;
    canvaViewMode?: string;
    hasDetailPage?: boolean;
  };
  model?: string;
  thinkingLevel?: AgentThinkingLevel;
}

export interface AgentChatResponse {
  ok: boolean;
  mode: 'live' | 'mock';
  model: string;
  reply: string;
  targetPageIndex?: number;
  commands: StudioCommand[];
  triggerSuiteGeneration?: boolean;
  /** Regenerate ONLY a single page instead of nuking all 5 pages. */
  regenerateSinglePage?: {
    pageIndex: number;
    instruction?: string;
  };
  /** Open interactive split & manual resize mode on target page. */
  openSplitResizeMode?: boolean;
  /** Open interactive local region selection & regenerate mode on target page. */
  openRegionInpaintMode?: boolean;
  /** Generate an image or underlay ("垫图") directly inside the Agent chat stream! */
  generateChatImage?: {
    prompt: string;
    labelZh?: string;
    aspectRatio?: '1:1' | '3:4' | '4:3' | '9:16' | '16:9';
    useProductRefs?: boolean;
  };
  /** Real-time web search, Taobao/brand link visual deconstruction, or live user-browser operation! */
  browserTask?: BrowserResearchRequest;
  briefPatch?: Partial<ProductAnalysisBrief>;
  quickReplies: string[];
  costCny: number;
  latencySec?: number;
}

/* ============================================================================
 * HTTP Client Implementation
 * ============================================================================ */

interface ErrorPayload {
  error?: string;
  message?: string;
  code?: string;
  details?: unknown;
}

const DEFAULT_TIMEOUT_MS = 300_000;

export interface BrowserResearchRequest {
  mode:
    | 'inspect_url'
    | 'web_search'
    | 'taobao_search'
    | 'inspect_active_tab'
    | 'operate_browser';
  url?: string;
  query?: string;
  userMessage?: string;
  extractBrandDna?: boolean;
  keepBrowserOpen?: boolean;
  model?: string;
  thinkingLevel?: AgentThinkingLevel;
}

export interface BrowserResearchResponse {
  ok: boolean;
  mode: 'live' | 'mock';
  model: string;
  reply: string;
  research: BrowserResearchPayload;
  quickReplies: string[];
  costCny: number;
  latencySec: number;
}

export interface KabudaAuthSessionView {
  loggedIn: boolean;
  mode: 'account' | 'apikey' | 'none';
  origin: string;
  baseUrlV1: string;
  userName: string;
  email?: string;
  maskedKey: string;
  balanceCny: number | null;
  usedCny: number | null;
  configSource: string;
  canRedeemCard: boolean;
}

export interface RemoteOtaManifest {
  version: string;
  build: string;
  releasedAt: string;
  minShellVersion: string;
  channel?: string;
  notesZh: string[];
  bundleUrl: string;
  bundleSha256: string;
  bundleSizeBytes: number;
  macDmgUrl?: string;
  winInstallerUrl?: string;
}

export interface OtaUpdaterStatus {
  ok: true;
  currentVersion: string;
  currentBuild: string;
  shellVersion: string;
  runningFromOta: boolean;
  isDesktop: boolean;
  autoUpdateEnabled: boolean;
  feedUrl: string;
  checking: boolean;
  downloading: boolean;
  downloadProgress: number;
  lastCheckedAt: string | null;
  updateAvailable: boolean;
  needsFullInstaller: boolean;
  readyToRestart: boolean;
  pendingVersion: string | null;
  pendingBuild: string | null;
  remoteManifest: RemoteOtaManifest | null;
  lastError: string | null;
}

export interface LuminaApiClient {
  getHealth(options?: RequestOptions): Promise<HealthResponse>;
  getAuthSession(options?: RequestOptions): Promise<{ ok: boolean; session: KabudaAuthSessionView }>;
  loginKabudaAccount(
    req: { origin?: string; username: string; password: string },
    options?: RequestOptions,
  ): Promise<{ ok: boolean; session: KabudaAuthSessionView }>;
  registerKabudaAccount(
    req: { origin?: string; username: string; password: string; email?: string; affCode?: string },
    options?: RequestOptions,
  ): Promise<{ ok: boolean; session: KabudaAuthSessionView }>;
  bindKabudaApiKey(
    req: { origin?: string; apiKey: string },
    options?: RequestOptions,
  ): Promise<{ ok: boolean; session: KabudaAuthSessionView }>;
  redeemKabudaCard(
    req: { code: string },
    options?: RequestOptions,
  ): Promise<{ ok: boolean; addedCny: number; session: KabudaAuthSessionView }>;
  logoutKabudaAccount(
    options?: RequestOptions,
  ): Promise<{ ok: boolean; session: KabudaAuthSessionView }>;
  getKabudaBalance(options?: RequestOptions): Promise<KabudaBalanceResponse>;
  getKabudaModels(options?: RequestOptions): Promise<KabudaModelsResponse>;
  generateScene(
    payload: GenerateSceneRequest,
    options?: RequestOptions,
  ): Promise<GenerateSceneResponse>;
  roiWear(payload: RoiWearRequest, options?: RequestOptions): Promise<RoiWearResponse>;
  decomposeBg(
    payload: DecomposeBgRequest,
    options?: RequestOptions,
  ): Promise<DecomposeBgResponse>;
  analyzePerception(
    payload: PerceptionRequest,
    options?: RequestOptions,
  ): Promise<PerceptionResponse>;
  generateSvgPromo(
    payload: SvgPromoRequest,
    options?: RequestOptions,
  ): Promise<SvgPromoResponse>;
  judgeQa(payload: QaJudgeRequest, options?: RequestOptions): Promise<QaJudgeResponse>;
  planAgentCommands(
    payload: AgentPlanRequest,
    options?: RequestOptions,
  ): Promise<AgentPlanResponse>;
  analyzeProductImage(
    req: AnalyzeProductRequest,
    options?: RequestOptions,
  ): Promise<AnalyzeProductResponse>;
  generateSuiteBackdrops(
    req: GenerateSuiteRequest,
    options?: RequestOptions,
  ): Promise<GenerateSuiteResponse>;
  regenerateSinglePage(
    req: RegenerateSinglePageRequest,
    options?: RequestOptions,
  ): Promise<RegenerateSinglePageResponse>;
  splitJewelryLayer(
    req: SplitJewelryLayerRequest,
    options?: RequestOptions,
  ): Promise<SplitJewelryLayerResponse>;
  reblendResizedJewelry(
    req: ReblendResizedJewelryRequest,
    options?: RequestOptions,
  ): Promise<ReblendResizedJewelryResponse>;
  inpaintLocalRegion(
    req: InpaintLocalRegionRequest,
    options?: RequestOptions,
  ): Promise<InpaintLocalRegionResponse>;
  checkProductConsistency(
    req: CheckConsistencyRequest,
    options?: RequestOptions,
  ): Promise<CheckConsistencyResponse>;
  extractBrandDna(
    req: ExtractBrandDnaRequest,
    options?: RequestOptions,
  ): Promise<ExtractBrandDnaResponse>;
  sendAgentChat(
    req: AgentChatRequest,
    options?: RequestOptions,
  ): Promise<AgentChatResponse>;
  streamFreeAgentChat(
    req: FreeAgentStreamPayload,
    handlers: { onEvent: (event: string, data: Record<string, unknown>) => void },
    signal?: AbortSignal,
  ): Promise<void>;
  runBrowserResearch(
    req: BrowserResearchRequest,
    options?: RequestOptions,
  ): Promise<BrowserResearchResponse>;
  normalizeUploadedFile(
    payload: { dataUrl: string; fileName?: string },
    options?: RequestOptions,
  ): Promise<{ ok: boolean; imageDataUrl: string }>;
  planDetailPageIntake(
    req: { brief: ProductAnalysisBrief },
    options?: RequestOptions,
  ): Promise<{ ok: boolean; intake: DetailIntakePayload }>;
  streamGenerateDetailPage(
    req: {
      brief: ProductAnalysisBrief;
      lightingPreset?: StudioLightingPreset;
      channel?: DetailChannelStyle;
      intakeFields?: DetailIntakeField[];
      extraAssets?: DetailIntakeExtraAssetSlot[];
      imageModel?: string;
      imageResolution?: ImageResolutionTier;
      agentModel?: string;
      thinkingLevel?: AgentThinkingLevel;
      fontPreset?: DetailFontPreset;
      reusedPhotos?: Partial<Record<DetailPagePhotoSlot['slotKey'], string>>;
      userInstruction?: string;
    },
    handlers: {
      onEvent: (event: string, data: Record<string, unknown>) => void;
    },
    signal?: AbortSignal,
  ): Promise<void>;
  editDetailPageSection(
    req: {
      section: DetailPageSectionBlock;
      globalCss: string;
      instruction: string;
      target?: DetailPinpointTarget | null;
      brief?: ProductAnalysisBrief | null;
      photos: DetailPagePhotoSlot[];
      lightingPreset?: StudioLightingPreset;
      agentModel?: string;
      imageModel?: string;
      imageResolution?: ImageResolutionTier;
      thinkingLevel?: AgentThinkingLevel;
    },
    options?: RequestOptions,
  ): Promise<{
    ok: boolean;
    section: DetailPageSectionBlock;
    updatedPhoto?: {
      slotKey: DetailPagePhotoSlot['slotKey'];
      imageUrl: string;
      latencySec: number;
      costCny: number;
    };
    replyZh: string;
    costCny: number;
    latencySec: number;
  }>;
  refineDetailPageHtml(
    req: {
      currentHtml: string;
      instruction: string;
      brief?: ProductAnalysisBrief | null;
      model?: string;
      thinkingLevel?: AgentThinkingLevel;
    },
    options?: RequestOptions,
  ): Promise<{ ok: boolean; html: string; costCny: number; latencySec: number; model: string }>;
  reshootDetailPagePhoto(
    req: {
      brief: ProductAnalysisBrief;
      slot: DetailPagePhotoSlot;
      lightingPreset?: StudioLightingPreset;
      userInstruction?: string;
      model?: string;
      resolution?: ImageResolutionTier;
    },
    options?: RequestOptions,
  ): Promise<{ ok: boolean; imageUrl: string; costCny: number; latencySec: number; model: string }>;
  exportDetailPagePng(
    req: {
      html: string;
      photos: Array<{ slotKey: string; imageUrl?: string }>;
      mode: 'long' | 'slices';
    },
    options?: RequestOptions,
  ): Promise<{
    ok: boolean;
    mode: 'long' | 'slices';
    longImageDataUrl?: string;
    width?: number;
    height?: number;
    slices?: Array<{
      id: string;
      titleZh: string;
      imageDataUrl: string;
      width: number;
      height: number;
    }>;
  }>;
  generateFlowImages(
    req: FlowGenerateRequest,
    options?: RequestOptions,
  ): Promise<FlowGenerateResponse>;
  director3DShoot(
    req: Director3DShootRequest,
    options?: RequestOptions,
  ): Promise<Director3DShootResponse>;
  listWorkspaceAssets(
    params?: { source?: string; kind?: string; query?: string; limit?: number },
    options?: RequestOptions,
  ): Promise<{ ok: boolean; assetsDirectory: string; assets: WorkspaceAssetItem[] }>;
  deleteWorkspaceAsset(
    assetId: string,
    options?: RequestOptions,
  ): Promise<{ ok: boolean; assetId: string }>;
  uploadWorkspaceAsset(
    req: { imageDataUrl: string; title?: string; tags?: string[] },
    options?: RequestOptions,
  ): Promise<{ ok: boolean; asset: WorkspaceAssetItem }>;
  getMcpStatus(options?: RequestOptions): Promise<McpStatusView>;
  regenerateMcpToken(
    options?: RequestOptions,
  ): Promise<{ ok: boolean; maskedToken: string; token: string; mcpUrl: string }>;
  startHarnessRun(
    req: {
      goal: string;
      maxBudgetCny?: number;
      qualityThreshold?: number;
      maxRepairRetries?: number;
      callerLabel?: string;
      context?: Record<string, unknown>;
    },
    options?: RequestOptions,
  ): Promise<{ ok: boolean; run: HarnessRunView }>;
  listHarnessRuns(options?: RequestOptions): Promise<{ ok: boolean; runs: HarnessRunView[] }>;
  resumeHarnessRun(
    runId: string,
    req: { userReply?: string; uploadedImageDataUrls?: string[]; addBudgetCny?: number },
    options?: RequestOptions,
  ): Promise<{ ok: boolean; run: HarnessRunView }>;
  cancelHarnessRun(runId: string, options?: RequestOptions): Promise<{ ok: boolean; run: HarnessRunView }>;
  getStudioMemory(options?: RequestOptions): Promise<{ ok: boolean; memory: StudioMemorySnapshot }>;
  updateStoreProfile(
    patch: Partial<StudioStoreProfile>,
    options?: RequestOptions,
  ): Promise<{ ok: boolean; storeProfile: StudioStoreProfile; memory: StudioMemorySnapshot }>;
  addStudioMemory(
    req: {
      category: StudioMemoryCategory;
      contentZh: string;
      promptDirectiveEn?: string;
      pinned?: boolean;
      tags?: string[];
    },
    options?: RequestOptions,
  ): Promise<{ ok: boolean; entry: StudioMemoryEntry; memory: StudioMemorySnapshot }>;
  updateStudioMemory(
    id: string,
    patch: Partial<Pick<StudioMemoryEntry, 'category' | 'contentZh' | 'promptDirectiveEn' | 'pinned' | 'tags'>>,
    options?: RequestOptions,
  ): Promise<{ ok: boolean; entry: StudioMemoryEntry; memory: StudioMemorySnapshot }>;
  deleteStudioMemory(
    id: string,
    options?: RequestOptions,
  ): Promise<{ ok: boolean; id: string; memory: StudioMemorySnapshot }>;
  getAgentSoul(options?: RequestOptions): Promise<{ ok: boolean; soul: AgentSoulSnapshot }>;
  updateAgentSoul(
    req: { content?: string; appendRule?: string },
    options?: RequestOptions,
  ): Promise<{ ok: boolean; soul: AgentSoulSnapshot }>;
  resetAgentSoul(options?: RequestOptions): Promise<{ ok: boolean; soul: AgentSoulSnapshot }>;
  getUpdaterStatus(options?: RequestOptions): Promise<OtaUpdaterStatus>;
  checkForUpdates(
    req?: { autoApplyIfEnabled?: boolean },
    options?: RequestOptions,
  ): Promise<OtaUpdaterStatus>;
  applyRemoteUpdate(options?: RequestOptions): Promise<OtaUpdaterStatus>;
  restartAppForUpdate(
    options?: RequestOptions,
  ): Promise<{ ok: boolean; restarting: boolean; message: string }>;
  updateUpdaterSettings(
    patch: { autoUpdateEnabled?: boolean; feedUrl?: string },
    options?: RequestOptions,
  ): Promise<OtaUpdaterStatus>;
}

export interface WorkspaceAssetItem {
  id: string;
  title: string;
  prompt: string;
  model: string;
  aspectRatio: string;
  resolution: string;
  transparent?: boolean;
  source: 'flow_ui' | 'mcp' | 'suite' | 'detail' | 'upload';
  callerLabel?: string;
  kind: 'flow_single' | 'suite_page' | 'detail_page' | 'product_ref';
  fileName: string;
  localFilePath: string;
  localUrl: string;
  filePathUrl: string;
  mimeType: string;
  bytes: number;
  width?: number;
  height?: number;
  costCny?: number;
  latencySec?: number;
  publicImageUrl?: string;
  tags: string[];
  createdAt: number;
}

export interface McpActivityItem {
  id: string;
  toolName: string;
  callerLabel: string;
  status: 'running' | 'ok' | 'error';
  summary: string;
  assetIds?: string[];
  costCny?: number;
  latencySec?: number;
  timestamp: number;
}

export interface McpStatusView {
  ok: boolean;
  online: boolean;
  stateless: boolean;
  protocolVersion: string;
  serverName: string;
  version: string;
  mcpUrl: string;
  apiBaseUrl: string;
  port: number;
  maskedToken: string;
  token: string;
  assetsDirectory: string;
  totalAssets: number;
  stdioScriptPath: string;
  recentActivity: McpActivityItem[];
}

export interface FlowGenerateRequest {
  prompt: string;
  model?: string;
  aspectRatio?: '1:1' | '3:4' | '4:3' | '4:5' | '9:16' | '16:9';
  resolution?: ImageResolutionTier;
  count?: number;
  transparent?: boolean;
  lightingPreset?: StudioLightingPreset | 'none';
  refImageDataUrls?: string[];
  title?: string;
  tags?: string[];
}

export interface FlowGenerateResponse {
  ok: boolean;
  model: string;
  costCny: number;
  latencySec: number;
  assets: WorkspaceAssetItem[];
}

export interface Director3DShootRequest {
  sourceImageUrl: string;
  settings: Director3DSettings;
  aspectRatio?: '1:1' | '3:4' | '4:3' | '9:16' | '16:9';
  title?: string;
  productContextZh?: string;
}

export interface Director3DShootResponse {
  ok: boolean;
  model: string;
  imageUrl: string;
  promptUsed: string;
  costCny: number;
  latencySec: number;
  asset: WorkspaceAssetItem;
}

export type DetailStreamDonePayload = {
  html: string;
  photos: DetailPagePhotoSlot[];
  modules: DetailPageModuleMeta[];
  lightingPreset: StudioLightingPreset;
  totalCostCny: number;
  totalLatencySec: number;
};

export function createApiClient(basePath = ''): LuminaApiClient {
  async function requestJson<TResponse>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    endpoint: string,
    body?: unknown,
    options?: RequestOptions,
  ): Promise<TResponse> {
    const controller = new AbortController();
    const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const timeoutHandle = globalThis.setTimeout(() => {
      controller.abort(new Error(`Request timeout after ${timeoutMs}ms`));
    }, timeoutMs);

    const onExternalAbort = (): void => {
      controller.abort(options?.signal?.reason);
    };
    if (options?.signal) {
      if (options.signal.aborted) {
        globalThis.clearTimeout(timeoutHandle);
        throw new ApiClientError('Request aborted by caller', 0, 'ABORTED');
      }
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      const response = await fetch(`${basePath}${endpoint}`, {
        method,
        headers: {
          Accept: 'application/json',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      const text = await response.text();
      let parsed: unknown = null;
      if (text.length > 0) {
        try {
          parsed = JSON.parse(text) as unknown;
        } catch {
          parsed = { message: text };
        }
      }

      if (!response.ok) {
        const errObj = (parsed ?? {}) as ErrorPayload;
        throw new ApiClientError(
          errObj.message ?? errObj.error ?? `HTTP ${response.status} on ${endpoint}`,
          response.status,
          errObj.code ?? `HTTP_${response.status}`,
          errObj.details ?? parsed,
        );
      }

      return parsed as TResponse;
    } catch (error) {
      if (error instanceof ApiClientError) {
        throw error;
      }
      if (error instanceof Error && error.name === 'AbortError') {
        throw new ApiClientError(
          `Request to ${endpoint} was aborted or timed out`,
          408,
          'TIMEOUT_OR_ABORT',
        );
      }
      throw new ApiClientError(
        error instanceof Error ? error.message : 'Unknown network error',
        0,
        'NETWORK_ERROR',
        error,
      );
    } finally {
      globalThis.clearTimeout(timeoutHandle);
      if (options?.signal) {
        options.signal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  return {
    getHealth(options) {
      return requestJson<HealthResponse>('GET', '/api/health', undefined, options);
    },
    getAuthSession(options) {
      return requestJson<{ ok: boolean; session: KabudaAuthSessionView }>(
        'GET',
        '/api/auth/session',
        undefined,
        options,
      );
    },
    loginKabudaAccount(req, options) {
      return requestJson<{ ok: boolean; session: KabudaAuthSessionView }>(
        'POST',
        '/api/auth/login',
        req,
        options,
      );
    },
    registerKabudaAccount(req, options) {
      return requestJson<{ ok: boolean; session: KabudaAuthSessionView }>(
        'POST',
        '/api/auth/register',
        req,
        options,
      );
    },
    bindKabudaApiKey(req, options) {
      return requestJson<{ ok: boolean; session: KabudaAuthSessionView }>(
        'POST',
        '/api/auth/apikey',
        req,
        options,
      );
    },
    redeemKabudaCard(req, options) {
      return requestJson<{ ok: boolean; addedCny: number; session: KabudaAuthSessionView }>(
        'POST',
        '/api/auth/redeem',
        req,
        options,
      );
    },
    logoutKabudaAccount(options) {
      return requestJson<{ ok: boolean; session: KabudaAuthSessionView }>(
        'POST',
        '/api/auth/logout',
        {},
        options,
      );
    },
    getKabudaBalance(options) {
      return requestJson<KabudaBalanceResponse>(
        'GET',
        '/api/kabuda/balance',
        undefined,
        options,
      );
    },
    getKabudaModels(options) {
      return requestJson<KabudaModelsResponse>(
        'GET',
        '/api/kabuda/models',
        undefined,
        options,
      );
    },
    generateScene(payload, options) {
      return requestJson<GenerateSceneResponse>(
        'POST',
        '/api/kabuda/generate',
        payload,
        options,
      );
    },
    roiWear(payload, options) {
      return requestJson<RoiWearResponse>('POST', '/api/kabuda/roi-wear', payload, options);
    },
    decomposeBg(payload, options) {
      return requestJson<DecomposeBgResponse>(
        'POST',
        '/api/kabuda/decompose-bg',
        payload,
        options,
      );
    },
    analyzePerception(payload, options) {
      return requestJson<PerceptionResponse>(
        'POST',
        '/api/kabuda/perception',
        payload,
        options,
      );
    },
    generateSvgPromo(payload, options) {
      return requestJson<SvgPromoResponse>(
        'POST',
        '/api/kabuda/svg-promo',
        payload,
        options,
      );
    },
    judgeQa(payload, options) {
      return requestJson<QaJudgeResponse>('POST', '/api/qa/judge', payload, options);
    },
    planAgentCommands(payload, options) {
      return requestJson<AgentPlanResponse>(
        'POST',
        '/api/agent/plan',
        payload,
        options,
      );
    },
    analyzeProductImage(req, options) {
      return requestJson<AnalyzeProductResponse>(
        'POST',
        '/api/agent/analyze-product',
        req,
        options,
      );
    },
    generateSuiteBackdrops(req, options) {
      return requestJson<GenerateSuiteResponse>(
        'POST',
        '/api/kabuda/generate-suite',
        req,
        options,
      );
    },
    regenerateSinglePage(req, options) {
      return requestJson<RegenerateSinglePageResponse>(
        'POST',
        '/api/kabuda/regenerate-page',
        req,
        options,
      );
    },
    splitJewelryLayer(req, options) {
      return requestJson<SplitJewelryLayerResponse>(
        'POST',
        '/api/kabuda/split-jewelry-layer',
        req,
        options,
      );
    },
    reblendResizedJewelry(req, options) {
      return requestJson<ReblendResizedJewelryResponse>(
        'POST',
        '/api/kabuda/reblend-resized',
        req,
        options,
      );
    },
    inpaintLocalRegion(req, options) {
      return requestJson<InpaintLocalRegionResponse>(
        'POST',
        '/api/kabuda/inpaint-region',
        req,
        options,
      );
    },
    checkProductConsistency(req, options) {
      return requestJson<CheckConsistencyResponse>(
        'POST',
        '/api/qa/consistency-check',
        req,
        options,
      );
    },
    extractBrandDna(req, options) {
      return requestJson<ExtractBrandDnaResponse>(
        'POST',
        '/api/brand/extract-dna',
        req,
        options,
      );
    },
    sendAgentChat(req, options) {
      return requestJson<AgentChatResponse>(
        'POST',
        '/api/agent/chat',
        req,
        options,
      );
    },
    runBrowserResearch(req, options) {
      return requestJson<BrowserResearchResponse>(
        'POST',
        '/api/agent/browser-research',
        req,
        options,
      );
    },
    normalizeUploadedFile(payload, options) {
      return requestJson<{ ok: boolean; imageDataUrl: string }>(
        'POST',
        '/api/utils/normalize-upload',
        payload,
        options,
      );
    },
    planDetailPageIntake(req, options) {
      return requestJson('POST', '/api/detail/plan-intake', req, options);
    },
    async streamFreeAgentChat(req, handlers, signal) {
      const res = await fetch(`${basePath}/api/agent/free-stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify(req),
        signal,
      });
      if (!res.ok || !res.body) {
        const text = await res.text().catch(() => '');
        throw new ApiClientError(text || `HTTP ${res.status}`, res.status, 'FREE_AGENT_STREAM_ERROR');
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const blocks = buf.split('\n\n');
        buf = blocks.pop() ?? '';
        for (const block of blocks) {
          const lines = block.split(/\r?\n/);
          let currentEvent = 'message';
          const dataLines: string[] = [];
          for (const line of lines) {
            if (line.startsWith('event:')) {
              currentEvent = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim());
            }
          }
          if (dataLines.length > 0) {
            try {
              const parsed = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
              handlers.onEvent(currentEvent, parsed);
            } catch {
              // ignore malformed SSE packet
            }
          }
        }
      }
    },
    async streamGenerateDetailPage(req, handlers, signal) {
      const res = await fetch(`${basePath}/api/detail/generate-stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify(req),
        signal,
      });
      if (!res.ok || !res.body) {
        const text = await res.text().catch(() => '');
        throw new ApiClientError(text || `HTTP ${res.status}`, res.status, 'DETAIL_STREAM_ERROR');
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const blocks = buf.split('\n\n');
        buf = blocks.pop() ?? '';
        for (const block of blocks) {
          const lines = block.split(/\r?\n/);
          let currentEvent = 'message';
          const dataLines: string[] = [];
          for (const line of lines) {
            if (line.startsWith('event:')) {
              currentEvent = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim());
            }
          }
          if (dataLines.length > 0) {
            try {
              const parsed = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
              handlers.onEvent(currentEvent, parsed);
            } catch {
              // ignore malformed SSE packet
            }
          }
        }
      }
    },
    editDetailPageSection(req, options) {
      return requestJson('POST', '/api/detail/edit-section', req, {
        timeoutMs: 120_000,
        ...options,
      });
    },
    refineDetailPageHtml(req, options) {
      return requestJson('POST', '/api/detail/refine-html', req, options);
    },
    reshootDetailPagePhoto(req, options) {
      return requestJson('POST', '/api/detail/reshoot-photo', req, options);
    },
    exportDetailPagePng(req, options) {
      return requestJson('POST', '/api/detail/export-png', req, {
        timeoutMs: 120_000,
        ...options,
      });
    },
    generateFlowImages(req, options) {
      return requestJson<FlowGenerateResponse>('POST', '/api/flow/generate', req, {
        timeoutMs: 240_000,
        ...options,
      });
    },
    listWorkspaceAssets(params, options) {
      const sp = new URLSearchParams();
      if (params?.source) sp.set('source', params.source);
      if (params?.kind) sp.set('kind', params.kind);
      if (params?.query) sp.set('query', params.query);
      if (params?.limit) sp.set('limit', String(params.limit));
      const qs = sp.toString();
      return requestJson<{ ok: boolean; assetsDirectory: string; assets: WorkspaceAssetItem[] }>(
        'GET',
        `/api/workspace-assets${qs ? `?${qs}` : ''}`,
        undefined,
        options,
      );
    },
    deleteWorkspaceAsset(assetId, options) {
      return requestJson<{ ok: boolean; assetId: string }>(
        'DELETE',
        `/api/workspace-assets/${encodeURIComponent(assetId)}`,
        undefined,
        options,
      );
    },
    uploadWorkspaceAsset(req, options) {
      return requestJson<{ ok: boolean; asset: WorkspaceAssetItem }>(
        'POST',
        '/api/workspace-assets/upload',
        req,
        options,
      );
    },
    getMcpStatus(options) {
      return requestJson<McpStatusView>('GET', '/api/mcp/status', undefined, options);
    },
    regenerateMcpToken(options) {
      return requestJson<{ ok: boolean; maskedToken: string; token: string; mcpUrl: string }>(
        'POST',
        '/api/mcp/regenerate-token',
        {},
        options,
      );
    },
    startHarnessRun(req, options) {
      return requestJson<{ ok: boolean; run: HarnessRunView }>(
        'POST',
        '/api/harness/runs',
        req,
        options,
      );
    },
    listHarnessRuns(options) {
      return requestJson<{ ok: boolean; runs: HarnessRunView[] }>(
        'GET',
        '/api/harness/runs',
        undefined,
        options,
      );
    },
    resumeHarnessRun(runId, req, options) {
      return requestJson<{ ok: boolean; run: HarnessRunView }>(
        'POST',
        `/api/harness/runs/${encodeURIComponent(runId)}/resume`,
        req,
        options,
      );
    },
    cancelHarnessRun(runId, options) {
      return requestJson<{ ok: boolean; run: HarnessRunView }>(
        'POST',
        `/api/harness/runs/${encodeURIComponent(runId)}/cancel`,
        {},
        options,
      );
    },
    getStudioMemory(options) {
      return requestJson<{ ok: boolean; memory: StudioMemorySnapshot }>(
        'GET',
        '/api/memory',
        undefined,
        options,
      );
    },
    updateStoreProfile(patch, options) {
      return requestJson<{ ok: boolean; storeProfile: StudioStoreProfile; memory: StudioMemorySnapshot }>(
        'PUT',
        '/api/memory/profile',
        patch,
        options,
      );
    },
    addStudioMemory(req, options) {
      return requestJson<{ ok: boolean; entry: StudioMemoryEntry; memory: StudioMemorySnapshot }>(
        'POST',
        '/api/memory/entries',
        req,
        options,
      );
    },
    updateStudioMemory(id, patch, options) {
      return requestJson<{ ok: boolean; entry: StudioMemoryEntry; memory: StudioMemorySnapshot }>(
        'PATCH',
        `/api/memory/entries/${encodeURIComponent(id)}`,
        patch,
        options,
      );
    },
    deleteStudioMemory(id, options) {
      return requestJson<{ ok: boolean; id: string; memory: StudioMemorySnapshot }>(
        'DELETE',
        `/api/memory/entries/${encodeURIComponent(id)}`,
        undefined,
        options,
      );
    },
    getAgentSoul(options) {
      return requestJson<{ ok: boolean; soul: AgentSoulSnapshot }>(
        'GET',
        '/api/soul',
        undefined,
        options,
      );
    },
    updateAgentSoul(req, options) {
      return requestJson<{ ok: boolean; soul: AgentSoulSnapshot }>(
        'PUT',
        '/api/soul',
        req,
        options,
      );
    },
    resetAgentSoul(options) {
      return requestJson<{ ok: boolean; soul: AgentSoulSnapshot }>(
        'POST',
        '/api/soul/reset',
        {},
        options,
      );
    },
    director3DShoot(req, options) {
      return requestJson<Director3DShootResponse>(
        'POST',
        '/api/kabuda/director-3d',
        req,
        {
          ...options,
          timeoutMs: options?.timeoutMs ?? 240_000,
        },
      );
    },
    getUpdaterStatus(options) {
      return requestJson<OtaUpdaterStatus>('GET', '/api/updater/status', undefined, options);
    },
    checkForUpdates(req, options) {
      return requestJson<OtaUpdaterStatus>('POST', '/api/updater/check', req ?? {}, {
        ...options,
        timeoutMs: options?.timeoutMs ?? 30_000,
      });
    },
    applyRemoteUpdate(options) {
      return requestJson<OtaUpdaterStatus>('POST', '/api/updater/apply', {}, {
        ...options,
        timeoutMs: options?.timeoutMs ?? 120_000,
      });
    },
    restartAppForUpdate(options) {
      return requestJson<{ ok: boolean; restarting: boolean; message: string }>(
        'POST',
        '/api/updater/restart',
        {},
        options,
      );
    },
    updateUpdaterSettings(patch, options) {
      return requestJson<OtaUpdaterStatus>('PUT', '/api/updater/settings', patch, options);
    },
  };
}

export const apiClient: LuminaApiClient = createApiClient('');
