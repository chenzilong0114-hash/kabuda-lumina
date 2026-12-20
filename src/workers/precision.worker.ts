/**
 * Lumina Jewelry Studio (Route B) — Precision Color Science Dedicated Web Worker
 *
 * Implements all 5 RPC operations from `src/types/worker.ts` with zero-copy
 * Transferable ArrayBuffer transport for 2K/4K jewelry canvases.
 *
 * Uses a minimal local worker global scope declaration so `tsc --noEmit` compiles
 * cleanly alongside DOM lib without conflicting global `self` typings.
 */

import type {
  PrecisionWorkerRequest,
  PrecisionWorkerResponse,
  RgbaBufferPayload,
} from '../types/worker';
import {
  applyFrequencySeparationAndLabLock,
  executeColorGuardAudit,
  executeDerivePerceptionMaps,
  executeHomographyWarp,
  executeRefineMatte,
} from './precisionAlgorithms';

interface PrecisionWorkerGlobalScope {
  onmessage: ((event: MessageEvent<PrecisionWorkerRequest>) => void) | null;
  postMessage(message: PrecisionWorkerResponse, transfer?: Transferable[]): void;
}

const workerScope = globalThis as unknown as PrecisionWorkerGlobalScope;

function collectTransferables(buffers: Array<RgbaBufferPayload | undefined>): Transferable[] {
  const seen = new Set<ArrayBuffer>();
  const transfers: Transferable[] = [];
  for (const buf of buffers) {
    if (!buf) continue;
    const raw = buf.data.buffer;
    if (
      raw instanceof ArrayBuffer &&
      buf.data.byteOffset === 0 &&
      buf.data.byteLength === raw.byteLength &&
      !seen.has(raw)
    ) {
      seen.add(raw);
      transfers.push(raw);
    }
  }
  return transfers;
}

workerScope.onmessage = (event: MessageEvent<PrecisionWorkerRequest>): void => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  try {
    switch (msg.op) {
      case 'APPLY_TRIZONE_LOCK': {
        const result = applyFrequencySeparationAndLabLock(msg.payload);
        const transfers = collectTransferables([result.locked]);
        workerScope.postMessage(
          { id: msg.id, ok: true, op: 'APPLY_TRIZONE_LOCK', result },
          transfers,
        );
        return;
      }

      case 'COMPUTE_COLOR_GUARD': {
        const result = executeColorGuardAudit(msg.payload);
        workerScope.postMessage({
          id: msg.id,
          ok: true,
          op: 'COMPUTE_COLOR_GUARD',
          result,
        });
        return;
      }

      case 'WARP_HOMOGRAPHY': {
        const result = executeHomographyWarp(msg.payload);
        const transfers = collectTransferables([result.warped]);
        workerScope.postMessage(
          { id: msg.id, ok: true, op: 'WARP_HOMOGRAPHY', result },
          transfers,
        );
        return;
      }

      case 'DERIVE_PERCEPTION_MAPS': {
        const result = executeDerivePerceptionMaps(msg.payload);
        const transfers = collectTransferables([result.normalMap, result.depthMap]);
        workerScope.postMessage(
          { id: msg.id, ok: true, op: 'DERIVE_PERCEPTION_MAPS', result },
          transfers,
        );
        return;
      }

      case 'REFINE_MATTE': {
        const result = executeRefineMatte(msg.payload);
        const transfers = collectTransferables([result.cutout, result.alphaMask]);
        workerScope.postMessage(
          { id: msg.id, ok: true, op: 'REFINE_MATTE', result },
          transfers,
        );
        return;
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    workerScope.postMessage({
      id: msg.id,
      ok: false,
      op: msg.op,
      error: message,
    });
  }
};
