import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  Copy,
  Gem,
  Layers,
  LayoutGrid,
  Palette,
  Plus,
  Sparkles,
  Tag,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import { useStudioStore } from '../store/studioStore';
import {
  ECOMMERCE_PLATFORM_SPECS,
  SUITE_ROLE_SPECS,
  VISUAL_STYLE_SPECS,
  type CanvaLeftTab,
  type EcommercePlatform,
  type VisualStyleId,
} from '../types/document';
import { SuiteDocumentPreview } from './SuiteDocumentPreview';
import {
  BUILTIN_JEWELRY_SAMPLES,
  buildLuxuryCornerBadgeSvg,
  type BuiltinSampleJewelryItem,
} from './suitePageRenderer';

interface CanvaLeftDrawerProps {
  onUploadProductFile: (file: File) => void;
  onSelectBuiltinSample: (sample: BuiltinSampleJewelryItem) => void;
  onApplyVisualStyle: (styleId: VisualStyleId, applyAllPages: boolean) => void;
  onResizePlatform: (platform: EcommercePlatform) => void;
}

const NAV_ITEMS: Array<{
  id: Exclude<CanvaLeftTab, null>;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'templates', label: '风格模板', icon: Palette },
  { id: 'text', label: '文字贴纸', icon: Type },
  { id: 'uploads', label: '我的商品', icon: Gem },
  { id: 'pages', label: '套图页面', icon: Layers },
];

const STYLE_ORDER: VisualStyleId[] = [
  'obsidian_luxury',
  'cartier_warm',
  'natural_morning',
  'oriental_jade',
];

const PLATFORM_ORDER: EcommercePlatform[] = [
  'taobao_1_1',
  'xiaohongshu_3_4',
  'amazon_white',
  'douyin_9_16',
];

export const CanvaLeftDrawer: React.FC<CanvaLeftDrawerProps> = ({
  onUploadProductFile,
  onSelectBuiltinSample,
  onApplyVisualStyle,
  onResizePlatform,
}) => {
  const canvaLeftTab = useStudioStore((s) => s.canvaLeftTab);
  const setCanvaLeftTab = useStudioStore((s) => s.setCanvaLeftTab);
  const setCanvaViewMode = useStudioStore((s) => s.setCanvaViewMode);
  const doc = useStudioStore((s) => s.document);
  const suitePages = useStudioStore((s) => s.suitePages);
  const activePageIndex = useStudioStore((s) => s.activePageIndex);
  const switchSuitePage = useStudioStore((s) => s.switchSuitePage);
  const addBlankOrClonedSuitePage = useStudioStore((s) => s.addBlankOrClonedSuitePage);
  const deleteSuitePage = useStudioStore((s) => s.deleteSuitePage);
  const productBrief = useStudioStore((s) => s.productBrief);
  const dispatchCommand = useStudioStore((s) => s.dispatchCommand);
  const addLayer = useStudioStore((s) => s.addLayer);
  const isProcessing = useStudioStore((s) => s.isProcessing);

  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Synced pages list for live previews
  const syncedPages = useMemo(() => {
    if (suitePages.length === 0) return [doc];
    return suitePages.map((p, idx) => (idx === activePageIndex ? doc : p));
  }, [suitePages, activePageIndex, doc]);

  const sampleThumbnails = useMemo(
    () =>
      BUILTIN_JEWELRY_SAMPLES.map((item) => ({
        item,
        thumb: item.getAssets().imageDataUrl,
      })),
    [],
  );

  const handleAddLuxurySvgBadge = (topLabel: string, mainLabel: string) => {
    const accent =
      VISUAL_STYLE_SPECS[productBrief?.styleId ?? 'obsidian_luxury']?.accentHex ??
      '#e6c27a';
    const svgContent = buildLuxuryCornerBadgeSvg(topLabel, mainLabel, accent);
    const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgContent)}`;
    addLayer({
      name: `角标 · ${mainLabel}`,
      type: 'svg_overlay',
      role: 'promo_overlay',
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: 'normal',
      transform: {
        x: Math.round(doc.width * 0.06),
        y: Math.round(doc.height * 0.06),
        scaleX: 0.85,
        scaleY: 0.85,
        rotation: 0,
      },
      svgContent,
      imageDataUrl: svgDataUrl,
      naturalWidth: 320,
      naturalHeight: 128,
    });
    setCanvaViewMode('single');
  };

  return (
    <div className="flex h-full shrink-0 select-none">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUploadProductFile(f);
          e.target.value = '';
        }}
      />

      {/* 64px Narrow Canva 4-Icon Rail */}
      <nav
        className="flex w-16 shrink-0 flex-col items-center gap-2 border-r border-[#242837] bg-[#11131b] py-3"
        aria-label="Canva 素材导航栏"
      >
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = canvaLeftTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setCanvaLeftTab(active ? null : id)}
              className={`group relative flex w-13 flex-col items-center justify-center gap-1 rounded-xl py-2.5 text-[10px] font-medium transition-all ${
                active
                  ? 'bg-[#1d2130] text-[#f4d89b] shadow-[inset_0_0_0_1px_rgba(230,194,122,0.38)]'
                  : 'text-[#8e95a8] hover:bg-[#181b27] hover:text-[#eef0f6]'
              }`}
            >
              <Icon
                className={`h-4 w-4 transition-colors ${
                  active ? 'text-[#e6c27a]' : 'text-[#8e95a8] group-hover:text-[#eef0f6]'
                }`}
              />
              <span>{label}</span>
              {id === 'pages' && syncedPages.length > 0 && (
                <span className="absolute right-1.5 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#e6c27a] px-1 font-mono text-[9px] font-bold text-[#0e0f13]">
                  {syncedPages.length}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* 256px Collapsible Resource Drawer */}
      {canvaLeftTab !== null && (
        <aside className="flex w-64 shrink-0 flex-col overflow-hidden border-r border-[#242837] bg-[#151822]">
          {/* Drawer Header + 1-Click Collapse Button */}
          <div className="flex h-11 shrink-0 items-center justify-between border-b border-[#242837] px-3.5">
            <span className="text-[12px] font-semibold tracking-wide text-[#eef0f6]">
              {NAV_ITEMS.find((n) => n.id === canvaLeftTab)?.label}
            </span>
            <button
              type="button"
              onClick={() => setCanvaLeftTab(null)}
              title="收起侧栏，释放更大画布空间"
              className="flex h-6 w-6 items-center justify-center rounded-md text-[#8e95a8] transition-colors hover:bg-[#1f2333] hover:text-[#eef0f6]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>

          {/* Drawer Scroll Body */}
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {/* ==================== TAB 1: 风格模板 ==================== */}
            {canvaLeftTab === 'templates' && (
              <div className="space-y-4">
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#eef0f6]">
                      高奢视觉风格预设
                    </span>
                    <span className="text-[10px] text-[#6c7285]">一键换光影配色</span>
                  </div>

                  <div className="space-y-2.5">
                    {STYLE_ORDER.map((styleId) => {
                      const spec = VISUAL_STYLE_SPECS[styleId];
                      const isCurrent = productBrief?.styleId === styleId;
                      return (
                        <div
                          key={styleId}
                          className={`overflow-hidden rounded-xl border transition-all ${
                            isCurrent
                              ? 'border-[#e6c27a] bg-[#1b1f2d] shadow-[0_0_16px_rgba(230,194,122,0.12)]'
                              : 'border-[#282d3e] bg-[#11131b] hover:border-[#3a4158]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onApplyVisualStyle(styleId, false)}
                            className="flex w-full items-center gap-2.5 p-2.5 text-left"
                          >
                            <div
                              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/15 shadow-inner"
                              style={{
                                background: `radial-gradient(circle at 35% 30%, ${spec.accentHex}44, ${spec.surfaceHex} 75%)`,
                              }}
                            >
                              <span
                                className="h-3.5 w-3.5 rounded-full border border-white/40 shadow"
                                style={{ backgroundColor: spec.accentHex }}
                              />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate text-[12px] font-semibold text-[#eef0f6]">
                                  {spec.labelZh}
                                </span>
                                {isCurrent && (
                                  <span className="rounded bg-[#e6c27a]/20 px-1.5 py-0.5 text-[9px] font-semibold text-[#f4d89b]">
                                    当前
                                  </span>
                                )}
                              </div>
                              <p className="mt-0.5 truncate text-[10px] text-[#8e95a8]">
                                {spec.subtitleZh}
                              </p>
                            </div>
                          </button>

                          <div className="flex items-center justify-between border-t border-[#232736] bg-[#0f1118]/70 px-2.5 py-1.5 text-[10px]">
                            <button
                              type="button"
                              onClick={() => onApplyVisualStyle(styleId, false)}
                              className="text-[#a1a7b8] hover:text-[#eef0f6]"
                            >
                              应用到本页
                            </button>
                            <button
                              type="button"
                              onClick={() => onApplyVisualStyle(styleId, true)}
                              className="flex items-center gap-1 font-medium text-[#e6c27a] hover:text-[#f4d89b]"
                            >
                              <Sparkles className="h-2.5 w-2.5" />
                              <span>应用到整套 ({syncedPages.length}张)</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Target Platform Aspect Ratio Quick Cards */}
                <div className="border-t border-[#242837] pt-3.5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#eef0f6]">
                      电商平台画幅尺寸
                    </span>
                    <span className="font-mono text-[10px] text-[#8e95a8]">
                      {doc.width}×{doc.height}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PLATFORM_ORDER.map((pid) => {
                      const p = ECOMMERCE_PLATFORM_SPECS[pid];
                      const active =
                        doc.width === p.width &&
                        doc.height === p.height &&
                        (productBrief ? productBrief.platform === pid : true);
                      return (
                        <button
                          key={pid}
                          type="button"
                          onClick={() => onResizePlatform(pid)}
                          className={`flex flex-col items-start rounded-lg border px-2.5 py-2 text-left transition-colors ${
                            active
                              ? 'border-[#e6c27a]/70 bg-[#201e18] text-[#f4d89b]'
                              : 'border-[#282d3e] bg-[#11131b] text-[#a1a7b8] hover:border-[#3a4158] hover:text-[#eef0f6]'
                          }`}
                        >
                          <span className="text-[11px] font-semibold">
                            {p.shortLabelZh}
                          </span>
                          <span className="mt-0.5 font-mono text-[9px] opacity-75">
                            {p.width}×{p.height}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* ==================== TAB 2: 文字贴纸 ==================== */}
            {canvaLeftTab === 'text' && (
              <div className="space-y-2.5">
                <p className="text-[10px] leading-relaxed text-[#8e95a8]">
                  点击即可添加到当前画布，在画布上<strong className="text-[#f4d89b]">双击任意文字</strong>可直接原地打字修改。
                </p>

                <button
                  type="button"
                  onClick={() => {
                    dispatchCommand(
                      {
                        type: 'ADD_TEXT_LAYER',
                        name: '高奢主标题',
                        text: productBrief?.suggestedHeadline ?? '星耀之冕 · 18K 黄金钻戒',
                        x: Math.round(doc.width * 0.1),
                        y: Math.round(doc.height * 0.1),
                        fontSize: 48,
                        fontFamily: 'Georgia, "Noto Serif SC", serif',
                        fontWeight: 700,
                        color: '#f4e3be',
                        letterSpacing: 4,
                        align: 'left',
                      },
                      'ui',
                    );
                    setCanvaViewMode('single');
                  }}
                  className="flex w-full flex-col items-start rounded-xl border border-[#2c3144] bg-[#11131b] px-3.5 py-3 text-left transition-all hover:border-[#e6c27a]/60 hover:bg-[#181b26]"
                >
                  <span className="text-[10px] text-[#e6c27a]">+ 添加大标题</span>
                  <span
                    className="mt-1 text-[16px] font-bold tracking-wider text-[#f4e3be]"
                    style={{ fontFamily: 'Georgia, "Noto Serif SC", serif' }}
                  >
                    星耀之冕 · 高奢臻品
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    dispatchCommand(
                      {
                        type: 'ADD_TEXT_LAYER',
                        name: '卖点副标题',
                        text:
                          productBrief?.suggestedSubhead ??
                          'Au750 真金实拍 · CIE Lab 零偏色保真认证',
                        x: Math.round(doc.width * 0.1),
                        y: Math.round(doc.height * 0.2),
                        fontSize: 24,
                        fontFamily: '"PingFang SC", "Inter", sans-serif',
                        fontWeight: 500,
                        color: '#d5c7a9',
                        letterSpacing: 2,
                        align: 'left',
                      },
                      'ui',
                    );
                    setCanvaViewMode('single');
                  }}
                  className="flex w-full flex-col items-start rounded-xl border border-[#2c3144] bg-[#11131b] px-3.5 py-2.5 text-left transition-all hover:border-[#e6c27a]/60 hover:bg-[#181b26]"
                >
                  <span className="text-[10px] text-[#a1a7b8]">+ 添加卖点副标</span>
                  <span className="mt-1 text-[12px] font-medium text-[#d5c7a9]">
                    Au750 真金实拍 · 权威国检认证
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const priceStr = productBrief?.suggestedPrice ?? '¥1,999';
                    dispatchCommand(
                      {
                        type: 'ADD_TEXT_LAYER',
                        name: '活动价格标签',
                        text: `限时礼遇 ${priceStr}`,
                        x: Math.round(doc.width * 0.1),
                        y: Math.round(doc.height * 0.8),
                        fontSize: 36,
                        fontFamily: 'Georgia, "Noto Serif SC", serif',
                        fontWeight: 700,
                        color: '#11131a',
                        backgroundColor: '#e6c27a',
                        padding: 16,
                        borderRadius: 12,
                        letterSpacing: 2,
                        align: 'left',
                      },
                      'ui',
                    );
                    setCanvaViewMode('single');
                  }}
                  className="flex w-full items-center justify-between rounded-xl border border-[#e6c27a]/45 bg-[#1b1812] px-3.5 py-3 text-left transition-all hover:border-[#e6c27a]"
                >
                  <div>
                    <div className="text-[10px] text-[#f4d89b]">
                      + 添加活动价格 {productBrief?.suggestedPrice ?? '¥1,999'}
                    </div>
                    <div className="mt-1.5 inline-block rounded-md bg-[#e6c27a] px-2.5 py-0.5 font-serif text-[13px] font-bold text-[#11131a]">
                      限时礼遇 {productBrief?.suggestedPrice ?? '¥1,999'}
                    </div>
                  </div>
                  <Tag className="h-4 w-4 text-[#e6c27a]" />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    handleAddLuxurySvgBadge('高定真金实拍', '权威国检认证')
                  }
                  className="flex w-full items-center justify-between rounded-xl border border-[#2c3144] bg-[#11131b] px-3.5 py-3 text-left transition-all hover:border-[#e6c27a]/60 hover:bg-[#181b26]"
                >
                  <div>
                    <div className="text-[11px] font-semibold text-[#eef0f6]">
                      + 添加奢品促销角标 SVG
                    </div>
                    <div className="mt-0.5 text-[10px] text-[#8e95a8]">
                      双金线矢量徽章 · 放大不模糊
                    </div>
                  </div>
                  <Sparkles className="h-4 w-4 text-[#e6c27a]" />
                </button>

                <div className="pt-2">
                  <div className="mb-1.5 text-[10px] font-semibold text-[#8e95a8]">
                    更多快捷贴片
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        handleAddLuxurySvgBadge('挚爱礼赠季', '顺丰保价直达')
                      }
                      className="rounded-lg border border-[#282d3e] bg-[#11131b] px-2.5 py-2 text-left text-[10px] text-[#d0d5e2] hover:border-[#e6c27a]/50"
                    >
                      🎁 礼赠顺丰角标
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleAddLuxurySvgBadge('一物一证', 'GIA / NGTC')
                      }
                      className="rounded-lg border border-[#282d3e] bg-[#11131b] px-2.5 py-2 text-left text-[10px] text-[#d0d5e2] hover:border-[#e6c27a]/50"
                    >
                      💎 双证书背书贴
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ==================== TAB 3: 我的商品 ==================== */}
            {canvaLeftTab === 'uploads' && (
              <div className="space-y-4">
                {/* Drag & Drop Upload Card */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (!dragActive) setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) onUploadProductFile(file);
                  }}
                  onClick={() => !isProcessing && fileInputRef.current?.click()}
                  className={`cursor-pointer rounded-xl border-2 border-dashed p-4 text-center transition-all ${
                    dragActive
                      ? 'border-[#e6c27a] bg-[#e6c27a]/12'
                      : 'border-[#353b50] bg-[#11131b] hover:border-[#e6c27a]/65 hover:bg-[#171a25]'
                  }`}
                >
                  <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[#e6c27a]/15 text-[#e6c27a]">
                    <Upload className="h-5 w-5" />
                  </div>
                  <div className="mt-2.5 text-[12px] font-semibold text-[#f4d89b]">
                    上传产品图并让 AI 出整套图
                  </div>
                  <p className="mt-1 text-[10px] leading-relaxed text-[#8e95a8]">
                    支持白底图或手机实拍图 (PNG/JPG/WebP)，自动免抠图并锁定真金色准
                  </p>
                </div>

                {/* 3 Built-In 1-Click Sample Jewelry SKUs */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#eef0f6]">
                      内置珠宝样图 · 一键体验
                    </span>
                    <span className="text-[10px] text-[#e6c27a]">免传图秒测</span>
                  </div>

                  <div className="space-y-2">
                    {sampleThumbnails.map(({ item, thumb }) => (
                      <button
                        key={item.id}
                        type="button"
                        disabled={isProcessing}
                        onClick={() => onSelectBuiltinSample(item)}
                        className="group flex w-full items-center gap-2.5 rounded-xl border border-[#282d3e] bg-[#11131b] p-2 text-left transition-all hover:border-[#e6c27a]/65 hover:bg-[#181b27] disabled:opacity-50"
                      >
                        <div className="h-13 w-13 shrink-0 overflow-hidden rounded-lg border border-[#292d3b] lumina-checkerboard p-1">
                          <img
                            src={thumb}
                            alt={item.titleZh}
                            className="h-full w-full object-contain transition-transform group-hover:scale-105"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-[11px] font-semibold text-[#eef0f6]">
                              {item.titleZh}
                            </span>
                            <span className="shrink-0 rounded bg-[#e6c27a]/15 px-1.5 py-0.5 text-[9px] text-[#e6c27a]">
                              {item.tagZh}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-[10px] text-[#8e95a8]">
                            {item.subtitleZh}
                          </p>
                          <div className="mt-1 text-[10px] font-medium text-[#f4d89b] opacity-85 group-hover:opacity-100">
                            点击由 AI 分析并出 5 张套图 →
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ==================== TAB 4: 套图页面 ==================== */}
            {canvaLeftTab === 'pages' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-[#8e95a8]">
                    共 {syncedPages.length} 张电商套图
                  </span>
                  <button
                    type="button"
                    onClick={() => setCanvaViewMode('suite_grid')}
                    className="flex items-center gap-1 text-[11px] font-medium text-[#e6c27a] hover:text-[#f4d89b]"
                  >
                    <LayoutGrid className="h-3 w-3" />
                    <span>整套总览</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {syncedPages.map((page, idx) => {
                    const isCurrent = idx === activePageIndex;
                    const role = page.suiteRole ?? 'custom';
                    const roleSpec = SUITE_ROLE_SPECS[role] ?? SUITE_ROLE_SPECS.custom;
                    const title = page.pageTitle ?? `${idx + 1}. ${roleSpec.shortTitleZh}`;

                    return (
                      <div
                        key={page.id}
                        onClick={() => {
                          switchSuitePage(idx);
                          setCanvaViewMode('single');
                        }}
                        className={`group flex cursor-pointer items-center gap-2.5 rounded-xl border p-2 transition-all ${
                          isCurrent
                            ? 'border-[#e6c27a] bg-[#1d2130] shadow-[0_0_14px_rgba(230,194,122,0.14)]'
                            : 'border-[#282d3e] bg-[#11131b] hover:border-[#3c435c]'
                        }`}
                      >
                        <div className="w-12 shrink-0 overflow-hidden rounded-md border border-[#2c3142]">
                          <SuiteDocumentPreview doc={page} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[11px] font-semibold text-[#eef0f6]">
                            {title}
                          </div>
                          <div className="mt-0.5 text-[10px] text-[#8e95a8]">
                            {roleSpec.shortTitleZh} · {page.layers.length} 个图层
                          </div>
                        </div>
                        <div
                          className="flex flex-col gap-1 opacity-70 group-hover:opacity-100"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              switchSuitePage(idx);
                              addBlankOrClonedSuitePage({ cloneCurrent: true });
                            }}
                            title="复制此页"
                            className="rounded p-1 text-[#8e95a8] hover:bg-[#262b3d] hover:text-[#eef0f6]"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                          {syncedPages.length > 1 && (
                            <button
                              type="button"
                              onClick={() => deleteSuitePage(idx)}
                              title="删除此页"
                              className="rounded p-1 text-[#8e95a8] hover:bg-[#2c191d] hover:text-[#f87171]"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    addBlankOrClonedSuitePage({ cloneCurrent: false });
                    setCanvaViewMode('single');
                  }}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#383f56] bg-[#11131b] py-2.5 text-[11px] font-medium text-[#d0d5e2] transition-colors hover:border-[#e6c27a]/65 hover:text-[#f4d89b]"
                >
                  <Plus className="h-3.5 w-3.5 text-[#e6c27a]" />
                  <span>新增一页套图</span>
                </button>
              </div>
            )}
          </div>
        </aside>
      )}
    </div>
  );
};
