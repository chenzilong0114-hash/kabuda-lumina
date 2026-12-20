import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Columns2,
  PanelBottomClose,
  PanelBottomOpen,
  Ruler,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useStudioStore } from '../store/studioStore';
import type { ColorGuardStatus, StagingCandidate } from '../types/document';

interface RoiStagingBarProps {
  lastLatencyMs: number | null;
  onOpenCompare: (candidateId: string) => void;
  onPromoteAndLock: (candidateId: string) => void;
  onRunQaJudge: (candidateId: string) => void;
}

type UiResolution = '1K' | '2K' | '4K' | '8K';
type GenerationKind = 'roi_wear' | 'scene';

interface ModelOption {
  id: string;
  label: string;
  costCny: number;
}

const CURATED_IMAGE_MODELS: ModelOption[] = [
  { id: 'banana-3', label: 'banana-3', costCny: 0.27 },
  { id: 'gpt-image-2.6-sunburst-特价', label: 'gpt-image-2.6-sunburst-特价', costCny: 0.09 },
  { id: 'tt-image-2.6', label: 'tt-image-2.6', costCny: 0.065 },
  { id: 'doubao-seedream-5-5-261028', label: 'doubao-seedream-5-5-261028', costCny: 0.33 },
  { id: 'muse-image', label: 'muse-image', costCny: 0.1 },
];

const QUICK_PROMPTS: { label: string; prompt: string; kind: GenerationKind }[] = [
  {
    label: '法式纤指佩戴',
    prompt: '高奢珠宝手部佩戴微距大片，自然皮肤纹理与真实接触投影，保持原始18K金与钻石火彩',
    kind: 'roi_wear',
  },
  {
    label: '黑曜石丝绒棚拍',
    prompt: '蒂芙尼级商业棚拍，深邃黑曜石丝绒台面，冷调黑白卡锐利金属勾边，微距浅景深',
    kind: 'scene',
  },
  {
    label: '暖金大理石礼盒',
    prompt: '卡地亚风格暖调香槟金光影，温润天然白纹大理石几何底座，柔和窗光反射与微弱折射投影',
    kind: 'scene',
  },
];

function deltaEBadgeStyle(status?: ColorGuardStatus): string {
  if (status === 'green') return 'border-[#34d399]/40 bg-[#34d399]/12 text-[#34d399]';
  if (status === 'yellow') return 'border-[#fbbf24]/40 bg-[#fbbf24]/12 text-[#fbbf24]';
  if (status === 'red') return 'border-[#f87171]/45 bg-[#f87171]/12 text-[#f87171]';
  return 'border-[#292d3b] bg-[#1c1f29] text-[#a1a7b8]';
}

export const RoiStagingBar: React.FC<RoiStagingBarProps> = ({
  lastLatencyMs,
  onOpenCompare,
  onPromoteAndLock,
  onRunQaJudge,
}) => {
  const activeTool = useStudioStore((s) => s.activeTool);
  const doc = useStudioStore((s) => s.document);
  const availableModels = useStudioStore((s) => s.availableModels);
  const selectedImageModel = useStudioStore((s) => s.selectedImageModel);
  const setSelectedImageModel = useStudioStore((s) => s.setSelectedImageModel);
  const isProcessing = useStudioStore((s) => s.isProcessing);
  const dispatchCommand = useStudioStore((s) => s.dispatchCommand);
  const setActiveCandidate = useStudioStore((s) => s.setActiveCandidate);
  const removeStagingCandidate = useStudioStore((s) => s.removeStagingCandidate);

  const [collapsed, setCollapsed] = useState(false);
  const [genMode, setGenMode] = useState<GenerationKind>('roi_wear');
  const [resolution, setResolution] = useState<UiResolution>('2K');
  const [prompt, setPrompt] = useState(
    '高奢珠宝微距棚拍佩戴效果，真实肌肤贴合阴影，严格锁定原始金属色泽与宝石切面火彩',
  );

  // Auto-open and switch to ROI wear mode when user activates ROI tool ('M')
  useEffect(() => {
    if (activeTool === 'roi') {
      setCollapsed(false);
      setGenMode('roi_wear');
    }
  }, [activeTool]);

  const modelOptions = useMemo<ModelOption[]>(() => {
    const map = new Map<string, ModelOption>();
    for (const m of CURATED_IMAGE_MODELS) {
      map.set(m.id, m);
    }
    for (const remote of availableModels) {
      if (remote.category !== 'image_gen' && remote.category !== 'image_edit') continue;
      const existing = map.get(remote.id);
      map.set(remote.id, {
        id: remote.id,
        label: existing ? existing.label : remote.id,
        costCny: remote.estimatedCostCny ?? existing?.costCny ?? 0.18,
      });
    }
    return Array.from(map.values());
  }, [availableModels]);

  // Default to banana-3 if current selection is not in merged list
  const effectiveModelId = useMemo(() => {
    if (modelOptions.some((m) => m.id === selectedImageModel)) {
      return selectedImageModel;
    }
    return modelOptions[0]?.id ?? 'banana-3';
  }, [modelOptions, selectedImageModel]);

  const subjectLayer = useMemo(
    () => doc.layers.find((l) => l.role === 'jewelry_subject'),
    [doc.layers],
  );
  const jewelryMm = doc.roiBox?.jewelryMm ?? subjectLayer?.realWidthMm ?? 12;

  const handleGenerate = () => {
    const trimmed = prompt.trim();
    if (!trimmed || isProcessing) return;

    const apiResolution: '1K' | '2K' | '4K' = resolution === '8K' ? '4K' : resolution;

    if (genMode === 'roi_wear') {
      dispatchCommand(
        {
          type: 'TRIGGER_AI_ROI_WEARING',
          prompt: resolution === '8K' ? `${trimmed}，8K超微距精细质感` : trimmed,
          model: effectiveModelId,
          roiBox: doc.roiBox ?? undefined,
          autoColorLock: doc.triZone.enabled,
        },
        'ui',
      );
    } else {
      dispatchCommand(
        {
          type: 'TRIGGER_AI_SCENE',
          prompt: resolution === '8K' ? `${trimmed}，8K超微距商业精修` : trimmed,
          model: effectiveModelId,
          resolution: apiResolution,
          autoColorLock: doc.triZone.enabled,
        },
        'ui',
      );
    }
  };

  if (collapsed) {
    return (
      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center px-3">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="pointer-events-auto flex items-center gap-2 rounded-full border border-[#373c4f] bg-[#15171e]/95 px-3.5 py-1.5 text-[11px] text-[#eef0f6] shadow-2xl backdrop-blur-md transition-colors hover:border-[#e6c27a]/60"
        >
          <Sparkles className="h-3.5 w-3.5 text-[#e6c27a]" />
          <span>展开 ROI 局部生成 & 候选暂存条</span>
          <span className="font-mono text-[10px] tabular-nums text-[#e6c27a]">
            饰品 {jewelryMm}mm
          </span>
          {doc.stagingCandidates.length > 0 && (
            <span className="rounded-full bg-[#e6c27a]/20 px-1.5 py-[1px] font-mono text-[10px] tabular-nums text-[#f4d89b]">
              {doc.stagingCandidates.length}
            </span>
          )}
          <PanelBottomOpen className="h-3.5 w-3.5 text-[#a1a7b8]" />
        </button>
      </div>
    );
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-2.5 z-20 flex justify-center px-3">
      <section
        aria-label="ROI 生成与候选暂存台"
        className="pointer-events-auto w-full max-w-[880px] overflow-hidden rounded-lg border border-[#373c4f]/90 bg-[#15171e]/94 shadow-[0_18px_56px_rgba(0,0,0,0.78)] backdrop-blur-xl"
      >
        {/* Top Control Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#292d3b] bg-[#0e0f13]/70 px-3 py-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {/* ROI vs Full Scene Mode Pill */}
            <div className="flex items-center rounded border border-[#292d3b] bg-[#0e0f13] p-0.5 text-[10px]">
              <button
                type="button"
                onClick={() => setGenMode('roi_wear')}
                className={`rounded px-2 py-0.5 font-medium transition-colors ${
                  genMode === 'roi_wear'
                    ? 'bg-[#1c1f29] text-[#f4d89b]'
                    : 'text-[#a1a7b8] hover:text-[#eef0f6]'
                }`}
              >
                ROI 佩戴
              </button>
              <button
                type="button"
                onClick={() => setGenMode('scene')}
                className={`rounded px-2 py-0.5 font-medium transition-colors ${
                  genMode === 'scene'
                    ? 'bg-[#1c1f29] text-[#f4d89b]'
                    : 'text-[#a1a7b8] hover:text-[#eef0f6]'
                }`}
              >
                场景渲染
              </button>
            </div>

            {/* Model Selector */}
            <select
              value={effectiveModelId}
              onChange={(e) => setSelectedImageModel(e.target.value)}
              aria-label="选择图像生成模型"
              className="h-6 rounded border border-[#292d3b] bg-[#1c1f29] px-2 font-mono text-[10px] text-[#eef0f6] outline-none focus:border-[#e6c27a]"
            >
              {modelOptions.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} · ¥{m.costCny < 0.1 ? m.costCny.toFixed(3) : m.costCny.toFixed(2)}
                </option>
              ))}
            </select>

            {/* Resolution Selector (1K / 2K / 4K / 8K) */}
            <div
              className="flex items-center rounded border border-[#292d3b] bg-[#0e0f13] p-0.5 font-mono text-[10px]"
              role="group"
              aria-label="输出分辨率"
            >
              {(['1K', '2K', '4K', '8K'] as const).map((res) => (
                <button
                  key={res}
                  type="button"
                  onClick={() => setResolution(res)}
                  title={res === '8K' ? '4K 原生推理 + 2× 珠宝微距超分提示' : `${res} 分辨率`}
                  className={`rounded px-1.5 py-0.5 tabular-nums transition-colors ${
                    resolution === res
                      ? 'bg-[#e6c27a]/20 text-[#f4d89b]'
                      : 'text-[#6c7285] hover:text-[#a1a7b8]'
                  }`}
                >
                  {res}
                </button>
              ))}
            </div>
          </div>

          {/* Physical Millimeter & Millisecond Telemetry Pill */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 rounded border border-[#e6c27a]/30 bg-[#e6c27a]/8 px-2 py-0.5 font-mono text-[10px] tabular-nums text-[#f4d89b]">
              <Ruler className="h-3 w-3 text-[#e6c27a]" />
              <span>
                饰品 {jewelryMm}mm · {genMode === 'roi_wear' ? 'ROI 佩戴' : '全图精修'}
              </span>
              {lastLatencyMs !== null && (
                <>
                  <span className="text-[#e6c27a]/40">|</span>
                  <Clock className="h-2.5 w-2.5 text-[#a1a7b8]" />
                  <span className="text-[#a1a7b8]">{lastLatencyMs}ms</span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setCollapsed(true)}
              title="收起底部生成条"
              className="rounded p-1 text-[#6c7285] transition-colors hover:bg-[#1c1f29] hover:text-[#eef0f6]"
            >
              <PanelBottomClose className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Prompt Input & Generate CTA */}
        <div className="flex flex-col gap-1.5 px-3 py-2">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleGenerate();
                }
              }}
              placeholder="描述佩戴手姿、光影材质或商业静物台面（自动绑定三区色度锁）..."
              className="h-8 min-w-0 flex-1 rounded border border-[#292d3b] bg-[#0e0f13] px-2.5 text-[11px] text-[#eef0f6] placeholder:text-[#6c7285] outline-none transition-colors focus:border-[#e6c27a]/70"
            />
            <button
              type="button"
              disabled={isProcessing || !prompt.trim()}
              onClick={handleGenerate}
              className="flex h-8 shrink-0 items-center gap-1.5 rounded bg-gradient-to-r from-[#e6c27a] to-[#d6ab5a] px-3.5 text-[11px] font-semibold text-[#0e0f13] shadow-[0_0_16px_rgba(230,194,122,0.22)] transition-all hover:from-[#f4d89b] hover:to-[#e6c27a] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{isProcessing ? '生成中...' : '生成候选'}</span>
            </button>
          </div>

          {/* Quick Prompt Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto text-[10px]">
            <span className="shrink-0 text-[#6c7285]">快捷配方:</span>
            {QUICK_PROMPTS.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  setPrompt(item.prompt);
                  setGenMode(item.kind);
                }}
                className="shrink-0 rounded border border-[#292d3b] bg-[#1c1f29]/70 px-2 py-0.5 text-[#a1a7b8] transition-colors hover:border-[#373c4f] hover:text-[#f4d89b]"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Horizontal Staging Candidate Filmstrip (InvokeAI-Inspired Staging Strip) */}
        {doc.stagingCandidates.length > 0 && (
          <div className="border-t border-[#292d3b] bg-[#0e0f13]/80 px-3 py-2">
            <div className="mb-1.5 flex items-center justify-between text-[10px] text-[#a1a7b8]">
              <span>
                候选暂存池（共{' '}
                <strong className="font-mono tabular-nums text-[#f4d89b]">
                  {doc.stagingCandidates.length}
                </strong>{' '}
                张 · 点击预览或直接卷帘对比）
              </span>
              <span className="font-mono text-[9px] text-[#6c7285]">
                未采纳前不污染正式图层栈
              </span>
            </div>

            <div className="flex gap-2 overflow-x-auto pb-0.5">
              {doc.stagingCandidates.map((cand: StagingCandidate) => {
                const isSelected = doc.activeCandidateId === cand.id;
                const avgQa = cand.qaJudge
                  ? Math.round(
                      (cand.qaJudge.structureScore +
                        cand.qaJudge.colorScore +
                        cand.qaJudge.shadowScore) /
                        3,
                    )
                  : null;

                return (
                  <div
                    key={cand.id}
                    onClick={() => setActiveCandidate(cand.id)}
                    className={`flex w-[290px] shrink-0 cursor-pointer flex-col gap-1.5 rounded-md border p-2 transition-all ${
                      isSelected
                        ? 'border-[#e6c27a]/75 bg-[#1c1f29] shadow-[0_0_18px_rgba(230,194,122,0.14)]'
                        : 'border-[#292d3b] bg-[#15171e] hover:border-[#373c4f]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      {/* Thumbnail */}
                      <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded border border-[#292d3b] lumina-checkerboard">
                        <img
                          src={cand.imageUrl}
                          alt={cand.prompt}
                          className="h-full w-full object-cover"
                        />
                        {avgQa !== null && (
                          <span className="absolute right-0.5 top-0.5 rounded bg-[#0e0f13]/90 px-1 font-mono text-[8px] font-semibold tabular-nums text-[#f4d89b]">
                            QA {avgQa}
                          </span>
                        )}
                      </div>

                      {/* Telemetry */}
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate font-mono text-[10px] font-medium text-[#eef0f6]">
                            {cand.model}
                          </span>
                          <span className="shrink-0 font-mono text-[9px] tabular-nums text-[#a1a7b8]">
                            ¥{cand.costCny.toFixed(2)} · {cand.latencySec.toFixed(1)}s
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          <span
                            className={`rounded border px-1 py-[1px] font-mono text-[9px] tabular-nums ${deltaEBadgeStyle(
                              cand.metrics?.status,
                            )}`}
                          >
                            {cand.metrics
                              ? `ΔE₀₀ ${cand.metrics.deltaE00LockedChroma.toFixed(2)}`
                              : '待测 ΔE₀₀'}
                          </span>
                          {cand.qaJudge && (
                            <span
                              className={`rounded border px-1 py-[1px] font-mono text-[9px] ${
                                cand.qaJudge.ready
                                  ? 'border-[#34d399]/35 text-[#34d399]'
                                  : 'border-[#fbbf24]/35 text-[#fbbf24]'
                              }`}
                            >
                              {cand.qaJudge.ready ? '质检通过' : '需微调'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Action Bar */}
                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenCompare(cand.id)}
                        className="flex shrink-0 items-center gap-1 rounded border border-[#292d3b] bg-[#0e0f13] px-1.5 py-1 text-[9px] text-[#eef0f6] hover:border-[#e6c27a]/60 hover:text-[#f4d89b]"
                        title="打开卷帘对比原图与锁色结果"
                      >
                        <Columns2 className="h-2.5 w-2.5 text-[#e6c27a]" />
                        卷帘对比
                      </button>
                      <button
                        type="button"
                        onClick={() => onPromoteAndLock(cand.id)}
                        className="flex min-w-0 flex-1 items-center justify-center gap-1 rounded bg-[#e6c27a] px-2 py-1 text-[9px] font-semibold text-[#0e0f13] hover:bg-[#f4d89b]"
                        title="采纳到主画布并执行三区高频纹理与 CIE Lab 色度锁"
                      >
                        <Check className="h-2.5 w-2.5 shrink-0" />
                        <span className="truncate">采纳并执行高低频+色度锁</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRunQaJudge(cand.id)}
                        className="rounded border border-[#292d3b] bg-[#0e0f13] p-1 text-[#a1a7b8] hover:text-[#e6c27a]"
                        title="gem-4-hydrogen 质检"
                      >
                        <ShieldCheck className="h-2.5 w-2.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeStagingCandidate(cand.id)}
                        className="rounded border border-[#292d3b] bg-[#0e0f13] p-1 text-[#6c7285] hover:text-[#f87171]"
                        title="删除候选"
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
