import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Box,
  Check,
  Copy,
  Download,
  ImagePlus,
  Layers,
  LayoutGrid,
  Loader2,
  Paperclip,
  Plug,
  Search,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  apiClient,
  type KabudaAuthSessionView,
  type WorkspaceAssetItem,
} from '../services/apiClient';
import { toFullLocalMediaUrl, toLocalThumbUrl } from '../services/localMediaUrl';
import { useStudioStore } from '../store/studioStore';
import {
  clampImageResolutionForModel,
  estimateImageUnitPriceCny,
  formatCnyUnitPrice,
  getSupportedImageResolutions,
  IMAGE_MODEL_RESOLUTION_SPECS,
  STUDIO_LIGHTING_PRESETS,
  type ImageResolutionTier,
  type StudioLightingPreset,
} from '../types/document';

interface FlowWaterfallStudioProps {
  assets: WorkspaceAssetItem[];
  loadingAssets: boolean;
  authSession: KabudaAuthSessionView | null;
  onRefreshAssets: () => Promise<void>;
  onAssetsCreated: (created: WorkspaceAssetItem[]) => void;
  onAssetDeleted: (assetId: string) => void;
  onSendToSingleEditor: (imageUrl: string, title: string) => void;
  onOpenDirector3D?: (imageUrl: string, title: string) => void;
  onPromoteToEcommerceSuite: (imageUrl: string, title: string) => void;
  onSwitchToEcommerceMode: () => void;
  onOpenAccountModal: () => void;
  onOpenMcpModal: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  onRefreshBalance: () => void;
}

const FLOW_MODELS = [
  { id: 'banana-3', label: 'Banana 3 旗舰', supportsTransparent: true },
  { id: 'banana-pro', label: 'Banana Pro 棚拍', supportsTransparent: true },
  { id: 'banana-2.1', label: 'Banana 2.1 连拍', supportsTransparent: true },
  { id: 'gpt-image-2.6-sunburst-特价', label: 'GPT 2.6 Sunburst 特价', supportsTransparent: true },
  { id: 'gpt-image-2.6-flare-特价', label: 'GPT 2.6 Flare 极速', supportsTransparent: true },
  { id: 'tt-image-2.6', label: 'TT 2.6 透明底/字效', supportsTransparent: true },
  { id: 'doubao-seedream-5-5-261028', label: 'Seedream 5.5 东方美学', supportsTransparent: false },
  { id: 'muse-image', label: 'Muse 超宽幅', supportsTransparent: false },
] as const;

const ASPECT_OPTIONS: Array<{ id: '3:4' | '1:1' | '4:3' | '16:9' | '9:16'; label: string }> = [
  { id: '3:4', label: '3:4 竖版' },
  { id: '1:1', label: '1:1 方图' },
  { id: '4:3', label: '4:3 横版' },
  { id: '16:9', label: '16:9 宽屏' },
  { id: '9:16', label: '9:16 海报' },
];

const CURATED_INSPIRATIONS = [
  {
    id: 'insp_1',
    title: '晨光洞石 · 植萃精华商业大片',
    tag: '美妆静物',
    aspect: 'aspect-[3/4]',
    image: '/guides/showcase_skincare.jpg',
    prompt:
      '极简高奢植萃精华玻璃瓶立于天然浅米色洞石台面，清晨斜射柔光穿过百叶窗投下细腻光斑，水珠微距高光，哈苏中画幅 80mm 商业摄影质感，干净瓷白浅灰留白',
  },
  {
    id: 'insp_2',
    title: '极简木石 · 旗舰头戴耳机',
    tag: '数码潮电',
    aspect: 'aspect-[1/1]',
    image: '/guides/showcase_audio.jpg',
    prompt:
      '钛灰金属质感无线头戴耳机陈列在温润胡桃木与浅灰水磨石几何底座上，45度侧逆光勾勒金属拉丝与哑光皮革轮廓，苹果官网级工业设计棚拍',
  },
  {
    id: 'insp_3',
    title: '东方宣纸 · 青瓷茶礼静物',
    tag: '东方美学',
    aspect: 'aspect-[4/5]',
    image: '/guides/showcase_tea.jpg',
    prompt:
      '宋代天青釉茶器礼盒置于手工宣纸与浅灰青石板之上，一枝细竹投影轻落桌面，清透自然窗光，观夏级东方极简美学大片',
  },
  {
    id: 'insp_4',
    title: '云石真丝 · 珍珠吊坠近景',
    tag: '高奢饰品',
    aspect: 'aspect-[3/4]',
    image: '/guides/showcase_jewelry.jpg',
    prompt:
      '澳白珍珠与18K金锁骨链轻卧在柔褶香槟真丝与冰裂白玉石台面上，120mm 微距浅景深，珠光虹彩细腻通透，高奢杂志静物大片',
  },
];

function aspectToCssClass(aspect?: string): string {
  switch (aspect) {
    case '1:1':
      return 'aspect-square';
    case '4:3':
      return 'aspect-[4/3]';
    case '16:9':
      return 'aspect-[16/9]';
    case '9:16':
      return 'aspect-[9/16]';
    case '4:5':
      return 'aspect-[4/5]';
    default:
      return 'aspect-[3/4]';
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('读取参考图失败'));
    reader.readAsDataURL(file);
  });
}

function triggerDownload(url: string, fileName: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function formatVisibleCardCaption(prompt?: string): string {
  const raw = (prompt ?? '').trim();
  if (!raw) return '';
  // Never leak internal English system prompt boilerplates onto clean gallery cards
  if (
    /^(?:CRITICAL\s+REAL-WORLD|Commercial\s+e-commerce|STRICTLY\s+PRESERVE|Shot\s+on\s+Hasselblad|Brand\s+DNA\s+Art\s+Direction|Persistent\s+Studio|BRAND\s+EXCLUSIVE\s+MODEL|SHOT\s+TYPE:|MANDATORY\s+COMPLETELY\s+NEW)/i.test(
      raw,
    )
  ) {
    return '';
  }
  return raw;
}

export const FlowWaterfallStudio: React.FC<FlowWaterfallStudioProps> = ({
  assets,
  loadingAssets,
  authSession,
  onAssetsCreated,
  onAssetDeleted,
  onSendToSingleEditor,
  onOpenDirector3D,
  onPromoteToEcommerceSuite,
  onSwitchToEcommerceMode,
  onOpenAccountModal,
  onOpenMcpModal,
  onNotify,
  onRefreshBalance,
}) => {
  const model = useStudioStore((s) => s.selectedImageModel);
  const setModel = useStudioStore((s) => s.setSelectedImageModel);
  const resolution = useStudioStore((s) => s.selectedImageResolution);
  const setResolution = useStudioStore((s) => s.setSelectedImageResolution);

  const [prompt, setPrompt] = useState('');
  const [aspectRatio, setAspectRatio] = useState<'3:4' | '1:1' | '4:3' | '16:9' | '9:16'>('3:4');
  const [count, setCount] = useState<1 | 2 | 4>(2);
  const [transparent, setTransparent] = useState(false);
  const [lightingPreset, setLightingPreset] = useState<StudioLightingPreset | 'none'>('none');
  const [refImages, setRefImages] = useState<Array<{ id: string; url: string; label: string }>>([]);
  const [generating, setGenerating] = useState(false);
  const [genSec, setGenSec] = useState(0);
  const [pendingSlots, setPendingSlots] = useState<number>(0);

  const [sourceFilter, setSourceFilter] = useState<'all' | 'flow_ui' | 'mcp' | 'ecommerce'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [lightboxAsset, setLightboxAsset] = useState<WorkspaceAssetItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const refInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!generating) {
      setGenSec(0);
      return;
    }
    const t0 = Date.now();
    const timer = window.setInterval(() => {
      setGenSec(Number(((Date.now() - t0) / 1000).toFixed(1)));
    }, 200);
    return () => window.clearInterval(timer);
  }, [generating]);

  const filteredAssets = useMemo(() => {
    let list = assets;
    if (sourceFilter === 'flow_ui') {
      list = list.filter((a) => a.source === 'flow_ui');
    } else if (sourceFilter === 'mcp') {
      list = list.filter((a) => a.source === 'mcp');
    } else if (sourceFilter === 'ecommerce') {
      list = list.filter((a) => a.kind === 'suite_page' || a.kind === 'detail_page');
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.prompt.toLowerCase().includes(q) ||
          a.model.toLowerCase().includes(q) ||
          (a.callerLabel ?? '').toLowerCase().includes(q) ||
          a.tags.some((t) => t.toLowerCase().includes(q)),
      );
    }
    return list;
  }, [assets, sourceFilter, searchQuery]);

  const mcpCount = useMemo(() => assets.filter((a) => a.source === 'mcp').length, [assets]);

  const handleAddRefFiles = async (files: File[]) => {
    const added: Array<{ id: string; url: string; label: string }> = [];
    for (const file of files.slice(0, Math.max(0, 6 - refImages.length))) {
      try {
        let dataUrl = await readFileAsDataUrl(file);
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.heic') || lower.endsWith('.heif')) {
          const conv = await apiClient.normalizeUploadedFile({ dataUrl, fileName: file.name });
          dataUrl = conv.imageDataUrl;
        }
        added.push({
          id: `ref_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          url: dataUrl,
          label: file.name,
        });
      } catch {
        onNotify('error', `无法读取参考图：${file.name}`);
      }
    }
    if (added.length > 0) {
      setRefImages((prev) => [...prev, ...added].slice(0, 6));
    }
  };

  const handleAttachExistingAssetAsRef = (asset: WorkspaceAssetItem) => {
    setRefImages((prev) => {
      if (prev.some((r) => r.id === asset.id)) return prev;
      return [...prev, { id: asset.id, url: asset.localUrl, label: asset.title }].slice(0, 6);
    });
    onNotify('info', `已将「${asset.title}」加入底部参考图，可直接输入修改指令迭代`);
  };

  const handleGenerate = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = prompt.trim();
    if (!text) {
      onNotify('info', '先在底部输入框描述你想生成的画面，或点击上方灵感卡片填入提示词');
      return;
    }
    if (!authSession?.loggedIn) {
      onOpenAccountModal();
      return;
    }

    setGenerating(true);
    setPendingSlots(count);
    try {
      const refPayload = refImages.map((r) => (r.id.startsWith('ast_') ? r.id : r.url));
      const res = await apiClient.generateFlowImages({
        prompt: text,
        model,
        aspectRatio,
        resolution: activeResolution,
        count,
        transparent,
        lightingPreset,
        refImageDataUrls: refPayload.length > 0 ? refPayload : undefined,
        tags: transparent ? ['透明底PNG', '灵感瀑布流'] : ['灵感瀑布流'],
      });
      onAssetsCreated(res.assets);
      onRefreshBalance();
      onNotify(
        'success',
        `已生成 ${res.assets.length} 张作品（${res.model} · ¥${res.costCny.toFixed(2)} · ${res.latencySec}s）`,
      );
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : '生图失败，请检查余额或稍后重试');
    } finally {
      setGenerating(false);
      setPendingSlots(0);
    }
  };

  const handleDeleteAsset = async (asset: WorkspaceAssetItem) => {
    try {
      await apiClient.deleteWorkspaceAsset(asset.id);
      onAssetDeleted(asset.id);
      if (lightboxAsset?.id === asset.id) setLightboxAsset(null);
      onNotify('info', `已移除作品「${asset.title}」`);
    } catch {
      onNotify('error', '删除失败');
    }
  };

  const handleCopyPath = async (asset: WorkspaceAssetItem) => {
    try {
      await navigator.clipboard.writeText(asset.localFilePath);
      setCopiedId(asset.id);
      onNotify('success', '已复制本机原图文件路径（可直接发给飞书 / OpenClaw / Codex）');
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      onNotify('error', '复制失败');
    }
  };

  const selectedModelMeta = FLOW_MODELS.find((m) => m.id === model) ?? {
    id: model,
    label: model,
    supportsTransparent: true,
  };
  const supportedResolutions = getSupportedImageResolutions(model);
  const activeResolution: ImageResolutionTier = clampImageResolutionForModel(model, resolution);
  const unitPriceCny = estimateImageUnitPriceCny(model, activeResolution);
  const totalEstimatedPriceCny = unitPriceCny * count;
  const activeModelSpec = IMAGE_MODEL_RESOLUTION_SPECS[model];

  return (
    <section
      className="kabuda-flow-stage relative flex min-h-0 flex-1 flex-col overflow-hidden"
      aria-label="Kabuda Flow 灵感瀑布流工作台"
    >
      {/* Top Filter & Mode Bridge Strip */}
      <div className="z-10 flex flex-wrap items-center justify-between gap-3 border-b border-[#e5e7eb] bg-white/85 px-6 py-3 backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['all', `全部作品 (${assets.length})`],
              ['flow_ui', '单图瀑布流'],
              ['mcp', `MCP 远程 (${mcpCount})`],
              ['ecommerce', '电商套图 / 详情页'],
            ] as const
          ).map(([id, label]) => {
            const active = sourceFilter === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSourceFilter(id)}
                className={`flex h-9 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-semibold transition-all ${
                  active
                    ? 'bg-[#18181b] text-white shadow-xs'
                    : 'border border-[#e5e7eb] bg-white text-[#52525b] hover:border-[#2563eb]/45 hover:text-[#18181b]'
                }`}
              >
                {id === 'mcp' && (
                  <Bot className={`h-3.5 w-3.5 ${active ? 'text-[#60a5fa]' : 'text-[#2563eb]'}`} />
                )}
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71717a]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜索作品或标签..."
              className="h-9 w-56 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] pl-9 pr-3.5 text-[13.5px] text-[#18181b] outline-none transition-colors focus:border-[#2563eb] focus:bg-white"
            />
          </div>
        </div>
      </div>

      {/* Main Scrollable Masonry Waterfall Canvas */}
      <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-52 pt-6 lg:px-8">
        <div className="mx-auto max-w-[1520px]">
          {/* Welcome Hero Banner when workspace is fresh (compact & high-taste) */}
          {assets.length === 0 && !generating && (
            <div className="mb-7 rounded-3xl border border-[#e5e7eb] bg-white p-7 shadow-[0_12px_36px_-14px_rgba(15,23,42,0.08)]">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="max-w-2xl">
                  <div className="inline-flex items-center gap-2 rounded-full border border-[#dbeafe] bg-[#eff6ff] px-3 py-1 text-[12.5px] font-semibold text-[#2563eb]">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Kabuda AI · Flow 瀑布流单图工坊 + MCP 飞书智能体载体</span>
                  </div>
                  <h1 className="mt-3 text-[24px] font-bold tracking-tight text-[#18181b]">
                    自由生单图，也能一键做全套电商视觉
                  </h1>
                  <p className="mt-2 text-[14.5px] leading-relaxed text-[#52525b]">
                    在下方悬浮胶囊输入灵感即可批量瀑布流出图（支持 1~6 张参考图、透明底 PNG、1K/2K/4K/8K 按档计费高清直出）；同时支持接入{' '}
                    <strong className="font-semibold text-[#18181b]">飞书 + OpenClaw / DSH / Codex</strong>{' '}
                    通过 MCP 远程出图，成片实时出现在下方瀑布流并落盘回填。
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={onOpenMcpModal}
                    className="flex h-11 items-center gap-2 rounded-full border border-[#dbeafe] bg-[#eff6ff] px-5 text-[14px] font-semibold text-[#1d4ed8] transition-colors hover:border-[#2563eb]"
                  >
                    <Plug className="h-4 w-4" />
                    <span>配置飞书 / MCP 接入</span>
                  </button>
                  <button
                    type="button"
                    onClick={onSwitchToEcommerceMode}
                    className="flex h-11 items-center gap-2 rounded-full bg-[#18181b] px-5 text-[14px] font-semibold text-white transition-colors hover:bg-[#27272a]"
                  >
                    <LayoutGrid className="h-4 w-4 text-[#60a5fa]" />
                    <span>上传商品做 5 张套图</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Masonry Waterfall Grid (Pending Skeletons + Real User/MCP Generated Assets) */}
          {(generating || filteredAssets.length > 0) && (
            <div className="columns-1 gap-5 sm:columns-2 lg:columns-3 xl:columns-4">
              {/* Live Developing Skeleton Cards */}
              {generating &&
                Array.from({ length: pendingSlots }, (_, idx) => (
                  <div
                    key={`pending_${idx}`}
                    className="atelier-fade-up mb-5 break-inside-avoid overflow-hidden rounded-2xl border border-[#bfdbfe] bg-white shadow-[0_8px_28px_-12px_rgba(37,99,235,0.18)]"
                  >
                    <div
                      className={`atelier-developing-surface relative flex flex-col items-center justify-center overflow-hidden ${aspectToCssClass(aspectRatio)}`}
                    >
                      <div
                        className="atelier-scan-beam"
                        style={{ animationDelay: `${idx * 0.35}s` }}
                      />
                      <div className="z-10 flex flex-col items-center px-5 text-center">
                        <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/95 shadow-sm ring-1 ring-[#2563eb]/15">
                          <Loader2 className="h-5 w-5 animate-spin text-[#2563eb]" />
                        </div>
                        <span className="mt-3 text-[14px] font-semibold text-[#18181b]">
                          {selectedModelMeta.label} 正在显影 #{idx + 1}
                        </span>
                        <span className="mt-1 font-mono text-[13px] text-[#52525b]">
                          {activeResolution} · {aspectRatio} · {genSec.toFixed(1)}s
                        </span>
                      </div>
                    </div>
                    <div className="border-t border-[#f1f5f9] p-3.5">
                      <p className="line-clamp-2 text-[13px] text-[#52525b]">{prompt}</p>
                    </div>
                  </div>
                ))}

              {/* Real Persisted & Live-Synced Waterfall Cards */}
              {filteredAssets.map((asset) => (
                <article
                  key={asset.id}
                  className="atelier-fade-up group mb-5 break-inside-avoid overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white shadow-[0_2px_12px_-4px_rgba(15,23,42,0.06)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#2563eb]/45 hover:shadow-[0_16px_36px_-14px_rgba(15,23,42,0.14)]"
                >
                  <div
                    onClick={() => setLightboxAsset(asset)}
                    className={`relative cursor-zoom-in overflow-hidden ${
                      asset.transparent ? 'lumina-checkerboard' : 'bg-[#f1f5f9]'
                    }`}
                  >
                    <img
                      src={asset.transparent ? asset.localUrl : toLocalThumbUrl(asset.localUrl, 640)}
                      alt={asset.title}
                      loading="lazy"
                      decoding="async"
                      className="block h-auto w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                    />

                    {/* Top-Left Source Badge */}
                    <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
                      {asset.source === 'mcp' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#2563eb] px-2.5 py-1 text-[12px] font-semibold text-white shadow-sm">
                          <Bot className="h-3.5 w-3.5" />
                          <span>{asset.callerLabel || 'MCP 远程'}</span>
                        </span>
                      )}
                      {asset.transparent && (
                        <span className="rounded-full bg-white/92 px-2.5 py-0.5 text-[12px] font-semibold text-[#18181b] shadow-xs backdrop-blur-xs">
                          透明底 PNG
                        </span>
                      )}
                    </div>

                    {/* Hover Frosted Action Overlay (Clean Single-Row Controls; Click Image for Full Lightbox) */}
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1.5 bg-gradient-to-t from-[#0f172a]/85 via-[#0f172a]/45 to-transparent p-2.5 pt-10 opacity-0 transition-opacity duration-200 group-hover:opacity-100"
                    >
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleAttachExistingAssetAsRef(asset)}
                          className="flex h-7.5 items-center gap-1 whitespace-nowrap rounded-full bg-white/95 px-2.5 text-[12px] font-semibold text-[#18181b] shadow-xs hover:bg-white"
                        >
                          <ImagePlus className="h-3.5 w-3.5 text-[#2563eb]" />
                          <span>参考</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSendToSingleEditor(asset.localUrl, asset.title)}
                          className="flex h-7.5 items-center gap-1 whitespace-nowrap rounded-full bg-white/95 px-2.5 text-[12px] font-semibold text-[#18181b] shadow-xs hover:bg-white"
                        >
                          <Layers className="h-3.5 w-3.5 text-[#2563eb]" />
                          <span>精修</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onPromoteToEcommerceSuite(asset.localUrl, asset.title)}
                          className="flex h-7.5 items-center gap-1 whitespace-nowrap rounded-full bg-[#2563eb] px-2.5 text-[12px] font-semibold text-white shadow-xs hover:bg-[#1d4ed8]"
                        >
                          <LayoutGrid className="h-3.5 w-3.5" />
                          <span>套图</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        {onOpenDirector3D && (
                          <button
                            type="button"
                            onClick={() => onOpenDirector3D(asset.localUrl, asset.title)}
                            title="3D 导演台（机位 + 棚拍打光）"
                            className="flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-full bg-white/95 text-[#2563eb] hover:bg-white"
                          >
                            <Box className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => triggerDownload(asset.localUrl, asset.fileName)}
                          title="下载高清原图"
                          className="flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-full bg-white/95 text-[#18181b] hover:bg-white"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Clean Porcelain Card Footer */}
                  <div className="px-3.5 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="line-clamp-1 text-[14px] font-semibold text-[#18181b]">
                        {asset.title}
                      </h3>
                      <span className="shrink-0 rounded-full bg-[#f3f5f8] px-2 py-0.5 font-mono text-[11.5px] text-[#52525b]">
                        {asset.aspectRatio}
                      </span>
                    </div>
                    {formatVisibleCardCaption(asset.prompt) && (
                      <p className="mt-1 line-clamp-1 text-[13px] text-[#64748b]">
                        {formatVisibleCardCaption(asset.prompt)}
                      </p>
                    )}
                    <div className="mt-2 flex items-center justify-between text-[12px] text-[#94a3b8]">
                      <span className="truncate font-mono">
                        {asset.model} · {asset.resolution}
                      </span>
                      <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={() => void handleCopyPath(asset)}
                          title="复制本机原图路径"
                          className="rounded-md p-1 text-[#71717a] hover:bg-[#f3f5f8] hover:text-[#2563eb]"
                        >
                          {copiedId === asset.id ? (
                            <Check className="h-3.5 w-3.5 text-[#10b981]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteAsset(asset)}
                          title="删除"
                          className="rounded-md p-1 text-[#71717a] hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Curated High-Taste Inspiration Masonry (Shown when empty or below user works for quick prompt fill) */}
          {!loadingAssets && filteredAssets.length === 0 && !generating && (
            <div>
              <div className="mb-3.5 flex items-center justify-between px-1">
                <span className="text-[14px] font-semibold text-[#18181b]">
                  精选商业灵感样片（点击即可填入同款提示词）
                </span>
                <span className="text-[13px] text-[#71717a]">
                  Banana 3 · 2K 真实出片效果
                </span>
              </div>
              <div className="columns-1 gap-5 sm:columns-2 lg:columns-4">
                {CURATED_INSPIRATIONS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setPrompt(item.prompt);
                      onNotify('info', `已填入「${item.title}」同款提示词，可直接修改并生成`);
                    }}
                    className="group mb-5 block w-full break-inside-avoid overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white text-left shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)] transition-all hover:-translate-y-0.5 hover:border-[#2563eb]/50 hover:shadow-md"
                  >
                    <div className={`overflow-hidden bg-[#f1f5f9] ${item.aspect}`}>
                      <img
                        src={item.image}
                        alt={item.title}
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    </div>
                    <div className="p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[14px] font-semibold text-[#18181b]">{item.title}</span>
                        <span className="shrink-0 rounded-full bg-[#eff6ff] px-2.5 py-0.5 text-[12px] font-medium text-[#2563eb]">
                          {item.tag}
                        </span>
                      </div>
                      <p className="mt-1.5 line-clamp-2 text-[13px] text-[#52525b]">{item.prompt}</p>
                      <div className="mt-2 inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#2563eb]">
                        <Wand2 className="h-3.5 w-3.5" />
                        <span>点击复用提示词</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Signature Google Flow–Inspired Bottom Floating Frosted Command Capsule (Harmonized to Kabuda Porcelain + Cobalt) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center bg-gradient-to-t from-[#f8f9fb] via-[#f8f9fb]/90 to-transparent px-4 pb-5 pt-8">
        <form
          onSubmit={(e) => void handleGenerate(e)}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const files = Array.from(e.dataTransfer.files).filter((f) =>
              f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name),
            );
            if (files.length > 0) void handleAddRefFiles(files);
          }}
          className="pointer-events-auto w-full max-w-[1040px] rounded-[28px] border border-[#d8dee9] bg-white/96 p-3.5 shadow-[0_18px_50px_-14px_rgba(15,23,42,0.18)] backdrop-blur-xl transition-all focus-within:border-[#2563eb] focus-within:shadow-[0_20px_54px_-12px_rgba(37,99,235,0.22)]"
        >
          <input
            ref={refInputRef}
            type="file"
            multiple
            accept="image/*,.heic,.heif"
            className="hidden"
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              if (files.length > 0) void handleAddRefFiles(files);
              e.target.value = '';
            }}
          />

          {/* Attached Reference Images Strip */}
          {refImages.length > 0 && (
            <div className="mb-2.5 flex flex-wrap items-center gap-2 px-1">
              {refImages.map((ref) => (
                <div
                  key={ref.id}
                  className="group relative flex items-center gap-2 rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] p-1 pr-2.5"
                >
                  <img
                    src={toLocalThumbUrl(ref.url, 240)}
                    alt={ref.label}
                    loading="lazy"
                    decoding="async"
                    className="h-10 w-10 rounded-lg object-cover"
                  />
                  <span className="max-w-[110px] truncate text-[12.5px] font-medium text-[#27272a]">
                    {ref.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => setRefImages((prev) => prev.filter((item) => item.id !== ref.id))}
                    className="flex h-5 w-5 items-center justify-center rounded-full bg-[#e5e7eb] text-[#52525b] hover:bg-[#18181b] hover:text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Main Prompt Input */}
          <div className="flex items-start gap-2.5">
            <button
              type="button"
              onClick={() => refInputRef.current?.click()}
              title="添加参考图（支持多图垫图、改图、主体一致性锁定）"
              className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] text-[#52525b] transition-colors hover:border-[#2563eb] hover:bg-[#eff6ff] hover:text-[#2563eb]"
            >
              <Paperclip className="h-4.5 w-4.5" />
            </button>

            <textarea
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void handleGenerate();
                }
              }}
              placeholder="描述你想生成的画面（支持单图灵感、海报、透明底元素，或拖入参考图继续迭代）… ⌘+Enter 立即生成"
              className="min-h-[48px] max-h-[120px] flex-1 resize-none bg-transparent py-2 text-[14.5px] leading-relaxed text-[#18181b] outline-none placeholder:text-[#94a3b8]"
            />

            <button
              type="submit"
              disabled={generating || !prompt.trim()}
              className="mt-0.5 flex h-11 shrink-0 items-center gap-2 rounded-2xl bg-[#18181b] px-5 text-[14px] font-semibold text-white shadow-sm transition-all hover:bg-[#2563eb] disabled:opacity-45"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin text-[#60a5fa]" />
                  <span>显影中 {genSec.toFixed(0)}s</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4 text-[#60a5fa]" />
                  <span>生成</span>
                </>
              )}
            </button>
          </div>

          {/* Crisp Parameter Controls Bar */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#f1f5f9] pt-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                aria-label="选择生图模型"
                className="h-8 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-2.5 text-[12.5px] font-semibold text-[#18181b] outline-none hover:border-[#2563eb]"
              >
                {FLOW_MODELS.map((m) => {
                  const resForModel = clampImageResolutionForModel(m.id, activeResolution);
                  const priceLabel = formatCnyUnitPrice(
                    estimateImageUnitPriceCny(m.id, resForModel),
                  );
                  return (
                    <option key={m.id} value={m.id}>
                      {m.label} ({priceLabel}/张)
                    </option>
                  );
                })}
                {!FLOW_MODELS.some((m) => m.id === model) && (
                  <option value={model}>{model}</option>
                )}
              </select>

              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as typeof aspectRatio)}
                aria-label="选择画面比例"
                className="h-8 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-2.5 text-[12.5px] font-medium text-[#27272a] outline-none hover:border-[#2563eb]"
              >
                {ASPECT_OPTIONS.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>

              <div
                className="flex items-center rounded-full border border-[#e5e7eb] bg-[#f8f9fb] p-0.5"
                title={activeModelSpec?.priceNoteZh ?? '按所选分辨率档位计费'}
              >
                {supportedResolutions.map((resOpt: ImageResolutionTier) => {
                  const tierPrice = formatCnyUnitPrice(estimateImageUnitPriceCny(model, resOpt));
                  const isActive = activeResolution === resOpt;
                  return (
                    <button
                      key={resOpt}
                      type="button"
                      onClick={() => setResolution(resOpt)}
                      title={`${resOpt} · 预估 ${tierPrice}/张`}
                      className={`flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11.5px] font-semibold transition-colors ${
                        isActive
                          ? 'bg-white text-[#18181b] shadow-2xs'
                          : 'text-[#64748b] hover:text-[#18181b]'
                      }`}
                    >
                      <span>{resOpt}</span>
                      <span
                        className={`font-mono text-[10px] font-medium ${
                          isActive ? 'text-[#2563eb]' : 'text-[#94a3b8]'
                        }`}
                      >
                        {tierPrice}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center rounded-full border border-[#e5e7eb] bg-[#f8f9fb] p-0.5">
                {([1, 2, 4] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setCount(n)}
                    className={`rounded-full px-2 py-0.5 text-[12px] font-semibold transition-colors ${
                      count === n
                        ? 'bg-[#18181b] text-white'
                        : 'text-[#64748b] hover:text-[#18181b]'
                    }`}
                  >
                    {n}张
                  </button>
                ))}
              </div>

              {selectedModelMeta.supportsTransparent && (
                <button
                  type="button"
                  onClick={() => setTransparent((v) => !v)}
                  className={`flex h-8 items-center gap-1 rounded-full border px-2.5 text-[12px] font-semibold transition-colors ${
                    transparent
                      ? 'border-[#2563eb] bg-[#eff6ff] text-[#1d4ed8]'
                      : 'border-[#e5e7eb] bg-[#f8f9fb] text-[#52525b] hover:border-[#2563eb]/45'
                  }`}
                >
                  <span>透明底</span>
                </button>
              )}

              <select
                value={lightingPreset}
                onChange={(e) => setLightingPreset(e.target.value as StudioLightingPreset | 'none')}
                aria-label="选择光影质感"
                className="hidden h-8 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-2.5 text-[12px] font-medium text-[#27272a] outline-none hover:border-[#2563eb] lg:block"
              >
                <option value="none">光影：自由</option>
                {(Object.keys(STUDIO_LIGHTING_PRESETS) as StudioLightingPreset[]).map((k) => (
                  <option key={k} value={k}>
                    光影：{STUDIO_LIGHTING_PRESETS[k].labelZh}
                  </option>
                ))}
              </select>
            </div>

            <div
              className="flex shrink-0 items-center gap-1 rounded-full border border-[#dbeafe] bg-[#eff6ff] px-2.5 py-1 font-mono text-[11.5px] font-semibold text-[#1d4ed8]"
              title={activeModelSpec?.priceNoteZh ?? '按分辨率与张数预估费用'}
            >
              <span>预计 {formatCnyUnitPrice(totalEstimatedPriceCny)}</span>
              <span className="text-[#93c5fd]">·</span>
              <span className="text-[#2563eb]">
                {count}×{activeResolution}
              </span>
            </div>
          </div>
        </form>
      </div>

      {/* High-Res Lightbox Modal */}
      {lightboxAsset && (
        <div
          onClick={() => setLightboxAsset(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/70 p-6 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92vh] w-full max-w-[1060px] flex-col overflow-hidden rounded-3xl border border-[#e5e7eb] bg-white shadow-2xl md:flex-row"
          >
            <div
              className={`flex flex-1 items-center justify-center overflow-hidden p-5 ${
                lightboxAsset.transparent ? 'lumina-checkerboard' : 'bg-[#f1f5f9]'
              }`}
            >
              <img
                src={toFullLocalMediaUrl(lightboxAsset.localUrl)}
                alt={lightboxAsset.title}
                className="max-h-[78vh] w-auto rounded-2xl object-contain shadow-md"
              />
            </div>

            <div className="flex w-full shrink-0 flex-col justify-between border-t border-[#e5e7eb] p-6 md:w-[360px] md:border-l md:border-t-0">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-[17px] font-bold text-[#18181b]">{lightboxAsset.title}</h3>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[12.5px] text-[#52525b]">
                      <span className="rounded-full bg-[#f3f5f8] px-2.5 py-0.5 font-mono">
                        {lightboxAsset.model}
                      </span>
                      <span className="rounded-full bg-[#f3f5f8] px-2.5 py-0.5 font-mono">
                        {lightboxAsset.aspectRatio} · {lightboxAsset.resolution}
                      </span>
                      {lightboxAsset.source === 'mcp' && (
                        <span className="rounded-full bg-[#eff6ff] px-2.5 py-0.5 font-semibold text-[#2563eb]">
                          MCP · {lightboxAsset.callerLabel || '外部智能体'}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLightboxAsset(null)}
                    className="flex h-8 w-8 items-center justify-center rounded-full text-[#71717a] hover:bg-[#f3f5f8] hover:text-[#18181b]"
                  >
                    <X className="h-4.5 w-4.5" />
                  </button>
                </div>

                <div>
                  <div className="text-[12.5px] font-semibold text-[#52525b]">提示词</div>
                  <p className="mt-1.5 max-h-40 overflow-y-auto rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] p-3 text-[13.5px] leading-relaxed text-[#27272a]">
                    {lightboxAsset.prompt || '无'}
                  </p>
                </div>

                <div>
                  <div className="text-[12.5px] font-semibold text-[#52525b]">
                    本机原图路径（可供飞书 / MCP 回填）
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] px-3 py-2 font-mono text-[12px] text-[#3f3f46]">
                    <span className="min-w-0 flex-1 truncate">{lightboxAsset.localFilePath}</span>
                    <button
                      type="button"
                      onClick={() => void handleCopyPath(lightboxAsset)}
                      className="shrink-0 font-sans text-[12.5px] font-semibold text-[#2563eb] hover:underline"
                    >
                      复制
                    </button>
                  </div>
                </div>
              </div>

              <div className="mt-6 space-y-2.5">
                {onOpenDirector3D && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = lightboxAsset;
                      setLightboxAsset(null);
                      onOpenDirector3D(target.localUrl, target.title);
                    }}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#2563eb] text-[14px] font-semibold text-white hover:bg-[#1d4ed8]"
                  >
                    <Box className="h-4 w-4" />
                    <span>打开 3D 导演台（机位 / 棚拍打光）</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onSendToSingleEditor(lightboxAsset.localUrl, lightboxAsset.title);
                    setLightboxAsset(null);
                  }}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#18181b] text-[14px] font-semibold text-white hover:bg-[#27272a]"
                >
                  <Layers className="h-4 w-4 text-[#60a5fa]" />
                  <span>送去单张精修（加字 / 局部重绘）</span>
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      handleAttachExistingAssetAsRef(lightboxAsset);
                      setLightboxAsset(null);
                    }}
                    className="flex h-10 items-center justify-center gap-1.5 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] text-[13.5px] font-semibold text-[#18181b] hover:border-[#2563eb]"
                  >
                    <ImagePlus className="h-4 w-4 text-[#2563eb]" />
                    <span>设为参考图</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onPromoteToEcommerceSuite(lightboxAsset.localUrl, lightboxAsset.title);
                      setLightboxAsset(null);
                    }}
                    className="flex h-10 items-center justify-center gap-1.5 rounded-full border border-[#dbeafe] bg-[#eff6ff] text-[13.5px] font-semibold text-[#1d4ed8] hover:border-[#2563eb]"
                  >
                    <LayoutGrid className="h-4 w-4" />
                    <span>转电商套图</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => triggerDownload(lightboxAsset.localUrl, lightboxAsset.fileName)}
                  className="flex h-10 w-full items-center justify-center gap-1.5 rounded-full border border-[#e5e7eb] bg-white text-[13.5px] font-semibold text-[#27272a] hover:border-[#18181b]"
                >
                  <Download className="h-4 w-4" />
                  <span>下载高清原图</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
