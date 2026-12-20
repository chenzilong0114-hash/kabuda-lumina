import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Code2,
  Dna,
  Download,
  FolderArchive,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  LogIn,
  Pencil,
  Plus,
  RefreshCw,
  Scissors,
  Sparkles,
  Sun,
  Upload,
  UserCheck,
  Wrench,
} from 'lucide-react';
import type { KabudaAuthSessionView } from '../services/apiClient';
import type { SavedMediaAsset, SavedStudioProject } from '../services/projectVaultDb';
import { useStudioStore } from '../store/studioStore';
import {
  DEFAULT_SUITE_ROLES,
  ECOMMERCE_PLATFORM_SPECS,
  STUDIO_LIGHTING_PRESETS,
  SUITE_ROLE_SPECS,
  VISUAL_STYLE_SPECS,
  type BrandDnaProfile,
  type StudioLightingPreset,
  type SuiteRole,
} from '../types/document';
import { SuiteDocumentPreview } from './SuiteDocumentPreview';

interface SuiteGridBoardProps {
  regeneratingPageIndex: number | null;
  onUploadProductFiles: (files: File[]) => void;
  onGenerateFullSuite: () => void;
  onRegenerateSinglePage: (pageIndex: number, instruction?: string) => void;
  onAutoFixInconsistency: (pageIndex: number) => void;
  onOpenSplitResizeForPage: (pageIndex: number) => void;
  onExportAllSuitePngs: () => void;
  onExportSinglePagePng: (pageIndex: number) => void;
  lightingPreset: StudioLightingPreset;
  onChangeLightingPreset: (preset: StudioLightingPreset) => void;
  hasDetailPage?: boolean;
  onOpenDetailWorkshop: () => void;
  authSession: KabudaAuthSessionView | null;
  onOpenAccountModal: () => void;
  activeBrandDna: BrandDnaProfile | null;
  onOpenBrandDnaModal: () => void;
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
  },
  {
    industry: '数码潮电',
    title: '极简木石 · 头戴耳机',
    image: '/guides/showcase_audio.jpg',
  },
  {
    industry: '茶饮礼盒',
    title: '东方宣纸 · 青瓷茶礼',
    image: '/guides/showcase_tea.jpg',
  },
  {
    industry: '时尚穿戴',
    title: '云石真丝 · 珍珠项链',
    image: '/guides/showcase_jewelry.jpg',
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
  onRegenerateSinglePage,
  onAutoFixInconsistency,
  onOpenSplitResizeForPage,
  onExportAllSuitePngs,
  onExportSinglePagePng,
  lightingPreset,
  onChangeLightingPreset,
  hasDetailPage,
  onOpenDetailWorkshop,
  authSession,
  onOpenAccountModal,
  activeBrandDna,
  onOpenBrandDnaModal,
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
  const suiteGenerating = useStudioStore((s) => s.suiteGenerating);
  const isProcessing = useStudioStore((s) => s.isProcessing);
  const processingLabel = useStudioStore((s) => s.processingLabel);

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
        <div className="flex items-center justify-between border-b border-[#e6e4dd] bg-white/90 px-6 py-3.5 backdrop-blur-xs">
          <div className="flex items-center gap-3">
            <span className="atelier-agent-orb flex h-6 w-6 items-center justify-center rounded-full bg-[#18181b] text-[11px] text-[#e6c998]">
              ✦
            </span>
            <div>
              <h2 className="text-[14px] font-semibold text-[#18181b]">
                正在为「{productBrief?.productName ?? '当前商品'}」并发显影 {activeRoles.length} 张 2K 电商大片
              </h2>
              <p className="text-[11.5px] text-[#71717a]">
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
              const roleSpec = SUITE_ROLE_SPECS[role] ?? SUITE_ROLE_SPECS.custom;
              const customTitle =
                productBrief?.recommendedRoleSpecs?.[role]?.titleZh ?? roleSpec.titleZh;
              const stageMsg =
                DEVELOPING_STAGE_CAPTIONS[(devTick + idx) % DEVELOPING_STAGE_CAPTIONS.length];

              return (
                <div
                  key={`${role}_${idx}`}
                  className="overflow-hidden rounded-2xl border border-[#e5e2da] bg-white shadow-[0_8px_30px_rgba(0,0,0,0.04)]"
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
                        <Loader2 className="h-4 w-4 animate-spin text-[#9a7748]" />
                      </div>
                      <span className="mt-3 text-[12px] font-semibold text-[#18181b]">
                        {customTitle}
                      </span>
                      <span className="mt-1 text-[11px] text-[#71717a]">{stageMsg}</span>
                    </div>
                  </div>
                  <div className="border-t border-[#efede7] p-3.5">
                    <div className="h-3 w-2/3 rounded-full bg-[#efede7]" />
                    <div className="mt-2 h-2.5 w-full rounded-full bg-[#f6f5f1]" />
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
          setDropActive(true);
        }}
        onDragLeave={() => setDropActive(false)}
        onDrop={(e) => {
          e.preventDefault();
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
          {/* Kabuda Lumina Account, Balance & Brand DNA Status Ribbon */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e6e4dd] bg-white/95 px-4 py-3 shadow-[0_6px_22px_rgba(24,24,27,0.03)]">
            <div className="flex flex-wrap items-center gap-2.5">
              {authSession?.loggedIn ? (
                <button
                  type="button"
                  onClick={onOpenAccountModal}
                  className="inline-flex items-center gap-2 rounded-full bg-[#faf9f6] px-3 py-1.5 text-[12px] text-[#18181b] ring-1 ring-[#e5e2da] hover:ring-[#18181b]"
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  <UserCheck className="h-3.5 w-3.5 text-[#71717a]" />
                  <span className="font-semibold">{authSession.userName || 'Kabuda AI'}</span>
                  <span className="font-mono font-bold text-[#9a7748]">
                    ¥{(authSession.balanceCny ?? 0).toFixed(2)}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onOpenAccountModal}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#18181b] px-4 py-1.5 text-[12px] font-semibold text-white shadow-2xs hover:bg-[#27272a]"
                >
                  <LogIn className="h-3.5 w-3.5 text-[#e6c998]" />
                  <span>登录 / 绑定 Kabuda AI 账号解锁 2K 商业出图</span>
                </button>
              )}

              <button
                type="button"
                onClick={onOpenBrandDnaModal}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#e5e2da] bg-[#faf9f6] px-3 py-1.5 text-[11.5px] font-medium text-[#3f3f46] hover:border-[#18181b] hover:text-[#18181b]"
              >
                <Dna className="h-3.5 w-3.5 text-[#9a7748]" />
                <span>
                  品牌 DNA：{activeBrandDna ? activeBrandDna.brandName : '未锁定（点击选取或拆解）'}
                </span>
              </button>
            </div>

            <div className="flex items-center gap-2 text-[11.5px] text-[#71717a]">
              <button
                type="button"
                onClick={() => onOpenProjectsModal('projects')}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 hover:bg-[#f5f4f0] hover:text-[#18181b]"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span>{savedProjects.length} 个项目</span>
              </button>
              <span className="text-[#d4d0c5]">·</span>
              <button
                type="button"
                onClick={() => onOpenProjectsModal('assets')}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 hover:bg-[#f5f4f0] hover:text-[#18181b]"
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>{savedAssets.length} 张资产</span>
              </button>
            </div>
          </div>

          {/* Drag & Drop Hero Pod */}
          <div
            onClick={() => {
              if (!isProcessing && !productBrief) emptyFileInputRef.current?.click();
            }}
            className={`rounded-3xl border bg-white p-8 text-center shadow-[0_12px_40px_rgba(0,0,0,0.04)] transition-all ${
              dropActive
                ? 'border-2 border-[#18181b] bg-[#faf9f6] scale-[1.01]'
                : 'border-[#e6e4dd] hover:border-[#c8c4b8]'
            } ${!productBrief && !isProcessing ? 'cursor-pointer' : ''}`}
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#18181b] text-white shadow-sm">
              {isProcessing ? (
                <Loader2 className="h-5 w-5 animate-spin text-[#e6c998]" />
              ) : (
                <Upload className="h-5 w-5 text-[#e6c998]" />
              )}
            </div>

            <h1 className="mt-4 text-[21px] font-bold tracking-tight text-[#18181b]">
              {productBrief
                ? `已识别：${productBrief.productName}`
                : '拖入商品实拍图，一键直出主图套图 + 6 屏商业详情页'}
            </h1>
            <p className="mx-auto mt-1.5 max-w-[560px] text-[13px] leading-relaxed text-[#71717a]">
              {productBrief
                ? `AI 已归类为「${productBrief.industryLabel ?? '专属品类'}」并定制了 ${productBrief.selectedRoles.length} 张套图方案，点击下方即可并发渲染。`
                : '全行业电商通用（美妆 · 数码 · 箱包服饰 · 茶饮食品 · 家居 · 饰品）。支持一次拖入 1~6 张多角度手机原图（自动锁实物比例，兼容苹果 .HEIC）。'}
            </p>

            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-[11px] text-[#71717a]">
              <span className="rounded-full bg-[#faf9f6] px-2.5 py-0.5 ring-1 ring-[#e5e2da]">
                ✦ 5 张 2K 商业主图 + 一致性核验
              </span>
              <span className="rounded-full bg-[#faf9f6] px-2.5 py-0.5 ring-1 ring-[#e5e2da]">
                ✦ 拆出调大小 + 圈选局部重绘
              </span>
              <span className="rounded-full bg-[#faf9f6] px-2.5 py-0.5 ring-1 ring-[#e5e2da]">
                ✦ 6 屏淘宝/抖音满幅详情页 · 指哪改哪
              </span>
            </div>

            {productBrief?.referenceImageUrls && productBrief.referenceImageUrls.length > 0 && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                {productBrief.referenceImageUrls.map((url, i) => (
                  <img
                    key={i}
                    src={url}
                    alt={`原图 ${i + 1}`}
                    className="h-16 w-16 rounded-xl border border-[#e5e2da] object-cover shadow-2xs"
                  />
                ))}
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
                    onClick={onGenerateFullSuite}
                    className="flex h-10.5 items-center gap-2 rounded-full bg-[#18181b] px-7 text-[13px] font-semibold text-white shadow-sm transition-all hover:bg-[#27272a] disabled:opacity-45"
                  >
                    {isProcessing ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin text-[#e6c998]" />
                        <span>{processingLabel ?? '处理中...'}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5 text-[#e6c998]" />
                        <span>立即生成 {productBrief.selectedRoles.length} 张电商图</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => emptyFileInputRef.current?.click()}
                    className="h-10.5 rounded-full border border-[#e3e0d8] bg-[#faf9f6] px-5 text-[12.5px] font-medium text-[#3f3f46] hover:border-[#18181b]"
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
                      <Loader2 className="h-4 w-4 animate-spin text-[#e6c998]" />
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
                <span className="text-[12px] font-semibold text-[#18181b]">
                  最近商品项目（点击继续编辑）
                </span>
                <button
                  type="button"
                  onClick={() => onOpenProjectsModal('projects')}
                  className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#71717a] hover:text-[#18181b]"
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
                      className="group flex items-center gap-3 rounded-2xl border border-[#e6e4dd] bg-white p-2.5 text-left transition-all hover:border-[#18181b] hover:shadow-sm"
                    >
                      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[#efede7]">
                        {proj.coverThumbUrl ? (
                          <img
                            src={proj.coverThumbUrl}
                            alt={proj.title}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-[10px] text-[#a1a1aa]">
                            草稿
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px] font-semibold text-[#18181b]">
                          {proj.title}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px] text-[#71717a]">
                          <span>{proj.suitePages.length} 张主图</span>
                          {hasDetail && (
                            <span className="rounded-full bg-[#18181b] px-1.5 py-0 text-[9.5px] font-medium text-[#e6c998]">
                              含详情页
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1 text-[10px] text-[#a1a1aa]">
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
                <span className="text-[12px] font-semibold text-[#18181b]">
                  图片资产库（已本地安全归档 {savedAssets.length} 张）
                </span>
                <button
                  type="button"
                  onClick={() => onOpenProjectsModal('assets')}
                  className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#71717a] hover:text-[#18181b]"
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
                    className="group relative aspect-square overflow-hidden rounded-xl border border-[#e6e4dd] bg-[#efede7] hover:border-[#18181b]"
                  >
                    <img
                      src={asset.imageUrl}
                      alt={asset.title}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 4 Real Model-Generated Cross-Industry Commercial Photography Showcases */}
          <div>
            <div className="mb-3 flex items-center justify-between px-1">
              <span className="text-[11.5px] font-semibold tracking-wide text-[#71717a]">
                banana-3 跨行业商业成片质感参考
              </span>
              <span className="text-[11px] text-[#a1a1aa]">
                自动查产品一致性 · 分层改字 · 拆出调大小 · 局部重绘
              </span>
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {REAL_MODEL_SHOWCASES.map((item) => (
                <div
                  key={item.title}
                  className="group overflow-hidden rounded-2xl border border-[#e6e4dd] bg-white shadow-[0_4px_18px_rgba(0,0,0,0.03)]"
                >
                  <div className="aspect-[3/4] overflow-hidden bg-[#efede7]">
                    <img
                      src={item.image}
                      alt={item.title}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-104"
                    />
                  </div>
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-[11.5px] font-medium text-[#18181b]">{item.title}</span>
                    <span className="rounded-full bg-[#f5f4f0] px-2 py-0.5 text-[10px] text-[#71717a]">
                      {item.industry}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    );
  }

  /* ==================== GENERATED 5-CARD SUITE STORYBOARD GRID ==================== */
  return (
    <section
      className="atelier-canvas-dotgrid flex min-h-0 flex-1 flex-col overflow-hidden"
      aria-label="全套电商图总览"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e6e4dd] bg-white/92 px-6 py-3 backdrop-blur-xs">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {productBrief?.industryLabel && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#f6f1e7] px-2.5 py-0.5 text-[11px] font-semibold text-[#8c6a3d]">
                {productBrief.industryLabel}
              </span>
            )}
            <h2 className="truncate text-[14.5px] font-semibold text-[#18181b]">
              {productBrief?.productName ?? '当前商品套图'}
            </h2>
            <span className="text-[12px] text-[#8c8c96]">
              · {activePlatformSpec?.shortLabelZh ?? `${doc.width}×${doc.height}`}
              {activeStyleSpec ? ` · ${activeStyleSpec.labelZh}` : ''}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            title="商业影棚光影质感预设（主图重拍、新生成与详情页底图同步生效）"
            className="flex h-8.5 items-center gap-1.5 rounded-full border border-[#e3e0d8] bg-[#faf9f6] px-3 text-[11.5px] font-medium text-[#18181b]"
          >
            <Sun className="h-3.5 w-3.5 text-[#9a7748]" />
            <select
              value={lightingPreset}
              disabled={isProcessing}
              onChange={(e) => onChangeLightingPreset(e.target.value as StudioLightingPreset)}
              className="bg-transparent text-[11.5px] font-medium text-[#18181b] outline-none"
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
            className="flex h-8.5 items-center gap-1.5 rounded-full border border-[#d6d2c6] bg-white px-3.5 text-[12px] font-semibold text-[#18181b] transition-all hover:border-[#18181b] hover:bg-[#faf9f6]"
          >
            <Code2 className="h-3.5 w-3.5 text-[#9a7748]" />
            <span>{hasDetailPage ? '查看详情页' : '制作详情页'}</span>
          </button>

          <button
            type="button"
            disabled={isProcessing}
            onClick={onExportAllSuitePngs}
            className="flex h-8.5 items-center gap-1.5 rounded-full bg-[#18181b] px-4 text-[12px] font-semibold text-white transition-all hover:bg-[#27272a] disabled:opacity-45"
          >
            <FolderArchive className="h-3.5 w-3.5" />
            <span>打包下载全部 {syncedPages.length} 张</span>
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-6">
        <div className="mx-auto grid max-w-[1480px] grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
          {syncedPages.map((page, idx) => {
            const role: SuiteRole = page.suiteRole ?? 'custom';
            const roleSpec = SUITE_ROLE_SPECS[role] ?? SUITE_ROLE_SPECS.custom;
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
                    : 'border-[#e5e2da] shadow-[0_6px_22px_rgba(0,0,0,0.04)] hover:border-[#b8b4a6]'
                }`}
              >
                <div
                  onClick={() => {
                    switchSuitePage(idx);
                    setCanvaViewMode('single');
                  }}
                  className="atelier-photo-reveal relative cursor-pointer overflow-hidden border-b border-[#efede7]"
                >
                  <SuiteDocumentPreview doc={page} />

                  {/* Top-Left Number Pill */}
                  <div className="pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-1.5">
                    <span className="rounded-full bg-white/92 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-[#18181b] shadow-xs backdrop-blur-md">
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
                      className="flex h-7 items-center gap-1 rounded-full bg-white/92 px-2.5 text-[10.5px] font-semibold text-[#18181b] shadow-xs backdrop-blur-md hover:bg-[#18181b] hover:text-white"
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
                  </div>

                  {/* Real VLM Product Consistency Verification Pill */}
                  {consistency && (
                    <div
                      className="absolute inset-x-2.5 bottom-2.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {consistency.checking ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/92 px-2.5 py-1 text-[10.5px] font-medium text-[#52525b] shadow-sm backdrop-blur-md">
                          <Loader2 className="h-3 w-3 animate-spin text-[#9a7748]" />
                          <span>正在核验产品一致性...</span>
                        </span>
                      ) : consistency.passed ? (
                        <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-white/94 px-2.5 py-1 text-[10.5px] font-medium text-[#059669] shadow-sm ring-1 ring-[#a7f3d0] backdrop-blur-md">
                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                          <span className="truncate">
                            一致性 {consistency.score}% · {consistency.summaryZh}
                          </span>
                        </span>
                      ) : (
                        <div className="flex w-full items-center justify-between gap-1.5 rounded-xl bg-[#fffbeb]/96 px-2.5 py-1.5 text-[10.5px] text-[#92400e] shadow-md ring-1 ring-[#fcd34d] backdrop-blur-md">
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
                            className="flex shrink-0 items-center gap-1 rounded-full bg-[#18181b] px-2.5 py-0.5 text-[10px] font-semibold text-white hover:bg-[#27272a]"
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
                      <span className="mt-2.5 text-[12px] font-semibold text-[#18181b]">
                        正在重拍这一张...
                      </span>
                      <span className="mt-0.5 text-[10.5px] text-[#71717a]">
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
                      <span className="shrink-0 font-mono text-[10px] text-[#8c8c96]">
                        {page.width}×{page.height}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[#71717a]">
                      {cardDesc}
                    </p>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => onRegenerateSinglePage(idx)}
                      className="flex items-center justify-center gap-1 rounded-xl border border-[#e5e2da] bg-[#faf9f6] py-2 text-[11.5px] font-medium text-[#3f3f46] transition-colors hover:border-[#18181b] hover:text-[#18181b] disabled:opacity-45"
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
                      className="flex items-center justify-center gap-1 rounded-xl bg-[#18181b] py-2 text-[11.5px] font-semibold text-white transition-colors hover:bg-[#27272a]"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>编辑 / 调大小</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}

          <button
            type="button"
            onClick={() => {
              addBlankOrClonedSuitePage({ cloneCurrent: true });
              setCanvaViewMode('single');
            }}
            className="flex min-h-[260px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#d4d0c5] bg-white/60 p-6 text-center transition-all hover:border-[#18181b] hover:bg-white"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#f5f4f0] text-[#18181b]">
              <Plus className="h-5 w-5" />
            </div>
            <span className="mt-3 text-[12.5px] font-semibold text-[#18181b]">
              新增一张扩展图
            </span>
            <span className="mt-1 max-w-[170px] text-[11px] leading-relaxed text-[#8c8c96]">
              复制当前商品继续制作详情图或规格对比卡
            </span>
          </button>
        </div>
      </div>
    </section>
  );
};
