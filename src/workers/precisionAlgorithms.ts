/**
 * Lumina Jewelry Studio (Route B) — Pure Typed-Array Precision Color Science & CV Core
 *
 * Zero DOM / zero Node-only dependencies: executes identically inside:
 *   1. Dedicated Web Worker (`src/workers/precision.worker.ts`)
 *   2. Main-thread async fallback (`src/services/precisionClient.ts`)
 *   3. Node / tsx deterministic verification tests
 *
 * Algorithms implemented:
 *   - Exact D65 sRGB <-> CIELAB (CIE 1976)
 *   - Exact CIEDE2000 (ΔE₀₀) per Sharma, Wu & Dalal (2005)
 *   - Sparse alpha < 16 noise cleanup
 *   - O(W·H) Chebyshev-distance Tri-Zone Jewelry Masking with thin-chain safeguard
 *   - LAB Frequency Separation + Chromaticity Lock + Precious Metal Guardrail + Zone A PSNR
 *   - Exact 8×8 projective Homography warp with premultiplied bilinear sampling
 *   - Sobel + distance-dome 2.5D Surface Normal & Depth Map derivation
 *   - Border-seeded multi-cue Jewelry Cutout + Edge Halo Decontamination
 *   - Sobel-Edge 2D Radix-2 FFT Phase-Correlation Drift Estimation & Sub-Pixel Shift
 *   - Physical-scale millimeter ROI calculation & raised-cosine feather stitching
 */

import {
  PRECIOUS_METAL_SPECS,
  type ColorGuardMetrics,
  type ColorGuardStatus,
  type RoiBox,
} from '../types/document';
import type {
  ColorGuardAuditRequest,
  ColorGuardAuditResult,
  HomographyWarpRequest,
  HomographyWarpResult,
  PerceptionDeriveRequest,
  PerceptionDeriveResult,
  QuadCorners,
  RefineMatteRequest,
  RefineMatteResult,
  RgbaBufferPayload,
  TriZoneLockRequest,
  TriZoneLockResult,
} from '../types/worker';

/* ============================================================================
 * Constants & Precomputed LUTs
 * ============================================================================ */

const D65_XN = 0.95047;
const D65_YN = 1.00000;
const D65_ZN = 1.08883;
const LAB_EPS = 216.0 / 24389.0; // 0.008856451679035631
const LAB_KAPPA = 24389.0 / 27.0; // 903.2962962962963
const LAB_KAPPA_EPS = 8.0; // LAB_KAPPA * LAB_EPS === 8.0
const POW25_7 = 6103515625.0; // 25^7
const RAD2DEG = 180.0 / Math.PI;
const DEG2RAD = Math.PI / 180.0;

/** Exact sRGB uint8 [0..255] -> linear light [0..1] LUT (D65 IEC 61966-2-1). */
const SRGB_U8_TO_LINEAR = new Float64Array(256);
for (let i = 0; i < 256; i++) {
  const c = i / 255.0;
  SRGB_U8_TO_LINEAR[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export type LabTuple = [number, number, number];
export type RgbTuple = [number, number, number];

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

/* ============================================================================
 * 1. Exact D65 sRGB <-> CIELAB & CIEDE2000 (Sharma et al., 2005)
 * ============================================================================ */

function labForwardF(t: number): number {
  return t > LAB_EPS ? Math.cbrt(t) : (LAB_KAPPA * t + 16.0) / 116.0;
}

function labInverseF(t: number): number {
  const t3 = t * t * t;
  return t3 > LAB_EPS ? t3 : (116.0 * t - 16.0) / LAB_KAPPA;
}

/** Convert a single uint8 sRGB pixel (0..255) to D65 CIELAB [L*, a*, b*]. */
export function srgbToLab(r: number, g: number, b: number): LabTuple {
  const ri = r <= 0 ? 0 : r >= 255 ? 255 : Math.round(r);
  const gi = g <= 0 ? 0 : g >= 255 ? 255 : Math.round(g);
  const bi = b <= 0 ? 0 : b >= 255 ? 255 : Math.round(b);

  const rl = SRGB_U8_TO_LINEAR[ri];
  const gl = SRGB_U8_TO_LINEAR[gi];
  const bl = SRGB_U8_TO_LINEAR[bi];

  const x = rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375;
  const y = rl * 0.2126729 + gl * 0.7151522 + bl * 0.0721750;
  const z = rl * 0.0193339 + gl * 0.1191920 + bl * 0.9503041;

  const fx = labForwardF(x / D65_XN);
  const fy = labForwardF(y / D65_YN);
  const fz = labForwardF(z / D65_ZN);

  return [116.0 * fy - 16.0, 500.0 * (fx - fy), 200.0 * (fy - fz)];
}

/** Convert a single D65 CIELAB triplet [L*, a*, b*] back to uint8 sRGB [R, G, B]. */
export function labToSrgb(L: number, a: number, b: number): RgbTuple {
  const fy = (L + 16.0) / 116.0;
  const fx = fy + a / 500.0;
  const fz = fy - b / 200.0;

  const x = labInverseF(fx) * D65_XN;
  const y = (L > LAB_KAPPA_EPS ? fy * fy * fy : L / LAB_KAPPA) * D65_YN;
  const z = labInverseF(fz) * D65_ZN;

  const rl = clamp(x * 3.2404542 - y * 1.5371385 - z * 0.4985314, 0.0, 1.0);
  const gl = clamp(-x * 0.9692660 + y * 1.8760108 + z * 0.0415560, 0.0, 1.0);
  const bl = clamp(x * 0.0556434 - y * 0.2040259 + z * 1.0572252, 0.0, 1.0);

  const rs = rl <= 0.0031308 ? 12.92 * rl : 1.055 * Math.pow(rl, 1.0 / 2.4) - 0.055;
  const gs = gl <= 0.0031308 ? 12.92 * gl : 1.055 * Math.pow(gl, 1.0 / 2.4) - 0.055;
  const bs = bl <= 0.0031308 ? 12.92 * bl : 1.055 * Math.pow(bl, 1.0 / 2.4) - 0.055;

  return [
    clamp(Math.round(rs * 255.0), 0, 255),
    clamp(Math.round(gs * 255.0), 0, 255),
    clamp(Math.round(bs * 255.0), 0, 255),
  ];
}

/** Convert an RGBA8888 buffer into planar Float32 CIELAB channels { L, a, b }. */
export function rgbaToLabPlanes(rgba: Uint8ClampedArray): {
  L: Float32Array;
  a: Float32Array;
  b: Float32Array;
} {
  const count = rgba.length >>> 2;
  const L = new Float32Array(count);
  const a = new Float32Array(count);
  const b = new Float32Array(count);

  for (let i = 0, p = 0; i < count; i++, p += 4) {
    const rl = SRGB_U8_TO_LINEAR[rgba[p]];
    const gl = SRGB_U8_TO_LINEAR[rgba[p + 1]];
    const bl = SRGB_U8_TO_LINEAR[rgba[p + 2]];

    const x = (rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375) / D65_XN;
    const y = (rl * 0.2126729 + gl * 0.7151522 + bl * 0.0721750) / D65_YN;
    const z = (rl * 0.0193339 + gl * 0.1191920 + bl * 0.9503041) / D65_ZN;

    const fx = x > LAB_EPS ? Math.cbrt(x) : (LAB_KAPPA * x + 16.0) / 116.0;
    const fy = y > LAB_EPS ? Math.cbrt(y) : (LAB_KAPPA * y + 16.0) / 116.0;
    const fz = z > LAB_EPS ? Math.cbrt(z) : (LAB_KAPPA * z + 16.0) / 116.0;

    L[i] = 116.0 * fy - 16.0;
    a[i] = 500.0 * (fx - fy);
    b[i] = 200.0 * (fy - fz);
  }
  return { L, a, b };
}

/** Convert an RGBA8888 buffer to interleaved Float32Array [L0, a0, b0, ...]. */
export function rgbaToLabInterleaved(rgba: Uint8ClampedArray): Float32Array {
  const count = rgba.length >>> 2;
  const out = new Float32Array(count * 3);
  for (let i = 0, p = 0, o = 0; i < count; i++, p += 4, o += 3) {
    const [L, a, b] = srgbToLab(rgba[p], rgba[p + 1], rgba[p + 2]);
    out[o] = L;
    out[o + 1] = a;
    out[o + 2] = b;
  }
  return out;
}

/** Exact allocation-free CIEDE2000 (ΔE₀₀) scalar formula per Sharma et al. (2005). */
export function ciede2000Scalar(
  L1: number,
  a1: number,
  b1: number,
  L2: number,
  a2: number,
  b2: number,
): number {
  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cbar = 0.5 * (C1 + C2);
  const Cbar2 = Cbar * Cbar;
  const Cbar7 = Cbar2 * Cbar2 * Cbar2 * Cbar;
  const G = 0.5 * (1.0 - Math.sqrt(Cbar7 / (Cbar7 + POW25_7)));

  const a1p = (1.0 + G) * a1;
  const a2p = (1.0 + G) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);

  let h1p = 0.0;
  if (b1 !== 0.0 || a1p !== 0.0) {
    h1p = Math.atan2(b1, a1p) * RAD2DEG;
    if (h1p < 0.0) h1p += 360.0;
  }

  let h2p = 0.0;
  if (b2 !== 0.0 || a2p !== 0.0) {
    h2p = Math.atan2(b2, a2p) * RAD2DEG;
    if (h2p < 0.0) h2p += 360.0;
  }

  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  const Cprod = C1p * C2p;

  let dhp = 0.0;
  if (Cprod !== 0.0) {
    const diff = h2p - h1p;
    if (Math.abs(diff) <= 180.0) {
      dhp = diff;
    } else if (diff > 180.0) {
      dhp = diff - 360.0;
    } else {
      dhp = diff + 360.0;
    }
  }
  const dHp = 2.0 * Math.sqrt(Cprod) * Math.sin(dhp * 0.5 * DEG2RAD);

  const Lbarp = 0.5 * (L1 + L2);
  const Cbarp = 0.5 * (C1p + C2p);

  const hsum = h1p + h2p;
  let hbarp: number;
  if (Cprod === 0.0) {
    hbarp = hsum;
  } else if (Math.abs(h1p - h2p) <= 180.0) {
    hbarp = 0.5 * hsum;
  } else if (hsum < 360.0) {
    hbarp = 0.5 * (hsum + 360.0);
  } else {
    hbarp = 0.5 * (hsum - 360.0);
  }

  const T =
    1.0 -
    0.17 * Math.cos((hbarp - 30.0) * DEG2RAD) +
    0.24 * Math.cos(2.0 * hbarp * DEG2RAD) +
    0.32 * Math.cos((3.0 * hbarp + 6.0) * DEG2RAD) -
    0.20 * Math.cos((4.0 * hbarp - 63.0) * DEG2RAD);

  const dThetaTerm = (hbarp - 275.0) / 25.0;
  const dTheta = 30.0 * Math.exp(-(dThetaTerm * dThetaTerm));

  const Cbarp2 = Cbarp * Cbarp;
  const Cbarp7 = Cbarp2 * Cbarp2 * Cbarp2 * Cbarp;
  const RC = 2.0 * Math.sqrt(Cbarp7 / (Cbarp7 + POW25_7));

  const Lterm = (Lbarp - 50.0) * (Lbarp - 50.0);
  const SL = 1.0 + (0.015 * Lterm) / Math.sqrt(20.0 + Lterm);
  const SC = 1.0 + 0.045 * Cbarp;
  const SH = 1.0 + 0.015 * Cbarp * T;
  const RT = -Math.sin(2.0 * dTheta * DEG2RAD) * RC;

  const tL = dLp / SL;
  const tC = dCp / SC;
  const tH = dHp / SH;

  const sq = tL * tL + tC * tC + tH * tH + RT * tC * tH;
  return sq > 0.0 ? Math.sqrt(sq) : 0.0;
}

/** Exact CIEDE2000 (ΔE₀₀) between two CIELAB triplets. */
export function ciede2000(lab1: readonly [number, number, number], lab2: readonly [number, number, number]): number {
  return ciede2000Scalar(lab1[0], lab1[1], lab1[2], lab2[0], lab2[1], lab2[2]);
}

/** Frozen Color Guard ΔE₀₀ traffic-light verdict (green <= 1.8, yellow <= 3.5, red > 3.5). */
export function classifyColorGuardStatus(
  deltaE00LockedChroma: number,
  thresholds: { greenMax: number; yellowMax: number } = { greenMax: 1.8, yellowMax: 3.5 },
): ColorGuardStatus {
  if (deltaE00LockedChroma <= thresholds.greenMax) return 'green';
  if (deltaE00LockedChroma <= thresholds.yellowMax) return 'yellow';
  return 'red';
}

/* ============================================================================
 * 2. Fast Separable Gaussian Blur & Resampling Helpers
 * ============================================================================ */

function buildGaussianKernel1D(sigma: number): Float32Array {
  const s = Math.max(0.1, sigma);
  const radius = Math.max(1, Math.ceil(s * 3.0));
  const len = radius * 2 + 1;
  const kernel = new Float32Array(len);
  const inv2s2 = 1.0 / (2.0 * s * s);
  let sum = 0.0;
  for (let i = -radius; i <= radius; i++) {
    const w = Math.exp(-(i * i) * inv2s2);
    kernel[i + radius] = w;
    sum += w;
  }
  const invSum = 1.0 / sum;
  for (let i = 0; i < len; i++) {
    kernel[i] *= invSum;
  }
  return kernel;
}

/** Separable single-channel 2D Gaussian blur (nearest-edge clamping). */
export function gaussianBlur1Channel(
  src: Float32Array,
  width: number,
  height: number,
  sigma: number,
): Float32Array {
  if (sigma <= 0.05 || width <= 1 || height <= 1) {
    return src.slice();
  }
  const kernel = buildGaussianKernel1D(sigma);
  const radius = (kernel.length - 1) >>> 1;
  const temp = new Float32Array(width * height);
  const dst = new Float32Array(width * height);
  const maxX = width - 1;
  const maxY = height - 1;

  // Horizontal pass
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      let acc = 0.0;
      for (let k = -radius; k <= radius; k++) {
        let sx = x + k;
        if (sx < 0) sx = 0;
        else if (sx > maxX) sx = maxX;
        acc += src[rowOff + sx] * kernel[k + radius];
      }
      temp[rowOff + x] = acc;
    }
  }

  // Vertical pass
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      let acc = 0.0;
      for (let k = -radius; k <= radius; k++) {
        let sy = y + k;
        if (sy < 0) sy = 0;
        else if (sy > maxY) sy = maxY;
        acc += temp[sy * width + x] * kernel[k + radius];
      }
      dst[rowOff + x] = acc;
    }
  }

  return dst;
}

/** Bilinear resize an RGBA8888 buffer to target dimensions. */
export function resizeRgbaBilinear(
  src: RgbaBufferPayload,
  dstWidth: number,
  dstHeight: number,
): RgbaBufferPayload {
  if (src.width === dstWidth && src.height === dstHeight) {
    return { width: src.width, height: src.height, data: new Uint8ClampedArray(src.data) };
  }
  const out = new Uint8ClampedArray(dstWidth * dstHeight * 4);
  const sw = src.width;
  const sh = src.height;
  const sd = src.data;
  const scaleX = sw / dstWidth;
  const scaleY = sh / dstHeight;

  for (let y = 0; y < dstHeight; y++) {
    const fy = (y + 0.5) * scaleY - 0.5;
    const y0 = clamp(Math.floor(fy), 0, sh - 1);
    const y1 = Math.min(sh - 1, y0 + 1);
    const wy = clamp(fy - y0, 0, 1);
    const wy0 = 1.0 - wy;

    for (let x = 0; x < dstWidth; x++) {
      const fx = (x + 0.5) * scaleX - 0.5;
      const x0 = clamp(Math.floor(fx), 0, sw - 1);
      const x1 = Math.min(sw - 1, x0 + 1);
      const wx = clamp(fx - x0, 0, 1);
      const wx0 = 1.0 - wx;

      const i00 = (y0 * sw + x0) << 2;
      const i10 = (y0 * sw + x1) << 2;
      const i01 = (y1 * sw + x0) << 2;
      const i11 = (y1 * sw + x1) << 2;

      const w00 = wx0 * wy0;
      const w10 = wx * wy0;
      const w01 = wx0 * wy;
      const w11 = wx * wy;

      const di = (y * dstWidth + x) << 2;
      out[di] = Math.round(sd[i00] * w00 + sd[i10] * w10 + sd[i01] * w01 + sd[i11] * w11);
      out[di + 1] = Math.round(sd[i00 + 1] * w00 + sd[i10 + 1] * w10 + sd[i01 + 1] * w01 + sd[i11 + 1] * w11);
      out[di + 2] = Math.round(sd[i00 + 2] * w00 + sd[i10 + 2] * w10 + sd[i01 + 2] * w01 + sd[i11 + 2] * w11);
      out[di + 3] = Math.round(sd[i00 + 3] * w00 + sd[i10 + 3] * w10 + sd[i01 + 3] * w01 + sd[i11 + 3] * w11);
    }
  }
  return { width: dstWidth, height: dstHeight, data: out };
}

/* ============================================================================
 * 3. Sparse Alpha < 16 Noise Cleaner
 * ============================================================================ */

export interface CleanSparseAlphaResult {
  cleaned: RgbaBufferPayload;
  noisePixelPct: number;
  cleanedPixels: number;
}

/**
 * Zero out faint `0 < alpha < threshold` noise halo pixels (default threshold = 16).
 * Prevents ghostly semi-transparent border artifacts in AI cutout & inpainting passes.
 */
export function cleanSparseAlpha(
  rgba: RgbaBufferPayload,
  threshold = 16,
): CleanSparseAlphaResult {
  const data = new Uint8ClampedArray(rgba.data);
  const pixelCount = rgba.width * rgba.height;
  let cleanedPixels = 0;

  for (let i = 0, p = 0; i < pixelCount; i++, p += 4) {
    const a = data[p + 3];
    if (a > 0 && a < threshold) {
      data[p] = 0;
      data[p + 1] = 0;
      data[p + 2] = 0;
      data[p + 3] = 0;
      cleanedPixels++;
    }
  }

  const noisePixelPct =
    pixelCount > 0 ? Math.round((cleanedPixels / pixelCount) * 1000000) / 10000 : 0;

  return {
    cleaned: { width: rgba.width, height: rgba.height, data },
    noisePixelPct,
    cleanedPixels,
  };
}

/**
 * Extract single-channel alpha matte (0..255) from an RGBA buffer.
 * Handles both transparent-alpha cutouts AND opaque grayscale mattes (white=subject, black=bg).
 */
export function extractAlphaChannel(
  payload: RgbaBufferPayload,
  preferLuminanceIfOpaque = true,
  sparseCleanupThreshold = 16,
): Uint8Array {
  const count = payload.width * payload.height;
  const data = payload.data;
  let minAlpha = 255;
  let maxAlpha = 0;

  for (let i = 0, p = 3; i < count; i++, p += 4) {
    const a = data[p];
    if (a < minAlpha) minAlpha = a;
    if (a > maxAlpha) maxAlpha = a;
  }

  const out = new Uint8Array(count);
  const useLuminance = preferLuminanceIfOpaque && minAlpha >= 250;

  if (useLuminance) {
    for (let i = 0, p = 0; i < count; i++, p += 4) {
      const lum = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
      out[i] = lum > 0 && lum < sparseCleanupThreshold ? 0 : lum;
    }
  } else {
    for (let i = 0, p = 3; i < count; i++, p += 4) {
      const a = data[p];
      out[i] = a > 0 && a < sparseCleanupThreshold ? 0 : a;
    }
  }

  return out;
}

/* ============================================================================
 * 4. Tri-Zone Jewelry Mask Builder (Chebyshev Distance Erosion + Thin-Chain Safeguard)
 * ============================================================================ */

export interface TriZoneMaskResult {
  width: number;
  height: number;
  /** 1 = Zone A core lock (engravings, prongs, facets), 0 = outside */
  zoneA: Uint8Array;
  /** 1 = Zone B ambient reflection rim band, 0 = outside */
  zoneB: Uint8Array;
  /** 1 = Zone C open background & contact shadows, 0 = inside jewelry */
  zoneC: Uint8Array;
  /** Chebyshev (8-connected) interior distance from nearest background pixel */
  distFromBg: Uint16Array;
  /** Hard mask uint8 (0 = Zone A locked, 255 = editable Zone B + C) */
  hardMaskU8: Uint8Array;
  /** RGBA visualization of hard mask for quick upload/debug */
  hardMaskRgba: RgbaBufferPayload;
  /** True if thin-chain safeguard fell back to full foreground lock */
  thinChainSafeguardTriggered: boolean;
  fgPixels: number;
  zoneAPixels: number;
  zoneBPixels: number;
}

/**
 * Exact 2-pass 8-connected Chebyshev distance transform from background (`fg === 0`).
 * `dist[i] > k` is mathematically identical to `k` iterations of 3×3 8-connected binary erosion
 * (`scipy.ndimage.binary_erosion` with `generate_binary_structure(2, 2)` and border=0),
 * executing in O(W·H) regardless of `k`.
 */
function computeChebyshevInteriorDistance(
  fg: Uint8Array,
  width: number,
  height: number,
  treatBorderAsBackground = false,
): Uint16Array {
  const count = width * height;
  const INF = 65535;
  const dist = new Uint16Array(count);

  for (let i = 0; i < count; i++) {
    dist[i] = fg[i] ? INF : 0;
  }

  // Forward pass (top-left -> bottom-right)
  for (let y = 0; y < height; y++) {
    const row = y * width;
    const prevRow = row - width;
    for (let x = 0; x < width; x++) {
      const idx = row + x;
      if (dist[idx] === 0) continue;
      if (treatBorderAsBackground && (x === 0 || y === 0 || x === width - 1 || y === height - 1)) {
        dist[idx] = 1;
        continue;
      }
      let best = dist[idx];
      if (x > 0) {
        const d = dist[idx - 1] + 1;
        if (d < best) best = d;
      }
      if (y > 0) {
        const dN = dist[prevRow + x] + 1;
        if (dN < best) best = dN;
        if (x > 0) {
          const dNW = dist[prevRow + x - 1] + 1;
          if (dNW < best) best = dNW;
        }
        if (x + 1 < width) {
          const dNE = dist[prevRow + x + 1] + 1;
          if (dNE < best) best = dNE;
        }
      }
      dist[idx] = best;
    }
  }

  // Backward pass (bottom-right -> top-left)
  for (let y = height - 1; y >= 0; y--) {
    const row = y * width;
    const nextRow = row + width;
    for (let x = width - 1; x >= 0; x--) {
      const idx = row + x;
      if (dist[idx] === 0) continue;
      let best = dist[idx];
      if (x + 1 < width) {
        const d = dist[idx + 1] + 1;
        if (d < best) best = d;
      }
      if (y + 1 < height) {
        const dS = dist[nextRow + x] + 1;
        if (dS < best) best = dS;
        if (x + 1 < width) {
          const dSE = dist[nextRow + x + 1] + 1;
          if (dSE < best) best = dSE;
        }
        if (x > 0) {
          const dSW = dist[nextRow + x - 1] + 1;
          if (dSW < best) best = dSW;
        }
      }
      dist[idx] = best;
    }
  }

  return dist;
}

/**
 * Build Tri-Zone Jewelry Masks from an alpha channel (0..255).
 *   - Zone A (Core Lock): eroded interior; safeguarded for thin chains (<25% survival -> full fg)
 *   - Zone B (Edge Absorption Band): outer `edgeAbsorptionPx` jewelry rim
 *   - Zone C (Open Background): outside foreground
 */
export function buildTriZoneMask(
  alpha: Uint8Array,
  width: number,
  height: number,
  edgeAbsorptionPx = 6,
  alphaCutoff = 128,
): TriZoneMaskResult {
  const count = width * height;
  const fg = new Uint8Array(count);
  let fgPixels = 0;

  for (let i = 0; i < count; i++) {
    if (alpha[i] >= alphaCutoff) {
      fg[i] = 1;
      fgPixels++;
    }
  }

  const edgePx = Math.max(0, Math.round(edgeAbsorptionPx));
  const distFromBg = computeChebyshevInteriorDistance(fg, width, height, false);
  const zoneA = new Uint8Array(count);
  let zoneAPixels = 0;
  let thinChainSafeguardTriggered = false;

  if (edgePx > 0 && fgPixels > 0 && fgPixels < count) {
    for (let i = 0; i < count; i++) {
      if (distFromBg[i] > edgePx) {
        zoneA[i] = 1;
        zoneAPixels++;
      }
    }
    // Thin-chain / delicate-prong safeguard: never erode >75% of subject pixels
    if (zoneAPixels < fgPixels * 0.25) {
      thinChainSafeguardTriggered = true;
      zoneA.set(fg);
      zoneAPixels = fgPixels;
    }
  } else {
    zoneA.set(fg);
    zoneAPixels = fgPixels;
  }

  const zoneB = new Uint8Array(count);
  const zoneC = new Uint8Array(count);
  const hardMaskU8 = new Uint8Array(count);
  const hardMaskData = new Uint8ClampedArray(count * 4);
  let zoneBPixels = 0;

  for (let i = 0, p = 0; i < count; i++, p += 4) {
    if (fg[i] === 1) {
      if (zoneA[i] === 0) {
        zoneB[i] = 1;
        zoneBPixels++;
      }
    } else {
      zoneC[i] = 1;
    }
    // Hard mask: 0 = locked Zone A, 255 = editable Zone B + C
    const m = zoneA[i] === 1 ? 0 : 255;
    hardMaskU8[i] = m;
    hardMaskData[p] = m;
    hardMaskData[p + 1] = m;
    hardMaskData[p + 2] = m;
    hardMaskData[p + 3] = 255;
  }

  return {
    width,
    height,
    zoneA,
    zoneB,
    zoneC,
    distFromBg,
    hardMaskU8,
    hardMaskRgba: { width, height, data: hardMaskData },
    thinChainSafeguardTriggered,
    fgPixels,
    zoneAPixels,
    zoneBPixels,
  };
}

/* ============================================================================
 * 5. LAB Frequency Separation + Chromaticity Lock + Color Guard Metrics
 * ============================================================================ */

function computeMaskedPsnrRgb(
  imgA: Uint8ClampedArray,
  imgB: Uint8ClampedArray,
  mask: Uint8Array,
): number {
  let sumSq = 0.0;
  let count = 0;
  const n = mask.length;

  for (let i = 0, p = 0; i < n; i++, p += 4) {
    if (mask[i] === 0) continue;
    const dr = imgA[p] - imgB[p];
    const dg = imgA[p + 1] - imgB[p + 1];
    const db = imgA[p + 2] - imgB[p + 2];
    sumSq += dr * dr + dg * dg + db * db;
    count += 3;
  }

  if (count === 0) return 0.0;
  const mse = sumSq / count;
  if (mse < 1e-10) return 99.99;
  return round3(10.0 * Math.log10((255.0 * 255.0) / mse));
}

function resolveAlphaForLock(
  pristine: RgbaBufferPayload,
  alphaMask?: RgbaBufferPayload,
): Uint8Array {
  if (alphaMask) {
    const alignedMask =
      alphaMask.width === pristine.width && alphaMask.height === pristine.height
        ? alphaMask
        : resizeRgbaBilinear(alphaMask, pristine.width, pristine.height);
    return extractAlphaChannel(alignedMask, true, 16);
  }
  // Use pristine's native alpha channel directly (if fully opaque e.g. solid patch, all 255)
  return extractAlphaChannel(pristine, false, 16);
}

function buildEvaluationMask(zoneA: Uint8Array, alpha: Uint8Array): Uint8Array {
  const n = alpha.length;
  const evalMask = new Uint8Array(n);
  let count = 0;

  for (let i = 0; i < n; i++) {
    if (zoneA[i] === 1 && alpha[i] >= 180) {
      evalMask[i] = 1;
      count++;
    }
  }
  if (count > 0) return evalMask;

  for (let i = 0; i < n; i++) {
    if (alpha[i] >= 128) {
      evalMask[i] = 1;
      count++;
    }
  }
  if (count > 0) return evalMask;

  evalMask.fill(1);
  return evalMask;
}

function computeZoneAMetrics(
  pristineRgba: Uint8ClampedArray,
  rawRgba: Uint8ClampedArray,
  lockedRgba: Uint8ClampedArray,
  origLab: { L: Float32Array; a: Float32Array; b: Float32Array },
  rawLab: { L: Float32Array; a: Float32Array; b: Float32Array },
  lockedLab: { L: Float32Array; a: Float32Array; b: Float32Array },
  evalMask: Uint8Array,
): ColorGuardMetrics {
  const n = evalMask.length;
  let sumRawFull = 0.0;
  let sumRawChroma = 0.0;
  let sumLockedFull = 0.0;
  let sumLockedChroma = 0.0;
  let samplePixels = 0;

  for (let i = 0; i < n; i++) {
    if (evalMask[i] === 0) continue;
    const oL = origLab.L[i];
    const oa = origLab.a[i];
    const ob = origLab.b[i];

    const rL = rawLab.L[i];
    const ra = rawLab.a[i];
    const rb = rawLab.b[i];

    const lL = lockedLab.L[i];
    const la = lockedLab.a[i];
    const lb = lockedLab.b[i];

    sumRawFull += ciede2000Scalar(oL, oa, ob, rL, ra, rb);
    sumRawChroma += ciede2000Scalar(oL, oa, ob, oL, ra, rb);
    sumLockedFull += ciede2000Scalar(oL, oa, ob, lL, la, lb);
    sumLockedChroma += ciede2000Scalar(oL, oa, ob, oL, la, lb);
    samplePixels++;
  }

  const inv = samplePixels > 0 ? 1.0 / samplePixels : 0.0;
  const deltaE00RawFull = round3(sumRawFull * inv);
  const deltaE00RawChroma = round3(sumRawChroma * inv);
  const deltaE00LockedFull = round3(sumLockedFull * inv);
  const deltaE00LockedChroma = round3(sumLockedChroma * inv);

  const zoneAPsnrBefore = computeMaskedPsnrRgb(pristineRgba, rawRgba, evalMask);
  const zoneAPsnrAfter = computeMaskedPsnrRgb(pristineRgba, lockedRgba, evalMask);

  return {
    deltaE00RawFull,
    deltaE00RawChroma,
    deltaE00LockedFull,
    deltaE00LockedChroma,
    zoneAPsnrBefore,
    zoneAPsnrAfter,
    status: classifyColorGuardStatus(deltaE00LockedChroma),
    samplePixels,
    computedAt: Date.now(),
  };
}

/**
 * Execute Tri-Zone LAB Frequency Separation + Chromaticity Lock.
 * Keeps AI ambient low-frequency illumination while restoring macro high-frequency
 * facet/engraving detail and locking CIE Lab (a*, b*) back to calibrated jewelry truth.
 */
export function applyFrequencySeparationAndLabLock(
  req: TriZoneLockRequest,
): TriZoneLockResult {
  const t0 = nowMs();
  const { pristine, config } = req;
  const width = pristine.width;
  const height = pristine.height;
  const count = width * height;

  const candidate =
    req.candidate.width === width && req.candidate.height === height
      ? req.candidate
      : resizeRgbaBilinear(req.candidate, width, height);

  const alpha = resolveAlphaForLock(pristine, req.alphaMask);
  const triZone = buildTriZoneMask(alpha, width, height, config.edgeAbsorptionPx, 128);
  const evalMask = buildEvaluationMask(triZone.zoneA, alpha);

  const origLab = rgbaToLabPlanes(pristine.data);
  const candLab = rgbaToLabPlanes(candidate.data);

  // If disabled, return candidate copy + live audit telemetry
  if (!config.enabled) {
    const passthrough = new Uint8ClampedArray(candidate.data);
    const metrics = computeZoneAMetrics(
      pristine.data,
      candidate.data,
      passthrough,
      origLab,
      candLab,
      candLab,
      evalMask,
    );
    return {
      locked: { width, height, data: passthrough },
      metrics,
      elapsedMs: round3(nowMs() - t0),
    };
  }

  // Softly feather normalized alpha so Zone B melts smoothly into AI contact shadows
  const alphaF = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    alphaF[i] = alpha[i] / 255.0;
  }
  const softAlpha = gaussianBlur1Channel(alphaF, width, height, 0.8);

  // Separable Gaussian low-pass frequency separation on Luminance L*
  const hfSigma =
    config.mode === 'strict' ? 1.8 : config.mode === 'gem_refract' ? 2.6 : 2.2;
  const origLLow = gaussianBlur1Channel(origLab.L, width, height, hfSigma);
  const candLLow = gaussianBlur1Channel(candLab.L, width, height, hfSigma);

  const baseHf = clamp(config.hfStrength, 0.0, 1.0);
  const baseChromaLock = clamp(config.chromaLockStrength, 0.0, 1.0);
  const baseAmbientLuma = clamp(config.ambientLumaBlend, 0.0, 1.0);
  const edgePx = Math.max(1, config.edgeAbsorptionPx);
  const metalSpec = PRECIOUS_METAL_SPECS[config.metalPreset];
  const chromaGuardLimit = metalSpec ? metalSpec.chromaTolerance : 2.0;

  const outData = new Uint8ClampedArray(count * 4);
  const zoneA = triZone.zoneA;
  const zoneB = triZone.zoneB;
  const distFromBg = triZone.distFromBg;

  for (let i = 0, p = 0; i < count; i++, p += 4) {
    const wAlpha = softAlpha[i];
    if (wAlpha <= 0.001) {
      outData[p] = candidate.data[p];
      outData[p + 1] = candidate.data[p + 1];
      outData[p + 2] = candidate.data[p + 2];
      outData[p + 3] = candidate.data[p + 3];
      continue;
    }

    let zoneWeight: number;
    if (zoneA[i] === 1) {
      zoneWeight = 1.0;
    } else if (zoneB[i] === 1) {
      const t = Math.min(1.0, distFromBg[i] / edgePx);
      const smooth = 0.5 * (1.0 - Math.cos(Math.PI * t));
      if (config.mode === 'strict') {
        zoneWeight = 0.45 + 0.55 * smooth;
      } else if (config.mode === 'gem_refract') {
        zoneWeight = 0.1 + 0.9 * smooth;
      } else {
        // metal_edge: allow metallic rim reflections while preserving core alloy chroma
        zoneWeight = 0.2 + 0.8 * smooth;
      }
    } else {
      // Feathered halo right outside Zone B
      zoneWeight = 0.15;
    }

    const oL = origLab.L[i];
    const oa = origLab.a[i];
    const ob = origLab.b[i];
    const cL = candLab.L[i];
    const ca = candLab.a[i];
    const cb = candLab.b[i];

    // 1. LAB Frequency Separation on L*
    const origHigh = oL - origLLow[i];
    const candHigh = cL - candLLow[i];

    const localAmbient = Math.min(0.92, baseAmbientLuma + (1.0 - zoneWeight) * 0.4);
    const localHf = baseHf * (0.35 + 0.65 * zoneWeight);

    const blendedLow = origLLow[i] * (1.0 - localAmbient) + candLLow[i] * localAmbient;
    const blendedHigh = origHigh * localHf + candHigh * (1.0 - localHf);
    const targetL = clamp(blendedLow + blendedHigh, 0.0, 100.0);

    // 2. LAB Chromaticity (a*, b*) Lock toward calibrated pristine macro truth
    const localChroma = baseChromaLock * zoneWeight;
    let targetA = oa * localChroma + ca * (1.0 - localChroma);
    let targetB = ob * localChroma + cb * (1.0 - localChroma);

    // Precious-metal guardrail inside Zone A when chroma lock is active (>= 0.5)
    if (zoneA[i] === 1 && baseChromaLock >= 0.5) {
      const da = targetA - oa;
      const db = targetB - ob;
      const distAB = Math.hypot(da, db);
      const allowedRadius = chromaGuardLimit * (1.0 - 0.5 * (baseChromaLock - 0.5) * 2.0) + 0.6;
      if (distAB > allowedRadius) {
        const scale = allowedRadius / distAB;
        targetA = oa + da * scale;
        targetB = ob + db * scale;
      }
    }

    const finalL = cL * (1.0 - wAlpha) + targetL * wAlpha;
    const finalA = ca * (1.0 - wAlpha) + targetA * wAlpha;
    const finalB = cb * (1.0 - wAlpha) + targetB * wAlpha;

    const [r, g, b] = labToSrgb(finalL, finalA, finalB);
    outData[p] = r;
    outData[p + 1] = g;
    outData[p + 2] = b;
    outData[p + 3] = candidate.data[p + 3];
  }

  // Re-evaluate quantized output bitmap in CIELAB for ground-truth telemetry
  const lockedLab = rgbaToLabPlanes(outData);
  const metrics = computeZoneAMetrics(
    pristine.data,
    candidate.data,
    outData,
    origLab,
    candLab,
    lockedLab,
    evalMask,
  );

  return {
    locked: { width, height, data: outData },
    metrics,
    elapsedMs: round3(nowMs() - t0),
  };
}

/** Standalone Color Guard ΔE₀₀ + Zone A PSNR audit (Worker `COMPUTE_COLOR_GUARD`). */
export function executeColorGuardAudit(
  req: ColorGuardAuditRequest,
): ColorGuardAuditResult {
  const t0 = nowMs();
  const { pristine } = req;
  const width = pristine.width;
  const height = pristine.height;

  const raw =
    req.rawCandidate.width === width && req.rawCandidate.height === height
      ? req.rawCandidate
      : resizeRgbaBilinear(req.rawCandidate, width, height);

  const locked = req.lockedCandidate
    ? req.lockedCandidate.width === width && req.lockedCandidate.height === height
      ? req.lockedCandidate
      : resizeRgbaBilinear(req.lockedCandidate, width, height)
    : raw;

  const alpha = resolveAlphaForLock(pristine, req.alphaMask);
  const triZone = buildTriZoneMask(alpha, width, height, req.edgeAbsorptionPx ?? 6, 128);
  const evalMask = buildEvaluationMask(triZone.zoneA, alpha);

  const origLab = rgbaToLabPlanes(pristine.data);
  const rawLab = rgbaToLabPlanes(raw.data);
  const lockedLab = locked === raw ? rawLab : rgbaToLabPlanes(locked.data);

  const metrics = computeZoneAMetrics(
    pristine.data,
    raw.data,
    locked.data,
    origLab,
    rawLab,
    lockedLab,
    evalMask,
  );

  return {
    metrics,
    elapsedMs: round3(nowMs() - t0),
  };
}

/* ============================================================================
 * 6. Projective Homography Perspective Warp (`WARP_HOMOGRAPHY`)
 * ============================================================================ */

/** Solve an 8×8 linear system A·x = b via Gaussian elimination with partial pivoting. */
function solveLinear8x8(A: Float64Array, b: Float64Array): Float64Array | null {
  const n = 8;
  const M = new Float64Array(n * (n + 1));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      M[r * (n + 1) + c] = A[r * n + c];
    }
    M[r * (n + 1) + n] = b[r];
  }

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let pivotAbs = Math.abs(M[col * (n + 1) + col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(M[r * (n + 1) + col]);
      if (val > pivotAbs) {
        pivotAbs = val;
        pivotRow = r;
      }
    }
    if (pivotAbs < 1e-12) return null;

    if (pivotRow !== col) {
      for (let c = col; c <= n; c++) {
        const tmp = M[col * (n + 1) + c];
        M[col * (n + 1) + c] = M[pivotRow * (n + 1) + c];
        M[pivotRow * (n + 1) + c] = tmp;
      }
    }

    const pivot = M[col * (n + 1) + col];
    for (let r = col + 1; r < n; r++) {
      const factor = M[r * (n + 1) + col] / pivot;
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) {
        M[r * (n + 1) + c] -= factor * M[col * (n + 1) + c];
      }
    }
  }

  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let sum = M[r * (n + 1) + n];
    for (let c = r + 1; c < n; c++) {
      sum -= M[r * (n + 1) + c] * x[c];
    }
    x[r] = sum / M[r * (n + 1) + r];
  }
  return x;
}

/**
 * Compute 3×3 projective homography matrix mapping `fromQuad -> toQuad`.
 * Returns row-major 9-element Float64Array [h0,h1,h2, h3,h4,h5, h6,h7,1].
 */
export function solveHomography(
  fromQuad: QuadCorners,
  toQuad: QuadCorners,
): Float64Array | null {
  const A = new Float64Array(64);
  const b = new Float64Array(8);

  for (let i = 0; i < 4; i++) {
    const sx = fromQuad[i].x;
    const sy = fromQuad[i].y;
    const dx = toQuad[i].x;
    const dy = toQuad[i].y;

    const r0 = i * 2;
    A[r0 * 8 + 0] = sx;
    A[r0 * 8 + 1] = sy;
    A[r0 * 8 + 2] = 1;
    A[r0 * 8 + 3] = 0;
    A[r0 * 8 + 4] = 0;
    A[r0 * 8 + 5] = 0;
    A[r0 * 8 + 6] = -dx * sx;
    A[r0 * 8 + 7] = -dx * sy;
    b[r0] = dx;

    const r1 = r0 + 1;
    A[r1 * 8 + 0] = 0;
    A[r1 * 8 + 1] = 0;
    A[r1 * 8 + 2] = 0;
    A[r1 * 8 + 3] = sx;
    A[r1 * 8 + 4] = sy;
    A[r1 * 8 + 5] = 1;
    A[r1 * 8 + 6] = -dy * sx;
    A[r1 * 8 + 7] = -dy * sy;
    b[r1] = dy;
  }

  const h = solveLinear8x8(A, b);
  if (!h) return null;
  return new Float64Array([h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1.0]);
}

/** Perspective-warp an RGBA image onto `dstCorners` with premultiplied bilinear filtering. */
export function executeHomographyWarp(
  req: HomographyWarpRequest,
): HomographyWarpResult {
  const t0 = nowMs();
  const { source, dstWidth, dstHeight, dstCorners } = req;
  const sw = source.width;
  const sh = source.height;
  const sd = source.data;
  const out = new Uint8ClampedArray(dstWidth * dstHeight * 4);

  const srcQuad: QuadCorners = [
    { x: 0, y: 0 },
    { x: sw, y: 0 },
    { x: sw, y: sh },
    { x: 0, y: sh },
  ];

  // Solve inverse homography directly: dst -> src
  const invH = solveHomography(dstCorners, srcQuad);
  if (!invH) {
    return {
      warped: { width: dstWidth, height: dstHeight, data: out },
      elapsedMs: round3(nowMs() - t0),
    };
  }

  const h0 = invH[0], h1 = invH[1], h2 = invH[2];
  const h3 = invH[3], h4 = invH[4], h5 = invH[5];
  const h6 = invH[6], h7 = invH[7], h8 = invH[8];

  const minX = clamp(
    Math.floor(Math.min(dstCorners[0].x, dstCorners[1].x, dstCorners[2].x, dstCorners[3].x)),
    0,
    dstWidth - 1,
  );
  const maxX = clamp(
    Math.ceil(Math.max(dstCorners[0].x, dstCorners[1].x, dstCorners[2].x, dstCorners[3].x)),
    0,
    dstWidth - 1,
  );
  const minY = clamp(
    Math.floor(Math.min(dstCorners[0].y, dstCorners[1].y, dstCorners[2].y, dstCorners[3].y)),
    0,
    dstHeight - 1,
  );
  const maxY = clamp(
    Math.ceil(Math.max(dstCorners[0].y, dstCorners[1].y, dstCorners[2].y, dstCorners[3].y)),
    0,
    dstHeight - 1,
  );

  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5;
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      const denom = h6 * px + h7 * py + h8;
      if (Math.abs(denom) < 1e-9) continue;

      const u = (h0 * px + h1 * py + h2) / denom - 0.5;
      const v = (h3 * px + h4 * py + h5) / denom - 0.5;
      if (u < -0.5 || u > sw - 0.5 || v < -0.5 || v > sh - 0.5) continue;

      const x0 = Math.floor(u);
      const y0 = Math.floor(v);
      const wx = u - x0;
      const wy = v - y0;
      const wx0 = 1.0 - wx;
      const wy0 = 1.0 - wy;

      let pr = 0.0, pg = 0.0, pb = 0.0, pa = 0.0;

      const sample = (sx: number, sy: number, weight: number): void => {
        if (sx < 0 || sx >= sw || sy < 0 || sy >= sh) return;
        const si = (sy * sw + sx) << 2;
        const a = sd[si + 3] / 255.0;
        const wa = weight * a;
        pr += sd[si] * wa;
        pg += sd[si + 1] * wa;
        pb += sd[si + 2] * wa;
        pa += wa;
      };

      sample(x0, y0, wx0 * wy0);
      sample(x0 + 1, y0, wx * wy0);
      sample(x0, y0 + 1, wx0 * wy);
      sample(x0 + 1, y0 + 1, wx * wy);

      if (pa > 1e-5) {
        const invA = 1.0 / pa;
        const di = (y * dstWidth + x) << 2;
        out[di] = clamp(Math.round(pr * invA), 0, 255);
        out[di + 1] = clamp(Math.round(pg * invA), 0, 255);
        out[di + 2] = clamp(Math.round(pb * invA), 0, 255);
        out[di + 3] = clamp(Math.round(pa * 255.0), 0, 255);
      }
    }
  }

  return {
    warped: { width: dstWidth, height: dstHeight, data: out },
    elapsedMs: round3(nowMs() - t0),
  };
}

/* ============================================================================
 * 7. 2.5D Surface Normal & Depth Map Derivation (`DERIVE_PERCEPTION_MAPS`)
 * ============================================================================ */

/**
 * Derive tangent-space RGB normal map and smooth grayscale depth map from an RGBA image.
 * Combines macro Chebyshev foreground dome curvature + micro Sobel facet gradients
 * for realistic client-side 2.5D GPU Relighting (softbox / black card / rim / bokeh).
 */
export function executeDerivePerceptionMaps(
  req: PerceptionDeriveRequest,
): PerceptionDeriveResult {
  const t0 = nowMs();
  const { source } = req;
  const width = source.width;
  const height = source.height;
  const count = width * height;
  const sd = source.data;
  const strength = clamp(req.strength ?? 1.0, 0.1, 4.0);

  const luma = new Float32Array(count);
  const fg = new Uint8Array(count);
  let fgCount = 0;

  for (let i = 0, p = 0; i < count; i++, p += 4) {
    const a = sd[p + 3] / 255.0;
    luma[i] = ((0.2126 * sd[p] + 0.7152 * sd[p + 1] + 0.0722 * sd[p + 2]) / 255.0) * a;
    if (sd[p + 3] >= 32) {
      fg[i] = 1;
      fgCount++;
    }
  }

  // Smooth luminance for stable facet gradients & macro relief
  const lumaFine = gaussianBlur1Channel(luma, width, height, 1.0);
  const lumaCoarse = gaussianBlur1Channel(luma, width, height, Math.max(2.5, Math.min(width, height) * 0.015));

  // Build macro 3D dome heightfield from foreground distance transform (if cutout)
  const hasTransparency = fgCount > 0 && fgCount < count * 0.96;
  const dome = new Float32Array(count);
  if (hasTransparency) {
    const dist = computeChebyshevInteriorDistance(fg, width, height, false);
    let maxD = 1;
    for (let i = 0; i < count; i++) {
      if (dist[i] > maxD) maxD = dist[i];
    }
    const normCap = Math.max(8.0, Math.min(maxD, Math.min(width, height) * 0.14));
    for (let i = 0; i < count; i++) {
      const t = Math.min(1.0, dist[i] / normCap);
      // Smooth spherical cap profile: sqrt(1 - (1 - t)^2)
      dome[i] = fg[i] ? Math.sqrt(Math.max(0.0, 1.0 - (1.0 - t) * (1.0 - t))) : 0.0;
    }
  } else {
    // Full-frame scene fallback: center-weighted low-frequency luminance relief
    const invW = 2.0 / Math.max(1, width);
    const invH = 2.0 / Math.max(1, height);
    for (let y = 0; y < height; y++) {
      const ny = y * invH - 1.0;
      for (let x = 0; x < width; x++) {
        const nx = x * invW - 1.0;
        const radial = Math.max(0.0, 1.0 - 0.35 * (nx * nx + ny * ny));
        const idx = y * width + x;
        dome[idx] = clamp(0.45 * radial + 0.55 * lumaCoarse[idx], 0.0, 1.0);
      }
    }
  }

  const smoothDome = gaussianBlur1Channel(dome, width, height, 2.2);

  // Combine micro facet detail + macro dome into composite heightfield
  const heightField = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    heightField[i] = hasTransparency
      ? smoothDome[i] * 0.62 + lumaFine[i] * 0.38
      : lumaCoarse[i] * 0.45 + lumaFine[i] * 0.55;
  }

  const normalData = new Uint8ClampedArray(count * 4);
  const depthData = new Uint8ClampedArray(count * 4);
  const maxX = width - 1;
  const maxY = height - 1;
  const gradScale = 2.6 * strength;

  for (let y = 0; y < height; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y < maxY ? y + 1 : maxY;
    const rowM = ym * width;
    const row0 = y * width;
    const rowP = yp * width;

    for (let x = 0; x < width; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x < maxX ? x + 1 : maxX;
      const idx = row0 + x;
      const p = idx << 2;

      const tl = heightField[rowM + xm];
      const tc = heightField[rowM + x];
      const tr = heightField[rowM + xp];
      const ml = heightField[row0 + xm];
      const mr = heightField[row0 + xp];
      const bl = heightField[rowP + xm];
      const bc = heightField[rowP + x];
      const br = heightField[rowP + xp];

      const gx = (tr + 2.0 * mr + br - (tl + 2.0 * ml + bl)) * 0.25;
      const gy = (bl + 2.0 * bc + br - (tl + 2.0 * tc + tr)) * 0.25;

      const alphaFactor = sd[p + 3] / 255.0;
      const dx = -gx * gradScale * alphaFactor;
      const dy = -gy * gradScale * alphaFactor;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);

      const nx = dx * invLen;
      const ny = dy * invLen;
      const nz = dz * invLen;

      normalData[p] = clamp(Math.round((nx * 0.5 + 0.5) * 255.0), 0, 255);
      normalData[p + 1] = clamp(Math.round((-ny * 0.5 + 0.5) * 255.0), 0, 255);
      normalData[p + 2] = clamp(Math.round((nz * 0.5 + 0.5) * 255.0), 0, 255);
      normalData[p + 3] = 255;

      const depthNorm = hasTransparency
        ? clamp(alphaFactor * (0.32 + 0.68 * heightField[idx]), 0.0, 1.0)
        : clamp(0.15 + 0.85 * heightField[idx], 0.0, 1.0);
      const dByte = Math.round(depthNorm * 255.0);
      depthData[p] = dByte;
      depthData[p + 1] = dByte;
      depthData[p + 2] = dByte;
      depthData[p + 3] = 255;
    }
  }

  return {
    normalMap: { width, height, data: normalData },
    depthMap: { width, height, data: depthData },
    elapsedMs: round3(nowMs() - t0),
  };
}

/* ============================================================================
 * 8. Local Jewelry Studio Cutout & Edge Halo Decontamination (`REFINE_MATTE`)
 * ============================================================================ */

interface BorderBackgroundEstimate {
  bgR: number;
  bgG: number;
  bgB: number;
  bgL: number;
  bgA: number;
  bgB_lab: number;
  transparentRatio: number;
  detectedMode: 'white_studio' | 'black_velvet' | 'alpha_only' | 'uniform_chroma';
}

function estimateBorderBackground(source: RgbaBufferPayload): BorderBackgroundEstimate {
  const { width, height, data } = source;
  const samplesR: number[] = [];
  const samplesG: number[] = [];
  const samplesB: number[] = [];
  let totalBorder = 0;
  let transparentCount = 0;

  const step = Math.max(1, Math.floor(Math.max(width, height) / 128));
  const visit = (x: number, y: number): void => {
    const p = (y * width + x) << 2;
    totalBorder++;
    if (data[p + 3] < 32) {
      transparentCount++;
    } else {
      samplesR.push(data[p]);
      samplesG.push(data[p + 1]);
      samplesB.push(data[p + 2]);
    }
  };

  for (let x = 0; x < width; x += step) {
    visit(x, 0);
    if (height > 1) visit(x, height - 1);
  }
  for (let y = step; y < height - 1; y += step) {
    visit(0, y);
    if (width > 1) visit(width - 1, y);
  }

  const transparentRatio = totalBorder > 0 ? transparentCount / totalBorder : 0;
  if (transparentRatio > 0.35 || samplesR.length === 0) {
    return {
      bgR: 0,
      bgG: 0,
      bgB: 0,
      bgL: 0,
      bgA: 0,
      bgB_lab: 0,
      transparentRatio,
      detectedMode: 'alpha_only',
    };
  }

  samplesR.sort((a, b) => a - b);
  samplesG.sort((a, b) => a - b);
  samplesB.sort((a, b) => a - b);
  const mid = samplesR.length >>> 1;
  const bgR = samplesR[mid];
  const bgG = samplesG[mid];
  const bgB = samplesB[mid];
  const [bgL, bgA, bgB_lab] = srgbToLab(bgR, bgG, bgB);

  let detectedMode: BorderBackgroundEstimate['detectedMode'] = 'uniform_chroma';
  if (bgL >= 82.0 && Math.hypot(bgA, bgB_lab) < 12.0) {
    detectedMode = 'white_studio';
  } else if (bgL <= 24.0 && Math.hypot(bgA, bgB_lab) < 14.0) {
    detectedMode = 'black_velvet';
  }

  return { bgR, bgG, bgB, bgL, bgA, bgB_lab, transparentRatio, detectedMode };
}

/**
 * Local zero-API jewelry cutout + sparse alpha cleanup + edge halo decontamination.
 * Uses border-seeded BFS flood-fill in CIELAB so interior white diamond sparkles and
 * dark metallic reflections are NEVER punched through!
 */
export function executeRefineMatte(req: RefineMatteRequest): RefineMatteResult {
  const t0 = nowMs();
  const { source, bgMode } = req;
  const width = source.width;
  const height = source.height;
  const count = width * height;
  const sd = source.data;
  const featherPx = Math.max(0, req.featherPx ?? 1.2);
  const decontaminateHalo = req.decontaminateHalo !== false;

  const border = estimateBorderBackground(source);
  const effectiveMode = bgMode === 'auto' ? border.detectedMode : bgMode;

  let alphaF = new Float32Array(count);

  if (effectiveMode === 'alpha_only') {
    for (let i = 0, p = 3; i < count; i++, p += 4) {
      const a = sd[p];
      alphaF[i] = a < 16 ? 0.0 : a / 255.0;
    }
  } else {
    // Target studio backdrop color in sRGB & CIELAB
    let bgR = border.bgR;
    let bgG = border.bgG;
    let bgB = border.bgB;
    if (effectiveMode === 'white_studio' && border.bgL < 75) {
      bgR = 248;
      bgG = 248;
      bgB = 248;
    } else if (effectiveMode === 'black_velvet' && border.bgL > 35) {
      bgR = 14;
      bgG = 15;
      bgB = 20;
    }
    const [bgL, bgA, bgB_lab] = srgbToLab(bgR, bgG, bgB);
    const lab = rgbaToLabPlanes(sd);

    // Threshold in perceptual Lab Euclidean distance (default calibrated for jewelry studio sweeps)
    const hardThresh = clamp(
      req.threshold ?? (effectiveMode === 'white_studio' ? 14.0 : 18.0),
      3.0,
      55.0,
    );
    const softBand = Math.max(6.0, hardThresh * 0.65);

    const distToBg = new Float32Array(count);
    for (let i = 0, p = 3; i < count; i++, p += 4) {
      if (sd[p] < 16) {
        distToBg[i] = 0.0;
        continue;
      }
      const dL = lab.L[i] - bgL;
      const da = lab.a[i] - bgA;
      const db = lab.b[i] - bgB_lab;
      // Weight chroma higher than luminance so subtle white-gold/silver highlights separate cleanly
      distToBg[i] = Math.sqrt(dL * dL * 0.85 + (da * da + db * db) * 1.45);
    }

    // Border-seeded BFS flood-fill identifies ONLY background connected to frame boundary
    // so bright white diamonds / dark metal reflections inside the ring remain 100% solid!
    const isBg = new Uint8Array(count);
    const queue = new Int32Array(count);
    let qHead = 0;
    let qTail = 0;

    const tryEnqueue = (idx: number): void => {
      if (isBg[idx] === 1) return;
      if (distToBg[idx] <= hardThresh) {
        isBg[idx] = 1;
        queue[qTail++] = idx;
      }
    };

    for (let x = 0; x < width; x++) {
      tryEnqueue(x);
      if (height > 1) tryEnqueue((height - 1) * width + x);
    }
    for (let y = 1; y < height - 1; y++) {
      tryEnqueue(y * width);
      if (width > 1) tryEnqueue(y * width + (width - 1));
    }

    while (qHead < qTail) {
      const idx = queue[qHead++];
      const x = idx % width;
      const y = (idx - x) / width;

      if (x > 0) tryEnqueue(idx - 1);
      if (x + 1 < width) tryEnqueue(idx + 1);
      if (y > 0) tryEnqueue(idx - width);
      if (y + 1 < height) tryEnqueue(idx + width);
    }

    // Softly ramp transition band right along the flood-filled background boundary
    for (let i = 0; i < count; i++) {
      if (isBg[i] === 1) {
        alphaF[i] = 0.0;
      } else {
        // Check 4-neighborhood for background contact to build anti-aliased edge ramp
        const x = i % width;
        const y = (i - x) / width;
        const touchesBg =
          (x > 0 && isBg[i - 1] === 1) ||
          (x + 1 < width && isBg[i + 1] === 1) ||
          (y > 0 && isBg[i - width] === 1) ||
          (y + 1 < height && isBg[i + width] === 1);

        if (touchesBg && distToBg[i] < hardThresh + softBand) {
          const ramp = clamp((distToBg[i] - hardThresh) / softBand, 0.0, 1.0);
          alphaF[i] = ramp * (sd[(i << 2) + 3] / 255.0);
        } else {
          alphaF[i] = sd[(i << 2) + 3] / 255.0;
        }
      }
    }
  }

  // Optional gentle edge feathering
  if (featherPx > 0.1) {
    const blurred = gaussianBlur1Channel(alphaF, width, height, featherPx * 0.45);
    for (let i = 0; i < count; i++) {
      // Only soften edge band; keep solid interior opaque and zero exterior clean
      if (alphaF[i] > 0.02 && alphaF[i] < 0.99) {
        alphaF[i] = blurred[i];
      } else if (alphaF[i] === 0.0 && blurred[i] < 0.15) {
        alphaF[i] = 0.0;
      } else if (alphaF[i] >= 0.99 && blurred[i] > 0.85) {
        alphaF[i] = 1.0;
      } else {
        alphaF[i] = alphaF[i] * 0.6 + blurred[i] * 0.4;
      }
    }
  }

  const cutoutData = new Uint8ClampedArray(count * 4);
  const maskData = new Uint8ClampedArray(count * 4);
  let fgPixels = 0;

  // First pass: apply sparse alpha < 16 cleanup & populate mask
  const alphaU8 = new Uint8Array(count);
  for (let i = 0, p = 0; i < count; i++, p += 4) {
    let aByte = clamp(Math.round(alphaF[i] * 255.0), 0, 255);
    if (aByte < 16) aByte = 0;
    alphaU8[i] = aByte;
    if (aByte >= 128) fgPixels++;

    maskData[p] = aByte;
    maskData[p + 1] = aByte;
    maskData[p + 2] = aByte;
    maskData[p + 3] = 255;

    if (aByte === 0) {
      cutoutData[p] = 0;
      cutoutData[p + 1] = 0;
      cutoutData[p + 2] = 0;
      cutoutData[p + 3] = 0;
    } else {
      cutoutData[p] = sd[p];
      cutoutData[p + 1] = sd[p + 1];
      cutoutData[p + 2] = sd[p + 2];
      cutoutData[p + 3] = aByte;
    }
  }

  // Second pass: Edge Halo Color Decontamination on semi-transparent boundary pixels
  if (decontaminateHalo) {
    const bgR = border.bgR;
    const bgG = border.bgG;
    const bgB = border.bgB;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        const aByte = alphaU8[idx];
        if (aByte === 0 || aByte >= 242) continue;

        const p = idx << 2;
        const a = aByte / 255.0;

        // Estimate local interior true foreground color from nearby opaque subject pixels
        let sumR = 0.0, sumG = 0.0, sumB = 0.0, sumW = 0.0;
        const rMin = Math.max(0, y - 2);
        const rMax = Math.min(height - 1, y + 2);
        const cMin = Math.max(0, x - 2);
        const cMax = Math.min(width - 1, x + 2);
        for (let ny = rMin; ny <= rMax; ny++) {
          const row = ny * width;
          for (let nx = cMin; nx <= cMax; nx++) {
            const ni = row + nx;
            const na = alphaU8[ni];
            if (na >= 235) {
              const np = ni << 2;
              sumR += sd[np];
              sumG += sd[np + 1];
              sumB += sd[np + 2];
              sumW += 1.0;
            }
          }
        }

        if (sumW > 0.0) {
          const fgR = sumR / sumW;
          const fgG = sumG / sumW;
          const fgB = sumB / sumW;
          // Blend analytic un-premultiplication with interior foreground estimate
          const denom = Math.max(a, 0.2);
          const unmixR = clamp((sd[p] - (1.0 - a) * bgR) / denom, 0, 255);
          const unmixG = clamp((sd[p + 1] - (1.0 - a) * bgG) / denom, 0, 255);
          const unmixB = clamp((sd[p + 2] - (1.0 - a) * bgB) / denom, 0, 255);
          const wInterior = 1.0 - a;
          cutoutData[p] = clamp(Math.round(unmixR * (1.0 - wInterior) + fgR * wInterior), 0, 255);
          cutoutData[p + 1] = clamp(Math.round(unmixG * (1.0 - wInterior) + fgG * wInterior), 0, 255);
          cutoutData[p + 2] = clamp(Math.round(unmixB * (1.0 - wInterior) + fgB * wInterior), 0, 255);
        } else if (effectiveMode !== 'alpha_only') {
          const denom = Math.max(a, 0.25);
          cutoutData[p] = clamp(Math.round((sd[p] - (1.0 - a) * bgR) / denom), 0, 255);
          cutoutData[p + 1] = clamp(Math.round((sd[p + 1] - (1.0 - a) * bgG) / denom), 0, 255);
          cutoutData[p + 2] = clamp(Math.round((sd[p + 2] - (1.0 - a) * bgB) / denom), 0, 255);
        }
      }
    }
  }

  return {
    cutout: { width, height, data: cutoutData },
    alphaMask: { width, height, data: maskData },
    foregroundCoverage: count > 0 ? round3(fgPixels / count) : 0,
    elapsedMs: round3(nowMs() - t0),
  };
}

/* ============================================================================
 * 9. Sobel-Edge 2D FFT Phase Correlation Registration & Sub-Pixel Shift
 * ============================================================================ */

function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

/** In-place iterative Radix-2 Cooley-Tukey 1D FFT (inverse=false => -2πi, inverse=true => +2πi / N). */
function fft1D(re: Float64Array, im: Float64Array, inverse: boolean): void {
  const n = re.length;
  // Bit-reversal permutation
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >>> 1;
    for (; j & bit; bit >>>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  const sign = inverse ? 1.0 : -1.0;
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >>> 1;
    const ang = (sign * 2.0 * Math.PI) / len;
    const wLenRe = Math.cos(ang);
    const wLenIm = Math.sin(ang);

    for (let i = 0; i < n; i += len) {
      let wRe = 1.0;
      let wIm = 0.0;
      for (let j = 0; j < half; j++) {
        const uIdx = i + j;
        const vIdx = uIdx + half;
        const vr = re[vIdx] * wRe - im[vIdx] * wIm;
        const vi = re[vIdx] * wIm + im[vIdx] * wRe;

        re[vIdx] = re[uIdx] - vr;
        im[vIdx] = im[uIdx] - vi;
        re[uIdx] += vr;
        im[uIdx] += vi;

        const nextRe = wRe * wLenRe - wIm * wLenIm;
        wIm = wRe * wLenIm + wIm * wLenRe;
        wRe = nextRe;
      }
    }
  }

  if (inverse) {
    const invN = 1.0 / n;
    for (let i = 0; i < n; i++) {
      re[i] *= invN;
      im[i] *= invN;
    }
  }
}

/** In-place 2D Radix-2 FFT on (rows × cols) power-of-2 complex arrays. */
function fft2D(
  re: Float64Array,
  im: Float64Array,
  rows: number,
  cols: number,
  inverse: boolean,
): void {
  const rowRe = new Float64Array(cols);
  const rowIm = new Float64Array(cols);
  for (let y = 0; y < rows; y++) {
    const off = y * cols;
    for (let x = 0; x < cols; x++) {
      rowRe[x] = re[off + x];
      rowIm[x] = im[off + x];
    }
    fft1D(rowRe, rowIm, inverse);
    for (let x = 0; x < cols; x++) {
      re[off + x] = rowRe[x];
      im[off + x] = rowIm[x];
    }
  }

  const colRe = new Float64Array(rows);
  const colIm = new Float64Array(rows);
  for (let x = 0; x < cols; x++) {
    for (let y = 0; y < rows; y++) {
      const idx = y * cols + x;
      colRe[y] = re[idx];
      colIm[y] = im[idx];
    }
    fft1D(colRe, colIm, inverse);
    for (let y = 0; y < rows; y++) {
      const idx = y * cols + x;
      re[idx] = colRe[y];
      im[idx] = colIm[y];
    }
  }
}

function computeSobelMagnitude(gray: Float64Array, width: number, height: number): Float64Array {
  const mag = new Float64Array(width * height);
  const maxX = width - 1;
  const maxY = height - 1;

  for (let y = 0; y < height; y++) {
    const ym = y > 0 ? y - 1 : 0;
    const yp = y < maxY ? y + 1 : maxY;
    const rM = ym * width;
    const r0 = y * width;
    const rP = yp * width;

    for (let x = 0; x < width; x++) {
      const xm = x > 0 ? x - 1 : 0;
      const xp = x < maxX ? x + 1 : maxX;

      const gx =
        gray[rM + xp] + 2.0 * gray[r0 + xp] + gray[rP + xp] -
        (gray[rM + xm] + 2.0 * gray[r0 + xm] + gray[rP + xm]);
      const gy =
        gray[rP + xm] + 2.0 * gray[rP + x] + gray[rP + xp] -
        (gray[rM + xm] + 2.0 * gray[rM + x] + gray[rM + xp]);

      mag[r0 + x] = Math.hypot(gx, gy);
    }
  }
  return mag;
}

export interface LayerDriftEstimate {
  /** Sub-pixel horizontal correction shift to move drifted layer back onto reference. */
  dx: number;
  /** Sub-pixel vertical correction shift to move drifted layer back onto reference. */
  dy: number;
  /** Normalized phase-correlation peak confidence in [0, 1]. */
  confidence: number;
}

/**
 * Estimate sub-pixel `(dx, dy)` correction shift to align a drifted RGBA layer back
 * onto `reference`. Uses Sobel edge-magnitude 2D FFT phase correlation WITHOUT masking
 * `reference` by the drifted alpha (avoiding false zero-shift mask boundary peaks).
 */
export function estimateLayerDrift(
  reference: RgbaBufferPayload,
  layer: RgbaBufferPayload,
  maxWorkingSide = 512,
): LayerDriftEstimate {
  const alignedLayer =
    layer.width === reference.width && layer.height === reference.height
      ? layer
      : resizeRgbaBilinear(layer, reference.width, reference.height);

  const origW = reference.width;
  const origH = reference.height;
  const maxDim = Math.max(origW, origH);
  const scale = maxDim > maxWorkingSide ? maxWorkingSide / maxDim : 1.0;
  const workW = Math.max(16, Math.round(origW * scale));
  const workH = Math.max(16, Math.round(origH * scale));

  const refWork = scale < 1.0 ? resizeRgbaBilinear(reference, workW, workH) : reference;
  const layWork = scale < 1.0 ? resizeRgbaBilinear(alignedLayer, workW, workH) : alignedLayer;

  const count = workW * workH;
  const refGray = new Float64Array(count);
  const layGray = new Float64Array(count);

  // IMPORTANT: Do NOT multiply reference by layer alpha!
  // Only premultiply each buffer by its OWN alpha so invisible RGB garbage in
  // transparent cutout regions of `reference` does not create spurious Sobel edges.
  for (let i = 0, p = 0; i < count; i++, p += 4) {
    const refAlpha = refWork.data[p + 3] / 255.0;
    refGray[i] =
      ((refWork.data[p] + refWork.data[p + 1] + refWork.data[p + 2]) / 3.0) * refAlpha;
    const layAlpha = layWork.data[p + 3] / 255.0;
    layGray[i] =
      ((layWork.data[p] + layWork.data[p + 1] + layWork.data[p + 2]) / 3.0) * layAlpha;
  }

  const refEdge = computeSobelMagnitude(refGray, workW, workH);
  const layEdge = computeSobelMagnitude(layGray, workW, workH);

  let meanRef = 0.0;
  let meanLay = 0.0;
  for (let i = 0; i < count; i++) {
    meanRef += refEdge[i];
    meanLay += layEdge[i];
  }
  meanRef /= count;
  meanLay /= count;

  const fftW = nextPow2(workW);
  const fftH = nextPow2(workH);
  const fftSize = fftW * fftH;

  const refRe = new Float64Array(fftSize);
  const refIm = new Float64Array(fftSize);
  const layRe = new Float64Array(fftSize);
  const layIm = new Float64Array(fftSize);

  const hannX = new Float64Array(workW);
  const hannY = new Float64Array(workH);
  for (let x = 0; x < workW; x++) {
    hannX[x] = workW > 1 ? 0.5 * (1.0 - Math.cos((2.0 * Math.PI * x) / (workW - 1))) : 1.0;
  }
  for (let y = 0; y < workH; y++) {
    hannY[y] = workH > 1 ? 0.5 * (1.0 - Math.cos((2.0 * Math.PI * y) / (workH - 1))) : 1.0;
  }

  for (let y = 0; y < workH; y++) {
    const wy = hannY[y];
    const srcRow = y * workW;
    const dstRow = y * fftW;
    for (let x = 0; x < workW; x++) {
      const w = wy * hannX[x];
      refRe[dstRow + x] = (refEdge[srcRow + x] - meanRef) * w;
      layRe[dstRow + x] = (layEdge[srcRow + x] - meanLay) * w;
    }
  }

  fft2D(refRe, refIm, fftH, fftW, false);
  fft2D(layRe, layIm, fftH, fftW, false);

  // Normalized cross-power spectrum: F_ref * conj(F_lay) / |F_ref * conj(F_lay)|
  const cpRe = new Float64Array(fftSize);
  const cpIm = new Float64Array(fftSize);
  for (let i = 0; i < fftSize; i++) {
    const rr = refRe[i];
    const ri = refIm[i];
    const lr = layRe[i];
    const li = layIm[i];
    const pr = rr * lr + ri * li;
    const pi = ri * lr - rr * li;
    const mag = Math.hypot(pr, pi);
    if (mag > 1e-12) {
      cpRe[i] = pr / mag;
      cpIm[i] = pi / mag;
    }
  }

  fft2D(cpRe, cpIm, fftH, fftW, true);

  let peakVal = -Infinity;
  let peakX = 0;
  let peakY = 0;
  for (let y = 0; y < fftH; y++) {
    const row = y * fftW;
    for (let x = 0; x < fftW; x++) {
      const v = cpRe[row + x];
      if (v > peakVal) {
        peakVal = v;
        peakX = x;
        peakY = y;
      }
    }
  }

  // Parabolic 1D sub-pixel refinement along X and Y around circular peak
  const xm = (peakX - 1 + fftW) % fftW;
  const xp = (peakX + 1) % fftW;
  const ym = (peakY - 1 + fftH) % fftH;
  const yp = (peakY + 1) % fftH;

  const vxL = cpRe[peakY * fftW + xm];
  const vxR = cpRe[peakY * fftW + xp];
  const denomX = 2.0 * (vxL - 2.0 * peakVal + vxR);
  const subX = Math.abs(denomX) > 1e-9 ? clamp((vxL - vxR) / denomX, -0.5, 0.5) : 0.0;

  const vyU = cpRe[ym * fftW + peakX];
  const vyD = cpRe[yp * fftW + peakX];
  const denomY = 2.0 * (vyU - 2.0 * peakVal + vyD);
  const subY = Math.abs(denomY) > 1e-9 ? clamp((vyU - vyD) / denomY, -0.5, 0.5) : 0.0;

  const signedX = (peakX <= fftW / 2 ? peakX : peakX - fftW) + subX;
  const signedY = (peakY <= fftH / 2 ? peakY : peakY - fftH) + subY;

  return {
    dx: round3(signedX / scale),
    dy: round3(signedY / scale),
    confidence: round3(clamp(peakVal, 0.0, 1.0)),
  };
}

/** Sub-pixel bilinear translation of an RGBA buffer by `(dx, dy)` with transparent border. */
export function shiftImageData(
  source: RgbaBufferPayload,
  dx: number,
  dy: number,
): RgbaBufferPayload {
  const { width, height, data } = source;
  const out = new Uint8ClampedArray(width * height * 4);

  for (let y = 0; y < height; y++) {
    const sy = y - dy;
    const y0 = Math.floor(sy);
    const y1 = y0 + 1;
    const wy = sy - y0;
    const wy0 = 1.0 - wy;

    for (let x = 0; x < width; x++) {
      const sx = x - dx;
      const x0 = Math.floor(sx);
      const x1 = x0 + 1;
      const wx = sx - x0;
      const wx0 = 1.0 - wx;

      let r = 0.0, g = 0.0, b = 0.0, a = 0.0;
      const acc = (ix: number, iy: number, w: number): void => {
        if (ix < 0 || ix >= width || iy < 0 || iy >= height) return;
        const si = (iy * width + ix) << 2;
        r += data[si] * w;
        g += data[si + 1] * w;
        b += data[si + 2] * w;
        a += data[si + 3] * w;
      };

      acc(x0, y0, wx0 * wy0);
      acc(x1, y0, wx * wy0);
      acc(x0, y1, wx0 * wy);
      acc(x1, y1, wx * wy);

      const di = (y * width + x) << 2;
      out[di] = clamp(Math.round(r), 0, 255);
      out[di + 1] = clamp(Math.round(g), 0, 255);
      out[di + 2] = clamp(Math.round(b), 0, 255);
      out[di + 3] = clamp(Math.round(a), 0, 255);
    }
  }

  return { width, height, data: out };
}

/* ============================================================================
 * 10. Physical-Scale Millimeter ROI & Raised-Cosine Feather Stitch
 * ============================================================================ */

export interface PhysicalRoiParams {
  canvasWidth: number;
  canvasHeight: number;
  anchorX: number;
  anchorY: number;
  jewelryMm: number;
  bodyRefMm: number;
  bodyRefPx: number;
  roiSize?: number;
}

export interface PhysicalRoiResult {
  pxPerMm: number;
  expectedJewelryPx: number;
  roiBox: RoiBox;
}

/**
 * Compute physical-scale jewelry pixel width and clamped square wearing ROI box
 * per frozen Architecture Contract §2.3:
 *   pxPerMm = bodyRefPx / max(0.1, bodyRefMm)
 *   expectedJewelryPx = jewelryMm * pxPerMm
 */
export function computePhysicalRoi(params: PhysicalRoiParams): PhysicalRoiResult {
  const pxPerMm = params.bodyRefPx / Math.max(0.1, params.bodyRefMm);
  const expectedJewelryPx = Math.max(16, Math.round(params.jewelryMm * pxPerMm));

  const side = Math.min(params.roiSize ?? 1024, params.canvasWidth, params.canvasHeight);
  const half = Math.floor(side / 2);
  const x = clamp(Math.round(params.anchorX - half), 0, Math.max(0, params.canvasWidth - side));
  const y = clamp(Math.round(params.anchorY - half), 0, Math.max(0, params.canvasHeight - side));

  return {
    pxPerMm: round3(pxPerMm),
    expectedJewelryPx,
    roiBox: {
      x,
      y,
      width: side,
      height: side,
      jewelryMm: params.jewelryMm,
      bodyRefMm: params.bodyRefMm,
      bodyRefPx: params.bodyRefPx,
    },
  };
}

/**
 * Seamlessly blend an edited ROI back into a full-resolution canvas using a
 * separable 2D raised-cosine border feather ramp (`0.5 * (1 - cos(π·t))`).
 */
export function featherStitchRoi(
  fullCanvas: RgbaBufferPayload,
  editedRoi: RgbaBufferPayload,
  roiRect: Pick<RoiBox, 'x' | 'y' | 'width' | 'height'>,
  featherPx = 32,
): RgbaBufferPayload {
  const fw = fullCanvas.width;
  const fh = fullCanvas.height;
  const out = new Uint8ClampedArray(fullCanvas.data);

  const left = clamp(Math.round(roiRect.x), 0, fw - 1);
  const top = clamp(Math.round(roiRect.y), 0, fh - 1);
  const rw = clamp(Math.round(roiRect.width), 1, fw - left);
  const rh = clamp(Math.round(roiRect.height), 1, fh - top);

  const roiAligned =
    editedRoi.width === rw && editedRoi.height === rh
      ? editedRoi
      : resizeRgbaBilinear(editedRoi, rw, rh);

  const f = Math.max(0, Math.min(Math.round(featherPx), Math.floor(rw / 4), Math.floor(rh / 4)));
  const wx = new Float32Array(rw).fill(1.0);
  const wy = new Float32Array(rh).fill(1.0);

  if (f > 0) {
    const denom = Math.max(1, f - 1);
    for (let i = 0; i < f; i++) {
      const ramp = 0.5 * (1.0 - Math.cos((Math.PI * i) / denom));
      wx[i] = ramp;
      wx[rw - 1 - i] = ramp;
      wy[i] = ramp;
      wy[rh - 1 - i] = ramp;
    }
  }

  const rd = roiAligned.data;
  for (let y = 0; y < rh; y++) {
    const rowWeight = wy[y];
    const dstRow = (top + y) * fw + left;
    const srcRow = y * rw;
    for (let x = 0; x < rw; x++) {
      const w = rowWeight * wx[x];
      const invW = 1.0 - w;
      const di = (dstRow + x) << 2;
      const si = (srcRow + x) << 2;

      out[di] = clamp(Math.round(out[di] * invW + rd[si] * w), 0, 255);
      out[di + 1] = clamp(Math.round(out[di + 1] * invW + rd[si + 1] * w), 0, 255);
      out[di + 2] = clamp(Math.round(out[di + 2] * invW + rd[si + 2] * w), 0, 255);
      out[di + 3] = clamp(Math.round(out[di + 3] * invW + rd[si + 3] * w), 0, 255);
    }
  }

  return { width: fw, height: fh, data: out };
}
