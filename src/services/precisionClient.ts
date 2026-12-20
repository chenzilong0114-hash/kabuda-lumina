/**
 * Lumina Jewelry Studio (Route B) — Main-Thread Precision Worker RPC Facade
 *
 * Manages a dedicated module Web Worker (`src/workers/precision.worker.ts`) using
 * zero-copy Transferable ArrayBuffers, with automatic async main-thread fallback
 * when Web Workers are unavailable or blocked by restricted CSP/sandbox environments.
 */

import type { ColorGuardMetrics, RoiBox, TriZoneConfig } from '../types/document';
import type {
  ColorGuardAuditRequest,
  ColorGuardAuditResult,
  HomographyWarpRequest,
  HomographyWarpResult,
  PerceptionDeriveRequest,
  PerceptionDeriveResult,
  PrecisionWorkerRequest,
  PrecisionWorkerResponse,
  QuadCorners,
  RefineMatteRequest,
  RefineMatteResult,
  RgbaBufferPayload,
  TriZoneLockRequest,
  TriZoneLockResult,
} from '../types/worker';
import {
  applyFrequencySeparationAndLabLock,
  buildTriZoneMask,
  cleanSparseAlpha,
  estimateLayerDrift,
  executeColorGuardAudit,
  executeDerivePerceptionMaps,
  executeHomographyWarp,
  executeRefineMatte,
  extractAlphaChannel,
  featherStitchRoi,
  shiftImageData,
  type LayerDriftEstimate,
} from '../workers/precisionAlgorithms';

/* ============================================================================
 * Public Contract Interfaces (matches docs/ARCHITECTURE_CONTRACT.md §4.1)
 * ============================================================================ */

export interface TriZoneDataUrlResult {
  lockedImageDataUrl: string;
  metrics: ColorGuardMetrics;
  elapsedMs: number;
}

export interface PerceptionDataUrlResult {
  normalMapDataUrl: string;
  depthMapDataUrl: string;
  elapsedMs: number;
}

export interface PrecisionClient {
  /* Low-level RGBA buffer RPCs (zero-copy Transferable) */
  applyTriZoneLock(req: TriZoneLockRequest): Promise<TriZoneLockResult>;
  computeColorGuard(req: ColorGuardAuditRequest): Promise<ColorGuardAuditResult>;
  warpHomography(req: HomographyWarpRequest): Promise<HomographyWarpResult>;
  derivePerceptionMaps(req: PerceptionDeriveRequest): Promise<PerceptionDeriveResult>;
  refineMatte(req: RefineMatteRequest): Promise<RefineMatteResult>;

  /* High-level Image URL / DataURL helpers (decodes -> Worker -> encodes PNG DataURL) */
  applyTriZoneLockFromUrls(params: {
    pristineUrl: string;
    candidateUrl: string;
    alphaMaskUrl?: string;
    config: TriZoneConfig;
    targetWidth?: number;
    targetHeight?: number;
  }): Promise<TriZoneDataUrlResult>;

  computeColorGuardFromUrls(params: {
    pristineUrl: string;
    rawCandidateUrl: string;
    lockedCandidateUrl?: string;
    alphaMaskUrl?: string;
    edgeAbsorptionPx?: number;
  }): Promise<ColorGuardMetrics>;

  warpHomographyFromUrl(params: {
    sourceUrl: string;
    dstWidth: number;
    dstHeight: number;
    dstCorners: QuadCorners;
  }): Promise<string>;

  derivePerceptionMapsFromUrl(
    imageUrl: string,
    strength?: number,
  ): Promise<PerceptionDataUrlResult>;

  /* Utility conversions */
  imageUrlToRgba(
    url: string,
    targetWidth?: number,
    targetHeight?: number,
  ): Promise<RgbaBufferPayload>;
  rgbaToPngDataUrl(buffer: RgbaBufferPayload): Promise<string>;

  terminate(): void;
}

/* ============================================================================
 * Browser Image <-> RGBA8888 Encoding / Decoding Utilities
 * ============================================================================ */

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!url.startsWith('data:') && !url.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image for precision pipeline: ${url.slice(0, 96)}`));
    img.src = url;
  });
}

function createCanvas2D(
  width: number,
  height: number,
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  if (typeof document === 'undefined') {
    throw new Error('DOM canvas is unavailable in this runtime environment.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas rendering context.');
  }
  return { canvas, ctx };
}

async function decodeImageUrlToRgba(
  url: string,
  targetWidth?: number,
  targetHeight?: number,
): Promise<RgbaBufferPayload> {
  if (typeof document !== 'undefined') {
    const img = await loadHtmlImage(url);
    const naturalW = img.naturalWidth || img.width || targetWidth || 512;
    const naturalH = img.naturalHeight || img.height || targetHeight || 512;
    const width = Math.max(1, Math.round(targetWidth ?? naturalW));
    const height = Math.max(1, Math.round(targetHeight ?? naturalH));

    const { ctx } = createCanvas2D(width, height);
    ctx.clearRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    return {
      width,
      height,
      data: new Uint8ClampedArray(imageData.data.buffer),
    };
  }

  // Fallback for Worker / headless OffscreenCanvas environments
  if (typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap === 'function') {
    const resp = await fetch(url);
    const blob = await resp.blob();
    const bitmap = await createImageBitmap(blob);
    try {
      const width = Math.max(1, Math.round(targetWidth ?? bitmap.width));
      const height = Math.max(1, Math.round(targetHeight ?? bitmap.height));
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('OffscreenCanvas 2D context unavailable.');
      }
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(bitmap, 0, 0, width, height);
      const imageData = ctx.getImageData(0, 0, width, height);
      return {
        width,
        height,
        data: new Uint8ClampedArray(imageData.data.buffer),
      };
    } finally {
      bitmap.close();
    }
  }

  throw new Error('No browser image decoding API (HTMLCanvasElement / OffscreenCanvas) available.');
}

async function encodeRgbaToPngDataUrl(buffer: RgbaBufferPayload): Promise<string> {
  const { width, height, data } = buffer;
  const { canvas, ctx } = createCanvas2D(width, height);
  const clamped = new Uint8ClampedArray(data.byteLength);
  clamped.set(data);
  const imgData = new ImageData(clamped, width, height);
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

/* ============================================================================
 * Worker RPC Engine with Zero-Copy Transferables & Main-Thread Async Fallback
 * ============================================================================ */

type ResponseResultMap = {
  APPLY_TRIZONE_LOCK: TriZoneLockResult;
  COMPUTE_COLOR_GUARD: ColorGuardAuditResult;
  WARP_HOMOGRAPHY: HomographyWarpResult;
  DERIVE_PERCEPTION_MAPS: PerceptionDeriveResult;
  REFINE_MATTE: RefineMatteResult;
};

interface PendingJob {
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
  fallback: () => Promise<unknown>;
}

function yieldAsync<T>(fn: () => T): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    globalThis.setTimeout(() => {
      try {
        resolve(fn());
      } catch (err) {
        reject(err);
      }
    }, 0);
  });
}

function ensureOwnedTransferBuffer(
  payload: RgbaBufferPayload,
  seen: Set<ArrayBuffer>,
): { cloned: RgbaBufferPayload; transfer: ArrayBuffer } {
  const raw = payload.data.buffer;
  const isFullUnshared =
    raw instanceof ArrayBuffer &&
    payload.data.byteOffset === 0 &&
    payload.data.byteLength === raw.byteLength &&
    !seen.has(raw);

  if (isFullUnshared) {
    seen.add(raw);
    return { cloned: payload, transfer: raw };
  }

  const copy = new Uint8ClampedArray(payload.data);
  seen.add(copy.buffer);
  return {
    cloned: { width: payload.width, height: payload.height, data: copy },
    transfer: copy.buffer,
  };
}

function prepareWorkerRequest(req: PrecisionWorkerRequest): {
  message: PrecisionWorkerRequest;
  transfers: Transferable[];
} {
  const seen = new Set<ArrayBuffer>();
  const transfers: Transferable[] = [];

  const pack = (buf: RgbaBufferPayload): RgbaBufferPayload => {
    const { cloned, transfer } = ensureOwnedTransferBuffer(buf, seen);
    transfers.push(transfer);
    return cloned;
  };

  switch (req.op) {
    case 'APPLY_TRIZONE_LOCK':
      return {
        message: {
          id: req.id,
          op: req.op,
          payload: {
            pristine: pack(req.payload.pristine),
            candidate: pack(req.payload.candidate),
            alphaMask: req.payload.alphaMask ? pack(req.payload.alphaMask) : undefined,
            config: req.payload.config,
          },
        },
        transfers,
      };

    case 'COMPUTE_COLOR_GUARD':
      return {
        message: {
          id: req.id,
          op: req.op,
          payload: {
            pristine: pack(req.payload.pristine),
            rawCandidate: pack(req.payload.rawCandidate),
            lockedCandidate: req.payload.lockedCandidate
              ? pack(req.payload.lockedCandidate)
              : undefined,
            alphaMask: req.payload.alphaMask ? pack(req.payload.alphaMask) : undefined,
            edgeAbsorptionPx: req.payload.edgeAbsorptionPx,
          },
        },
        transfers,
      };

    case 'WARP_HOMOGRAPHY':
      return {
        message: {
          id: req.id,
          op: req.op,
          payload: {
            source: pack(req.payload.source),
            dstWidth: req.payload.dstWidth,
            dstHeight: req.payload.dstHeight,
            dstCorners: req.payload.dstCorners,
          },
        },
        transfers,
      };

    case 'DERIVE_PERCEPTION_MAPS':
      return {
        message: {
          id: req.id,
          op: req.op,
          payload: {
            source: pack(req.payload.source),
            strength: req.payload.strength,
          },
        },
        transfers,
      };

    case 'REFINE_MATTE':
      return {
        message: {
          id: req.id,
          op: req.op,
          payload: {
            source: pack(req.payload.source),
            bgMode: req.payload.bgMode,
            threshold: req.payload.threshold,
            featherPx: req.payload.featherPx,
            decontaminateHalo: req.payload.decontaminateHalo,
          },
        },
        transfers,
      };
  }
}

class PrecisionWorkerManager implements PrecisionClient {
  private worker: Worker | null = null;
  private workerUnavailable = false;
  private workerConfirmedHealthy = false;
  private jobCounter = 0;
  private readonly pending = new Map<string, PendingJob>();

  public isWorkerActive(): boolean {
    return this.worker !== null && !this.workerUnavailable;
  }

  private getOrCreateWorker(): Worker | null {
    if (this.workerUnavailable) return null;
    if (this.worker) return this.worker;
    if (typeof Worker === 'undefined') {
      this.workerUnavailable = true;
      return null;
    }

    try {
      const worker = new Worker(
        new URL('../workers/precision.worker.ts', import.meta.url),
        { type: 'module' },
      );

      worker.onmessage = (event: MessageEvent<PrecisionWorkerResponse>): void => {
        this.workerConfirmedHealthy = true;
        const res = event.data;
        if (!res || !res.id) return;
        const job = this.pending.get(res.id);
        if (!job) return;
        this.pending.delete(res.id);
        if (res.ok) {
          job.resolve(res.result);
        } else {
          job.reject(new Error(res.error || `Precision worker failed on ${res.op}`));
        }
      };

      worker.onerror = (): void => {
        // Gracefully downgrade to main-thread async execution and replay pending jobs
        this.workerUnavailable = true;
        this.workerConfirmedHealthy = false;
        if (this.worker === worker) {
          try {
            worker.terminate();
          } catch {
            // ignore
          }
          this.worker = null;
        }
        const queued = Array.from(this.pending.entries());
        this.pending.clear();
        for (const [, job] of queued) {
          job.fallback().then(job.resolve, job.reject);
        }
      };

      this.worker = worker;
      return worker;
    } catch {
      this.workerUnavailable = true;
      return null;
    }
  }

  private runOp<Op extends PrecisionWorkerRequest['op']>(
    op: Op,
    payload: Extract<PrecisionWorkerRequest, { op: Op }>['payload'],
    localFallback: () => ResponseResultMap[Op],
  ): Promise<ResponseResultMap[Op]> {
    const worker = this.getOrCreateWorker();
    if (!worker) {
      return yieldAsync(localFallback);
    }

    const id = `pw_${++this.jobCounter}_${Date.now().toString(36)}`;
    const req = { id, op, payload } as PrecisionWorkerRequest;

    return new Promise<ResponseResultMap[Op]>((resolve, reject) => {
      const fallback = (): Promise<ResponseResultMap[Op]> => yieldAsync(localFallback);
      this.pending.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject,
        fallback,
      });

      try {
        if (this.workerConfirmedHealthy) {
          const { message, transfers } = prepareWorkerRequest(req);
          worker.postMessage(message, transfers);
        } else {
          // On initial boot before worker confirms ready, avoid detaching input buffers
          // so startup `onerror` fallback can replay cleanly without zero-length views.
          worker.postMessage(req);
        }
      } catch {
        this.pending.delete(id);
        this.workerUnavailable = true;
        fallback().then(resolve, reject);
      }
    });
  }

  /* ---------------- Low-level RGBA buffer RPCs ---------------- */

  public applyTriZoneLock(req: TriZoneLockRequest): Promise<TriZoneLockResult> {
    return this.runOp('APPLY_TRIZONE_LOCK', req, () =>
      applyFrequencySeparationAndLabLock(req),
    );
  }

  public computeColorGuard(req: ColorGuardAuditRequest): Promise<ColorGuardAuditResult> {
    return this.runOp('COMPUTE_COLOR_GUARD', req, () => executeColorGuardAudit(req));
  }

  public warpHomography(req: HomographyWarpRequest): Promise<HomographyWarpResult> {
    return this.runOp('WARP_HOMOGRAPHY', req, () => executeHomographyWarp(req));
  }

  public derivePerceptionMaps(
    req: PerceptionDeriveRequest,
  ): Promise<PerceptionDeriveResult> {
    return this.runOp('DERIVE_PERCEPTION_MAPS', req, () =>
      executeDerivePerceptionMaps(req),
    );
  }

  public refineMatte(req: RefineMatteRequest): Promise<RefineMatteResult> {
    return this.runOp('REFINE_MATTE', req, () => executeRefineMatte(req));
  }

  /* ---------------- High-level Image URL / DataURL helpers ---------------- */

  public async applyTriZoneLockFromUrls(params: {
    pristineUrl: string;
    candidateUrl: string;
    alphaMaskUrl?: string;
    config: TriZoneConfig;
    targetWidth?: number;
    targetHeight?: number;
  }): Promise<TriZoneDataUrlResult> {
    const pristine = await this.imageUrlToRgba(
      params.pristineUrl,
      params.targetWidth,
      params.targetHeight,
    );
    const width = params.targetWidth ?? pristine.width;
    const height = params.targetHeight ?? pristine.height;

    const [candidate, alphaMask] = await Promise.all([
      this.imageUrlToRgba(params.candidateUrl, width, height),
      params.alphaMaskUrl
        ? this.imageUrlToRgba(params.alphaMaskUrl, width, height)
        : Promise.resolve(undefined),
    ]);

    const result = await this.applyTriZoneLock({
      pristine,
      candidate,
      alphaMask,
      config: params.config,
    });
    const lockedImageDataUrl = await this.rgbaToPngDataUrl(result.locked);
    return {
      lockedImageDataUrl,
      metrics: result.metrics,
      elapsedMs: result.elapsedMs,
    };
  }

  public async computeColorGuardFromUrls(params: {
    pristineUrl: string;
    rawCandidateUrl: string;
    lockedCandidateUrl?: string;
    alphaMaskUrl?: string;
    edgeAbsorptionPx?: number;
  }): Promise<ColorGuardMetrics> {
    const pristine = await this.imageUrlToRgba(params.pristineUrl);
    const { width, height } = pristine;

    const [rawCandidate, lockedCandidate, alphaMask] = await Promise.all([
      this.imageUrlToRgba(params.rawCandidateUrl, width, height),
      params.lockedCandidateUrl
        ? this.imageUrlToRgba(params.lockedCandidateUrl, width, height)
        : Promise.resolve(undefined),
      params.alphaMaskUrl
        ? this.imageUrlToRgba(params.alphaMaskUrl, width, height)
        : Promise.resolve(undefined),
    ]);

    const res = await this.computeColorGuard({
      pristine,
      rawCandidate,
      lockedCandidate,
      alphaMask,
      edgeAbsorptionPx: params.edgeAbsorptionPx,
    });
    return res.metrics;
  }

  public async warpHomographyFromUrl(params: {
    sourceUrl: string;
    dstWidth: number;
    dstHeight: number;
    dstCorners: QuadCorners;
  }): Promise<string> {
    const source = await this.imageUrlToRgba(params.sourceUrl);
    const res = await this.warpHomography({
      source,
      dstWidth: params.dstWidth,
      dstHeight: params.dstHeight,
      dstCorners: params.dstCorners,
    });
    return this.rgbaToPngDataUrl(res.warped);
  }

  public async derivePerceptionMapsFromUrl(
    imageUrl: string,
    strength = 1.0,
  ): Promise<PerceptionDataUrlResult> {
    const source = await this.imageUrlToRgba(imageUrl);
    const res = await this.derivePerceptionMaps({ source, strength });
    const [normalMapDataUrl, depthMapDataUrl] = await Promise.all([
      this.rgbaToPngDataUrl(res.normalMap),
      this.rgbaToPngDataUrl(res.depthMap),
    ]);
    return {
      normalMapDataUrl,
      depthMapDataUrl,
      elapsedMs: res.elapsedMs,
    };
  }

  /* ---------------- Utility Conversions ---------------- */

  public imageUrlToRgba(
    url: string,
    targetWidth?: number,
    targetHeight?: number,
  ): Promise<RgbaBufferPayload> {
    return decodeImageUrlToRgba(url, targetWidth, targetHeight);
  }

  public rgbaToPngDataUrl(buffer: RgbaBufferPayload): Promise<string> {
    return encodeRgbaToPngDataUrl(buffer);
  }

  public terminate(): void {
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // ignore
      }
      this.worker = null;
    }
    for (const [, job] of this.pending) {
      job.reject(new Error('Precision worker terminated.'));
    }
    this.pending.clear();
  }
}

const manager = new PrecisionWorkerManager();

/** Canonical singleton client matching `docs/ARCHITECTURE_CONTRACT.md` §4.1. */
export const precisionClient: PrecisionClient = manager;

export function isPrecisionWorkerActive(): boolean {
  return manager.isWorkerActive();
}

/* ============================================================================
 * Ergonomic One-Liner Precision Helpers for Studio UI & Orchestrator
 * ============================================================================ */

export function runFrequencySeparationAndColorLock(params: {
  pristineUrl: string;
  candidateUrl: string;
  alphaMaskUrl?: string;
  config: TriZoneConfig;
  targetWidth?: number;
  targetHeight?: number;
}): Promise<TriZoneDataUrlResult> {
  return precisionClient.applyTriZoneLockFromUrls(params);
}

export function measureColorGuard(params: {
  pristineUrl: string;
  rawCandidateUrl: string;
  lockedCandidateUrl?: string;
  alphaMaskUrl?: string;
  edgeAbsorptionPx?: number;
}): Promise<ColorGuardMetrics> {
  return precisionClient.computeColorGuardFromUrls(params);
}

export async function cleanCutoutAlpha(
  imageUrl: string,
  threshold = 16,
): Promise<{ cleanedDataUrl: string; noisePixelPct: number; cleanedPixels: number }> {
  const rgba = await precisionClient.imageUrlToRgba(imageUrl);
  const { cleaned, noisePixelPct, cleanedPixels } = await yieldAsync(() =>
    cleanSparseAlpha(rgba, threshold),
  );
  const cleanedDataUrl = await precisionClient.rgbaToPngDataUrl(cleaned);
  return { cleanedDataUrl, noisePixelPct, cleanedPixels };
}

export async function buildTriZoneMaskDataUrl(
  imageOrAlphaUrl: string,
  edgeAbsorptionPx = 6,
  alphaCutoff = 128,
): Promise<{
  hardMaskDataUrl: string;
  thinChainSafeguardTriggered: boolean;
  fgPixels: number;
  zoneAPixels: number;
  zoneBPixels: number;
}> {
  const rgba = await precisionClient.imageUrlToRgba(imageOrAlphaUrl);
  const result = await yieldAsync(() => {
    const alpha = extractAlphaChannel(rgba, true, 16);
    return buildTriZoneMask(alpha, rgba.width, rgba.height, edgeAbsorptionPx, alphaCutoff);
  });
  const hardMaskDataUrl = await precisionClient.rgbaToPngDataUrl(result.hardMaskRgba);
  return {
    hardMaskDataUrl,
    thinChainSafeguardTriggered: result.thinChainSafeguardTriggered,
    fgPixels: result.fgPixels,
    zoneAPixels: result.zoneAPixels,
    zoneBPixels: result.zoneBPixels,
  };
}

export async function stitchRoiResult(
  fullCanvasUrl: string,
  editedRoiUrl: string,
  roiBox: Pick<RoiBox, 'x' | 'y' | 'width' | 'height'>,
  featherPx = 32,
): Promise<string> {
  const [fullCanvas, editedRoi] = await Promise.all([
    precisionClient.imageUrlToRgba(fullCanvasUrl),
    precisionClient.imageUrlToRgba(editedRoiUrl),
  ]);
  const stitched = await yieldAsync(() =>
    featherStitchRoi(fullCanvas, editedRoi, roiBox, featherPx),
  );
  return precisionClient.rgbaToPngDataUrl(stitched);
}

export async function alignDecomposedLayer(
  referenceUrl: string,
  driftedLayerUrl: string,
): Promise<{
  alignedDataUrl: string;
  drift: LayerDriftEstimate;
}> {
  const reference = await precisionClient.imageUrlToRgba(referenceUrl);
  const driftedLayer = await precisionClient.imageUrlToRgba(
    driftedLayerUrl,
    reference.width,
    reference.height,
  );
  const { aligned, drift } = await yieldAsync(() => {
    const d = estimateLayerDrift(reference, driftedLayer);
    const shifted =
      Math.hypot(d.dx, d.dy) >= 0.25 ? shiftImageData(driftedLayer, d.dx, d.dy) : driftedLayer;
    return { aligned: shifted, drift: d };
  });
  const alignedDataUrl = await precisionClient.rgbaToPngDataUrl(aligned);
  return { alignedDataUrl, drift };
}
