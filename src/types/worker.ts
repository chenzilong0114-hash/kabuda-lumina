/**
 * Lumina Jewelry Studio (Route B) — Precision Web Worker Protocol Contracts
 * Shared between `precisionClient` (main thread) and `precision.worker.ts` (worker thread).
 */

import type { ColorGuardMetrics, TriZoneConfig } from './document';

export interface RgbaBufferPayload {
  width: number;
  height: number;
  /** RGBA8888 Uint8ClampedArray backed by transferable ArrayBuffer. */
  data: Uint8ClampedArray;
}

export interface Point2D {
  x: number;
  y: number;
}

export type QuadCorners = [Point2D, Point2D, Point2D, Point2D];

export interface TriZoneLockRequest {
  /** Pristine jewelry RGB/RGBA bitmap aligned to document/ROI coordinates. */
  pristine: RgbaBufferPayload;
  /** Raw AI-generated output bitmap of matching dimensions. */
  candidate: RgbaBufferPayload;
  /** Optional explicit alpha matte (uses pristine alpha channel if omitted). */
  alphaMask?: RgbaBufferPayload;
  config: TriZoneConfig;
}

export interface TriZoneLockResult {
  locked: RgbaBufferPayload;
  metrics: ColorGuardMetrics;
  elapsedMs: number;
}

export interface ColorGuardAuditRequest {
  pristine: RgbaBufferPayload;
  rawCandidate: RgbaBufferPayload;
  lockedCandidate?: RgbaBufferPayload;
  alphaMask?: RgbaBufferPayload;
  edgeAbsorptionPx?: number;
}

export interface ColorGuardAuditResult {
  metrics: ColorGuardMetrics;
  elapsedMs: number;
}

export interface HomographyWarpRequest {
  source: RgbaBufferPayload;
  dstWidth: number;
  dstHeight: number;
  /** Destination corners [topLeft, topRight, bottomRight, bottomLeft] in dst pixel space. */
  dstCorners: QuadCorners;
}

export interface HomographyWarpResult {
  warped: RgbaBufferPayload;
  elapsedMs: number;
}

export interface PerceptionDeriveRequest {
  source: RgbaBufferPayload;
  strength?: number;
}

export interface PerceptionDeriveResult {
  normalMap: RgbaBufferPayload;
  depthMap: RgbaBufferPayload;
  elapsedMs: number;
}

export interface RefineMatteRequest {
  source: RgbaBufferPayload;
  /** Background key mode for local jewelry studio cutout. */
  bgMode: 'auto' | 'white_studio' | 'black_velvet' | 'alpha_only';
  threshold?: number;
  featherPx?: number;
  decontaminateHalo?: boolean;
}

export interface RefineMatteResult {
  cutout: RgbaBufferPayload;
  alphaMask: RgbaBufferPayload;
  foregroundCoverage: number;
  elapsedMs: number;
}

export type PrecisionWorkerRequest =
  | { id: string; op: 'APPLY_TRIZONE_LOCK'; payload: TriZoneLockRequest }
  | { id: string; op: 'COMPUTE_COLOR_GUARD'; payload: ColorGuardAuditRequest }
  | { id: string; op: 'WARP_HOMOGRAPHY'; payload: HomographyWarpRequest }
  | { id: string; op: 'DERIVE_PERCEPTION_MAPS'; payload: PerceptionDeriveRequest }
  | { id: string; op: 'REFINE_MATTE'; payload: RefineMatteRequest };

export type PrecisionWorkerResponse =
  | { id: string; ok: true; op: 'APPLY_TRIZONE_LOCK'; result: TriZoneLockResult }
  | { id: string; ok: true; op: 'COMPUTE_COLOR_GUARD'; result: ColorGuardAuditResult }
  | { id: string; ok: true; op: 'WARP_HOMOGRAPHY'; result: HomographyWarpResult }
  | { id: string; ok: true; op: 'DERIVE_PERCEPTION_MAPS'; result: PerceptionDeriveResult }
  | { id: string; ok: true; op: 'REFINE_MATTE'; result: RefineMatteResult }
  | { id: string; ok: false; op: PrecisionWorkerRequest['op']; error: string };
