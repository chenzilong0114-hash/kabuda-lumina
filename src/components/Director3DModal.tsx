import React, { useEffect, useMemo, useState } from 'react';
import {
  Aperture,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  Layers,
  Loader2,
  RotateCcw,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import {
  buildDirector3DChinesePromptSummary,
  buildDirector3DPrompt,
  buildDirector3DTitleZh,
  clampDistance,
  clampElevation,
  createDefaultDirector3DSettings,
  DIRECTOR_3D_APERTURES,
  DIRECTOR_3D_CAMERA_BODIES,
  DIRECTOR_3D_CAMERA_PRESETS,
  DIRECTOR_3D_FILM_PROFILES,
  DIRECTOR_3D_FOCAL_LENGTHS,
  DIRECTOR_3D_LIGHTING_DIRECTIONS,
  DIRECTOR_3D_LIGHTING_PRESETS,
  getShotLabelZh,
  normalizeLens,
  wrapAzimuth,
  type Director3DAperture,
  type Director3DCameraBody,
  type Director3DCameraState,
  type Director3DFilmProfile,
  type Director3DGearState,
  type Director3DLens,
  type Director3DLightingState,
  type Director3DMode,
  type Director3DSettings,
} from '../services/director3dPrompt';
import { apiClient, type WorkspaceAssetItem } from '../services/apiClient';
import {
  clampImageResolutionForModel,
  estimateImageUnitPriceCny,
  formatCnyUnitPrice,
  getSupportedImageResolutions,
  type ImageResolutionTier,
} from '../types/document';
import { Director3DStage } from './Director3DStage';
import { KabudaBrandMark } from './KabudaBrandMark';

export interface Director3DModalProps {
  open: boolean;
  sourceImageUrl: string;
  sourceTitle?: string;
  productContextZh?: string;
  /** Optional callback to replace/apply the generated shot directly onto the active single-page editor canvas */
  onApplyToCanvas?: (imageUrl: string, title: string) => Promise<void> | void;
  /** Called whenever a new 3D shot is rendered & saved on disk so Flow Waterfall updates instantly */
  onAssetCreated?: (asset: WorkspaceAssetItem) => void;
  onRefreshBalance?: () => void;
  onNotify?: (type: 'success' | 'error' | 'info', message: string) => void;
  onClose: () => void;
}

const DIRECTOR_MODELS = [
  { id: 'banana-3', label: 'Banana 3 旗舰', price: '¥0.27' },
  { id: 'gpt-image-2.6-sunburst-特价', label: 'GPT 2.6 Sunburst', price: '¥0.09' },
  { id: 'banana-pro', label: 'Banana Pro', price: '¥0.23' },
] as const;

const KELVIN_SWATCHES = [
  { hex: '#ffd28a', label: '暖金 3200K' },
  { hex: '#fff2dc', label: '晨光 4500K' },
  { hex: '#ffffff', label: '纯白 5600K' },
  { hex: '#9ec5ff', label: '冰蓝 7500K' },
  { hex: '#ff67ca', label: '霓虹粉' },
] as const;

const LENS_LIST: Director3DLens[] = ['wide24', 'street35', 'standard50', 'portrait85', 'macro105'];
const APERTURE_LIST: Director3DAperture[] = ['f1.4', 'f2.0', 'f2.8', 'f5.6', 'f11'];
const CAMERA_BODY_LIST: Director3DCameraBody[] = [
  'hasselblad_x2d',
  'phaseone_iq4',
  'leica_sl3',
  'sony_a7rv',
  'arri_alexa35',
  'fuji_gfx100',
];
const FILM_PROFILE_LIST: Director3DFilmProfile[] = [
  'studio_true',
  'kodak_portra',
  'fuji_classic',
  'leica_editorial',
  'cinema_clean',
];

function ratioToAspectString(ratio: number): '1:1' | '3:4' | '4:3' | '9:16' | '16:9' {
  if (!Number.isFinite(ratio) || ratio <= 0) return '3:4';
  if (ratio >= 1.55) return '16:9';
  if (ratio >= 1.15) return '4:3';
  if (ratio <= 0.65) return '9:16';
  if (ratio <= 0.88) return '3:4';
  return '1:1';
}

function triggerDownload(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export const Director3DModal: React.FC<Director3DModalProps> = ({
  open,
  sourceImageUrl,
  sourceTitle,
  productContextZh,
  onApplyToCanvas,
  onAssetCreated,
  onRefreshBalance,
  onNotify,
  onClose,
}) => {
  const [settings, setSettings] = useState<Director3DSettings>(createDefaultDirector3DSettings);
  const [activeLight, setActiveLight] = useState<'key' | 'rim'>('key');
  const [sourceRatio, setSourceRatio] = useState<number>(0.75);
  const [generating, setGenerating] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [resultImageUrl, setResultImageUrl] = useState<string | null>(null);
  const [resultTitle, setResultTitle] = useState<string>('');
  const [resultMeta, setResultMeta] = useState<{ costCny: number; latencySec: number } | null>(null);
  const [holdingCompare, setHoldingCompare] = useState(false);
  const [applyingCanvas, setApplyingCanvas] = useState(false);
  const [promptPreviewOpen, setPromptPreviewOpen] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  useEffect(() => {
    if (open) {
      setResultImageUrl(null);
      setResultMeta(null);
      setHoldingCompare(false);
    }
  }, [open, sourceImageUrl]);

  useEffect(() => {
    if (!generating) {
      setElapsedSec(0);
      return;
    }
    const t0 = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSec(Number(((Date.now() - t0) / 1000).toFixed(1)));
    }, 200);
    return () => window.clearInterval(timer);
  }, [generating]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !generating) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, generating, onClose]);

  const activeLightAz = activeLight === 'rim' ? settings.lighting.rimAzimuth : settings.lighting.azimuth;
  const activeLightEl = activeLight === 'rim' ? settings.lighting.rimElevation : settings.lighting.elevation;
  const activeLightBright =
    activeLight === 'rim' ? settings.lighting.rimBrightness : settings.lighting.brightness;
  const activeLightColor =
    activeLight === 'rim' ? settings.lighting.rimColor : settings.lighting.lightColor;

  const activeCameraPreset = useMemo(
    () =>
      DIRECTOR_3D_CAMERA_PRESETS.find(
        (p) =>
          p.azimuth === wrapAzimuth(settings.camera.azimuth) &&
          p.elevation === clampElevation(settings.camera.elevation, 80),
      ),
    [settings.camera.azimuth, settings.camera.elevation],
  );

  const zhPromptSummary = useMemo(() => buildDirector3DChinesePromptSummary(settings), [settings]);
  const compiledEnPrompt = useMemo(
    () => buildDirector3DPrompt(settings, productContextZh),
    [settings, productContextZh],
  );

  if (!open) return null;

  const patchLighting = (patch: Partial<Director3DLightingState>) => {
    setSettings((prev) => ({
      ...prev,
      lighting: { ...prev.lighting, ...patch },
    }));
  };

  const patchCamera = (patch: Partial<Director3DCameraState>) => {
    setSettings((prev) => ({
      ...prev,
      camera: { ...prev.camera, ...patch },
    }));
  };

  const patchGear = (patch: Partial<Director3DGearState>) => {
    setSettings((prev) => ({
      ...prev,
      gear: { ...prev.gear, ...patch },
    }));
  };

  const handleSelectLight = (kind: 'key' | 'rim') => {
    if (kind === 'rim' && !settings.lighting.rimLight) {
      patchLighting({ rimLight: true });
    }
    setActiveLight(kind);
  };

  const handleReset = () => {
    const fresh = createDefaultDirector3DSettings();
    setSettings((prev) => ({
      ...fresh,
      mode: prev.mode,
      model: prev.model,
      resolution: prev.resolution,
    }));
    setActiveLight('key');
  };

  const handleCopyOptimizedPrompt = async () => {
    try {
      await navigator.clipboard.writeText(compiledEnPrompt);
      setCopiedPrompt(true);
      onNotify?.('success', '已复制 3D 光学与设备优化提示词');
      window.setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      onNotify?.('error', '复制失败');
    }
  };

  const handleGenerate = async () => {
    if (generating || !sourceImageUrl) return;
    setGenerating(true);
    try {
      const aspectRatio = ratioToAspectString(sourceRatio);
      const title = buildDirector3DTitleZh(settings, sourceTitle);
      const res = await apiClient.director3DShoot({
        sourceImageUrl,
        settings,
        aspectRatio,
        title,
        productContextZh,
      });
      setResultImageUrl(res.asset.localUrl || res.imageUrl);
      setResultTitle(res.asset.title || title);
      setResultMeta({ costCny: res.costCny, latencySec: res.latencySec });
      if (res.asset) {
        onAssetCreated?.(res.asset);
      }
      onRefreshBalance?.();
      onNotify?.(
        'success',
        `3D 导演台出片完成（${res.latencySec}s · ¥${res.costCny.toFixed(2)}），已自动归档至瀑布流`,
      );
    } catch (err) {
      onNotify?.('error', err instanceof Error ? err.message : '3D 导演台生成失败');
    } finally {
      setGenerating(false);
    }
  };

  const handleApplyResult = async () => {
    if (!resultImageUrl || !onApplyToCanvas || applyingCanvas) return;
    setApplyingCanvas(true);
    try {
      await onApplyToCanvas(resultImageUrl, resultTitle || sourceTitle || '3D 导演台成片');
      onClose();
    } finally {
      setApplyingCanvas(false);
    }
  };

  const showLightingControls = settings.mode === 'lighting' || settings.mode === 'both';
  const showCameraControls = settings.mode === 'camera' || settings.mode === 'both';
  const safeLens = normalizeLens(settings.camera.lens);

  return (
    <div
      onClick={() => {
        if (!generating) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/55 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92vh] w-full max-w-[1180px] flex-col overflow-hidden rounded-3xl border border-[#e5e7eb] bg-white shadow-[0_28px_90px_rgba(15,23,42,0.26)]"
      >
        {/* Clean Porcelain Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5e7eb] bg-[#f8f9fb] px-6 py-4">
          <div className="flex items-center gap-3">
            <KabudaBrandMark size={34} />
            <div>
              <h2 className="text-[16px] font-bold tracking-tight text-[#18181b]">
                3D 导演台 · 机位、打光与相机设备
              </h2>
              <p className="text-[12.5px] text-[#64748b]">
                拖拽 3D 灯球与摄影机，搭配真实机身、焦段与光圈自动优化商业摄影提示词
              </p>
            </div>
          </div>

          {/* Unified 3-Mode Switcher */}
          <div className="flex items-center rounded-full border border-[#e5e7eb] bg-white p-1">
            {(
              [
                ['lighting', '棚拍打光', Sun],
                ['camera', '3D 换机位', Camera],
                ['both', '机位 + 打光联动', Sparkles],
              ] as Array<[Director3DMode, string, React.ComponentType<{ className?: string }>]>
            ).map(([mId, label, Icon]) => {
              const active = settings.mode === mId;
              return (
                <button
                  key={mId}
                  type="button"
                  disabled={generating}
                  onClick={() => setSettings((prev) => ({ ...prev, mode: mId }))}
                  className={`flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-all ${
                    active
                      ? 'bg-[#18181b] text-white shadow-2xs'
                      : 'text-[#52525b] hover:text-[#18181b]'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#60a5fa]' : 'text-[#2563eb]'}`} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={generating}
              onClick={handleReset}
              className="flex h-8.5 items-center gap-1 rounded-full border border-[#e5e7eb] bg-white px-3 text-[12.5px] font-medium text-[#52525b] hover:border-[#18181b] hover:text-[#18181b] disabled:opacity-45"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>重置</span>
            </button>
            <button
              type="button"
              disabled={generating}
              onClick={onClose}
              className="flex h-8.5 w-8.5 items-center justify-center rounded-full text-[#64748b] hover:bg-[#e5e7eb] hover:text-[#18181b] disabled:opacity-45"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {/* Main 2-Column Interactive Studio Body (Left 3D Stage stays pinned; Right Parameter Panel scrolls smoothly) */}
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-6 overflow-y-auto p-6 lg:grid-cols-[minmax(0,1.28fr)_minmax(0,1fr)] lg:overflow-hidden">
          {/* Left Column: Pinned 3D WebGL Stage + Quick Presets + Live Optical Prompt Preview */}
          <div className="flex min-h-0 flex-col gap-3.5 lg:overflow-y-auto lg:pr-1">
            {/* Stage Status Bar */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[#18181b]">
                <span>
                  {resultImageUrl
                    ? holdingCompare
                      ? '原图参考'
                      : '3D 渲染新成片'
                    : showCameraControls && showLightingControls
                      ? `联动舞台 · 机位 ${Math.round(settings.camera.azimuth)}° / 主光 ${Math.round(settings.lighting.azimuth)}°`
                      : showCameraControls
                        ? `机位：${activeCameraPreset?.label ?? '自定义'} (${Math.round(settings.camera.azimuth)}° / ${Math.round(settings.camera.elevation)}°)`
                        : `主光：${Math.round(settings.lighting.azimuth)}° / ${Math.round(settings.lighting.elevation)}° · 强度 ${settings.lighting.brightness}%`}
                </span>
                {resultMeta && resultImageUrl && (
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-[11.5px] font-semibold text-emerald-700">
                    {resultMeta.latencySec}s · ¥{resultMeta.costCny.toFixed(2)}
                  </span>
                )}
              </div>

              {resultImageUrl ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onPointerDown={() => setHoldingCompare(true)}
                    onPointerUp={() => setHoldingCompare(false)}
                    onPointerLeave={() => setHoldingCompare(false)}
                    className="flex h-7.5 items-center gap-1 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[12px] font-semibold text-[#18181b] hover:border-[#2563eb]"
                  >
                    <Eye className="h-3.5 w-3.5 text-[#2563eb]" />
                    <span>按住对比原图</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setResultImageUrl(null)}
                    className="flex h-7.5 items-center gap-1 rounded-full border border-[#e5e7eb] bg-white px-3 text-[12px] font-semibold text-[#52525b] hover:border-[#18181b] hover:text-[#18181b]"
                  >
                    <span>返回 3D 舞台</span>
                  </button>
                </div>
              ) : (
                showCameraControls && (
                  <div className="flex items-center rounded-full border border-[#e5e7eb] bg-[#f3f5f8] p-0.5 text-[12px]">
                    <button
                      type="button"
                      disabled={generating}
                      onClick={() => patchCamera({ viewMode: 'orbit' })}
                      className={`rounded-full px-2.5 py-1 font-semibold transition-colors ${
                        settings.camera.viewMode === 'orbit'
                          ? 'bg-white text-[#18181b] shadow-2xs'
                          : 'text-[#64748b] hover:text-[#18181b]'
                      }`}
                    >
                      空间总览
                    </button>
                    <button
                      type="button"
                      disabled={generating}
                      onClick={() => patchCamera({ viewMode: 'camera' })}
                      className={`rounded-full px-2.5 py-1 font-semibold transition-colors ${
                        settings.camera.viewMode === 'camera'
                          ? 'bg-white text-[#18181b] shadow-2xs'
                          : 'text-[#64748b] hover:text-[#18181b]'
                      }`}
                    >
                      相机取景
                    </button>
                  </div>
                )
              )}
            </div>

            {/* Interactive Three.js 3D Viewport OR Live Result Comparison Frame */}
            {resultImageUrl ? (
              <div className="relative flex h-[400px] w-full items-center justify-center overflow-hidden rounded-2xl border border-[#dbeafe] bg-[#f1f5f9] p-3">
                <img
                  src={holdingCompare ? sourceImageUrl : resultImageUrl}
                  alt={resultTitle || '3D 导演台成片'}
                  className="max-h-full max-w-full rounded-xl object-contain shadow-md"
                />
                <span className="absolute left-3.5 top-3.5 rounded-full bg-[#18181b]/80 px-3 py-1 text-[12px] font-semibold text-white backdrop-blur-xs">
                  {holdingCompare ? '原图' : '3D 渲染成片'}
                </span>
              </div>
            ) : (
              <Director3DStage
                imageUrl={sourceImageUrl}
                mode={settings.mode}
                lighting={settings.lighting}
                camera={settings.camera}
                activeLight={activeLight}
                disabled={generating}
                onSelectLight={handleSelectLight}
                onUpdateLighting={patchLighting}
                onUpdateCamera={patchCamera}
                onAspectRatioDetected={setSourceRatio}
              />
            )}

            {/* Quick Direction / Angle One-Click Bar Underneath Stage */}
            {showLightingControls && !showCameraControls && (
              <div className="grid grid-cols-6 gap-1.5">
                {DIRECTOR_3D_LIGHTING_DIRECTIONS.map((dir) => {
                  const active =
                    Math.round(activeLightAz) === dir.azimuth &&
                    Math.round(activeLightEl) === dir.elevation;
                  return (
                    <button
                      key={dir.label}
                      type="button"
                      disabled={generating}
                      onClick={() =>
                        activeLight === 'rim'
                          ? patchLighting({
                              rimAzimuth: dir.azimuth,
                              rimElevation: dir.elevation,
                              presetId: '',
                            })
                          : patchLighting({
                              azimuth: dir.azimuth,
                              elevation: dir.elevation,
                              presetId: '',
                            })
                      }
                      className={`h-8.5 rounded-xl border text-[12.5px] font-semibold transition-colors ${
                        active
                          ? 'border-[#2563eb] bg-[#eff6ff] text-[#1d4ed8]'
                          : 'border-[#e5e7eb] bg-[#f8f9fb] text-[#3f3f46] hover:border-[#2563eb]/50 hover:bg-white'
                      }`}
                    >
                      {dir.label}
                    </button>
                  );
                })}
              </div>
            )}

            {showCameraControls && (
              <div className="grid grid-cols-5 gap-1.5">
                {DIRECTOR_3D_CAMERA_PRESETS.map((preset) => {
                  const active = activeCameraPreset?.id === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={generating}
                      onClick={() =>
                        patchCamera({
                          azimuth: preset.azimuth,
                          elevation: preset.elevation,
                        })
                      }
                      className={`h-8.5 rounded-xl border px-2 text-[12px] font-semibold transition-colors ${
                        active
                          ? 'border-[#2563eb] bg-[#eff6ff] text-[#1d4ed8]'
                          : 'border-[#e5e7eb] bg-[#f8f9fb] text-[#3f3f46] hover:border-[#2563eb]/50 hover:bg-white'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Live Compiled Optical Prompt Ribbon (Helps Users Inspect & Copy Optimized Prompt!) */}
            <div className="rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setPromptPreviewOpen((v) => !v)}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[12px] text-[#3f3f46] hover:text-[#18181b]"
                >
                  <Aperture className="h-3.5 w-3.5 shrink-0 text-[#2563eb]" />
                  <span className="truncate font-medium">
                    当前光学配方：{zhPromptSummary}
                  </span>
                  {promptPreviewOpen ? (
                    <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#64748b]" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#64748b]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyOptimizedPrompt()}
                  className="flex h-7 shrink-0 items-center gap-1 rounded-full border border-[#e5e7eb] bg-white px-2.5 text-[11.5px] font-semibold text-[#18181b] hover:border-[#2563eb] hover:text-[#2563eb]"
                >
                  {copiedPrompt ? (
                    <Check className="h-3 w-3 text-[#10b981]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{copiedPrompt ? '已复制' : '复制优化提示词'}</span>
                </button>
              </div>
              {promptPreviewOpen && (
                <p className="mt-2 max-h-24 overflow-y-auto rounded-xl border border-[#e5e7eb] bg-white p-2.5 font-mono text-[11px] leading-relaxed text-[#52525b]">
                  {compiledEnPrompt}
                </p>
              )}
            </div>

            {/* Result Quick Actions Bar when a new 3D shot is ready */}
            {resultImageUrl && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-emerald-800">
                  <Check className="h-4 w-4" />
                  <span>已自动保存至灵感瀑布流与本地资产库</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      triggerDownload(resultImageUrl, `${resultTitle || 'director_3d'}.png`)
                    }
                    className="flex h-8.5 items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-white px-3.5 text-[12.5px] font-semibold text-[#18181b] hover:border-[#18181b]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>下载原图</span>
                  </button>
                  {onApplyToCanvas && (
                    <button
                      type="button"
                      disabled={applyingCanvas}
                      onClick={() => void handleApplyResult()}
                      className="flex h-8.5 items-center gap-1.5 rounded-full bg-[#18181b] px-4 text-[12.5px] font-semibold text-white hover:bg-[#2563eb] disabled:opacity-50"
                    >
                      {applyingCanvas ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Layers className="h-3.5 w-3.5 text-[#60a5fa]" />
                      )}
                      <span>应用到当前画布</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Independently Scrollable Precision Studio Parameters + Camera Equipment & Optics */}
          <div className="flex min-h-0 flex-col gap-3.5 lg:overflow-y-auto lg:pr-1">
            <div className="space-y-3.5">
              {/* CAMERA RIG ORBIT PARAMETERS */}
              {showCameraControls && (
                <div className="rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] p-3.5">
                  <div className="mb-2.5 flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-[13px] font-bold text-[#18181b]">
                      <Camera className="h-4 w-4 text-[#2563eb]" />
                      <span>3D 机位运镜</span>
                    </div>
                    <span className="font-mono text-[11.5px] text-[#64748b]">
                      {getShotLabelZh(settings.camera.distance)} · {DIRECTOR_3D_FOCAL_LENGTHS[safeLens].mm}mm
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    <label className="block">
                      <div className="mb-1 flex justify-between text-[12px]">
                        <span className="font-medium text-[#3f3f46]">水平环绕</span>
                        <span className="font-mono font-semibold text-[#18181b]">
                          {Math.round(settings.camera.azimuth)}°
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        step={1}
                        disabled={generating}
                        value={settings.camera.azimuth}
                        onChange={(e) => patchCamera({ azimuth: Number(e.target.value) })}
                        className="w-full accent-[#2563eb]"
                      />
                    </label>

                    <label className="block">
                      <div className="mb-1 flex justify-between text-[12px]">
                        <span className="font-medium text-[#3f3f46]">垂直俯仰</span>
                        <span className="font-mono font-semibold text-[#18181b]">
                          {Math.round(settings.camera.elevation)}°
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-80}
                        max={80}
                        step={1}
                        disabled={generating}
                        value={settings.camera.elevation}
                        onChange={(e) => patchCamera({ elevation: Number(e.target.value) })}
                        className="w-full accent-[#2563eb]"
                      />
                    </label>

                    <label className="block">
                      <div className="mb-1 flex justify-between text-[12px]">
                        <span className="font-medium text-[#3f3f46]">拍摄距离</span>
                        <span className="font-mono font-semibold text-[#18181b]">
                          {settings.camera.distance.toFixed(1)} · {getShotLabelZh(settings.camera.distance)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={2}
                        max={10}
                        step={0.1}
                        disabled={generating}
                        value={settings.camera.distance}
                        onChange={(e) =>
                          patchCamera({ distance: clampDistance(Number(e.target.value)) })
                        }
                        className="w-full accent-[#2563eb]"
                      />
                    </label>
                  </div>
                </div>
              )}

              {/* STUDIO LIGHTING PARAMETERS */}
              {showLightingControls && (
                <div className="rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] p-3.5">
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center rounded-full border border-[#e5e7eb] bg-white p-0.5">
                      <button
                        type="button"
                        disabled={generating}
                        onClick={() => handleSelectLight('key')}
                        className={`rounded-full px-3 py-1 text-[12px] font-semibold transition-colors ${
                          activeLight === 'key'
                            ? 'bg-[#18181b] text-white'
                            : 'text-[#52525b] hover:text-[#18181b]'
                        }`}
                      >
                        主光源
                      </button>
                      <button
                        type="button"
                        disabled={generating}
                        onClick={() => handleSelectLight('rim')}
                        className={`rounded-full px-3 py-1 text-[12px] font-semibold transition-colors ${
                          activeLight === 'rim'
                            ? 'bg-[#2563eb] text-white'
                            : 'text-[#52525b] hover:text-[#18181b]'
                        }`}
                      >
                        轮廓背光
                      </button>
                    </div>

                    <label className="flex cursor-pointer items-center gap-1.5 text-[12px] font-medium text-[#3f3f46]">
                      <span>启用轮廓光</span>
                      <input
                        type="checkbox"
                        checked={settings.lighting.rimLight}
                        disabled={generating}
                        onChange={(e) => {
                          const on = e.target.checked;
                          patchLighting({ rimLight: on, presetId: '' });
                          if (!on && activeLight === 'rim') setActiveLight('key');
                        }}
                        className="h-4 w-4 accent-[#2563eb]"
                      />
                    </label>
                  </div>

                  <div className="space-y-2">
                    <label className="block">
                      <div className="mb-0.5 flex justify-between text-[12px]">
                        <span className="font-medium text-[#3f3f46]">水平光位</span>
                        <span className="font-mono font-semibold text-[#18181b]">
                          {Math.round(activeLightAz)}°
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        step={1}
                        disabled={generating}
                        value={activeLightAz}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (activeLight === 'rim') patchLighting({ rimAzimuth: v, presetId: '' });
                          else patchLighting({ azimuth: v, presetId: '' });
                        }}
                        className="w-full accent-[#2563eb]"
                      />
                    </label>

                    <label className="block">
                      <div className="mb-0.5 flex justify-between text-[12px]">
                        <span className="font-medium text-[#3f3f46]">俯仰高度</span>
                        <span className="font-mono font-semibold text-[#18181b]">
                          {Math.round(activeLightEl)}°
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-90}
                        max={90}
                        step={1}
                        disabled={generating}
                        value={activeLightEl}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (activeLight === 'rim') patchLighting({ rimElevation: v, presetId: '' });
                          else patchLighting({ elevation: v, presetId: '' });
                        }}
                        className="w-full accent-[#2563eb]"
                      />
                    </label>

                    <label className="block">
                      <div className="mb-0.5 flex justify-between text-[12px]">
                        <span className="font-medium text-[#3f3f46]">光照强度</span>
                        <span className="font-mono font-semibold text-[#18181b]">
                          {Math.round(activeLightBright)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={1}
                        disabled={generating}
                        value={activeLightBright}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (activeLight === 'rim') patchLighting({ rimBrightness: v, presetId: '' });
                          else patchLighting({ brightness: v, presetId: '' });
                        }}
                        className="w-full accent-[#2563eb]"
                      />
                    </label>

                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="text-[12px] font-medium text-[#3f3f46]">光线色彩</span>
                      <div className="flex items-center gap-1.5">
                        {KELVIN_SWATCHES.map((sw) => {
                          const selected = activeLightColor.toLowerCase() === sw.hex.toLowerCase();
                          return (
                            <button
                              key={sw.hex}
                              type="button"
                              title={sw.label}
                              disabled={generating}
                              onClick={() =>
                                activeLight === 'rim'
                                  ? patchLighting({ rimColor: sw.hex, presetId: '' })
                                  : patchLighting({ lightColor: sw.hex, presetId: '' })
                              }
                              style={{ backgroundColor: sw.hex }}
                              className={`h-5.5 w-5.5 rounded-full border transition-transform hover:scale-110 ${
                                selected
                                  ? 'border-[#2563eb] ring-2 ring-[#2563eb]/35'
                                  : 'border-[#cbd5e1]'
                              }`}
                            />
                          );
                        })}
                        <input
                          type="color"
                          value={activeLightColor}
                          disabled={generating}
                          aria-label="自定义光线颜色"
                          onChange={(e) =>
                            activeLight === 'rim'
                              ? patchLighting({ rimColor: e.target.value, presetId: '' })
                              : patchLighting({ lightColor: e.target.value, presetId: '' })
                          }
                          className="h-6 w-7 cursor-pointer rounded-lg border border-[#d1d5db] bg-white p-0.5"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Commercial & Cinematic Studio Lighting Presets */}
                  <div className="mt-3 border-t border-[#e5e7eb] pt-2.5">
                    <div className="grid grid-cols-5 gap-1.5">
                      {DIRECTOR_3D_LIGHTING_PRESETS.map((preset) => {
                        const active = settings.lighting.presetId === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            disabled={generating}
                            onClick={() => {
                              if (active) {
                                patchLighting({ presetId: '' });
                              } else {
                                patchLighting({
                                  ...preset.settings,
                                  presetId: preset.id,
                                });
                              }
                            }}
                            className={`flex items-center justify-center gap-1 rounded-xl border px-1.5 py-1.5 text-[11.5px] font-semibold transition-all ${
                              active
                                ? 'border-[#2563eb] bg-[#eff6ff] text-[#1d4ed8]'
                                : 'border-[#e5e7eb] bg-white text-[#3f3f46] hover:border-[#2563eb]/45'
                            }`}
                          >
                            <span
                              className="h-2 w-2 shrink-0 rounded-full ring-1 ring-black/10"
                              style={{ backgroundColor: preset.swatch }}
                            />
                            <span className="truncate">{preset.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* CAMERA EQUIPMENT & OPTICAL SCIENCE CARD (Always Available for Prompt Optimization!) */}
              <div className="rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] p-3.5">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[13px] font-bold text-[#18181b]">
                    <Aperture className="h-4 w-4 text-[#2563eb]" />
                    <span>相机设备与光学参数</span>
                  </div>
                  <span className="text-[11.5px] text-[#64748b]">自动写入提示词</span>
                </div>

                {/* Camera Body Selector */}
                <div className="mb-2.5">
                  <div className="mb-1 text-[11.5px] font-medium text-[#64748b]">相机机身 / 画幅</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {CAMERA_BODY_LIST.map((bodyId) => {
                      const spec = DIRECTOR_3D_CAMERA_BODIES[bodyId];
                      const active = settings.gear.cameraBody === bodyId;
                      return (
                        <button
                          key={bodyId}
                          type="button"
                          disabled={generating}
                          title={spec.sensorZh}
                          onClick={() => patchGear({ cameraBody: bodyId })}
                          className={`rounded-xl border px-2 py-1.5 text-left transition-all ${
                            active
                              ? 'border-[#18181b] bg-[#18181b] text-white shadow-2xs'
                              : 'border-[#e5e7eb] bg-white text-[#27272a] hover:border-[#2563eb]/50'
                          }`}
                        >
                          <div className="truncate text-[12px] font-semibold">{spec.labelZh}</div>
                          <div
                            className={`truncate text-[10.5px] ${
                              active ? 'text-[#93c5fd]' : 'text-[#71717a]'
                            }`}
                          >
                            {spec.shortZh}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Focal Length + Aperture Row */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="shrink-0 text-[12px] font-medium text-[#3f3f46]">镜头焦段</span>
                    <div className="flex flex-wrap justify-end gap-1">
                      {LENS_LIST.map((lensId) => {
                        const active = safeLens === lensId;
                        return (
                          <button
                            key={lensId}
                            type="button"
                            disabled={generating}
                            onClick={() => patchCamera({ lens: lensId })}
                            className={`rounded-full border px-2.5 py-0.5 font-mono text-[11.5px] font-semibold transition-colors ${
                              active
                                ? 'border-[#2563eb] bg-[#eff6ff] text-[#1d4ed8]'
                                : 'border-[#e5e7eb] bg-white text-[#52525b] hover:border-[#2563eb]/50'
                            }`}
                          >
                            {DIRECTOR_3D_FOCAL_LENGTHS[lensId].shortZh}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="shrink-0 text-[12px] font-medium text-[#3f3f46]">光圈景深</span>
                    <div className="flex flex-wrap justify-end gap-1">
                      {APERTURE_LIST.map((apId) => {
                        const active = settings.gear.aperture === apId;
                        return (
                          <button
                            key={apId}
                            type="button"
                            disabled={generating}
                            title={DIRECTOR_3D_APERTURES[apId].descZh}
                            onClick={() => patchGear({ aperture: apId })}
                            className={`rounded-full border px-2.5 py-0.5 font-mono text-[11.5px] font-semibold transition-colors ${
                              active
                                ? 'border-[#2563eb] bg-[#eff6ff] text-[#1d4ed8]'
                                : 'border-[#e5e7eb] bg-white text-[#52525b] hover:border-[#2563eb]/50'
                            }`}
                          >
                            {DIRECTOR_3D_APERTURES[apId].labelZh}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="shrink-0 text-[12px] font-medium text-[#3f3f46]">色彩科学</span>
                    <div className="flex flex-wrap justify-end gap-1">
                      {FILM_PROFILE_LIST.map((fpId) => {
                        const active = settings.gear.filmProfile === fpId;
                        return (
                          <button
                            key={fpId}
                            type="button"
                            disabled={generating}
                            onClick={() => patchGear({ filmProfile: fpId })}
                            className={`rounded-full border px-2.5 py-0.5 text-[11.5px] font-semibold transition-colors ${
                              active
                                ? 'border-[#18181b] bg-[#18181b] text-white'
                                : 'border-[#e5e7eb] bg-white text-[#52525b] hover:border-[#18181b]/40'
                            }`}
                          >
                            {DIRECTOR_3D_FILM_PROFILES[fpId].labelZh}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Optional Director Extra Atmosphere Note */}
              <input
                type="text"
                value={settings.smartDesc}
                disabled={generating}
                onChange={(e) => setSettings((prev) => ({ ...prev, smartDesc: e.target.value }))}
                placeholder="可选补充氛围描述（如：加一点午后窗棂树影、增强金属高光边缘…）"
                className="h-9.5 w-full rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] px-3.5 text-[13px] text-[#18181b] outline-none transition-colors focus:border-[#2563eb] focus:bg-white"
              />
            </div>
          </div>
        </div>

        {/* Sticky Always-Visible Studio Footer: Model + Resolution + Primary Generate CTA */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[#e5e7eb] bg-[#f8f9fb] px-6 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={settings.model}
              disabled={generating}
              onChange={(e) => {
                const nextModel = e.target.value;
                setSettings((prev) => ({
                  ...prev,
                  model: nextModel,
                  resolution: clampImageResolutionForModel(nextModel, prev.resolution),
                }));
              }}
              aria-label="3D 导演台生图模型"
              className="h-9.5 rounded-full border border-[#e5e7eb] bg-white px-3.5 text-[13px] font-semibold text-[#18181b] outline-none hover:border-[#2563eb]"
            >
              {DIRECTOR_MODELS.map((m) => {
                const resForModel = clampImageResolutionForModel(m.id, settings.resolution);
                const priceLabel = formatCnyUnitPrice(estimateImageUnitPriceCny(m.id, resForModel));
                return (
                  <option key={m.id} value={m.id}>
                    {m.label} ({priceLabel}/张)
                  </option>
                );
              })}
            </select>

            <div className="flex items-center rounded-full border border-[#e5e7eb] bg-white p-0.5">
              {getSupportedImageResolutions(settings.model).map((res: ImageResolutionTier) => {
                const tierPrice = formatCnyUnitPrice(
                  estimateImageUnitPriceCny(settings.model, res),
                );
                const isActive =
                  clampImageResolutionForModel(settings.model, settings.resolution) === res;
                return (
                  <button
                    key={res}
                    type="button"
                    disabled={generating}
                    onClick={() => setSettings((prev) => ({ ...prev, resolution: res }))}
                    title={`${res} · 预估 ${tierPrice}/张`}
                    className={`flex items-center gap-1 rounded-full px-3 py-1 text-[12px] font-semibold transition-colors ${
                      isActive
                        ? 'bg-[#18181b] text-white'
                        : 'text-[#64748b] hover:text-[#18181b]'
                    }`}
                  >
                    <span>{res}</span>
                    <span
                      className={`font-mono text-[10.5px] font-medium ${
                        isActive ? 'text-[#93c5fd]' : 'text-[#94a3b8]'
                      }`}
                    >
                      {tierPrice}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            disabled={generating || !sourceImageUrl}
            onClick={() => void handleGenerate()}
            className="flex h-10.5 items-center gap-2 rounded-full bg-[#18181b] px-7 text-[13.5px] font-semibold text-white shadow-sm transition-all hover:bg-[#2563eb] disabled:opacity-45"
          >
            {generating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-[#60a5fa]" />
                <span>3D 影棚渲染中 {elapsedSec.toFixed(1)}s</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4 text-[#60a5fa]" />
                <span>
                  {settings.mode === 'lighting'
                    ? '生成 3D 重打光成片'
                    : settings.mode === 'camera'
                      ? '生成新 3D 机位成片'
                      : '生成 3D 机位 + 打光成片'}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
