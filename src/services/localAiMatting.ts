/**
 * Lumina Jewelry Studio (Route B) — Client-Side Local AI Matting & Perception Adapter
 *
 * Zero-API-cost, instant browser matting + edge halo decontamination powered by
 * `precisionClient.refineMatte` (Web Worker + Transferable ArrayBuffers) and optional
 * runtime WebGPU/WASM neural matting bridge (without statically bundling uninstalled
 * `@huggingface/transformers` packages so `vite build` stays 100% lean and clean).
 */

import {
  isPrecisionWorkerActive,
  precisionClient,
  type PerceptionDataUrlResult,
} from './precisionClient';
import { cleanSparseAlpha } from '../workers/precisionAlgorithms';

/* ============================================================================
 * Public Contract Interfaces (matches docs/ARCHITECTURE_CONTRACT.md §4.3)
 * ============================================================================ */

export interface LocalMattingOptions {
  bgMode?: 'auto' | 'white_studio' | 'black_velvet' | 'alpha_only';
  threshold?: number;
  featherPx?: number;
  decontaminateHalo?: boolean;
}

export interface LocalMattingResult {
  cutoutDataUrl: string;
  alphaMaskDataUrl: string;
  foregroundCoverage: number;
  elapsedMs: number;
}

/* ============================================================================
 * Runtime Capability Probe & Optional Neural Bridge Interface
 * ============================================================================ */

export type LocalAiEngineKind =
  | 'webgpu_transformers'
  | 'worker_precision_matte'
  | 'mainthread_precision_matte'
  | 'kabuda_cloud_fallback';

export interface LocalAiEngineStatus {
  engine: LocalAiEngineKind;
  webgpuAvailable: boolean;
  wasmAvailable: boolean;
  workerAvailable: boolean;
  transformersLoaded: boolean;
  labelZh: string;
  detail: string;
}

/**
 * Optional runtime hook allowing host deployments that pre-load `@huggingface/transformers`
 * (e.g. RMBG-1.4 / BiRefNet via WebGPU) to attach without adding a static Vite bundle dependency.
 */
export interface OptionalTransformersMattingHook {
  predictAlphaMaskDataUrl: (imageUrl: string) => Promise<string>;
  modelId?: string;
}

interface GlobalWithLuminaAi {
  __LUMINA_TRANSFORMERS__?: OptionalTransformersMattingHook;
}

function getRuntimeTransformersHook(): OptionalTransformersMattingHook | null {
  const g = globalThis as unknown as GlobalWithLuminaAi;
  const hook = g.__LUMINA_TRANSFORMERS__;
  if (hook && typeof hook.predictAlphaMaskDataUrl === 'function') {
    return hook;
  }
  return null;
}

function hasNavigatorGpu(): boolean {
  if (typeof navigator === 'undefined') return false;
  return 'gpu' in navigator && Boolean((navigator as unknown as { gpu?: unknown }).gpu);
}

/** Synchronous snapshot of current local AI matting capabilities for Studio UI badges. */
export function getLocalAiEngineStatus(): LocalAiEngineStatus {
  const webgpuAvailable = hasNavigatorGpu();
  const wasmAvailable = typeof WebAssembly !== 'undefined';
  const workerAvailable = typeof Worker !== 'undefined';
  const hook = getRuntimeTransformersHook();
  const transformersLoaded = hook !== null;

  if (transformersLoaded) {
    return {
      engine: 'webgpu_transformers',
      webgpuAvailable,
      wasmAvailable,
      workerAvailable,
      transformersLoaded: true,
      labelZh: webgpuAvailable ? '本地 WebGPU 神经网络抠图' : '本地 WASM 神经网络抠图',
      detail: `Runtime neural matte (${hook.modelId ?? 'RMBG'}) + Precision Worker 边缘净化`,
    };
  }

  if (workerAvailable) {
    return {
      engine: 'worker_precision_matte',
      webgpuAvailable,
      wasmAvailable,
      workerAvailable: true,
      transformersLoaded: false,
      labelZh: '本地 Worker 珠宝高精度抠图',
      detail: isPrecisionWorkerActive()
        ? 'Precision Web Worker 已就绪（CIELAB 边缘洪泛 + Alpha<16 去噪 + 紫白边去色溢）'
        : '按需启动 Precision Web Worker（零 API 成本，支持离线一键去底）',
    };
  }

  return {
    engine: 'mainthread_precision_matte',
    webgpuAvailable,
    wasmAvailable,
    workerAvailable: false,
    transformersLoaded: false,
    labelZh: '本地主线程珠宝抠图回退',
    detail: '当前环境无 Web Worker，自动以异步主线程执行高精度去底与去色溢',
  };
}

/** Async probe verifying actual WebGPU adapter availability (non-throwing). */
export async function probeLocalAiCapabilities(): Promise<LocalAiEngineStatus> {
  const base = getLocalAiEngineStatus();
  if (!base.webgpuAvailable) return base;

  try {
    const nav = navigator as unknown as {
      gpu?: { requestAdapter?: () => Promise<unknown | null> };
    };
    const adapter = await nav.gpu?.requestAdapter?.();
    if (!adapter) {
      return {
        ...base,
        webgpuAvailable: false,
      };
    }
  } catch {
    return {
      ...base,
      webgpuAvailable: false,
    };
  }
  return base;
}

/* ============================================================================
 * Primary Local Jewelry Matting API
 * ============================================================================ */

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/**
 * Extract a jewelry cutout and grayscale alpha matte locally in the browser with
 * zero cloud API latency/cost.
 *
 * Pipeline:
 *   1. If an optional runtime WebGPU/WASM neural hook is attached, run neural alpha prediction
 *      and pass the result through sparse Alpha < 16 cleanup + halo decontamination.
 *   2. Otherwise execute our deterministic CIELAB border-seeded BFS jewelry studio keyer
 *      + halo decontamination inside `precisionClient.refineMatte` (Web Worker).
 */
export async function extractJewelryMatteLocally(
  imageUrl: string,
  options?: LocalMattingOptions,
): Promise<LocalMattingResult> {
  const t0 = nowMs();
  const bgMode = options?.bgMode ?? 'auto';
  const featherPx = options?.featherPx ?? 1.2;
  const decontaminateHalo = options?.decontaminateHalo !== false;

  // Path A: Optional runtime neural matting hook (e.g. pre-loaded WebGPU RMBG)
  const neuralHook = getRuntimeTransformersHook();
  if (neuralHook && bgMode !== 'alpha_only') {
    try {
      const [source, neuralMaskUrl] = await Promise.all([
        precisionClient.imageUrlToRgba(imageUrl),
        neuralHook.predictAlphaMaskDataUrl(imageUrl),
      ]);
      const neuralMask = await precisionClient.imageUrlToRgba(
        neuralMaskUrl,
        source.width,
        source.height,
      );

      // Fuse neural alpha into source RGBA then run alpha_only refinement + halo cleanup
      const mergedData = new Uint8ClampedArray(source.data);
      const count = source.width * source.height;
      for (let i = 0, p = 0; i < count; i++, p += 4) {
        const maskLum = Math.round(
          0.299 * neuralMask.data[p] +
            0.587 * neuralMask.data[p + 1] +
            0.114 * neuralMask.data[p + 2],
        );
        mergedData[p + 3] = maskLum;
      }
      const { cleaned } = cleanSparseAlpha(
        { width: source.width, height: source.height, data: mergedData },
        16,
      );
      const refined = await precisionClient.refineMatte({
        source: cleaned,
        bgMode: 'alpha_only',
        featherPx,
        decontaminateHalo,
      });
      const [cutoutDataUrl, alphaMaskDataUrl] = await Promise.all([
        precisionClient.rgbaToPngDataUrl(refined.cutout),
        precisionClient.rgbaToPngDataUrl(refined.alphaMask),
      ]);
      return {
        cutoutDataUrl,
        alphaMaskDataUrl,
        foregroundCoverage: refined.foregroundCoverage,
        elapsedMs: Math.round((nowMs() - t0) * 1000) / 1000,
      };
    } catch {
      // Seamless fallback to deterministic Precision Worker matte below
    }
  }

  // Path B: Deterministic high-precision jewelry studio matte inside Web Worker
  const source = await precisionClient.imageUrlToRgba(imageUrl);
  const refined = await precisionClient.refineMatte({
    source,
    bgMode,
    threshold: options?.threshold,
    featherPx,
    decontaminateHalo,
  });

  const [cutoutDataUrl, alphaMaskDataUrl] = await Promise.all([
    precisionClient.rgbaToPngDataUrl(refined.cutout),
    precisionClient.rgbaToPngDataUrl(refined.alphaMask),
  ]);

  return {
    cutoutDataUrl,
    alphaMaskDataUrl,
    foregroundCoverage: refined.foregroundCoverage,
    elapsedMs: Math.round((nowMs() - t0) * 1000) / 1000,
  };
}

export interface LocalMattingFallbackOptions extends LocalMattingOptions {
  /**
   * Optional Kabuda BFF fallback (e.g. `apiClient.decomposeBg`) invoked automatically
   * if local matting produces degenerate coverage on a complex real-world lifestyle scene.
   */
  cloudFallback?: (imageUrl: string) => Promise<{
    subjectImageUrl: string;
    alphaMaskUrl: string;
  }>;
}

export interface LocalMattingWithFallbackResult extends LocalMattingResult {
  engine: LocalAiEngineKind;
  usedCloudFallback: boolean;
}

/**
 * Run instant local matting first; if the image has a busy non-studio background
 * causing degenerate foreground coverage (<1% or >98%) and a Kabuda cloud fallback is
 * supplied, escalate seamlessly to cloud decomposition and clean sparse alpha.
 */
export async function extractJewelryMatteWithFallback(
  imageUrl: string,
  options?: LocalMattingFallbackOptions,
): Promise<LocalMattingWithFallbackResult> {
  const status = getLocalAiEngineStatus();
  const localResult = await extractJewelryMatteLocally(imageUrl, options);

  const isDegenerate =
    localResult.foregroundCoverage < 0.01 || localResult.foregroundCoverage > 0.985;

  if (isDegenerate && options?.cloudFallback) {
    const t0 = nowMs();
    try {
      const cloud = await options.cloudFallback(imageUrl);
      const subjectRgba = await precisionClient.imageUrlToRgba(cloud.subjectImageUrl);
      const refined = await precisionClient.refineMatte({
        source: subjectRgba,
        bgMode: 'alpha_only',
        featherPx: options.featherPx ?? 0.8,
        decontaminateHalo: options.decontaminateHalo !== false,
      });
      const [cutoutDataUrl, alphaMaskDataUrl] = await Promise.all([
        precisionClient.rgbaToPngDataUrl(refined.cutout),
        cloud.alphaMaskUrl
          ? Promise.resolve(cloud.alphaMaskUrl)
          : precisionClient.rgbaToPngDataUrl(refined.alphaMask),
      ]);
      return {
        cutoutDataUrl,
        alphaMaskDataUrl,
        foregroundCoverage: refined.foregroundCoverage,
        elapsedMs: Math.round((nowMs() - t0) * 1000) / 1000,
        engine: 'kabuda_cloud_fallback',
        usedCloudFallback: true,
      };
    } catch {
      // Keep local result if cloud is offline
    }
  }

  return {
    ...localResult,
    engine: status.engine,
    usedCloudFallback: false,
  };
}

/**
 * Derive client-side 2.5D tangent-space normal map + depth map locally via Precision Worker
 * for instant interactive GPU Relighting without waiting for a cloud perception round-trip.
 */
export function deriveLocalPerceptionMaps(
  imageUrl: string,
  strength = 1.0,
): Promise<PerceptionDataUrlResult> {
  return precisionClient.derivePerceptionMapsFromUrl(imageUrl, strength);
}
