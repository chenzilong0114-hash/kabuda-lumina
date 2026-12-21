import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import {
  UNLOCKED_BRAND_DNA_SENTINEL,
  loadActiveBrandDnaId,
  loadSavedCustomBrandDnas,
  resolveInitialDefaultBrandDna,
  saveActiveBrandDnaId,
  saveCustomBrandDnas,
} from '../data/brandDnaPresets';
import {
  apiClient,
  ApiClientError,
  type AgentChatResponse,
  type GeneratedSuiteBackdropItem,
  type KabudaAuthSessionView,
  type SvgPromoRequest,
} from '../services/apiClient';
import { extractJewelryMatteLocally } from '../services/localAiMatting';
import { applyDetailFontPresetToGlobalCss } from '../services/detailFonts';
import { persistImageToLocalDiskCache } from '../services/localMediaUrl';
import { precisionClient } from '../services/precisionClient';
import {
  archiveMediaAssetsToVault,
  deleteMediaAssetFromVault,
  deleteMediaAssetsBatchFromVault,
  deleteProjectFromVault,
  duplicateProjectInVault,
  getLastActiveProjectId,
  listMediaAssetsFromVault,
  listProjectsFromVault,
  loadProjectFromVault,
  migrateLegacyVaultMediaToDiskOnce,
  renameProjectInVault,
  saveProjectToVault,
  setLastActiveProjectId,
  type MediaAssetKind,
  type SavedMediaAsset,
  type SavedStudioProject,
} from '../services/projectVaultDb';
import { downloadDocumentAsPsd, importPsdFile } from '../services/psdBridge';
import {
  buildRegionInpaintGuides,
  compositeFeatheredRegionPatch,
  compressDataUrlForQa,
  extractChromaKeyToTransparentPng,
  extractIsolatedWhiteBgToTransparentPng,
  renderSplitResizeCompositeGuide,
} from '../services/smartEditHelpers';
import type {
  SingleEditMode,
  SplitResizeSession,
} from './SimpleSinglePageStage';
import {
  applyInlineTextPatchToSectionHtml,
  type DetailStreamProgress,
} from './DetailPageWorkshop';
import {
  createDefaultProductBrief,
  registerAsyncCommandHandler,
  studioHistory,
  useStudioStore,
  type PendingAsyncCommand,
} from '../store/studioStore';
import type { StudioCommand } from '../types/commands';
import {
  ALL_PRESET_SUITE_ROLES,
  DEFAULT_RELIGHT_CONFIG,
  DEFAULT_SUITE_ROLES,
  DEFAULT_TRIZONE_CONFIG,
  ECOMMERCE_PLATFORM_SPECS,
  getSuiteRoleSpec,
  RELIGHT_PRESETS,
  VISUAL_STYLE_SPECS,
  type AgentToolCallTrace,
  type BrandAsset,
  type BrandDnaProfile,
  type ContentLanguageCode,
  type DetailChannelStyle,
  type DetailFontPreset,
  type DetailIntakeExtraAssetSlot,
  type DetailIntakeField,
  type DetailIntakePayload,
  type DetailPageModuleMeta,
  type DetailPagePhotoSlot,
  type DetailPageProjectState,
  type DetailPageSectionBlock,
  type DetailPinpointTarget,
  type EcommercePlatform,
  type HarnessRunView,
  type StudioLightingPreset,
  type SuiteRole,
  type StudioMemoryCategory,
  type StudioMemorySnapshot,
  type StudioStoreProfile,
  type LayerNode,
  type ProductAnalysisBrief,
  type ProductConsistencyResult,
  type QaJudgeReport,
  type RoiBox,
  type StudioDocument,
  type SuiteProgressItem,
  type ToolId,
  type VisualStyleId,
} from '../types/document';
import type { StudioViewportHandle } from './CanvasWorkspace';
import {
  assembleSuiteDocumentFromBackdropItem,
  buildClientSuiteBackdropItems,
  BUILTIN_JEWELRY_SAMPLES,
  getStylePalette,
  normalizeUploadedImageToSquareDataUrl,
  renderDocumentToPngDataUrl,
  synthesizeLuxurySuiteBackdropSvg,
  type BuiltinSampleJewelryItem,
} from './suitePageRenderer';
import type { StudioToast, ToastTone } from './ToastHost';

function makeToastId(): string {
  return `toast_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function makeProjectId(): string {
  return `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function buildCurrentProjectRecord(
  projectId: string,
  existingCreatedAt?: number,
  detailPage?: DetailPageProjectState | null,
): SavedStudioProject | null {
  const state = useStudioStore.getState();
  const hasSuite = state.suitePages.length > 0;
  const hasBrief = state.productBrief !== null;
  const hasMeaningfulChat = state.chatMessages.some((m) =>
    Boolean(m.generatedImage?.imageUrl || m.harnessRun || m.browserResearch || m.detailIntake),
  );
  const hasDetail = Boolean(detailPage?.html || detailPage?.sections?.length);
  if (!hasSuite && !hasBrief && !hasMeaningfulChat && !hasDetail) {
    return null;
  }

  const syncedPages = hasSuite ? state.getSyncedSuitePages() : [];
  const firstPageRaster = syncedPages[0]?.layers.find(
    (l) =>
      l.type === 'raster' &&
      Boolean(l.imageDataUrl) &&
      !l.imageDataUrl?.startsWith('data:image/svg+xml'),
  )?.imageDataUrl;
  const latestChatGenUrl = [...state.chatMessages]
    .reverse()
    .find((m) => m.generatedImage?.imageUrl)?.generatedImage?.imageUrl;

  const coverThumbUrl =
    firstPageRaster ??
    (state.productBrief?.sourceImageUrl &&
    !state.productBrief.sourceImageUrl.startsWith('data:image/svg+xml')
      ? state.productBrief.sourceImageUrl
      : undefined) ??
    latestChatGenUrl;

  const firstUserMsg = state.chatMessages
    .find((m) => m.role === 'user')
    ?.content.replace(/^[^\u4e00-\u9fa5A-Za-z0-9]+/, '')
    .trim()
    .slice(0, 22);

  const title =
    state.productBrief?.productName?.trim() ||
    firstUserMsg ||
    '未命名电商视觉项目';

  const industryLabel =
    state.productBrief?.industryLabel || state.productBrief?.metalLabel;

  const now = Date.now();
  return {
    id: projectId,
    title,
    industryLabel,
    coverThumbUrl,
    productBrief: state.productBrief,
    suitePages: syncedPages,
    activePageIndex: state.activePageIndex,
    chatMessages: state.chatMessages,
    detailPage: detailPage ?? null,
    createdAt: existingCreatedAt ?? now,
    updatedAt: now,
  };
}

async function readFileAsDataUrl(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('文件读取结果非 DataURL'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('文件读取失败'));
    reader.readAsDataURL(file);
  });
  const lower = file.name.toLowerCase();
  const isHeic =
    lower.endsWith('.heic') || lower.endsWith('.heif') || file.type.toLowerCase().includes('heic');
  if (isHeic) return dataUrl;
  // Persist standard local uploads straight to ~/.kabuda-lumina/media-cache/ so memory & IndexedDB stay lightweight!
  return persistImageToLocalDiskCache(dataUrl, { minDataUrlChars: 0 });
}

function probeImageDimensions(
  dataUrl: string,
): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width || 1024,
        height: img.naturalHeight || img.height || 1024,
      });
    };
    img.onerror = () => reject(new Error('无法解码图片尺寸'));
    img.src = dataUrl;
  });
}

function triggerBrowserDownload(url: string, filename: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

function resolvePristineJewelryLayer(layers: LayerNode[]): LayerNode | undefined {
  return (
    layers.find((l) => l.role === 'jewelry_subject' && l.imageDataUrl) ??
    layers.find((l) => l.type === 'raster' && l.role !== 'background' && l.imageDataUrl) ??
    layers.find((l) => l.type === 'raster' && l.imageDataUrl)
  );
}

function resolveBaseLayer(layers: LayerNode[]): LayerNode | undefined {
  return (
    layers.find((l) => l.role === 'model_base' && l.imageDataUrl) ??
    layers.find((l) => l.role === 'background' && l.imageDataUrl) ??
    layers.find((l) => l.type === 'raster' && l.imageDataUrl)
  );
}

export interface StudioOrchestratorApi {
  toasts: StudioToast[];
  dismissToast: (id: string) => void;
  pushToast: (tone: ToastTone, title: string, detail?: string) => void;
  commandPaletteOpen: boolean;
  setCommandPaletteOpen: (open: boolean) => void;
  compareCandidateId: string | null;
  setCompareCandidateId: (candidateId: string | null) => void;
  lastQaReport: QaJudgeReport | null;
  lastGenerationLatencyMs: number | null;
  refreshGatewayStatus: (silent?: boolean) => Promise<void>;
  handleImportFiles: (files: File[]) => Promise<void>;
  handleExportPng: () => Promise<void>;
  handleExportSinglePagePng: (pageIndex: number) => Promise<void>;
  handleExportAllSuitePngs: (cleanNoText?: boolean) => Promise<void>;
  handleExportPsd: () => Promise<void>;
  handleAnalyzeUploadedProduct: (
    source: File | File[] | BuiltinSampleJewelryItem,
  ) => Promise<void>;
  handleUploadStyleReferenceFile: (file: File) => Promise<void>;
  handleClearStyleReference: () => void;
  handleSubmitChatAttachments: (
    items: Array<{ file: File; role: 'product' | 'underlay' | 'append_product' }>,
    text: string,
  ) => Promise<void>;
  handleAbortAllActiveTasks: (silent?: boolean) => Promise<void>;
  handleGenerateFullSuite: (overrideBrief?: ProductAnalysisBrief) => Promise<boolean>;
  handleGenerateFullSuiteAndDetail: () => Promise<void>;
  handleSaveBrandDnaDefaultRoles: (roles: SuiteRole[]) => void;
  handleRegenerateSinglePage: (
    pageIndex: number,
    instruction?: string,
  ) => Promise<void>;
  handleRemoveSuitePageAndRole: (pageIndex: number) => void;
  handleAddAndShootSingleRole: (role: SuiteRole) => Promise<void>;
  handleClearAllSuiteTextOverlays: () => void;
  handleRunAllConsistencyChecks: () => Promise<void>;
  handleAutoFixInconsistency: (pageIndex: number) => Promise<void>;
  regeneratingPageIndex: number | null;
  singleEditMode: SingleEditMode;
  setSingleEditMode: (mode: SingleEditMode) => void;
  splitSession: SplitResizeSession | null;
  updateSplitSession: (patch: Partial<SplitResizeSession>) => void;
  handleStartSplitResize: (targetPageIdx?: number) => Promise<void>;
  handleConfirmSplitReblend: (userNote?: string) => Promise<void>;
  handleApplySplitDirectWithoutAi: () => Promise<void>;
  handleCancelSplitResize: () => void;
  handleConfirmRegionInpaint: (
    maskCanvas: HTMLCanvasElement,
    prompt: string,
    options?: { includeProductRefs?: boolean; customReferenceImageUrls?: string[] },
  ) => Promise<boolean>;
  handleSendAgentChat: (text: string) => Promise<void>;
  /* Brand DNA KV Profile Lock */
  activeBrandDna: BrandDnaProfile | null;
  customBrandDnas: BrandDnaProfile[];
  brandDnaModalOpen: boolean;
  setBrandDnaModalOpen: (open: boolean) => void;
  extractingBrandDna: boolean;
  handleSelectBrandDna: (dna: BrandDnaProfile | null) => void;
  handleSaveBrandDnaProfile: (dna: BrandDnaProfile) => void;
  handleExtractBrandDnaFromFiles: (
    files: File[],
    brandNameHint?: string,
  ) => Promise<void>;
  handleCreateDefaultBrandDnaFromCurrentProduct: (brandNameHint?: string) => Promise<void>;
  handleApplyExtractedBrandDna: (dna: BrandDnaProfile) => void;
  handleDeleteCustomBrandDna: (id: string) => void;
  /* Persistent Project Files & Media Assets Vault */
  activeProjectId: string;
  savedProjects: SavedStudioProject[];
  savedAssets: SavedMediaAsset[];
  projectsModalOpen: boolean;
  setProjectsModalOpen: (open: boolean) => void;
  projectsModalTab: 'projects' | 'assets';
  openProjectsVaultModal: (tab?: 'projects' | 'assets') => void;
  handleCreateNewProject: () => void;
  handleSwitchProject: (projectId: string) => Promise<void>;
  handleDeleteProject: (projectId: string) => Promise<void>;
  handleRenameProject: (projectId: string, nextTitle: string) => Promise<void>;
  handleDuplicateProject: (projectId: string) => Promise<void>;
  handleImportProjectJson: (file: File) => Promise<void>;
  handleImportLocalAssets: (files: File[], kind?: MediaAssetKind) => Promise<void>;
  handleDeleteAsset: (assetId: string) => Promise<void>;
  handleBatchDeleteAssets: (assetIds: string[]) => Promise<void>;
  /* Kabuda AI Account Auth & Balance Center */
  authSession: KabudaAuthSessionView | null;
  accountModalOpen: boolean;
  setAccountModalOpen: (open: boolean) => void;
  authLoading: boolean;
  handleLoginKabudaAccount: (params: {
    origin?: string;
    username: string;
    password: string;
  }) => Promise<boolean>;
  handleRegisterKabudaAccount: (params: {
    origin?: string;
    username: string;
    password: string;
    email?: string;
  }) => Promise<boolean>;
  handleBindKabudaApiKey: (params: { origin?: string; apiKey: string }) => Promise<boolean>;
  handleRedeemKabudaCard: (code: string) => Promise<boolean>;
  handleLogoutKabuda: () => Promise<void>;
  /* Visual Agent Harness & Local E-Commerce Studio Memory (v1.2.0) */
  harnessModeEnabled: boolean;
  setHarnessModeEnabled: (enabled: boolean) => void;
  harnessBudgetCny: number;
  setHarnessBudgetCny: (budget: number) => void;
  harnessQualityThreshold: number;
  setHarnessQualityThreshold: (score: number) => void;
  handleStartHarnessRun: (goal: string) => Promise<void>;
  handleResumeHarnessRun: (
    runId: string,
    payload: { userReply?: string; uploadedFiles?: File[]; addBudgetCny?: number },
  ) => Promise<void>;
  handleCancelHarnessRun: (runId: string) => Promise<void>;
  studioMemory: StudioMemorySnapshot | null;
  memoryModalOpen: boolean;
  setMemoryModalOpen: (open: boolean) => void;
  refreshStudioMemory: () => Promise<void>;
  handleAddStudioMemory: (req: {
    category: StudioMemoryCategory;
    contentZh: string;
    promptDirectiveEn?: string;
    pinned?: boolean;
  }) => Promise<void>;
  handleTogglePinStudioMemory: (id: string, pinned: boolean) => Promise<void>;
  handleDeleteStudioMemory: (id: string) => Promise<void>;
  handleSaveStoreProfile: (patch: Partial<StudioStoreProfile>) => Promise<void>;
  /* Direct In-Chat Image & Underlay ("垫图") Actions */
  handleUseGeneratedAsUnderlay: (imageUrl: string) => void;
  handleSendGeneratedToCanvas: (imageUrl: string, title?: string) => Promise<void>;
  /* Studio Commercial Lighting & HTML Detail Page Workshop */
  lightingPreset: StudioLightingPreset;
  handleChangeLightingPreset: (preset: StudioLightingPreset) => void;
  detailPage: DetailPageProjectState | null;
  detailStreamState: DetailStreamProgress;
  selectedDetailTarget: DetailPinpointTarget | null;
  detailComposerFocusSeq: number;
  handleSelectDetailTarget: (
    target: DetailPinpointTarget | null,
    options?: { focusAgentInput?: boolean },
  ) => void;
  handleDirectEditDetailSectionText: (
    sectionId: string,
    elementPath: string,
    nextText: string,
  ) => void;
  handleQuickSendDetailTargetEdit: (
    target: DetailPinpointTarget,
    instruction: string,
  ) => Promise<void>;
  editingDetailSectionId: string | null;
  reshootingDetailSlotKey: DetailPagePhotoSlot['slotKey'] | null;
  refiningDetailHtml: boolean;
  exportingDetailMode: 'long' | 'slices' | null;
  handleOpenDetailWorkshop: () => void;
  handleTriggerDetailIntake: () => Promise<void>;
  handleUpdateDetailIntakeMessage: (
    msgId: string,
    updater: (cur: DetailIntakePayload) => DetailIntakePayload,
  ) => void;
  handleUploadDetailIntakeAsset: (
    msgId: string,
    slotKey: DetailIntakeExtraAssetSlot['slotKey'],
    file: File,
  ) => Promise<void>;
  handleSubmitDetailIntake: (msgId: string, reuseMainPhotos: boolean) => Promise<void>;
  handleChangeDetailFontPreset: (preset: DetailFontPreset) => void;
  handleStartGenerateDetailPage: (options?: {
    reuseMainPhotos?: boolean;
    channel?: DetailChannelStyle;
    intakeFields?: DetailIntakeField[];
    extraAssets?: DetailIntakeExtraAssetSlot[];
    userInstruction?: string;
  }) => Promise<void>;
  handleUpdateDetailHtmlManual: (nextHtml: string) => void;
  handleRefineDetailHtmlWithAi: (instruction: string) => Promise<void>;
  handleReshootDetailPhotoSlot: (
    slotKey: DetailPagePhotoSlot['slotKey'],
    instruction?: string,
  ) => Promise<void>;
  handleReplaceDetailPhotoSlotLocal: (
    slotKey: DetailPagePhotoSlot['slotKey'],
    file: File,
  ) => Promise<void>;
  handleExportDetailPng: (mode: 'long' | 'slices') => Promise<void>;
  handleDownloadDetailHtmlFile: () => void;
  handleApplyVisualStyle: (
    styleId: VisualStyleId,
    applyAllPages: boolean,
  ) => void;
  handleResizePlatform: (platform: EcommercePlatform) => void;
  handleRegeneratePageBackdrop: () => Promise<void>;
  runQaJudge: (candidateId?: string) => Promise<QaJudgeReport | null>;
  runPerceptionDerivation: (layerId?: string) => Promise<void>;
  runLocalMatting: (layerId: string) => Promise<void>;
  runDecomposeBg: (layerId: string) => Promise<void>;
  runSvgPromo: (payload: SvgPromoRequest) => Promise<void>;
  insertBrandAssetToCanvas: (asset: BrandAsset) => Promise<void>;
  promoteAndLockCandidate: (candidateId: string) => Promise<void>;
}

export function useStudioOrchestrator(
  viewportRef: RefObject<StudioViewportHandle | null>,
): StudioOrchestratorApi {
  const [toasts, setToasts] = useState<StudioToast[]>([]);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [compareCandidateId, setCompareCandidateId] = useState<string | null>(null);
  const [lastQaReport, setLastQaReport] = useState<QaJudgeReport | null>(null);
  const [lastGenerationLatencyMs, setLastGenerationLatencyMs] = useState<number | null>(null);
  const [regeneratingPageIndex, setRegeneratingPageIndex] = useState<number | null>(null);
  const [singleEditMode, setSingleEditMode] = useState<SingleEditMode>('text');
  const [splitSession, setSplitSession] = useState<SplitResizeSession | null>(null);
  const [authSession, setAuthSession] = useState<KabudaAuthSessionView | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);

  /* ---------------- Brand DNA KV Profile State (Default Brand DNA Ready Out-of-Box) ---------------- */
  const [customBrandDnas, setCustomBrandDnas] = useState<BrandDnaProfile[]>(() =>
    loadSavedCustomBrandDnas(),
  );
  const [activeBrandDna, setActiveBrandDna] = useState<BrandDnaProfile | null>(() =>
    resolveInitialDefaultBrandDna(loadSavedCustomBrandDnas()),
  );
  const [brandDnaModalOpen, setBrandDnaModalOpen] = useState(false);
  const [extractingBrandDna, setExtractingBrandDna] = useState(false);
  const activeBrandDnaRef = useRef<BrandDnaProfile | null>(activeBrandDna);
  activeBrandDnaRef.current = activeBrandDna;

  // Sync Default Brand DNA bidirectionally with local disk vault (~/.kabuda-lumina/memory/studio-memory.json)
  useEffect(() => {
    let cancelled = false;
    void apiClient
      .getStudioMemory()
      .then((res) => {
        if (cancelled || !res.ok) return;
        const diskDefault = res.memory.storeProfile.defaultBrandDna;
        const diskSavedList = res.memory.storeProfile.savedBrandDnas;
        if (Array.isArray(diskSavedList) && diskSavedList.length > 0) {
          setCustomBrandDnas((prev) => {
            const mergedMap = new Map<string, BrandDnaProfile>();
            for (const item of [...diskSavedList, ...prev]) {
              if (item && item.id) mergedMap.set(item.id, item);
            }
            const merged = Array.from(mergedMap.values()).slice(0, 24);
            saveCustomBrandDnas(merged);
            return merged;
          });
        }
        const localSavedId = loadActiveBrandDnaId();
        if (diskDefault && localSavedId !== UNLOCKED_BRAND_DNA_SENTINEL) {
          if (diskDefault.isCustomExtracted) {
            setCustomBrandDnas((prev) => {
              const filtered = prev.filter((d) => d.id !== diskDefault.id);
              const next = [diskDefault, ...filtered].slice(0, 24);
              saveCustomBrandDnas(next);
              return next;
            });
          }
          setActiveBrandDna(diskDefault);
          activeBrandDnaRef.current = diskDefault;
          saveActiveBrandDnaId(diskDefault.id);
          if (diskDefault.defaultLightingPreset) {
            setLightingPreset(diskDefault.defaultLightingPreset);
          }
        } else if (!diskDefault && activeBrandDnaRef.current) {
          void apiClient
            .updateStoreProfile({ defaultBrandDna: activeBrandDnaRef.current })
            .catch(() => {});
        }
      })
      .catch(() => {
        // Offline / startup fallback uses localStorage default Brand DNA cleanly
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /* ---------------- Persistent Project & Media Asset Vault State ---------------- */
  const [activeProjectId, setActiveProjectId] = useState<string>(
    () => getLastActiveProjectId() ?? makeProjectId(),
  );
  const activeProjectIdRef = useRef<string>(activeProjectId);
  activeProjectIdRef.current = activeProjectId;
  const activeProjectCreatedAtRef = useRef<number>(Date.now());
  const [savedProjects, setSavedProjects] = useState<SavedStudioProject[]>([]);
  const [savedAssets, setSavedAssets] = useState<SavedMediaAsset[]>([]);
  const [projectsModalOpen, setProjectsModalOpen] = useState(false);
  const [projectsModalTab, setProjectsModalTab] = useState<'projects' | 'assets'>(
    'projects',
  );
  const vaultReadyRef = useRef(false);
  const stagedUnderlayUrlRef = useRef<string | undefined>(undefined);
  const taskAbortControllerRef = useRef<AbortController | null>(null);
  const taskEpochRef = useRef<number>(0);
  const lastProductUploadSigRef = useRef<{ sig: string; at: number }>({ sig: '', at: 0 });

  const isAbortError = (err: unknown): boolean =>
    Boolean(
      (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error &&
          (err.name === 'AbortError' || /abort|cancel|已终止/i.test(err.message))),
    );

  const beginCancellableTask = useCallback(() => {
    if (taskAbortControllerRef.current) {
      try {
        taskAbortControllerRef.current.abort();
      } catch {
        // ignore
      }
    }
    const controller = new AbortController();
    taskAbortControllerRef.current = controller;
    taskEpochRef.current += 1;
    return { signal: controller.signal, epoch: taskEpochRef.current };
  }, []);

  /* ---------------- Studio Lighting & HTML Detail Page Workshop State ---------------- */
  const [lightingPreset, setLightingPreset] = useState<StudioLightingPreset>('natural_raking');
  const [detailPage, setDetailPage] = useState<DetailPageProjectState | null>(null);
  const detailPageRef = useRef<DetailPageProjectState | null>(null);
  detailPageRef.current = detailPage;
  const [detailStreamState, setDetailStreamState] = useState<DetailStreamProgress>({
    active: false,
    stage: 'idle',
    stageLabel: '',
    progress: 0,
    logs: [],
    liveHtml: '',
    liveGlobalCss: '',
    livePhotos: [],
    liveSections: [],
    buildingSectionId: null,
  });
  const [selectedDetailTarget, setSelectedDetailTarget] =
    useState<DetailPinpointTarget | null>(null);
  const selectedDetailTargetRef = useRef<DetailPinpointTarget | null>(null);
  selectedDetailTargetRef.current = selectedDetailTarget;
  const [detailComposerFocusSeq, setDetailComposerFocusSeq] = useState(0);
  const [editingDetailSectionId, setEditingDetailSectionId] = useState<string | null>(null);
  const [reshootingDetailSlotKey, setReshootingDetailSlotKey] = useState<
    DetailPagePhotoSlot['slotKey'] | null
  >(null);
  const [refiningDetailHtml, setRefiningDetailHtml] = useState(false);
  const [exportingDetailMode, setExportingDetailMode] = useState<'long' | 'slices' | null>(null);

  // Visual Agent Harness & Persistent Local E-Commerce Memory State
  const [harnessModeEnabled, setHarnessModeEnabled] = useState(true);
  const [harnessBudgetCny, setHarnessBudgetCny] = useState(3.5);
  const [harnessQualityThreshold, setHarnessQualityThreshold] = useState(85);
  const [studioMemory, setStudioMemory] = useState<StudioMemorySnapshot | null>(null);
  const [memoryModalOpen, setMemoryModalOpen] = useState(false);
  const activeHarnessStreamsRef = useRef<Map<string, EventSource>>(new Map());

  const updateSplitSession = useCallback((patch: Partial<SplitResizeSession>) => {
    setSplitSession((prev) => (prev ? { ...prev, ...patch } : null));
  }, []);

  const spacePrevToolRef = useRef<ToolId | null>(null);
  const bootInitDoneRef = useRef(false);
  const autoPromptedLoginRef = useRef(false);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback((tone: ToastTone, title: string, detail?: string) => {
    const id = makeToastId();
    setToasts((prev) => [{ id, tone, title, detail }, ...prev].slice(0, 4));
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  /* ---------------- Gateway Balance, Auth Session & Models Bootstrap ---------------- */
  const refreshGatewayStatus = useCallback(
    async (silent = false) => {
      const store = useStudioStore.getState();
      store.setKabudaBalance({ loading: true, error: null });
      setAuthLoading(true);
      try {
        const [balanceRes, modelsRes, authRes] = await Promise.all([
          apiClient.getKabudaBalance({ timeoutMs: 12_000 }),
          apiClient.getKabudaModels({ timeoutMs: 12_000 }).catch(() => null),
          apiClient.getAuthSession({ timeoutMs: 12_000 }).catch(() => null),
        ]);
        if (authRes?.session) {
          setAuthSession(authRes.session);
          // First launch with no configured Kabuda AI key -> politely open Login/Key modal once
          if (!authRes.session.loggedIn && !autoPromptedLoginRef.current) {
            autoPromptedLoginRef.current = true;
            setAccountModalOpen(true);
          }
        }
        apiClient
          .getStudioMemory({ timeoutMs: 10_000 })
          .then((memRes) => {
            if (memRes?.memory) {
              setStudioMemory(memRes.memory);
              if (memRes.memory.storeProfile?.defaultBudgetCny) {
                setHarnessBudgetCny(memRes.memory.storeProfile.defaultBudgetCny);
              }
              if (memRes.memory.storeProfile?.defaultQualityThreshold) {
                setHarnessQualityThreshold(memRes.memory.storeProfile.defaultQualityThreshold);
              }
            }
          })
          .catch(() => {});
        apiClient
          .listHarnessRuns({ timeoutMs: 10_000 })
          .then((runsRes) => {
            const latest = runsRes?.runs?.[0];
            if (!latest) return;
            const curStore = useStudioStore.getState();
            const alreadyShown = curStore.chatMessages.some((m) => m.harnessRunId === latest.id);
            const isRecent = Date.now() - latest.updatedAt < 12 * 3600 * 1000;
            if (!alreadyShown && isRecent && curStore.chatMessages.length === 0) {
              const msgId = curStore.appendChatMessage({
                role: 'assistant',
                kind: 'harness_run',
                content: latest.finalSummaryZh || latest.activeLabelZh || latest.goal,
                harnessRunId: latest.id,
                harnessRun: latest,
              });
              if (
                latest.status === 'planning' ||
                latest.status === 'running' ||
                latest.status === 'verifying' ||
                latest.status === 'repairing'
              ) {
                const es = new EventSource(`/api/harness/runs/${encodeURIComponent(latest.id)}/stream`);
                activeHarnessStreamsRef.current.set(latest.id, es);
                es.onmessage = (ev) => {
                  try {
                    const p = JSON.parse(ev.data) as { type?: string; run?: HarnessRunView };
                    if (p.run) {
                      useStudioStore.getState().updateChatMessage(msgId, {
                        harnessRun: p.run,
                        content: p.run.finalSummaryZh || p.run.activeLabelZh || '',
                      });
                    }
                    if (p.type === 'run_completed' || p.type === 'run_failed' || p.type === 'run_cancelled') {
                      es.close();
                      activeHarnessStreamsRef.current.delete(latest.id);
                    }
                  } catch {
                    // ignore
                  }
                };
              }
            }
          })
          .catch(() => {});

        useStudioStore.getState().setKabudaBalance({
          configured: balanceRes.configured,
          mode: balanceRes.mode,
          currency: balanceRes.currency,
          balance: balanceRes.balance,
          quotaUsed: balanceRes.quotaUsed,
          quotaRemaining: balanceRes.quotaRemaining,
          userLabel: balanceRes.userLabel,
          loading: false,
          error: null,
          updatedAt: balanceRes.updatedAt,
        });

        if (modelsRes?.models?.length) {
          useStudioStore.getState().setAvailableModels(modelsRes.models);
        }

        if (!silent) {
          pushToast(
            balanceRes.mode === 'live' ? 'success' : 'info',
            balanceRes.mode === 'live'
              ? `Kabuda 网关已直连 · 余额 ¥${balanceRes.balance.toFixed(2)}`
              : 'Kabuda 当前处于演示模式',
            balanceRes.mode === 'live'
              ? '云端生成与质检管线已就绪'
              : '可在 .env 填入 KABUDA_API_KEY 一键直连实盘',
          );
        }
      } catch (err) {
        const msg = err instanceof ApiClientError ? err.message : 'BFF 服务暂不可达，已切入离线演示模式';
        useStudioStore.getState().setKabudaBalance({
          configured: false,
          mode: 'mock',
          loading: false,
          error: msg,
        });
        if (!silent) {
          pushToast('warning', '网关状态获取失败', msg);
        }
      } finally {
        setAuthLoading(false);
      }
    },
    [pushToast],
  );

  const handleLoginKabudaAccount = useCallback(
    async (params: { origin?: string; username: string; password: string }) => {
      const res = await apiClient.loginKabudaAccount(params);
      setAuthSession(res.session);
      await refreshGatewayStatus(true);
      pushToast(
        'success',
        `欢迎回来，${res.session.userName}`,
        res.session.balanceCny !== null
          ? `已自动绑定专属密钥 · 当前余额 ¥${res.session.balanceCny.toFixed(2)}`
          : '已自动绑定专属算力密钥',
      );
      return true;
    },
    [pushToast, refreshGatewayStatus],
  );

  const handleRegisterKabudaAccount = useCallback(
    async (params: { origin?: string; username: string; password: string; email?: string }) => {
      const res = await apiClient.registerKabudaAccount(params);
      setAuthSession(res.session);
      await refreshGatewayStatus(true);
      pushToast('success', `注册并登录成功：${res.session.userName}`, '已自动签发并绑定专属密钥');
      return true;
    },
    [pushToast, refreshGatewayStatus],
  );

  const handleBindKabudaApiKey = useCallback(
    async (params: { origin?: string; apiKey: string }) => {
      const res = await apiClient.bindKabudaApiKey(params);
      setAuthSession(res.session);
      await refreshGatewayStatus(true);
      pushToast(
        'success',
        'Kabuda AI 密钥绑定成功',
        res.session.balanceCny !== null
          ? `当前可用余额 ¥${res.session.balanceCny.toFixed(2)}`
          : '已连接 Kabuda 算力网关',
      );
      return true;
    },
    [pushToast, refreshGatewayStatus],
  );

  const handleRedeemKabudaCard = useCallback(
    async (code: string) => {
      const res = await apiClient.redeemKabudaCard({ code });
      setAuthSession(res.session);
      await refreshGatewayStatus(true);
      pushToast('success', `充值成功 +¥${res.addedCny.toFixed(2)}`, '余额已实时到账');
      return true;
    },
    [pushToast, refreshGatewayStatus],
  );

  const handleLogoutKabuda = useCallback(async () => {
    const res = await apiClient.logoutKabudaAccount();
    setAuthSession(res.session);
    await refreshGatewayStatus(true);
    pushToast('info', '已退出 Kabuda AI 账号连接');
  }, [pushToast, refreshGatewayStatus]);

  /* ---------------- Clean Gateway Bootstrap & IndexedDB Project Vault Hydration ---------------- */
  const refreshVaultLists = useCallback(async () => {
    const [projs, media] = await Promise.all([
      listProjectsFromVault(),
      listMediaAssetsFromVault(),
    ]);
    setSavedProjects(projs);
    setSavedAssets(media);
  }, []);

  const flushActiveProjectToVault = useCallback(async () => {
    const rec = buildCurrentProjectRecord(
      activeProjectIdRef.current,
      activeProjectCreatedAtRef.current,
      detailPageRef.current,
    );
    if (!rec) return;
    await saveProjectToVault(rec);
    await refreshVaultLists();
  }, [refreshVaultLists]);

  useEffect(() => {
    if (bootInitDoneRef.current) return;
    bootInitDoneRef.current = true;
    void refreshGatewayStatus(true);

    void (async () => {
      try {
        const [projs, media] = await Promise.all([
          listProjectsFromVault(),
          listMediaAssetsFromVault(),
        ]);
        setSavedProjects(projs);
        setSavedAssets(media);

        // Quietly migrate any older base64 / remote-URL projects & assets to ~/.kabuda-lumina/media-cache/
        void migrateLegacyVaultMediaToDiskOnce().then((migrated) => {
          if (migrated) {
            void refreshVaultLists();
          }
        });

        const curState = useStudioStore.getState();
        const isCurrentBlank =
          curState.suitePages.length === 0 &&
          curState.productBrief === null &&
          curState.chatMessages.length === 0;

        const lastId = getLastActiveProjectId();
        const candidate =
          (lastId ? projs.find((p) => p.id === lastId) : undefined) ?? projs[0];

        if (isCurrentBlank && candidate) {
          activeProjectIdRef.current = candidate.id;
          activeProjectCreatedAtRef.current = candidate.createdAt;
          setActiveProjectId(candidate.id);
          curState.loadProjectSnapshot({
            suitePages: candidate.suitePages,
            activePageIndex: candidate.activePageIndex,
            productBrief: candidate.productBrief,
            chatMessages: candidate.chatMessages,
            canvaViewMode: 'suite_grid',
          });
          if (candidate.productBrief?.brandDna && !activeBrandDnaRef.current) {
            setActiveBrandDna(candidate.productBrief.brandDna);
            saveActiveBrandDnaId(candidate.productBrief.brandDna.id);
          }
          if (candidate.productBrief?.styleReferenceImageUrl) {
            stagedUnderlayUrlRef.current =
              candidate.productBrief.styleReferenceImageUrl;
          }
          if (candidate.productBrief?.lightingPreset) {
            setLightingPreset(candidate.productBrief.lightingPreset);
          }
          if (candidate.detailPage) {
            setDetailPage(candidate.detailPage);
            detailPageRef.current = candidate.detailPage;
          }
        }
      } finally {
        vaultReadyRef.current = true;
      }
    })();
  }, [refreshGatewayStatus]);

  /* ---------------- Debounced 600ms Auto-Save to IndexedDB Vault ---------------- */
  useEffect(() => {
    let timer: number | null = null;
    let prevSig = '';

    const unsubscribe = useStudioStore.subscribe((state) => {
      if (!vaultReadyRef.current || state.suiteGenerating) return;
      const sig = `${state.suitePages.length}|${state.activePageIndex}|${state.document.id}|${state.document.layers.length}|${state.chatMessages.length}|${state.productBrief?.productName ?? ''}|${state.productBrief?.styleId ?? ''}|${state.productBrief?.platform ?? ''}|${state.productBrief?.brandDna?.id ?? ''}`;
      if (sig === prevSig && timer !== null) return;
      prevSig = sig;

      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        const rec = buildCurrentProjectRecord(
          activeProjectIdRef.current,
          activeProjectCreatedAtRef.current,
          detailPageRef.current,
        );
        if (!rec) return;
        void saveProjectToVault(rec).then(() => refreshVaultLists());
      }, 600);
    });

    return () => {
      if (timer !== null) window.clearTimeout(timer);
      unsubscribe();
    };
  }, [refreshVaultLists]);

  /* ---------------- Project Files, Media Asset Vault, Brand DNA & Chat Underlay Handlers ---------------- */
  const openProjectsVaultModal = useCallback(
    (tab: 'projects' | 'assets' = 'projects') => {
      setProjectsModalTab(tab);
      setProjectsModalOpen(true);
      void flushActiveProjectToVault();
    },
    [flushActiveProjectToVault],
  );

  const handleCreateNewProject = useCallback(() => {
    void (async () => {
      await flushActiveProjectToVault();
      const nextId = makeProjectId();
      const now = Date.now();
      activeProjectIdRef.current = nextId;
      activeProjectCreatedAtRef.current = now;
      stagedUnderlayUrlRef.current = undefined;
      setActiveProjectId(nextId);
      setLastActiveProjectId(nextId);
      setSplitSession(null);
      setSingleEditMode('text');
      setDetailPage(null);
      detailPageRef.current = null;
      useStudioStore.getState().loadProjectSnapshot({
        suitePages: [],
        activePageIndex: 0,
        productBrief: null,
        chatMessages: [],
        canvaViewMode: 'suite_grid',
      });
      setProjectsModalOpen(false);
      pushToast('info', '已新建空白项目', '上一个项目与所有生成图片已自动保存在顶部「项目 / 资产」');
    })();
  }, [flushActiveProjectToVault, pushToast]);

  const handleSwitchProject = useCallback(
    async (projectId: string) => {
      if (projectId === activeProjectIdRef.current) {
        setProjectsModalOpen(false);
        return;
      }
      await flushActiveProjectToVault();
      const target = await loadProjectFromVault(projectId);
      if (!target) {
        pushToast('warning', '未找到该项目记录');
        return;
      }
      activeProjectIdRef.current = target.id;
      activeProjectCreatedAtRef.current = target.createdAt;
      stagedUnderlayUrlRef.current = target.productBrief?.styleReferenceImageUrl;
      setActiveProjectId(target.id);
      setLastActiveProjectId(target.id);
      setSplitSession(null);
      setSingleEditMode('text');
      const restoredDetail = target.detailPage ?? null;
      setDetailPage(restoredDetail);
      detailPageRef.current = restoredDetail;
      if (target.productBrief?.lightingPreset) {
        setLightingPreset(target.productBrief.lightingPreset);
      }
      useStudioStore.getState().loadProjectSnapshot({
        suitePages: target.suitePages,
        activePageIndex: target.activePageIndex,
        productBrief: target.productBrief,
        chatMessages: target.chatMessages,
        canvaViewMode: 'suite_grid',
      });
      if (target.productBrief?.brandDna) {
        setActiveBrandDna(target.productBrief.brandDna);
        saveActiveBrandDnaId(target.productBrief.brandDna.id);
      }
      setProjectsModalOpen(false);
      pushToast(
        'success',
        `已切换至项目「${target.title}」`,
        target.suitePages.length > 0
          ? `已完整恢复 ${target.suitePages.length} 张套图与对话记录`
          : '已恢复项目进度',
      );
    },
    [flushActiveProjectToVault, pushToast],
  );

  const handleDeleteProject = useCallback(
    async (projectId: string) => {
      await deleteProjectFromVault(projectId);
      const remaining = await listProjectsFromVault();
      setSavedProjects(remaining);
      if (projectId === activeProjectIdRef.current) {
        const next = remaining[0];
        if (next) {
          activeProjectIdRef.current = next.id;
          activeProjectCreatedAtRef.current = next.createdAt;
          setActiveProjectId(next.id);
          setLastActiveProjectId(next.id);
          useStudioStore.getState().loadProjectSnapshot({
            suitePages: next.suitePages,
            activePageIndex: next.activePageIndex,
            productBrief: next.productBrief,
            chatMessages: next.chatMessages,
            canvaViewMode: 'suite_grid',
          });
        } else {
          const freshId = makeProjectId();
          activeProjectIdRef.current = freshId;
          activeProjectCreatedAtRef.current = Date.now();
          setActiveProjectId(freshId);
          setLastActiveProjectId(freshId);
          useStudioStore.getState().loadProjectSnapshot({
            suitePages: [],
            activePageIndex: 0,
            productBrief: null,
            chatMessages: [],
            canvaViewMode: 'suite_grid',
          });
        }
      }
      pushToast('info', '已删除项目记录');
    },
    [pushToast],
  );

  const handleDeleteAsset = useCallback(
    async (assetId: string) => {
      await deleteMediaAssetFromVault(assetId);
      await refreshVaultLists();
      pushToast('info', '已从图片资产库移除');
    },
    [pushToast, refreshVaultLists],
  );

  const handleBatchDeleteAssets = useCallback(
    async (assetIds: string[]) => {
      await deleteMediaAssetsBatchFromVault(assetIds);
      await refreshVaultLists();
      pushToast('info', `已批量移除 ${assetIds.length} 张图片资产`);
    },
    [pushToast, refreshVaultLists],
  );

  const handleRenameProject = useCallback(
    async (projectId: string, nextTitle: string) => {
      const updated = await renameProjectInVault(projectId, nextTitle);
      if (!updated) return;
      if (projectId === activeProjectIdRef.current) {
        const curBrief = useStudioStore.getState().productBrief;
        if (curBrief) {
          useStudioStore.getState().patchProductBrief({ productName: updated.title });
        }
      }
      await refreshVaultLists();
      pushToast('success', `项目已重命名为「${updated.title}」`);
    },
    [pushToast, refreshVaultLists],
  );

  const handleDuplicateProject = useCallback(
    async (projectId: string) => {
      const cloned = await duplicateProjectInVault(projectId);
      if (!cloned) return;
      await refreshVaultLists();
      pushToast('success', `已复制项目副本「${cloned.title}」`);
    },
    [pushToast, refreshVaultLists],
  );

  const handleImportProjectJson = useCallback(
    async (file: File) => {
      try {
        const raw = await file.text();
        const parsed = JSON.parse(raw) as Partial<SavedStudioProject>;
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.suitePages)) {
          throw new Error('无效的 Kabuda Lumina 项目备份 JSON 文件');
        }
        const now = Date.now();
        const imported: SavedStudioProject = {
          id: `proj_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          title: (parsed.title || file.name.replace(/\.json$/i, '')).trim(),
          industryLabel: parsed.industryLabel,
          coverThumbUrl: parsed.coverThumbUrl,
          productBrief: parsed.productBrief ?? null,
          suitePages: parsed.suitePages,
          activePageIndex: parsed.activePageIndex ?? 0,
          chatMessages: Array.isArray(parsed.chatMessages) ? parsed.chatMessages : [],
          detailPage: parsed.detailPage ?? null,
          createdAt: now,
          updatedAt: now,
        };
        await saveProjectToVault(imported);
        await refreshVaultLists();
        pushToast('success', `已导入项目「${imported.title}」`, '点击卡片即可打开继续编辑');
      } catch (err) {
        pushToast(
          'error',
          '导入项目失败',
          err instanceof Error ? err.message : String(err),
        );
      }
    },
    [pushToast, refreshVaultLists],
  );

  const handleImportLocalAssets = useCallback(
    async (files: File[], kind: MediaAssetKind = 'uploaded_product') => {
      const valid = files
        .filter(
          (f) => f.type.startsWith('image/') || /\.(heic|heif|jpg|jpeg|png|webp)$/i.test(f.name),
        )
        .slice(0, 20);
      if (valid.length === 0) return;
      try {
        const prepared: Array<{
          kind: MediaAssetKind;
          title: string;
          imageUrl: string;
          projectId?: string;
        }> = [];
        for (const f of valid) {
          let dataUrl = await readFileAsDataUrl(f);
          const lower = f.name.toLowerCase();
          if (lower.endsWith('.heic') || lower.endsWith('.heif') || f.type.includes('heic')) {
            const conv = await apiClient.normalizeUploadedFile({ dataUrl, fileName: f.name });
            dataUrl = conv.imageDataUrl;
          }
          prepared.push({
            kind,
            title: f.name.replace(/\.[^.]+$/, ''),
            imageUrl: dataUrl,
            projectId: activeProjectIdRef.current,
          });
        }
        await archiveMediaAssetsToVault(prepared);
        await refreshVaultLists();
        pushToast('success', `已导入 ${prepared.length} 张图片到资产库`, '随时可一键设为参考垫图或放入画布');
      } catch (err) {
        pushToast(
          'error',
          '导入本地图片失败',
          err instanceof Error ? err.message : String(err),
        );
      }
    },
    [pushToast, refreshVaultLists],
  );

  const handleSelectBrandDna = useCallback(
    (dna: BrandDnaProfile | null) => {
      setActiveBrandDna(dna);
      activeBrandDnaRef.current = dna;
      saveActiveBrandDnaId(dna?.id ?? null);
      if (dna?.defaultLightingPreset) {
        setLightingPreset(dna.defaultLightingPreset);
      }
      void apiClient
        .updateStoreProfile({
          defaultBrandDna: dna,
          ...(dna?.defaultLanguage ? { defaultLanguage: dna.defaultLanguage } : {}),
          ...(dna?.defaultPlatform ? { defaultPlatform: dna.defaultPlatform } : {}),
          ...(dna?.defaultLightingPreset ? { defaultLighting: dna.defaultLightingPreset } : {}),
        })
        .catch(() => {
          // Ignore if local server is briefly offline
        });

      const store = useStudioStore.getState();
      if (store.productBrief) {
        // Strip stale scenePromptEn from earlier templates so the newly chosen Brand DNA drives 100% of every shot
        const cleanedRoleSpecs = store.productBrief.recommendedRoleSpecs
          ? Object.fromEntries(
              Object.entries(store.productBrief.recommendedRoleSpecs).map(([k, v]) => [
                k,
                v ? { titleZh: v.titleZh, descZh: v.descZh } : v,
              ]),
            )
          : undefined;
        store.patchProductBrief({
          brandDna: dna ?? undefined,
          ...(cleanedRoleSpecs ? { recommendedRoleSpecs: cleanedRoleSpecs } : {}),
          ...(dna?.defaultShotRoles?.length ? { selectedRoles: [...dna.defaultShotRoles] } : {}),
          ...(dna?.defaultPlatform ? { platform: dna.defaultPlatform } : {}),
          ...(dna?.defaultLanguage ? { targetLanguage: dna.defaultLanguage } : {}),
          ...(dna?.defaultLightingPreset ? { lightingPreset: dna.defaultLightingPreset } : {}),
          ...(dna?.defaultIncludeOverlayText !== undefined
            ? { includeOverlayText: dna.defaultIncludeOverlayText }
            : {}),
          ...(dna?.styleReferenceUrl && !store.productBrief.styleReferenceImageUrl
            ? { styleReferenceImageUrl: dna.styleReferenceUrl }
            : {}),
        });
      }

      // If suite pages already exist and a Brand DNA is locked, immediately harmonize vector typography & palette!
      if (dna && store.suitePages.length > 0) {
        const synced = store.getSyncedSuitePages();
        const restyled = synced.map((doc) => ({
          ...doc,
          layers: doc.layers.map((layer, idx) => {
            if (layer.type !== 'vector_text' || !layer.textData) return layer;
            const hasPill = Boolean(layer.textData.backgroundColor);
            return {
              ...layer,
              textData: {
                ...layer.textData,
                fontFamily: dna.typography.headingFontFamily,
                fontWeight: hasPill ? 600 : dna.typography.headingWeight,
                letterSpacing: hasPill
                  ? Math.max(1, Math.round(dna.typography.letterSpacing * 0.5))
                  : dna.typography.letterSpacing,
                align: dna.typography.layoutAlign,
                color: hasPill
                  ? dna.palette.accentTextHex
                  : idx <= 1
                    ? dna.palette.primaryTextHex
                    : dna.palette.secondaryTextHex,
                backgroundColor: hasPill ? dna.palette.accentBgHex : undefined,
              },
            };
          }),
        }));
        store.replaceSuitePages(restyled, store.activePageIndex);
      }

      if (dna) {
        const summaryBits: string[] = [];
        if (dna.defaultShotRoles?.length) summaryBits.push(`默认 ${dna.defaultShotRoles.length} 张主图`);
        if (dna.modelReferenceUrl) summaryBits.push('专属模特图');
        if (dna.packagingReferenceUrl) summaryBits.push('自家包装盒');
        if (dna.defaultLanguage && dna.defaultLanguage !== 'zh') {
          summaryBits.push(`语言:${dna.defaultLanguage.toUpperCase()}`);
        }
        pushToast(
          'success',
          `已激活品牌 DNA：${dna.brandName}`,
          summaryBits.length > 0
            ? `${summaryBits.join(' · ')} · 以后发图自动按此标准执行`
            : `${dna.typography.negativeSpaceRuleZh} · 已自动持久化，跨项目永久生效`,
        );
      } else {
        pushToast('info', '已解除默认品牌 DNA 锁定', '已恢复自由摄影风格模式');
      }
    },
    [pushToast],
  );

  const handleSaveBrandDnaProfile = useCallback(
    (dna: BrandDnaProfile) => {
      const normalized: BrandDnaProfile = { ...dna, isCustomExtracted: true };
      setCustomBrandDnas((prev) => {
        const filtered = prev.filter((item) => item.id !== normalized.id);
        const next = [normalized, ...filtered].slice(0, 24);
        saveCustomBrandDnas(next);
        void apiClient.updateStoreProfile({ savedBrandDnas: next }).catch(() => {});
        return next;
      });
      handleSelectBrandDna(normalized);
    },
    [handleSelectBrandDna],
  );

  const handleCreateDefaultBrandDnaFromCurrentProduct = useCallback(
    async (brandNameHint?: string) => {
      const store = useStudioStore.getState();
      const brief = store.productBrief;
      const suiteImgs = store
        .getSyncedSuitePages()
        .map((p) => p.layers.find((l) => l.type === 'raster' && l.imageDataUrl)?.imageDataUrl)
        .filter((u): u is string => Boolean(u && !u.startsWith('data:image/svg+xml')));
      const refImgs = (brief?.referenceImageUrls ?? []).filter(
        (u) => Boolean(u && !u.startsWith('data:image/svg+xml')),
      );
      const sourceImages = (suiteImgs.length > 0 ? suiteImgs : refImgs).slice(0, 3);
      if (sourceImages.length === 0) {
        pushToast('warning', '请先上传商品图或生成至少一张成片', '再一键沉淀为专属默认品牌 DNA');
        return;
      }

      setExtractingBrandDna(true);
      try {
        const res = await apiClient.extractBrandDna({
          referenceImageUrls: sourceImages,
          brandNameHint:
            brandNameHint?.trim() ||
            (brief?.productName ? `${brief.productName.slice(0, 10)} · 店铺默认 DNA` : '我的店铺默认 DNA'),
          model: store.selectedAgentModel,
          thinkingLevel: store.selectedThinkingLevel,
        });
        const extracted: BrandDnaProfile = {
          ...res.brandDna,
          isCustomExtracted: true,
          referenceThumbUrl: res.brandDna.referenceThumbUrl || sourceImages[0],
          referenceImageUrls:
            res.brandDna.referenceImageUrls && res.brandDna.referenceImageUrls.length > 0
              ? res.brandDna.referenceImageUrls
              : sourceImages,
        };
        setCustomBrandDnas((prev) => {
          const next = [extracted, ...prev.filter((item) => item.id !== extracted.id)].slice(0, 12);
          saveCustomBrandDnas(next);
          return next;
        });
        handleSelectBrandDna(extracted);
        useStudioStore.getState().recordSpend(res.costCny);
        setBrandDnaModalOpen(false);
      } catch (err) {
        pushToast(
          'error',
          '自动生成默认品牌 DNA 失败',
          err instanceof Error ? err.message : String(err),
        );
      } finally {
        setExtractingBrandDna(false);
      }
    },
    [handleSelectBrandDna, pushToast],
  );

  const handleExtractBrandDnaFromFiles = useCallback(
    async (files: File[], brandNameHint?: string) => {
      if (!files.length) return;
      setExtractingBrandDna(true);
      try {
        const limited = files.slice(0, 3);
        const normalizedUrls = await Promise.all(
          limited.map(async (f) => {
            let raw = await readFileAsDataUrl(f);
            const lower = f.name.toLowerCase();
            if (
              lower.endsWith('.heic') ||
              lower.endsWith('.heif') ||
              f.type.includes('heic') ||
              f.type.includes('heif')
            ) {
              const conv = await apiClient.normalizeUploadedFile({
                dataUrl: raw,
                fileName: f.name,
              });
              raw = conv.imageDataUrl;
            }
            return normalizeUploadedImageToSquareDataUrl(raw);
          }),
        );

        const res = await apiClient.extractBrandDna({
          referenceImageUrls: normalizedUrls,
          brandNameHint,
          model: useStudioStore.getState().selectedAgentModel,
          thinkingLevel: useStudioStore.getState().selectedThinkingLevel,
        });
        const extracted: BrandDnaProfile = {
          ...res.brandDna,
          referenceThumbUrl: res.brandDna.referenceThumbUrl || normalizedUrls[0],
          referenceImageUrls:
            res.brandDna.referenceImageUrls && res.brandDna.referenceImageUrls.length > 0
              ? res.brandDna.referenceImageUrls
              : normalizedUrls,
        };

        setCustomBrandDnas((prev) => {
          const next = [extracted, ...prev.filter((item) => item.id !== extracted.id)].slice(
            0,
            12,
          );
          saveCustomBrandDnas(next);
          return next;
        });

        handleSelectBrandDna(extracted);
        useStudioStore.getState().recordSpend(res.costCny);

        await archiveMediaAssetsToVault(
          normalizedUrls.map((url, idx) => ({
            kind: 'brand_kv' as const,
            title: `${extracted.brandName} · 品牌KV参考 ${idx + 1}`,
            imageUrl: url,
            projectId: activeProjectIdRef.current,
          })),
        );
        await refreshVaultLists();
        setBrandDnaModalOpen(false);
        pushToast(
          'success',
          `品牌 KV 基因提取成功：${extracted.brandName}`,
          extracted.positioningTagline,
        );
      } catch (err) {
        pushToast(
          'error',
          '品牌 KV 提取失败',
          err instanceof Error ? err.message : String(err),
        );
      } finally {
        setExtractingBrandDna(false);
      }
    },
    [handleSelectBrandDna, pushToast, refreshVaultLists],
  );

  const handleApplyExtractedBrandDna = useCallback(
    (dna: BrandDnaProfile) => {
      const normalized: BrandDnaProfile = { ...dna, isCustomExtracted: true };
      setCustomBrandDnas((prev) => {
        const next = [
          normalized,
          ...prev.filter(
            (item) => item.id !== normalized.id && item.brandName !== normalized.brandName,
          ),
        ].slice(0, 24);
        saveCustomBrandDnas(next);
        void apiClient.updateStoreProfile({ savedBrandDnas: next }).catch(() => {});
        return next;
      });
      handleSelectBrandDna(normalized);
    },
    [handleSelectBrandDna],
  );

  const handleDeleteCustomBrandDna = useCallback(
    (id: string) => {
      setCustomBrandDnas((prev) => {
        const next = prev.filter((d) => d.id !== id);
        saveCustomBrandDnas(next);
        return next;
      });
      if (activeBrandDnaRef.current?.id === id) {
        handleSelectBrandDna(null);
      }
    },
    [handleSelectBrandDna],
  );

  const handleUseGeneratedAsUnderlay = useCallback(
    (imageUrl: string) => {
      stagedUnderlayUrlRef.current = imageUrl;
      const store = useStudioStore.getState();
      if (store.productBrief) {
        store.patchProductBrief({ styleReferenceImageUrl: imageUrl });
      }
      setProjectsModalOpen(false);
      pushToast(
        'success',
        '已设为参考场景/模特垫图',
        '生成整套电商图时将融合此垫图的光影、质感与构图',
      );
    },
    [pushToast],
  );

  const handleSendGeneratedToCanvas = useCallback(
    async (imageUrl: string, title?: string) => {
      const store = useStudioStore.getState();
      const dims = await probeImageDimensions(imageUrl).catch(() => ({
        width: 1080,
        height: 1440,
      }));
      const docW = dims.width >= 600 ? dims.width : 1080;
      const docH = dims.height >= 600 ? dims.height : 1440;
      const pageLabel = title?.trim() || 'AI 对话垫图画板';

      const newDoc: StudioDocument = {
        id: `doc_chat_${Date.now().toString(36)}`,
        name: pageLabel,
        suiteRole: 'custom',
        pageTitle: pageLabel,
        width: docW,
        height: docH,
        layers: [
          {
            id: `bg_chat_${Date.now().toString(36)}`,
            name: pageLabel,
            type: 'raster',
            role: 'background',
            visible: true,
            locked: false,
            opacity: 1,
            blendMode: 'normal',
            transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
            imageDataUrl: imageUrl,
            originalImageDataUrl: imageUrl,
            naturalWidth: docW,
            naturalHeight: docH,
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

      if (store.suitePages.length === 0) {
        store.replaceSuitePages([newDoc], 0);
      } else {
        const synced = store.getSyncedSuitePages();
        const nextPages = [...synced, newDoc];
        store.replaceSuitePages(nextPages, nextPages.length - 1);
      }
      store.setCanvaViewMode('single');
      setSingleEditMode('text');
      setProjectsModalOpen(false);
      pushToast('success', `已放入左侧画布：${pageLabel}`, '可直接加字、局部圈选重画或下载');
    },
    [pushToast],
  );

  /* ---------------- Async Command Bus Execution Engine ---------------- */
  useEffect(() => {
    const handleAsyncCommand = async (entry: PendingAsyncCommand): Promise<void> => {
      const { logId, command } = entry;
      const state = useStudioStore.getState();

      try {
        if (command.type === 'TRIGGER_AI_SCENE') {
          state.setProcessing(true, `AI 场景渲染中 (${command.model ?? state.selectedImageModel})...`);
          const doc = state.document;
          const subject = resolvePristineJewelryLayer(doc.layers);
          const activeJewelry = state.brandAssets.find((a) => a.id === state.activeJewelryAssetId);

          const refUrls: string[] = [];
          if (subject?.originalImageDataUrl) refUrls.push(subject.originalImageDataUrl);
          else if (subject?.imageDataUrl) refUrls.push(subject.imageDataUrl);
          if (activeJewelry?.refUrls?.length) {
            for (const url of activeJewelry.refUrls) {
              if (!refUrls.includes(url)) refUrls.push(url);
            }
          }

          const modelId = command.model ?? state.selectedImageModel;
          const aspectRatio = (
            command.aspectRatio === '3:4' ||
            command.aspectRatio === '4:3' ||
            command.aspectRatio === '4:5' ||
            command.aspectRatio === '9:16' ||
            command.aspectRatio === '16:9'
              ? command.aspectRatio
              : '1:1'
          );

          const res = await apiClient.generateScene({
            prompt: command.prompt,
            model: modelId,
            aspectRatio,
            resolution: command.resolution ?? state.selectedImageResolution,
            refImageDataUrls: refUrls.length > 0 ? refUrls : undefined,
            metalPreset: doc.triZone.metalPreset,
          });

          setLastGenerationLatencyMs(Math.round(res.latencySec * 1000));

          const pristineUrl =
            subject?.originalImageDataUrl ?? subject?.imageDataUrl ?? activeJewelry?.thumbnailUrl;
          const shouldLock = doc.triZone.enabled && command.autoColorLock !== false && Boolean(pristineUrl);

          const createdIds: string[] = [];
          for (const item of res.images) {
            let finalImageUrl = item.imageUrl;
            let metrics = undefined;

            if (shouldLock && pristineUrl) {
              state.setProcessing(true, 'Worker 执行三区高频纹理与 CIE Lab 色度锁...');
              try {
                const lockedRes = await precisionClient.applyTriZoneLockFromUrls({
                  pristineUrl,
                  candidateUrl: item.imageUrl,
                  alphaMaskUrl: subject?.alphaMaskUrl,
                  config: useStudioStore.getState().document.triZone,
                  targetWidth: doc.width,
                  targetHeight: doc.height,
                });
                finalImageUrl = lockedRes.lockedImageDataUrl;
                metrics = lockedRes.metrics;
              } catch {
                // Fall back to raw candidate if lock fails on incompatible image
              }
            }

            const candId = useStudioStore.getState().addStagingCandidate({
              model: res.model,
              imageUrl: finalImageUrl,
              rawImageUrl: item.imageUrl,
              prompt: item.revisedPrompt ?? command.prompt,
              costCny: res.costCny / Math.max(1, res.images.length),
              latencySec: res.latencySec,
              metrics,
              kind: 'scene',
            });
            createdIds.push(candId);
          }

          useStudioStore.getState().resolveCommandLog(logId, 'completed');
          pushToast(
            'success',
            `已生成 ${createdIds.length} 张候选图 (${res.model})`,
            `耗时 ${res.latencySec.toFixed(1)}s · 费用 ¥${res.costCny.toFixed(3)}${shouldLock ? ' · 已自动锁色' : ''}`,
          );
          return;
        }

        if (command.type === 'TRIGGER_AI_ROI_WEARING') {
          state.setProcessing(true, `ROI 物理比例佩戴生成中 (${command.model ?? state.selectedImageModel})...`);
          const doc = state.document;
          const jewelryLayer =
            (command.jewelryLayerId
              ? doc.layers.find((l) => l.id === command.jewelryLayerId)
              : undefined) ?? resolvePristineJewelryLayer(doc.layers);
          const baseLayer =
            (command.baseLayerId
              ? doc.layers.find((l) => l.id === command.baseLayerId)
              : undefined) ?? resolveBaseLayer(doc.layers);

          const activeJewelryAsset = state.brandAssets.find(
            (a) => a.id === state.activeJewelryAssetId,
          );
          const activeModelAsset = state.brandAssets.find(
            (a) => a.id === state.activeModelAssetId,
          );

          const jewelryUrl =
            jewelryLayer?.originalImageDataUrl ??
            jewelryLayer?.imageDataUrl ??
            activeJewelryAsset?.thumbnailUrl;
          const baseUrl =
            baseLayer?.imageDataUrl ?? activeModelAsset?.thumbnailUrl ?? jewelryUrl;

          if (!jewelryUrl || !baseUrl) {
            throw new Error('请先在画布或品牌资产柜中选择饰品与模特底图');
          }

          const effectiveRoi: RoiBox = command.roiBox ??
            doc.roiBox ?? {
              x: Math.round(doc.width * 0.28),
              y: Math.round(doc.height * 0.28),
              width: Math.round(doc.width * 0.44),
              height: Math.round(doc.height * 0.44),
              jewelryMm: jewelryLayer?.realWidthMm ?? activeJewelryAsset?.realWidthMm ?? 14.5,
              bodyRefMm: 16,
              bodyRefPx: 140,
            };

          if (!doc.roiBox) {
            useStudioStore.getState().setRoiBox(effectiveRoi);
          }

          const res = await apiClient.roiWear({
            baseImageDataUrl: baseUrl,
            jewelryImageDataUrl: jewelryUrl,
            alphaMaskDataUrl: jewelryLayer?.alphaMaskUrl,
            roiBox: effectiveRoi,
            prompt: command.prompt,
            model: command.model ?? state.selectedImageModel,
            metalPreset: doc.triZone.metalPreset,
            bodyPart: activeModelAsset?.bodyPart ?? 'hand',
            keepSkinTexture: true,
            castShadowStrength: 0.72,
          });

          setLastGenerationLatencyMs(Math.round(res.latencySec * 1000));

          let finalImageUrl = res.imageUrl;
          let metrics = undefined;
          const shouldLock = doc.triZone.enabled && command.autoColorLock !== false;

          if (shouldLock) {
            state.setProcessing(true, 'Worker 执行三区高频纹理与 CIE Lab 色度锁...');
            try {
              const lockedRes = await precisionClient.applyTriZoneLockFromUrls({
                pristineUrl: jewelryUrl,
                candidateUrl: res.imageUrl,
                alphaMaskUrl: jewelryLayer?.alphaMaskUrl,
                config: useStudioStore.getState().document.triZone,
                targetWidth: doc.width,
                targetHeight: doc.height,
              });
              finalImageUrl = lockedRes.lockedImageDataUrl;
              metrics = lockedRes.metrics;
            } catch {
              // Preserve raw image when lock cannot run
            }
          }

          useStudioStore.getState().addStagingCandidate({
            model: res.model,
            imageUrl: finalImageUrl,
            rawImageUrl: res.imageUrl,
            prompt: command.prompt,
            costCny: res.costCny,
            latencySec: res.latencySec,
            metrics,
            kind: 'roi_wear',
          });

          useStudioStore.getState().resolveCommandLog(logId, 'completed');
          pushToast(
            'success',
            `ROI 佩戴候选已就绪 (${effectiveRoi.jewelryMm}mm)`,
            `模型 ${res.model} · 耗时 ${res.latencySec.toFixed(1)}s · 费用 ¥${res.costCny.toFixed(3)}`,
          );
          return;
        }

        if (command.type === 'TRIGGER_LAB_COLOR_LOCK') {
          state.setProcessing(true, 'Web Worker 正在计算高低频纹理注入 + CIE Lab 色度锁...');
          const doc = state.document;
          const mergedTriZone = {
            ...doc.triZone,
            ...(command.triZoneOverride ?? {}),
          };

          const subject = resolvePristineJewelryLayer(doc.layers);
          const candidateId = command.candidateId ?? doc.activeCandidateId;
          const targetCandidate = candidateId
            ? doc.stagingCandidates.find((c) => c.id === candidateId)
            : undefined;

          if (targetCandidate && !command.targetLayerId) {
            const pristineUrl =
              subject?.originalImageDataUrl ??
              subject?.imageDataUrl ??
              targetCandidate.rawImageUrl;

            const lockedRes = await precisionClient.applyTriZoneLockFromUrls({
              pristineUrl,
              candidateUrl: targetCandidate.rawImageUrl,
              alphaMaskUrl: subject?.alphaMaskUrl,
              config: mergedTriZone,
              targetWidth: doc.width,
              targetHeight: doc.height,
            });

            useStudioStore.getState().updateStagingCandidate(targetCandidate.id, {
              imageUrl: lockedRes.lockedImageDataUrl,
              metrics: lockedRes.metrics,
            });
            useStudioStore.getState().setLastColorMetrics(lockedRes.metrics);
            useStudioStore.getState().resolveCommandLog(logId, 'completed');

            pushToast(
              lockedRes.metrics.status === 'green' ? 'success' : 'warning',
              `三区色度锁完成 · ΔE₀₀ ${lockedRes.metrics.deltaE00LockedChroma.toFixed(2)}`,
              `耗时 ${Math.round(lockedRes.elapsedMs)}ms · Zone A PSNR ${lockedRes.metrics.zoneAPsnrAfter.toFixed(1)} dB`,
            );
            return;
          }

          const targetLayer =
            (command.targetLayerId
              ? doc.layers.find((l) => l.id === command.targetLayerId)
              : undefined) ??
            doc.layers.find((l) => l.role === 'ai_composite' && l.imageDataUrl) ??
            (state.selectedLayerId
              ? doc.layers.find((l) => l.id === state.selectedLayerId && l.imageDataUrl)
              : undefined) ??
            subject;

          if (!targetLayer?.imageDataUrl) {
            throw new Error('当前画布无可锁定的位图图层');
          }

          const pristineUrl =
            subject?.originalImageDataUrl ??
            targetLayer.originalImageDataUrl ??
            targetLayer.imageDataUrl;
          // For AI composite layers, always re-lock from the raw AI output (`originalImageDataUrl`)
          // so slider adjustments remain non-destructive and Raw vs Locked ΔE00 telemetry stays accurate.
          const candidateUrl =
            targetLayer.role === 'ai_composite' && targetLayer.originalImageDataUrl
              ? targetLayer.originalImageDataUrl
              : targetLayer.imageDataUrl;

          const lockedRes = await precisionClient.applyTriZoneLockFromUrls({
            pristineUrl,
            candidateUrl,
            alphaMaskUrl: subject?.alphaMaskUrl ?? targetLayer.alphaMaskUrl,
            config: mergedTriZone,
            targetWidth: targetLayer.naturalWidth ?? doc.width,
            targetHeight: targetLayer.naturalHeight ?? doc.height,
          });

          useStudioStore.getState().setLayerImage(targetLayer.id, lockedRes.lockedImageDataUrl, {
            preserveOriginal: true,
          });
          if (targetCandidate) {
            useStudioStore.getState().updateStagingCandidate(targetCandidate.id, {
              imageUrl: lockedRes.lockedImageDataUrl,
              metrics: lockedRes.metrics,
            });
          }
          useStudioStore.getState().setLastColorMetrics(lockedRes.metrics);
          useStudioStore.getState().resolveCommandLog(logId, 'completed');

          pushToast(
            lockedRes.metrics.status === 'green' ? 'success' : 'warning',
            `图层「${targetLayer.name}」锁色完成`,
            `ΔE₀₀ ${lockedRes.metrics.deltaE00RawChroma.toFixed(2)} → ${lockedRes.metrics.deltaE00LockedChroma.toFixed(2)} · 耗时 ${Math.round(lockedRes.elapsedMs)}ms`,
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        useStudioStore.getState().resolveCommandLog(logId, 'failed', msg);
        pushToast('error', '指令执行失败', msg);
      } finally {
        useStudioStore.getState().setProcessing(false, null);
      }
    };

    return registerAsyncCommandHandler(handleAsyncCommand);
  }, [pushToast]);

  /* ---------------- Global Photoshop-Grade Keyboard Shortcuts ---------------- */
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const metaOrCtrl = e.metaKey || e.ctrlKey;
      const lowerKey = e.key.toLowerCase();

      // Cmd/Ctrl + K always opens/toggles Command Palette
      if (metaOrCtrl && lowerKey === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((open) => !open);
        return;
      }

      if (e.key === 'Escape') {
        if (useStudioStore.getState().inlineEditingLayerId) {
          useStudioStore.getState().setInlineEditingLayerId(null);
          return;
        }
        if (commandPaletteOpen) {
          setCommandPaletteOpen(false);
          return;
        }
        if (compareCandidateId) {
          setCompareCandidateId(null);
          return;
        }
      }

      if (isEditableTarget(e.target) || commandPaletteOpen) return;

      // Undo / Redo
      if (metaOrCtrl && lowerKey === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          studioHistory.redo();
        } else {
          studioHistory.undo();
        }
        return;
      }
      if (metaOrCtrl && lowerKey === 'y') {
        e.preventDefault();
        studioHistory.redo();
        return;
      }

      // Zoom shortcuts
      if (metaOrCtrl && e.key === '0') {
        e.preventDefault();
        viewportRef.current?.fitToScreen();
        return;
      }
      if (metaOrCtrl && e.key === '1') {
        e.preventDefault();
        useStudioStore.getState().resetViewport();
        return;
      }
      if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        useStudioStore.getState().zoomBy(1.18);
        return;
      }
      if (e.key === '-' && !metaOrCtrl) {
        e.preventDefault();
        useStudioStore.getState().zoomBy(1 / 1.18);
        return;
      }

      // Hold Space for temporary hand panning
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        const curTool = useStudioStore.getState().activeTool;
        if (curTool !== 'hand') {
          spacePrevToolRef.current = curTool;
          useStudioStore.getState().setActiveTool('hand');
        }
        return;
      }

      if (metaOrCtrl || e.altKey) return;

      const store = useStudioStore.getState();
      switch (lowerKey) {
        case 'v':
          store.setActiveTool('select');
          break;
        case 'm':
          store.setActiveTool('roi');
          break;
        case 'b':
          store.setActiveTool('mask_brush');
          break;
        case 'r':
          store.setActiveTool('caliper');
          break;
        case 'l':
          store.setActiveTool('relight');
          break;
        case 't':
          store.setActiveTool('text');
          break;
        case 'h':
          store.setActiveTool('hand');
          break;
        case 'z':
          store.dispatchCommand({ type: 'TOGGLE_LOUPE' }, 'hotkey');
          break;
        case '\\':
          store.dispatchCommand(
            { type: 'SET_SPLIT_WIPE', enabled: !store.document.splitWipeEnabled },
            'hotkey',
          );
          break;
        default:
          break;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && spacePrevToolRef.current) {
        useStudioStore.getState().setActiveTool(spacePrevToolRef.current);
        spacePrevToolRef.current = null;
      }
    };

    const onWindowBlur = () => {
      if (spacePrevToolRef.current) {
        useStudioStore.getState().setActiveTool(spacePrevToolRef.current);
        spacePrevToolRef.current = null;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [commandPaletteOpen, compareCandidateId, viewportRef]);

  /* ---------------- File Import (Images & .psd) ---------------- */
  const handleImportFiles = useCallback(
    async (files: File[]) => {
      if (!files.length) return;
      const store = useStudioStore.getState();
      store.setProcessing(true, '正在导入素材文件...');
      try {
        for (const file of files) {
          if (file.name.toLowerCase().endsWith('.psd')) {
            const res = await importPsdFile(file);
            useStudioStore.getState().setDocument(res.document);
            pushToast(
              'success',
              `已导入 PSD 分层文档 (${res.importedLayerCount} 层)`,
              res.warnings.length > 0 ? res.warnings[0] : file.name,
            );
            continue;
          }

          if (!file.type.startsWith('image/')) {
            pushToast('warning', `跳过不支持的文件格式`, file.name);
            continue;
          }

          const dataUrl = await readFileAsDataUrl(file);
          const dims = await probeImageDimensions(dataUrl);
          const doc = useStudioStore.getState().document;
          const fitScale = Math.min(
            (doc.width * 0.72) / Math.max(1, dims.width),
            (doc.height * 0.72) / Math.max(1, dims.height),
            1,
          );
          const placedW = dims.width * fitScale;
          const placedH = dims.height * fitScale;
          const x = Math.round((doc.width - placedW) / 2);
          const y = Math.round((doc.height - placedH) / 2);

          useStudioStore.getState().addLayer({
            name: file.name.replace(/\.[^.]+$/, ''),
            type: 'raster',
            role: 'jewelry_subject',
            visible: true,
            locked: false,
            opacity: 1,
            blendMode: 'normal',
            transform: {
              x,
              y,
              scaleX: Number(fitScale.toFixed(4)),
              scaleY: Number(fitScale.toFixed(4)),
              rotation: 0,
            },
            imageDataUrl: dataUrl,
            originalImageDataUrl: dataUrl,
            naturalWidth: dims.width,
            naturalHeight: dims.height,
            realWidthMm: 15,
          });
          pushToast('success', `已导入图片图层「${file.name}」`, `${dims.width}×${dims.height} px`);
        }
      } catch (err) {
        pushToast(
          'error',
          '文件导入失败',
          err instanceof Error ? err.message : String(err),
        );
      } finally {
        useStudioStore.getState().setProcessing(false, null);
      }
    },
    [pushToast],
  );

  /* ---------------- Exports (PNG & .psd) ---------------- */
  const handleExportPng = useCallback(async () => {
    const store = useStudioStore.getState();
    store.setProcessing(true, '正在渲染合成高分辨率 PNG...');
    try {
      const dataUrl = await viewportRef.current?.exportFlattenedPng();
      if (!dataUrl) {
        throw new Error('画布渲染引擎尚未就绪，请稍候重试');
      }
      const safeName = store.document.name.replace(/[^\w\u4e00-\u9fa5-]+/g, '_');
      triggerBrowserDownload(dataUrl, `${safeName}.png`);
      pushToast('success', '高分辨率 PNG 导出成功', `${safeName}.png`);
    } catch (err) {
      pushToast(
        'error',
        'PNG 导出失败',
        err instanceof Error ? err.message : String(err),
      );
    } finally {
      useStudioStore.getState().setProcessing(false, null);
    }
  }, [pushToast, viewportRef]);

  const handleExportPsd = useCallback(async () => {
    const store = useStudioStore.getState();
    store.setProcessing(true, '正在打包多层 Adobe .psd 文件...');
    try {
      const safeName = store.document.name.replace(/[^\w\u4e00-\u9fa5-]+/g, '_');
      await downloadDocumentAsPsd(store.document, `${safeName}.psd`);
      pushToast(
        'success',
        '多层 .psd 工程已导出',
        `包含 ${store.document.layers.length} 个分层 · 兼容 Photoshop`,
      );
    } catch (err) {
      pushToast(
        'error',
        'PSD 导出失败',
        err instanceof Error ? err.message : String(err),
      );
    } finally {
      useStudioStore.getState().setProcessing(false, null);
    }
  }, [pushToast]);

  /* ---------------- Vision AI QA Judge (gem-4-hydrogen) ---------------- */
  const runQaJudge = useCallback(
    async (candidateId?: string): Promise<QaJudgeReport | null> => {
      const state = useStudioStore.getState();
      const doc = state.document;
      const subject = resolvePristineJewelryLayer(doc.layers);
      const targetCand =
        (candidateId
          ? doc.stagingCandidates.find((c) => c.id === candidateId)
          : undefined) ??
        (doc.activeCandidateId
          ? doc.stagingCandidates.find((c) => c.id === doc.activeCandidateId)
          : undefined);

      const pristineUrl =
        subject?.originalImageDataUrl ?? subject?.imageDataUrl ?? targetCand?.rawImageUrl;
      const compositeLayer = doc.layers.find((l) => l.role === 'ai_composite' && l.imageDataUrl);
      const candidateUrl =
        targetCand?.imageUrl ?? compositeLayer?.imageDataUrl ?? subject?.imageDataUrl;

      if (!pristineUrl || !candidateUrl) {
        pushToast('warning', '暂无可质检的成品图像');
        return null;
      }

      state.setProcessing(true, 'gem-4-hydrogen 正在执行珠宝结构/色准/光影 AI 质检...');
      try {
        const res = await apiClient.judgeQa({
          pristineJewelryUrl: pristineUrl,
          candidateImageUrl: candidateUrl,
          prompt: targetCand?.prompt,
          metalPreset: doc.triZone.metalPreset,
          colorMetrics: targetCand?.metrics ?? doc.lastColorMetrics ?? undefined,
          model: 'gem-4-hydrogen',
        });

        setLastQaReport(res.report);
        if (targetCand) {
          useStudioStore.getState().updateStagingCandidate(targetCand.id, {
            qaJudge: res.report,
          });
        }
        useStudioStore.getState().recordSpend(res.costCny);

        const avgScore = Math.round(
          (res.report.structureScore + res.report.colorScore + res.report.shadowScore) / 3,
        );
        pushToast(
          res.report.ready ? 'success' : 'warning',
          `AI 质检完成 · 综合 ${avgScore} 分 (${res.report.ready ? '可上架' : '需微调'})`,
          `结构 ${res.report.structureScore} · 色准 ${res.report.colorScore} · 光影 ${res.report.shadowScore}`,
        );
        return res.report;
      } catch (err) {
        pushToast(
          'error',
          'AI 质检调用失败',
          err instanceof Error ? err.message : String(err),
        );
        return null;
      } finally {
        useStudioStore.getState().setProcessing(false, null);
      }
    },
    [pushToast],
  );

  /* ---------------- 3D Normal & Depth Perception Derivation ---------------- */
  const runPerceptionDerivation = useCallback(
    async (layerId?: string) => {
      const state = useStudioStore.getState();
      const doc = state.document;
      const target =
        (layerId ? doc.layers.find((l) => l.id === layerId) : undefined) ??
        (state.selectedLayerId
          ? doc.layers.find((l) => l.id === state.selectedLayerId && l.imageDataUrl)
          : undefined) ??
        resolvePristineJewelryLayer(doc.layers);

      if (!target?.imageDataUrl) {
        pushToast('warning', '请选择包含位图的饰品图层以推导法线与深度');
        return;
      }

      state.setProcessing(true, '正在生成 3D 法线贴图与微距深度感知图...');
      try {
        // Prefer local zero-cost Worker perception maps + optional cloud perception refinement
        let normalMapUrl: string | undefined;
        let depthMapUrl: string | undefined;
        let sourceTag = '本地 Web Worker';

        try {
          const cloudRes = await apiClient.analyzePerception({
            imageDataUrl: target.imageDataUrl,
            alphaMaskUrl: target.alphaMaskUrl,
            generateNormal: true,
            generateDepth: true,
          });
          // Only override with cloud perception maps when live Kabuda gateway is active;
          // in demo/mock mode, fall through to real pixel-aligned local Precision Worker derivation.
          if (cloudRes.mode === 'live' && cloudRes.normalMapUrl && cloudRes.depthMapUrl) {
            normalMapUrl = cloudRes.normalMapUrl;
            depthMapUrl = cloudRes.depthMapUrl;
            sourceTag = `云端 ${cloudRes.model}`;
            useStudioStore.getState().recordSpend(cloudRes.costCny);
          }
        } catch {
          // Fallback seamlessly to local Worker perception derivation
        }

        if (!normalMapUrl || !depthMapUrl) {
          const localRes = await precisionClient.derivePerceptionMapsFromUrl(
            target.imageDataUrl,
            1.4,
          );
          normalMapUrl = localRes.normalMapDataUrl;
          depthMapUrl = localRes.depthMapDataUrl;
          sourceTag = `本地 Worker (${Math.round(localRes.elapsedMs)}ms)`;
        }

        useStudioStore.getState().setLayerPerceptionMaps(target.id, {
          normalMapUrl,
          depthMapUrl,
        });
        useStudioStore.getState().dispatchCommand(
          { type: 'UPDATE_RELIGHT', patch: { enabled: true } },
          'ui',
        );
        pushToast('success', '3D 法线 & 深度贴图已注入 GPU 管线', `来源：${sourceTag}`);
      } catch (err) {
        pushToast(
          'error',
          '3D 感知图生成失败',
          err instanceof Error ? err.message : String(err),
        );
      } finally {
        useStudioStore.getState().setProcessing(false, null);
      }
    },
    [pushToast],
  );

  /* ---------------- Local Zero-Cost Jewelry Cutout ---------------- */
  const runLocalMatting = useCallback(
    async (layerId: string) => {
      const state = useStudioStore.getState();
      const target = state.document.layers.find((l) => l.id === layerId);
      if (!target?.imageDataUrl) {
        pushToast('warning', '该图层不包含位图，无法执行抠图');
        return;
      }

      state.setProcessing(true, '本地 Worker 零成本珠宝抠图与去紫边去色晕中...');
      try {
        const res = await extractJewelryMatteLocally(target.imageDataUrl, {
          bgMode: 'auto',
          featherPx: 1.5,
          decontaminateHalo: true,
        });
        useStudioStore.getState().setLayerImage(target.id, res.cutoutDataUrl, {
          preserveOriginal: true,
        });
        useStudioStore.getState().setLayerPerceptionMaps(target.id, {
          alphaMaskUrl: res.alphaMaskDataUrl,
        });
        pushToast(
          'success',
          `本地 AI 抠图完成 · 零 API 费用`,
          `主体占比 ${(res.foregroundCoverage * 100).toFixed(1)}% · 耗时 ${Math.round(res.elapsedMs)}ms`,
        );
      } catch (err) {
        pushToast(
          'error',
          '本地抠图失败',
          err instanceof Error ? err.message : String(err),
        );
      } finally {
        useStudioStore.getState().setProcessing(false, null);
      }
    },
    [pushToast],
  );

  /* ---------------- Cloud Layer 0 Background Decompose ---------------- */
  const runDecomposeBg = useCallback(
    async (layerId: string) => {
      const state = useStudioStore.getState();
      const target = state.document.layers.find((l) => l.id === layerId);
      if (!target?.imageDataUrl) {
        pushToast('warning', '请选择含位图的图层以拆解背景');
        return;
      }

      state.setProcessing(true, '正在智能拆解前景饰品与纯净影棚底图...');
      try {
        const res = await apiClient.decomposeBg({
          imageDataUrl: target.imageDataUrl,
          preserveShadows: true,
        });
        useStudioStore.getState().recordSpend(res.costCny);
        const doc = useStudioStore.getState().document;

        useStudioStore.getState().addLayer(
          {
            name: `${target.name} · 纯净背景`,
            type: 'raster',
            role: 'background',
            visible: true,
            locked: false,
            opacity: 1,
            blendMode: 'normal',
            transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
            imageDataUrl: res.backgroundImageUrl,
            naturalWidth: doc.width,
            naturalHeight: doc.height,
          },
          0,
        );

        useStudioStore.getState().setLayerImage(target.id, res.subjectImageUrl, {
          preserveOriginal: true,
        });
        useStudioStore.getState().setLayerPerceptionMaps(target.id, {
          alphaMaskUrl: res.alphaMaskUrl,
        });

        pushToast(
          'success',
          '底图拆解完成，已分离前景饰品与影棚背景',
          `模型 ${res.model} · 耗时 ${res.latencySec.toFixed(1)}s`,
        );
      } catch (err) {
        pushToast(
          'error',
          '底图拆解失败',
          err instanceof Error ? err.message : String(err),
        );
      } finally {
        useStudioStore.getState().setProcessing(false, null);
      }
    },
    [pushToast],
  );

  /* ---------------- Editable SVG Luxury Promo Overlay ---------------- */
  const runSvgPromo = useCallback(
    async (payload: SvgPromoRequest) => {
      const state = useStudioStore.getState();
      state.setProcessing(true, '正在生成可编辑奢品 SVG 营销贴片...');
      try {
        const res = await apiClient.generateSvgPromo(payload);
        useStudioStore.getState().recordSpend(res.costCny);
        const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(res.svgContent.trim())}`;
        useStudioStore.getState().addLayer({
          name: `SVG 贴片 · ${res.title || payload.headline.slice(0, 12)}`,
          type: 'svg_overlay',
          role: 'promo_overlay',
          visible: true,
          locked: false,
          opacity: 1,
          blendMode: 'normal',
          transform: {
            x: 56,
            y: 56,
            scaleX: 1,
            scaleY: 1,
            rotation: 0,
          },
          svgContent: res.svgContent,
          imageDataUrl: svgDataUrl,
          naturalWidth: payload.width ?? 420,
          naturalHeight: payload.height ?? 180,
        });
        pushToast('success', '奢品 SVG 贴片已添加至顶层', res.title || payload.headline);
      } catch (err) {
        pushToast(
          'error',
          'SVG 贴片生成失败',
          err instanceof Error ? err.message : String(err),
        );
      } finally {
        useStudioStore.getState().setProcessing(false, null);
      }
    },
    [pushToast],
  );

  /* ---------------- Insert Brand Asset at Calibrated Millimeter Scale ---------------- */
  const insertBrandAssetToCanvas = useCallback(
    async (asset: BrandAsset) => {
      const state = useStudioStore.getState();
      const doc = state.document;
      state.selectBrandAsset(asset.kind, asset.id);

      const srcUrl = asset.refUrls[0] ?? asset.thumbnailUrl;
      const dims = await probeImageDimensions(srcUrl).catch(() => ({
        width: 512,
        height: 512,
      }));

      if (asset.kind === 'model') {
        const coverScale = Math.max(
          doc.width / Math.max(1, dims.width),
          doc.height / Math.max(1, dims.height),
        );
        const placedW = dims.width * coverScale;
        const placedH = dims.height * coverScale;
        useStudioStore.getState().addLayer(
          {
            name: `模特底图 · ${asset.name}`,
            type: 'raster',
            role: 'model_base',
            visible: true,
            locked: false,
            opacity: 1,
            blendMode: 'normal',
            transform: {
              x: Math.round((doc.width - placedW) / 2),
              y: Math.round((doc.height - placedH) / 2),
              scaleX: Number(coverScale.toFixed(4)),
              scaleY: Number(coverScale.toFixed(4)),
              rotation: 0,
            },
            imageDataUrl: srcUrl,
            originalImageDataUrl: srcUrl,
            naturalWidth: dims.width,
            naturalHeight: dims.height,
          },
          1,
        );
        pushToast('success', `已载入固定模特底图`, asset.name);
        return;
      }

      // Compute calibrated pixel width from active Caliper or ROI pxPerMm, falling back to jewelry showcase scale
      let pxPerMm = 18;
      if (doc.caliper && doc.caliper.refMm > 0) {
        const spanPx = Math.hypot(
          doc.caliper.x2 - doc.caliper.x1,
          doc.caliper.y2 - doc.caliper.y1,
        );
        if (spanPx > 8) pxPerMm = spanPx / doc.caliper.refMm;
      } else if (doc.roiBox && doc.roiBox.bodyRefMm > 0) {
        pxPerMm = doc.roiBox.bodyRefPx / Math.max(0.1, doc.roiBox.bodyRefMm);
      }

      const realMm = asset.realWidthMm ?? 14.5;
      const targetPx = Math.min(doc.width * 0.72, Math.max(120, realMm * pxPerMm));
      const scale = targetPx / Math.max(1, dims.width);
      const placedW = dims.width * scale;
      const placedH = dims.height * scale;

      const anchorX = doc.roiBox
        ? Math.round(doc.roiBox.x + (doc.roiBox.width - placedW) / 2)
        : Math.round((doc.width - placedW) / 2);
      const anchorY = doc.roiBox
        ? Math.round(doc.roiBox.y + (doc.roiBox.height - placedH) / 2)
        : Math.round((doc.height - placedH) / 2);

      const newLayerId = useStudioStore.getState().addLayer({
        name: `${asset.name} (${realMm}mm)`,
        type: 'raster',
        role: 'jewelry_subject',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'normal',
        transform: {
          x: anchorX,
          y: anchorY,
          scaleX: Number(scale.toFixed(4)),
          scaleY: Number(scale.toFixed(4)),
          rotation: 0,
        },
        imageDataUrl: srcUrl,
        originalImageDataUrl: srcUrl,
        realWidthMm: realMm,
        naturalWidth: dims.width,
        naturalHeight: dims.height,
      });

      if (asset.metalPreset) {
        useStudioStore.getState().dispatchCommand(
          { type: 'UPDATE_TRIZONE', patch: { metalPreset: asset.metalPreset } },
          'ui',
        );
      }

      if (doc.roiBox) {
        useStudioStore.getState().dispatchCommand(
          {
            type: 'SET_ROI_BOX',
            roiBox: { ...doc.roiBox, jewelryMm: realMm },
          },
          'ui',
        );
      }

      // Silently derive perception maps for newly inserted jewelry asset
      void precisionClient
        .derivePerceptionMapsFromUrl(srcUrl, 1.35)
        .then((maps) => {
          useStudioStore.getState().setLayerPerceptionMaps(newLayerId, {
            normalMapUrl: maps.normalMapDataUrl,
            depthMapUrl: maps.depthMapDataUrl,
          });
        })
        .catch(() => undefined);

      pushToast(
        'success',
        `已按 ${realMm}mm 物理比例置入画布`,
        `${asset.name} · ${Math.round(targetPx)}px (${pxPerMm.toFixed(1)} px/mm)`,
      );
    },
    [pushToast],
  );

  /* ---------------- Promote Candidate & Re-Run Tri-Zone HF+Chroma Lock ---------------- */
  const promoteAndLockCandidate = useCallback(
    async (candidateId: string) => {
      const store = useStudioStore.getState();
      const cand = store.document.stagingCandidates.find((c) => c.id === candidateId);
      if (!cand) return;

      store.dispatchCommand({ type: 'PROMOTE_CANDIDATE', candidateId }, 'ui');
      setCompareCandidateId(null);

      // Re-run Tri-Zone lock on the newly promoted composite so color guard metrics are guaranteed fresh
      const compositeLayer = useStudioStore
        .getState()
        .document.layers.find((l) => l.role === 'ai_composite');
      store.dispatchCommand(
        {
          type: 'TRIGGER_LAB_COLOR_LOCK',
          candidateId,
          targetLayerId: compositeLayer?.id,
        },
        'ui',
      );
    },
    [],
  );

  /* ============================================================================
   * Wave 4.2 — Canva Multi-Page Suite & Persistent Conversational AI Orchestration
   * ============================================================================ */

  const handleExportSinglePagePng = useCallback(
    async (pageIndex: number) => {
      const store = useStudioStore.getState();
      const synced = store.getSyncedSuitePages();
      const targetDoc = synced[pageIndex] ?? store.document;
      store.setProcessing(true, `正在导出第 ${pageIndex + 1} 张高清 PNG...`);
      try {
        let dataUrl = '';
        if (pageIndex === store.activePageIndex && store.canvaViewMode === 'single') {
          dataUrl = (await viewportRef.current?.exportFlattenedPng()) ?? '';
        }
        if (!dataUrl) {
          dataUrl = await renderDocumentToPngDataUrl(targetDoc);
        }
        const safeName = (targetDoc.pageTitle ?? targetDoc.name).replace(
          /[^\w\u4e00-\u9fa5-]+/g,
          '_',
        );
        triggerBrowserDownload(dataUrl, `${safeName}.png`);
        pushToast('success', `已导出第 ${pageIndex + 1} 张 PNG`, `${safeName}.png`);
      } catch (err) {
        pushToast(
          'error',
          '单页 PNG 导出失败',
          err instanceof Error ? err.message : String(err),
        );
      } finally {
        useStudioStore.getState().setProcessing(false, null);
      }
    },
    [pushToast, viewportRef],
  );

  const handleExportAllSuitePngs = useCallback(async (cleanNoText = false) => {
    const store = useStudioStore.getState();
    const pages = store.getSyncedSuitePages();
    if (pages.length === 0) return;

    store.setProcessing(true, `正在批量渲染整套 ${pages.length} 张原画分辨率 PNG...`);
    try {
      const projectPrefix = (
        store.productBrief?.productName ?? store.document.name
      )
        .replace(/[^\w\u4e00-\u9fa5-]+/g, '_')
        .slice(0, 24);

      for (let i = 0; i < pages.length; i++) {
        const page = pages[i]!;
        store.setProcessing(
          true,
          `正在渲染导出 (${i + 1}/${pages.length})：${page.pageTitle ?? page.name}...`,
        );
        const pngUrl = await renderDocumentToPngDataUrl(page, {
          skipTextLayers: cleanNoText,
        });
        const roleTag = (
          page.pageTitle ??
          `${String(i + 1).padStart(2, '0')}_套图`
        ).replace(/[^\w\u4e00-\u9fa5-]+/g, '_');
        const suffix = cleanNoText ? '_无字原片' : '';
        triggerBrowserDownload(pngUrl, `${projectPrefix}_${roleTag}${suffix}.png`);
        await new Promise((r) => window.setTimeout(r, 150));
      }

      pushToast(
        'success',
        cleanNoText
          ? `已打包下载全部 ${pages.length} 张纯净无字底图`
          : `已打包下载全部 ${pages.length} 张高清套图`,
        `分辨率 ${pages[0]?.width}×${pages[0]?.height}`,
      );
    } catch (err) {
      pushToast(
        'error',
        '批量套图导出失败',
        err instanceof Error ? err.message : String(err),
      );
    } finally {
      useStudioStore.getState().setProcessing(false, null);
    }
  }, [pushToast]);

  const handleApplyVisualStyle = useCallback(
    (styleId: VisualStyleId, applyAllPages: boolean) => {
      const store = useStudioStore.getState();
      const spec = VISUAL_STYLE_SPECS[styleId];
      if (!spec) return;

      if (store.productBrief) {
        store.patchProductBrief({ styleId });
      }

      const platform: EcommercePlatform =
        store.productBrief?.platform ??
        (store.document.height > store.document.width ? 'xiaohongshu_3_4' : 'taobao_1_1');
      const category = store.productBrief?.category ?? 'ring';
      const pal = getStylePalette(styleId, platform);
      const relightPreset = RELIGHT_PRESETS[spec.relightPreset] ?? RELIGHT_PRESETS.studio_softbox;

      const restyleDoc = (docToStyle: typeof store.document) => {
        const role = docToStyle.suiteRole ?? 'hero_cover';
        const nextBackdrop = synthesizeLuxurySuiteBackdropSvg({
          role,
          styleId,
          platform,
          category,
          width: docToStyle.width,
          height: docToStyle.height,
        });

        return {
          ...docToStyle,
          relight: {
            ...docToStyle.relight,
            enabled: true,
            ...relightPreset,
          },
          layers: docToStyle.layers.map((layer, idx) => {
            if (layer.role === 'background' && layer.type === 'raster') {
              return {
                ...layer,
                name: `${spec.labelZh} · 影棚底图`,
                imageDataUrl: nextBackdrop,
                naturalWidth: docToStyle.width,
                naturalHeight: docToStyle.height,
              };
            }
            if (layer.type === 'vector_text' && layer.textData) {
              const hasPill = Boolean(layer.textData.backgroundColor);
              return {
                ...layer,
                textData: {
                  ...layer.textData,
                  color: hasPill
                    ? pal.pillText
                    : idx <= 2
                      ? pal.textPrimary
                      : pal.textSecondary,
                  backgroundColor: hasPill ? pal.pillBg : undefined,
                },
              };
            }
            return layer;
          }),
        };
      };

      if (applyAllPages) {
        const synced = store.getSyncedSuitePages();
        const updated = synced.map((p) => restyleDoc(p));
        store.replaceSuitePages(updated, store.activePageIndex);
        pushToast(
          'success',
          `整套 ${updated.length} 张已切换为「${spec.labelZh}」`,
          '光影预设、背景氛围与字色已全套同步',
        );
      } else {
        store.updateSuitePageAt(store.activePageIndex, (cur) => restyleDoc(cur));
        pushToast('success', `当前页已应用「${spec.labelZh}」`, spec.subtitleZh);
      }
    },
    [pushToast],
  );

  const handleResizePlatform = useCallback(
    (platform: EcommercePlatform) => {
      const store = useStudioStore.getState();
      const spec = ECOMMERCE_PLATFORM_SPECS[platform];
      if (!spec) return;

      if (store.productBrief) {
        store.patchProductBrief({ platform });
      }

      store.dispatchCommand(
        {
          type: 'RESIZE_DOCUMENT',
          width: spec.width,
          height: spec.height,
          rescaleLayers: true,
        },
        'ui',
      );

      // Re-synthesize crisp native-ratio backdrop if background is a studio raster
      const styleId = store.productBrief?.styleId ?? 'obsidian_luxury';
      const category = store.productBrief?.category ?? 'ring';
      const curDoc = useStudioStore.getState().document;
      const bgLayer = curDoc.layers.find((l) => l.role === 'background');
      if (bgLayer && bgLayer.imageDataUrl?.startsWith('data:image/svg+xml')) {
        const nextBg = synthesizeLuxurySuiteBackdropSvg({
          role: curDoc.suiteRole ?? 'hero_cover',
          styleId,
          platform,
          category,
          width: spec.width,
          height: spec.height,
        });
        useStudioStore.getState().updateLayer(bgLayer.id, {
          imageDataUrl: nextBg,
          naturalWidth: spec.width,
          naturalHeight: spec.height,
          transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
        });
      }

      pushToast(
        'info',
        `画幅已切换为 ${spec.shortLabelZh}`,
        `${spec.width}×${spec.height} (${spec.ratioLabel})`,
      );
    },
    [pushToast],
  );

  const handleRegeneratePageBackdrop = useCallback(async () => {
    const store = useStudioStore.getState();
    const curDoc = store.document;
    const bgLayer = curDoc.layers.find((l) => l.role === 'background');
    const styleCycle: VisualStyleId[] = [
      'obsidian_luxury',
      'cartier_warm',
      'natural_morning',
      'oriental_jade',
    ];
    const currentStyle = store.productBrief?.styleId ?? 'obsidian_luxury';
    const nextStyle =
      styleCycle[(styleCycle.indexOf(currentStyle) + 1) % styleCycle.length] ??
      'obsidian_luxury';

    store.setProcessing(true, '正在重绘当前页高奢影棚背景（保持商品与文字零变动）...');
    try {
      const isLive = store.kabudaBalance.configured && store.kabudaBalance.mode === 'live';
      if (isLive && bgLayer) {
        const roleSpec = getSuiteRoleSpec(curDoc.suiteRole ?? 'hero_cover');
        const styleSpec = VISUAL_STYLE_SPECS[currentStyle];
        const ratio =
          curDoc.height > curDoc.width * 1.5
            ? '9:16'
            : curDoc.height > curDoc.width
              ? '3:4'
              : '1:1';
        const res = await apiClient.generateScene({
          prompt: `${styleSpec.promptDirective}, ${roleSpec.descriptionZh}, clean empty center stage for jewelry composite, no text`,
          model: store.selectedImageModel,
          aspectRatio: ratio,
          resolution: '1K',
        });
        const imgUrl = res.images[0]?.imageUrl;
        if (imgUrl) {
          useStudioStore.getState().updateLayer(bgLayer.id, {
            imageDataUrl: imgUrl,
            naturalWidth: curDoc.width,
            naturalHeight: curDoc.height,
            transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
          });
          useStudioStore.getState().recordSpend(res.costCny);
          pushToast('success', '已重绘当前页影棚背景', `商品主体与文字层保持原位`);
          return;
        }
      }

      handleApplyVisualStyle(nextStyle, false);
    } catch {
      handleApplyVisualStyle(nextStyle, false);
    } finally {
      useStudioStore.getState().setProcessing(false, null);
    }
  }, [handleApplyVisualStyle, pushToast]);

  const handleAnalyzeUploadedProduct = useCallback(
    async (source: File | File[] | BuiltinSampleJewelryItem) => {
      const fileList: File[] = Array.isArray(source)
        ? source
        : 'arrayBuffer' in source
          ? [source]
          : [];
      const isSample = fileList.length === 0;
      const sampleSource = source as BuiltinSampleJewelryItem;

      // Hard dedupe guard: prevents duplicate OS/DOM drop events from ever analyzing the same file twice!
      if (!isSample && fileList.length > 0) {
        const sig = fileList.map((f) => `${f.name}:${f.size}:${f.lastModified}`).join('|');
        const now = Date.now();
        if (
          lastProductUploadSigRef.current.sig === sig &&
          now - lastProductUploadSigRef.current.at < 2500
        ) {
          return;
        }
        lastProductUploadSigRef.current = { sig, at: now };
      }

      const { signal: analyzeSignal, epoch: analyzeEpoch } = beginCancellableTask();

      // Auto-fork into a brand-new saved project if the user already generated a suite,
      // so uploading a 2nd product NEVER wipes their previous product's suite!
      if (useStudioStore.getState().suitePages.length > 0) {
        await flushActiveProjectToVault();
        const forkedId = makeProjectId();
        activeProjectIdRef.current = forkedId;
        activeProjectCreatedAtRef.current = Date.now();
        setActiveProjectId(forkedId);
        setLastActiveProjectId(forkedId);
        setSplitSession(null);
        setSingleEditMode('text');
        useStudioStore.getState().loadProjectSnapshot({
          suitePages: [],
          activePageIndex: 0,
          productBrief: null,
          chatMessages: [],
          canvaViewMode: 'suite_grid',
        });
      }

      const store = useStudioStore.getState();
      store.setAgentChatOpen(true);

      const primaryFile = fileList[0];
      const rawBaseName = primaryFile ? primaryFile.name.replace(/\.[^.]+$/, '').trim() : '';
      const isUglyHashName =
        !rawBaseName ||
        /^[0-9a-f_-]{16,}$/i.test(rawBaseName) ||
        /^(?:ast_|media_|img_|image_|wx_camera_|mmexport|screenshot)/i.test(rawBaseName);
      const friendlyName = isUglyHashName ? '商品实拍图' : rawBaseName.slice(0, 24);
      const displayLabel = isSample
        ? sampleSource.titleZh
        : fileList.length > 1
          ? `${friendlyName}（共 ${fileList.length} 张）`
          : friendlyName;

      const uploadMsgId = store.appendChatMessage({
        role: 'user',
        kind: 'plain',
        content: isSample
          ? `用「${displayLabel}」样图识别并规划电商套图`
          : fileList.length > 1
            ? `已上传 ${fileList.length} 张商品实拍图`
            : isUglyHashName
              ? '已上传商品实拍图'
              : `已上传商品实拍（${displayLabel}）`,
      });

      store.setProcessing(true, `正在解析「${displayLabel}」材质工艺与多角度结构特征...`);
      try {
        let rawSquareUrl = '';
        let cutoutDataUrl = '';
        let referenceImageUrls: string[] | undefined;
        let alphaMaskDataUrl: string | undefined;
        let normalMapDataUrl: string | undefined;
        let depthMapDataUrl: string | undefined;

        if (isSample) {
          const assets = sampleSource.getAssets();
          rawSquareUrl = assets.imageDataUrl;
          cutoutDataUrl = assets.imageDataUrl;
          alphaMaskDataUrl = assets.alphaMaskUrl;
          normalMapDataUrl = assets.normalMapUrl;
          depthMapDataUrl = assets.depthMapUrl;
        } else {
          const limitedFiles = fileList.slice(0, 6);
          const rawUrls = await Promise.all(
            limitedFiles.map(async (f) => {
              const raw = await readFileAsDataUrl(f);
              const lowerName = f.name.toLowerCase();
              const isHeic =
                lowerName.endsWith('.heic') ||
                lowerName.endsWith('.heif') ||
                f.type.includes('heic') ||
                f.type.includes('heif');
              if (isHeic) {
                const converted = await apiClient.normalizeUploadedFile({
                  dataUrl: raw,
                  fileName: f.name,
                });
                return converted.imageDataUrl;
              }
              try {
                await probeImageDimensions(raw);
                return raw;
              } catch {
                const converted = await apiClient.normalizeUploadedFile({
                  dataUrl: raw,
                  fileName: f.name,
                });
                return converted.imageDataUrl;
              }
            }),
          );
          // Keep 100% full-resolution uncompressed originals (`rawUrls`, already persisted on local disk)
          // for AI image generation so zero leather grain / zipper / jewelry micro-details are ever lost!
          // Only square-normalize the first photo for the local 2D preview canvas (`cutoutDataUrl`).
          const primarySquareUrl = await persistImageToLocalDiskCache(
            await normalizeUploadedImageToSquareDataUrl(rawUrls[0]!),
          );
          referenceImageUrls = rawUrls;
          rawSquareUrl = rawUrls[0]!;
          cutoutDataUrl = primarySquareUrl;

          useStudioStore.getState().updateChatMessage(uploadMsgId, {
            attachmentThumbs: rawUrls.slice(0, 4),
          });

          // Immediately anchor uploaded full-res product photos into productBrief BEFORE async VLM analysis
          // so if the user sends a chat prompt mid-analysis (aborting analyzeSignal), the photos
          // are NEVER lost or forgotten by the Free Agent!
          const curBeforeAnalyze = useStudioStore.getState().productBrief;
          if (curBeforeAnalyze) {
            useStudioStore.getState().patchProductBrief({
              sourceImageUrl: rawSquareUrl,
              productCutoutUrl: cutoutDataUrl,
              referenceImageUrls: rawUrls,
            });
          } else {
            useStudioStore.getState().setProductBrief({
              ...createDefaultProductBrief(),
              productName: '待识别商品',
              sourceImageUrl: rawSquareUrl,
              productCutoutUrl: cutoutDataUrl,
              referenceImageUrls: rawUrls,
              brandDna: activeBrandDnaRef.current ?? undefined,
            });
          }

          void archiveMediaAssetsToVault(
            rawUrls.map((url, idx) => ({
              kind: 'uploaded_product' as const,
              title: `${limitedFiles[idx]?.name.replace(/\.[^.]+$/, '') || '商品实拍'} #${idx + 1}`,
              imageUrl: url,
              projectId: activeProjectIdRef.current,
            })),
          ).then(() => refreshVaultLists());
        }

        let brief: ProductAnalysisBrief;
        let directorSummary = '';
        let quickReplies: string[] | undefined;

        try {
          const lockedDna = activeBrandDnaRef.current ?? undefined;
          const res = await apiClient.analyzeProductImage(
            {
              imageDataUrl: rawSquareUrl,
              referenceImageUrls,
              ...(isSample
                ? {
                    cutoutDataUrl,
                    alphaMaskDataUrl,
                    normalMapDataUrl,
                    depthMapDataUrl,
                  }
                : {}),
              preferredPlatform:
                lockedDna?.defaultPlatform ?? store.productBrief?.platform ?? 'xiaohongshu_3_4',
              preferredStyleId: isSample
                ? sampleSource.defaultStyleId
                : (store.productBrief?.styleId ?? 'natural_morning'),
              hintText: isSample
                ? `${sampleSource.titleZh} ${sampleSource.subtitleZh} ${sampleSource.metalLabel}`
                : fileList.map((f) => f.name).join(', '),
              brandDna: lockedDna,
              targetLanguage:
                store.productBrief?.targetLanguage ??
                lockedDna?.defaultLanguage ??
                studioMemory?.storeProfile?.defaultLanguage ??
                'zh',
              model: useStudioStore.getState().selectedAgentModel,
              thinkingLevel: useStudioStore.getState().selectedThinkingLevel,
            },
            { signal: analyzeSignal },
          );
          if (analyzeSignal.aborted) return;
          brief = {
            ...(isSample ? sampleSource.briefPreset : res.brief),
            ...res.brief,
            ...(isSample
              ? {
                  productName: sampleSource.briefPreset.productName,
                  category: sampleSource.briefPreset.category,
                  detectedMetal: sampleSource.briefPreset.detectedMetal,
                  metalLabel: sampleSource.briefPreset.metalLabel,
                  gemstoneSummary: sampleSource.briefPreset.gemstoneSummary,
                  estimatedSizeMm: sampleSource.briefPreset.estimatedSizeMm,
                  craftHighlights: sampleSource.briefPreset.craftHighlights,
                  suggestedHeadline: sampleSource.briefPreset.suggestedHeadline,
                  suggestedSubhead: sampleSource.briefPreset.suggestedSubhead,
                  suggestedPrice: sampleSource.briefPreset.suggestedPrice,
                  suggestedSellingPoints: sampleSource.briefPreset.suggestedSellingPoints,
                  styleId: sampleSource.defaultStyleId,
                }
              : {}),
            platform:
              lockedDna?.defaultPlatform ??
              res.brief.platform ??
              store.productBrief?.platform ??
              'xiaohongshu_3_4',
            selectedRoles:
              lockedDna?.defaultShotRoles && lockedDna.defaultShotRoles.length > 0
                ? [...lockedDna.defaultShotRoles]
                : res.brief.selectedRoles?.length > 0
                  ? res.brief.selectedRoles
                  : [...DEFAULT_SUITE_ROLES],
            targetLanguage:
              lockedDna?.defaultLanguage ??
              store.productBrief?.targetLanguage ??
              res.brief.targetLanguage ??
              'zh',
            lightingPreset:
              lockedDna?.defaultLightingPreset ??
              lightingPreset,
            includeOverlayText: lockedDna?.defaultIncludeOverlayText ?? false,
            productCutoutUrl: cutoutDataUrl,
            sourceImageUrl: rawSquareUrl,
            referenceImageUrls: res.brief.referenceImageUrls ?? referenceImageUrls,
            visualIdentityAnchor: res.brief.visualIdentityAnchor,
            brandDna: lockedDna ?? res.brief.brandDna,
            styleReferenceImageUrl:
              stagedUnderlayUrlRef.current ??
              lockedDna?.styleReferenceUrl ??
              store.productBrief?.styleReferenceImageUrl ??
              res.brief.styleReferenceImageUrl,
            productNormalUrl: normalMapDataUrl,
            productDepthUrl: depthMapDataUrl,
            productAlphaMaskUrl: alphaMaskDataUrl,
          };
          directorSummary = res.directorSummary;
          quickReplies = res.quickReplies;
          useStudioStore.getState().recordSpend(res.costCny);
        } catch (analyzeErr) {
          if (analyzeSignal.aborted || isAbortError(analyzeErr)) return;
          const lockedDna = activeBrandDnaRef.current ?? undefined;
          const errText = analyzeErr instanceof Error ? analyzeErr.message : String(analyzeErr);
          if (isSample) {
            brief = {
              ...sampleSource.briefPreset,
              selectedRoles: [...DEFAULT_SUITE_ROLES],
              productCutoutUrl: cutoutDataUrl,
              sourceImageUrl: rawSquareUrl,
              referenceImageUrls,
              productNormalUrl: normalMapDataUrl,
              productDepthUrl: depthMapDataUrl,
              productAlphaMaskUrl: alphaMaskDataUrl,
            };
            directorSummary = `已加载样图 **${brief.productName}**，请确认下方风格与张数后点击一键生成套图。`;
            quickReplies = ['开始生成套图', '切换为纯净无字模式'];
          } else {
            // NEVER fabricate a fake "18K 黄金钻戒" when real product recognition fails!
            const neutralName =
              friendlyName && friendlyName !== '商品实拍图' ? friendlyName : '待确认商品';
            brief = {
              ...createDefaultProductBrief(),
              productName: neutralName,
              industryLabel: '待确认品类',
              metalLabel: '以实拍原图材质为准',
              gemstoneSummary: '以实拍原图结构为准',
              craftHighlights: [],
              suggestedHeadline: neutralName,
              suggestedSubhead: '请直接告诉我品名与核心卖点，或点重新识别',
              suggestedPrice: '',
              suggestedSellingPoints: [],
              platform: lockedDna?.defaultPlatform ?? 'xiaohongshu_3_4',
              selectedRoles:
                lockedDna?.defaultShotRoles && lockedDna.defaultShotRoles.length > 0
                  ? [...lockedDna.defaultShotRoles]
                  : [...DEFAULT_SUITE_ROLES],
              includeOverlayText: lockedDna?.defaultIncludeOverlayText ?? false,
              brandDna: lockedDna,
              productCutoutUrl: cutoutDataUrl,
              sourceImageUrl: rawSquareUrl,
              referenceImageUrls,
              productNormalUrl: normalMapDataUrl,
              productDepthUrl: depthMapDataUrl,
              productAlphaMaskUrl: alphaMaskDataUrl,
            };
            directorSummary = `你的 ${referenceImageUrls?.length ?? 1} 张商品实拍图已安全保存在本地，但刚刚识图线路暂时波动（${errText.slice(0, 80)}），**我没有替你瞎猜品类**。你可以直接回复「重新识别商品」，或者一句话告诉我这是什么品（例如：黑色真皮波士顿包），我马上接着按品牌 DNA 规划出图！`;
            quickReplies = ['重新识别这批商品图', '直接按原图和锁定品牌 DNA 开始拍主图'];
          }
        }

        // Update active canvas jewelry subject preview immediately
        const cutoutDims = await probeImageDimensions(cutoutDataUrl).catch(() => ({
          width: 512,
          height: 512,
        }));
        const curDoc = useStudioStore.getState().document;
        const subj = curDoc.layers.find((l) => l.role === 'jewelry_subject');
        if (subj) {
          const targetPx = Math.round(Math.min(curDoc.width, curDoc.height) * 0.52);
          const nextScale = Number(
            (targetPx / Math.max(1, cutoutDims.width)).toFixed(4),
          );
          useStudioStore.getState().updateLayer(subj.id, {
            name: `${brief.productName} (主体)`,
            imageDataUrl: cutoutDataUrl,
            originalImageDataUrl: rawSquareUrl,
            normalMapUrl: normalMapDataUrl,
            depthMapUrl: depthMapDataUrl,
            alphaMaskUrl: alphaMaskDataUrl,
            realWidthMm: brief.estimatedSizeMm,
            naturalWidth: cutoutDims.width,
            naturalHeight: cutoutDims.height,
            transform: {
              x: Math.round((curDoc.width - cutoutDims.width * nextScale) / 2),
              y: Math.round((curDoc.height - cutoutDims.height * nextScale) / 2),
              scaleX: nextScale,
              scaleY: nextScale,
              rotation: 0,
            },
          });
          useStudioStore.getState().dispatchCommand(
            { type: 'UPDATE_TRIZONE', patch: { metalPreset: brief.detectedMetal } },
            'system',
          );
        }

        useStudioStore.getState().setProductBrief(brief);
        useStudioStore.getState().appendChatMessage({
          role: 'assistant',
          kind: 'analysis_form',
          content:
            directorSummary ||
            `已完成 **${brief.productName}** 的材质与工艺识别，请确认套图需求：`,
          quickReplies: quickReplies ?? [
            '开始生成套图',
            '换成卡地亚暖金风重新生成整套图',
            '把价格改成 ¥1,680',
          ],
        });

        pushToast(
          'success',
          `AI 商品识别完成：${brief.productName}`,
          `${brief.industryLabel ?? brief.metalLabel} · 请在右侧确认需求生成套图`,
        );
      } catch (err) {
        if (analyzeSignal.aborted || isAbortError(err)) return;
        pushToast(
          'error',
          '商品图片分析失败',
          err instanceof Error ? err.message : String(err),
        );
      } finally {
        if (analyzeEpoch === taskEpochRef.current) {
          useStudioStore.getState().setProcessing(false, null);
        }
      }
    },
    [beginCancellableTask, flushActiveProjectToVault, pushToast, refreshVaultLists],
  );

  const handleSaveBrandDnaDefaultRoles = useCallback(
    (roles: SuiteRole[]) => {
      const cur = activeBrandDnaRef.current;
      if (!cur || roles.length === 0) return;
      const updated: BrandDnaProfile = {
        ...cur,
        defaultShotRoles: [...roles],
      };
      setActiveBrandDna(updated);
      activeBrandDnaRef.current = updated;
      if (updated.isCustomExtracted) {
        setCustomBrandDnas((prev) => {
          const next = prev.map((d) => (d.id === updated.id ? updated : d));
          saveCustomBrandDnas(next);
          return next;
        });
      }
      void apiClient.updateStoreProfile({ defaultBrandDna: updated }).catch(() => {});
      pushToast(
        'success',
        `已保存为「${updated.brandName}」默认套图标准`,
        `以后发新商品自动默认生成这 ${roles.length} 张镜头`,
      );
    },
    [pushToast],
  );

  const handleGenerateFullSuite = useCallback(
    async (overrideBrief?: ProductAnalysisBrief): Promise<boolean> => {
      const store = useStudioStore.getState();
      const baseBrief =
        overrideBrief ?? store.productBrief ?? createDefaultProductBrief();
      let brief: ProductAnalysisBrief = {
        ...baseBrief,
        // Always prioritize the user's currently locked Brand DNA (e.g. 建筑琥珀) over stale project brief DNA
        brandDna: activeBrandDnaRef.current ?? baseBrief.brandDna ?? undefined,
        styleReferenceImageUrl:
          baseBrief.styleReferenceImageUrl ??
          stagedUnderlayUrlRef.current ??
          undefined,
      };
      store.setProductBrief(brief);

      const roles =
        brief.selectedRoles.length > 0
          ? brief.selectedRoles
          : [...DEFAULT_SUITE_ROLES];

      const initialProgress: SuiteProgressItem[] = roles.map((role, idx) => ({
        role,
        title:
          brief.recommendedRoleSpecs?.[role]?.titleZh ??
          getSuiteRoleSpec(role).titleZh ??
          `0${idx + 1} 套图页`,
        status: 'running',
        pageIndex: idx,
      }));

      const { signal, epoch } = beginCancellableTask();
      store.setAgentChatOpen(true);
      store.setSuiteGenerating(true);
      store.setProcessing(
        true,
        `正在为「${brief.productName}」并发生成已选 ${roles.length} 张纯净电商图...`,
      );

      const progressMsgId = store.appendChatMessage({
        role: 'assistant',
        kind: 'suite_progress',
        content: `平台：${ECOMMERCE_PLATFORM_SPECS[brief.platform].shortLabelZh} · 风格：${VISUAL_STYLE_SPECS[brief.styleId].labelZh}${brief.brandDna ? ` · 默认 DNA：${brief.brandDna.brandName}` : ''}`,
        progressItems: initialProgress,
      });

      try {
        const cutoutDims = await probeImageDimensions(brief.productCutoutUrl).catch(
          () => ({ width: 512, height: 512 }),
        );
        let backdropItems = buildClientSuiteBackdropItems(
          brief,
          roles,
          cutoutDims.width,
        );

        try {
          const res = await apiClient.generateSuiteBackdrops(
            {
              brief,
              roles,
              model: store.selectedImageModel,
              resolution: store.selectedImageResolution,
            },
            { signal },
          );
          if (res.localizedBriefPatch) {
            brief = { ...brief, ...res.localizedBriefPatch };
            useStudioStore.getState().patchProductBrief(res.localizedBriefPatch);
          }
          if (res.pages && res.pages.length > 0) {
            backdropItems = res.pages.map((serverItem, idx) => {
              const fallbackItem = backdropItems[idx];
              return {
                ...serverItem,
                backdropImageUrl:
                  serverItem.backdropImageUrl ||
                  fallbackItem?.backdropImageUrl ||
                  synthesizeLuxurySuiteBackdropSvg({
                    role: serverItem.role,
                    styleId: brief.styleId,
                    platform: brief.platform,
                    category: brief.category,
                    width: serverItem.width,
                    height: serverItem.height,
                  }),
              };
            });
            useStudioStore.getState().recordSpend(res.costCny);
            void refreshGatewayStatus(true);
          }
        } catch (suiteErr) {
          if (signal.aborted || isAbortError(suiteErr)) {
            useStudioStore.getState().updateChatMessage(progressMsgId, {
              content: '已手动终止套图生成',
              progressItems: initialProgress.map((item) => ({
                ...item,
                status: 'failed',
              })),
            });
            return false;
          }
          console.error('[generateSuiteBackdrops] failed:', suiteErr);
          const errMsg = suiteErr instanceof Error ? suiteErr.message : String(suiteErr);
          // When authenticated in live mode, report honest failure instead of faking completed placeholders
          if (authSession?.loggedIn) {
            useStudioStore.getState().updateChatMessage(progressMsgId, {
              content: `出图中断：${errMsg}`,
              progressItems: initialProgress.map((item) => ({
                ...item,
                status: 'failed',
              })),
            });
            pushToast('error', '云端出图连接中断', errMsg);
            return false;
          }
          pushToast(
            'warning',
            '云端并发出图遇到异常，已暂用本地预览底图',
            errMsg,
          );
        }

        const hasRealRefs = Boolean(
          brief.referenceImageUrls?.some((u) => !u.startsWith('data:image/svg+xml')),
        );
        const builtDocs = backdropItems.map((item, idx) => {
          const d = assembleSuiteDocumentFromBackdropItem(item, brief, idx, cutoutDims);
          if (hasRealRefs) {
            d.consistencyCheck = {
              checking: true,
              score: 100,
              passed: true,
              summaryZh: 'AI 正在核验产品一致性...',
            };
          }
          return d;
        });

        useStudioStore.getState().replaceSuitePages(builtDocs, 0);
        studioHistory.clear();
        useStudioStore.getState().setCanvaViewMode('suite_grid');

        // Persist all 5 generated suite photos immediately into IndexedDB Asset Library & Project Vault!
        void archiveMediaAssetsToVault(
          builtDocs.map((doc, idx) => {
            const photoUrl =
              doc.layers.find((l) => l.type === 'raster' && l.imageDataUrl)
                ?.imageDataUrl ?? '';
            return {
              kind: 'generated_suite' as const,
              title: `${brief.productName} · ${doc.pageTitle ?? `第${idx + 1}张`}`,
              imageUrl: photoUrl,
              projectId: activeProjectIdRef.current,
              projectTitle: brief.productName,
            };
          }),
        ).then(() => flushActiveProjectToVault());

        useStudioStore.getState().updateChatMessage(progressMsgId, {
          progressItems: initialProgress.map((item) => ({
            ...item,
            status: 'done',
          })),
        });

        useStudioStore.getState().appendChatMessage({
          role: 'assistant',
          kind: 'plain',
          content: `🎉 已为您生成整套 **${builtDocs.length} 张 ${brief.productName}** 电商视觉图，并自动启动 **AI 产品一致性核验**！\n\n- 某张不满意：直接点卡片 **「重拍这张」**\n- 觉得产品太大/太小：点 **「改字 / 调大小」→「📐 拆出商品调大小」**\n- 局部细节不对：点 **「🖌️ 圈出不对的地方重画」**`,
          quickReplies: [
            '一键生成 HTML 详情页',
            '第3张拆出来我手动调小一点',
            '这张图片不行，重拍这张',
            '局部细节不对，我要圈选重画',
          ],
        });

        pushToast(
          'success',
          `整套 ${builtDocs.length} 张电商图已生成`,
          hasRealRefs ? 'AI 正在后台逐张比对原图核验产品一致性...' : '可点击任意卡片微调',
        );

        // Kick off non-blocking automatic VLM Product Consistency Inspection (concurrency=2 + 1024px JPEG compression)
        if (hasRealRefs && brief.referenceImageUrls) {
          const refs = brief.referenceImageUrls;
          const indices = builtDocs.map((_, i) => i);
          let qaCursor = 0;
          const runQaWorker = async () => {
            while (qaCursor < indices.length) {
              const pIdx = indices[qaCursor++]!;
              const pageDoc = builtDocs[pIdx];
              const baseRaster = pageDoc?.layers.find((l) => l.type === 'raster' && l.imageDataUrl);
              if (!pageDoc || !baseRaster?.imageDataUrl) continue;
              try {
                const compactCandidate = await compressDataUrlForQa(baseRaster.imageDataUrl, 1024);
                const qaRes = await apiClient.checkProductConsistency({
                  candidateImageUrl: compactCandidate,
                  referenceImageUrls: refs,
                  productName: brief.productName,
                  visualIdentityAnchor: brief.visualIdentityAnchor,
                  role: pageDoc.suiteRole,
                  model: useStudioStore.getState().selectedAgentModel,
                });
                useStudioStore.getState().updateSuitePageAt(pIdx, (cur) => ({
                  ...cur,
                  consistencyCheck: qaRes.result,
                }));
              } catch {
                useStudioStore.getState().updateSuitePageAt(pIdx, (cur) => ({
                  ...cur,
                  consistencyCheck: undefined,
                }));
              }
            }
          };
          void Promise.all([runQaWorker(), runQaWorker()]);
        }
        return true;
      } catch (err) {
        if (signal.aborted || isAbortError(err)) {
          useStudioStore.getState().updateChatMessage(progressMsgId, {
            content: '已手动终止套图生成',
            progressItems: initialProgress.map((item) => ({
              ...item,
              status: 'failed',
            })),
          });
          return false;
        }
        const errMsg = err instanceof Error ? err.message : String(err);
        useStudioStore.getState().updateChatMessage(progressMsgId, {
          content: `套图生成中断：${errMsg}`,
          progressItems: initialProgress.map((item) => ({
            ...item,
            status: 'failed',
          })),
        });
        pushToast('error', '套图生成失败', errMsg);
        return false;
      } finally {
        if (epoch === taskEpochRef.current) {
          useStudioStore.getState().setSuiteGenerating(false);
          useStudioStore.getState().setProcessing(false, null);
        }
      }
    },
    [authSession?.loggedIn, beginCancellableTask, flushActiveProjectToVault, pushToast, refreshGatewayStatus],
  );

  const handleRemoveSuitePageAndRole = useCallback(
    (pageIndex: number) => {
      const store = useStudioStore.getState();
      const pages = store.getSyncedSuitePages();
      if (pages.length <= 1) {
        pushToast('info', '至少保留 1 张商品图', '可直接重拍或替换该图');
        return;
      }
      const removed = pages[pageIndex];
      store.deleteSuitePage(pageIndex);
      if (removed?.suiteRole && store.productBrief) {
        const nextRoles = store.productBrief.selectedRoles.filter(
          (r) => r !== removed.suiteRole,
        );
        if (nextRoles.length > 0) {
          store.patchProductBrief({ selectedRoles: nextRoles });
        }
      }
      void flushActiveProjectToVault();
      pushToast(
        'success',
        `已移出「${removed?.pageTitle ?? `第 ${pageIndex + 1} 张`}」`,
        '后续重新生成也不会再自动出这张，随时可在顶部点 + 补拍回来',
      );
    },
    [flushActiveProjectToVault, pushToast],
  );

  const handleAddAndShootSingleRole = useCallback(
    async (role: SuiteRole) => {
      const store = useStudioStore.getState();
      const baseBrief = store.productBrief;
      if (!baseBrief) {
        pushToast('warning', '请先上传商品实拍图', '识别商品后再按需补拍单张套图');
        return;
      }
      const presetOrdered = ALL_PRESET_SUITE_ROLES.filter(
        (r) => baseBrief.selectedRoles.includes(r) || r === role,
      );
      const customRoles = baseBrief.selectedRoles.filter(
        (r) => !ALL_PRESET_SUITE_ROLES.includes(r as (typeof ALL_PRESET_SUITE_ROLES)[number]),
      );
      const nextSelectedRoles: SuiteRole[] = [...presetOrdered, ...customRoles];
      if (!nextSelectedRoles.includes(role)) nextSelectedRoles.push(role);
      const brief: ProductAnalysisBrief = {
        ...baseBrief,
        selectedRoles: nextSelectedRoles,
        brandDna: activeBrandDnaRef.current ?? baseBrief.brandDna ?? undefined,
      };
      store.setProductBrief(brief);

      const roleTitle =
        brief.recommendedRoleSpecs?.[role]?.titleZh ??
        getSuiteRoleSpec(role).titleZh ??
        '扩展套图';

      store.setProcessing(true, `正在单独补拍「${roleTitle}」...`);
      try {
        const cutoutDims = await probeImageDimensions(brief.productCutoutUrl).catch(() => ({
          width: 512,
          height: 512,
        }));
        const res = await apiClient.regenerateSinglePage({
          brief,
          role,
          pageIndex: store.getSyncedSuitePages().length,
          model: store.selectedImageModel,
          resolution: store.selectedImageResolution,
        });
        const curPages = useStudioStore.getState().getSyncedSuitePages();
        const newDoc = assembleSuiteDocumentFromBackdropItem(
          res.page,
          brief,
          curPages.length,
          cutoutDims,
        );
        const nextPages = [...curPages, newDoc];
        useStudioStore.getState().replaceSuitePages(nextPages, nextPages.length - 1);
        useStudioStore.getState().recordSpend(res.costCny);
        void refreshGatewayStatus(true);
        const photoUrl =
          newDoc.layers.find((l) => l.type === 'raster' && l.imageDataUrl)?.imageDataUrl ?? '';
        if (photoUrl) {
          void archiveMediaAssetsToVault([
            {
              kind: 'generated_suite',
              title: `${brief.productName} · ${roleTitle}`,
              imageUrl: photoUrl,
              projectId: activeProjectIdRef.current,
              projectTitle: brief.productName,
            },
          ]).then(() => flushActiveProjectToVault());
        }
        pushToast('success', `已单独补拍「${roleTitle}」`, '其余已生成套图保持不变');
      } catch (err) {
        pushToast(
          'error',
          `补拍「${roleTitle}」失败`,
          err instanceof Error ? err.message : String(err),
        );
      } finally {
        useStudioStore.getState().setProcessing(false, null);
      }
    },
    [flushActiveProjectToVault, pushToast, refreshGatewayStatus],
  );

  const handleClearAllSuiteTextOverlays = useCallback(() => {
    const store = useStudioStore.getState();
    const pages = store.getSyncedSuitePages();
    if (pages.length === 0) return;
    let removedCount = 0;
    const cleaned = pages.map((page) => {
      const nextLayers = page.layers.filter((l) => {
        if (l.type === 'vector_text') {
          removedCount += 1;
          return false;
        }
        return true;
      });
      return { ...page, layers: nextLayers };
    });
    store.replaceSuitePages(cleaned, store.activePageIndex);
    if (store.productBrief) {
      store.patchProductBrief({ includeOverlayText: false });
    }
    void flushActiveProjectToVault();
    pushToast(
      'success',
      removedCount > 0 ? `已清除 ${removedCount} 处遮挡文字层` : '当前全部主图已是纯净无字版',
      '已切回纯净商业摄影模式',
    );
  }, [flushActiveProjectToVault, pushToast]);

  /* ---------------- Beginner Single-Page Regeneration, Auto Consistency & Split/Region Edits ---------------- */

  const runSinglePageConsistencyCheck = useCallback(async (pageIndex: number) => {
    const store = useStudioStore.getState();
    const brief = store.productBrief;
    const refs = brief?.referenceImageUrls?.filter((u) => !u.startsWith('data:image/svg+xml')) ?? [];
    const pages = store.getSyncedSuitePages();
    const targetDoc = pages[pageIndex];
    if (!brief || refs.length === 0 || !targetDoc) return;

    const baseLayer = targetDoc.layers.find((l) => l.type === 'raster' && l.imageDataUrl);
    if (!baseLayer?.imageDataUrl) return;

    store.updateSuitePageAt(pageIndex, (cur) => ({
      ...cur,
      consistencyCheck: {
        checking: true,
        score: 100,
        passed: true,
        summaryZh: 'AI 正在核验产品一致性...',
      },
    }));

    try {
      const compactCandidate = await compressDataUrlForQa(baseLayer.imageDataUrl, 1024);
      const qaRes = await apiClient.checkProductConsistency({
        candidateImageUrl: compactCandidate,
        referenceImageUrls: refs,
        productName: brief.productName,
        visualIdentityAnchor: brief.visualIdentityAnchor,
        role: targetDoc.suiteRole,
        model: useStudioStore.getState().selectedAgentModel,
      });
      useStudioStore.getState().updateSuitePageAt(pageIndex, (cur) => ({
        ...cur,
        consistencyCheck: qaRes.result,
      }));
    } catch {
      useStudioStore.getState().updateSuitePageAt(pageIndex, (cur) => ({
        ...cur,
        consistencyCheck: undefined,
      }));
    }
  }, []);

  const handleRunAllConsistencyChecks = useCallback(async () => {
    const store = useStudioStore.getState();
    const pages = store.getSyncedSuitePages();
    const refs =
      store.productBrief?.referenceImageUrls?.filter(
        (u) => !u.startsWith('data:image/svg+xml'),
      ) ?? [];
    if (refs.length === 0) {
      pushToast('info', '请先上传真实商品实拍图', '上传原图后 AI 会自动逐张比对一致性');
      return;
    }
    pushToast('info', `已启动全套 ${pages.length} 张 AI 产品一致性巡检...`);
    let cursor = 0;
    const worker = async () => {
      while (cursor < pages.length) {
        const idx = cursor++;
        await runSinglePageConsistencyCheck(idx);
      }
    };
    await Promise.all([worker(), worker()]);
    pushToast('success', '全套 AI 产品一致性巡检已完成');
  }, [pushToast, runSinglePageConsistencyCheck]);

  const handleRegenerateSinglePage = useCallback(
    async (pageIndex: number, instruction?: string) => {
      const store = useStudioStore.getState();
      const pages = store.getSyncedSuitePages();
      const targetDoc = pages[pageIndex];
      if (!targetDoc) return;

      const baseBrief = store.productBrief ?? createDefaultProductBrief();
      const brief: ProductAnalysisBrief = {
        ...baseBrief,
        brandDna: activeBrandDnaRef.current ?? baseBrief.brandDna ?? undefined,
      };
      const role = targetDoc.suiteRole ?? 'hero_cover';
      setSplitSession(null);
      setRegeneratingPageIndex(pageIndex);
      store.setProcessing(
        true,
        `正在只重拍第 ${pageIndex + 1} 张（其余图片保持不变）...`,
      );

      try {
        const res = await apiClient.regenerateSinglePage({
          brief,
          role,
          pageIndex,
          userInstruction: instruction,
          resolution: useStudioStore.getState().selectedImageResolution,
          model: useStudioStore.getState().selectedImageModel,
        });

        // Keep user's existing edited text layers on that page while replacing ONLY the underlying photograph!
        const existingTextLayers = targetDoc.layers.filter((l) => l.type === 'vector_text');
        const newPhotoUrl = res.page.compositeImageUrl ?? res.page.backdropImageUrl;

        useStudioStore.getState().updateSuitePageAt(pageIndex, (cur) => ({
          ...cur,
          consistencyCheck: undefined,
          layers: [
            {
              id: `bg_regen_${Date.now().toString(36)}`,
              name: `${brief.productName} · 商业摄影底图`,
              type: 'raster',
              role: 'background',
              visible: true,
              locked: false,
              opacity: 1,
              blendMode: 'normal',
              transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
              imageDataUrl: newPhotoUrl,
              originalImageDataUrl: newPhotoUrl,
              naturalWidth: cur.width,
              naturalHeight: cur.height,
            },
            ...(existingTextLayers.length > 0
              ? existingTextLayers
              : assembleSuiteDocumentFromBackdropItem(res.page, brief, pageIndex).layers.filter(
                  (l) => l.type === 'vector_text',
                )),
          ],
        }));

        useStudioStore.getState().recordSpend(res.costCny);
        void archiveMediaAssetsToVault([
          {
            kind: 'generated_suite',
            title: `${brief.productName} · 第${pageIndex + 1}张重拍`,
            imageUrl: newPhotoUrl,
            projectId: activeProjectIdRef.current,
            projectTitle: brief.productName,
          },
        ]).then(() => refreshVaultLists());
        void refreshGatewayStatus(true);
        pushToast(
          'success',
          `第 ${pageIndex + 1} 张已单独重拍完成`,
          '文字排版与其他 4 张图片均完好保留',
        );
        void runSinglePageConsistencyCheck(pageIndex);
      } catch (err) {
        pushToast(
          'error',
          `第 ${pageIndex + 1} 张重拍失败`,
          err instanceof Error ? err.message : String(err),
        );
      } finally {
        setRegeneratingPageIndex(null);
        useStudioStore.getState().setProcessing(false, null);
      }
    },
    [pushToast, refreshGatewayStatus, refreshVaultLists, runSinglePageConsistencyCheck],
  );

  const handleAutoFixInconsistency = useCallback(
    async (pageIndex: number) => {
      const pages = useStudioStore.getState().getSyncedSuitePages();
      const targetDoc = pages[pageIndex];
      const fixHint =
        targetDoc?.consistencyCheck?.fixInstructionEn ||
        'Strictly match 100% exact component/bead count, product structure, proportions, colors, and craft details from the uploaded ground-truth reference photos.';
      await handleRegenerateSinglePage(pageIndex, fixHint);
    },
    [handleRegenerateSinglePage],
  );

  const handleUploadStyleReferenceFile = useCallback(
    async (file: File) => {
      const store = useStudioStore.getState();
      try {
        let dataUrl = await readFileAsDataUrl(file);
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.heic') || lower.endsWith('.heif')) {
          const conv = await apiClient.normalizeUploadedFile({
            dataUrl,
            fileName: file.name,
          });
          dataUrl = conv.imageDataUrl;
        }
        const normalized = await normalizeUploadedImageToSquareDataUrl(dataUrl);
        stagedUnderlayUrlRef.current = normalized;
        if (store.productBrief) {
          store.patchProductBrief({ styleReferenceImageUrl: normalized });
        }
        void archiveMediaAssetsToVault([
          {
            kind: 'chat_underlay',
            title: `参考垫图 · ${file.name.replace(/\.[^.]+$/, '')}`,
            imageUrl: normalized,
            projectId: activeProjectIdRef.current,
            projectTitle: store.productBrief?.productName,
          },
        ]).then(() => refreshVaultLists());
        store.appendChatMessage({
          role: 'assistant',
          kind: 'plain',
          content: store.productBrief
            ? `已挂载为 **场景 / 构图垫图**（保留当前商品「${store.productBrief.productName}」不变，不会重新识品）。你可以直接点生成或告诉我怎么用这张垫图出图。`
            : '已挂载为 **场景 / 构图垫图**，接下来拖入商品原图即可按此垫图氛围融合出图。',
          attachmentThumbs: [normalized],
        });
        pushToast('success', '已挂载为参考垫图', '不会覆盖当前商品，后续出图将融合此垫图的构图与光影');
      } catch (err) {
        pushToast(
          'error',
          '参考垫图读取失败',
          err instanceof Error ? err.message : String(err),
        );
      }
    },
    [pushToast, refreshVaultLists],
  );

  const handleClearStyleReference = useCallback(() => {
    stagedUnderlayUrlRef.current = undefined;
    const store = useStudioStore.getState();
    if (store.productBrief?.styleReferenceImageUrl) {
      store.patchProductBrief({ styleReferenceImageUrl: undefined });
    }
    pushToast('info', '已取消参考垫图', '后续出图将恢复纯品牌 DNA / 棚拍风格');
  }, [pushToast]);

  const handleAppendProductRefFiles = useCallback(
    async (files: File[]) => {
      const store = useStudioStore.getState();
      if (!store.productBrief || files.length === 0) {
        await handleAnalyzeUploadedProduct(files);
        return;
      }
      store.setProcessing(true, `正在补充 ${files.length} 张商品参考视角...`);
      try {
        const added: string[] = [];
        for (const f of files.slice(0, 4)) {
          let raw = await readFileAsDataUrl(f);
          const lower = f.name.toLowerCase();
          if (lower.endsWith('.heic') || lower.endsWith('.heif')) {
            const conv = await apiClient.normalizeUploadedFile({ dataUrl: raw, fileName: f.name });
            raw = conv.imageDataUrl;
          }
          added.push(await normalizeUploadedImageToSquareDataUrl(raw));
        }
        const existing = store.productBrief.referenceImageUrls ?? [];
        const merged = [...existing, ...added].slice(0, 6);
        store.patchProductBrief({ referenceImageUrls: merged });
        store.appendChatMessage({
          role: 'assistant',
          kind: 'plain',
          content: `已为「**${store.productBrief.productName}**」追加 **${added.length} 张商品多角度参考图**（共 ${merged.length} 张），保留当前品牌 DNA 与套图设置不变。`,
          attachmentThumbs: added,
        });
        pushToast('success', `已追加 ${added.length} 张商品参考图`, '不会清空当前已选套图和品牌 DNA');
      } catch (err) {
        pushToast('error', '补充商品图失败', err instanceof Error ? err.message : String(err));
      } finally {
        useStudioStore.getState().setProcessing(false, null);
      }
    },
    [handleAnalyzeUploadedProduct, pushToast],
  );

  const handleStartSplitResize = useCallback(
    async (targetPageIdx?: number) => {
      const store = useStudioStore.getState();
      const idx = targetPageIdx ?? store.activePageIndex;
      if (idx !== store.activePageIndex) {
        store.switchSuitePage(idx);
      }
      store.setCanvaViewMode('single');
      setSingleEditMode('split_resize');

      const curDoc = useStudioStore.getState().document;
      const brief = useStudioStore.getState().productBrief ?? createDefaultProductBrief();
      const baseLayer = curDoc.layers.find((l) => l.type === 'raster' && l.imageDataUrl);
      if (!baseLayer?.imageDataUrl) {
        pushToast('warning', '当前页没有可拆分的图片图层');
        return;
      }

      const ratio = curDoc.width / Math.max(1, curDoc.height);
      const aspectRatio: '1:1' | '3:4' | '4:3' | '9:16' | '16:9' =
        ratio >= 1.55
          ? '16:9'
          : ratio >= 1.15
            ? '4:3'
            : ratio <= 0.65
              ? '9:16'
              : ratio <= 0.88
                ? '3:4'
                : '1:1';

      store.setProcessing(
        true,
        '正在用 Nano Banana 原位拆层（干净底图 + 主体抠图，通常 60~90 秒，单路卡顿会自动重试）...',
      );

      try {
        const res = await apiClient.splitJewelryLayer({
          currentPageImageUrl: baseLayer.imageDataUrl,
          brief,
          aspectRatio,
          needIsolatedProduct: true,
        });

        let finalCutoutUrl = brief.productCutoutUrl;
        let cutW = 520;
        let cutH = 680;
        let origCx = Math.round(curDoc.width * 0.5);
        let origCy = Math.round(curDoc.height * 0.46);
        let baseW = Math.round(curDoc.width * 0.42);
        let baseH = Math.round(curDoc.height * 0.46);

        const fgSource = res.isolatedForegroundUrl ?? res.isolatedWhiteBgProductUrl;
        if (fgSource && (res.chromaKeyColor === 'green' || res.chromaKeyColor === 'magenta')) {
          const keyed = await extractChromaKeyToTransparentPng(fgSource, res.chromaKeyColor);
          finalCutoutUrl = keyed.cutoutDataUrl;
          cutW = keyed.width;
          cutH = keyed.height;
          baseW = Math.max(48, Math.round(keyed.origNormBox.width * curDoc.width));
          baseH = Math.max(48, Math.round(keyed.origNormBox.height * curDoc.height));
          origCx = Math.round((keyed.origNormBox.x + keyed.origNormBox.width / 2) * curDoc.width);
          origCy = Math.round((keyed.origNormBox.y + keyed.origNormBox.height / 2) * curDoc.height);
        } else if (fgSource) {
          const keyed = await extractIsolatedWhiteBgToTransparentPng(fgSource);
          finalCutoutUrl = keyed.cutoutDataUrl;
          cutW = keyed.width;
          cutH = keyed.height;
          const targetH = curDoc.height * 0.46;
          const fitRatio = targetH / Math.max(1, cutH);
          baseW = Math.round(cutW * fitRatio);
          baseH = Math.round(cutH * fitRatio);
        } else if (finalCutoutUrl) {
          const dims = await probeImageDimensions(finalCutoutUrl).catch(() => ({
            width: 520,
            height: 680,
          }));
          cutW = dims.width;
          cutH = dims.height;
          const targetH = curDoc.height * 0.46;
          const fitRatio = targetH / Math.max(1, cutH);
          baseW = Math.round(cutW * fitRatio);
          baseH = Math.round(cutH * fitRatio);
        }

        setSplitSession({
          pageId: curDoc.id,
          cleanBackgroundUrl: res.cleanBackgroundUrl,
          cutoutUrl: finalCutoutUrl,
          cutoutNaturalW: cutW,
          cutoutNaturalH: cutH,
          cx: origCx,
          cy: origCy,
          origCx,
          origCy,
          baseW,
          baseH,
          scale: 1,
        });

        useStudioStore.getState().recordSpend(res.costCny);
        void archiveMediaAssetsToVault([
          {
            kind: 'chat_underlay',
            title: `${brief.productName} · 无商品干净底图 (第${idx + 1}张)`,
            imageUrl: res.cleanBackgroundUrl,
            projectId: activeProjectIdRef.current,
            projectTitle: brief.productName,
          },
        ]).then(() => refreshVaultLists());
        void refreshGatewayStatus(true);
        pushToast(
          'success',
          '原位拆层完成（当前为原图 100% 真实位置与尺寸）',
          '直接拉小比例并微调位置，点击「按这个大小重新生成」即可严格锁比例重融',
        );
      } catch (err) {
        setSingleEditMode('text');
        pushToast(
          'error',
          '拆出商品图层失败',
          err instanceof Error ? err.message : String(err),
        );
      } finally {
        useStudioStore.getState().setProcessing(false, null);
      }
    },
    [pushToast, refreshGatewayStatus, refreshVaultLists],
  );

  const handleConfirmSplitReblend = useCallback(
    async (userNote?: string) => {
      if (!splitSession) return;
      const store = useStudioStore.getState();
      const curDoc = store.document;
      const brief = store.productBrief ?? createDefaultProductBrief();
      const ratio = curDoc.width / Math.max(1, curDoc.height);
      const aspectRatio: '1:1' | '3:4' | '4:3' | '9:16' | '16:9' =
        ratio >= 1.55
          ? '16:9'
          : ratio >= 1.15
            ? '4:3'
            : ratio <= 0.65
              ? '9:16'
              : ratio <= 0.88
                ? '3:4'
                : '1:1';

      const w = Math.round(splitSession.baseW * splitSession.scale);
      const h = Math.round(splitSession.baseH * splitSession.scale);
      const x = Math.round(splitSession.cx - w / 2);
      const y = Math.round(splitSession.cy - h / 2);

      store.setProcessing(
        true,
        '正在严格锁定您设定的大小与位置，重新融合自然阴影与穿戴细节...',
      );

      try {
        const compositeGuideImageUrl = await renderSplitResizeCompositeGuide({
          cleanBackgroundUrl: splitSession.cleanBackgroundUrl,
          cutoutUrl: splitSession.cutoutUrl,
          docWidth: curDoc.width,
          docHeight: curDoc.height,
          x,
          y,
          width: w,
          height: h,
        });

        const res = await apiClient.reblendResizedJewelry({
          compositeGuideImageUrl,
          brief,
          role: curDoc.suiteRole,
          aspectRatio,
          scalePercent: Math.round(splitSession.scale * 100),
          userNote,
        });

        const pageIdx = useStudioStore.getState().activePageIndex;
        const textLayers = curDoc.layers.filter((l) => l.type === 'vector_text');
        useStudioStore.getState().updateSuitePageAt(pageIdx, (cur) => ({
          ...cur,
          layers: [
            {
              id: `bg_reblend_${Date.now().toString(36)}`,
              name: `${brief.productName} · 比例锁定融合成片`,
              type: 'raster',
              role: 'background',
              visible: true,
              locked: false,
              opacity: 1,
              blendMode: 'normal',
              transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
              imageDataUrl: res.fusedImageUrl,
              originalImageDataUrl: res.fusedImageUrl,
              naturalWidth: cur.width,
              naturalHeight: cur.height,
            },
            ...textLayers,
          ],
        }));

        setSplitSession(null);
        setSingleEditMode('text');
        useStudioStore.getState().recordSpend(res.costCny);
        void archiveMediaAssetsToVault([
          {
            kind: 'generated_suite',
            title: `${brief.productName} · 第${pageIdx + 1}张调大小重融`,
            imageUrl: res.fusedImageUrl,
            projectId: activeProjectIdRef.current,
            projectTitle: brief.productName,
          },
        ]).then(() => refreshVaultLists());
        void refreshGatewayStatus(true);
        pushToast('success', '已按您手动设定的尺寸重新融合生成！');
        void runSinglePageConsistencyCheck(pageIdx);
      } catch (err) {
        pushToast(
          'error',
          '按比例重新融合失败',
          err instanceof Error ? err.message : String(err),
        );
      } finally {
        useStudioStore.getState().setProcessing(false, null);
      }
    },
    [
      pushToast,
      refreshGatewayStatus,
      refreshVaultLists,
      runSinglePageConsistencyCheck,
      splitSession,
    ],
  );

  const handleApplySplitDirectWithoutAi = useCallback(async () => {
    if (!splitSession) return;
    const store = useStudioStore.getState();
    const curDoc = store.document;
    const w = Math.round(splitSession.baseW * splitSession.scale);
    const h = Math.round(splitSession.baseH * splitSession.scale);
    const x = Math.round(splitSession.cx - w / 2);
    const y = Math.round(splitSession.cy - h / 2);

    const directComposite = await renderSplitResizeCompositeGuide({
      cleanBackgroundUrl: splitSession.cleanBackgroundUrl,
      cutoutUrl: splitSession.cutoutUrl,
      docWidth: curDoc.width,
      docHeight: curDoc.height,
      x,
      y,
      width: w,
      height: h,
    });

    const pageIdx = store.activePageIndex;
    const textLayers = curDoc.layers.filter((l) => l.type === 'vector_text');
    store.updateSuitePageAt(pageIdx, (cur) => ({
      ...cur,
      layers: [
        {
          id: `bg_direct_${Date.now().toString(36)}`,
          name: '直接合成底图',
          type: 'raster',
          role: 'background',
          visible: true,
          locked: false,
          opacity: 1,
          blendMode: 'normal',
          transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
          imageDataUrl: directComposite,
          originalImageDataUrl: directComposite,
          naturalWidth: cur.width,
          naturalHeight: cur.height,
        },
        ...textLayers,
      ],
    }));

    setSplitSession(null);
    setSingleEditMode('text');
    pushToast('success', '已直接保留当前缩放与摆放效果（¥0 秒生效）');
  }, [pushToast, splitSession]);

  const handleCancelSplitResize = useCallback(() => {
    setSplitSession(null);
    setSingleEditMode('text');
  }, []);

  const handleConfirmRegionInpaint = useCallback(
    async (
      maskCanvas: HTMLCanvasElement,
      prompt: string,
      options?: { includeProductRefs?: boolean; customReferenceImageUrls?: string[] },
    ): Promise<boolean> => {
      const store = useStudioStore.getState();
      const curDoc = store.document;
      const brief = store.productBrief;
      const baseLayer = curDoc.layers.find((l) => l.type === 'raster' && l.imageDataUrl);
      if (!baseLayer?.imageDataUrl) {
        pushToast('warning', '未找到可局部重绘的底图');
        return false;
      }

      const guides = await buildRegionInpaintGuides({
        baseImageUrl: baseLayer.imageDataUrl,
        docWidth: curDoc.width,
        docHeight: curDoc.height,
        maskCanvas,
      });
      if (!guides) {
        pushToast('warning', '请先用鼠标在图片上拉框或涂抹需要修改的区域');
        return false;
      }

      const ratio = curDoc.width / Math.max(1, curDoc.height);
      const aspectRatio: '1:1' | '3:4' | '4:3' | '9:16' | '16:9' =
        ratio >= 1.55
          ? '16:9'
          : ratio >= 1.15
            ? '4:3'
            : ratio <= 0.65
              ? '9:16'
              : ratio <= 0.88
                ? '3:4'
                : '1:1';

      store.setProcessing(true, '正在只针对您圈出的局部区域重新生成（圈外画面 100% 锁定不动）...');
      try {
        const res = await apiClient.inpaintLocalRegion({
          currentImageUrl: guides.cleanBaseDataUrl,
          annotatedGuideImageUrl: guides.annotatedGuideDataUrl,
          regionNormBox: guides.regionNormBox,
          prompt: prompt.trim() || '将参考图自然融合到圈选区域',
          brief,
          includeProductRefs: options?.includeProductRefs ?? false,
          customReferenceImageUrls: options?.customReferenceImageUrls,
          aspectRatio,
        });

        // Deep seamless fusion compositing: 100% opaque AI pixels inside selection + expanded shadow halo + C¹ cosine feather + outer WB sync
        const patchedDataUrl = await compositeFeatheredRegionPatch({
          cleanBaseDataUrl: guides.cleanBaseDataUrl,
          regeneratedFullFrameUrl: res.regeneratedFullFrameUrl,
          docWidth: curDoc.width,
          docHeight: curDoc.height,
          maskCanvas,
        });

        const pageIdx = useStudioStore.getState().activePageIndex;
        const textLayers = curDoc.layers.filter((l) => l.type === 'vector_text');
        useStudioStore.getState().updateSuitePageAt(pageIdx, (cur) => ({
          ...cur,
          layers: [
            {
              ...baseLayer,
              id: `bg_inpaint_${Date.now().toString(36)}`,
              imageDataUrl: patchedDataUrl,
              originalImageDataUrl: patchedDataUrl,
              naturalWidth: cur.width,
              naturalHeight: cur.height,
              transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
            },
            ...textLayers,
          ],
        }));

        const ctx = maskCanvas.getContext('2d');
        ctx?.clearRect(0, 0, maskCanvas.width, maskCanvas.height);

        useStudioStore.getState().recordSpend(res.costCny);
        void archiveMediaAssetsToVault([
          {
            kind: 'generated_suite',
            title: `${brief?.productName ?? '商品图'} · 第${pageIdx + 1}张局部重画`,
            imageUrl: patchedDataUrl,
            projectId: activeProjectIdRef.current,
            projectTitle: brief?.productName,
          },
        ]).then(() => refreshVaultLists());
        void refreshGatewayStatus(true);
        pushToast(
          'success',
          '局部区域重画完成！',
          '圈选外部像素 100% 保持未动，不满意可随时按住对比或点撤销 (⌘Z)',
        );
        void runSinglePageConsistencyCheck(pageIdx);
        return true;
      } catch (err) {
        pushToast(
          'error',
          '局部区域重画失败',
          err instanceof Error ? err.message : String(err),
        );
        return false;
      } finally {
        useStudioStore.getState().setProcessing(false, null);
      }
    },
    [pushToast, refreshGatewayStatus, refreshVaultLists, runSinglePageConsistencyCheck],
  );

  /* ---------------- Commercial Lighting Preset & HTML Detail Page Workshop Handlers ---------------- */
  const handleChangeLightingPreset = useCallback(
    (preset: StudioLightingPreset) => {
      setLightingPreset(preset);
      const brief = useStudioStore.getState().productBrief;
      if (brief) {
        useStudioStore.getState().patchProductBrief({ lightingPreset: preset });
      }
      setDetailPage((prev) => {
        if (!prev) return prev;
        const next = { ...prev, lightingPreset: preset, updatedAt: Date.now() };
        detailPageRef.current = next;
        return next;
      });
      pushToast('info', '已切换商业影棚光影质感', '后续生成主图、重拍单张与详情页底图将自动生效');
    },
    [pushToast],
  );

  const handleStartGenerateDetailPage = useCallback(
    async (options?: {
      reuseMainPhotos?: boolean;
      channel?: DetailChannelStyle;
      intakeFields?: DetailIntakeField[];
      extraAssets?: DetailIntakeExtraAssetSlot[];
      userInstruction?: string;
    }) => {
      const store = useStudioStore.getState();
      const brief = store.productBrief;
      if (!brief) {
        pushToast('warning', '请先上传商品实拍图', '分析完商品特征后即可一键搭建品牌详情页');
        return;
      }

      store.setCanvaViewMode('detail_html');
      setSelectedDetailTarget(null);
      selectedDetailTargetRef.current = null;

      const reusedPhotos: Partial<Record<DetailPagePhotoSlot['slotKey'], string>> | undefined =
        options?.reuseMainPhotos
          ? (() => {
              const synced = store.getSyncedSuitePages();
              const pickByRole = (role: string, fallbackIdx: number) => {
                const target = synced.find((p) => p.suiteRole === role) ?? synced[fallbackIdx];
                return target?.layers.find(
                  (l) =>
                    l.type === 'raster' &&
                    l.imageDataUrl &&
                    !l.imageDataUrl.startsWith('data:image/svg+xml'),
                )?.imageDataUrl;
              };
              const map: Partial<Record<DetailPagePhotoSlot['slotKey'], string>> = {};
              const hero = pickByRole('hero_cover', 0);
              const macro = pickByRole('macro_detail', 1);
              const wear = pickByRole('model_wearing', 2);
              const gift = pickByRole('gift_scene', 3);
              const spec = pickByRole('promo_poster', 4) ?? hero;
              if (hero) map.PHOTO_HERO = hero;
              if (macro) map.PHOTO_MACRO = macro;
              if (wear) map.PHOTO_WEARING = wear;
              if (spec) map.PHOTO_SPEC = spec;
              if (gift) map.PHOTO_GIFT = gift;
              return map;
            })()
          : undefined;

      setDetailStreamState({
        active: true,
        stage: 'plan',
        stageLabel: '正在启动品牌详情页 6 屏满幅海报搭建引擎...',
        progress: 8,
        logs: [
          {
            time: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
            text: options?.reuseMainPhotos
              ? '启动极速模式：复用当前主图底图 + 逐屏动效搭建 6 屏商业海报'
              : '启动影棚全流程模式：拍摄 5 张 2K 商业底图 + 逐屏动效搭建 6 屏海报',
          },
        ],
        liveHtml: '',
        liveGlobalCss: '',
        livePhotos: [],
        liveSections: [],
        buildingSectionId: null,
      });

      let latestHtml = '';
      let latestGlobalCss = '';
      let latestPhotos: DetailPagePhotoSlot[] = [];
      let latestModules: DetailPageModuleMeta[] = [];
      let latestSections: DetailPageSectionBlock[] = [];

      try {
        await apiClient.streamGenerateDetailPage(
          {
            brief: {
              ...brief,
              lightingPreset: activeBrandDnaRef.current?.defaultLightingPreset ?? lightingPreset,
              brandDna: activeBrandDnaRef.current ?? brief.brandDna ?? undefined,
              targetLanguage:
                brief.targetLanguage ??
                activeBrandDnaRef.current?.defaultLanguage ??
                'zh',
            },
            lightingPreset: activeBrandDnaRef.current?.defaultLightingPreset ?? lightingPreset,
            channel: options?.channel ?? activeBrandDnaRef.current?.defaultDetailChannel,
            intakeFields: options?.intakeFields ?? detailPageRef.current?.intakeFields ?? [],
            extraAssets: options?.extraAssets,
            imageModel: store.selectedImageModel,
            imageResolution: store.selectedImageResolution,
            agentModel: store.selectedAgentModel,
            thinkingLevel: store.selectedThinkingLevel,
            fontPreset: detailPageRef.current?.fontPreset ?? store.selectedDetailFontPreset,
            reusedPhotos,
            userInstruction: options?.userInstruction,
          },
          {
            onEvent: (event, data) => {
              if (event === 'log') {
                setDetailStreamState((prev) => ({
                  ...prev,
                  logs: [
                    ...prev.logs.slice(-30),
                    { time: String(data.time ?? ''), text: String(data.text ?? '') },
                  ],
                }));
              } else if (event === 'stage') {
                setDetailStreamState((prev) => ({
                  ...prev,
                  stage: (data.stage as DetailStreamProgress['stage']) ?? prev.stage,
                  stageLabel: String(data.label ?? prev.stageLabel),
                  progress: Number(data.progress ?? prev.progress),
                }));
              } else if (event === 'plan_ready') {
                latestPhotos = Array.isArray(data.photos)
                  ? (data.photos as DetailPagePhotoSlot[])
                  : [];
                latestModules = Array.isArray(data.modules)
                  ? (data.modules as DetailPageModuleMeta[])
                  : [];
                latestSections = Array.isArray(data.sections)
                  ? (data.sections as DetailPageSectionBlock[])
                  : [];
                latestGlobalCss = typeof data.globalCss === 'string' ? data.globalCss : '';
                const planConcept =
                  data.creativeConcept && typeof data.creativeConcept === 'object'
                    ? (data.creativeConcept as DetailPageProjectState['creativeConcept'])
                    : null;
                setDetailStreamState((prev) => ({
                  ...prev,
                  livePhotos: latestPhotos,
                  liveSections: latestSections,
                  liveGlobalCss: latestGlobalCss,
                  liveCreativeConcept: planConcept,
                }));
              } else if (event === 'photo_update') {
                const slotKey = String(data.slotKey ?? '');
                latestPhotos = latestPhotos.map((p) =>
                  p.slotKey === slotKey
                    ? {
                        ...p,
                        status: (data.status as DetailPagePhotoSlot['status']) ?? p.status,
                        ...(typeof data.imageUrl === 'string' ? { imageUrl: data.imageUrl } : {}),
                        ...(typeof data.latencySec === 'number'
                          ? { latencySec: data.latencySec }
                          : {}),
                        ...(typeof data.costCny === 'number' ? { costCny: data.costCny } : {}),
                      }
                    : p,
                );
                setDetailStreamState((prev) => ({
                  ...prev,
                  livePhotos: latestPhotos,
                }));
              } else if (event === 'section_building') {
                const secId = String(data.sectionId ?? '');
                latestSections = latestSections.map((s) =>
                  s.id === secId ? { ...s, status: 'building' } : s,
                );
                setDetailStreamState((prev) => ({
                  ...prev,
                  stage: 'html',
                  stageLabel: `③ 正在精装搭建：${String(data.titleZh ?? secId)}...`,
                  buildingSectionId: secId,
                  liveSections: latestSections,
                }));
              } else if (event === 'section_ready') {
                const readySec = data.section as DetailPageSectionBlock | undefined;
                if (readySec) {
                  latestSections = latestSections.map((s) =>
                    s.id === readySec.id ? { ...readySec, status: 'done' } : s,
                  );
                  setDetailStreamState((prev) => ({
                    ...prev,
                    progress:
                      typeof data.progress === 'number' ? data.progress : prev.progress,
                    liveSections: latestSections,
                  }));
                }
              } else if (event === 'done') {
                const finalHtml = typeof data.html === 'string' ? data.html : latestHtml;
                const finalGlobalCss =
                  typeof data.globalCss === 'string' ? data.globalCss : latestGlobalCss;
                const finalSections = Array.isArray(data.sections)
                  ? (data.sections as DetailPageSectionBlock[])
                  : latestSections;
                const finalPhotos = Array.isArray(data.photos)
                  ? (data.photos as DetailPagePhotoSlot[])
                  : latestPhotos;
                const finalModules = Array.isArray(data.modules)
                  ? (data.modules as DetailPageModuleMeta[])
                  : latestModules;
                const finalConcept =
                  data.creativeConcept && typeof data.creativeConcept === 'object'
                    ? (data.creativeConcept as DetailPageProjectState['creativeConcept'])
                    : undefined;
                const nextDetail: DetailPageProjectState = {
                  html: finalHtml,
                  globalCss: finalGlobalCss,
                  sections: finalSections,
                  creativeConcept: finalConcept,
                  channel: (data.channel as DetailChannelStyle) ?? options?.channel ?? 'taobao_tmall',
                  fontPreset:
                    (data.fontPreset as DetailFontPreset) ??
                    useStudioStore.getState().selectedDetailFontPreset,
                  intakeFields: Array.isArray(data.intakeFields)
                    ? (data.intakeFields as DetailIntakeField[])
                    : options?.intakeFields,
                  photos: finalPhotos,
                  modules: finalModules,
                  lightingPreset:
                    (data.lightingPreset as StudioLightingPreset) ?? lightingPreset,
                  updatedAt: Date.now(),
                  totalCostCny:
                    typeof data.totalCostCny === 'number' ? data.totalCostCny : undefined,
                  totalLatencySec:
                    typeof data.totalLatencySec === 'number' ? data.totalLatencySec : undefined,
                };
                setDetailPage(nextDetail);
                detailPageRef.current = nextDetail;
                setDetailStreamState((prev) => ({
                  ...prev,
                  active: false,
                  stage: 'done',
                  progress: 100,
                  buildingSectionId: null,
                  liveHtml: finalHtml,
                  liveGlobalCss: finalGlobalCss,
                  livePhotos: finalPhotos,
                  liveSections: finalSections,
                  liveCreativeConcept: finalConcept ?? prev.liveCreativeConcept,
                }));
                if (nextDetail.totalCostCny) {
                  useStudioStore.getState().recordSpend(nextDetail.totalCostCny);
                }
                const newAssetEntries = finalPhotos
                  .filter((p) => Boolean(p.imageUrl) && !options?.reuseMainPhotos)
                  .map((p) => ({
                    kind: 'generated_suite' as const,
                    title: `${brief.productName} · 详情底图 · ${p.labelZh}`,
                    imageUrl: p.imageUrl!,
                    projectId: activeProjectIdRef.current,
                    projectTitle: brief.productName,
                  }));
                void (newAssetEntries.length > 0
                  ? archiveMediaAssetsToVault(newAssetEntries)
                  : Promise.resolve()
                ).then(() => flushActiveProjectToVault());
                void refreshGatewayStatus(true);
                const conceptLine = finalConcept
                  ? `\n\n🎨 **本次 AI 美工原创思路（${finalConcept.conceptTitleZh}）**：${finalConcept.designRationaleZh}`
                  : '';
                useStudioStore.getState().appendChatMessage({
                  role: 'assistant',
                  kind: 'plain',
                  content: `🎉 **${brief.productName}** 的 **${finalSections.length} 屏 AI 原创定制详情页** 已搭建完成！${conceptLine}\n\n- **指哪改哪**：直接点击左侧任意元素或拖拽框选区域，发话即可精准重排那一屏\n- **单屏换图**：悬停任意带图屏可一键 **重拍底图** 或 **替换为本地实拍图**\n- **高清交付**：右上角一键导出 **1500px 无缝长图 PNG** 或 **${finalSections.length} 屏切片 PNG**`,
                  quickReplies: [
                    '把第1屏价格改一下，标题更有视觉冲击力',
                    '把第2屏版式换一种更有设计感的布局',
                    '重拍第3屏的细节微距底图，光影再通透一点',
                    '把参数屏的尺寸标注再调醒目一些',
                  ],
                });
                pushToast(
                  'success',
                  `${finalSections.length} 屏原创详情页搭建完成！`,
                  finalConcept?.conceptTitleZh || '点击左侧任意一屏即可交给右侧 Agent 定点精修',
                );
              } else if (event === 'error') {
                throw new Error(String(data.message ?? '详情页搭建失败'));
              }
            },
          },
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setDetailStreamState((prev) => ({
          ...prev,
          active: false,
          stage: 'error',
          buildingSectionId: null,
          stageLabel: `生成中断：${msg}`,
        }));
        pushToast('error', '详情页搭建失败', msg);
      }
    },
    [flushActiveProjectToVault, lightingPreset, pushToast, refreshGatewayStatus],
  );

  const handleTriggerDetailIntake = useCallback(async () => {
    const store = useStudioStore.getState();
    const brief = store.productBrief;
    store.setCanvaViewMode('detail_html');
    store.setAgentChatOpen(true);
    if (!brief) {
      pushToast('warning', '请先上传商品实拍图', '分析商品后 Agent 会自动向您反向采集详情页所需参数与尺寸图');
      return;
    }
    try {
      const res = await apiClient.planDetailPageIntake({ brief });
      store.appendChatMessage({
        role: 'assistant',
        kind: 'detail_intake',
        content: res.intake.summaryZh,
        detailIntake: res.intake,
      });
    } catch (err) {
      pushToast(
        'error',
        '初始化详情页采集单失败',
        err instanceof Error ? err.message : String(err),
      );
    }
  }, [pushToast]);

  const handleGenerateFullSuiteAndDetail = useCallback(async () => {
    const ok = await handleGenerateFullSuite();
    if (!ok) return;
    pushToast(
      'info',
      '主图套图已完成，请先核对真实尺寸与材质',
      '为避免 AI 编造尺寸/材质参数，请在右侧核实后一键原创搭建详情页（留空则纯视觉不杜撰）',
    );
    await handleTriggerDetailIntake();
  }, [handleGenerateFullSuite, handleTriggerDetailIntake, pushToast]);

  const handleOpenDetailWorkshop = useCallback(() => {
    const store = useStudioStore.getState();
    store.setCanvaViewMode('detail_html');
    const hasModernSections = Boolean(detailPageRef.current?.sections?.length);
    const hasPendingIntake = store.chatMessages
      .slice(-3)
      .some((m) => m.kind === 'detail_intake' && !m.detailIntake?.submitted);
    if (!hasModernSections && !hasPendingIntake && store.productBrief) {
      void handleTriggerDetailIntake();
    }
  }, [handleTriggerDetailIntake]);

  const handleUpdateDetailIntakeMessage = useCallback(
    (msgId: string, updater: (cur: DetailIntakePayload) => DetailIntakePayload) => {
      const curMsg = useStudioStore.getState().chatMessages.find((m) => m.id === msgId);
      if (!curMsg?.detailIntake) return;
      useStudioStore.getState().updateChatMessage(msgId, {
        detailIntake: updater(curMsg.detailIntake),
      });
    },
    [],
  );

  const handleUploadDetailIntakeAsset = useCallback(
    async (
      msgId: string,
      slotKey: DetailIntakeExtraAssetSlot['slotKey'],
      file: File,
    ) => {
      try {
        let dataUrl = await readFileAsDataUrl(file);
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.heic') || lower.endsWith('.heif') || file.type.includes('heic')) {
          const conv = await apiClient.normalizeUploadedFile({ dataUrl, fileName: file.name });
          dataUrl = conv.imageDataUrl;
        }
        handleUpdateDetailIntakeMessage(msgId, (cur) => ({
          ...cur,
          extraAssets: cur.extraAssets.map((a) =>
            a.slotKey === slotKey ? { ...a, imageUrl: dataUrl, fileName: file.name } : a,
          ),
        }));
        pushToast('success', `已补充「${file.name}」`, '搭建详情页时将直接嵌入对应模块');
      } catch (err) {
        pushToast('error', '读取补充素材失败', err instanceof Error ? err.message : String(err));
      }
    },
    [handleUpdateDetailIntakeMessage, pushToast],
  );

  const handleSubmitDetailIntake = useCallback(
    async (msgId: string, reuseMainPhotos: boolean) => {
      const curMsg = useStudioStore.getState().chatMessages.find((m) => m.id === msgId);
      const intake = curMsg?.detailIntake;
      if (!intake) return;
      handleUpdateDetailIntakeMessage(msgId, (cur) => ({ ...cur, submitted: true }));
      await handleStartGenerateDetailPage({
        reuseMainPhotos,
        channel: intake.channel,
        intakeFields: intake.fields,
        extraAssets: intake.extraAssets,
        userInstruction: intake.userNote,
      });
    },
    [handleStartGenerateDetailPage, handleUpdateDetailIntakeMessage],
  );

  const handleReplaceDetailPhotoSlotLocal = useCallback(
    async (slotKey: DetailPagePhotoSlot['slotKey'], file: File) => {
      const cur = detailPageRef.current;
      if (!cur) return;
      try {
        let dataUrl = await readFileAsDataUrl(file);
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.heic') || lower.endsWith('.heif') || file.type.includes('heic')) {
          const conv = await apiClient.normalizeUploadedFile({ dataUrl, fileName: file.name });
          dataUrl = conv.imageDataUrl;
        }
        const nextPhotos = cur.photos.map((p) =>
          p.slotKey === slotKey ? { ...p, imageUrl: dataUrl, status: 'done' as const } : p,
        );
        const updated: DetailPageProjectState = {
          ...cur,
          photos: nextPhotos,
          updatedAt: Date.now(),
        };
        setDetailPage(updated);
        detailPageRef.current = updated;
        void flushActiveProjectToVault();
        pushToast('success', '已替换为本地实拍图', '详情页预览已实时刷新');
      } catch (err) {
        pushToast('error', '替换图片失败', err instanceof Error ? err.message : String(err));
      }
    },
    [flushActiveProjectToVault, pushToast],
  );

  const handleSelectDetailTarget = useCallback(
    (target: DetailPinpointTarget | null, options?: { focusAgentInput?: boolean }) => {
      setSelectedDetailTarget(target);
      selectedDetailTargetRef.current = target;
      if (target && options?.focusAgentInput) {
        useStudioStore.getState().setAgentChatOpen(true);
        setDetailComposerFocusSeq((n) => n + 1);
      }
    },
    [],
  );

  const handleDirectEditDetailSectionText = useCallback(
    (sectionId: string, elementPath: string, nextText: string) => {
      const cur = detailPageRef.current;
      const sec = cur?.sections?.find((s) => s.id === sectionId);
      if (!cur || !sec) return;
      const patchedHtml = applyInlineTextPatchToSectionHtml(sec.html, elementPath, nextText);
      if (!patchedHtml) return;
      const store = useStudioStore.getState();
      const nextSections = (cur.sections ?? []).map((s) =>
        s.id === sectionId ? { ...s, html: patchedHtml } : s,
      );
      const rebuiltHtml = `<!DOCTYPE html>\n<html lang="zh-CN">\n<head>\n<meta charset="UTF-8" />\n<meta name="viewport" content="width=750, initial-scale=1.0" />\n<title>${store.productBrief?.productName ?? '品牌详情页'}</title>\n<style>${cur.globalCss ?? ''}</style>\n</head>\n<body>\n${nextSections.map((s) => s.html).join('\n')}\n</body>\n</html>`;
      const updated: DetailPageProjectState = {
        ...cur,
        sections: nextSections,
        html: rebuiltHtml,
        updatedAt: Date.now(),
      };
      setDetailPage(updated);
      detailPageRef.current = updated;
      // Keep target preview text synced if this exact element is selected
      if (
        selectedDetailTargetRef.current?.sectionId === sectionId &&
        selectedDetailTargetRef.current.elementPath === elementPath
      ) {
        const nextTarget = { ...selectedDetailTargetRef.current, elementText: nextText };
        setSelectedDetailTarget(nextTarget);
        selectedDetailTargetRef.current = nextTarget;
      }
      void flushActiveProjectToVault();
      pushToast('success', '已直接更新文字', `「${nextText.slice(0, 22)}」已即时保存到当前项目`);
    },
    [flushActiveProjectToVault, pushToast],
  );

  const handleAgentEditDetailSection = useCallback(
    async (
      sectionId: string,
      instruction: string,
      pinpointTarget?: DetailPinpointTarget | null,
    ) => {
      const cur = detailPageRef.current;
      const sec = cur?.sections?.find((s) => s.id === sectionId);
      if (!cur || !sec) return;
      const store = useStudioStore.getState();
      const effectiveTarget =
        pinpointTarget !== undefined
          ? pinpointTarget
          : selectedDetailTargetRef.current?.sectionId === sectionId
            ? selectedDetailTargetRef.current
            : null;
      setEditingDetailSectionId(sectionId);
      try {
        const res = await apiClient.editDetailPageSection({
          section: sec,
          globalCss: cur.globalCss ?? '',
          instruction,
          target: effectiveTarget,
          brief: store.productBrief,
          photos: cur.photos,
          lightingPreset,
          agentModel: store.selectedAgentModel,
          imageModel: store.selectedImageModel,
          imageResolution: store.selectedImageResolution,
          thinkingLevel: store.selectedThinkingLevel,
        });
        const nextSections = (cur.sections ?? []).map((s) =>
          s.id === sectionId ? res.section : s,
        );
        const nextPhotos = res.updatedPhoto
          ? cur.photos.map((p) =>
              p.slotKey === res.updatedPhoto!.slotKey
                ? {
                    ...p,
                    imageUrl: res.updatedPhoto!.imageUrl,
                    latencySec: res.updatedPhoto!.latencySec,
                    costCny: res.updatedPhoto!.costCny,
                    status: 'done' as const,
                  }
                : p,
            )
          : cur.photos;
        const rebuiltHtml = `<!DOCTYPE html>\n<html lang="zh-CN">\n<head>\n<meta charset="UTF-8" />\n<meta name="viewport" content="width=750, initial-scale=1.0" />\n<title>${store.productBrief?.productName ?? '品牌详情页'}</title>\n<style>${cur.globalCss ?? ''}</style>\n</head>\n<body>\n${nextSections.map((s) => s.html).join('\n')}\n</body>\n</html>`;
        const updated: DetailPageProjectState = {
          ...cur,
          sections: nextSections,
          photos: nextPhotos,
          html: rebuiltHtml,
          updatedAt: Date.now(),
        };
        setDetailPage(updated);
        detailPageRef.current = updated;
        if (res.costCny) store.recordSpend(res.costCny);
        void flushActiveProjectToVault();
        void refreshGatewayStatus(true);
        store.appendChatMessage({
          role: 'assistant',
          kind: 'plain',
          content: `✅ ${res.replyZh}（耗时 ${res.latencySec}s）`,
        });
        pushToast('success', `已完成「${sec.titleZh}」定点精修`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        store.appendChatMessage({
          role: 'assistant',
          kind: 'plain',
          content: `修改 **${sec.titleZh}** 时遇到问题：${msg}`,
        });
        pushToast('error', '单屏定点修改失败', msg);
      } finally {
        setEditingDetailSectionId(null);
      }
    },
    [flushActiveProjectToVault, lightingPreset, pushToast, refreshGatewayStatus],
  );

  const handleQuickSendDetailTargetEdit = useCallback(
    async (target: DetailPinpointTarget, instruction: string) => {
      const trimmed = instruction.trim();
      if (!trimmed) return;
      const store = useStudioStore.getState();
      const targetTag =
        target.mode === 'element'
          ? `【${target.sectionTitleZh} · ${target.elementRoleZh || '元素'}${target.elementText ? `「${target.elementText.slice(0, 14)}」` : ''}】`
          : target.mode === 'region'
            ? `【${target.sectionTitleZh} · 框选区域】`
            : `【${target.sectionTitleZh}】`;
      store.appendChatMessage({
        role: 'user',
        kind: 'plain',
        content: `${targetTag} ${trimmed}`,
      });
      setSelectedDetailTarget(target);
      selectedDetailTargetRef.current = target;
      await handleAgentEditDetailSection(target.sectionId, trimmed, target);
    },
    [handleAgentEditDetailSection],
  );

  const handleUpdateDetailHtmlManual = useCallback(
    (nextHtml: string) => {
      setDetailPage((prev) => {
        if (!prev) return prev;
        const updated = { ...prev, html: nextHtml, updatedAt: Date.now() };
        detailPageRef.current = updated;
        return updated;
      });
    },
    [],
  );

  const handleChangeDetailFontPreset = useCallback(
    (preset: DetailFontPreset) => {
      const store = useStudioStore.getState();
      store.setSelectedDetailFontPreset(preset);
      const cur = detailPageRef.current;
      if (!cur) return;
      const lang: ContentLanguageCode =
        store.productBrief?.targetLanguage ??
        activeBrandDnaRef.current?.defaultLanguage ??
        'zh';
      const nextGlobalCss = applyDetailFontPresetToGlobalCss(cur.globalCss ?? '', preset, lang);
      const nextSections = cur.sections ?? [];
      const rebuiltHtml =
        nextSections.length > 0
          ? `<!DOCTYPE html>\n<html lang="${lang}">\n<head>\n<meta charset="UTF-8" />\n<meta name="viewport" content="width=750, initial-scale=1.0" />\n<title>${store.productBrief?.productName ?? '品牌详情页'}</title>\n<style>${nextGlobalCss}</style>\n</head>\n<body>\n${nextSections.map((s) => s.html).join('\n')}\n</body>\n</html>`
          : cur.html;
      const updated: DetailPageProjectState = {
        ...cur,
        fontPreset: preset,
        globalCss: nextGlobalCss,
        html: rebuiltHtml,
        updatedAt: Date.now(),
      };
      setDetailPage(updated);
      detailPageRef.current = updated;
      void flushActiveProjectToVault();
    },
    [flushActiveProjectToVault],
  );

  const handleRefineDetailHtmlWithAi = useCallback(
    async (instruction: string) => {
      const cur = detailPageRef.current;
      if (!cur?.html) return;
      setRefiningDetailHtml(true);
      try {
        const res = await apiClient.refineDetailPageHtml({
          currentHtml: cur.html,
          instruction,
          brief: useStudioStore.getState().productBrief,
          model: useStudioStore.getState().selectedAgentModel,
          thinkingLevel: useStudioStore.getState().selectedThinkingLevel,
        });
        const updated: DetailPageProjectState = {
          ...cur,
          html: res.html,
          updatedAt: Date.now(),
        };
        setDetailPage(updated);
        detailPageRef.current = updated;
        useStudioStore.getState().recordSpend(res.costCny);
        void flushActiveProjectToVault();
        void refreshGatewayStatus(true);
        pushToast('success', '详情页 HTML 排版已更新', `耗时 ${res.latencySec}s`);
      } catch (err) {
        pushToast(
          'error',
          '详情页排版修改失败',
          err instanceof Error ? err.message : String(err),
        );
      } finally {
        setRefiningDetailHtml(false);
      }
    },
    [flushActiveProjectToVault, pushToast, refreshGatewayStatus],
  );

  const handleReshootDetailPhotoSlot = useCallback(
    async (slotKey: DetailPagePhotoSlot['slotKey'], instruction?: string) => {
      const cur = detailPageRef.current;
      const brief = useStudioStore.getState().productBrief;
      const slot = cur?.photos.find((p) => p.slotKey === slotKey);
      if (!cur || !brief || !slot) return;
      setReshootingDetailSlotKey(slotKey);
      try {
        const res = await apiClient.reshootDetailPagePhoto({
          brief: { ...brief, lightingPreset },
          slot,
          lightingPreset,
          userInstruction: instruction,
          model: useStudioStore.getState().selectedImageModel,
          resolution: useStudioStore.getState().selectedImageResolution,
        });
        const nextPhotos = cur.photos.map((p) =>
          p.slotKey === slotKey
            ? { ...p, imageUrl: res.imageUrl, latencySec: res.latencySec, costCny: res.costCny, status: 'done' as const }
            : p,
        );
        const updated: DetailPageProjectState = {
          ...cur,
          photos: nextPhotos,
          lightingPreset,
          updatedAt: Date.now(),
        };
        setDetailPage(updated);
        detailPageRef.current = updated;
        useStudioStore.getState().recordSpend(res.costCny);
        void archiveMediaAssetsToVault([
          {
            kind: 'generated_suite',
            title: `${brief.productName} · 详情底图重拍 · ${slot.labelZh}`,
            imageUrl: res.imageUrl,
            projectId: activeProjectIdRef.current,
            projectTitle: brief.productName,
          },
        ]).then(() => flushActiveProjectToVault());
        void refreshGatewayStatus(true);
        pushToast('success', `已重拍「${slot.labelZh}」`, '左侧预览已实时刷新');
      } catch (err) {
        pushToast('error', '底图重拍失败', err instanceof Error ? err.message : String(err));
      } finally {
        setReshootingDetailSlotKey(null);
      }
    },
    [flushActiveProjectToVault, lightingPreset, pushToast, refreshGatewayStatus],
  );

  const handleExportDetailPng = useCallback(
    async (mode: 'long' | 'slices') => {
      const cur = detailPageRef.current;
      if (!cur?.html) return;
      const name = useStudioStore.getState().productBrief?.productName || 'lumina_detail';
      setExportingDetailMode(mode);
      try {
        const res = await apiClient.exportDetailPagePng({
          html: cur.html,
          photos: cur.photos.map((p) => ({ slotKey: p.slotKey, imageUrl: p.imageUrl })),
          mode,
        });
        if (mode === 'long' && res.longImageDataUrl) {
          const a = document.createElement('a');
          a.href = res.longImageDataUrl;
          a.download = `${name}_详情页无缝长图_${res.width ?? 1500}x${res.height ?? 0}.png`;
          a.click();
          void archiveMediaAssetsToVault([
            {
              kind: 'detail_slice',
              title: `${name} · 详情页高清长图 (${res.width}×${res.height})`,
              imageUrl: res.longImageDataUrl,
              projectId: activeProjectIdRef.current,
              projectTitle: name,
            },
          ]).then(() => refreshVaultLists());
          pushToast(
            'success',
            '已导出 2x 高清无缝详情长图 PNG',
            `尺寸 ${res.width}×${res.height}px，已同步归档至图片资产库`,
          );
        } else if (mode === 'slices' && res.slices?.length) {
          for (let i = 0; i < res.slices.length; i += 1) {
            const s = res.slices[i]!;
            const a = document.createElement('a');
            a.href = s.imageDataUrl;
            a.download = `${name}_详情切片_${String(i + 1).padStart(2, '0')}_${s.id}.png`;
            a.click();
            await new Promise((r) => window.setTimeout(r, 180));
          }
          pushToast('success', `已导出全部 ${res.slices.length} 张详情页高清切片 PNG`);
        }
      } catch (err) {
        pushToast(
          'error',
          '高清 PNG 导出失败',
          err instanceof Error ? err.message : String(err),
        );
      } finally {
        setExportingDetailMode(null);
      }
    },
    [pushToast, refreshVaultLists],
  );

  const handleDownloadDetailHtmlFile = useCallback(() => {
    const cur = detailPageRef.current;
    if (!cur?.html) return;
    let hydrated = cur.html;
    for (const p of cur.photos) {
      if (p.imageUrl) hydrated = hydrated.split(`{{${p.slotKey}}}`).join(p.imageUrl);
    }
    const name = useStudioStore.getState().productBrief?.productName || 'lumina_detail';
    const blob = new Blob([hydrated], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name}_电商详情页.html`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    pushToast('success', '已下载完整离线 HTML 详情页源码');
  }, [pushToast]);

  /* ---------------- Autonomous Visual Agent Harness & Local Memory Actions ---------------- */
  const refreshStudioMemory = useCallback(async () => {
    try {
      const res = await apiClient.getStudioMemory();
      if (res?.memory) {
        setStudioMemory(res.memory);
      }
    } catch {
      // ignore
    }
  }, []);

  const handleAddStudioMemory = useCallback(
    async (req: {
      category: StudioMemoryCategory;
      contentZh: string;
      promptDirectiveEn?: string;
      pinned?: boolean;
    }) => {
      const res = await apiClient.addStudioMemory(req);
      setStudioMemory(res.memory);
      pushToast('success', '已写入本机长期电商记忆', req.contentZh.slice(0, 42));
    },
    [pushToast],
  );

  const handleTogglePinStudioMemory = useCallback(async (id: string, pinned: boolean) => {
    const res = await apiClient.updateStudioMemory(id, { pinned });
    setStudioMemory(res.memory);
  }, []);

  const handleDeleteStudioMemory = useCallback(
    async (id: string) => {
      const res = await apiClient.deleteStudioMemory(id);
      setStudioMemory(res.memory);
      pushToast('info', '已移除该条本地记忆');
    },
    [pushToast],
  );

  const handleSaveStoreProfile = useCallback(
    async (patch: Partial<StudioStoreProfile>) => {
      const res = await apiClient.updateStoreProfile(patch);
      setStudioMemory(res.memory);
      if (res.storeProfile.defaultBudgetCny) {
        setHarnessBudgetCny(res.storeProfile.defaultBudgetCny);
      }
      if (res.storeProfile.defaultQualityThreshold) {
        setHarnessQualityThreshold(res.storeProfile.defaultQualityThreshold);
      }
      pushToast('success', '店铺长期档案已保存至本机');
    },
    [pushToast],
  );

  const attachHarnessStream = useCallback(
    (runId: string, msgId: string) => {
      const existing = activeHarnessStreamsRef.current.get(runId);
      if (existing) {
        existing.close();
        activeHarnessStreamsRef.current.delete(runId);
      }

      const es = new EventSource(`/api/harness/runs/${encodeURIComponent(runId)}/stream`);
      activeHarnessStreamsRef.current.set(runId, es);

      es.onmessage = (ev) => {
        try {
          const payload = JSON.parse(ev.data) as {
            type?: string;
            run?: HarnessRunView;
            sync?: {
              brandDna?: BrandDnaProfile;
              productBrief?: ProductAnalysisBrief;
              suitePages?: GeneratedSuiteBackdropItem[];
              suiteConsistency?: Record<number, ProductConsistencyResult>;
              detailPage?: DetailPageProjectState;
              switchViewMode?: 'flow_waterfall' | 'suite_grid' | 'detail_html';
            };
          };

          if (payload.run) {
            useStudioStore.getState().updateChatMessage(msgId, {
              harnessRun: payload.run,
              content: payload.run.finalSummaryZh || payload.run.activeLabelZh || '',
            });
          }

          const sync = payload.sync;
          if (sync) {
            if (sync.brandDna) {
              handleApplyExtractedBrandDna(sync.brandDna);
            }
            if (sync.productBrief) {
              useStudioStore.getState().setProductBrief(sync.productBrief);
            }
            if (sync.suitePages && sync.suitePages.length > 0) {
              const curBrief =
                sync.productBrief ??
                useStudioStore.getState().productBrief ??
                createDefaultProductBrief();
              const builtDocs = sync.suitePages.map((item, idx) => {
                const d = assembleSuiteDocumentFromBackdropItem(item, curBrief, idx, {
                  width: 1024,
                  height: 1024,
                });
                if (sync.suiteConsistency?.[idx]) {
                  d.consistencyCheck = sync.suiteConsistency[idx];
                }
                return d;
              });
              useStudioStore.getState().replaceSuitePages(builtDocs, 0);
            } else if (sync.suiteConsistency) {
              const curPages = useStudioStore.getState().suitePages;
              if (curPages.length > 0) {
                const patched = curPages.map((doc, idx) =>
                  sync.suiteConsistency?.[idx]
                    ? { ...doc, consistencyCheck: sync.suiteConsistency[idx] }
                    : doc,
                );
                useStudioStore
                  .getState()
                  .replaceSuitePages(patched, useStudioStore.getState().activePageIndex);
              }
            }
            if (sync.detailPage) {
              setDetailPage(sync.detailPage);
            }
            if (sync.switchViewMode) {
              useStudioStore.getState().setCanvaViewMode(sync.switchViewMode);
            }
          }

          if (
            payload.type === 'run_completed' ||
            payload.type === 'run_failed' ||
            payload.type === 'run_cancelled'
          ) {
            es.close();
            activeHarnessStreamsRef.current.delete(runId);
            void refreshGatewayStatus(true);
            void refreshStudioMemory();
            if (payload.type === 'run_completed') {
              pushToast('success', 'AI 任务已全部验收完成', payload.run?.finalSummaryZh);
            } else if (payload.type === 'run_failed') {
              pushToast('error', '任务执行遇到异常', payload.run?.error);
            }
          }
        } catch {
          // ignore malformed SSE packet
        }
      };

      es.onerror = () => {
        // Keep silent on transient reconnect
      };
    },
    [handleApplyExtractedBrandDna, pushToast, refreshGatewayStatus, refreshStudioMemory],
  );

  const handleCancelHarnessRun = useCallback(async (runId: string) => {
    try {
      const res = await apiClient.cancelHarnessRun(runId);
      const es = activeHarnessStreamsRef.current.get(runId);
      if (es) {
        es.close();
        activeHarnessStreamsRef.current.delete(runId);
      }
      const targetMsg = useStudioStore
        .getState()
        .chatMessages.find((m) => m.harnessRunId === runId);
      if (targetMsg) {
        useStudioStore.getState().updateChatMessage(targetMsg.id, {
          harnessRun: res.run,
        });
      }
    } catch {
      // ignore
    }
  }, []);

  const handleAbortAllActiveTasks = useCallback(
    async (silent = false) => {
      // 1) Immediately abort any in-flight frontend HTTP/SSE request & bump epoch
      taskEpochRef.current += 1;
      if (taskAbortControllerRef.current) {
        try {
          taskAbortControllerRef.current.abort();
        } catch {
          // ignore
        }
        taskAbortControllerRef.current = null;
      }

      // 2) Cancel every active autonomous backend run cleanly
      const store = useStudioStore.getState();
      const activeRunIds = new Set<string>(activeHarnessStreamsRef.current.keys());
      for (const m of store.chatMessages) {
        if (
          m.kind === 'harness_run' &&
          m.harnessRunId &&
          m.harnessRun &&
          ['planning', 'running', 'verifying', 'repairing'].includes(m.harnessRun.status)
        ) {
          activeRunIds.add(m.harnessRunId);
        }
      }
      await Promise.all(Array.from(activeRunIds).map((id) => handleCancelHarnessRun(id)));

      // 3) Reset all running UI locks and stop any spinning suite_progress cards
      for (const m of useStudioStore.getState().chatMessages) {
        if (
          m.kind === 'suite_progress' &&
          m.progressItems?.some((it) => it.status === 'running' || it.status === 'pending')
        ) {
          useStudioStore.getState().updateChatMessage(m.id, {
            content: '已手动终止',
            progressItems: m.progressItems.map((it) =>
              it.status === 'done' ? it : { ...it, status: 'failed' },
            ),
          });
        }
      }
      useStudioStore.getState().setSuiteGenerating(false);
      useStudioStore.getState().setProcessing(false, null);
      setRegeneratingPageIndex(null);
      setDetailStreamState((prev) => (prev.active ? { ...prev, active: false } : prev));

      if (!silent) {
        useStudioStore.getState().appendChatMessage({
          role: 'assistant',
          kind: 'plain',
          content: '已终止当前任务，你可以直接发新指令或重新传图。',
        });
        pushToast('info', '已终止当前任务', '前后端执行已立即停止');
      }
    },
    [handleCancelHarnessRun, pushToast],
  );

  const launchHarnessMissionInternal = useCallback(
    async (goal: string, alreadyLoggedUserMessage: boolean) => {
      // Automatically stop any prior still-running autonomous task before starting a new mission
      if (activeHarnessStreamsRef.current.size > 0) {
        await handleAbortAllActiveTasks(true);
      }
      const store = useStudioStore.getState();
      if (!alreadyLoggedUserMessage) {
        store.appendChatMessage({
          role: 'user',
          kind: 'plain',
          content: goal,
        });
      }

      try {
        const res = await apiClient.startHarnessRun({
          goal,
          maxBudgetCny: harnessBudgetCny,
          qualityThreshold: harnessQualityThreshold,
          callerLabel: 'Kabuda Lumina 助理',
          context: {
            productBrief: store.productBrief,
            referenceImageUrls: store.productBrief?.referenceImageUrls ?? [],
            styleReferenceImageUrl:
              stagedUnderlayUrlRef.current ?? store.productBrief?.styleReferenceImageUrl,
            activeBrandDna: activeBrandDnaRef.current ?? activeBrandDna,
            lightingPreset,
            selectedImageModel: store.selectedImageModel,
            selectedAgentModel: store.selectedAgentModel,
            hasSuitePages: store.suitePages.length > 0,
            suiteCount: store.suitePages.length,
            hasDetailPage: Boolean(detailPage),
            activeViewMode: store.canvaViewMode,
          },
        });
        const msgId = store.appendChatMessage({
          role: 'assistant',
          kind: 'harness_run',
          content: res.run.activeLabelZh || '已启动全自动执行流程...',
          harnessRunId: res.run.id,
          harnessRun: res.run,
        });
        attachHarnessStream(res.run.id, msgId);
      } catch (err) {
        pushToast(
          'error',
          '启动闭环任务失败',
          err instanceof Error ? err.message : String(err),
        );
      }
    },
    [
      activeBrandDna,
      attachHarnessStream,
      detailPage,
      handleAbortAllActiveTasks,
      harnessBudgetCny,
      harnessQualityThreshold,
      lightingPreset,
      pushToast,
    ],
  );

  const handleStartHarnessRun = useCallback(
    async (goal: string) => {
      await launchHarnessMissionInternal(goal, false);
    },
    [launchHarnessMissionInternal],
  );

  const handleResumeHarnessRun = useCallback(
    async (
      runId: string,
      payload: { userReply?: string; uploadedFiles?: File[]; addBudgetCny?: number },
    ) => {
      try {
        const uploadedImageDataUrls: string[] = [];
        if (payload.uploadedFiles?.length) {
          for (const file of payload.uploadedFiles.slice(0, 6)) {
            let dataUrl = await readFileAsDataUrl(file);
            const lower = file.name.toLowerCase();
            if (lower.endsWith('.heic') || lower.endsWith('.heif')) {
              const conv = await apiClient.normalizeUploadedFile({ dataUrl, fileName: file.name });
              dataUrl = conv.imageDataUrl;
            }
            uploadedImageDataUrls.push(dataUrl);
          }
        }
        const res = await apiClient.resumeHarnessRun(runId, {
          userReply: payload.userReply,
          uploadedImageDataUrls: uploadedImageDataUrls.length > 0 ? uploadedImageDataUrls : undefined,
          addBudgetCny: payload.addBudgetCny,
        });
        const targetMsg = useStudioStore
          .getState()
          .chatMessages.find((m) => m.harnessRunId === runId);
        if (targetMsg) {
          useStudioStore.getState().updateChatMessage(targetMsg.id, {
            harnessRun: res.run,
          });
          attachHarnessStream(runId, targetMsg.id);
        }
      } catch (err) {
        pushToast('error', '从断点恢复失败', err instanceof Error ? err.message : String(err));
      }
    },
    [attachHarnessStream, pushToast],
  );

  const runFreeAgentTurn = useCallback(
    async (
      rawText: string,
      attachedItems?: Array<{ file: File; role: 'product' | 'underlay' | 'append_product' }>,
    ) => {
      const text = rawText.trim();
      const hasFiles = Boolean(attachedItems && attachedItems.length > 0);
      if (!text && !hasFiles) return;

      if (
        useStudioStore.getState().isProcessing ||
        useStudioStore.getState().suiteGenerating ||
        activeHarnessStreamsRef.current.size > 0
      ) {
        await handleAbortAllActiveTasks(true);
      }

      const { signal, epoch } = beginCancellableTask();
      const store = useStudioStore.getState();
      store.setAgentChatOpen(true);
      store.setProcessing(true, hasFiles ? '正在看图并思考执行方案...' : 'AI 正在思考...');

      const preparedAttachments: Array<{
        dataUrl: string;
        role: 'product' | 'underlay' | 'append_product';
        name: string;
      }> = [];

      let assistantMsgId = '';
      let liveToolCalls: AgentToolCallTrace[] = [];
      const pendingDetailRebuildBox: {
        current: {
          targetLanguage?: ContentLanguageCode;
          instruction?: string;
          reuseMainPhotos?: boolean;
        } | null;
      } = { current: null };

      try {
        if (attachedItems && attachedItems.length > 0) {
          for (const item of attachedItems.slice(0, 6)) {
            if (signal.aborted) return;
            let raw = await readFileAsDataUrl(item.file);
            const lower = item.file.name.toLowerCase();
            if (lower.endsWith('.heic') || lower.endsWith('.heif')) {
              const conv = await apiClient.normalizeUploadedFile(
                { dataUrl: raw, fileName: item.file.name },
                { signal },
              );
              raw = conv.imageDataUrl;
            }
            const normalized = await normalizeUploadedImageToSquareDataUrl(raw);
            preparedAttachments.push({
              dataUrl: normalized,
              role: item.role,
              name: item.file.name,
            });
          }
        }
        if (signal.aborted) return;

        const roleLabelMap = {
          product: '商品原图',
          underlay: '垫图参考',
          append_product: '补充商品角度',
        } as const;
        const userDisplayText =
          text ||
          preparedAttachments
            .map((a, idx) => `已上传第 ${idx + 1} 张（${roleLabelMap[a.role]}）`)
            .join('、');

        store.appendChatMessage({
          role: 'user',
          kind: 'plain',
          content: userDisplayText,
          ...(preparedAttachments.length > 0
            ? { attachmentThumbs: preparedAttachments.map((a) => a.dataUrl) }
            : {}),
        });

        assistantMsgId = store.appendChatMessage({
          role: 'assistant',
          kind: 'plain',
          content: '',
          toolCalls: [],
          generatedImages: [],
        });

        let liveGeneratedImages: Array<{
          imageUrl: string;
          labelZh: string;
          prompt: string;
          aspectRatio?: string;
          assetId?: string;
        }> = [];
        let gotDone = false;

        const latestStore = useStudioStore.getState();
        const syncedPages = latestStore.getSyncedSuitePages();
        const historyTurns = latestStore.chatMessages
          .filter((m) => m.id !== assistantMsgId && (m.role === 'user' || m.role === 'assistant'))
          .slice(-10)
          .map((m) => ({
            role: m.role as 'user' | 'assistant',
            content: m.content,
          }));

        const recentUploadedProductUrls = (() => {
          const fromBrief = (latestStore.productBrief?.referenceImageUrls ?? []).filter(
            (u) => Boolean(u && !u.startsWith('data:image/svg+xml')),
          );
          if (fromBrief.length > 0) return fromBrief.slice(0, 6);
          const fromChat = [...latestStore.chatMessages]
            .reverse()
            .find(
              (m) =>
                m.role === 'user' &&
                Array.isArray(m.attachmentThumbs) &&
                m.attachmentThumbs.length > 0,
            )?.attachmentThumbs;
          return (fromChat ?? []).slice(0, 6);
        })();

        await apiClient.streamFreeAgentChat(
          {
            message: text,
            history: historyTurns,
            attachments: preparedAttachments.length > 0 ? preparedAttachments : undefined,
            model: latestStore.selectedAgentModel,
            thinkingLevel: latestStore.selectedThinkingLevel,
            workspace: {
              productBrief: latestStore.productBrief,
              activeBrandDna: activeBrandDnaRef.current,
              styleReferenceImageUrl:
                stagedUnderlayUrlRef.current ??
                latestStore.productBrief?.styleReferenceImageUrl ??
                null,
              recentUploadedProductUrls,
              suitePages: syncedPages.map((p, idx) => ({
                pageIndex: idx,
                role: p.suiteRole ?? 'custom',
                title: p.pageTitle ?? `0${idx + 1} 套图`,
                imageUrl: p.layers.find((l) => l.type === 'raster' && l.imageDataUrl)?.imageDataUrl,
                hasTextLayers: p.layers.some((l) => l.type === 'vector_text'),
                consistencyScore: p.consistencyCheck?.score,
              })),
              activePageIndex: latestStore.activePageIndex,
              lightingPreset,
              selectedImageModel: latestStore.selectedImageModel,
              selectedImageResolution: latestStore.selectedImageResolution,
              selectedAgentModel: latestStore.selectedAgentModel,
              canvaViewMode: latestStore.canvaViewMode,
              hasDetailPage: Boolean(
                detailPageRef.current?.sections?.length || detailPageRef.current?.html,
              ),
            },
          },
          {
            onEvent: (event, data) => {
              if (signal.aborted) return;

              if (event === 'tool_start') {
                const trace: AgentToolCallTrace = {
                  id: String(data.id ?? `tc_${Date.now()}`),
                  name: String(data.name ?? ''),
                  labelZh: String(data.labelZh ?? data.name ?? '执行工具'),
                  status: 'running',
                  argsSummary: typeof data.argsSummary === 'string' ? data.argsSummary : undefined,
                  args:
                    data.args && typeof data.args === 'object'
                      ? (data.args as Record<string, unknown>)
                      : undefined,
                };
                liveToolCalls = [...liveToolCalls, trace];
                useStudioStore.getState().updateChatMessage(assistantMsgId, {
                  toolCalls: liveToolCalls,
                });
                useStudioStore
                  .getState()
                  .setProcessing(
                    true,
                    `正在${trace.labelZh}${trace.argsSummary ? `（${trace.argsSummary}）` : ''}...`,
                  );
                // Show live visual darkroom progress directly on the left canvas when the Agent shoots!
                if (trace.name === 'shoot_ecommerce_suite') {
                  useStudioStore.getState().setCanvaViewMode('suite_grid');
                  useStudioStore.getState().setSuiteGenerating(true);
                } else if (trace.name === 'reshoot_single_page') {
                  const idx = Number(
                    trace.args?.pageIndex ?? useStudioStore.getState().activePageIndex ?? 0,
                  );
                  if (Number.isFinite(idx) && idx >= 0) {
                    setRegeneratingPageIndex(idx);
                  }
                }
                return;
              }

              if (event === 'tool_done') {
                const id = String(data.id ?? '');
                const doneToolName = String(data.name ?? '');
                if (doneToolName === 'shoot_ecommerce_suite') {
                  useStudioStore.getState().setSuiteGenerating(false);
                } else if (doneToolName === 'reshoot_single_page') {
                  setRegeneratingPageIndex(null);
                }
                liveToolCalls = liveToolCalls.map((t) =>
                  t.id === id
                    ? {
                        ...t,
                        status:
                          data.status === 'error' || data.status === 'interrupted'
                            ? data.status
                            : 'success',
                        summaryZh: typeof data.summaryZh === 'string' ? data.summaryZh : t.summaryZh,
                        resultSummary:
                          typeof data.resultSummary === 'string'
                            ? data.resultSummary
                            : typeof data.summaryZh === 'string'
                              ? data.summaryZh
                              : t.resultSummary,
                        costCny: typeof data.costCny === 'number' ? data.costCny : t.costCny,
                      }
                    : t,
                );
                useStudioStore.getState().updateChatMessage(assistantMsgId, {
                  toolCalls: liveToolCalls,
                });
                useStudioStore.getState().setProcessing(true, 'AI 正在汇总结果...');
                return;
              }

              if (event === 'workspace_patch') {
                const st = useStudioStore.getState();

                if (data.styleReferenceImageUrl !== undefined) {
                  const nextUrl =
                    typeof data.styleReferenceImageUrl === 'string' && data.styleReferenceImageUrl
                      ? data.styleReferenceImageUrl
                      : undefined;
                  stagedUnderlayUrlRef.current = nextUrl;
                  if (st.productBrief) {
                    st.patchProductBrief({ styleReferenceImageUrl: nextUrl });
                  }
                  if (nextUrl) {
                    void archiveMediaAssetsToVault([
                      {
                        kind: 'chat_underlay',
                        title: '对话挂载参考垫图',
                        imageUrl: nextUrl,
                        projectId: activeProjectIdRef.current,
                        projectTitle: st.productBrief?.productName,
                      },
                    ]).then(() => refreshVaultLists());
                  }
                }

                if (data.brandDna !== undefined) {
                  const nextDna = data.brandDna as BrandDnaProfile | null;
                  if (nextDna?.isCustomExtracted) {
                    handleApplyExtractedBrandDna(nextDna);
                  } else {
                    handleSelectBrandDna(nextDna);
                  }
                }

                if (data.productBrief && typeof data.productBrief === 'object') {
                  st.setProductBrief(data.productBrief as ProductAnalysisBrief);
                } else if (data.briefPatch && typeof data.briefPatch === 'object') {
                  if (!st.productBrief) {
                    st.setProductBrief({
                      ...createDefaultProductBrief(),
                      ...(data.briefPatch as Partial<ProductAnalysisBrief>),
                    });
                  } else {
                    st.patchProductBrief(data.briefPatch as Partial<ProductAnalysisBrief>);
                  }
                }

                if (Array.isArray(data.removeSuiteRoles) && data.removeSuiteRoles.length > 0) {
                  const dropSet = new Set(data.removeSuiteRoles.map(String));
                  const curPages = useStudioStore.getState().getSyncedSuitePages();
                  if (curPages.length > 1) {
                    const kept = curPages.filter(
                      (p) => !p.suiteRole || p.suiteRole === 'custom' || !dropSet.has(p.suiteRole),
                    );
                    if (kept.length > 0 && kept.length < curPages.length) {
                      useStudioStore
                        .getState()
                        .replaceSuitePages(
                          kept,
                          Math.min(useStudioStore.getState().activePageIndex, kept.length - 1),
                        );
                    }
                  }
                }

                if (data.clearTextOverlays === true) {
                  const curPages = useStudioStore.getState().getSyncedSuitePages();
                  if (curPages.length > 0) {
                    const cleaned = curPages.map((p) => ({
                      ...p,
                      layers: p.layers.filter((l) => l.type !== 'vector_text'),
                    }));
                    useStudioStore
                      .getState()
                      .replaceSuitePages(cleaned, useStudioStore.getState().activePageIndex);
                  }
                }

                if (
                  data.updateExistingTextLayers &&
                  typeof data.updateExistingTextLayers === 'object'
                ) {
                  const updText = data.updateExistingTextLayers as {
                    headline?: string;
                    subLine?: string;
                    fontFamily?: string;
                  };
                  const curPages = useStudioStore.getState().getSyncedSuitePages();
                  if (curPages.length > 0) {
                    const localizedPages = curPages.map((p) => {
                      let textIdx = 0;
                      const nextLayers = p.layers.map((l) => {
                        if (l.type !== 'vector_text' || !l.textData) return l;
                        const nextText =
                          textIdx === 0
                            ? updText.headline || l.textData.text
                            : updText.subLine || l.textData.text;
                        textIdx += 1;
                        return {
                          ...l,
                          textData: {
                            ...l.textData,
                            text: nextText,
                            ...(updText.fontFamily ? { fontFamily: updText.fontFamily } : {}),
                          },
                        };
                      });
                      return textIdx > 0 ? { ...p, layers: nextLayers } : p;
                    });
                    useStudioStore
                      .getState()
                      .replaceSuitePages(localizedPages, useStudioStore.getState().activePageIndex);
                  }
                }

                if (
                  data.triggerDetailPageRebuild &&
                  typeof data.triggerDetailPageRebuild === 'object'
                ) {
                  pendingDetailRebuildBox.current = data.triggerDetailPageRebuild as {
                    targetLanguage?: ContentLanguageCode;
                    instruction?: string;
                    reuseMainPhotos?: boolean;
                  };
                }

                if (Array.isArray(data.suitePages) && data.suitePages.length > 0) {
                  const serverPages = data.suitePages as GeneratedSuiteBackdropItem[];
                  const curBrief =
                    (data.productBrief as ProductAnalysisBrief | undefined) ??
                    useStudioStore.getState().productBrief ??
                    createDefaultProductBrief();
                  const builtDocs = serverPages.map((item, idx) =>
                    assembleSuiteDocumentFromBackdropItem(item, curBrief, idx, {
                      width: 512,
                      height: 512,
                    }),
                  );
                  useStudioStore.getState().replaceSuitePages(builtDocs, 0);
                  studioHistory.clear();
                  void archiveMediaAssetsToVault(
                    builtDocs.map((doc, idx) => ({
                      kind: 'generated_suite' as const,
                      title: `${curBrief.productName} · ${doc.pageTitle ?? `第${idx + 1}张`}`,
                      imageUrl:
                        doc.layers.find((l) => l.type === 'raster' && l.imageDataUrl)
                          ?.imageDataUrl ?? '',
                      projectId: activeProjectIdRef.current,
                      projectTitle: curBrief.productName,
                    })),
                  ).then(() => flushActiveProjectToVault());
                }

                if (data.singlePageUpdate && typeof data.singlePageUpdate === 'object') {
                  const upd = data.singlePageUpdate as {
                    pageIndex: number;
                    page: GeneratedSuiteBackdropItem;
                  };
                  const newPhoto = upd.page.compositeImageUrl ?? upd.page.backdropImageUrl;
                  useStudioStore.getState().updateSuitePageAt(upd.pageIndex, (cur) => ({
                    ...cur,
                    consistencyCheck: undefined,
                    layers: cur.layers.map((l) =>
                      l.type === 'raster'
                        ? { ...l, imageDataUrl: newPhoto, originalImageDataUrl: newPhoto }
                        : l,
                    ),
                  }));
                  void flushActiveProjectToVault();
                }

                if (data.consistencyUpdate && typeof data.consistencyUpdate === 'object') {
                  const cu = data.consistencyUpdate as {
                    pageIndex: number;
                    result: import('../types/document').ProductConsistencyResult;
                  };
                  useStudioStore.getState().updateSuitePageAt(cu.pageIndex, (cur) => ({
                    ...cur,
                    consistencyCheck: cu.result,
                  }));
                }

                if (Array.isArray(data.generatedImages) && data.generatedImages.length > 0) {
                  const imgs = data.generatedImages as typeof liveGeneratedImages;
                  liveGeneratedImages = [...liveGeneratedImages, ...imgs];
                  useStudioStore.getState().updateChatMessage(assistantMsgId, {
                    generatedImages: liveGeneratedImages,
                  });
                  void archiveMediaAssetsToVault(
                    imgs.map((im) => ({
                      kind: 'flow_single' as const,
                      title: im.labelZh,
                      imageUrl: im.imageUrl,
                      projectId: activeProjectIdRef.current,
                      projectTitle: useStudioStore.getState().productBrief?.productName,
                    })),
                  ).then(() => refreshVaultLists());
                }

                if (data.browserResearch && typeof data.browserResearch === 'object') {
                  const brPayload =
                    data.browserResearch as import('../types/document').BrowserResearchPayload;
                  useStudioStore.getState().appendChatMessage({
                    role: 'assistant',
                    kind: 'browser_research',
                    content: brPayload.needsUserBrowserAction
                      ? brPayload.userActionHintZh || '网页访问需要登录确认或未提取到真实品牌图'
                      : '已完成网页/品牌视觉 12 维逆向拆解',
                    browserResearch: brPayload,
                  });
                  if (brPayload.extractedBrandDna && brPayload.autoLockedDna && !data.brandDna) {
                    handleApplyExtractedBrandDna(brPayload.extractedBrandDna);
                  }
                }

                if (data.openTool && typeof data.openTool === 'object') {
                  const ot = data.openTool as { action: string; pageIndex?: number };
                  if (ot.action === 'split_resize') {
                    void handleStartSplitResize(ot.pageIndex);
                  } else if (ot.action === 'region_inpaint') {
                    if (typeof ot.pageIndex === 'number') {
                      useStudioStore.getState().switchSuitePage(ot.pageIndex);
                    }
                    useStudioStore.getState().setCanvaViewMode('single');
                    setSingleEditMode('region_inpaint');
                  } else if (ot.action === 'detail_workshop') {
                    handleOpenDetailWorkshop();
                  } else if (ot.action === 'suite_grid') {
                    useStudioStore.getState().setCanvaViewMode('suite_grid');
                  } else if (ot.action === 'flow_waterfall') {
                    useStudioStore.getState().setCanvaViewMode('flow_waterfall');
                  } else if (ot.action === 'single_editor') {
                    if (typeof ot.pageIndex === 'number') {
                      useStudioStore.getState().switchSuitePage(ot.pageIndex);
                    }
                    useStudioStore.getState().setCanvaViewMode('single');
                  }
                }

                if (data.refreshMemory === true) {
                  void refreshStudioMemory();
                }
                return;
              }

              if (event === 'done') {
                gotDone = true;
                const reply =
                  typeof data.reply === 'string' && data.reply.trim()
                    ? data.reply.trim()
                    : '已处理完成。';
                const cost = typeof data.totalCostCny === 'number' ? data.totalCostCny : 0;
                if (cost > 0) {
                  useStudioStore.getState().recordSpend(cost);
                  void refreshGatewayStatus(true);
                }
                useStudioStore.getState().updateChatMessage(assistantMsgId, {
                  content: reply,
                  toolCalls: liveToolCalls,
                  ...(liveGeneratedImages.length > 0 ? { generatedImages: liveGeneratedImages } : {}),
                });
                void flushActiveProjectToVault();
                return;
              }

              if (event === 'error') {
                gotDone = true;
                const errMsg = typeof data.message === 'string' ? data.message : '智能体执行异常';
                useStudioStore.getState().updateChatMessage(assistantMsgId, {
                  content: `执行遇到问题：${errMsg}`,
                  toolCalls: liveToolCalls.map((t) =>
                    t.status === 'running' ? { ...t, status: 'error', summaryZh: errMsg } : t,
                  ),
                });
              }
            },
          },
          signal,
        );

        if (!gotDone && !signal.aborted) {
          useStudioStore.getState().updateChatMessage(assistantMsgId, {
            content: liveToolCalls.length > 0 ? '已按你的要求处理完成。' : '处理完成。',
            toolCalls: liveToolCalls,
          });
        }
      } catch (err) {
        if (signal.aborted || isAbortError(err)) {
          if (assistantMsgId) {
            useStudioStore.getState().updateChatMessage(assistantMsgId, {
              content: '已手动终止。',
              toolCalls: liveToolCalls.map((t) =>
                t.status === 'running'
                  ? { ...t, status: 'interrupted', summaryZh: '已手动终止' }
                  : t,
              ),
            });
          }
          return;
        }
        pushToast(
          'error',
          'AI 助理响应失败',
          err instanceof Error ? err.message : String(err),
        );
      } finally {
        if (epoch === taskEpochRef.current) {
          useStudioStore.getState().setSuiteGenerating(false);
          setRegeneratingPageIndex(null);
          useStudioStore.getState().setProcessing(false, null);
        }
      }
      if (pendingDetailRebuildBox.current && !signal.aborted) {
        const rebuildReq = pendingDetailRebuildBox.current;
        if (rebuildReq.targetLanguage && useStudioStore.getState().productBrief) {
          useStudioStore.getState().patchProductBrief({
            targetLanguage: rebuildReq.targetLanguage,
          });
        }
        void handleStartGenerateDetailPage({
          reuseMainPhotos: rebuildReq.reuseMainPhotos !== false,
          userInstruction: rebuildReq.instruction,
        });
      }
    },
    [
      beginCancellableTask,
      flushActiveProjectToVault,
      handleAbortAllActiveTasks,
      handleApplyExtractedBrandDna,
      handleSelectBrandDna,
      handleStartGenerateDetailPage,
      handleStartSplitResize,
      lightingPreset,
      pushToast,
      refreshGatewayStatus,
      refreshStudioMemory,
      refreshVaultLists,
    ],
  );

  const handleSendAgentChat = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text) return;

      if (/^(?:停止|终止|取消|停下|别跑了|暂停|stop|abort|cancel)$/i.test(text)) {
        await handleAbortAllActiveTasks(false);
        return;
      }

      const store = useStudioStore.getState();

      // Keep pinpoint Detail Page editing when user actively clicked/selected a section in Detail Workshop
      if (
        store.canvaViewMode === 'detail_html' &&
        detailPageRef.current?.sections?.length &&
        !/打开整套总览|返回主图|搜一下|淘宝链接|https?:\/\//i.test(text)
      ) {
        const sections = detailPageRef.current.sections;
        const activeTarget = selectedDetailTargetRef.current;
        let targetSecId = activeTarget?.sectionId ?? null;
        if (!targetSecId) {
          const numMatch = text.match(/第\s*([1-8一二三四五六七八])\s*[屏段块节]/);
          if (numMatch) {
            const zhMap: Record<string, number> = {
              一: 1,
              二: 2,
              三: 3,
              四: 4,
              五: 5,
              六: 6,
              七: 7,
              八: 8,
            };
            const ord = zhMap[numMatch[1]!] ?? Number(numMatch[1]);
            targetSecId = sections[ord - 1]?.id ?? null;
          } else if (/首屏|封面|第一屏|头图/.test(text)) {
            targetSecId = sections[0]?.id ?? null;
          } else if (/卖点|主张|撞色|成分|容量|第二屏/.test(text)) {
            targetSecId =
              sections.find((s) => /卖点|主张|成分|容量|价值|特色/.test(`${s.titleZh}${s.subtitleZh}`))?.id ??
              sections[1]?.id ??
              null;
          } else if (/工艺|微距|细节|材质|质地|第三屏/.test(text)) {
            targetSecId =
              sections.find((s) => s.slotKey === 'PHOTO_MACRO' || /工艺|微距|材质|质地/.test(s.titleZh))?.id ??
              sections[2]?.id ??
              null;
          } else if (/穿搭|上身|场景|佩戴|背法|第四屏/.test(text)) {
            targetSecId =
              sections.find((s) => s.slotKey === 'PHOTO_WEARING' || /穿搭|上身|佩戴|场景/.test(s.titleZh))?.id ??
              sections[3]?.id ??
              null;
          } else if (/尺寸|标尺|参数|规格|克重|链长|第五屏/.test(text)) {
            targetSecId =
              sections.find((s) => s.slotKey === 'PHOTO_SPEC' || /尺寸|参数|规格|尺码/.test(s.titleZh))?.id ??
              sections[Math.min(4, sections.length - 1)]?.id ??
              null;
          } else if (/礼盒|包装|售后|保障|印章|第六屏|尾屏/.test(text)) {
            targetSecId =
              sections.find((s) => s.slotKey === 'PHOTO_GIFT' || /礼盒|包装|保障|售后/.test(s.titleZh))?.id ??
              sections[sections.length - 1]?.id ??
              null;
          }
        }
        if (targetSecId) {
          const secObj = sections.find((s) => s.id === targetSecId);
          const resolvedTarget: DetailPinpointTarget | null =
            activeTarget && activeTarget.sectionId === targetSecId
              ? activeTarget
              : secObj
                ? { mode: 'section', sectionId: secObj.id, sectionTitleZh: secObj.titleZh }
                : null;
          store.appendChatMessage({ role: 'user', kind: 'plain', content: text });
          if (resolvedTarget) {
            setSelectedDetailTarget(resolvedTarget);
            selectedDetailTargetRef.current = resolvedTarget;
          }
          await handleAgentEditDetailSection(targetSecId, text, resolvedTarget);
          return;
        }
      }

      // Everything else goes straight through our ToonFlow-style Free Tool-Calling Agent!
      await runFreeAgentTurn(text);
    },
    [handleAbortAllActiveTasks, handleAgentEditDetailSection, runFreeAgentTurn],
  );

  const handleSubmitChatAttachments = useCallback(
    async (
      items: Array<{ file: File; role: 'product' | 'underlay' | 'append_product' }>,
      rawText: string,
    ) => {
      if (items.length === 0) return;
      await runFreeAgentTurn(rawText, items);
    },
    [runFreeAgentTurn],
  );

  void BUILTIN_JEWELRY_SAMPLES;
  void handleAppendProductRefFiles;
  void buildLocalFallbackChatResponse;

  return {
    toasts,
    dismissToast,
    pushToast,
    commandPaletteOpen,
    setCommandPaletteOpen,
    compareCandidateId,
    setCompareCandidateId,
    lastQaReport,
    lastGenerationLatencyMs,
    refreshGatewayStatus,
    handleImportFiles,
    handleExportPng,
    handleExportSinglePagePng,
    handleExportAllSuitePngs,
    handleExportPsd,
    handleAnalyzeUploadedProduct,
    handleUploadStyleReferenceFile,
    handleClearStyleReference,
    handleSubmitChatAttachments,
    handleAbortAllActiveTasks,
    handleGenerateFullSuite,
    handleGenerateFullSuiteAndDetail,
    handleSaveBrandDnaDefaultRoles,
    handleRegenerateSinglePage,
    handleRemoveSuitePageAndRole,
    handleAddAndShootSingleRole,
    handleClearAllSuiteTextOverlays,
    handleRunAllConsistencyChecks,
    handleAutoFixInconsistency,
    regeneratingPageIndex,
    singleEditMode,
    setSingleEditMode,
    splitSession,
    updateSplitSession,
    handleStartSplitResize,
    handleConfirmSplitReblend,
    handleApplySplitDirectWithoutAi,
    handleCancelSplitResize,
    handleConfirmRegionInpaint,
    handleSendAgentChat,
    activeBrandDna,
    customBrandDnas,
    brandDnaModalOpen,
    setBrandDnaModalOpen,
    extractingBrandDna,
    handleSelectBrandDna,
    handleSaveBrandDnaProfile,
    handleExtractBrandDnaFromFiles,
    handleCreateDefaultBrandDnaFromCurrentProduct,
    handleApplyExtractedBrandDna,
    handleDeleteCustomBrandDna,
    activeProjectId,
    savedProjects,
    savedAssets,
    projectsModalOpen,
    setProjectsModalOpen,
    projectsModalTab,
    openProjectsVaultModal,
    handleCreateNewProject,
    handleSwitchProject,
    handleDeleteProject,
    handleRenameProject,
    handleDuplicateProject,
    handleImportProjectJson,
    handleImportLocalAssets,
    handleDeleteAsset,
    handleBatchDeleteAssets,
    authSession,
    accountModalOpen,
    setAccountModalOpen,
    authLoading,
    handleLoginKabudaAccount,
    handleRegisterKabudaAccount,
    handleBindKabudaApiKey,
    handleRedeemKabudaCard,
    handleLogoutKabuda,
    harnessModeEnabled,
    setHarnessModeEnabled,
    harnessBudgetCny,
    setHarnessBudgetCny,
    harnessQualityThreshold,
    setHarnessQualityThreshold,
    handleStartHarnessRun,
    handleResumeHarnessRun,
    handleCancelHarnessRun,
    studioMemory,
    memoryModalOpen,
    setMemoryModalOpen,
    refreshStudioMemory,
    handleAddStudioMemory,
    handleTogglePinStudioMemory,
    handleDeleteStudioMemory,
    handleSaveStoreProfile,
    handleUseGeneratedAsUnderlay,
    handleSendGeneratedToCanvas,
    lightingPreset,
    handleChangeLightingPreset,
    detailPage,
    detailStreamState,
    selectedDetailTarget,
    detailComposerFocusSeq,
    handleSelectDetailTarget,
    handleDirectEditDetailSectionText,
    handleQuickSendDetailTargetEdit,
    editingDetailSectionId,
    reshootingDetailSlotKey,
    refiningDetailHtml,
    exportingDetailMode,
    handleOpenDetailWorkshop,
    handleTriggerDetailIntake,
    handleUpdateDetailIntakeMessage,
    handleUploadDetailIntakeAsset,
    handleSubmitDetailIntake,
    handleStartGenerateDetailPage,
    handleChangeDetailFontPreset,
    handleUpdateDetailHtmlManual,
    handleRefineDetailHtmlWithAi,
    handleReshootDetailPhotoSlot,
    handleReplaceDetailPhotoSlotLocal,
    handleExportDetailPng,
    handleDownloadDetailHtmlFile,
    handleApplyVisualStyle,
    handleResizePlatform,
    handleRegeneratePageBackdrop,
    runQaJudge,
    runPerceptionDerivation,
    runLocalMatting,
    runDecomposeBg,
    runSvgPromo,
    insertBrandAssetToCanvas,
    promoteAndLockCandidate,
  };
}

/* ============================================================================
 * Resilient Local Rule Planner (Zero-Downtime Offline Fallback for Agent Chat)
 * ============================================================================ */

function buildLocalFallbackChatResponse(
  message: string,
  activePageIndex: number,
  allSnapshots: ReturnType<ReturnType<typeof useStudioStore.getState>['getAllAgentPageSnapshots']>,
): AgentChatResponse {
  let targetIdx: number | undefined;
  const pageNumMatch = message.match(/第\s*([1-9一二三四五])\s*[张页]/);
  if (pageNumMatch) {
    const mapZh: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5 };
    const raw = pageNumMatch[1]!;
    const num = mapZh[raw] ?? Number(raw);
    if (num >= 1 && num <= allSnapshots.length) targetIdx = num - 1;
  } else if (/海报|价格|价签|促销|最后一/.test(message)) {
    const found = allSnapshots.findIndex((s) => s.suiteRole === 'promo_poster');
    if (found !== -1) targetIdx = found;
  } else if (/微距|细节|切面/.test(message)) {
    const found = allSnapshots.findIndex((s) => s.suiteRole === 'macro_detail');
    if (found !== -1) targetIdx = found;
  } else if (/佩戴|上身|手模/.test(message)) {
    const found = allSnapshots.findIndex((s) => s.suiteRole === 'model_wearing');
    if (found !== -1) targetIdx = found;
  } else if (/礼盒|包装/.test(message)) {
    const found = allSnapshots.findIndex((s) => s.suiteRole === 'gift_scene');
    if (found !== -1) targetIdx = found;
  } else if (/首图|封面|主图/.test(message)) {
    const found = allSnapshots.findIndex((s) => s.suiteRole === 'hero_cover');
    if (found !== -1) targetIdx = found;
  }

  const effectiveIdx = targetIdx ?? activePageIndex;
  const snap = allSnapshots[effectiveIdx] ?? allSnapshots[0];
  const commands: StudioCommand[] = [];
  const briefPatch: Partial<ProductAnalysisBrief> = {};

  if (/重新生成|出一套|生成套图|整套/.test(message)) {
    if (/卡地亚|暖金/.test(message)) briefPatch.styleId = 'cartier_warm';
    if (/自然|晨光|日系/.test(message)) briefPatch.styleId = 'natural_morning';
    if (/新中式|东方|翡翠/.test(message)) briefPatch.styleId = 'oriental_jade';
    if (/黑曜石|暗调/.test(message)) briefPatch.styleId = 'obsidian_luxury';
    if (/天猫|淘宝|1:1/.test(message)) briefPatch.platform = 'taobao_1_1';
    if (/小红书|3:4/.test(message)) briefPatch.platform = 'xiaohongshu_3_4';

    return {
      ok: true,
      mode: 'mock',
      model: 'local-director-fallback',
      reply: '好的！已按您的要求更新套图视觉设定，正在为您重新生成整套高奢电商方案...',
      commands: [],
      triggerSuiteGeneration: true,
      briefPatch,
      quickReplies: [
        '把第5张价格改成 ¥1,680',
        '第1张调亮一点换暖金光',
        '切到单页精修第1张',
      ],
      costCny: 0,
    };
  }

  // Price edit
  const priceMatch = message.match(/(?:¥|￥|\b)(\d[\d,]{1,7})/);
  if (priceMatch && /价|¥|￥|改/.test(message) && snap) {
    const formattedPrice = `¥${priceMatch[1]}`;
    briefPatch.suggestedPrice = formattedPrice;
    const priceLayer =
      snap.layers.find(
        (l) =>
          l.type === 'vector_text' &&
          (l.textData?.text.includes('¥') || l.name.includes('价')),
      ) ?? snap.layers.find((l) => l.type === 'vector_text');

    if (priceLayer) {
      commands.push({
        type: 'UPDATE_TEXT_LAYER',
        layerId: priceLayer.id,
        patch: { text: `尊享礼遇价 ${formattedPrice}` },
      });
    } else {
      commands.push({
        type: 'ADD_TEXT_LAYER',
        name: '活动价格签',
        text: `尊享礼遇价 ${formattedPrice}`,
        x: Math.round(snap.width * 0.08),
        y: Math.round(snap.height * 0.82),
        fontSize: 38,
        color: '#11131a',
        backgroundColor: '#e6c27a',
        padding: 16,
        borderRadius: 12,
      });
    }

    return {
      ok: true,
      mode: 'mock',
      model: 'local-director-fallback',
      reply: `已为您将第 ${effectiveIdx + 1} 张的活动价格无损更新为 **${formattedPrice}**（零重绘秒改，商品细节 100% 保持不变）。`,
      targetPageIndex: effectiveIdx,
      commands,
      briefPatch,
      quickReplies: [
        '字号再调大一点',
        '第1张调亮一点换暖金光',
        '打开整套总览看板',
      ],
      costCny: 0,
    };
  }

  // Scale jewelry larger / smaller
  if (/放大|调大|大一点|缩小|小一点/.test(message) && snap) {
    const isShrink = /缩小|小一点/.test(message);
    if (/字/.test(message)) {
      const txt = snap.layers.find((l) => l.type === 'vector_text' && l.textData);
      if (txt?.textData) {
        commands.push({
          type: 'UPDATE_TEXT_LAYER',
          layerId: txt.id,
          patch: {
            fontSize: Math.max(
              14,
              Math.round(txt.textData.fontSize * (isShrink ? 0.86 : 1.18)),
            ),
          },
        });
      }
    } else {
      const subj =
        snap.layers.find((l) => l.role === 'jewelry_subject') ??
        snap.layers.find((l) => l.type === 'raster' && l.role !== 'background');
      if (subj) {
        const factor = isShrink ? 0.88 : 1.15;
        const baseW = subj.naturalWidth ?? 512;
        const baseH = subj.naturalHeight ?? 512;
        const prevW = baseW * subj.transform.scaleX;
        const prevH = baseH * subj.transform.scaleY;
        const nextScaleX = Number((subj.transform.scaleX * factor).toFixed(4));
        const nextScaleY = Number((subj.transform.scaleY * factor).toFixed(4));
        const nextW = baseW * nextScaleX;
        const nextH = baseH * nextScaleY;
        commands.push({
          type: 'MOVE_LAYER',
          layerId: subj.id,
          x: Math.round(subj.transform.x - (nextW - prevW) / 2),
          y: Math.round(subj.transform.y - (nextH - prevH) / 2),
          scaleX: nextScaleX,
          scaleY: nextScaleY,
          rotation: subj.transform.rotation,
        });
      }
    }

    if (commands.length > 0) {
      return {
        ok: true,
        mode: 'mock',
        model: 'local-director-fallback',
        reply: `已为您精准${isShrink ? '缩小' : '放大'}第 ${effectiveIdx + 1} 张的视觉比例！`,
        targetPageIndex: effectiveIdx,
        commands,
        quickReplies: [
          '开启钻石星芒火彩布光预设',
          '把第5张价格改成 ¥1,680',
          '打开整套总览看板',
        ],
        costCny: 0,
      };
    }
  }

  // Lighting / warm / bright / sparkle
  if (/光|亮|暖|星芒|火彩|黑卡/.test(message)) {
    if (/星芒|火彩|钻/.test(message)) {
      commands.push({ type: 'APPLY_RELIGHT_PRESET', presetName: 'diamond_glint' });
    } else if (/暖|卡地亚/.test(message)) {
      commands.push({ type: 'APPLY_RELIGHT_PRESET', presetName: 'editorial_warm' });
    } else if (/黑卡|冷/.test(message)) {
      commands.push({ type: 'APPLY_RELIGHT_PRESET', presetName: 'black_card_metal' });
    } else {
      commands.push({ type: 'APPLY_RELIGHT_PRESET', presetName: 'studio_softbox' });
    }
    if (/亮/.test(message)) {
      commands.push({ type: 'SET_ADJUSTMENTS', patch: { exposure: 0.16 } });
    }

    return {
      ok: true,
      mode: 'mock',
      model: 'local-director-fallback',
      reply: `已为您实时更新第 ${effectiveIdx + 1} 张的 2.5D 影棚布光，同时 CIE Lab 色度锁持续保护真金不偏色！`,
      targetPageIndex: effectiveIdx,
      commands,
      quickReplies: [
        '把戒指稍微放大一点',
        '把第5张价格改成 ¥1,680',
        '打开整套总览看板',
      ],
      costCny: 0,
    };
  }

  // Default helpful response
  return {
    ok: true,
    mode: 'mock',
    model: 'local-director-fallback',
    reply:
      '收到！您可以直接吩咐我改任意一页的文案、价格、大小或影棚光线，例如：**“把第5张价格改成 ¥1,680”**、**“第1张调亮一点换暖金光”**，或者上传新商品图让我为您出一整套 5 张电商图。',
    commands: [],
    quickReplies: [
      '把第5张价格改成 ¥1,680',
      '第1张调亮一点换暖金光',
      '把戒指稍微放大一点',
      '打开整套总览看板',
    ],
    costCny: 0,
  };
}
