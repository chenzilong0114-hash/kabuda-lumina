/**
 * Lumina Jewelry Studio (Route B) — Canonical Zustand + Immer + Zundo Store
 * Single source of truth for document state, layers, ROI, staging tray,
 * brand asset cabinet, Kabuda telemetry, and the Unified Command Bus.
 */

import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { temporal } from 'zundo';
import type {
  AsyncTriggerCommand,
  CommandLogEntry,
  CommandSource,
  StudioCommand,
} from '../types/commands';
import {
  isAsyncTriggerCommand,
  summarizeStudioCommand,
} from '../types/commands';
import type {
  AgentChatMessage,
  AgentThinkingLevel,
  BrandAsset,
  BuiltinRelightPresetName,
  CaliperMeasurement,
  CanvaLeftTab,
  CanvaViewMode,
  ColorGuardMetrics,
  DetailFontPreset,
  ImageResolutionTier,
  LayerNode,
  LayerTransform,
  ProductAnalysisBrief,
  RelightConfig,
  RoiBox,
  StagingCandidate,
  StudioDocument,
  SuiteRole,
  ToolId,
  TriZoneConfig,
  UiEdition,
  ViewportState,
  WorkspaceMode,
} from '../types/document';
import {
  clampImageResolutionForModel,
  DEFAULT_ADJUSTMENT_DATA,
  DEFAULT_RELIGHT_CONFIG,
  DEFAULT_SUITE_ROLES,
  DEFAULT_TRIZONE_CONFIG,
  getSuiteRoleSpec,
  RELIGHT_PRESETS,
} from '../types/document';
import type {
  AgentDocumentSnapshot,
  KabudaModelInfo,
  SuitePageOverview,
} from '../services/apiClient';

/* ============================================================================
 * Utilities & Pre-Seeded Luxury SVG Data-URL Placeholders
 * ============================================================================ */

function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function encodeSvgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

export const SAMPLE_RING_SVG = encodeSvgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <radialGradient id="gGlow" cx="50%" cy="42%" r="48%">
      <stop offset="0%" stop-color="#f8e3b2" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#0e0f13" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="goldBand" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#f7e2ad"/>
      <stop offset="35%" stop-color="#d7aa57"/>
      <stop offset="68%" stop-color="#f3d693"/>
      <stop offset="100%" stop-color="#9e7430"/>
    </linearGradient>
    <linearGradient id="diamondFacet" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="45%" stop-color="#dce8f8"/>
      <stop offset="100%" stop-color="#9bb6d8"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" fill="url(#gGlow)"/>
  <ellipse cx="256" cy="300" rx="118" ry="122" fill="none" stroke="url(#goldBand)" stroke-width="26"/>
  <ellipse cx="256" cy="300" rx="104" ry="108" fill="none" stroke="#fff3d1" stroke-opacity="0.35" stroke-width="3"/>
  <polygon points="256,112 318,164 294,218 218,218 194,164" fill="url(#diamondFacet)" stroke="#ffffff" stroke-width="2.5"/>
  <polygon points="256,112 284,164 256,218 228,164" fill="#ffffff" fill-opacity="0.55"/>
  <line x1="194" y1="164" x2="318" y2="164" stroke="#ffffff" stroke-opacity="0.85" stroke-width="2"/>
  <circle cx="206" cy="188" r="6" fill="url(#goldBand)"/>
  <circle cx="306" cy="188" r="6" fill="url(#goldBand)"/>
  <circle cx="256" cy="108" r="3" fill="#ffffff"/>
</svg>
`);

export const SAMPLE_PENDANT_SVG = encodeSvgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="ptGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#f2f5fa"/>
      <stop offset="50%" stop-color="#b8c3d4"/>
      <stop offset="100%" stop-color="#7c8799"/>
    </linearGradient>
  </defs>
  <path d="M170 40 Q256 178 342 40" fill="none" stroke="url(#ptGrad)" stroke-width="5"/>
  <polygon points="256,162 326,274 256,396 186,274" fill="url(#ptGrad)" stroke="#ffffff" stroke-width="3"/>
  <polygon points="256,192 298,274 256,356 214,274" fill="#e6f2ff" fill-opacity="0.72"/>
  <circle cx="256" cy="150" r="14" fill="none" stroke="url(#ptGrad)" stroke-width="6"/>
</svg>
`);

export const SAMPLE_EARRING_SVG = encodeSvgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="roseGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#f5d2c7"/>
      <stop offset="50%" stop-color="#d79685"/>
      <stop offset="100%" stop-color="#9c5f52"/>
    </linearGradient>
  </defs>
  <g fill="url(#roseGrad)" stroke="#ffeae3" stroke-width="3">
    <circle cx="256" cy="196" r="56"/>
    <circle cx="256" cy="316" r="56"/>
    <circle cx="196" cy="256" r="56"/>
    <circle cx="316" cy="256" r="56"/>
  </g>
  <circle cx="256" cy="256" r="26" fill="#fff7f3"/>
</svg>
`);

const SAMPLE_MODEL_HAND_SVG = encodeSvgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="bgVelvet" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#1e2029"/>
      <stop offset="100%" stop-color="#0f1015"/>
    </linearGradient>
    <linearGradient id="skinTone" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#e7c6b3"/>
      <stop offset="100%" stop-color="#c39a84"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" fill="url(#bgVelvet)"/>
  <path d="M148 470 C156 360 176 260 202 184 C210 160 232 162 232 188 L228 286 L252 152 C258 124 284 128 282 158 L272 288 L302 174 C310 148 334 156 326 186 L306 312 L344 236 C356 216 376 228 364 256 C342 316 332 390 326 470 Z" fill="url(#skinTone)" opacity="0.92"/>
  <text x="24" y="484" fill="#a1a7b8" font-family="sans-serif" font-size="18" letter-spacing="2">HAND MODEL SLOT</text>
</svg>
`);

const SAMPLE_MODEL_EAR_SVG = encodeSvgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" fill="#171922"/>
  <path d="M220 120 C312 108 352 212 314 304 C290 364 244 402 204 378 C176 360 184 304 214 282 C240 264 268 214 236 184" fill="none" stroke="#d8b49f" stroke-width="26" stroke-linecap="round"/>
  <circle cx="218" cy="364" r="10" fill="#e6c27a"/>
  <text x="24" y="484" fill="#a1a7b8" font-family="sans-serif" font-size="18" letter-spacing="2">EAR PROFILE SLOT</text>
</svg>
`);

const SAMPLE_MODEL_NECK_SVG = encodeSvgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" fill="#151720"/>
  <path d="M188 80 L206 238 C164 280 96 312 52 346 L52 460 L460 460 L460 346 C416 312 348 280 306 238 L324 80 Z" fill="#cfa994" opacity="0.88"/>
  <path d="M188 262 Q256 322 324 262" fill="none" stroke="#e6c27a" stroke-width="3" stroke-dasharray="6 6"/>
  <text x="24" y="484" fill="#a1a7b8" font-family="sans-serif" font-size="18" letter-spacing="2">NECKLINE SLOT</text>
</svg>
`);

export const STUDIO_VELVET_BG_SVG = encodeSvgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <radialGradient id="studioSpot" cx="50%" cy="42%" r="62%">
      <stop offset="0%" stop-color="#272b38"/>
      <stop offset="55%" stop-color="#15171f"/>
      <stop offset="100%" stop-color="#0b0c10"/>
    </radialGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#studioSpot)"/>
  <ellipse cx="512" cy="740" rx="340" ry="64" fill="#000000" fill-opacity="0.45"/>
</svg>
`);

export const INITIAL_BRAND_ASSETS: BrandAsset[] = [
  {
    id: 'asset_jewelry_ring_18k',
    kind: 'jewelry',
    name: '星耀 18K 黄金六爪钻戒',
    thumbnailUrl: SAMPLE_RING_SVG,
    refUrls: [SAMPLE_RING_SVG],
    realWidthMm: 14.5,
    metalPreset: 'gold_18k',
    skuCode: 'LM-RG-18K-01',
    tags: ['18K黄金', '钻戒', '主推款'],
  },
  {
    id: 'asset_jewelry_pendant_pt950',
    kind: 'jewelry',
    name: '冰川 PT950 铂金菱形吊坠',
    thumbnailUrl: SAMPLE_PENDANT_SVG,
    refUrls: [SAMPLE_PENDANT_SVG],
    realWidthMm: 18.0,
    metalPreset: 'platinum_950',
    skuCode: 'LM-PD-PT-04',
    tags: ['PT950铂金', '吊坠', '冷色调'],
  },
  {
    id: 'asset_jewelry_earring_rose',
    kind: 'jewelry',
    name: '繁花 18K 玫瑰金四叶耳钉',
    thumbnailUrl: SAMPLE_EARRING_SVG,
    refUrls: [SAMPLE_EARRING_SVG],
    realWidthMm: 12.0,
    metalPreset: 'rose_gold_18k',
    skuCode: 'LM-ER-RG-09',
    tags: ['18K玫瑰金', '耳钉'],
  },
  {
    id: 'asset_model_hand_01',
    kind: 'model',
    name: '高奢丝绒手模（法式纤指）',
    thumbnailUrl: SAMPLE_MODEL_HAND_SVG,
    refUrls: [SAMPLE_MODEL_HAND_SVG],
    bodyPart: 'hand',
    tags: ['手部特写', '16mm参考指宽'],
  },
  {
    id: 'asset_model_ear_01',
    kind: 'model',
    name: '暗调侧颜耳廓模',
    thumbnailUrl: SAMPLE_MODEL_EAR_SVG,
    refUrls: [SAMPLE_MODEL_EAR_SVG],
    bodyPart: 'ear',
    tags: ['耳部特写', '20mm参考耳垂'],
  },
  {
    id: 'asset_model_neck_01',
    kind: 'model',
    name: '天鹅颈锁骨棚拍模',
    thumbnailUrl: SAMPLE_MODEL_NECK_SVG,
    refUrls: [SAMPLE_MODEL_NECK_SVG],
    bodyPart: 'neck',
    tags: ['颈部锁骨', '110mm参考颈宽'],
  },
];

export function createDefaultDocument(): StudioDocument {
  return {
    id: createId('doc'),
    name: 'Lumina 高奢主图项目_01',
    suiteRole: 'hero_cover',
    pageTitle: '01 主图封面',
    qualityBadge: 'CIE Lab 色准守护就绪',
    width: 1024,
    height: 1024,
    layers: [
      {
        id: 'layer_studio_bg',
        name: '黑曜石丝绒影棚底图',
        type: 'raster',
        role: 'background',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'normal',
        transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
        imageDataUrl: STUDIO_VELVET_BG_SVG,
        naturalWidth: 1024,
        naturalHeight: 1024,
      },
      {
        id: 'layer_jewelry_subject',
        name: '星耀 18K 黄金六爪钻戒 (主体)',
        type: 'raster',
        role: 'jewelry_subject',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'normal',
        transform: { x: 256, y: 256, scaleX: 1, scaleY: 1, rotation: 0 },
        imageDataUrl: SAMPLE_RING_SVG,
        originalImageDataUrl: SAMPLE_RING_SVG,
        realWidthMm: 14.5,
        naturalWidth: 512,
        naturalHeight: 512,
      },
    ],
    roiBox: null,
    stagingCandidates: [],
    activeCandidateId: null,
    splitWipeRatio: 0.5,
    splitWipeEnabled: false,
    loupeEnabled: false,
    relight: { ...DEFAULT_RELIGHT_CONFIG },
    triZone: { ...DEFAULT_TRIZONE_CONFIG },
    lastColorMetrics: null,
    caliper: null,
  };
}

export function createDefaultProductBrief(): ProductAnalysisBrief {
  return {
    productName: '18K 黄金四爪星耀钻戒',
    category: 'ring',
    detectedMetal: 'gold_18k',
    metalLabel: '18K 黄金 (Au750)',
    gemstoneSummary: '主石 50分 D色 八心八箭圆钻',
    estimatedSizeMm: 14.5,
    craftHighlights: ['四爪皇冠镶嵌', '高抛光流线戒臂', '八心八箭璀璨切面'],
    suggestedHeadline: '星耀之冕 · 18K 黄金钻戒',
    suggestedSubhead: 'Au750 高奢手工微镶 · 每一面皆绽放璀璨火彩',
    suggestedPrice: '¥1,999',
    suggestedSellingPoints: [
      'Au750 18K 黄金戒托 · CIE Lab 零偏色真实还原',
      '四爪皇冠高挑镶嵌 · 360° 进光释放钻石火彩',
      '人体工学内弧抛光戒臂 · 贴合纤指舒适佩戴',
    ],
    platform: 'xiaohongshu_3_4',
    styleId: 'obsidian_luxury',
    selectedRoles: [...DEFAULT_SUITE_ROLES],
    productCutoutUrl: SAMPLE_RING_SVG,
    sourceImageUrl: SAMPLE_RING_SVG,
  };
}

export const INITIAL_WELCOME_CHAT_MESSAGE: AgentChatMessage = {
  id: 'msg_welcome_director',
  role: 'assistant',
  kind: 'welcome',
  timestamp: Date.now(),
  content:
    '你好！把手机随手拍的 **任意行业商品图**（美妆、服饰、数码、食品、家居、饰品均可，支持苹果 HEIC 多角度原图）发给我，我会为您自动识品、定制专属电商套图类型，并自动比对原图核验产品一致性！',
  quickReplies: [
    '支持哪些行业的商品图？',
    '上身/场景图比例不对怎么手动调大小？',
    '局部细节有误差怎么单独重画？',
  ],
};

function syncActiveSuitePageInDraft(state: {
  document: StudioDocument;
  suitePages: StudioDocument[];
  activePageIndex: number;
}): void {
  if (state.suitePages.length === 0) {
    state.activePageIndex = 0;
    return;
  }
  const safeIdx = clamp(state.activePageIndex, 0, state.suitePages.length - 1);
  state.activePageIndex = safeIdx;
  state.suitePages[safeIdx] = state.document;
}

function pickPreferredLayerId(
  doc: StudioDocument,
  previousLayerId?: string | null,
): string | null {
  if (previousLayerId && doc.layers.some((l) => l.id === previousLayerId)) {
    return previousLayerId;
  }
  const subject = doc.layers.find((l) => l.role === 'jewelry_subject' && !l.locked);
  if (subject) return subject.id;
  const topUnlocked = [...doc.layers].reverse().find((l) => l.visible && !l.locked);
  if (topUnlocked) return topUnlocked.id;
  return doc.layers[doc.layers.length - 1]?.id ?? null;
}

function buildSnapshotForDoc(
  doc: StudioDocument,
  selectedLayerId: string | null,
  activeAssets: string[],
): AgentDocumentSnapshot {
  return {
    documentName: doc.name,
    pageTitle: doc.pageTitle,
    suiteRole: doc.suiteRole,
    width: doc.width,
    height: doc.height,
    selectedLayerId: doc.layers.some((l) => l.id === selectedLayerId)
      ? selectedLayerId
      : pickPreferredLayerId(doc, null),
    layers: doc.layers.map((l) => ({
      id: l.id,
      name: l.name,
      type: l.type,
      role: l.role,
      visible: l.visible,
      opacity: l.opacity,
      blendMode: l.blendMode,
      transform: { ...l.transform },
      naturalWidth: l.naturalWidth,
      naturalHeight: l.naturalHeight,
      realWidthMm: l.realWidthMm,
      textData: l.textData ? { ...l.textData } : undefined,
    })),
    roiBox: doc.roiBox ? { ...doc.roiBox } : null,
    relight: { ...doc.relight },
    triZone: { ...doc.triZone },
    lastColorMetrics: doc.lastColorMetrics ? { ...doc.lastColorMetrics } : null,
    activeAssetNames: activeAssets,
  };
}

/* ============================================================================
 * Async Command Bus Bridge (decouples Store from Worker & BFF Orchestration)
 * ============================================================================ */

export interface PendingAsyncCommand {
  logId: string;
  command: AsyncTriggerCommand;
  source: CommandSource;
  enqueuedAt: number;
}

export type AsyncCommandHandler = (entry: PendingAsyncCommand) => void | Promise<void>;

const asyncCommandHandlers = new Set<AsyncCommandHandler>();

export function registerAsyncCommandHandler(handler: AsyncCommandHandler): () => void {
  asyncCommandHandlers.add(handler);
  return () => {
    asyncCommandHandlers.delete(handler);
  };
}

/* ============================================================================
 * Store Interface & State Shape
 * ============================================================================ */

export interface KabudaBalanceState {
  configured: boolean;
  mode: 'live' | 'mock';
  currency: 'CNY' | 'USD';
  balance: number;
  quotaUsed?: number;
  quotaRemaining?: number;
  userLabel?: string;
  loading: boolean;
  error: string | null;
  updatedAt: string | null;
}

export interface StudioState {
  /* Workspace & Viewport */
  workspaceMode: WorkspaceMode;
  activeTool: ToolId;
  viewport: ViewportState;

  /* Wave 4 — Canva Edition, Multi-Page Suite & Conversational Agent Sidebar */
  uiEdition: UiEdition;
  canvaViewMode: CanvaViewMode;
  canvaLeftTab: CanvaLeftTab;
  agentChatOpen: boolean;
  inlineEditingLayerId: string | null;
  suitePages: StudioDocument[];
  activePageIndex: number;
  productBrief: ProductAnalysisBrief | null;
  chatMessages: AgentChatMessage[];
  suiteGenerating: boolean;

  /* Undoable Document State (Always reflects active page `suitePages[activePageIndex]`) */
  document: StudioDocument;
  selectedLayerId: string | null;

  /* Brand Asset Cabinet */
  brandAssets: BrandAsset[];
  activeJewelryAssetId: string | null;
  activeModelAssetId: string | null;

  /* Kabuda API Telemetry */
  kabudaBalance: KabudaBalanceState;
  availableModels: KabudaModelInfo[];
  selectedImageModel: string;
  selectedImageResolution: ImageResolutionTier;
  selectedAgentModel: string;
  selectedThinkingLevel: AgentThinkingLevel;
  selectedDetailFontPreset: DetailFontPreset;
  sessionSpentCny: number;

  /* Execution & Unified Command Bus */
  isProcessing: boolean;
  processingLabel: string | null;
  commandLog: CommandLogEntry[];
  pendingAsyncCommands: PendingAsyncCommand[];

  /* Actions — Workspace */
  setWorkspaceMode: (mode: WorkspaceMode) => void;
  setActiveTool: (tool: ToolId) => void;
  setViewport: (patch: Partial<ViewportState>) => void;
  resetViewport: () => void;
  zoomBy: (factor: number, anchor?: { x: number; y: number }) => void;

  /* Actions — Wave 4 Canva Multi-Page Suite & Agent Dialog */
  setUiEdition: (ed: UiEdition) => void;
  setCanvaViewMode: (mode: CanvaViewMode) => void;
  setCanvaLeftTab: (tab: CanvaLeftTab) => void;
  setAgentChatOpen: (open: boolean) => void;
  setInlineEditingLayerId: (id: string | null) => void;
  switchSuitePage: (index: number) => void;
  getSyncedSuitePages: () => StudioDocument[];
  replaceSuitePages: (pages: StudioDocument[], activeIdx?: number) => void;
  loadProjectSnapshot: (snapshot: {
    suitePages: StudioDocument[];
    activePageIndex?: number;
    productBrief: ProductAnalysisBrief | null;
    chatMessages: AgentChatMessage[];
    canvaViewMode?: CanvaViewMode;
  }) => void;
  addBlankOrClonedSuitePage: (options?: {
    cloneCurrent?: boolean;
    suiteRole?: SuiteRole;
    pageTitle?: string;
  }) => number;
  deleteSuitePage: (index: number) => void;
  updateSuitePageAt: (
    index: number,
    updater: StudioDocument | ((doc: StudioDocument) => StudioDocument),
  ) => void;
  setProductBrief: (brief: ProductAnalysisBrief | null) => void;
  patchProductBrief: (patch: Partial<ProductAnalysisBrief>) => void;
  appendChatMessage: (
    msg: Omit<AgentChatMessage, 'id' | 'timestamp'> & {
      id?: string;
      timestamp?: number;
    },
  ) => string;
  updateChatMessage: (id: string, patch: Partial<AgentChatMessage>) => void;
  clearChatMessages: () => void;
  setSuiteGenerating: (flag: boolean) => void;

  /* Actions — Document & Layer CRUD */
  setDocument: (doc: StudioDocument, selectedLayerId?: string | null) => void;
  resetDocument: () => void;
  updateDocumentMeta: (patch: {
    name?: string;
    width?: number;
    height?: number;
    suiteRole?: SuiteRole;
    pageTitle?: string;
    qualityBadge?: string;
  }) => void;
  selectLayer: (layerId: string | null) => void;
  addLayer: (
    layer: Omit<LayerNode, 'id'> & { id?: string },
    insertIndex?: number,
  ) => string;
  updateLayer: (layerId: string, patch: Partial<LayerNode>) => void;
  updateLayerTransform: (layerId: string, patch: Partial<LayerTransform>) => void;
  removeLayer: (layerId: string) => void;
  reorderLayer: (layerId: string, toIndex: number) => void;
  duplicateLayer: (layerId: string) => string | null;
  setLayerImage: (
    layerId: string,
    imageDataUrl: string,
    options?: {
      preserveOriginal?: boolean;
      naturalWidth?: number;
      naturalHeight?: number;
    },
  ) => void;
  setLayerPerceptionMaps: (
    layerId: string,
    maps: {
      normalMapUrl?: string;
      depthMapUrl?: string;
      alphaMaskUrl?: string;
    },
  ) => void;

  /* Actions — Precision Inspection, Relight, Tri-Zone, ROI */
  setRoiBox: (roiBox: RoiBox | null) => void;
  setCaliper: (caliper: CaliperMeasurement | null) => void;
  setSplitWipe: (patch: { enabled?: boolean; ratio?: number }) => void;
  setLoupeEnabled: (enabled: boolean) => void;
  updateRelight: (patch: Partial<RelightConfig>) => void;
  updateTriZone: (patch: Partial<TriZoneConfig>) => void;
  setLastColorMetrics: (metrics: ColorGuardMetrics | null) => void;

  /* Actions — Staging Candidates */
  addStagingCandidate: (
    candidate: Omit<StagingCandidate, 'id' | 'createdAt'> & {
      id?: string;
      createdAt?: number;
    },
  ) => string;
  updateStagingCandidate: (
    candidateId: string,
    patch: Partial<StagingCandidate>,
  ) => void;
  removeStagingCandidate: (candidateId: string) => void;
  setActiveCandidate: (candidateId: string | null) => void;
  promoteCandidateToCanvas: (candidateId: string) => void;

  /* Actions — Brand Asset Cabinet */
  addBrandAsset: (asset: Omit<BrandAsset, 'id'> & { id?: string }) => string;
  updateBrandAsset: (assetId: string, patch: Partial<BrandAsset>) => void;
  removeBrandAsset: (assetId: string) => void;
  selectBrandAsset: (kind: 'jewelry' | 'model', assetId: string | null) => void;

  /* Actions — Kabuda & Processing */
  setKabudaBalance: (patch: Partial<KabudaBalanceState>) => void;
  setAvailableModels: (models: KabudaModelInfo[]) => void;
  setSelectedImageModel: (modelId: string) => void;
  setSelectedImageResolution: (res: ImageResolutionTier) => void;
  setSelectedAgentModel: (modelId: string) => void;
  setSelectedThinkingLevel: (level: AgentThinkingLevel) => void;
  setSelectedDetailFontPreset: (preset: DetailFontPreset) => void;
  recordSpend: (costCny: number) => void;
  setProcessing: (busy: boolean, label?: string | null) => void;

  /* Actions — Unified Command Bus */
  dispatchCommand: (cmd: StudioCommand, source?: CommandSource) => CommandLogEntry;
  dispatchCommandBatch: (
    cmds: StudioCommand[],
    source?: CommandSource,
  ) => CommandLogEntry[];
  resolveCommandLog: (
    logId: string,
    status: 'completed' | 'failed',
    error?: string,
  ) => void;
  consumePendingAsyncCommand: (logId: string) => void;
  clearCommandLog: () => void;

  /* Selectors / Snapshots */
  getAgentDocumentSnapshot: (pageIndex?: number) => AgentDocumentSnapshot;
  getPagesOverview: () => SuitePageOverview[];
  getAllAgentPageSnapshots: () => AgentDocumentSnapshot[];
}

export interface StudioTemporalSlice {
  document: StudioDocument;
  selectedLayerId: string | null;
  suitePages: StudioDocument[];
  activePageIndex: number;
}

function readStoredModel(key: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  try {
    const val = window.localStorage.getItem(key)?.trim();
    return val || fallback;
  } catch {
    return fallback;
  }
}

function writeStoredModel(key: string, modelId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, modelId);
  } catch {
    // Ignore storage quota errors
  }
}

const IMAGE_MODEL_KEY = 'lumina_selected_image_model_v1';
const IMAGE_RESOLUTION_KEY = 'lumina_selected_image_resolution_v1';
const AGENT_MODEL_KEY = 'lumina_selected_agent_model_v1';

function readStoredImageResolution(modelId: string): ImageResolutionTier {
  const raw = readStoredModel(IMAGE_RESOLUTION_KEY, '2K');
  return clampImageResolutionForModel(modelId, raw);
}
const THINKING_LEVEL_KEY = 'lumina_selected_thinking_level_v1';
const DETAIL_FONT_PRESET_KEY = 'lumina_detail_font_preset_v1';

function readStoredThinkingLevel(): AgentThinkingLevel {
  const raw = readStoredModel(THINKING_LEVEL_KEY, 'medium');
  if (raw === 'none' || raw === 'low' || raw === 'medium' || raw === 'high') {
    return raw;
  }
  return 'medium';
}

function readStoredDetailFontPreset(): DetailFontPreset {
  const raw = readStoredModel(DETAIL_FONT_PRESET_KEY, 'luxury_serif');
  if (
    raw === 'luxury_serif' ||
    raw === 'editorial_playfair' ||
    raw === 'modern_minimal' ||
    raw === 'oriental_editorial'
  ) {
    return raw;
  }
  return 'luxury_serif';
}

const initialDoc = createDefaultDocument();

export const useStudioStore = create<StudioState>()(
  temporal(
    immer((set, get) => ({
      workspaceMode: 'studio',
      activeTool: 'select',
      viewport: { panX: 0, panY: 0, zoom: 1 },

      uiEdition: 'canva',
      canvaViewMode: 'flow_waterfall',
      canvaLeftTab: 'templates',
      agentChatOpen: false,
      inlineEditingLayerId: null,
      suitePages: [],
      activePageIndex: 0,
      productBrief: null,
      chatMessages: [],
      suiteGenerating: false,

      document: initialDoc,
      selectedLayerId: null,

      brandAssets: [],
      activeJewelryAssetId: null,
      activeModelAssetId: null,

      kabudaBalance: {
        configured: false,
        mode: 'mock',
        currency: 'CNY',
        balance: 0,
        loading: false,
        error: null,
        updatedAt: null,
      },
      availableModels: [],
      selectedImageModel: readStoredModel(IMAGE_MODEL_KEY, 'banana-3'),
      selectedImageResolution: readStoredImageResolution(
        readStoredModel(IMAGE_MODEL_KEY, 'banana-3'),
      ),
      selectedAgentModel: readStoredModel(AGENT_MODEL_KEY, 'gem-4-neon'),
      selectedThinkingLevel: readStoredThinkingLevel(),
      selectedDetailFontPreset: readStoredDetailFontPreset(),
      sessionSpentCny: 0,

      isProcessing: false,
      processingLabel: null,
      commandLog: [],
      pendingAsyncCommands: [],

      /* ---------------- Workspace & Viewport ---------------- */
      setWorkspaceMode(mode) {
        set((state) => {
          state.workspaceMode = mode;
        });
      },

      setActiveTool(tool) {
        set((state) => {
          state.activeTool = tool;
        });
      },

      setViewport(patch) {
        set((state) => {
          if (patch.panX !== undefined) state.viewport.panX = patch.panX;
          if (patch.panY !== undefined) state.viewport.panY = patch.panY;
          if (patch.zoom !== undefined) {
            state.viewport.zoom = clamp(patch.zoom, 0.1, 16);
          }
        });
      },

      resetViewport() {
        set((state) => {
          state.viewport = { panX: 0, panY: 0, zoom: 1 };
        });
      },

      zoomBy(factor, anchor) {
        set((state) => {
          const prevZoom = state.viewport.zoom;
          const nextZoom = clamp(prevZoom * factor, 0.1, 16);
          if (anchor) {
            const ratio = nextZoom / prevZoom;
            state.viewport.panX = anchor.x - (anchor.x - state.viewport.panX) * ratio;
            state.viewport.panY = anchor.y - (anchor.y - state.viewport.panY) * ratio;
          }
          state.viewport.zoom = nextZoom;
        });
      },

      /* ---------------- Wave 4 Canva Edition, Multi-Page Suite & Chat ---------------- */
      setUiEdition(ed) {
        set((state) => {
          state.uiEdition = ed;
          state.inlineEditingLayerId = null;
          if (ed === 'pro' && state.canvaViewMode !== 'single') {
            state.canvaViewMode = 'single';
          }
        });
      },

      setCanvaViewMode(mode) {
        set((state) => {
          state.canvaViewMode = mode;
          if (mode === 'suite_grid' || mode === 'flow_waterfall') {
            state.inlineEditingLayerId = null;
          }
          if (mode === 'flow_waterfall') {
            state.agentChatOpen = false;
          } else {
            state.agentChatOpen = true;
          }
          syncActiveSuitePageInDraft(state);
        });
      },

      setCanvaLeftTab(tab) {
        set((state) => {
          state.canvaLeftTab = tab;
        });
      },

      setAgentChatOpen(open) {
        set((state) => {
          state.agentChatOpen = open;
        });
      },

      setInlineEditingLayerId(id) {
        set((state) => {
          state.inlineEditingLayerId = id;
          if (id !== null && state.document.layers.some((l) => l.id === id)) {
            state.selectedLayerId = id;
          }
        });
      },

      switchSuitePage(index) {
        const temporalStore = useStudioStore.temporal?.getState();
        const wasTracking = temporalStore?.isTracking ?? false;
        if (wasTracking) temporalStore?.pause();
        try {
          set((state) => {
            syncActiveSuitePageInDraft(state);
            if (state.suitePages.length === 0) return;
            const targetIdx = clamp(index, 0, state.suitePages.length - 1);
            if (targetIdx === state.activePageIndex) {
              state.inlineEditingLayerId = null;
              return;
            }
            const nextDoc = state.suitePages[targetIdx];
            if (!nextDoc) return;
            state.activePageIndex = targetIdx;
            state.document = nextDoc;
            state.inlineEditingLayerId = null;
            state.selectedLayerId = pickPreferredLayerId(nextDoc, state.selectedLayerId);
          });
        } finally {
          if (wasTracking) temporalStore?.resume();
        }
      },

      getSyncedSuitePages() {
        const state = get();
        if (state.suitePages.length === 0) {
          return [state.document];
        }
        const safeIdx = clamp(state.activePageIndex, 0, state.suitePages.length - 1);
        return state.suitePages.map((page, idx) =>
          idx === safeIdx ? state.document : page,
        );
      },

      replaceSuitePages(pages, activeIdx = 0) {
        const nonEmpty = pages.length > 0 ? pages : [createDefaultDocument()];
        const safeIdx = clamp(activeIdx, 0, nonEmpty.length - 1);
        const nextDoc = nonEmpty[safeIdx]!;
        set((state) => {
          state.suitePages = nonEmpty;
          state.activePageIndex = safeIdx;
          state.document = nextDoc;
          state.inlineEditingLayerId = null;
          state.selectedLayerId = pickPreferredLayerId(nextDoc, null);
        });
      },

      loadProjectSnapshot(snapshot) {
        const temporalApi = (
          useStudioStore as unknown as {
            temporal?: {
              getState: () => {
                pause: () => void;
                resume: () => void;
                clear: () => void;
              };
            };
          }
        ).temporal?.getState();
        temporalApi?.pause();
        try {
          const cleanPages = snapshot.suitePages.map((p) => ({
            ...p,
            consistencyCheck: p.consistencyCheck?.checking
              ? undefined
              : p.consistencyCheck,
          }));
          const hasPages = cleanPages.length > 0;
          const safeIdx = hasPages
            ? clamp(snapshot.activePageIndex ?? 0, 0, cleanPages.length - 1)
            : 0;
          const nextDoc = hasPages ? cleanPages[safeIdx]! : createDefaultDocument();
          set((state) => {
            state.suitePages = cleanPages;
            state.activePageIndex = safeIdx;
            state.document = nextDoc;
            state.productBrief = snapshot.productBrief;
            state.chatMessages = snapshot.chatMessages;
            state.canvaViewMode = snapshot.canvaViewMode ?? 'suite_grid';
            state.inlineEditingLayerId = null;
            state.selectedLayerId = pickPreferredLayerId(nextDoc, null);
            state.activeJewelryAssetId = null;
            state.activeModelAssetId = null;
          });
          temporalApi?.clear();
        } finally {
          temporalApi?.resume();
        }
      },

      addBlankOrClonedSuitePage(options) {
        const currentState = get();
        const sourceDoc = currentState.document;
        const nextIndex = Math.max(1, currentState.suitePages.length);
        const orderPrefix = String(nextIndex + 1).padStart(2, '0');
        const targetRole: SuiteRole = options?.suiteRole ?? 'custom';
        const roleLabel =
          targetRole === 'custom' || targetRole.startsWith('custom_')
            ? `${orderPrefix} 自定义页`
            : getSuiteRoleSpec(targetRole).titleZh;
        const pageTitle = options?.pageTitle ?? roleLabel;
        const cloneCurrent = options?.cloneCurrent !== false;

        let createdPage: StudioDocument;

        if (cloneCurrent) {
          const cloned = structuredClone(sourceDoc);
          createdPage = {
            ...cloned,
            id: createId('doc'),
            name: `${sourceDoc.name}_P${orderPrefix}`,
            suiteRole: targetRole,
            pageTitle,
            layers: cloned.layers.map((layer) => ({
              ...layer,
              id: createId('layer'),
            })),
          };
        } else {
          const width = sourceDoc.width;
          const height = sourceDoc.height;
          const cutoutUrl =
            currentState.productBrief?.productCutoutUrl ?? SAMPLE_RING_SVG;
          const metalPreset =
            currentState.productBrief?.detectedMetal ?? sourceDoc.triZone.metalPreset;
          const subjectSize = Math.round(Math.min(width, height) * 0.52);

          createdPage = {
            id: createId('doc'),
            name: `Lumina 套图页_${orderPrefix}`,
            suiteRole: targetRole,
            pageTitle,
            qualityBadge: 'CIE Lab 色准守护就绪',
            width,
            height,
            layers: [
              {
                id: createId('bg'),
                name: '影棚氛围底图',
                type: 'raster',
                role: 'background',
                visible: true,
                locked: false,
                opacity: 1,
                blendMode: 'normal',
                transform: {
                  x: 0,
                  y: 0,
                  scaleX: width / 1024,
                  scaleY: height / 1024,
                  rotation: 0,
                },
                imageDataUrl: STUDIO_VELVET_BG_SVG,
                naturalWidth: 1024,
                naturalHeight: 1024,
              },
              {
                id: createId('subj'),
                name: currentState.productBrief?.productName ?? '珠宝主体',
                type: 'raster',
                role: 'jewelry_subject',
                visible: true,
                locked: false,
                opacity: 1,
                blendMode: 'normal',
                transform: {
                  x: Math.round((width - subjectSize) / 2),
                  y: Math.round((height - subjectSize) / 2),
                  scaleX: subjectSize / 512,
                  scaleY: subjectSize / 512,
                  rotation: 0,
                },
                imageDataUrl: cutoutUrl,
                originalImageDataUrl: cutoutUrl,
                normalMapUrl: currentState.productBrief?.productNormalUrl,
                depthMapUrl: currentState.productBrief?.productDepthUrl,
                alphaMaskUrl: currentState.productBrief?.productAlphaMaskUrl,
                realWidthMm: currentState.productBrief?.estimatedSizeMm ?? 14.5,
                naturalWidth: 512,
                naturalHeight: 512,
              },
            ],
            roiBox: null,
            stagingCandidates: [],
            activeCandidateId: null,
            splitWipeRatio: 0.5,
            splitWipeEnabled: false,
            loupeEnabled: false,
            relight: { ...DEFAULT_RELIGHT_CONFIG },
            triZone: { ...DEFAULT_TRIZONE_CONFIG, metalPreset },
            lastColorMetrics: null,
            caliper: null,
          };
        }

        let newIdx = 0;
        set((state) => {
          syncActiveSuitePageInDraft(state);
          state.suitePages.push(createdPage);
          newIdx = state.suitePages.length - 1;
          state.activePageIndex = newIdx;
          state.document = createdPage;
          state.inlineEditingLayerId = null;
          state.selectedLayerId = pickPreferredLayerId(createdPage, null);
        });
        return newIdx;
      },

      deleteSuitePage(index) {
        set((state) => {
          syncActiveSuitePageInDraft(state);
          if (index < 0 || index >= state.suitePages.length) return;
          if (state.suitePages.length <= 1) {
            const fresh = createDefaultDocument();
            state.suitePages = [fresh];
            state.activePageIndex = 0;
            state.document = fresh;
            state.inlineEditingLayerId = null;
            state.selectedLayerId = pickPreferredLayerId(fresh, null);
            return;
          }

          state.suitePages.splice(index, 1);
          let nextActive = state.activePageIndex;
          if (index < state.activePageIndex) {
            nextActive = state.activePageIndex - 1;
          } else if (index === state.activePageIndex) {
            nextActive = Math.min(index, state.suitePages.length - 1);
          }
          nextActive = clamp(nextActive, 0, state.suitePages.length - 1);
          const nextDoc = state.suitePages[nextActive]!;
          state.activePageIndex = nextActive;
          state.document = nextDoc;
          state.inlineEditingLayerId = null;
          state.selectedLayerId = pickPreferredLayerId(nextDoc, state.selectedLayerId);
        });
      },

      updateSuitePageAt(index, updater) {
        const synced = get().getSyncedSuitePages();
        if (index < 0 || index >= synced.length) return;
        const baseDoc = synced[index]!;
        const updatedDoc =
          typeof updater === 'function' ? updater(baseDoc) : updater;
        set((state) => {
          syncActiveSuitePageInDraft(state);
          if (index < 0 || index >= state.suitePages.length) return;
          state.suitePages[index] = updatedDoc;
          if (index === state.activePageIndex) {
            state.document = updatedDoc;
            state.selectedLayerId = pickPreferredLayerId(
              updatedDoc,
              state.selectedLayerId,
            );
          }
        });
      },

      setProductBrief(brief) {
        set((state) => {
          state.productBrief = brief;
          if (brief) {
            state.activeJewelryAssetId = null;
            state.activeModelAssetId = null;
          }
        });
      },

      patchProductBrief(patch) {
        set((state) => {
          if (!state.productBrief) return;
          Object.assign(state.productBrief, patch);
        });
      },

      appendChatMessage(msgInput) {
        const id = msgInput.id ?? createId('msg');
        const message: AgentChatMessage = {
          ...msgInput,
          id,
          timestamp: msgInput.timestamp ?? Date.now(),
        };
        set((state) => {
          state.chatMessages.push(message);
        });
        return id;
      },

      updateChatMessage(id, patch) {
        set((state) => {
          const found = state.chatMessages.find((m) => m.id === id);
          if (!found) return;
          Object.assign(found, patch);
        });
      },

      clearChatMessages() {
        set((state) => {
          state.chatMessages = [];
        });
      },

      setSuiteGenerating(flag) {
        set((state) => {
          state.suiteGenerating = flag;
        });
      },

      /* ---------------- Document & Layers ---------------- */
      setDocument(doc, selectedLayerId) {
        set((state) => {
          state.document = doc;
          state.inlineEditingLayerId = null;
          state.selectedLayerId =
            selectedLayerId !== undefined
              ? selectedLayerId
              : (doc.layers[doc.layers.length - 1]?.id ?? null);
          syncActiveSuitePageInDraft(state);
        });
      },

      resetDocument() {
        const fresh = createDefaultDocument();
        set((state) => {
          state.document = fresh;
          state.inlineEditingLayerId = null;
          state.selectedLayerId = 'layer_jewelry_subject';
          syncActiveSuitePageInDraft(state);
        });
      },

      updateDocumentMeta(patch) {
        set((state) => {
          if (patch.name !== undefined) state.document.name = patch.name;
          if (patch.width !== undefined) state.document.width = Math.max(64, Math.round(patch.width));
          if (patch.height !== undefined) state.document.height = Math.max(64, Math.round(patch.height));
          if (patch.suiteRole !== undefined) state.document.suiteRole = patch.suiteRole;
          if (patch.pageTitle !== undefined) state.document.pageTitle = patch.pageTitle;
          if (patch.qualityBadge !== undefined) state.document.qualityBadge = patch.qualityBadge;
          syncActiveSuitePageInDraft(state);
        });
      },

      selectLayer(layerId) {
        set((state) => {
          state.selectedLayerId = layerId;
        });
      },

      addLayer(layerInput, insertIndex) {
        const id = layerInput.id ?? createId('layer');
        const fullLayer: LayerNode = {
          ...layerInput,
          id,
          opacity: clamp(layerInput.opacity, 0, 1),
        };
        set((state) => {
          if (
            insertIndex !== undefined &&
            insertIndex >= 0 &&
            insertIndex <= state.document.layers.length
          ) {
            state.document.layers.splice(insertIndex, 0, fullLayer);
          } else {
            state.document.layers.push(fullLayer);
          }
          state.selectedLayerId = id;
          syncActiveSuitePageInDraft(state);
        });
        return id;
      },

      updateLayer(layerId, patch) {
        set((state) => {
          const target = state.document.layers.find((l) => l.id === layerId);
          if (!target) return;
          Object.assign(target, patch);
          if (patch.opacity !== undefined) {
            target.opacity = clamp(patch.opacity, 0, 1);
          }
          syncActiveSuitePageInDraft(state);
        });
      },

      updateLayerTransform(layerId, patch) {
        set((state) => {
          const target = state.document.layers.find((l) => l.id === layerId);
          if (!target || target.locked) return;
          Object.assign(target.transform, patch);
          syncActiveSuitePageInDraft(state);
        });
      },

      removeLayer(layerId) {
        set((state) => {
          const idx = state.document.layers.findIndex((l) => l.id === layerId);
          if (idx === -1) return;
          state.document.layers.splice(idx, 1);
          if (state.inlineEditingLayerId === layerId) {
            state.inlineEditingLayerId = null;
          }
          if (state.selectedLayerId === layerId) {
            const fallback =
              state.document.layers[Math.min(idx, state.document.layers.length - 1)];
            state.selectedLayerId = fallback?.id ?? null;
          }
          syncActiveSuitePageInDraft(state);
        });
      },

      reorderLayer(layerId, toIndex) {
        set((state) => {
          const fromIndex = state.document.layers.findIndex((l) => l.id === layerId);
          if (fromIndex === -1) return;
          const bounded = clamp(toIndex, 0, state.document.layers.length - 1);
          if (fromIndex === bounded) return;
          const [moved] = state.document.layers.splice(fromIndex, 1);
          if (moved) {
            state.document.layers.splice(bounded, 0, moved);
          }
          syncActiveSuitePageInDraft(state);
        });
      },

      duplicateLayer(layerId) {
        const source = get().document.layers.find((l) => l.id === layerId);
        if (!source) return null;
        const cloneId = createId('layer');
        set((state) => {
          const idx = state.document.layers.findIndex((l) => l.id === layerId);
          if (idx === -1) return;
          const copy: LayerNode = {
            ...structuredClone(source),
            id: cloneId,
            name: `${source.name} 副本`,
            locked: false,
            transform: {
              ...source.transform,
              x: source.transform.x + 24,
              y: source.transform.y + 24,
            },
          };
          state.document.layers.splice(idx + 1, 0, copy);
          state.selectedLayerId = cloneId;
          syncActiveSuitePageInDraft(state);
        });
        return cloneId;
      },

      setLayerImage(layerId, imageDataUrl, options) {
        set((state) => {
          const target = state.document.layers.find((l) => l.id === layerId);
          if (!target) return;
          if (!options?.preserveOriginal || !target.originalImageDataUrl) {
            target.originalImageDataUrl = target.imageDataUrl ?? imageDataUrl;
          }
          target.imageDataUrl = imageDataUrl;
          if (options?.naturalWidth !== undefined) {
            target.naturalWidth = options.naturalWidth;
          }
          if (options?.naturalHeight !== undefined) {
            target.naturalHeight = options.naturalHeight;
          }
          syncActiveSuitePageInDraft(state);
        });
      },

      setLayerPerceptionMaps(layerId, maps) {
        set((state) => {
          const target = state.document.layers.find((l) => l.id === layerId);
          if (!target) return;
          if (maps.normalMapUrl !== undefined) target.normalMapUrl = maps.normalMapUrl;
          if (maps.depthMapUrl !== undefined) target.depthMapUrl = maps.depthMapUrl;
          if (maps.alphaMaskUrl !== undefined) target.alphaMaskUrl = maps.alphaMaskUrl;
          syncActiveSuitePageInDraft(state);
        });
      },

      /* ---------------- Precision, Relight, Tri-Zone, ROI ---------------- */
      setRoiBox(roiBox) {
        set((state) => {
          state.document.roiBox = roiBox;
          syncActiveSuitePageInDraft(state);
        });
      },

      setCaliper(caliper) {
        set((state) => {
          state.document.caliper = caliper;
          syncActiveSuitePageInDraft(state);
        });
      },

      setSplitWipe(patch) {
        set((state) => {
          if (patch.enabled !== undefined) {
            state.document.splitWipeEnabled = patch.enabled;
          }
          if (patch.ratio !== undefined) {
            state.document.splitWipeRatio = clamp(patch.ratio, 0, 1);
          }
          syncActiveSuitePageInDraft(state);
        });
      },

      setLoupeEnabled(enabled) {
        set((state) => {
          state.document.loupeEnabled = enabled;
          syncActiveSuitePageInDraft(state);
        });
      },

      updateRelight(patch) {
        set((state) => {
          Object.assign(state.document.relight, patch);
          if (patch.presetName === undefined && Object.keys(patch).some((k) => k !== 'enabled')) {
            state.document.relight.presetName = 'custom';
          }
          syncActiveSuitePageInDraft(state);
        });
      },

      updateTriZone(patch) {
        set((state) => {
          Object.assign(state.document.triZone, patch);
          syncActiveSuitePageInDraft(state);
        });
      },

      setLastColorMetrics(metrics) {
        set((state) => {
          state.document.lastColorMetrics = metrics;
          syncActiveSuitePageInDraft(state);
        });
      },

      /* ---------------- Staging Candidates ---------------- */
      addStagingCandidate(input) {
        const id = input.id ?? createId('cand');
        const entry: StagingCandidate = {
          ...input,
          id,
          createdAt: input.createdAt ?? Date.now(),
        };
        set((state) => {
          state.document.stagingCandidates.unshift(entry);
          state.document.activeCandidateId = id;
          if (entry.metrics) {
            state.document.lastColorMetrics = entry.metrics;
          }
          if (entry.costCny > 0) {
            state.sessionSpentCny = Number(
              (state.sessionSpentCny + entry.costCny).toFixed(4),
            );
          }
          syncActiveSuitePageInDraft(state);
        });
        return id;
      },

      updateStagingCandidate(candidateId, patch) {
        set((state) => {
          const item = state.document.stagingCandidates.find((c) => c.id === candidateId);
          if (!item) return;
          Object.assign(item, patch);
          if (patch.metrics && state.document.activeCandidateId === candidateId) {
            state.document.lastColorMetrics = patch.metrics;
          }
          syncActiveSuitePageInDraft(state);
        });
      },

      removeStagingCandidate(candidateId) {
        set((state) => {
          const idx = state.document.stagingCandidates.findIndex((c) => c.id === candidateId);
          if (idx === -1) return;
          state.document.stagingCandidates.splice(idx, 1);
          if (state.document.activeCandidateId === candidateId) {
            state.document.activeCandidateId =
              state.document.stagingCandidates[0]?.id ?? null;
          }
          syncActiveSuitePageInDraft(state);
        });
      },

      setActiveCandidate(candidateId) {
        set((state) => {
          state.document.activeCandidateId = candidateId;
          const found = state.document.stagingCandidates.find((c) => c.id === candidateId);
          if (found?.metrics) {
            state.document.lastColorMetrics = found.metrics;
          }
          syncActiveSuitePageInDraft(state);
        });
      },

      promoteCandidateToCanvas(candidateId) {
        set((state) => {
          const cand = state.document.stagingCandidates.find((c) => c.id === candidateId);
          if (!cand) return;
          state.document.activeCandidateId = candidateId;
          if (cand.metrics) {
            state.document.lastColorMetrics = cand.metrics;
          }

          const existingComposite = state.document.layers.find(
            (l) => l.role === 'ai_composite',
          );
          if (existingComposite) {
            existingComposite.imageDataUrl = cand.imageUrl;
            existingComposite.originalImageDataUrl = cand.rawImageUrl;
            existingComposite.visible = true;
            existingComposite.name = `AI 合成成果 (${cand.model})`;
            state.selectedLayerId = existingComposite.id;
          } else {
            const newId = createId('layer');
            state.document.layers.push({
              id: newId,
              name: `AI 合成成果 (${cand.model})`,
              type: 'raster',
              role: 'ai_composite',
              visible: true,
              locked: false,
              opacity: 1,
              blendMode: 'normal',
              transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
              imageDataUrl: cand.imageUrl,
              originalImageDataUrl: cand.rawImageUrl,
              naturalWidth: state.document.width,
              naturalHeight: state.document.height,
            });
            state.selectedLayerId = newId;
          }
          syncActiveSuitePageInDraft(state);
        });
      },

      /* ---------------- Brand Asset Cabinet ---------------- */
      addBrandAsset(asset) {
        const id = asset.id ?? createId('asset');
        const created: BrandAsset = { ...asset, id };
        set((state) => {
          state.brandAssets.unshift(created);
          if (created.kind === 'jewelry') {
            state.activeJewelryAssetId = id;
          } else {
            state.activeModelAssetId = id;
          }
        });
        return id;
      },

      updateBrandAsset(assetId, patch) {
        set((state) => {
          const found = state.brandAssets.find((a) => a.id === assetId);
          if (!found) return;
          Object.assign(found, patch);
        });
      },

      removeBrandAsset(assetId) {
        set((state) => {
          const idx = state.brandAssets.findIndex((a) => a.id === assetId);
          if (idx === -1) return;
          const removed = state.brandAssets[idx];
          state.brandAssets.splice(idx, 1);
          if (removed?.kind === 'jewelry' && state.activeJewelryAssetId === assetId) {
            state.activeJewelryAssetId =
              state.brandAssets.find((a) => a.kind === 'jewelry')?.id ?? null;
          }
          if (removed?.kind === 'model' && state.activeModelAssetId === assetId) {
            state.activeModelAssetId =
              state.brandAssets.find((a) => a.kind === 'model')?.id ?? null;
          }
        });
      },

      selectBrandAsset(kind, assetId) {
        set((state) => {
          if (kind === 'jewelry') {
            state.activeJewelryAssetId = assetId;
            const found = state.brandAssets.find((a) => a.id === assetId);
            if (found?.metalPreset) {
              state.document.triZone.metalPreset = found.metalPreset;
              syncActiveSuitePageInDraft(state);
            }
          } else {
            state.activeModelAssetId = assetId;
          }
        });
      },

      /* ---------------- Kabuda Telemetry & Processing ---------------- */
      setKabudaBalance(patch) {
        set((state) => {
          Object.assign(state.kabudaBalance, patch);
        });
      },

      setAvailableModels(models) {
        set((state) => {
          state.availableModels = models;
        });
      },

      setSelectedImageModel(modelId) {
        writeStoredModel(IMAGE_MODEL_KEY, modelId);
        set((state) => {
          state.selectedImageModel = modelId;
          const clamped = clampImageResolutionForModel(modelId, state.selectedImageResolution);
          if (clamped !== state.selectedImageResolution) {
            state.selectedImageResolution = clamped;
            writeStoredModel(IMAGE_RESOLUTION_KEY, clamped);
          }
        });
      },

      setSelectedImageResolution(res) {
        set((state) => {
          const clamped = clampImageResolutionForModel(state.selectedImageModel, res);
          state.selectedImageResolution = clamped;
          writeStoredModel(IMAGE_RESOLUTION_KEY, clamped);
        });
      },

      setSelectedAgentModel(modelId) {
        writeStoredModel(AGENT_MODEL_KEY, modelId);
        set((state) => {
          state.selectedAgentModel = modelId;
        });
      },

      setSelectedThinkingLevel(level) {
        writeStoredModel(THINKING_LEVEL_KEY, level);
        set((state) => {
          state.selectedThinkingLevel = level;
        });
      },

      setSelectedDetailFontPreset(preset) {
        writeStoredModel(DETAIL_FONT_PRESET_KEY, preset);
        set((state) => {
          state.selectedDetailFontPreset = preset;
        });
      },

      recordSpend(costCny) {
        if (!Number.isFinite(costCny) || costCny <= 0) return;
        set((state) => {
          state.sessionSpentCny = Number((state.sessionSpentCny + costCny).toFixed(4));
        });
      },

      setProcessing(busy, label = null) {
        set((state) => {
          state.isProcessing = busy;
          state.processingLabel = busy ? (label ?? '处理中...') : null;
        });
      },

      /* ---------------- Unified Studio Command Bus ---------------- */
      dispatchCommand(cmd, source = 'ui') {
        const logId = createId('cmd');
        const summary = summarizeStudioCommand(cmd);
        const now = Date.now();

        if (isAsyncTriggerCommand(cmd)) {
          const entry: CommandLogEntry = {
            id: logId,
            timestamp: now,
            source,
            command: cmd,
            status: 'queued_async',
            summary,
          };
          const pending: PendingAsyncCommand = {
            logId,
            command: cmd,
            source,
            enqueuedAt: now,
          };

          set((state) => {
            state.commandLog.unshift(entry);
            if (state.commandLog.length > 100) state.commandLog.length = 100;
            state.pendingAsyncCommands.push(pending);
          });

          if (asyncCommandHandlers.size > 0) {
            for (const handler of asyncCommandHandlers) {
              void Promise.resolve(handler(pending)).catch((err: unknown) => {
                const msg = err instanceof Error ? err.message : String(err);
                get().resolveCommandLog(logId, 'failed', msg);
              });
            }
          }

          return entry;
        }

        const entry: CommandLogEntry = {
          id: logId,
          timestamp: now,
          source,
          command: cmd,
          status: 'applied',
          summary,
        };

        set((state) => {
          switch (cmd.type) {
            case 'MOVE_LAYER': {
              const target = state.document.layers.find((l) => l.id === cmd.layerId);
              if (target && !target.locked) {
                target.transform.x = cmd.x;
                target.transform.y = cmd.y;
                if (cmd.scaleX !== undefined) target.transform.scaleX = cmd.scaleX;
                if (cmd.scaleY !== undefined) target.transform.scaleY = cmd.scaleY;
                if (cmd.rotation !== undefined) target.transform.rotation = cmd.rotation;
              }
              break;
            }
            case 'SET_LAYER_OPACITY': {
              const target = state.document.layers.find((l) => l.id === cmd.layerId);
              if (target) target.opacity = clamp(cmd.opacity, 0, 1);
              break;
            }
            case 'SET_LAYER_BLEND': {
              const target = state.document.layers.find((l) => l.id === cmd.layerId);
              if (target) target.blendMode = cmd.blendMode;
              break;
            }
            case 'TOGGLE_LAYER_VISIBLE': {
              const target = state.document.layers.find((l) => l.id === cmd.layerId);
              if (target) {
                target.visible =
                  cmd.visible !== undefined ? cmd.visible : !target.visible;
              }
              break;
            }
            case 'REORDER_LAYER': {
              const fromIdx = state.document.layers.findIndex((l) => l.id === cmd.layerId);
              if (fromIdx !== -1) {
                const bounded = clamp(cmd.toIndex, 0, state.document.layers.length - 1);
                const [moved] = state.document.layers.splice(fromIdx, 1);
                if (moved) state.document.layers.splice(bounded, 0, moved);
              }
              break;
            }
            case 'DELETE_LAYER': {
              const idx = state.document.layers.findIndex((l) => l.id === cmd.layerId);
              if (idx !== -1) {
                state.document.layers.splice(idx, 1);
                if (state.inlineEditingLayerId === cmd.layerId) {
                  state.inlineEditingLayerId = null;
                }
                if (state.selectedLayerId === cmd.layerId) {
                  state.selectedLayerId =
                    state.document.layers[Math.max(0, idx - 1)]?.id ?? null;
                }
              }
              break;
            }
            case 'ADD_TEXT_LAYER': {
              const newId = createId('text');
              state.document.layers.push({
                id: newId,
                name: cmd.name ?? `文字 · ${cmd.text.slice(0, 10)}`,
                type: 'vector_text',
                role: 'text',
                visible: true,
                locked: false,
                opacity: 1,
                blendMode: 'normal',
                transform: {
                  x: cmd.x ?? Math.round(state.document.width * 0.12),
                  y: cmd.y ?? Math.round(state.document.height * 0.12),
                  scaleX: 1,
                  scaleY: 1,
                  rotation: 0,
                },
                textData: {
                  text: cmd.text,
                  fontFamily: cmd.fontFamily ?? 'Georgia, "Noto Serif SC", serif',
                  fontSize: cmd.fontSize ?? 42,
                  fontWeight: cmd.fontWeight ?? 600,
                  color: cmd.color ?? '#f4e3be',
                  letterSpacing: cmd.letterSpacing ?? 3,
                  lineHeight: cmd.lineHeight ?? 1.25,
                  align: cmd.align ?? 'left',
                  backgroundColor: cmd.backgroundColor,
                  padding: cmd.padding,
                  borderRadius: cmd.borderRadius,
                },
              });
              state.selectedLayerId = newId;
              break;
            }
            case 'UPDATE_TEXT_LAYER': {
              const target =
                state.document.layers.find((l) => l.id === cmd.layerId) ??
                [...state.document.layers]
                  .reverse()
                  .find((l) => l.type === 'vector_text' && l.textData);
              if (target && target.type === 'vector_text' && target.textData && !target.locked) {
                Object.assign(target.textData, cmd.patch);
                if (cmd.name !== undefined) {
                  target.name = cmd.name;
                } else if (
                  cmd.patch.text !== undefined &&
                  target.name.startsWith('文字 · ')
                ) {
                  target.name = `文字 · ${cmd.patch.text.slice(0, 10)}`;
                }
                state.selectedLayerId = target.id;
              }
              break;
            }
            case 'RESIZE_DOCUMENT': {
              const nextW = Math.max(64, Math.round(cmd.width));
              const nextH = Math.max(64, Math.round(cmd.height));
              const prevW = Math.max(1, state.document.width);
              const prevH = Math.max(1, state.document.height);
              if (cmd.rescaleLayers !== false && (nextW !== prevW || nextH !== prevH)) {
                const sx = nextW / prevW;
                const sy = nextH / prevH;
                const uniform = Math.min(sx, sy);
                for (const layer of state.document.layers) {
                  if (layer.role === 'background' && layer.type === 'raster') {
                    layer.transform.x = Math.round(layer.transform.x * sx);
                    layer.transform.y = Math.round(layer.transform.y * sy);
                    layer.transform.scaleX = Number((layer.transform.scaleX * sx).toFixed(4));
                    layer.transform.scaleY = Number((layer.transform.scaleY * sy).toFixed(4));
                  } else {
                    layer.transform.x = Math.round(layer.transform.x * sx);
                    layer.transform.y = Math.round(layer.transform.y * sy);
                    if (layer.type === 'raster' || layer.type === 'svg_overlay') {
                      layer.transform.scaleX = Number(
                        (layer.transform.scaleX * uniform).toFixed(4),
                      );
                      layer.transform.scaleY = Number(
                        (layer.transform.scaleY * uniform).toFixed(4),
                      );
                    }
                  }
                }
              }
              state.document.width = nextW;
              state.document.height = nextH;
              break;
            }
            case 'UPDATE_RELIGHT': {
              Object.assign(state.document.relight, cmd.patch);
              if (
                cmd.patch.presetName === undefined &&
                Object.keys(cmd.patch).some((k) => k !== 'enabled')
              ) {
                state.document.relight.presetName = 'custom';
              }
              break;
            }
            case 'APPLY_RELIGHT_PRESET': {
              const presetKey = cmd.presetName as Exclude<
                BuiltinRelightPresetName,
                'custom'
              >;
              const preset = RELIGHT_PRESETS[presetKey];
              if (preset) {
                state.document.relight = {
                  ...state.document.relight,
                  enabled: true,
                  ...preset,
                };
              } else {
                state.document.relight.presetName = cmd.presetName;
              }
              break;
            }
            case 'UPDATE_TRIZONE': {
              Object.assign(state.document.triZone, cmd.patch);
              break;
            }
            case 'SET_ROI_BOX': {
              state.document.roiBox = cmd.roiBox;
              break;
            }
            case 'SET_ADJUSTMENTS': {
              const targetId = cmd.layerId ?? state.selectedLayerId;
              let target = targetId
                ? state.document.layers.find((l) => l.id === targetId)
                : undefined;

              if (!target) {
                target = state.document.layers.find((l) => l.type === 'adjustment');
              }

              if (target) {
                target.adjustments = {
                  ...(target.adjustments ?? DEFAULT_ADJUSTMENT_DATA),
                  ...cmd.patch,
                };
              } else {
                const adjId = createId('adj');
                state.document.layers.push({
                  id: adjId,
                  name: '全局奢品调色层',
                  type: 'adjustment',
                  role: 'adjustment',
                  visible: true,
                  locked: false,
                  opacity: 1,
                  blendMode: 'normal',
                  transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
                  adjustments: {
                    ...DEFAULT_ADJUSTMENT_DATA,
                    ...cmd.patch,
                  },
                });
                state.selectedLayerId = adjId;
              }
              break;
            }
            case 'SET_SPLIT_WIPE': {
              if (cmd.enabled !== undefined) {
                state.document.splitWipeEnabled = cmd.enabled;
              }
              if (cmd.ratio !== undefined) {
                state.document.splitWipeRatio = clamp(cmd.ratio, 0, 1);
              }
              break;
            }
            case 'TOGGLE_LOUPE': {
              state.document.loupeEnabled =
                cmd.enabled !== undefined ? cmd.enabled : !state.document.loupeEnabled;
              break;
            }
            case 'PROMOTE_CANDIDATE': {
              const cand = state.document.stagingCandidates.find(
                (c) => c.id === cmd.candidateId,
              );
              if (cand) {
                state.document.activeCandidateId = cand.id;
                if (cand.metrics) {
                  state.document.lastColorMetrics = cand.metrics;
                }
                const existing = state.document.layers.find(
                  (l) => l.role === 'ai_composite',
                );
                if (existing) {
                  existing.imageDataUrl = cand.imageUrl;
                  existing.originalImageDataUrl = cand.rawImageUrl;
                  existing.visible = true;
                  state.selectedLayerId = existing.id;
                } else {
                  const layerId = createId('layer');
                  state.document.layers.push({
                    id: layerId,
                    name: `AI 合成成果 (${cand.model})`,
                    type: 'raster',
                    role: 'ai_composite',
                    visible: true,
                    locked: false,
                    opacity: 1,
                    blendMode: 'normal',
                    transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
                    imageDataUrl: cand.imageUrl,
                    originalImageDataUrl: cand.rawImageUrl,
                    naturalWidth: state.document.width,
                    naturalHeight: state.document.height,
                  });
                  state.selectedLayerId = layerId;
                }
              }
              break;
            }
          }

          state.commandLog.unshift(entry);
          if (state.commandLog.length > 100) state.commandLog.length = 100;
          syncActiveSuitePageInDraft(state);
        });

        return entry;
      },

      dispatchCommandBatch(cmds, source = 'agent') {
        const dispatch = get().dispatchCommand;
        if (cmds.length <= 1) {
          return cmds.map((cmd) => dispatch(cmd, source));
        }
        const temporalStore = useStudioStore.temporal?.getState();
        const wasTracking = temporalStore?.isTracking ?? false;
        const basePastLen = temporalStore?.pastStates.length ?? 0;
        let pausedForBatch = false;
        const entries: CommandLogEntry[] = [];
        try {
          for (const cmd of cmds) {
            if (
              wasTracking &&
              !pausedForBatch &&
              (useStudioStore.temporal.getState().pastStates.length ?? 0) > basePastLen
            ) {
              useStudioStore.temporal.getState().pause();
              pausedForBatch = true;
            }
            entries.push(dispatch(cmd, source));
          }
        } finally {
          if (pausedForBatch && wasTracking) {
            useStudioStore.temporal.getState().resume();
          }
        }
        return entries;
      },

      resolveCommandLog(logId, status, error) {
        set((state) => {
          const target = state.commandLog.find((c) => c.id === logId);
          if (target) {
            target.status = status;
            if (error !== undefined) target.error = error;
          }
          state.pendingAsyncCommands = state.pendingAsyncCommands.filter(
            (p) => p.logId !== logId,
          );
        });
      },

      consumePendingAsyncCommand(logId) {
        set((state) => {
          state.pendingAsyncCommands = state.pendingAsyncCommands.filter(
            (p) => p.logId !== logId,
          );
        });
      },

      clearCommandLog() {
        set((state) => {
          state.commandLog = [];
        });
      },

      /* ---------------- Snapshot for AI Agent ---------------- */
      getAgentDocumentSnapshot(pageIndex) {
        const state = get();
        const pages = state.getSyncedSuitePages();
        const targetDoc =
          pageIndex !== undefined && pageIndex >= 0 && pageIndex < pages.length
            ? pages[pageIndex]!
            : state.document;
        const activeAssets: string[] = [];
        if (state.productBrief) {
          activeAssets.push(
            `当前商品:${state.productBrief.productName}(${state.productBrief.metalLabel})`,
          );
        } else {
          const jAsset = state.brandAssets.find((a) => a.id === state.activeJewelryAssetId);
          const mAsset = state.brandAssets.find((a) => a.id === state.activeModelAssetId);
          if (jAsset) activeAssets.push(`珠宝:${jAsset.name}(${jAsset.realWidthMm ?? '?'}mm)`);
          if (mAsset) activeAssets.push(`模特:${mAsset.name}`);
        }

        return buildSnapshotForDoc(
          targetDoc,
          targetDoc.id === state.document.id ? state.selectedLayerId : null,
          activeAssets,
        );
      },

      getPagesOverview() {
        const pages = get().getSyncedSuitePages();
        return pages.map((doc, idx) => {
          const firstText = doc.layers.find(
            (l) => l.type === 'vector_text' && l.visible && l.textData?.text,
          )?.textData?.text;
          const role: SuiteRole = doc.suiteRole ?? 'custom';
          return {
            pageIndex: idx,
            documentId: doc.id,
            pageTitle:
              doc.pageTitle ??
              (role === 'custom' || role.startsWith('custom_')
                ? `${String(idx + 1).padStart(2, '0')} 自定义页`
                : getSuiteRoleSpec(role).titleZh),
            suiteRole: role,
            width: doc.width,
            height: doc.height,
            layerCount: doc.layers.length,
            headlineText: firstText,
            qualityBadge: doc.qualityBadge,
          };
        });
      },

      getAllAgentPageSnapshots() {
        const state = get();
        const pages = state.getSyncedSuitePages();
        const activeAssets: string[] = [];
        if (state.productBrief) {
          activeAssets.push(
            `当前商品:${state.productBrief.productName}(${state.productBrief.metalLabel})`,
          );
        } else {
          const jAsset = state.brandAssets.find((a) => a.id === state.activeJewelryAssetId);
          const mAsset = state.brandAssets.find((a) => a.id === state.activeModelAssetId);
          if (jAsset) activeAssets.push(`珠宝:${jAsset.name}(${jAsset.realWidthMm ?? '?'}mm)`);
          if (mAsset) activeAssets.push(`模特:${mAsset.name}`);
        }

        return pages.map((doc, idx) =>
          buildSnapshotForDoc(
            doc,
            idx === state.activePageIndex ? state.selectedLayerId : null,
            activeAssets,
          ),
        );
      },
    })),
    {
      limit: 60,
      partialize: (state): StudioTemporalSlice => ({
        document: state.document,
        selectedLayerId: state.selectedLayerId,
        suitePages: state.suitePages,
        activePageIndex: state.activePageIndex,
      }),
      equality: (past, current) =>
        past.document === current.document &&
        past.suitePages === current.suitePages,
    },
  ),
);

/**
 * Automatic Synchronization Guard:
 * Ensures external single-page `setState({ document })` updates stay synced
 * with `suitePages[activePageIndex]` without cross-page clobbering on undo/redo.
 */
useStudioStore.subscribe((state, prevState) => {
  if (state.suitePages.length === 0) return;
  if (
    state.document !== prevState.document &&
    state.activePageIndex === prevState.activePageIndex
  ) {
    const safeIdx = clamp(
      state.activePageIndex,
      0,
      Math.max(0, state.suitePages.length - 1),
    );
    if (state.suitePages[safeIdx] !== state.document) {
      const nextPages =
        state.suitePages.length > 0 ? state.suitePages.slice() : [state.document];
      nextPages[safeIdx] = state.document;
      const temporalStore = useStudioStore.temporal?.getState();
      const wasTracking = temporalStore?.isTracking ?? false;
      if (wasTracking) temporalStore?.pause();
      try {
        useStudioStore.setState({ suitePages: nextPages, activePageIndex: safeIdx });
      } finally {
        if (wasTracking) temporalStore?.resume();
      }
    }
  }
});

/** Convenience hook/accessor for undo/redo history controls. */
export const studioHistory = {
  undo: (steps?: number) => useStudioStore.temporal.getState().undo(steps),
  redo: (steps?: number) => useStudioStore.temporal.getState().redo(steps),
  clear: () => useStudioStore.temporal.getState().clear(),
  canUndo: () => useStudioStore.temporal.getState().pastStates.length > 0,
  canRedo: () => useStudioStore.temporal.getState().futureStates.length > 0,
};
