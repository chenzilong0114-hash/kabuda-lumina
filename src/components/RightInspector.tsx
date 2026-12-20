import React, { useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Aperture,
  Cpu,
  Gem,
  Lightbulb,
  Palette,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Sun,
  Type,
} from 'lucide-react';
import { useStudioStore } from '../store/studioStore';
import {
  DEFAULT_ADJUSTMENT_DATA,
  PRECIOUS_METAL_SPECS,
  type BuiltinRelightPresetName,
  type PreciousMetalPreset,
  type QaJudgeReport,
  type TriZoneMode,
} from '../types/document';

interface RightInspectorProps {
  lastQaReport: QaJudgeReport | null;
  onRunQaJudge: () => void;
  onRunPerception: () => void;
}

type InspectorTab = 'trizone' | 'relight' | 'grade_text';

const TRIZONE_MODES: { id: TriZoneMode; label: string; edgePx: number; desc: string }[] = [
  { id: 'strict', label: '严格锁死', edgePx: 2, desc: '2px 极窄融合，零形变' },
  { id: 'metal_edge', label: '金属吸光 6px', edgePx: 6, desc: '6px 镜面金属吸收环境光' },
  { id: 'gem_refract', label: '宝石折射 12px', edgePx: 12, desc: '12px 透光刻面自然折射' },
];

const METAL_ORDER: { id: PreciousMetalPreset; shortLabel: string }[] = [
  { id: 'silver_925', shortLabel: '925银' },
  { id: 'gold_18k', shortLabel: '18K金' },
  { id: 'rose_gold_18k', shortLabel: '18K玫瑰金' },
  { id: 'platinum_950', shortLabel: '铂金' },
  { id: 'gold_24k', shortLabel: '24K金' },
  { id: 'gold_14k', shortLabel: '14K浅金' },
];

const LUXURY_RELIGHT_PRESETS: {
  id: Exclude<BuiltinRelightPresetName, 'custom'>;
  label: string;
  tag: string;
}[] = [
  { id: 'museum_cool', label: '蒂芙尼冷调黑白卡', tag: '冷铂锐利' },
  { id: 'editorial_warm', label: '卡地亚暖金渐变', tag: '暖金奢感' },
  { id: 'black_card_metal', label: '暗调丝绒勾边', tag: '黑卡压暗' },
  { id: 'studio_softbox', label: '自然窗光', tag: '柔箱过渡' },
  { id: 'diamond_glint', label: '钻戒微距火彩', tag: '星芒折射' },
];

const LUXURY_FONTS = [
  { label: '高奢衬线 (Georgia / 宋体)', value: 'Georgia, "Noto Serif SC", serif' },
  { label: '极简现代 (Inter / 苹方)', value: '"Inter", "PingFang SC", sans-serif' },
  { label: '典雅罗马 (Didot / Bodoni)', value: '"Bodoni MT", Didot, "Noto Serif SC", serif' },
  { label: '技术标尺 (JetBrains Mono)', value: '"JetBrains Mono", monospace' },
];

const TEXT_SWATCHES = ['#f4e3be', '#e6c27a', '#eef0f6', '#dfb1a3', '#a1a7b8', '#0e0f13'];

interface PrecisionSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  displayValue: string;
  onChange: (value: number) => void;
}

const PrecisionSlider: React.FC<PrecisionSliderProps> = ({
  label,
  value,
  min,
  max,
  step,
  displayValue,
  onChange,
}) => (
  <div className="flex flex-col gap-1">
    <div className="flex items-center justify-between text-[10px]">
      <span className="text-[#a1a7b8]">{label}</span>
      <span className="font-mono tabular-nums text-[#eef0f6]">{displayValue}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="lumina-slider w-full"
    />
  </div>
);

export const RightInspector: React.FC<RightInspectorProps> = ({
  lastQaReport,
  onRunQaJudge,
  onRunPerception,
}) => {
  const doc = useStudioStore((s) => s.document);
  const selectedLayerId = useStudioStore((s) => s.selectedLayerId);
  const isProcessing = useStudioStore((s) => s.isProcessing);
  const dispatchCommand = useStudioStore((s) => s.dispatchCommand);
  const updateLayer = useStudioStore((s) => s.updateLayer);

  const [activeTab, setActiveTab] = useState<InspectorTab>('trizone');
  const [draggingOrb, setDraggingOrb] = useState(false);
  const padRef = useRef<HTMLDivElement>(null);

  const selectedLayer = useMemo(
    () => doc.layers.find((l) => l.id === selectedLayerId) ?? null,
    [doc.layers, selectedLayerId],
  );

  const subjectLayer = useMemo(
    () =>
      doc.layers.find((l) => l.role === 'jewelry_subject') ??
      selectedLayer ??
      doc.layers.find((l) => l.type === 'raster'),
    [doc.layers, selectedLayer],
  );

  const activeCandidate = useMemo(
    () => doc.stagingCandidates.find((c) => c.id === doc.activeCandidateId) ?? null,
    [doc.stagingCandidates, doc.activeCandidateId],
  );

  const metrics = activeCandidate?.metrics ?? doc.lastColorMetrics;
  const qaReport = activeCandidate?.qaJudge ?? lastQaReport;
  const activeMetalSpec = PRECIOUS_METAL_SPECS[doc.triZone.metalPreset];

  const activeAdjustments = useMemo(() => {
    const adjLayer =
      (selectedLayer?.adjustments ? selectedLayer : null) ??
      doc.layers.find((l) => l.type === 'adjustment');
    return adjLayer?.adjustments ?? DEFAULT_ADJUSTMENT_DATA;
  }, [doc.layers, selectedLayer]);

  const updateLightFromPointer = (clientX: number, clientY: number) => {
    const rect = padRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((clientY - rect.top) / rect.height) * 2 - 1;
    const mag = Math.hypot(nx, ny);
    const clampedX = mag > 1 ? nx / mag : nx;
    const clampedY = mag > 1 ? ny / mag : ny;
    dispatchCommand(
      {
        type: 'UPDATE_RELIGHT',
        patch: {
          enabled: true,
          lightX: Number(clampedX.toFixed(2)),
          lightY: Number(clampedY.toFixed(2)),
        },
      },
      'ui',
    );
  };

  // Compute gauge needle position on 0..6 ΔE00 scale
  const lockedChromaDe = metrics?.deltaE00LockedChroma ?? null;
  const gaugePercent =
    lockedChromaDe !== null ? Math.min(100, Math.max(0, (lockedChromaDe / 6) * 100)) : 0;

  return (
    <section
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#15171e]"
      aria-label="珠宝精修控制塔"
    >
      {/* Tab Header */}
      <div
        className="grid shrink-0 grid-cols-3 border-b border-[#292d3b] bg-[#0e0f13]"
        role="tablist"
      >
        {(
          [
            { id: 'trizone', label: '饰品锁 & 色准', Icon: Gem },
            { id: 'relight', label: '2.5D 打光', Icon: Sun },
            { id: 'grade_text', label: '调色 & 排版', Icon: Palette },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(id)}
              className={`relative flex items-center justify-center gap-1 py-2 text-[11px] font-medium transition-colors ${
                active
                  ? 'bg-[#15171e] text-[#f4d89b]'
                  : 'text-[#a1a7b8] hover:bg-[#15171e]/60 hover:text-[#eef0f6]'
              }`}
            >
              <Icon className="h-3 w-3" />
              <span>{label}</span>
              {active && (
                <span className="absolute inset-x-0 bottom-0 h-[1.5px] bg-[#e6c27a]" />
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2.5">
        {/* ================= TAB 1: TRI-ZONE LOCK & COLOR GUARD ================= */}
        {activeTab === 'trizone' && (
          <div className="flex flex-col gap-3">
            {/* Master Tri-Zone Header */}
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] font-semibold text-[#eef0f6]">
                  三区保真引擎 (Tri-Zone Lock)
                </div>
                <div className="text-[10px] text-[#6c7285]">
                  Zone A 纹理色度锁 · Zone B 边缘吸光
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={doc.triZone.enabled}
                onClick={() =>
                  dispatchCommand(
                    { type: 'UPDATE_TRIZONE', patch: { enabled: !doc.triZone.enabled } },
                    'ui',
                  )
                }
                className={`relative h-5 w-9 rounded-full border transition-colors ${
                  doc.triZone.enabled
                    ? 'border-[#e6c27a] bg-[#e6c27a]/25'
                    : 'border-[#373c4f] bg-[#0e0f13]'
                }`}
              >
                <span
                  className={`block h-3.5 w-3.5 rounded-full transition-transform ${
                    doc.triZone.enabled
                      ? 'translate-x-4 bg-[#e6c27a]'
                      : 'translate-x-0.5 bg-[#6c7285]'
                  }`}
                />
              </button>
            </div>

            {/* Tri-Zone Mode Selector */}
            <div className="grid grid-cols-3 gap-1">
              {TRIZONE_MODES.map((m) => {
                const active = doc.triZone.mode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      dispatchCommand(
                        {
                          type: 'UPDATE_TRIZONE',
                          patch: { mode: m.id, edgeAbsorptionPx: m.edgePx },
                        },
                        'ui',
                      )
                    }
                    title={m.desc}
                    className={`rounded border px-1.5 py-1.5 text-center text-[10px] font-medium transition-colors ${
                      active
                        ? 'border-[#e6c27a]/65 bg-[#e6c27a]/15 text-[#f4d89b]'
                        : 'border-[#292d3b] bg-[#0e0f13] text-[#a1a7b8] hover:border-[#373c4f] hover:text-[#eef0f6]'
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>

            {/* HF Injection & Lab Chroma Sliders */}
            <div className="flex flex-col gap-2.5 rounded-md border border-[#292d3b] bg-[#0e0f13]/75 p-2.5">
              <PrecisionSlider
                label="高频微距细节注入 (镶爪/刻字)"
                value={doc.triZone.hfStrength}
                min={0}
                max={1}
                step={0.01}
                displayValue={`${Math.round(doc.triZone.hfStrength * 100)}%`}
                onChange={(v) =>
                  dispatchCommand({ type: 'UPDATE_TRIZONE', patch: { hfStrength: v } }, 'ui')
                }
              />
              <PrecisionSlider
                label="CIE Lab 色度锁定强度 (a* / b*)"
                value={doc.triZone.chromaLockStrength}
                min={0}
                max={1}
                step={0.01}
                displayValue={`${Math.round(doc.triZone.chromaLockStrength * 100)}%`}
                onChange={(v) =>
                  dispatchCommand(
                    { type: 'UPDATE_TRIZONE', patch: { chromaLockStrength: v } },
                    'ui',
                  )
                }
              />
              <PrecisionSlider
                label="环境光亮度融合 (Ambient L*)"
                value={doc.triZone.ambientLumaBlend}
                min={0}
                max={1}
                step={0.01}
                displayValue={`${Math.round(doc.triZone.ambientLumaBlend * 100)}%`}
                onChange={(v) =>
                  dispatchCommand(
                    { type: 'UPDATE_TRIZONE', patch: { ambientLumaBlend: v } },
                    'ui',
                  )
                }
              />
              <PrecisionSlider
                label="Zone B 边缘吸光带宽"
                value={doc.triZone.edgeAbsorptionPx}
                min={0}
                max={16}
                step={1}
                displayValue={`${doc.triZone.edgeAbsorptionPx} px`}
                onChange={(v) =>
                  dispatchCommand(
                    { type: 'UPDATE_TRIZONE', patch: { edgeAbsorptionPx: v } },
                    'ui',
                  )
                }
              />
            </div>

            {/* Precious Metal Guardrail Pills */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-medium text-[#a1a7b8]">贵金属色准基准 (D65 Lab)</span>
                <span className="font-mono text-[9px] tabular-nums text-[#6c7285]">
                  L*{activeMetalSpec.targetLab.L.toFixed(0)} a*
                  {activeMetalSpec.targetLab.a.toFixed(1)} b*
                  {activeMetalSpec.targetLab.b.toFixed(1)}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {METAL_ORDER.map(({ id, shortLabel }) => {
                  const spec = PRECIOUS_METAL_SPECS[id];
                  const active = doc.triZone.metalPreset === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() =>
                        dispatchCommand(
                          { type: 'UPDATE_TRIZONE', patch: { metalPreset: id } },
                          'ui',
                        )
                      }
                      className={`flex items-center gap-1.5 rounded border px-2 py-1 text-[10px] transition-colors ${
                        active
                          ? 'border-[#e6c27a]/70 bg-[#1c1f29] text-[#f4d89b]'
                          : 'border-[#292d3b] bg-[#0e0f13] text-[#a1a7b8] hover:border-[#373c4f] hover:text-[#eef0f6]'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/25"
                        style={{ backgroundColor: spec.swatchHex }}
                      />
                      <span className="truncate">{shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live CIEDE2000 ΔE00 Traffic-Light Gauge */}
            <div className="rounded-md border border-[#292d3b] bg-[#0e0f13] p-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold tracking-wide text-[#eef0f6]">
                  CIEDE2000 ΔE₀₀ 色准红绿灯
                </span>
                {metrics ? (
                  <span
                    className={`flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                      metrics.status === 'green'
                        ? 'border-[#34d399]/40 bg-[#34d399]/12 text-[#34d399]'
                        : metrics.status === 'yellow'
                          ? 'border-[#fbbf24]/40 bg-[#fbbf24]/12 text-[#fbbf24]'
                          : 'border-[#f87171]/45 bg-[#f87171]/12 text-[#f87171]'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        metrics.status === 'green'
                          ? 'bg-[#34d399]'
                          : metrics.status === 'yellow'
                            ? 'bg-[#fbbf24]'
                            : 'bg-[#f87171]'
                      }`}
                    />
                    {metrics.status === 'green'
                      ? '绿灯严选'
                      : metrics.status === 'yellow'
                        ? '黄灯警戒'
                        : '红灯偏色'}{' '}
                    {metrics.deltaE00LockedChroma.toFixed(2)}
                  </span>
                ) : (
                  <span className="font-mono text-[10px] text-[#6c7285]">待运行校验</span>
                )}
              </div>

              {/* Segmented Traffic-Light Meter Bar (0..1.8 Green | 1.8..3.5 Yellow | 3.5..6+ Red) */}
              <div className="relative mt-2.5 mb-1.5 h-2 overflow-hidden rounded-full bg-[#1c1f29]">
                <div className="flex h-full w-full">
                  <div className="h-full w-[30%] bg-[#34d399]/75" />
                  <div className="h-full w-[28.3%] bg-[#fbbf24]/75" />
                  <div className="h-full flex-1 bg-[#f87171]/75" />
                </div>
                {lockedChromaDe !== null && (
                  <div
                    className="absolute top-0 bottom-0 w-1 -translate-x-1/2 rounded-full bg-white shadow-[0_0_8px_#ffffff]"
                    style={{ left: `${gaugePercent}%` }}
                  />
                )}
              </div>
              <div className="flex justify-between font-mono text-[9px] tabular-nums text-[#6c7285]">
                <span>0.0</span>
                <span className="text-[#34d399]">≤1.8 绿</span>
                <span className="text-[#fbbf24]">≤3.5 黄</span>
                <span className="text-[#f87171]">&gt;3.5 红</span>
              </div>

              {/* Raw vs Locked Telemetry Matrix */}
              <div className="mt-2.5 grid grid-cols-3 gap-1.5 font-mono text-[10px] tabular-nums">
                <div className="rounded border border-[#292d3b] bg-[#15171e] px-2 py-1.5">
                  <div className="text-[9px] text-[#6c7285]">Raw 色差</div>
                  <div className="mt-0.5 text-[#a1a7b8]">
                    {metrics ? metrics.deltaE00RawChroma.toFixed(2) : '—'}
                  </div>
                  <div className="text-[8px] text-[#6c7285]">
                    全色 {metrics ? metrics.deltaE00RawFull.toFixed(2) : '—'}
                  </div>
                </div>
                <div className="rounded border border-[#292d3b] bg-[#15171e] px-2 py-1.5">
                  <div className="text-[9px] text-[#6c7285]">锁后色差</div>
                  <div className="mt-0.5 font-semibold text-[#34d399]">
                    {metrics ? metrics.deltaE00LockedChroma.toFixed(2) : '—'}
                  </div>
                  <div className="text-[8px] text-[#6c7285]">
                    全色 {metrics ? metrics.deltaE00LockedFull.toFixed(2) : '—'}
                  </div>
                </div>
                <div className="rounded border border-[#292d3b] bg-[#15171e] px-2 py-1.5">
                  <div className="text-[9px] text-[#6c7285]">Zone A PSNR</div>
                  <div className="mt-0.5 text-[#f4d89b]">
                    {metrics ? `${metrics.zoneAPsnrAfter.toFixed(1)}dB` : '—'}
                  </div>
                  <div className="text-[8px] text-[#6c7285]">
                    前 {metrics ? `${metrics.zoneAPsnrBefore.toFixed(1)}` : '—'}
                  </div>
                </div>
              </div>
            </div>

            {/* Inline AI QA Judge Report (when run) */}
            {qaReport && (
              <div className="rounded-md border border-[#e6c27a]/30 bg-[#191712] p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold text-[#f4d89b]">
                    gem-4-hydrogen AI 质检报告
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                      qaReport.ready
                        ? 'bg-[#34d399]/15 text-[#34d399]'
                        : 'bg-[#fbbf24]/15 text-[#fbbf24]'
                    }`}
                  >
                    {qaReport.ready ? '可上架' : '建议复修'}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-1.5 font-mono text-[10px] tabular-nums">
                  <div className="rounded bg-[#0e0f13] px-2 py-1 text-center">
                    <div className="text-[9px] text-[#6c7285]">结构保真</div>
                    <div className="text-[#eef0f6]">{qaReport.structureScore}</div>
                  </div>
                  <div className="rounded bg-[#0e0f13] px-2 py-1 text-center">
                    <div className="text-[9px] text-[#6c7285]">贵金属色准</div>
                    <div className="text-[#34d399]">{qaReport.colorScore}</div>
                  </div>
                  <div className="rounded bg-[#0e0f13] px-2 py-1 text-center">
                    <div className="text-[9px] text-[#6c7285]">光影贴合</div>
                    <div className="text-[#e6c27a]">{qaReport.shadowScore}</div>
                  </div>
                </div>
                {qaReport.defects.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {qaReport.defects.slice(0, 3).map((d, i) => (
                      <span
                        key={i}
                        className="rounded border border-[#fbbf24]/30 bg-[#0e0f13] px-1.5 py-0.5 text-[9px] text-[#fbbf24]"
                      >
                        {d}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Action Triggers */}
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                disabled={isProcessing}
                onClick={() =>
                  dispatchCommand({ type: 'TRIGGER_LAB_COLOR_LOCK' }, 'ui')
                }
                className="flex h-8 w-full items-center justify-center gap-1.5 rounded bg-gradient-to-r from-[#e6c27a] to-[#d6ab5a] text-[11px] font-semibold text-[#0e0f13] shadow-[0_0_16px_rgba(230,194,122,0.18)] transition-all hover:from-[#f4d89b] hover:to-[#e6c27a] disabled:opacity-45"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>执行高低频 + 色度锁</span>
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={onRunQaJudge}
                className="flex h-7 w-full items-center justify-center gap-1.5 rounded border border-[#373c4f] bg-[#1c1f29] text-[11px] font-medium text-[#eef0f6] transition-colors hover:border-[#e6c27a]/60 hover:text-[#f4d89b] disabled:opacity-45"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#e6c27a]" />
                <span>AI 质检（gem-4-hydrogen）</span>
              </button>
            </div>
          </div>
        )}

        {/* ================= TAB 2: 2.5D BLACK-CARD RELIGHT ================= */}
        {activeTab === 'relight' && (
          <div className="flex flex-col gap-3">
            {/* Master GPU Relight Header */}
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] font-semibold text-[#eef0f6]">
                  2.5D 黑白卡商业打光棚
                </div>
                <div className="text-[10px] text-[#6c7285]">
                  WebGL2 实时法线重打光 · 0 API 费用
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={doc.relight.enabled}
                onClick={() =>
                  dispatchCommand(
                    { type: 'UPDATE_RELIGHT', patch: { enabled: !doc.relight.enabled } },
                    'ui',
                  )
                }
                className={`relative h-5 w-9 rounded-full border transition-colors ${
                  doc.relight.enabled
                    ? 'border-[#e6c27a] bg-[#e6c27a]/25'
                    : 'border-[#373c4f] bg-[#0e0f13]'
                }`}
              >
                <span
                  className={`block h-3.5 w-3.5 rounded-full transition-transform ${
                    doc.relight.enabled
                      ? 'translate-x-4 bg-[#e6c27a]'
                      : 'translate-x-0.5 bg-[#6c7285]'
                  }`}
                />
              </button>
            </div>

            {/* Luxury Studio Presets */}
            <div className="grid grid-cols-2 gap-1.5">
              {LUXURY_RELIGHT_PRESETS.map((preset, idx) => {
                const active = doc.relight.presetName === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      dispatchCommand(
                        { type: 'APPLY_RELIGHT_PRESET', presetName: preset.id },
                        'ui',
                      )
                    }
                    className={`flex items-center justify-between rounded border px-2 py-1.5 text-left transition-colors ${
                      idx === 4 ? 'col-span-2' : ''
                    } ${
                      active
                        ? 'border-[#e6c27a]/70 bg-[#e6c27a]/14 text-[#f4d89b]'
                        : 'border-[#292d3b] bg-[#0e0f13] text-[#a1a7b8] hover:border-[#373c4f] hover:text-[#eef0f6]'
                    }`}
                  >
                    <span className="truncate text-[10px] font-medium">{preset.label}</span>
                    <span className="ml-1 shrink-0 text-[9px] text-[#6c7285]">{preset.tag}</span>
                  </button>
                );
              })}
            </div>

            {/* Interactive Mini Light-Direction Sphere Pad */}
            <div className="flex items-center gap-3 rounded-md border border-[#292d3b] bg-[#0e0f13] p-2.5">
              <div
                ref={padRef}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDraggingOrb(true);
                  updateLightFromPointer(e.clientX, e.clientY);
                }}
                onPointerMove={(e) => {
                  if (draggingOrb) updateLightFromPointer(e.clientX, e.clientY);
                }}
                onPointerUp={() => setDraggingOrb(false)}
                className="relative h-24 w-24 shrink-0 cursor-crosshair rounded-full border border-[#373c4f] shadow-inner"
                style={{
                  background: `radial-gradient(circle at ${(doc.relight.lightX + 1) * 50}% ${(doc.relight.lightY + 1) * 50}%, rgba(244,216,155,0.42), rgba(28,31,41,0.88) 46%, #090a0d 100%)`,
                }}
                title="拖拽调节 2.5D 主光源球面方位"
              >
                {/* Polar Reticle */}
                <div className="pointer-events-none absolute inset-3 rounded-full border border-dashed border-[#373c4f]/70" />
                <div className="pointer-events-none absolute inset-x-2 top-1/2 h-px bg-[#292d3b]" />
                <div className="pointer-events-none absolute inset-y-2 left-1/2 w-px bg-[#292d3b]" />
                {/* Glowing Light Orb */}
                <div
                  className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white bg-[#e6c27a] shadow-[0_0_12px_rgba(230,194,122,0.95)]"
                  style={{
                    left: `${(doc.relight.lightX + 1) * 50}%`,
                    top: `${(doc.relight.lightY + 1) * 50}%`,
                  }}
                />
              </div>

              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <div className="flex items-center gap-1 text-[10px] font-semibold text-[#eef0f6]">
                  <Lightbulb className="h-3 w-3 text-[#e6c27a]" />
                  <span>主光源球面定位</span>
                </div>
                <div className="grid grid-cols-2 gap-1 font-mono text-[10px] tabular-nums">
                  <div className="rounded border border-[#292d3b] bg-[#15171e] px-1.5 py-1">
                    <span className="text-[#6c7285]">X </span>
                    <span className="text-[#f4d89b]">{doc.relight.lightX.toFixed(2)}</span>
                  </div>
                  <div className="rounded border border-[#292d3b] bg-[#15171e] px-1.5 py-1">
                    <span className="text-[#6c7285]">Y </span>
                    <span className="text-[#f4d89b]">{doc.relight.lightY.toFixed(2)}</span>
                  </div>
                </div>
                <label className="mt-0.5 flex cursor-pointer items-center justify-between rounded border border-[#292d3b] bg-[#15171e] px-2 py-1 text-[10px]">
                  <span className="text-[#eef0f6]">贵金属防偏色锁</span>
                  <input
                    type="checkbox"
                    checked={doc.relight.hueLock}
                    onChange={(e) =>
                      dispatchCommand(
                        { type: 'UPDATE_RELIGHT', patch: { hueLock: e.target.checked } },
                        'ui',
                      )
                    }
                    className="accent-[#e6c27a]"
                  />
                </label>
              </div>
            </div>

            {/* Studio Lighting Sliders */}
            <div className="flex flex-col gap-2 rounded-md border border-[#292d3b] bg-[#0e0f13]/75 p-2.5">
              <PrecisionSlider
                label="柔光箱主光 (Softbox)"
                value={doc.relight.softbox}
                min={0}
                max={1}
                step={0.01}
                displayValue={`${Math.round(doc.relight.softbox * 100)}%`}
                onChange={(v) =>
                  dispatchCommand({ type: 'UPDATE_RELIGHT', patch: { softbox: v } }, 'ui')
                }
              />
              <PrecisionSlider
                label="黑卡负补光压暗 (Black Card)"
                value={doc.relight.blackCard}
                min={0}
                max={1}
                step={0.01}
                displayValue={`${Math.round(doc.relight.blackCard * 100)}%`}
                onChange={(v) =>
                  dispatchCommand({ type: 'UPDATE_RELIGHT', patch: { blackCard: v } }, 'ui')
                }
              />
              <PrecisionSlider
                label="轮廓勾边光 (Rim Light)"
                value={doc.relight.rim}
                min={0}
                max={1}
                step={0.01}
                displayValue={`${Math.round(doc.relight.rim * 100)}%`}
                onChange={(v) =>
                  dispatchCommand({ type: 'UPDATE_RELIGHT', patch: { rim: v } }, 'ui')
                }
              />
              <PrecisionSlider
                label="切面高光锐度 (Sharpness)"
                value={doc.relight.sharpness}
                min={0}
                max={1}
                step={0.01}
                displayValue={`${Math.round(doc.relight.sharpness * 100)}%`}
                onChange={(v) =>
                  dispatchCommand({ type: 'UPDATE_RELIGHT', patch: { sharpness: v } }, 'ui')
                }
              />
              <PrecisionSlider
                label="棚拍色温 (冷铂 ← → 暖金)"
                value={doc.relight.temperature}
                min={-1}
                max={1}
                step={0.02}
                displayValue={`${doc.relight.temperature > 0 ? '+' : ''}${Math.round(
                  doc.relight.temperature * 100,
                )}`}
                onChange={(v) =>
                  dispatchCommand(
                    { type: 'UPDATE_RELIGHT', patch: { temperature: v } },
                    'ui',
                  )
                }
              />
              <PrecisionSlider
                label="微距焦点深度 (Focus Depth)"
                value={doc.relight.focusDepth}
                min={0}
                max={1}
                step={0.01}
                displayValue={`${Math.round(doc.relight.focusDepth * 100)}%`}
                onChange={(v) =>
                  dispatchCommand({ type: 'UPDATE_RELIGHT', patch: { focusDepth: v } }, 'ui')
                }
              />
              <PrecisionSlider
                label="浅景深虚化 (Bokeh)"
                value={doc.relight.bokeh}
                min={0}
                max={1}
                step={0.01}
                displayValue={`${Math.round(doc.relight.bokeh * 100)}%`}
                onChange={(v) =>
                  dispatchCommand({ type: 'UPDATE_RELIGHT', patch: { bokeh: v } }, 'ui')
                }
              />
              <PrecisionSlider
                label="宝石火彩星芒 (Gemstone Glint)"
                value={doc.relight.glint}
                min={0}
                max={1}
                step={0.01}
                displayValue={`${Math.round(doc.relight.glint * 100)}%`}
                onChange={(v) =>
                  dispatchCommand({ type: 'UPDATE_RELIGHT', patch: { glint: v } }, 'ui')
                }
              />
            </div>

            {/* 3D Normal & Depth Perception Trigger + Thumbnails */}
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={isProcessing}
                onClick={onRunPerception}
                className="flex h-8 w-full items-center justify-center gap-1.5 rounded border border-[#e6c27a]/55 bg-[#1c1f29] text-[11px] font-medium text-[#f4d89b] transition-colors hover:bg-[#232634] disabled:opacity-45"
              >
                <Cpu className="h-3.5 w-3.5 text-[#e6c27a]" />
                <span>生成 3D 法线 & 深度感知</span>
              </button>

              {(subjectLayer?.normalMapUrl || subjectLayer?.depthMapUrl) && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="overflow-hidden rounded border border-[#292d3b] bg-[#0e0f13]">
                    <div className="border-b border-[#292d3b] px-2 py-0.5 text-[9px] text-[#a1a7b8]">
                      Surface Normal Map
                    </div>
                    {subjectLayer.normalMapUrl && (
                      <img
                        src={subjectLayer.normalMapUrl}
                        alt="Normal Map"
                        className="h-16 w-full object-contain p-1"
                      />
                    )}
                  </div>
                  <div className="overflow-hidden rounded border border-[#292d3b] bg-[#0e0f13]">
                    <div className="border-b border-[#292d3b] px-2 py-0.5 text-[9px] text-[#a1a7b8]">
                      Macro Depth Map
                    </div>
                    {subjectLayer.depthMapUrl && (
                      <img
                        src={subjectLayer.depthMapUrl}
                        alt="Depth Map"
                        className="h-16 w-full object-contain p-1"
                      />
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= TAB 3: COLOR GRADING & TYPOGRAPHY ================= */}
        {activeTab === 'grade_text' && (
          <div className="flex flex-col gap-3">
            {/* Color Grading Block */}
            <div className="rounded-md border border-[#292d3b] bg-[#0e0f13]/75 p-2.5">
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#eef0f6]">
                  <Aperture className="h-3.5 w-3.5 text-[#e6c27a]" />
                  <span>非破坏奢品调色</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    dispatchCommand(
                      {
                        type: 'SET_ADJUSTMENTS',
                        patch: { ...DEFAULT_ADJUSTMENT_DATA },
                      },
                      'ui',
                    )
                  }
                  className="flex items-center gap-1 text-[10px] text-[#a1a7b8] hover:text-[#f4d89b]"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  重置
                </button>
              </div>

              <div className="flex flex-col gap-2">
                <PrecisionSlider
                  label="曝光 (Exposure)"
                  value={activeAdjustments.exposure}
                  min={-1}
                  max={1}
                  step={0.02}
                  displayValue={`${activeAdjustments.exposure >= 0 ? '+' : ''}${activeAdjustments.exposure.toFixed(2)} EV`}
                  onChange={(v) =>
                    dispatchCommand({ type: 'SET_ADJUSTMENTS', patch: { exposure: v } }, 'ui')
                  }
                />
                <PrecisionSlider
                  label="对比度 (Contrast)"
                  value={activeAdjustments.contrast}
                  min={-1}
                  max={1}
                  step={0.02}
                  displayValue={`${Math.round(activeAdjustments.contrast * 100)}`}
                  onChange={(v) =>
                    dispatchCommand({ type: 'SET_ADJUSTMENTS', patch: { contrast: v } }, 'ui')
                  }
                />
                <PrecisionSlider
                  label="高光回收 (Highlights)"
                  value={activeAdjustments.highlights}
                  min={-1}
                  max={1}
                  step={0.02}
                  displayValue={`${Math.round(activeAdjustments.highlights * 100)}`}
                  onChange={(v) =>
                    dispatchCommand({ type: 'SET_ADJUSTMENTS', patch: { highlights: v } }, 'ui')
                  }
                />
                <PrecisionSlider
                  label="暗部层次 (Shadows)"
                  value={activeAdjustments.shadows}
                  min={-1}
                  max={1}
                  step={0.02}
                  displayValue={`${Math.round(activeAdjustments.shadows * 100)}`}
                  onChange={(v) =>
                    dispatchCommand({ type: 'SET_ADJUSTMENTS', patch: { shadows: v } }, 'ui')
                  }
                />
                <PrecisionSlider
                  label="饱和度 (Saturation)"
                  value={activeAdjustments.saturation}
                  min={-1}
                  max={1}
                  step={0.02}
                  displayValue={`${Math.round(activeAdjustments.saturation * 100)}`}
                  onChange={(v) =>
                    dispatchCommand({ type: 'SET_ADJUSTMENTS', patch: { saturation: v } }, 'ui')
                  }
                />
                <PrecisionSlider
                  label="色温 (Temperature)"
                  value={activeAdjustments.temperature}
                  min={-1}
                  max={1}
                  step={0.02}
                  displayValue={`${Math.round(activeAdjustments.temperature * 100)}`}
                  onChange={(v) =>
                    dispatchCommand(
                      { type: 'SET_ADJUSTMENTS', patch: { temperature: v } },
                      'ui',
                    )
                  }
                />
                <PrecisionSlider
                  label="微距清晰度 (Clarity)"
                  value={activeAdjustments.clarity}
                  min={-1}
                  max={1}
                  step={0.02}
                  displayValue={`${Math.round(activeAdjustments.clarity * 100)}`}
                  onChange={(v) =>
                    dispatchCommand({ type: 'SET_ADJUSTMENTS', patch: { clarity: v } }, 'ui')
                  }
                />
              </div>
            </div>

            {/* Vector Typography Block */}
            <div className="rounded-md border border-[#292d3b] bg-[#0e0f13]/75 p-2.5">
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#eef0f6]">
                  <Type className="h-3.5 w-3.5 text-[#e6c27a]" />
                  <span>矢量奢品排版</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    dispatchCommand(
                      {
                        type: 'ADD_TEXT_LAYER',
                        text: 'LUMINA · HAUTE JOAILLERIE',
                        fontSize: 40,
                        letterSpacing: 4,
                        color: '#f4e3be',
                      },
                      'ui',
                    )
                  }
                  className="flex items-center gap-1 rounded border border-[#e6c27a]/45 bg-[#e6c27a]/10 px-2 py-0.5 text-[10px] text-[#f4d89b] hover:bg-[#e6c27a]/20"
                >
                  <Plus className="h-2.5 w-2.5" />
                  新建文字
                </button>
              </div>

              {selectedLayer?.type === 'vector_text' && selectedLayer.textData ? (
                <div className="flex flex-col gap-2">
                  <textarea
                    rows={2}
                    value={selectedLayer.textData.text}
                    onChange={(e) =>
                      updateLayer(selectedLayer.id, {
                        textData: {
                          ...selectedLayer.textData!,
                          text: e.target.value,
                        },
                      })
                    }
                    className="w-full resize-none rounded border border-[#292d3b] bg-[#15171e] px-2 py-1.5 text-[11px] text-[#eef0f6] outline-none focus:border-[#e6c27a]"
                  />

                  <select
                    value={selectedLayer.textData.fontFamily}
                    onChange={(e) =>
                      updateLayer(selectedLayer.id, {
                        textData: {
                          ...selectedLayer.textData!,
                          fontFamily: e.target.value,
                        },
                      })
                    }
                    className="h-7 rounded border border-[#292d3b] bg-[#15171e] px-2 text-[10px] text-[#eef0f6] outline-none focus:border-[#e6c27a]"
                  >
                    {LUXURY_FONTS.map((f) => (
                      <option key={f.value} value={f.value}>
                        {f.label}
                      </option>
                    ))}
                  </select>

                  <PrecisionSlider
                    label="字号"
                    value={selectedLayer.textData.fontSize}
                    min={12}
                    max={140}
                    step={1}
                    displayValue={`${selectedLayer.textData.fontSize} px`}
                    onChange={(v) =>
                      updateLayer(selectedLayer.id, {
                        textData: { ...selectedLayer.textData!, fontSize: v },
                      })
                    }
                  />

                  <PrecisionSlider
                    label="字间距 (Tracking)"
                    value={selectedLayer.textData.letterSpacing}
                    min={-2}
                    max={24}
                    step={0.5}
                    displayValue={`${selectedLayer.textData.letterSpacing} px`}
                    onChange={(v) =>
                      updateLayer(selectedLayer.id, {
                        textData: { ...selectedLayer.textData!, letterSpacing: v },
                      })
                    }
                  />

                  {/* Color Swatches & Align */}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-1">
                      {TEXT_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() =>
                            updateLayer(selectedLayer.id, {
                              textData: { ...selectedLayer.textData!, color: hex },
                            })
                          }
                          className={`h-4 w-4 rounded-full border ${
                            selectedLayer.textData?.color === hex
                              ? 'scale-110 border-[#e6c27a] ring-1 ring-[#e6c27a]'
                              : 'border-white/25'
                          }`}
                          style={{ backgroundColor: hex }}
                          title={hex}
                        />
                      ))}
                      <input
                        type="color"
                        value={selectedLayer.textData.color}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, {
                            textData: {
                              ...selectedLayer.textData!,
                              color: e.target.value,
                            },
                          })
                        }
                        className="h-4 w-5 cursor-pointer rounded border border-[#292d3b] bg-transparent"
                        title="自定义文字色"
                      />
                    </div>

                    <div className="flex items-center rounded border border-[#292d3b] bg-[#15171e] p-0.5">
                      {(
                        [
                          { id: 'left', Icon: AlignLeft },
                          { id: 'center', Icon: AlignCenter },
                          { id: 'right', Icon: AlignRight },
                        ] as const
                      ).map(({ id, Icon }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() =>
                            updateLayer(selectedLayer.id, {
                              textData: { ...selectedLayer.textData!, align: id },
                            })
                          }
                          className={`rounded p-1 ${
                            selectedLayer.textData?.align === id
                              ? 'bg-[#e6c27a]/20 text-[#f4d89b]'
                              : 'text-[#6c7285] hover:text-[#eef0f6]'
                          }`}
                        >
                          <Icon className="h-3 w-3" />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-[10px] leading-relaxed text-[#6c7285]">
                  选中图层栈中的矢量文字层（或按 <kbd className="font-mono text-[#a1a7b8]">T</kbd> 点击画布），即可在此调节衬线字体、奢品宽字距、香槟金色板与排版对齐。
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
