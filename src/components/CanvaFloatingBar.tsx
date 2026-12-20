import React, { useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  CheckCircle2,
  Copy,
  Lightbulb,
  Minus,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  Scissors,
  Search,
  Sun,
  Trash2,
  Type,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useStudioStore } from '../store/studioStore';
import {
  PRECIOUS_METAL_SPECS,
  VISUAL_STYLE_SPECS,
  type BuiltinRelightPresetName,
  type VisualStyleId,
} from '../types/document';

interface CanvaFloatingBarProps {
  onRunLocalMatting: (layerId: string) => void;
  onRegenerateBackdrop: () => void;
  onUploadProductFile: (file: File) => void;
  onApplyVisualStyle: (styleId: VisualStyleId, applyAllPages: boolean) => void;
}

const FONT_OPTIONS: Array<{ label: string; value: string }> = [
  { label: '高定衬线', value: 'Georgia, "Noto Serif SC", serif' },
  { label: '现代黑体', value: '"PingFang SC", "Inter", sans-serif' },
  { label: '东方雅宋', value: '"Songti SC", "STSong", "Noto Serif SC", serif' },
  { label: '经典罗马', value: '"Times New Roman", Georgia, serif' },
];

const LUXURY_TEXT_COLORS: Array<{ hex: string; label: string }> = [
  { hex: '#f4e3be', label: '香槟浅金' },
  { hex: '#e6c27a', label: '18K皇室金' },
  { hex: '#ffffff', label: '璀璨纯白' },
  { hex: '#dfb1a3', label: '玫瑰暖粉' },
  { hex: '#9ec5b2', label: '东方青玉' },
  { hex: '#15171e', label: '黑曜石深黑' },
];

const LIGHTING_CARDS: Array<{
  preset: Exclude<BuiltinRelightPresetName, 'custom'>;
  title: string;
  desc: string;
  dotColor: string;
}> = [
  {
    preset: 'black_card_metal',
    title: '黑卡冷金勾边',
    desc: '强烈金属轮廓反差 · 高定封面首选',
    dotColor: '#e6c27a',
  },
  {
    preset: 'diamond_glint',
    title: '钻石星芒火彩',
    desc: '刻面高锐度 + 星芒绽放 · 微距必选',
    dotColor: '#e2f1ff',
  },
  {
    preset: 'editorial_warm',
    title: '卡地亚暖金光',
    desc: '香槟暖调漫反射 · 佩戴与礼盒最衬肤',
    dotColor: '#f5c77e',
  },
  {
    preset: 'studio_softbox',
    title: '柔光箱纯净光',
    desc: '均匀柔和无死黑 · 清晰展现细节',
    dotColor: '#ffffff',
  },
];

const STYLE_IDS: VisualStyleId[] = [
  'obsidian_luxury',
  'cartier_warm',
  'natural_morning',
  'oriental_jade',
];

export const CanvaFloatingBar: React.FC<CanvaFloatingBarProps> = ({
  onRunLocalMatting,
  onRegenerateBackdrop,
  onUploadProductFile,
  onApplyVisualStyle,
}) => {
  const doc = useStudioStore((s) => s.document);
  const selectedLayerId = useStudioStore((s) => s.selectedLayerId);
  const activeTool = useStudioStore((s) => s.activeTool);
  const setActiveTool = useStudioStore((s) => s.setActiveTool);
  const setInlineEditingLayerId = useStudioStore((s) => s.setInlineEditingLayerId);
  const dispatchCommand = useStudioStore((s) => s.dispatchCommand);
  const duplicateLayer = useStudioStore((s) => s.duplicateLayer);
  const isProcessing = useStudioStore((s) => s.isProcessing);
  const processingLabel = useStudioStore((s) => s.processingLabel);

  const [lightPopoverOpen, setLightPopoverOpen] = useState(false);
  const [stylePopoverOpen, setStylePopoverOpen] = useState(false);
  const productFileRef = useRef<HTMLInputElement>(null);

  const selectedLayer = useMemo(
    () =>
      selectedLayerId
        ? doc.layers.find((l) => l.id === selectedLayerId) ?? null
        : null,
    [doc.layers, selectedLayerId],
  );

  const metalSpec = PRECIOUS_METAL_SPECS[doc.triZone.metalPreset];

  const handleScaleSelectedLayer = (factor: number) => {
    if (!selectedLayer || selectedLayer.locked) return;
    const baseW = selectedLayer.naturalWidth ?? 512;
    const baseH = selectedLayer.naturalHeight ?? 512;
    const prevW = baseW * selectedLayer.transform.scaleX;
    const prevH = baseH * selectedLayer.transform.scaleY;
    const nextScaleX = Number(
      Math.min(4, Math.max(0.12, selectedLayer.transform.scaleX * factor)).toFixed(4),
    );
    const nextScaleY = Number(
      Math.min(4, Math.max(0.12, selectedLayer.transform.scaleY * factor)).toFixed(4),
    );
    const nextW = baseW * nextScaleX;
    const nextH = baseH * nextScaleY;

    dispatchCommand(
      {
        type: 'MOVE_LAYER',
        layerId: selectedLayer.id,
        x: Math.round(selectedLayer.transform.x - (nextW - prevW) / 2),
        y: Math.round(selectedLayer.transform.y - (nextH - prevH) / 2),
        scaleX: nextScaleX,
        scaleY: nextScaleY,
        rotation: selectedLayer.transform.rotation,
      },
      'ui',
    );
  };

  return (
    <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex flex-col items-center gap-2">
      <input
        ref={productFileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onUploadProductFile(file);
          e.target.value = '';
        }}
      />

      {/* ==================== CASE 1: TEXT LAYER SELECTED ==================== */}
      {selectedLayer?.type === 'vector_text' && selectedLayer.textData ? (
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-2xl border border-[#32384d] bg-[#141722]/95 px-3 py-1.5 shadow-[0_14px_40px_rgba(0,0,0,0.65)] backdrop-blur-md">
          {/* Primary Edit Text Button */}
          <button
            type="button"
            onClick={() => setInlineEditingLayerId(selectedLayer.id)}
            className="flex h-7 items-center gap-1.5 rounded-lg bg-[#e6c27a] px-2.5 text-[11px] font-semibold text-[#0e0f13] transition-colors hover:bg-[#f4d89b]"
          >
            <Pencil className="h-3 w-3" />
            <span>✏️ 改文字</span>
          </button>

          <div className="h-4 w-px bg-[#282d3e]" />

          {/* Font Family Selector */}
          <select
            value={
              FONT_OPTIONS.find((f) =>
                selectedLayer.textData?.fontFamily.includes(f.value.split(',')[0]!.replace(/"/g, '')),
              )?.value ?? FONT_OPTIONS[0]!.value
            }
            onChange={(e) =>
              dispatchCommand(
                {
                  type: 'UPDATE_TEXT_LAYER',
                  layerId: selectedLayer.id,
                  patch: { fontFamily: e.target.value },
                },
                'ui',
              )
            }
            aria-label="字体选择"
            className="h-7 rounded-lg border border-[#2c3144] bg-[#0f1119] px-2 text-[11px] text-[#eef0f6] outline-none focus:border-[#e6c27a]"
          >
            {FONT_OPTIONS.map((opt) => (
              <option key={opt.label} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {/* Font Size - / + */}
          <div className="flex h-7 items-center rounded-lg border border-[#2c3144] bg-[#0f1119]">
            <button
              type="button"
              onClick={() =>
                dispatchCommand(
                  {
                    type: 'UPDATE_TEXT_LAYER',
                    layerId: selectedLayer.id,
                    patch: {
                      fontSize: Math.max(12, (selectedLayer.textData?.fontSize ?? 32) - 4),
                    },
                  },
                  'ui',
                )
              }
              className="px-1.5 text-[#a1a7b8] hover:text-[#eef0f6]"
              title="字号减小"
            >
              <Minus className="h-3 w-3" />
            </button>
            <span className="min-w-[34px] text-center font-mono text-[11px] tabular-nums text-[#eef0f6]">
              {Math.round(selectedLayer.textData.fontSize)}
            </span>
            <button
              type="button"
              onClick={() =>
                dispatchCommand(
                  {
                    type: 'UPDATE_TEXT_LAYER',
                    layerId: selectedLayer.id,
                    patch: {
                      fontSize: Math.min(160, (selectedLayer.textData?.fontSize ?? 32) + 4),
                    },
                  },
                  'ui',
                )
              }
              className="px-1.5 text-[#a1a7b8] hover:text-[#eef0f6]"
              title="字号放大"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>

          {/* Bold & Alignment */}
          <button
            type="button"
            onClick={() => {
              const cur = Number(selectedLayer.textData?.fontWeight ?? 600);
              dispatchCommand(
                {
                  type: 'UPDATE_TEXT_LAYER',
                  layerId: selectedLayer.id,
                  patch: { fontWeight: cur >= 700 ? 400 : 700 },
                },
                'ui',
              );
            }}
            className={`flex h-7 w-7 items-center justify-center rounded-lg border text-[11px] ${
              Number(selectedLayer.textData.fontWeight) >= 700
                ? 'border-[#e6c27a]/60 bg-[#e6c27a]/15 text-[#f4d89b]'
                : 'border-[#2c3144] bg-[#0f1119] text-[#a1a7b8] hover:text-[#eef0f6]'
            }`}
            title="加粗"
          >
            <Bold className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              const cur = selectedLayer.textData?.align ?? 'left';
              const next = cur === 'left' ? 'center' : cur === 'center' ? 'right' : 'left';
              dispatchCommand(
                {
                  type: 'UPDATE_TEXT_LAYER',
                  layerId: selectedLayer.id,
                  patch: { align: next },
                },
                'ui',
              );
            }}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#2c3144] bg-[#0f1119] text-[#a1a7b8] hover:text-[#eef0f6]"
            title="切换对齐方式"
          >
            {selectedLayer.textData.align === 'center' ? (
              <AlignCenter className="h-3.5 w-3.5" />
            ) : selectedLayer.textData.align === 'right' ? (
              <AlignRight className="h-3.5 w-3.5" />
            ) : (
              <AlignLeft className="h-3.5 w-3.5" />
            )}
          </button>

          <div className="h-4 w-px bg-[#282d3e]" />

          {/* 6 Quick Luxury Color Dots */}
          <div className="flex items-center gap-1 px-0.5">
            {LUXURY_TEXT_COLORS.map((c) => {
              const active =
                selectedLayer.textData?.color.toLowerCase() === c.hex.toLowerCase();
              return (
                <button
                  key={c.hex}
                  type="button"
                  title={`文字颜色：${c.label}`}
                  onClick={() =>
                    dispatchCommand(
                      {
                        type: 'UPDATE_TEXT_LAYER',
                        layerId: selectedLayer.id,
                        patch: {
                          color: c.hex,
                          ...(c.hex === '#15171e' && !selectedLayer.textData?.backgroundColor
                            ? { backgroundColor: '#e6c27a', padding: 12, borderRadius: 10 }
                            : {}),
                        },
                      },
                      'ui',
                    )
                  }
                  className={`h-5 w-5 rounded-full border transition-transform ${
                    active
                      ? 'scale-115 border-white ring-2 ring-[#e6c27a]/60'
                      : 'border-white/25 hover:scale-110'
                  }`}
                  style={{ backgroundColor: c.hex }}
                />
              );
            })}
          </div>

          {/* Pill Background Toggle */}
          <button
            type="button"
            onClick={() => {
              const hasBg = Boolean(selectedLayer.textData?.backgroundColor);
              dispatchCommand(
                {
                  type: 'UPDATE_TEXT_LAYER',
                  layerId: selectedLayer.id,
                  patch: hasBg
                    ? { backgroundColor: undefined, padding: 0, color: '#f4e3be' }
                    : {
                        backgroundColor: '#e6c27a',
                        color: '#11131a',
                        padding: 14,
                        borderRadius: 10,
                      },
                },
                'ui',
              );
            }}
            className={`h-7 rounded-lg border px-2 text-[10px] font-medium transition-colors ${
              selectedLayer.textData.backgroundColor
                ? 'border-[#e6c27a]/60 bg-[#e6c27a]/15 text-[#f4d89b]'
                : 'border-[#2c3144] bg-[#0f1119] text-[#a1a7b8] hover:text-[#eef0f6]'
            }`}
          >
            底色标签
          </button>

          <div className="h-4 w-px bg-[#282d3e]" />

          {/* Duplicate & Delete */}
          <button
            type="button"
            onClick={() => duplicateLayer(selectedLayer.id)}
            title="复制文字层"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[#a1a7b8] hover:bg-[#1f2434] hover:text-[#eef0f6]"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              dispatchCommand({ type: 'DELETE_LAYER', layerId: selectedLayer.id }, 'ui')
            }
            title="删除文字层"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[#a1a7b8] hover:bg-[#2c191e] hover:text-[#f87171]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : selectedLayer &&
        selectedLayer.role !== 'background' &&
        (selectedLayer.type === 'raster' || selectedLayer.type === 'svg_overlay') ? (
        /* ==================== CASE 2: PRODUCT / JEWELRY LAYER SELECTED ==================== */
        <div className="pointer-events-auto relative flex flex-wrap items-center gap-1.5 rounded-2xl border border-[#32384d] bg-[#141722]/95 px-3 py-1.5 shadow-[0_14px_40px_rgba(0,0,0,0.65)] backdrop-blur-md">
          {/* 💡 换光感 Popover Trigger */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setLightPopoverOpen((v) => !v);
                setStylePopoverOpen(false);
              }}
              className={`flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                lightPopoverOpen || activeTool === 'relight'
                  ? 'border-[#e6c27a] bg-[#e6c27a]/18 text-[#f4d89b]'
                  : 'border-[#2c3144] bg-[#0f1119] text-[#eef0f6] hover:border-[#e6c27a]/55'
              }`}
            >
              <Lightbulb className="h-3.5 w-3.5 text-[#e6c27a]" />
              <span>💡 换光感</span>
            </button>

            {lightPopoverOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setLightPopoverOpen(false)}
                />
                <div className="absolute left-0 top-10 z-40 w-72 rounded-xl border border-[#363c52] bg-[#151822] p-3 shadow-2xl">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#eef0f6]">
                      2.5D 珠宝影棚光效
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTool(activeTool === 'relight' ? 'select' : 'relight');
                        setLightPopoverOpen(false);
                      }}
                      className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium ${
                        activeTool === 'relight'
                          ? 'border-[#e6c27a] bg-[#e6c27a] text-[#0e0f13]'
                          : 'border-[#e6c27a]/45 bg-[#e6c27a]/10 text-[#f4d89b]'
                      }`}
                    >
                      <Sun className="h-3 w-3" />
                      <span>{activeTool === 'relight' ? '退出拖灯球' : '拖灯球自调方向'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {LIGHTING_CARDS.map((card) => {
                      const active = doc.relight.presetName === card.preset;
                      return (
                        <button
                          key={card.preset}
                          type="button"
                          onClick={() => {
                            dispatchCommand(
                              { type: 'APPLY_RELIGHT_PRESET', presetName: card.preset },
                              'ui',
                            );
                            setLightPopoverOpen(false);
                          }}
                          className={`flex flex-col items-start rounded-lg border p-2 text-left transition-colors ${
                            active
                              ? 'border-[#e6c27a] bg-[#211e16]'
                              : 'border-[#282d3e] bg-[#10121a] hover:border-[#3c435a]'
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: card.dotColor }}
                            />
                            <span className="text-[11px] font-semibold text-[#eef0f6]">
                              {card.title}
                            </span>
                          </div>
                          <span className="mt-1 line-clamp-2 text-[9px] leading-snug text-[#8e95a8]">
                            {card.desc}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Interactive Light Orb Toggle Quick Pill when active */}
          {activeTool === 'relight' && (
            <button
              type="button"
              onClick={() => setActiveTool('select')}
              className="flex h-7 items-center gap-1 rounded-lg bg-[#e6c27a] px-2 text-[10px] font-semibold text-[#0e0f13]"
            >
              <span>拖动光球中 · 完成</span>
            </button>
          )}

          {/* ✂️ 智能抠图 */}
          {selectedLayer.type === 'raster' && (
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => onRunLocalMatting(selectedLayer.id)}
              className="flex h-7 items-center gap-1 rounded-lg border border-[#2c3144] bg-[#0f1119] px-2.5 text-[11px] text-[#eef0f6] transition-colors hover:border-[#e6c27a]/55 disabled:opacity-45"
              title="本地零成本智能抠除商品杂乱背景"
            >
              <Scissors className="h-3 w-3 text-[#e6c27a]" />
              <span>✂️ 智能抠图</span>
            </button>
          )}

          {/* 🔍 缩小 / 放大 */}
          <div className="flex h-7 items-center rounded-lg border border-[#2c3144] bg-[#0f1119]">
            <button
              type="button"
              onClick={() => handleScaleSelectedLayer(0.9)}
              className="flex items-center gap-1 px-2 text-[11px] text-[#a1a7b8] hover:text-[#eef0f6]"
              title="缩小商品比例"
            >
              <ZoomOut className="h-3 w-3" />
              <span>缩小</span>
            </button>
            <div className="h-3.5 w-px bg-[#282d3e]" />
            <button
              type="button"
              onClick={() => handleScaleSelectedLayer(1.1)}
              className="flex items-center gap-1 px-2 text-[11px] text-[#a1a7b8] hover:text-[#eef0f6]"
              title="放大商品比例"
            >
              <ZoomIn className="h-3 w-3" />
              <span>放大</span>
            </button>
          </div>

          {/* ✓ Reassuring Green Color & Detail Protection Pill */}
          <div
            className="flex h-7 items-center gap-1.5 rounded-full border border-[#34d399]/35 bg-[#10231d] px-2.5 text-[10px] font-medium text-[#34d399]"
            title={`CIE Lab 三区零偏色守护已启用 · 当前材质基准：${metalSpec.labelZh}`}
          >
            <CheckCircle2 className="h-3 w-3 shrink-0" />
            <span>✓ 细节与{metalSpec.labelZh}色准已保护</span>
          </div>

          <div className="h-4 w-px bg-[#282d3e]" />

          {/* 🔄 重画此页背景 */}
          <button
            type="button"
            disabled={isProcessing}
            onClick={onRegenerateBackdrop}
            className="flex h-7 items-center gap-1 rounded-lg border border-[#2c3144] bg-[#0f1119] px-2.5 text-[11px] text-[#d5dae8] transition-colors hover:border-[#e6c27a]/55 hover:text-[#f4d89b] disabled:opacity-45"
          >
            <RefreshCw className="h-3 w-3 text-[#e6c27a]" />
            <span>🔄 重画此页背景</span>
          </button>
        </div>
      ) : (
        /* ==================== CASE 3: BACKGROUND OR NOTHING SELECTED ==================== */
        <div className="pointer-events-auto relative flex flex-wrap items-center gap-1.5 rounded-2xl border border-[#32384d] bg-[#141722]/95 px-3 py-1.5 shadow-[0_14px_40px_rgba(0,0,0,0.65)] backdrop-blur-md">
          <button
            type="button"
            onClick={() => productFileRef.current?.click()}
            className="flex h-7 items-center gap-1.5 rounded-lg bg-[#e6c27a]/15 px-2.5 text-[11px] font-semibold text-[#f4d89b] transition-colors hover:bg-[#e6c27a]/25"
          >
            <Upload className="h-3 w-3 text-[#e6c27a]" />
            <span>+ 上传换产品</span>
          </button>

          {/* 🎨 换整页风格 */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setStylePopoverOpen((v) => !v);
                setLightPopoverOpen(false);
              }}
              className="flex h-7 items-center gap-1.5 rounded-lg border border-[#2c3144] bg-[#0f1119] px-2.5 text-[11px] text-[#eef0f6] transition-colors hover:border-[#e6c27a]/55"
            >
              <Palette className="h-3 w-3 text-[#e6c27a]" />
              <span>🎨 换整页风格</span>
            </button>

            {stylePopoverOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setStylePopoverOpen(false)}
                />
                <div className="absolute left-0 top-10 z-40 w-64 rounded-xl border border-[#363c52] bg-[#151822] p-2.5 shadow-2xl">
                  <div className="mb-1.5 px-1 text-[10px] font-semibold text-[#8e95a8]">
                    选择此页高奢风格
                  </div>
                  <div className="space-y-1">
                    {STYLE_IDS.map((sid) => {
                      const spec = VISUAL_STYLE_SPECS[sid];
                      return (
                        <button
                          key={sid}
                          type="button"
                          onClick={() => {
                            onApplyVisualStyle(sid, false);
                            setStylePopoverOpen(false);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11px] text-[#eef0f6] hover:bg-[#1f2434]"
                        >
                          <span
                            className="h-3 w-3 shrink-0 rounded-full border border-white/30"
                            style={{ backgroundColor: spec.accentHex }}
                          />
                          <span className="font-medium">{spec.labelZh}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* 🔤 加卖点文字 */}
          <button
            type="button"
            onClick={() => {
              dispatchCommand(
                {
                  type: 'ADD_TEXT_LAYER',
                  name: '新增卖点文案',
                  text: '点击或双击输入核心卖点',
                  x: Math.round(doc.width * 0.14),
                  y: Math.round(doc.height * 0.14),
                  fontSize: 38,
                  color: '#f4e3be',
                },
                'ui',
              );
              const newestId =
                useStudioStore.getState().document.layers.at(-1)?.id ?? null;
              if (newestId) {
                setInlineEditingLayerId(newestId);
              }
            }}
            className="flex h-7 items-center gap-1.5 rounded-lg border border-[#2c3144] bg-[#0f1119] px-2.5 text-[11px] text-[#eef0f6] transition-colors hover:border-[#e6c27a]/55"
          >
            <Type className="h-3 w-3 text-[#e6c27a]" />
            <span>🔤 加卖点文字</span>
          </button>

          {/* 🔍 400% 放大检视 */}
          <button
            type="button"
            onClick={() => dispatchCommand({ type: 'TOGGLE_LOUPE' }, 'ui')}
            className={`flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] transition-colors ${
              doc.loupeEnabled
                ? 'border-[#e6c27a] bg-[#e6c27a]/18 text-[#f4d89b]'
                : 'border-[#2c3144] bg-[#0f1119] text-[#a1a7b8] hover:text-[#eef0f6]'
            }`}
          >
            <Search className="h-3 w-3 text-[#e6c27a]" />
            <span>🔍 400% 放大检视</span>
          </button>
        </div>
      )}

      {/* Subtle Processing Status Pill below floating bar */}
      {isProcessing && processingLabel && (
        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-[#e6c27a]/45 bg-[#191611]/95 px-3.5 py-1 text-[11px] text-[#f4d89b] shadow-lg backdrop-blur-md">
          <span className="h-2 w-2 animate-ping rounded-full bg-[#e6c27a]" />
          <span>{processingLabel}</span>
        </div>
      )}
    </div>
  );
};
