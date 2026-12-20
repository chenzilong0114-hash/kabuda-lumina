import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  FileCode2,
  Layers,
  Lock,
  Package,
  Scissors,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  Unlock,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type { SvgPromoRequest, SvgPromoStyle } from '../services/apiClient';
import { useStudioStore } from '../store/studioStore';
import {
  PRECIOUS_METAL_SPECS,
  type BlendMode,
  type BodyPartKind,
  type BrandAsset,
  type LayerNode,
  type PreciousMetalPreset,
} from '../types/document';

interface LayersAndBrandPanelProps {
  onRunLocalMatting: (layerId: string) => void;
  onRunDecomposeBg: (layerId: string) => void;
  onRunSvgPromo: (payload: SvgPromoRequest) => Promise<void>;
  onInsertBrandAsset: (asset: BrandAsset) => void;
}

type BottomTab = 'layers' | 'brand';
type AssetFilter = 'all' | 'jewelry' | 'model';

const BLEND_MODES: { value: BlendMode; label: string }[] = [
  { value: 'normal', label: '正常 Normal' },
  { value: 'multiply', label: '正片叠底 Multiply' },
  { value: 'screen', label: '滤色 Screen' },
  { value: 'overlay', label: '叠加 Overlay' },
  { value: 'soft-light', label: '柔光 Soft Light' },
  { value: 'hard-light', label: '强光 Hard Light' },
  { value: 'darken', label: '变暗 Darken' },
  { value: 'lighten', label: '变亮 Lighten' },
  { value: 'color', label: '颜色 Color' },
  { value: 'luminosity', label: '明度 Luminosity' },
];

const ROLE_LABELS: Record<string, string> = {
  background: '底图',
  jewelry_subject: '饰品主体',
  model_base: '模特底图',
  ai_composite: 'AI 合成',
  promo_overlay: 'SVG 贴片',
  text: '矢量文字',
  adjustment: '调色层',
};

const BODY_PART_LABELS: Record<BodyPartKind, string> = {
  hand: '手模',
  ear: '耳廓模',
  neck: '锁骨模',
  half_body: '半身模',
};

function readUploadDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('读取失败'));
    };
    reader.onerror = () => reject(reader.error ?? new Error('读取失败'));
    reader.readAsDataURL(file);
  });
}

export const LayersAndBrandPanel: React.FC<LayersAndBrandPanelProps> = ({
  onRunLocalMatting,
  onRunDecomposeBg,
  onRunSvgPromo,
  onInsertBrandAsset,
}) => {
  const doc = useStudioStore((s) => s.document);
  const selectedLayerId = useStudioStore((s) => s.selectedLayerId);
  const selectLayer = useStudioStore((s) => s.selectLayer);
  const updateLayer = useStudioStore((s) => s.updateLayer);
  const duplicateLayer = useStudioStore((s) => s.duplicateLayer);
  const dispatchCommand = useStudioStore((s) => s.dispatchCommand);
  const brandAssets = useStudioStore((s) => s.brandAssets);
  const addBrandAsset = useStudioStore((s) => s.addBrandAsset);
  const activeJewelryAssetId = useStudioStore((s) => s.activeJewelryAssetId);
  const activeModelAssetId = useStudioStore((s) => s.activeModelAssetId);
  const isProcessing = useStudioStore((s) => s.isProcessing);

  const [tab, setTab] = useState<BottomTab>('layers');
  const [assetFilter, setAssetFilter] = useState<AssetFilter>('all');

  // Inline SVG Promo Generator state
  const [svgComposerOpen, setSvgComposerOpen] = useState(false);
  const [svgHeadline, setSvgHeadline] = useState('LUMINA 星耀臻选');
  const [svgSubheadline, setSvgSubheadline] = useState('18K 黄金 · GIA 严选火彩');
  const [svgPriceTag, setSvgPriceTag] = useState('¥16,800');
  const [svgStyle, setSvgStyle] = useState<SvgPromoStyle>('champagne_gold');

  // Inline Brand Asset Upload config state
  const [uploadKind, setUploadKind] = useState<'jewelry' | 'model'>('jewelry');
  const [uploadMm, setUploadMm] = useState('15.0');
  const [uploadMetal, setUploadMetal] = useState<PreciousMetalPreset>('gold_18k');
  const [uploadDrawerOpen, setUploadDrawerOpen] = useState(false);
  const assetFileRef = useRef<HTMLInputElement>(null);

  const selectedLayer = useMemo(
    () => doc.layers.find((l) => l.id === selectedLayerId) ?? null,
    [doc.layers, selectedLayerId],
  );

  // Reversed Z-order (top-most layer rendered first)
  const reversedLayers = useMemo(() => {
    return doc.layers
      .map((layer, actualIndex) => ({ layer, actualIndex }))
      .reverse();
  }, [doc.layers]);

  const filteredAssets = useMemo(() => {
    if (assetFilter === 'all') return brandAssets;
    return brandAssets.filter((a) => a.kind === assetFilter);
  }, [assetFilter, brandAssets]);

  const handleSubmitSvgPromo = async () => {
    if (!svgHeadline.trim() || isProcessing) return;
    await onRunSvgPromo({
      headline: svgHeadline.trim(),
      subheadline: svgSubheadline.trim() || undefined,
      priceTag: svgPriceTag.trim() || undefined,
      style: svgStyle,
      width: 440,
      height: 180,
    });
    setSvgComposerOpen(false);
  };

  const handleUploadAssetFile = async (file: File) => {
    const dataUrl = await readUploadDataUrl(file);
    const cleanName = file.name.replace(/\.[^.]+$/, '');
    const parsedMm = Number.parseFloat(uploadMm);
    const id = addBrandAsset({
      kind: uploadKind,
      name: cleanName,
      thumbnailUrl: dataUrl,
      refUrls: [dataUrl],
      realWidthMm: uploadKind === 'jewelry' && Number.isFinite(parsedMm) ? parsedMm : undefined,
      metalPreset: uploadKind === 'jewelry' ? uploadMetal : undefined,
      bodyPart: uploadKind === 'model' ? 'hand' : undefined,
      tags: uploadKind === 'jewelry' ? ['自定义SKU'] : ['自定义模特'],
    });
    const created = useStudioStore.getState().brandAssets.find((a) => a.id === id);
    if (created) {
      onInsertBrandAsset(created);
    }
    setUploadDrawerOpen(false);
  };

  return (
    <section
      className="flex h-[42%] min-h-[250px] max-h-[48%] shrink-0 flex-col overflow-hidden border-t border-[#292d3b] bg-[#15171e]"
      aria-label="图层栈与品牌资产柜"
    >
      {/* Hidden Brand Asset Upload Input */}
      <input
        ref={assetFileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleUploadAssetFile(f);
          e.target.value = '';
        }}
      />

      {/* Panel Tab Bar */}
      <div
        className="grid shrink-0 grid-cols-2 border-b border-[#292d3b] bg-[#0e0f13]"
        role="tablist"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'layers'}
          onClick={() => setTab('layers')}
          className={`relative flex items-center justify-center gap-1.5 py-2 text-[11px] font-medium transition-colors ${
            tab === 'layers'
              ? 'bg-[#15171e] text-[#f4d89b]'
              : 'text-[#a1a7b8] hover:text-[#eef0f6]'
          }`}
        >
          <Layers className="h-3 w-3" />
          <span>图层栈</span>
          <span className="font-mono text-[9px] tabular-nums text-[#6c7285]">
            ({doc.layers.length})
          </span>
          {tab === 'layers' && (
            <span className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[#e6c27a]" />
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'brand'}
          onClick={() => setTab('brand')}
          className={`relative flex items-center justify-center gap-1.5 py-2 text-[11px] font-medium transition-colors ${
            tab === 'brand'
              ? 'bg-[#15171e] text-[#f4d89b]'
              : 'text-[#a1a7b8] hover:text-[#eef0f6]'
          }`}
        >
          <Package className="h-3 w-3" />
          <span>品牌资产柜</span>
          <span className="font-mono text-[9px] tabular-nums text-[#6c7285]">
            ({brandAssets.length})
          </span>
          {tab === 'brand' && (
            <span className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[#e6c27a]" />
          )}
        </button>
      </div>

      {/* ================= TAB 1: PHOTOSHOP LAYER STACK ================= */}
      {tab === 'layers' && (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* Blend Mode & Opacity Bar */}
          <div className="flex shrink-0 items-center gap-2 border-b border-[#292d3b] bg-[#0e0f13]/65 px-2.5 py-1.5">
            <select
              disabled={!selectedLayer}
              value={selectedLayer?.blendMode ?? 'normal'}
              onChange={(e) => {
                if (!selectedLayer) return;
                dispatchCommand(
                  {
                    type: 'SET_LAYER_BLEND',
                    layerId: selectedLayer.id,
                    blendMode: e.target.value as BlendMode,
                  },
                  'ui',
                );
              }}
              aria-label="图层混合模式"
              className="h-6 w-[132px] shrink-0 rounded border border-[#292d3b] bg-[#15171e] px-1.5 text-[10px] text-[#eef0f6] outline-none focus:border-[#e6c27a] disabled:opacity-40"
            >
              {BLEND_MODES.map((bm) => (
                <option key={bm.value} value={bm.value}>
                  {bm.label}
                </option>
              ))}
            </select>

            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <span className="shrink-0 text-[10px] text-[#a1a7b8]">不透明度</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                disabled={!selectedLayer}
                value={selectedLayer?.opacity ?? 1}
                onChange={(e) => {
                  if (!selectedLayer) return;
                  dispatchCommand(
                    {
                      type: 'SET_LAYER_OPACITY',
                      layerId: selectedLayer.id,
                      opacity: Number(e.target.value),
                    },
                    'ui',
                  );
                }}
                className="lumina-slider min-w-0 flex-1"
              />
              <span className="w-8 shrink-0 text-right font-mono text-[10px] tabular-nums text-[#eef0f6]">
                {Math.round((selectedLayer?.opacity ?? 1) * 100)}%
              </span>
            </div>
          </div>

          {/* Layer List (Reversed Z-Order) */}
          <div className="min-h-0 flex-1 overflow-y-auto px-2 py-1.5">
            <div className="flex flex-col gap-1">
              {reversedLayers.map(({ layer, actualIndex }: { layer: LayerNode; actualIndex: number }) => {
                const isSelected = layer.id === selectedLayerId;
                const isTop = actualIndex === doc.layers.length - 1;
                const isBottom = actualIndex === 0;

                return (
                  <div
                    key={layer.id}
                    onClick={() => selectLayer(layer.id)}
                    className={`group flex cursor-pointer items-center gap-2 rounded border px-1.5 py-1 transition-colors ${
                      isSelected
                        ? 'border-[#e6c27a]/60 bg-[#1c1f29]'
                        : 'border-transparent bg-[#0e0f13]/55 hover:border-[#292d3b] hover:bg-[#1c1f29]/60'
                    }`}
                  >
                    {/* Visibility Eye */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        dispatchCommand(
                          { type: 'TOGGLE_LAYER_VISIBLE', layerId: layer.id },
                          'ui',
                        );
                      }}
                      title={layer.visible ? '隐藏图层' : '显示图层'}
                      className={`p-0.5 transition-colors ${
                        layer.visible ? 'text-[#eef0f6]' : 'text-[#6c7285]'
                      }`}
                    >
                      {layer.visible ? (
                        <Eye className="h-3.5 w-3.5" />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5" />
                      )}
                    </button>

                    {/* Thumbnail */}
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded border border-[#292d3b] lumina-checkerboard">
                      {layer.imageDataUrl ? (
                        <img
                          src={layer.imageDataUrl}
                          alt={layer.name}
                          className="h-full w-full object-contain"
                        />
                      ) : layer.type === 'vector_text' ? (
                        <Type className="h-3.5 w-3.5 text-[#f4d89b]" />
                      ) : layer.type === 'svg_overlay' ? (
                        <FileCode2 className="h-3.5 w-3.5 text-[#e6c27a]" />
                      ) : (
                        <Sliders className="h-3.5 w-3.5 text-[#a1a7b8]" />
                      )}
                    </div>

                    {/* Layer Title & Badges */}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[11px] font-medium text-[#eef0f6]">
                        {layer.name}
                      </div>
                      <div className="flex items-center gap-1 text-[9px] text-[#6c7285]">
                        <span>{ROLE_LABELS[layer.role ?? ''] ?? layer.type}</span>
                        {layer.realWidthMm && (
                          <span className="font-mono text-[#e6c27a]">
                            · {layer.realWidthMm}mm
                          </span>
                        )}
                        {layer.normalMapUrl && (
                          <span className="text-[#34d399]">· 3D法线</span>
                        )}
                      </div>
                    </div>

                    {/* Row Controls */}
                    <div
                      className="flex shrink-0 items-center gap-0.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => updateLayer(layer.id, { locked: !layer.locked })}
                        title={layer.locked ? '解锁图层' : '锁定图层变换'}
                        className={`rounded p-0.5 ${
                          layer.locked
                            ? 'text-[#e6c27a]'
                            : 'text-[#6c7285] opacity-0 group-hover:opacity-100 hover:text-[#eef0f6]'
                        }`}
                      >
                        {layer.locked ? (
                          <Lock className="h-3 w-3" />
                        ) : (
                          <Unlock className="h-3 w-3" />
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isTop}
                        onClick={() =>
                          dispatchCommand(
                            {
                              type: 'REORDER_LAYER',
                              layerId: layer.id,
                              toIndex: actualIndex + 1,
                            },
                            'ui',
                          )
                        }
                        title="上移一层"
                        className="rounded p-0.5 text-[#a1a7b8] hover:bg-[#292d3b] hover:text-[#eef0f6] disabled:opacity-25"
                      >
                        <ChevronUp className="h-3 w-3" />
                      </button>

                      <button
                        type="button"
                        disabled={isBottom}
                        onClick={() =>
                          dispatchCommand(
                            {
                              type: 'REORDER_LAYER',
                              layerId: layer.id,
                              toIndex: actualIndex - 1,
                            },
                            'ui',
                          )
                        }
                        title="下移一层"
                        className="rounded p-0.5 text-[#a1a7b8] hover:bg-[#292d3b] hover:text-[#eef0f6] disabled:opacity-25"
                      >
                        <ChevronDown className="h-3 w-3" />
                      </button>

                      <button
                        type="button"
                        onClick={() => duplicateLayer(layer.id)}
                        title="复制图层"
                        className="rounded p-0.5 text-[#6c7285] opacity-0 group-hover:opacity-100 hover:text-[#eef0f6]"
                      >
                        <Copy className="h-3 w-3" />
                      </button>

                      <button
                        type="button"
                        disabled={doc.layers.length <= 1}
                        onClick={() =>
                          dispatchCommand({ type: 'DELETE_LAYER', layerId: layer.id }, 'ui')
                        }
                        title="删除图层"
                        className="rounded p-0.5 text-[#6c7285] hover:text-[#f87171] disabled:opacity-25"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Inline Editable SVG Promo Composer */}
          {svgComposerOpen && (
            <div className="shrink-0 border-t border-[#e6c27a]/35 bg-[#121319] p-2.5">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[10px] font-semibold text-[#f4d89b]">
                  生成可编辑奢品 SVG 营销贴片
                </span>
                <button
                  type="button"
                  onClick={() => setSvgComposerOpen(false)}
                  className="text-[#6c7285] hover:text-[#eef0f6]"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={svgHeadline}
                  onChange={(e) => setSvgHeadline(e.target.value)}
                  placeholder="主标题"
                  className="h-6 rounded border border-[#292d3b] bg-[#0e0f13] px-2 text-[10px] text-[#eef0f6] outline-none focus:border-[#e6c27a]"
                />
                <input
                  type="text"
                  value={svgPriceTag}
                  onChange={(e) => setSvgPriceTag(e.target.value)}
                  placeholder="价格/标签"
                  className="h-6 rounded border border-[#292d3b] bg-[#0e0f13] px-2 font-mono text-[10px] text-[#f4d89b] outline-none focus:border-[#e6c27a]"
                />
                <input
                  type="text"
                  value={svgSubheadline}
                  onChange={(e) => setSvgSubheadline(e.target.value)}
                  placeholder="副标题卖点"
                  className="h-6 rounded border border-[#292d3b] bg-[#0e0f13] px-2 text-[10px] text-[#eef0f6] outline-none focus:border-[#e6c27a]"
                />
                <select
                  value={svgStyle}
                  onChange={(e) => setSvgStyle(e.target.value as SvgPromoStyle)}
                  className="h-6 rounded border border-[#292d3b] bg-[#0e0f13] px-1.5 text-[10px] text-[#eef0f6] outline-none focus:border-[#e6c27a]"
                >
                  <option value="champagne_gold">香槟金箔</option>
                  <option value="luxury_minimal">黑曜极简</option>
                  <option value="editorial_serif">杂志衬线</option>
                  <option value="campaign_ribbon">礼遇丝带</option>
                </select>
              </div>
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => void handleSubmitSvgPromo()}
                className="mt-2 flex h-6 w-full items-center justify-center gap-1 rounded bg-[#e6c27a] text-[10px] font-semibold text-[#0e0f13] hover:bg-[#f4d89b] disabled:opacity-45"
              >
                <Sparkles className="h-3 w-3" />
                生成矢量 SVG 贴片层
              </button>
            </div>
          )}

          {/* Layer Studio Action Footer */}
          <div className="grid shrink-0 grid-cols-4 gap-1 border-t border-[#292d3b] bg-[#0e0f13] p-1.5">
            <button
              type="button"
              onClick={() =>
                dispatchCommand(
                  {
                    type: 'ADD_TEXT_LAYER',
                    text: 'LUMINA 18K',
                    fontSize: 44,
                    letterSpacing: 4,
                  },
                  'ui',
                )
              }
              title="添加可编辑矢量文字层"
              className="flex items-center justify-center gap-1 rounded border border-[#292d3b] bg-[#15171e] py-1 text-[10px] text-[#eef0f6] hover:border-[#373c4f] hover:text-[#f4d89b]"
            >
              <Type className="h-3 w-3 text-[#e6c27a]" />
              <span>文字</span>
            </button>

            <button
              type="button"
              disabled={!selectedLayer?.imageDataUrl || isProcessing}
              onClick={() => selectedLayer && onRunLocalMatting(selectedLayer.id)}
              title="Web Worker 本地 0 成本 AI 珠宝抠图与去色晕"
              className="flex items-center justify-center gap-1 rounded border border-[#292d3b] bg-[#15171e] py-1 text-[10px] text-[#eef0f6] hover:border-[#373c4f] hover:text-[#f4d89b] disabled:opacity-35"
            >
              <Scissors className="h-3 w-3 text-[#34d399]" />
              <span>AI 抠图</span>
            </button>

            <button
              type="button"
              disabled={!selectedLayer?.imageDataUrl || isProcessing}
              onClick={() => selectedLayer && onRunDecomposeBg(selectedLayer.id)}
              title="云端智能拆解 Layer 0 纯净影棚背景与前景主体"
              className="flex items-center justify-center gap-1 rounded border border-[#292d3b] bg-[#15171e] py-1 text-[10px] text-[#eef0f6] hover:border-[#373c4f] hover:text-[#f4d89b] disabled:opacity-35"
            >
              <Wand2 className="h-3 w-3 text-[#e6c27a]" />
              <span>拆底图</span>
            </button>

            <button
              type="button"
              onClick={() => setSvgComposerOpen((v) => !v)}
              title="生成可编辑 SVG 商业营销贴片"
              className={`flex items-center justify-center gap-1 rounded border py-1 text-[10px] transition-colors ${
                svgComposerOpen
                  ? 'border-[#e6c27a] bg-[#e6c27a]/15 text-[#f4d89b]'
                  : 'border-[#292d3b] bg-[#15171e] text-[#eef0f6] hover:border-[#373c4f] hover:text-[#f4d89b]'
              }`}
            >
              <FileCode2 className="h-3 w-3 text-[#e6c27a]" />
              <span>SVG 贴片</span>
            </button>
          </div>
        </div>
      )}

      {/* ================= TAB 2: BRAND ASSET CABINET ================= */}
      {tab === 'brand' && (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* Filter + Local Upload Bar */}
          <div className="flex shrink-0 items-center justify-between gap-1.5 border-b border-[#292d3b] bg-[#0e0f13]/65 px-2.5 py-1.5">
            <div className="flex items-center gap-1 text-[10px]">
              {(
                [
                  { id: 'all', label: '全部' },
                  { id: 'jewelry', label: '珠宝 SKU' },
                  { id: 'model', label: '固定模特' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setAssetFilter(f.id)}
                  className={`rounded px-2 py-0.5 transition-colors ${
                    assetFilter === f.id
                      ? 'bg-[#1c1f29] text-[#f4d89b]'
                      : 'text-[#a1a7b8] hover:text-[#eef0f6]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setUploadDrawerOpen((v) => !v)}
              className="flex items-center gap-1 rounded border border-[#e6c27a]/45 bg-[#e6c27a]/10 px-2 py-0.5 text-[10px] font-medium text-[#f4d89b] hover:bg-[#e6c27a]/20"
            >
              <Upload className="h-2.5 w-2.5" />
              上传入库
            </button>
          </div>

          {/* Inline Local Asset Upload Spec Drawer */}
          {uploadDrawerOpen && (
            <div className="shrink-0 border-b border-[#e6c27a]/35 bg-[#121319] p-2">
              <div className="flex items-center gap-1.5">
                <select
                  value={uploadKind}
                  onChange={(e) => setUploadKind(e.target.value as 'jewelry' | 'model')}
                  className="h-6 rounded border border-[#292d3b] bg-[#0e0f13] px-1.5 text-[10px] text-[#eef0f6]"
                >
                  <option value="jewelry">珠宝 SKU</option>
                  <option value="model">固定模特</option>
                </select>
                {uploadKind === 'jewelry' && (
                  <>
                    <input
                      type="number"
                      step="0.5"
                      min="2"
                      max="120"
                      value={uploadMm}
                      onChange={(e) => setUploadMm(e.target.value)}
                      className="h-6 w-14 rounded border border-[#292d3b] bg-[#0e0f13] px-1.5 font-mono text-[10px] text-[#f4d89b]"
                      title="饰品真实宽度 (mm)"
                    />
                    <span className="text-[9px] text-[#6c7285]">mm</span>
                    <select
                      value={uploadMetal}
                      onChange={(e) => setUploadMetal(e.target.value as PreciousMetalPreset)}
                      className="h-6 min-w-0 flex-1 rounded border border-[#292d3b] bg-[#0e0f13] px-1 text-[10px] text-[#eef0f6]"
                    >
                      {Object.values(PRECIOUS_METAL_SPECS).map((spec) => (
                        <option key={spec.id} value={spec.id}>
                          {spec.labelZh}
                        </option>
                      ))}
                    </select>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => assetFileRef.current?.click()}
                  className="rounded bg-[#e6c27a] px-2 py-1 text-[10px] font-semibold text-[#0e0f13] hover:bg-[#f4d89b]"
                >
                  选图
                </button>
              </div>
            </div>
          )}

          {/* Brand Asset Cards Grid */}
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            <div className="grid grid-cols-2 gap-2">
              {filteredAssets.map((asset) => {
                const isActive =
                  (asset.kind === 'jewelry' && activeJewelryAssetId === asset.id) ||
                  (asset.kind === 'model' && activeModelAssetId === asset.id);
                const metalSpec = asset.metalPreset
                  ? PRECIOUS_METAL_SPECS[asset.metalPreset]
                  : null;

                return (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => onInsertBrandAsset(asset)}
                    title="点击按毫米物理比例直接置入画布"
                    className={`group flex flex-col overflow-hidden rounded border text-left transition-all ${
                      isActive
                        ? 'border-[#e6c27a]/70 bg-[#1c1f29]'
                        : 'border-[#292d3b] bg-[#0e0f13]/75 hover:border-[#e6c27a]/50 hover:bg-[#1c1f29]/80'
                    }`}
                  >
                    <div className="relative h-20 w-full overflow-hidden border-b border-[#292d3b] lumina-checkerboard">
                      <img
                        src={asset.thumbnailUrl}
                        alt={asset.name}
                        className="h-full w-full object-contain p-1.5 transition-transform duration-200 group-hover:scale-105"
                      />
                      {asset.kind === 'jewelry' && asset.realWidthMm && (
                        <span className="absolute left-1 top-1 rounded bg-[#0e0f13]/90 px-1 py-[1px] font-mono text-[9px] tabular-nums text-[#f4d89b]">
                          {asset.realWidthMm}mm
                        </span>
                      )}
                      {asset.kind === 'model' && asset.bodyPart && (
                        <span className="absolute left-1 top-1 rounded bg-[#0e0f13]/90 px-1 py-[1px] text-[9px] text-[#a1a7b8]">
                          {BODY_PART_LABELS[asset.bodyPart]}
                        </span>
                      )}
                      {metalSpec && (
                        <span
                          className="absolute right-1 top-1 flex items-center gap-0.5 rounded bg-[#0e0f13]/90 px-1 py-[1px] text-[8px] text-[#eef0f6]"
                          title={metalSpec.labelEn}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: metalSpec.swatchHex }}
                          />
                          {metalSpec.labelZh.replace(' ', '')}
                        </span>
                      )}
                    </div>

                    <div className="p-1.5">
                      <div className="truncate text-[10px] font-medium text-[#eef0f6]">
                        {asset.name}
                      </div>
                      <div className="mt-0.5 flex items-center justify-between text-[9px] text-[#6c7285]">
                        <span className="truncate font-mono">
                          {asset.skuCode ?? (asset.kind === 'model' ? '品牌模特' : 'SKU')}
                        </span>
                        <span className="shrink-0 text-[#e6c27a] opacity-0 transition-opacity group-hover:opacity-100">
                          + 置入
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
