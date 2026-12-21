import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Dna,
  Download,
  Eraser,
  FolderArchive,
  Globe,
  Loader2,
  LogIn,
  Pencil,
  Plus,
  RefreshCw,
  Scissors,
  Sparkles,
  Sun,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import type { KabudaAuthSessionView } from '../services/apiClient';
import type { SavedMediaAsset, SavedStudioProject } from '../services/projectVaultDb';
import { toLocalThumbUrl } from '../services/localMediaUrl';
import { useStudioStore } from '../store/studioStore';
import {
  ALL_PRESET_SUITE_ROLES,
  CONTENT_LANGUAGE_SPECS,
  DEFAULT_SUITE_ROLES,
  ECOMMERCE_PLATFORM_SPECS,
  EXTENDED_SUITE_ROLES,
  getSuiteRoleSpec,
  STUDIO_LIGHTING_PRESETS,
  VISUAL_STYLE_SPECS,
  type BrandDnaProfile,
  type ContentLanguageCode,
  type StudioLightingPreset,
  type SuiteRole,
} from '../types/document';
import { MASTER_BRAND_DNA_PRESETS } from '../data/brandDnaPresets';
import { SuiteDocumentPreview } from './SuiteDocumentPreview';

interface SuiteGridBoardProps {
  regeneratingPageIndex: number | null;
  onUploadProductFiles: (files: File[]) => void;
  onGenerateFullSuite: () => void;
  onGenerateFullSuiteAndDetail: () => void;
  onRegenerateSinglePage: (pageIndex: number, instruction?: string) => void;
  onRemoveSuitePageAndRole: (pageIndex: number) => void;
  onAddAndShootSingleRole: (role: SuiteRole) => void;
  onClearAllSuiteTextOverlays: () => void;
  onAutoFixInconsistency: (pageIndex: number) => void;
  onOpenSplitResizeForPage: (pageIndex: number) => void;
  onExportAllSuitePngs: () => void;
  onExportSinglePagePng: (pageIndex: number) => void;
  lightingPreset: StudioLightingPreset;
  onChangeLightingPreset: (preset: StudioLightingPreset) => void;
  hasDetailPage?: boolean;
  detailStreaming?: boolean;
  detailStreamProgress?: number;
  detailStreamLabel?: string;
  detailPreviewPhotos?: string[];
  detailSectionCount?: number;
  onGenerateDetailPageNow: () => void;
  onOpenDetailWorkshop: () => void;
  authSession: KabudaAuthSessionView | null;
  onOpenAccountModal: () => void;
  activeBrandDna: BrandDnaProfile | null;
  onSelectBrandDna: (dna: BrandDnaProfile) => void;
  onSaveBrandDnaDefaultRoles: (roles: SuiteRole[]) => void;
  onOpenBrandDnaModal: () => void;
  onEditActiveBrandDna: () => void;
  onEditSpecificBrandDna: (dna: BrandDnaProfile) => void;
  onCreateDefaultBrandDnaFromCurrentProduct: () => void;
  extractingBrandDna?: boolean;
  savedProjects: SavedStudioProject[];
  savedAssets: SavedMediaAsset[];
  onSwitchProject: (projectId: string) => void;
  onOpenProjectsModal: (tab: 'projects' | 'assets') => void;
}

const REAL_MODEL_SHOWCASES = [
  {
    industry: '美妆护肤',
    title: '晨光洞石 · 植萃精华',
    image: '/guides/showcase_skincare.jpg',
    brandDnaId: 'dna_aesop_botanical',
  },
  {
    industry: '数码潮电',
    title: '极简木石 · 头戴耳机',
    image: '/guides/showcase_audio.jpg',
    brandDnaId: 'dna_apple_precision',
  },
  {
    industry: '茶饮礼盒',
    title: '东方宣纸 · 青瓷茶礼',
    image: '/guides/showcase_tea.jpg',
    brandDnaId: 'dna_tosummer_oriental',
  },
  {
    industry: '时尚穿戴',
    title: '云石真丝 · 珍珠项链',
    image: '/guides/showcase_jewelry.jpg',
    brandDnaId: 'dna_marble_silk_jewelry',
  },
];

const DEVELOPING_STAGE_CAPTIONS = [
  '构思商业光影与构图留白...',
  '锚定原图结构、材质与配色...',
  'banana-3 2K 超清渲染显影中...',
  '精细校准边缘阴影与细节质感...',
];

export const SuiteGridBoard: React.FC<SuiteGridBoardProps> = ({
  regeneratingPageIndex,
  onUploadProductFiles,
  onGenerateFullSuite,
  onGenerateFullSuiteAndDetail,
  onRegenerateSinglePage,
  onRemoveSuitePageAndRole,
  onAddAndShootSingleRole,
  onClearAllSuiteTextOverlays,
  onAutoFixInconsistency,
  onOpenSplitResizeForPage,
  onExportAllSuitePngs,
  onExportSinglePagePng,
  lightingPreset,
  onChangeLightingPreset,
  hasDetailPage,
  detailStreaming = false,
  detailStreamProgress = 0,
  detailStreamLabel,
  detailPreviewPhotos = [],
  detailSectionCount = 0,
  onGenerateDetailPageNow,
  onOpenDetailWorkshop,
  authSession,
  onOpenAccountModal,
  activeBrandDna,
  onSelectBrandDna,
  onSaveBrandDnaDefaultRoles,
  onOpenBrandDnaModal,
  onEditActiveBrandDna,
  onEditSpecificBrandDna,
  onCreateDefaultBrandDnaFromCurrentProduct,
  extractingBrandDna = false,
  savedProjects,
  savedAssets,
  onSwitchProject,
  onOpenProjectsModal,
}) => {
  const doc = useStudioStore((s) => s.document);
  const suitePages = useStudioStore((s) => s.suitePages);
  const activePageIndex = useStudioStore((s) => s.activePageIndex);
  const switchSuitePage = useStudioStore((s) => s.switchSuitePage);
  const setCanvaViewMode = useStudioStore((s) => s.setCanvaViewMode);
  const addBlankOrClonedSuitePage = useStudioStore((s) => s.addBlankOrClonedSuitePage);
  const productBrief = useStudioStore((s) => s.productBrief);
  const patchProductBrief = useStudioStore((s) => s.patchProductBrief);
  const suiteGenerating = useStudioStore((s) => s.suiteGenerating);
  const isProcessing = useStudioStore((s) => s.isProcessing);
  const processingLabel = useStudioStore((s) => s.processingLabel);

  const [moreRolesOpen, setMoreRolesOpen] = useState(false);
  const [customShotDraft, setCustomShotDraft] = useState('');
  const [postGenMoreOpen, setPostGenMoreOpen] = useState(false);

  const togglePreGenRole = (role: SuiteRole) => {
    if (!productBrief) return;
    const exists = productBrief.selectedRoles.includes(role);
    let next: SuiteRole[];
    if (exists) {
      if (productBrief.selectedRoles.length <= 1) return;
      next = productBrief.selectedRoles.filter((r) => r !== role);
    } else {
      const presetOrdered = ALL_PRESET_SUITE_ROLES.filter(
        (r) => productBrief.selectedRoles.includes(r) || r === role,
      );
      const customs = productBrief.selectedRoles.filter(
        (r) => !ALL_PRESET_SUITE_ROLES.includes(r as (typeof ALL_PRESET_SUITE_ROLES)[number]),
      );
      next = [...presetOrdered, ...customs];
      if (!next.includes(role)) next.push(role);
    }
    patchProductBrief({ selectedRoles: next });
  };

  const handleAddCustomShot = () => {
    const clean = customShotDraft.trim();
    if (!clean || !productBrief) return;
    const customId = `custom_${Date.now().toString(36)}` as SuiteRole;
    const nextSpecs = {
      ...(productBrief.recommendedRoleSpecs ?? {}),
      [customId]: {
        titleZh: clean.slice(0, 18),
        descZh: clean,
        scenePromptEn: clean,
      },
    };
    patchProductBrief({
      selectedRoles: [...productBrief.selectedRoles, customId],
      recommendedRoleSpecs: nextSpecs,
    });
    setCustomShotDraft('');
  };

  const emptyFileInputRef = React.useRef<HTMLInputElement>(null);
  const [dropActive, setDropActive] = useState(false);
  const [devTick, setDevTick] = useState(0);
  const [devSec, setDevSec] = useState(0);

  useEffect(() => {
    if (!suiteGenerating) {
      setDevTick(0);
      setDevSec(0);
      return;
    }
    const t0 = Date.now();
    const timer = window.setInterval(() => {
      const sec = (Date.now() - t0) / 1000;
      setDevSec(Number(sec.toFixed(1)));
      setDevTick(Math.floor(sec / 4.5));
    }, 250);
    return () => window.clearInterval(timer);
  }, [suiteGenerating]);

  const syncedPages = useMemo(() => {
    if (suitePages.length === 0) return [];
    return suitePages.map((p, idx) => (idx === activePageIndex ? doc : p));
  }, [suitePages, activePageIndex, doc]);

  const activePlatformSpec = productBrief
    ? ECOMMERCE_PLATFORM_SPECS[productBrief.platform]
    : null;
  const activeStyleSpec = productBrief
    ? VISUAL_STYLE_SPECS[productBrief.styleId]
    : null;

  /* ==================== LIVE 5-CARD DARKROOM DEVELOPING STATE ==================== */
  if (suiteGenerating) {
    const activeRoles =
      productBrief?.selectedRoles && productBrief.selectedRoles.length > 0
        ? productBrief.selectedRoles
        : DEFAULT_SUITE_ROLES;

    return (
      <section className="atelier-canvas-dotgrid flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#e5e7eb] bg-white/90 px-6 py-3.5 backdrop-blur-xs">
          <div className="flex items-center gap-3">
            <span className="atelier-agent-orb flex h-6 w-6 items-center justify-center rounded-full bg-[#18181b] text-[14px] text-[#60a5fa]">
              ✦
            </span>
            <div>
              <h2 className="text-[14px] font-semibold text-[#18181b]">
                正在为「{productBrief?.productName ?? '当前商品'}」并发显影 {activeRoles.length} 张 2K 电商大片
              </h2>
              <p className="text-[13px] text-[#71717a]">
                {DEVELOPING_STAGE_CAPTIONS[devTick % DEVELOPING_STAGE_CAPTIONS.length]} · 已耗时{' '}
                <span className="font-mono font-semibold text-[#18181b]">{devSec.toFixed(1)}s</span>
              </p>
            </div>
          </div>
          <div className="w-44 overflow-hidden rounded-full bg-[#e6e3db] h-1.5">
            <div className="atelier-progress-bar h-full w-2/5 rounded-full bg-[#18181b]" />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
            {activeRoles.map((role, idx) => {
              const roleSpec = getSuiteRoleSpec(role);
              const customTitle =
                productBrief?.recommendedRoleSpecs?.[role]?.titleZh ?? roleSpec.titleZh;
              const stageMsg =
                DEVELOPING_STAGE_CAPTIONS[(devTick + idx) % DEVELOPING_STAGE_CAPTIONS.length];

              return (
                <div
                  key={`${role}_${idx}`}
                  className="overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white shadow-[0_8px_30px_rgba(0,0,0,0.04)]"
                >
                  <div
                    className="atelier-developing-surface relative flex flex-col items-center justify-center overflow-hidden"
                    style={{
                      aspectRatio:
                        activePlatformSpec
                          ? `${activePlatformSpec.width} / ${activePlatformSpec.height}`
                          : '3 / 4',
                    }}
                  >
                    <div
                      className="atelier-scan-beam"
                      style={{ animationDelay: `${idx * 0.35}s` }}
                    />
                    <div className="z-10 flex flex-col items-center px-4 text-center">
                      <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/90 shadow-sm ring-1 ring-black/6">
                        <Loader2 className="h-4 w-4 animate-spin text-[#2563eb]" />
                      </div>
                      <span className="mt-3 text-[13.5px] font-semibold text-[#18181b]">
                        {customTitle}
                      </span>
                      <span className="mt-1 text-[14px] text-[#71717a]">{stageMsg}</span>
                    </div>
                  </div>
                  <div className="border-t border-[#eef2f6] p-3.5">
                    <div className="h-3 w-2/3 rounded-full bg-[#eef2f6]" />
                    <div className="mt-2 h-2.5 w-full rounded-full bg-[#f3f5f8]" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    );
  }

  /* ==================== CLEAN EMPTY / BRIEF READY STATE WITH REAL MODEL SHOWCASES ==================== */
  if (syncedPages.length === 0) {
    return (
      <section
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDropActive(true);
        }}
        onDragLeave={() => setDropActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDropActive(false);
          const files = Array.from(e.dataTransfer.files);
          if (files.length > 0) onUploadProductFiles(files);
        }}
        className="atelier-canvas-dotgrid flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-6 py-7 lg:px-10"
      >
        <input
          ref={emptyFileInputRef}
          type="file"
          multiple
          accept="image/*,.heic,.heif"
          className="hidden"
          onChange={(e) => {
            const files = e.target.files ? Array.from(e.target.files) : [];
            if (files.length > 0) onUploadProductFiles(files);
            e.target.value = '';
          }}
        />

        <div className="w-full max-w-[960px] space-y-6 pb-10">
          {/* Compact Status Bar: Login Prompt + Persistent Default Brand DNA Pill */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            {!authSession?.loggedIn ? (
              <button
                type="button"
                onClick={onOpenAccountModal}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#18181b] px-4 py-1.5 text-[13.5px] font-semibold text-white shadow-2xs hover:bg-[#27272a]"
              >
                <LogIn className="h-3.5 w-3.5 text-[#60a5fa]" />
                <span>登录 Kabuda AI 账号解锁 2K 商业出图</span>
              </button>
            ) : (
              <div />
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenBrandDnaModal}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#bfdbfe] bg-[#eff6ff] px-3.5 py-1.5 text-[13px] font-semibold text-[#1d4ed8] hover:border-[#2563eb]"
              >
                <Dna className="h-3.5 w-3.5" />
                <span>
                  {activeBrandDna
                    ? activeBrandDna.brandName.startsWith('默认品牌 DNA')
                      ? activeBrandDna.brandName
                      : `已锁定品牌 DNA：${activeBrandDna.brandName}`
                    : '选择 / 切换品牌 DNA'}
                </span>
              </button>
              <button
                type="button"
                onClick={onEditActiveBrandDna}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#18181b] px-3.5 py-1.5 text-[12.5px] font-semibold text-white shadow-2xs hover:bg-[#27272a]"
              >
                <Pencil className="h-3 w-3 text-[#60a5fa]" />
                <span>
                  {activeBrandDna
                    ? '编辑当前 DNA（加 Logo / 模特 / 包装 / 参数）'
                    : '自定义品牌 DNA（Logo / 模特 / 参数）'}
                </span>
              </button>
              {activeBrandDna && (
                <div className="flex flex-wrap items-center gap-1 text-[11.5px]">
                  {activeBrandDna.brandLogoUrl && (
                    <span className="rounded-full bg-[#f5f3ff] px-2 py-0.5 font-medium text-[#6d28d9]">
                      Logo ✓
                    </span>
                  )}
                  {activeBrandDna.modelReferenceUrl && (
                    <span className="rounded-full bg-[#ecfdf5] px-2 py-0.5 font-medium text-[#047857]">
                      固定模特 ✓
                    </span>
                  )}
                  {activeBrandDna.packagingReferenceUrl && (
                    <span className="rounded-full bg-[#fef3c7] px-2 py-0.5 font-medium text-[#b45309]">
                      包装盒 ✓
                    </span>
                  )}
                </div>
              )}
              {productBrief && (
                <button
                  type="button"
                  disabled={extractingBrandDna || isProcessing}
                  onClick={onCreateDefaultBrandDnaFromCurrentProduct}
                  className="inline-flex items-center gap-1 rounded-full border border-[#e5e7eb] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#3f3f46] hover:border-[#18181b] hover:text-[#18181b] disabled:opacity-50"
                >
                  {extractingBrandDna ? (
                    <Loader2 className="h-3 w-3 animate-spin text-[#2563eb]" />
                  ) : (
                    <Sparkles className="h-3 w-3 text-[#2563eb]" />
                  )}
                  <span>从当前商品沉淀默认 DNA</span>
                </button>
              )}
            </div>
          </div>

          {/* Drag & Drop Hero Pod */}
          <div
            onClick={() => {
              if (!isProcessing && !productBrief) emptyFileInputRef.current?.click();
            }}
            className={`rounded-3xl border bg-white p-8 text-center shadow-[0_12px_40px_rgba(0,0,0,0.04)] transition-all ${
              dropActive
                ? 'border-2 border-[#18181b] bg-[#f8f9fb] scale-[1.01]'
                : 'border-[#e5e7eb] hover:border-[#cbd5e1]'
            } ${!productBrief && !isProcessing ? 'cursor-pointer' : ''}`}
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#18181b] text-white shadow-sm">
              {isProcessing ? (
                <Loader2 className="h-5 w-5 animate-spin text-[#60a5fa]" />
              ) : (
                <Upload className="h-5 w-5 text-[#60a5fa]" />
              )}
            </div>

            <h1 className="mt-4 text-[22px] font-bold tracking-tight text-[#18181b]">
              {productBrief
                ? `已识别：${productBrief.productName}`
                : '拖入商品实拍图，一键直出主图套图 + 6 屏商业详情页'}
            </h1>
            <p className="mx-auto mt-2 max-w-[580px] text-[14px] leading-relaxed text-[#64748b]">
              {productBrief
                ? `AI 已归类为「${productBrief.industryLabel ?? '专属品类'}」并定制了 ${productBrief.selectedRoles.length} 张套图方案，点击下方即可并发渲染。`
                : '全行业电商通用（美妆 · 数码 · 箱包服饰 · 茶饮食品 · 家居 · 饰品）。支持一次拖入 1~6 张多角度手机原图，自动锁定实物真实比例。'}
            </p>

            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 text-[12.5px] font-medium text-[#52525b]">
              <span className="rounded-full bg-[#f8f9fb] px-3 py-1 ring-1 ring-[#e5e7eb]">
                5 张 2K 商业主图 + 一致性核验
              </span>
              <span className="rounded-full bg-[#f8f9fb] px-3 py-1 ring-1 ring-[#e5e7eb]">
                拆出调大小 + 圈选局部重绘
              </span>
              <span className="rounded-full bg-[#f8f9fb] px-3 py-1 ring-1 ring-[#e5e7eb]">
                6 屏淘宝 / 抖音满幅详情页
              </span>
            </div>

            {productBrief?.referenceImageUrls && productBrief.referenceImageUrls.length > 0 && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                {productBrief.referenceImageUrls.map((url, i) => (
                  <img
                    key={i}
                    src={url}
                    alt={`原图 ${i + 1}`}
                    className="h-16 w-16 rounded-xl border border-[#e5e7eb] object-cover shadow-2xs"
                  />
                ))}
              </div>
            )}

            {/* Pre-Generation Brand-DNA Shot Picker (12 Presets + Custom Shots) & Pure No-Text Guard */}
            {productBrief && (
              <div
                className="mx-auto mt-5 max-w-[720px] rounded-2xl border border-[#eef2f6] bg-[#f8f9fb] p-4 text-left"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[13px] font-semibold text-[#18181b]">
                      套图镜头组合（已选 {productBrief.selectedRoles.length} 张 · 全部遵循当前品牌 DNA）
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        patchProductBrief({
                          selectedRoles: ['hero_cover', 'macro_detail', 'model_wearing'],
                        })
                      }
                      className="rounded-full border border-[#e5e7eb] bg-white px-2.5 py-0.5 text-[12px] font-medium text-[#52525b] hover:border-[#18181b] hover:text-[#18181b]"
                    >
                      仅拍 3 张核心
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        patchProductBrief({ selectedRoles: [...DEFAULT_SUITE_ROLES] })
                      }
                      className="rounded-full border border-[#e5e7eb] bg-white px-2.5 py-0.5 text-[12px] font-medium text-[#52525b] hover:border-[#18181b] hover:text-[#18181b]"
                    >
                      默认 5 张
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        patchProductBrief({
                          selectedRoles: [
                            'white_bg_clean',
                            'hero_cover',
                            'macro_detail',
                            'size_scale',
                            'lifestyle_outdoor',
                          ],
                        })
                      }
                      className="rounded-full border border-[#dbeafe] bg-[#eff6ff] px-2.5 py-0.5 text-[12px] font-medium text-[#1d4ed8] hover:border-[#2563eb]"
                    >
                      亚马逊/跨境 5 张
                    </button>
                  </div>
                </div>

                {/* Core 5 + Currently Selected Extended / Custom Shots */}
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {[
                    ...DEFAULT_SUITE_ROLES,
                    ...productBrief.selectedRoles.filter(
                      (r) => !DEFAULT_SUITE_ROLES.includes(r as (typeof DEFAULT_SUITE_ROLES)[number]),
                    ),
                  ].map((role) => {
                    const checked = productBrief.selectedRoles.includes(role);
                    const label =
                      productBrief.recommendedRoleSpecs?.[role]?.titleZh ??
                      getSuiteRoleSpec(role).titleZh;
                    return (
                      <button
                        key={role}
                        type="button"
                        onClick={() => togglePreGenRole(role)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] transition-all ${
                          checked
                            ? 'border-[#18181b] bg-[#18181b] font-medium text-white shadow-2xs'
                            : 'border-[#e5e7eb] bg-white text-[#71717a] hover:border-[#a1a1aa] hover:text-[#18181b]'
                        }`}
                      >
                        {checked ? <Check className="h-3.5 w-3.5 text-[#60a5fa]" /> : <Plus className="h-3.5 w-3.5" />}
                        <span>{label}</span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setMoreRolesOpen((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-full border border-dashed px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                      moreRolesOpen
                        ? 'border-[#2563eb] bg-[#eff6ff] text-[#1d4ed8]'
                        : 'border-[#cbd5e1] bg-white text-[#2563eb] hover:border-[#2563eb] hover:bg-[#eff6ff]'
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{moreRolesOpen ? '收起扩展镜头' : '更多镜头 (7种) / 自定义'}</span>
                  </button>
                </div>

                {/* Expandable 7 Extended E-Commerce Shots + Unlimited Custom Shot Input */}
                {moreRolesOpen && (
                  <div className="mt-3 space-y-2.5 rounded-xl border border-[#e5e7eb] bg-white p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#64748b]">
                      <span>扩展商业镜头（点击即可加入本次拍摄，同样严格套用当前品牌 DNA）：</span>
                      {activeBrandDna && (
                        <button
                          type="button"
                          onClick={() => onSaveBrandDnaDefaultRoles(productBrief.selectedRoles)}
                          className="font-semibold text-[#2563eb] hover:underline"
                        >
                          存为当前品牌 DNA 默认组合
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {EXTENDED_SUITE_ROLES.map((role) => {
                        const checked = productBrief.selectedRoles.includes(role);
                        const spec = getSuiteRoleSpec(role);
                        return (
                          <button
                            key={role}
                            type="button"
                            title={spec.descriptionZh}
                            onClick={() => togglePreGenRole(role)}
                            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] transition-all ${
                              checked
                                ? 'border-[#2563eb] bg-[#eff6ff] font-semibold text-[#1d4ed8]'
                                : 'border-[#e5e7eb] bg-[#f8f9fb] text-[#52525b] hover:border-[#18181b] hover:text-[#18181b]'
                            }`}
                          >
                            {checked ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                            <span>{spec.titleZh}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-1.5 pt-1">
                      <input
                        type="text"
                        value={customShotDraft}
                        onChange={(e) => setCustomShotDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddCustomShot();
                          }
                        }}
                        placeholder="自定义新镜头（如：咖啡馆大理石桌面俯拍 / 礼袋手持随拍）"
                        className="h-8 min-w-0 flex-1 rounded-lg border border-[#e5e7eb] bg-[#f8f9fb] px-2.5 text-[12px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                      />
                      <button
                        type="button"
                        disabled={!customShotDraft.trim()}
                        onClick={handleAddCustomShot}
                        className="h-8 shrink-0 rounded-lg bg-[#18181b] px-3 text-[12px] font-semibold text-white hover:bg-[#27272a] disabled:opacity-40"
                      >
                        + 添加镜头
                      </button>
                    </div>
                  </div>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#e5e7eb]/70 pt-2.5 text-[12.5px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[#64748b]">
                      主图排版：{productBrief.includeOverlayText ? '仅 05 海报加极简标题' : '全部纯净无字（零遮挡）'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        patchProductBrief({
                          includeOverlayText: !productBrief.includeOverlayText,
                        })
                      }
                      className={`rounded-full border px-2.5 py-0.5 text-[12px] font-medium transition-colors ${
                        productBrief.includeOverlayText
                          ? 'border-[#2563eb] bg-[#eff6ff] text-[#1d4ed8]'
                          : 'border-[#e5e7eb] bg-white text-[#52525b] hover:border-[#18181b]'
                      }`}
                    >
                      {productBrief.includeOverlayText ? '切回纯净无字' : '海报加字'}
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-white px-2.5 py-0.5">
                    <Globe className="h-3.5 w-3.5 text-[#2563eb]" />
                    <select
                      aria-label="选择出海目标语言"
                      value={productBrief.targetLanguage ?? 'zh'}
                      onChange={(e) =>
                        patchProductBrief({
                          targetLanguage: e.target.value as ContentLanguageCode,
                        })
                      }
                      className="bg-transparent text-[12px] font-medium text-[#18181b] outline-none"
                    >
                      {(Object.keys(CONTENT_LANGUAGE_SPECS) as ContentLanguageCode[]).map((code) => (
                        <option key={code} value={code}>
                          {CONTENT_LANGUAGE_SPECS[code].labelZh}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            <div
              className="mt-6 flex flex-wrap items-center justify-center gap-2.5"
              onClick={(e) => e.stopPropagation()}
            >
              {productBrief ? (
                <>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={onGenerateFullSuiteAndDetail}
                    className="flex h-10.5 items-center gap-2 rounded-full bg-[#18181b] px-6 text-[13px] font-semibold text-white shadow-sm transition-all hover:bg-[#27272a] disabled:opacity-45"
                  >
                    {isProcessing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin text-[#60a5fa]" />
                        <span>{processingLabel ?? '处理中...'}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5 text-[#60a5fa]" />
                        <span>一键全套（{productBrief.selectedRoles.length} 张主图 + 详情页）</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={onGenerateFullSuite}
                    className="flex h-10.5 items-center gap-1.5 rounded-full border border-[#18181b] bg-white px-5 text-[13px] font-semibold text-[#18181b] transition-all hover:bg-[#f8f9fb] disabled:opacity-45"
                  >
                    <span>仅生成 {productBrief.selectedRoles.length} 张主图</span>
                  </button>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => emptyFileInputRef.current?.click()}
                    className="h-10.5 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-4 text-[13px] font-medium text-[#52525b] hover:border-[#18181b] hover:text-[#18181b]"
                  >
                    重新选图
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => emptyFileInputRef.current?.click()}
                  className="flex h-10.5 items-center gap-2 rounded-full bg-[#18181b] px-7 text-[13px] font-semibold text-white shadow-sm transition-all hover:bg-[#27272a] disabled:opacity-45"
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-[#60a5fa]" />
                      <span>{processingLabel ?? '正在识别商品特征...'}</span>
                    </>
                  ) : (
                    <span>选择或直接拖入商品照片</span>
                  )}
                </button>
              )}
            </div>
          </div>

          {/* Recent Projects Quick-Resume Strip (When Local Vault Has Saved Projects) */}
          {savedProjects.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <span className="text-[13.5px] font-semibold text-[#18181b]">
                  最近商品项目（点击继续编辑）
                </span>
                <button
                  type="button"
                  onClick={() => onOpenProjectsModal('projects')}
                  className="inline-flex items-center gap-1 text-[13px] font-medium text-[#71717a] hover:text-[#18181b]"
                >
                  <span>管理全部 {savedProjects.length} 个项目</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {savedProjects.slice(0, 3).map((proj) => {
                  const hasDetail = Boolean(
                    proj.detailPage?.sections?.length || proj.detailPage?.html,
                  );
                  return (
                    <button
                      key={proj.id}
                      type="button"
                      onClick={() => onSwitchProject(proj.id)}
                      className="group flex items-center gap-3 rounded-2xl border border-[#e5e7eb] bg-white p-2.5 text-left transition-all hover:border-[#18181b] hover:shadow-sm"
                    >
                      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[#eef2f6]">
                        {proj.coverThumbUrl ? (
                          <img
                            src={toLocalThumbUrl(proj.coverThumbUrl, 240)}
                            alt={proj.title}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-[13.5px] text-[#a1a1aa]">
                            草稿
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[14px] font-semibold text-[#18181b]">
                          {proj.title}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[13.5px] text-[#71717a]">
                          <span>{proj.suitePages.length} 张主图</span>
                          {hasDetail && (
                            <span className="rounded-full bg-[#18181b] px-1.5 py-0 text-[13px] font-medium text-[#60a5fa]">
                              含详情页
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1 text-[13.5px] text-[#a1a1aa]">
                          <Clock className="h-2.5 w-2.5" />
                          <span>{new Date(proj.updatedAt).toLocaleDateString('zh-CN')}</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Recent Media Assets Quick Strip */}
          {savedAssets.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <span className="text-[13.5px] font-semibold text-[#18181b]">
                  图片资产库（已本地安全归档 {savedAssets.length} 张）
                </span>
                <button
                  type="button"
                  onClick={() => onOpenProjectsModal('assets')}
                  className="inline-flex items-center gap-1 text-[13px] font-medium text-[#71717a] hover:text-[#18181b]"
                >
                  <span>进入资产管理</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-6">
                {savedAssets.slice(0, 6).map((asset) => (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => onOpenProjectsModal('assets')}
                    title={asset.title}
                    className="group relative aspect-square overflow-hidden rounded-xl border border-[#e5e7eb] bg-[#eef2f6] hover:border-[#18181b]"
                  >
                    <img
                      src={toLocalThumbUrl(asset.imageUrl, 240)}
                      alt={asset.title}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 4 Real Clickable Brand DNA Visual Templates (1-Click Lock Style!) */}
          <div>
            <div className="mb-3 flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <span className="text-[14px] font-semibold text-[#18181b]">
                  品牌 DNA 商业风格模板（点击即套用）
                </span>
                <button
                  type="button"
                  onClick={onOpenBrandDnaModal}
                  className="text-[12.5px] font-medium text-[#2563eb] hover:underline"
                >
                  管理全部品牌 DNA →
                </button>
              </div>
              <span className="text-[12.5px] text-[#71717a]">
                选定风格 → 发商品图 → 5 张主图 + 详情页一套直出
              </span>
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {REAL_MODEL_SHOWCASES.map((item) => {
                const matchedDna = MASTER_BRAND_DNA_PRESETS.find((d) => d.id === item.brandDnaId);
                const isActiveTemplate = Boolean(activeBrandDna && activeBrandDna.id === item.brandDnaId);
                return (
                  <div
                    key={item.title}
                    className={`group relative flex flex-col overflow-hidden rounded-2xl border bg-white text-left shadow-[0_4px_18px_rgba(0,0,0,0.03)] transition-all hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(15,23,42,0.08)] ${
                      isActiveTemplate
                        ? 'border-[#2563eb] ring-2 ring-[#2563eb]/20'
                        : 'border-[#e5e7eb] hover:border-[#18181b]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (matchedDna) onSelectBrandDna(matchedDna);
                      }}
                      className="flex flex-1 flex-col text-left"
                    >
                      <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#eef2f6]">
                        <img
                          src={item.image}
                          alt={item.title}
                          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-104"
                        />
                        {isActiveTemplate ? (
                          <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-[#2563eb] px-2.5 py-1 text-[11.5px] font-semibold text-white shadow-sm">
                            <Check className="h-3 w-3" />
                            <span>当前已套用</span>
                          </span>
                        ) : (
                          <span className="absolute bottom-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#18181b]/88 px-3 py-1 text-[11.5px] font-semibold text-white opacity-0 shadow-sm backdrop-blur-xs transition-opacity group-hover:opacity-100">
                            点击套用该品牌 DNA
                          </span>
                        )}
                      </div>
                      <div className="flex w-full items-center justify-between gap-2 px-3 pt-2.5 pb-1.5">
                        <span className="truncate text-[13.5px] font-semibold text-[#18181b]">
                          {item.title}
                        </span>
                        <span className="shrink-0 rounded-full bg-[#f3f5f8] px-2 py-0.5 text-[11px] font-medium text-[#64748b]">
                          {item.industry}
                        </span>
                      </div>
                    </button>
                    {matchedDna && (
                      <div className="px-3 pb-2.5">
                        <button
                          type="button"
                          onClick={() => onEditSpecificBrandDna(matchedDna)}
                          className={`inline-flex w-full items-center justify-center gap-1 rounded-xl border py-1 text-[11.5px] font-semibold transition-colors ${
                            isActiveTemplate
                              ? 'border-[#2563eb] bg-[#eff6ff] text-[#1d4ed8] hover:bg-[#dbeafe]'
                              : 'border-[#e5e7eb] bg-[#f8f9fb] text-[#52525b] hover:border-[#18181b] hover:text-[#18181b]'
                          }`}
                        >
                          <Pencil className="h-3 w-3" />
                          <span>加 Logo / 固定模特 / 参数</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    );
  }

  /* ==================== GENERATED SUITE STORYBOARD GRID ==================== */
  const hasAnyOverlayText = syncedPages.some((p) =>
    p.layers.some((l) => l.type === 'vector_text'),
  );
  const presentRoleSet = new Set(
    syncedPages.map((p) => p.suiteRole).filter((r): r is SuiteRole => Boolean(r)),
  );
  const missingCoreRoles = DEFAULT_SUITE_ROLES.filter((r) => !presentRoleSet.has(r));
  const missingExtendedRoles = EXTENDED_SUITE_ROLES.filter((r) => !presentRoleSet.has(r));

  return (
    <section
      className="atelier-canvas-dotgrid flex min-h-0 flex-1 flex-col overflow-hidden"
      aria-label="全套电商图总览"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5e7eb] bg-white/92 px-6 py-3 backdrop-blur-xs">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {productBrief?.industryLabel && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#eff6ff] px-2.5 py-0.5 text-[13.5px] font-semibold text-[#1d4ed8]">
                {productBrief.industryLabel}
              </span>
            )}
            <h2 className="truncate text-[14.5px] font-semibold text-[#18181b]">
              {productBrief?.productName ?? '当前商品套图'}
            </h2>
            <span className="text-[13px] text-[#64748b]">
              · {activePlatformSpec?.shortLabelZh ?? `${doc.width}×${doc.height}`}
              {activeStyleSpec ? ` · ${activeStyleSpec.labelZh}` : ''}
            </span>
            <button
              type="button"
              onClick={onOpenBrandDnaModal}
              className="inline-flex items-center gap-1 rounded-full border border-[#bfdbfe] bg-[#eff6ff] px-2.5 py-0.5 text-[12.5px] font-medium text-[#1d4ed8] hover:border-[#2563eb]"
            >
              <Dna className="h-3 w-3" />
              <span>{activeBrandDna ? `默认 DNA：${activeBrandDna.brandName}` : '选择品牌 DNA'}</span>
            </button>
            <button
              type="button"
              onClick={onEditActiveBrandDna}
              className="inline-flex items-center gap-1 rounded-full bg-[#18181b] px-2.5 py-0.5 text-[12px] font-semibold text-white hover:bg-[#27272a]"
              title="编辑当前品牌 DNA：上传品牌 Logo、固定模特、自家包装盒、默认镜头与自定义参数"
            >
              <Pencil className="h-3 w-3 text-[#60a5fa]" />
              <span>编辑 DNA（Logo/模特/参数）</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasAnyOverlayText && (
            <button
              type="button"
              onClick={onClearAllSuiteTextOverlays}
              className="flex h-8.5 items-center gap-1.5 rounded-full border border-[#fecaca] bg-[#fef2f2] px-3 text-[13px] font-semibold text-[#b91c1c] hover:bg-[#fee2e2]"
            >
              <Eraser className="h-3.5 w-3.5" />
              <span>一键清除遮挡文字</span>
            </button>
          )}
          <div
            title="选择主图海报与 6 屏详情页的目标市场语言（支持亚马逊 / TikTok 等多语种）"
            className="flex h-8.5 items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[13px] font-medium text-[#18181b]"
          >
            <Globe className="h-3.5 w-3.5 text-[#2563eb]" />
            <select
              aria-label="套图与详情页目标语言"
              value={productBrief?.targetLanguage ?? 'zh'}
              disabled={isProcessing}
              onChange={(e) =>
                patchProductBrief({
                  targetLanguage: e.target.value as ContentLanguageCode,
                })
              }
              className="bg-transparent text-[13px] font-medium text-[#18181b] outline-none"
            >
              {(Object.keys(CONTENT_LANGUAGE_SPECS) as ContentLanguageCode[]).map((code) => (
                <option key={code} value={code}>
                  {CONTENT_LANGUAGE_SPECS[code].shortLabel}
                </option>
              ))}
            </select>
          </div>
          <div
            title="商业影棚光影质感预设（主图重拍、新生成与详情页底图同步生效）"
            className="flex h-8.5 items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[13px] font-medium text-[#18181b]"
          >
            <Sun className="h-3.5 w-3.5 text-[#2563eb]" />
            <select
              value={lightingPreset}
              disabled={isProcessing}
              onChange={(e) => onChangeLightingPreset(e.target.value as StudioLightingPreset)}
              className="bg-transparent text-[13px] font-medium text-[#18181b] outline-none"
            >
              {(
                [
                  'natural_raking',
                  'luxury_softbox',
                  'sunlit_dappled',
                  'crisp_editorial',
                ] as StudioLightingPreset[]
              ).map((id) => (
                <option key={id} value={id}>
                  光影：{STUDIO_LIGHTING_PRESETS[id].labelZh}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={onOpenDetailWorkshop}
            className="flex h-8.5 items-center gap-1.5 rounded-full border border-[#d6d2c6] bg-white px-3.5 text-[13.5px] font-semibold text-[#18181b] transition-all hover:border-[#18181b] hover:bg-[#f8f9fb]"
          >
            <Code2 className="h-3.5 w-3.5 text-[#2563eb]" />
            <span>{hasDetailPage ? '查看详情页' : '制作详情页'}</span>
          </button>

          <button
            type="button"
            disabled={isProcessing}
            onClick={onExportAllSuitePngs}
            className="flex h-8.5 items-center gap-1.5 rounded-full bg-[#18181b] px-4 text-[13.5px] font-semibold text-white transition-all hover:bg-[#27272a] disabled:opacity-45"
          >
            <FolderArchive className="h-3.5 w-3.5" />
            <span>打包下载全部 {syncedPages.length} 张</span>
          </button>
        </div>
      </div>

      {/* Compact Role Composition Strip: 1-Click Remove Unwanted Shot OR Shoot Only Missing Shot */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#eef2f6] bg-[#f8f9fb]/90 px-6 py-2 text-[12.5px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-medium text-[#64748b]">当前套图组合：</span>
          {syncedPages.map((p, idx) => {
            const label =
              (p.suiteRole && productBrief?.recommendedRoleSpecs?.[p.suiteRole]?.titleZh) ||
              p.pageTitle ||
              `0${idx + 1} 套图`;
            return (
              <span
                key={p.id}
                className="inline-flex items-center gap-1 rounded-full border border-[#e5e7eb] bg-white pl-2.5 pr-1.5 py-0.5 text-[#18181b]"
              >
                <button
                  type="button"
                  onClick={() => {
                    switchSuitePage(idx);
                    setCanvaViewMode('single');
                  }}
                  className="hover:text-[#2563eb]"
                >
                  {label}
                </button>
                {syncedPages.length > 1 && (
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => onRemoveSuitePageAndRole(idx)}
                    title={`移出「${label}」`}
                    className="flex h-4 w-4 items-center justify-center rounded-full text-[#71717a] hover:bg-[#fee2e2] hover:text-[#dc2626]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </span>
            );
          })}
          {missingCoreRoles.map((role) => {
            const label =
              productBrief?.recommendedRoleSpecs?.[role]?.titleZh ??
              getSuiteRoleSpec(role).titleZh;
            return (
              <button
                key={role}
                type="button"
                disabled={isProcessing}
                onClick={() => onAddAndShootSingleRole(role)}
                title={`单独补拍「${label}」（不影响其余已生成成片）`}
                className="inline-flex items-center gap-1 rounded-full border border-dashed border-[#cbd5e1] bg-white/70 px-2.5 py-0.5 text-[#52525b] hover:border-[#2563eb] hover:bg-[#eff6ff] hover:text-[#1d4ed8] disabled:opacity-45"
              >
                <Plus className="h-3 w-3" />
                <span>补拍 {label.replace(/^\d+\s*/, '')}</span>
              </button>
            );
          })}
          {missingExtendedRoles.length > 0 && (
            <button
              type="button"
              onClick={() => setPostGenMoreOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-[#bfdbfe] bg-[#eff6ff] px-2.5 py-0.5 text-[#1d4ed8] hover:border-[#2563eb]"
            >
              <Plus className="h-3 w-3" />
              <span>{postGenMoreOpen ? '收起更多补拍' : `补拍更多镜头 (${missingExtendedRoles.length})`}</span>
            </button>
          )}
          {postGenMoreOpen &&
            missingExtendedRoles.map((role) => {
              const spec = getSuiteRoleSpec(role);
              return (
                <button
                  key={role}
                  type="button"
                  disabled={isProcessing}
                  onClick={() => {
                    setPostGenMoreOpen(false);
                    onAddAndShootSingleRole(role);
                  }}
                  title={spec.descriptionZh}
                  className="inline-flex items-center gap-1 rounded-full border border-[#dbeafe] bg-white px-2.5 py-0.5 text-[#1d4ed8] hover:border-[#2563eb] hover:bg-[#eff6ff] disabled:opacity-45"
                >
                  <Plus className="h-3 w-3" />
                  <span>补拍 {spec.shortTitleZh}</span>
                </button>
              );
            })}
        </div>
        <button
          type="button"
          disabled={extractingBrandDna || isProcessing}
          onClick={onCreateDefaultBrandDnaFromCurrentProduct}
          className="inline-flex items-center gap-1 text-[12px] font-medium text-[#2563eb] hover:underline disabled:opacity-45"
        >
          <Sparkles className="h-3 w-3" />
          <span>将本组调性沉淀为默认品牌 DNA</span>
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-6">
        <div className="mx-auto grid max-w-[1480px] grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
          {syncedPages.map((page, idx) => {
            const role: SuiteRole = page.suiteRole ?? 'custom';
            const roleSpec = getSuiteRoleSpec(role);
            const customRoleMeta = productBrief?.recommendedRoleSpecs?.[role];
            const cardTitle =
              customRoleMeta?.titleZh ??
              page.pageTitle ??
              `${String(idx + 1).padStart(2, '0')} ${roleSpec.shortTitleZh}`;
            const cardDesc =
              customRoleMeta?.descZh ?? page.pageSubtitle ?? roleSpec.descriptionZh;
            const isSelectedPage = idx === activePageIndex;
            const isRegeneratingThis = regeneratingPageIndex === idx;
            const pageNum = String(idx + 1).padStart(2, '0');
            const consistency = page.consistencyCheck;

            return (
              <article
                key={page.id}
                className={`group flex flex-col overflow-hidden rounded-2xl border bg-white transition-all duration-200 ${
                  isSelectedPage
                    ? 'border-[#18181b] ring-1 ring-[#18181b] shadow-[0_14px_34px_rgba(0,0,0,0.08)]'
                    : 'border-[#e5e7eb] shadow-[0_6px_22px_rgba(0,0,0,0.04)] hover:border-[#b8b4a6]'
                }`}
              >
                <div
                  onClick={() => {
                    switchSuitePage(idx);
                    setCanvaViewMode('single');
                  }}
                  className="atelier-photo-reveal relative cursor-pointer overflow-hidden border-b border-[#eef2f6]"
                >
                  <SuiteDocumentPreview doc={page} />

                  {/* Top-Left Number Pill */}
                  <div className="pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-1.5">
                    <span className="rounded-full bg-white/92 px-2.5 py-0.5 font-mono text-[13.5px] font-semibold text-[#18181b] shadow-xs backdrop-blur-md">
                      {pageNum} · {cardTitle.replace(/^\d+\s*/, '')}
                    </span>
                  </div>

                  {/* Top-Right Hover Quick Actions */}
                  <div
                    className="absolute right-2.5 top-2.5 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => onOpenSplitResizeForPage(idx)}
                      title="拆出商品手动调大小"
                      className="flex h-7 items-center gap-1 rounded-full bg-white/92 px-2.5 text-[13.5px] font-semibold text-[#18181b] shadow-xs backdrop-blur-md hover:bg-[#18181b] hover:text-white"
                    >
                      <Scissors className="h-3 w-3" />
                      <span>调大小</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onExportSinglePagePng(idx)}
                      title="下载这张 PNG"
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-white/92 text-[#18181b] shadow-xs backdrop-blur-md hover:bg-[#18181b] hover:text-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    {syncedPages.length > 1 && (
                      <button
                        type="button"
                        disabled={isProcessing}
                        onClick={() => onRemoveSuitePageAndRole(idx)}
                        title="移出这张不需要的图"
                        className="flex h-7 w-7 items-center justify-center rounded-full bg-white/92 text-[#71717a] shadow-xs backdrop-blur-md hover:bg-[#dc2626] hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Real VLM Product Consistency Verification Pill */}
                  {consistency && (
                    <div
                      className="absolute inset-x-2.5 bottom-2.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {consistency.checking ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/92 px-2.5 py-1 text-[13.5px] font-medium text-[#52525b] shadow-sm backdrop-blur-md">
                          <Loader2 className="h-3 w-3 animate-spin text-[#2563eb]" />
                          <span>正在核验产品一致性...</span>
                        </span>
                      ) : consistency.passed ? (
                        <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-white/94 px-2.5 py-1 text-[13.5px] font-medium text-[#059669] shadow-sm ring-1 ring-[#a7f3d0] backdrop-blur-md">
                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                          <span className="truncate">
                            一致性 {consistency.score}% · {consistency.summaryZh}
                          </span>
                        </span>
                      ) : (
                        <div className="flex w-full items-center justify-between gap-1.5 rounded-xl bg-[#fffbeb]/96 px-2.5 py-1.5 text-[13.5px] text-[#92400e] shadow-md ring-1 ring-[#fcd34d] backdrop-blur-md">
                          <div className="flex min-w-0 items-center gap-1">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#d97706]" />
                            <span className="truncate font-medium">
                              {consistency.summaryZh} ({consistency.score}%)
                            </span>
                          </div>
                          <button
                            type="button"
                            disabled={isProcessing}
                            onClick={() => onAutoFixInconsistency(idx)}
                            className="flex shrink-0 items-center gap-1 rounded-full bg-[#18181b] px-2.5 py-0.5 text-[13.5px] font-semibold text-white hover:bg-[#27272a]"
                          >
                            <Wrench className="h-2.5 w-2.5" />
                            <span>修正</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Per-Card Single Re-Shoot Scanning Light Beam Animation */}
                  {isRegeneratingThis && (
                    <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-white/78 backdrop-blur-xs">
                      <div className="atelier-scan-beam" />
                      <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white shadow-md ring-1 ring-black/6">
                        <Loader2 className="h-4.5 w-4.5 animate-spin text-[#18181b]" />
                      </div>
                      <span className="mt-2.5 text-[13.5px] font-semibold text-[#18181b]">
                        正在重拍这一张...
                      </span>
                      <span className="mt-0.5 text-[13.5px] text-[#71717a]">
                        其余图片保持不变
                      </span>
                    </div>
                  )}
                </div>

                {/* Card Footer */}
                <div className="flex flex-1 flex-col justify-between p-3.5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="truncate text-[13px] font-semibold text-[#18181b]">
                        {cardTitle}
                      </h3>
                      <span className="shrink-0 font-mono text-[13.5px] text-[#64748b]">
                        {page.width}×{page.height}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[14px] leading-relaxed text-[#71717a]">
                      {cardDesc}
                    </p>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => onRegenerateSinglePage(idx)}
                      className="flex items-center justify-center gap-1 rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] py-2 text-[13px] font-medium text-[#3f3f46] transition-colors hover:border-[#18181b] hover:text-[#18181b] disabled:opacity-45"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${isRegeneratingThis ? 'animate-spin' : ''}`}
                      />
                      <span>重拍这张</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        switchSuitePage(idx);
                        setCanvaViewMode('single');
                      }}
                      className="flex items-center justify-center gap-1 rounded-xl bg-[#18181b] py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#27272a]"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>编辑 / 调大小</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}

          {/* Dedicated 6-Screen Commercial Detail Page Tile right after Main Photos -> Complete Main + Detail Product Set! */}
          {(() => {
            const detailCardNum = String(syncedPages.length + 1).padStart(2, '0');
            const langShort =
              CONTENT_LANGUAGE_SPECS[productBrief?.targetLanguage ?? 'zh']?.shortLabel ?? '简体中文';
            const cardAspect = activePlatformSpec
              ? `${activePlatformSpec.width} / ${activePlatformSpec.height}`
              : '3 / 4';
            const previewThumbs = detailPreviewPhotos.filter(Boolean).slice(0, 4);

            return (
              <article
                className={`group flex flex-col overflow-hidden rounded-2xl border bg-white transition-all duration-200 ${
                  hasDetailPage
                    ? 'border-[#10b981]/60 ring-1 ring-[#10b981]/25 shadow-[0_8px_28px_rgba(16,185,129,0.08)]'
                    : detailStreaming
                      ? 'border-[#2563eb] ring-1 ring-[#2563eb]/30 shadow-[0_10px_30px_rgba(37,99,235,0.12)]'
                      : 'border-[#bfdbfe] bg-gradient-to-b from-[#f8fbff] to-white shadow-[0_6px_22px_rgba(37,99,235,0.06)] hover:border-[#2563eb] hover:shadow-[0_12px_32px_rgba(37,99,235,0.12)]'
                }`}
              >
                {/* Visual Preview Area (Matches Main Photo Card Aspect Ratio!) */}
                <div
                  onClick={() => {
                    if (hasDetailPage || detailStreaming) {
                      onOpenDetailWorkshop();
                    } else if (!isProcessing) {
                      onGenerateDetailPageNow();
                    }
                  }}
                  style={{ aspectRatio: cardAspect }}
                  className="relative flex cursor-pointer flex-col overflow-hidden border-b border-[#eef2f6] bg-[#f8f9fb]"
                >
                  {/* Top-Left Number & Status Pill */}
                  <div className="pointer-events-none absolute left-2.5 top-2.5 z-20 flex items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[13px] font-semibold shadow-xs backdrop-blur-md ${
                        hasDetailPage
                          ? 'bg-[#ecfdf5]/95 text-[#047857] ring-1 ring-[#a7f3d0]'
                          : 'bg-[#18181b]/90 text-white'
                      }`}
                    >
                      {detailStreaming ? (
                        <Loader2 className="h-3 w-3 animate-spin text-[#60a5fa]" />
                      ) : hasDetailPage ? (
                        <CheckCircle2 className="h-3 w-3 text-[#10b981]" />
                      ) : (
                        <Code2 className="h-3 w-3 text-[#60a5fa]" />
                      )}
                      <span>
                        {detailCardNum} · {hasDetailPage ? '详情页已成套' : '生成详情页'}
                      </span>
                    </span>
                  </div>

                  {detailStreaming ? (
                    <div className="atelier-developing-surface relative flex h-full w-full flex-col items-center justify-center px-5 text-center">
                      <div className="atelier-scan-beam" />
                      <div className="z-10 flex h-11 w-11 items-center justify-center rounded-2xl bg-white shadow-md ring-1 ring-black/6">
                        <Loader2 className="h-5 w-5 animate-spin text-[#2563eb]" />
                      </div>
                      <span className="z-10 mt-3 text-[13.5px] font-semibold text-[#18181b]">
                        正在逐屏搭建 6 屏详情页...
                      </span>
                      <span className="z-10 mt-1 line-clamp-2 text-[12px] text-[#52525b]">
                        {detailStreamLabel || '按品牌 DNA 实时生成商业长图'}
                      </span>
                      <div className="z-10 mt-3 h-1.5 w-36 overflow-hidden rounded-full bg-[#dbeafe]">
                        <div
                          className="h-full rounded-full bg-[#2563eb] transition-all duration-500"
                          style={{ width: `${Math.max(12, detailStreamProgress)}%` }}
                        />
                      </div>
                    </div>
                  ) : hasDetailPage && previewThumbs.length > 0 ? (
                    <div className="relative h-full w-full overflow-hidden bg-[#18181b]">
                      <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-0.5 bg-[#18181b]">
                        {previewThumbs.map((thumb, ti) => (
                          <img
                            key={ti}
                            src={thumb}
                            alt={`详情页第 ${ti + 1} 屏`}
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-104"
                          />
                        ))}
                      </div>
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/45 to-transparent px-3 pb-3 pt-8 text-white">
                        <div className="text-[12.5px] font-semibold">
                          ✓ 已建成 {detailSectionCount || 6} 屏商业详情长图
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-white/80">
                          点击进入指哪改哪 · 支持一键导出 2x 长图/切片
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center bg-[radial-gradient(circle_at_top,_#eff6ff_0%,_#f8f9fb_68%)] p-5 text-center">
                      {/* Mini 6-Screen Vertical Detail Poster Wireframe */}
                      <div className="mb-3.5 w-28 overflow-hidden rounded-xl border border-[#dbeafe] bg-white p-1.5 shadow-sm transition-transform duration-300 group-hover:-translate-y-0.5">
                        <div className="flex h-8 items-center justify-center rounded-md bg-[#18181b] text-[9.5px] font-semibold tracking-wider text-white">
                          01 首屏 KV 封面
                        </div>
                        <div className="mt-1 grid grid-cols-2 gap-1">
                          <div className="rounded bg-[#eff6ff] py-1.5 text-[9px] font-medium text-[#1d4ed8]">
                            02 卖点主张
                          </div>
                          <div className="rounded bg-[#f3f5f8] py-1.5 text-[9px] font-medium text-[#52525b]">
                            03 工艺标注
                          </div>
                        </div>
                        <div className="mt-1 grid grid-cols-3 gap-1">
                          <div className="rounded bg-[#f3f5f8] py-1 text-[8.5px] text-[#64748b]">
                            04 场景
                          </div>
                          <div className="rounded bg-[#f3f5f8] py-1 text-[8.5px] text-[#64748b]">
                            05 标尺
                          </div>
                          <div className="rounded bg-[#18181b]/90 py-1 text-[8.5px] text-[#60a5fa]">
                            06 礼盒
                          </div>
                        </div>
                      </div>
                      <span className="text-[14px] font-bold text-[#18181b]">
                        生成 6 屏商业详情页
                      </span>
                      <span className="mt-1 max-w-[200px] text-[12px] leading-relaxed text-[#64748b]">
                        直接复用左侧 {syncedPages.length} 张主图，按「
                        {activeBrandDna?.brandName?.replace(/^默认品牌 DNA · /, '') ?? '当前风格'}」
                        + {langShort} 形成完整一套
                      </span>
                    </div>
                  )}
                </div>

                {/* Card Footer (Exact Same Rhythm as Main Photo Cards) */}
                <div className="flex flex-1 flex-col justify-between p-3.5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="truncate text-[13px] font-semibold text-[#18181b]">
                        {detailCardNum} 品牌 6 屏详情页
                      </h3>
                      <span className="shrink-0 rounded-full bg-[#eff6ff] px-2 py-0.5 font-mono text-[11.5px] font-semibold text-[#1d4ed8]">
                        {langShort} · 750px
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-[#71717a]">
                      {hasDetailPage
                        ? '已与本套主图配套完成，支持点击任意一屏指哪改哪与一键导出 PNG'
                        : '复用本品主图底图，一键搭建淘宝 / 抖音 / 跨境满幅商业详情长图'}
                    </p>
                  </div>

                  <div className="mt-3">
                    {detailStreaming ? (
                      <button
                        type="button"
                        onClick={onOpenDetailWorkshop}
                        className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#2563eb] py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#1d4ed8]"
                      >
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>查看实时搭建过程</span>
                      </button>
                    ) : hasDetailPage ? (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          disabled={isProcessing}
                          onClick={onGenerateDetailPageNow}
                          className="flex items-center justify-center gap-1 rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] py-2 text-[13px] font-medium text-[#3f3f46] transition-colors hover:border-[#18181b] hover:text-[#18181b] disabled:opacity-45"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>重做详情页</span>
                        </button>
                        <button
                          type="button"
                          onClick={onOpenDetailWorkshop}
                          className="flex items-center justify-center gap-1 rounded-xl bg-[#18181b] py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#27272a]"
                        >
                          <Code2 className="h-3.5 w-3.5 text-[#60a5fa]" />
                          <span>查看 / 精修</span>
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          disabled={isProcessing}
                          onClick={onOpenDetailWorkshop}
                          className="flex items-center justify-center gap-1 rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] py-2 text-[13px] font-medium text-[#3f3f46] transition-colors hover:border-[#18181b] hover:text-[#18181b] disabled:opacity-45"
                        >
                          <Pencil className="h-3 w-3" />
                          <span>先填参数</span>
                        </button>
                        <button
                          type="button"
                          disabled={isProcessing}
                          onClick={onGenerateDetailPageNow}
                          className="flex items-center justify-center gap-1 rounded-xl bg-[#2563eb] py-2 text-[13px] font-semibold text-white shadow-xs transition-colors hover:bg-[#1d4ed8] disabled:opacity-45"
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>生成详情页</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })()}

          <button
            type="button"
            onClick={() => {
              addBlankOrClonedSuitePage({ cloneCurrent: true });
              setCanvaViewMode('single');
            }}
            className="flex min-h-[260px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#d1d5db] bg-white/60 p-6 text-center transition-all hover:border-[#18181b] hover:bg-white"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#f8f9fb] text-[#18181b]">
              <Plus className="h-5 w-5" />
            </div>
            <span className="mt-3 text-[14px] font-semibold text-[#18181b]">
              新增一张主图页
            </span>
            <span className="mt-1 max-w-[170px] text-[13px] leading-relaxed text-[#64748b]">
              复制当前商品继续自由排版或单张精修
            </span>
          </button>
        </div>
      </div>
    </section>
  );
};
