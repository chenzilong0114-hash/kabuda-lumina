# Lumina Jewelry Studio (Route B) — Frozen Architecture Contract

> **Status**: FROZEN in Wave 1 by `route-b-architect`  
> **Stack**: React 19 + TypeScript 5.9 + Vite 6 + Tailwind CSS v4 + PixiJS v8 + LeaferJS (`leafer-ui` + `@leafer-in/editor`) + Web Worker + `ag-psd` + Express 5 BFF (`https://39.96.211.22/v1`)  
> **Rule**: Wave 2 Agents (`02`–`05`) MUST implement the exact exported paths and TypeScript signatures specified below without altering frozen Wave 1 contracts in `src/types/*`, `src/store/studioStore.ts`, or `src/services/apiClient.ts`.

---

## 1. Module Ownership Map (Zero File Conflicts Across Wave 2)

| Wave / Agent | Owned Paths | Must NOT Modify |
| :--- | :--- | :--- |
| **Wave 1 (`01` Architect)** | `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/index.css`, `.env.example`, `src/types/*`, `src/store/studioStore.ts`, `src/services/apiClient.ts`, `docs/ARCHITECTURE_CONTRACT.md` | — |
| **Wave 2 (`02` GPU Canvas)** | `src/engine/PixiStageEngine.ts`, `src/engine/relightFilter.ts`, `src/engine/EditorOverlayCanvas.ts`, `src/components/canvas/StudioViewport.tsx` | `src/types/*`, `src/store/*`, `src/services/*`, `server/*` |
| **Wave 2 (`03` Precision Worker)** | `src/workers/precision.worker.ts`, `src/services/precisionClient.ts`, `src/services/psdBridge.ts`, `src/services/localAiMatting.ts` | `src/types/*`, `src/store/*`, `src/engine/*`, `server/*` |
| **Wave 2 (`04` Kabuda BFF)** | `server/index.ts`, `server/kabudaClient.ts`, `server/routes/kabuda.ts`, `server/routes/agent.ts` | `src/*` |
| **Wave 2 (`05` Studio UI)** | `src/main.tsx`, `src/App.tsx`, `src/hooks/useStudioOrchestrator.ts`, `src/components/layout/*`, `src/components/panels/*`, `src/components/matrix/*` | `src/types/*`, `src/engine/*`, `src/workers/*`, `server/*` |

---

## 2. Frozen Spatial & Domain Invariants

### 2.1 Shared Dual-Canvas Viewport Transform (PixiJS + LeaferJS)
Both `PixiStageEngine` (bottom WebGL2 canvas) and `EditorOverlayCanvas` (top transparent interactive canvas) MUST map document pixel coordinates `(docX, docY)` into container CSS pixel coordinates `(screenX, screenY)` using the identical equation:

```ts
screenX = containerWidth / 2 + viewport.panX + (docX - doc.width / 2) * viewport.zoom;
screenY = containerHeight / 2 + viewport.panY + (docY - doc.height / 2) * viewport.zoom;
```

Inverse (screen pointer -> document pixel):
```ts
docX = (screenX - containerWidth / 2 - viewport.panX) / viewport.zoom + doc.width / 2;
docY = (screenY - containerHeight / 2 - viewport.panY) / viewport.zoom + doc.height / 2;
```

### 2.2 Layer Z-Order & Transform Origin
- **Z-Order**: `document.layers[0]` is bottom-most (background); `document.layers[layers.length - 1]` is top-most. The UI Layers panel displays them in reverse order (top-most first).
- **Transform Origin**: `LayerNode.transform` uses **top-left origin `(0, 0)`** in document pixel coordinates, matching PixiJS `Sprite` default anchor `(0, 0)` and LeaferJS default `x / y / scaleX / scaleY / rotation`. `rotation` is clockwise **degrees** (convert via `rotation * Math.PI / 180` in PixiJS `sprite.angle = rotation`).

### 2.3 Physical-Scale Caliper & ROI Math
```ts
const pxPerMm = roiBox.bodyRefPx / Math.max(0.1, roiBox.bodyRefMm);
const expectedJewelryPx = roiBox.jewelryMm * pxPerMm;
```

### 2.4 Color Guard ΔE₀₀ Traffic-Light Rules
- `'green'`: `deltaE00LockedChroma <= 1.8`
- `'yellow'`: `1.8 < deltaE00LockedChroma <= 3.5`
- `'red'`: `deltaE00LockedChroma > 3.5`

---

## 3. Agent 2 (`gpu-canvas-engineer`) Exact Exports

### 3.1 `src/engine/PixiStageEngine.ts`
Renders the multi-layer document on PixiJS v8 (`pixi.js@8.24.0`), applies custom 2.5D GPU Relight shader (`relightFilter.ts`), blend modes, per-layer adjustments, A/B Split-Wipe comparison (`originalImageDataUrl` left vs `imageDataUrl` right), and exports flattened high-res PNG/canvas snapshots.

```ts
import type { StudioDocument, ViewportState } from '../types/document';

export interface PixiStageInitOptions {
  container: HTMLElement;
  backgroundColor?: number; // default 0x090a0d
  resolution?: number;      // default window.devicePixelRatio
}

export interface LoupeSampleOptions {
  /** Document pixel coordinate under cursor. */
  docX: number;
  docY: number;
  /** Diameter of loupe capture in CSS pixels. */
  sizePx: number;
  /** Zoom factor, e.g. 2 or 4. */
  magnification: number;
}

export class PixiStageEngine {
  constructor(options: PixiStageInitOptions);

  /** Async PixiJS v8 `app.init(...)` lifecycle. Idempotent. */
  init(): Promise<void>;

  /** Sync complete document layers, relight uniforms, and split-wipe state. */
  syncDocument(doc: StudioDocument): Promise<void>;

  /** Update pan/zoom transform at 60fps without rebuilding textures. */
  syncViewport(viewport: ViewportState, docWidth: number, docHeight: number): void;

  /** Resize canvas to match container ResizeObserver bounds. */
  resize(width: number, height: number): void;

  /** Export flattened document bitmap at native `doc.width × doc.height`. */
  exportFlattenedDataUrl(mimeType?: 'image/png' | 'image/jpeg', quality?: number): Promise<string>;

  /** Extract a magnified dataURL patch around (docX, docY) for the precision Loupe HUD. */
  sampleLoupePatch(opts: LoupeSampleOptions): string | null;

  /** Cleanly release WebGL textures, filters, and Pixi Application. */
  destroy(): void;
}
```

### 3.2 `src/engine/EditorOverlayCanvas.ts`
Mounts LeaferJS (`leafer-ui@2.3.5` + `@leafer-in/editor@2.3.5`) transparently over `PixiStageEngine` to handle vector interactions:
- Active layer transform bounding box & drag/scale/rotate (`MOVE_LAYER`)
- ROI Wearing box draw/drag/resize with physical mm HUD (`SET_ROI_BOX`)
- Caliper 2-point ruler (`setCaliper`)
- Relight interactive light-direction puck when `activeTool === 'relight'` (`UPDATE_RELIGHT`)
- Vector text / SVG placement handles (`ADD_TEXT_LAYER`, `MOVE_LAYER`)
- Split-wipe vertical handle drag (`SET_SPLIT_WIPE`)

```ts
import type {
  CaliperMeasurement,
  LayerTransform,
  RoiBox,
  StudioDocument,
  ToolId,
  ViewportState,
} from '../types/document';

export interface OverlayCallbacks {
  onSelectLayer: (layerId: string | null) => void;
  onTransformLayer: (layerId: string, transform: LayerTransform) => void;
  onChangeRoiBox: (roiBox: RoiBox | null) => void;
  onChangeCaliper: (caliper: CaliperMeasurement | null) => void;
  onChangeLightDirection: (lightX: number, lightY: number) => void;
  onChangeSplitWipe: (ratio: number) => void;
  onRequestAddText: (docX: number, docY: number) => void;
  onPanViewport: (dx: number, dy: number) => void;
  onZoomViewport: (factor: number, anchorScreenX: number, anchorScreenY: number) => void;
  onHoverDocumentPoint?: (point: { docX: number; docY: number; screenX: number; screenY: number } | null) => void;
}

export class EditorOverlayCanvas {
  constructor(container: HTMLElement, callbacks: OverlayCallbacks);

  syncState(params: {
    document: StudioDocument;
    selectedLayerId: string | null;
    activeTool: ToolId;
    viewport: ViewportState;
  }): void;

  resize(width: number, height: number): void;
  destroy(): void;
}
```

### 3.3 `src/components/canvas/StudioViewport.tsx`
Drop-in React component used by Agent 5 inside `App.tsx`. Connects directly to `useStudioStore` and exposes an imperative ref handle for PNG export.

```ts
import type { ForwardRefExoticComponent, RefAttributes } from 'react';

export interface StudioViewportHandle {
  exportFlattenedPng: () => Promise<string>;
  fitToScreen: () => void;
}

export interface StudioViewportProps {
  className?: string;
  onDropFiles?: (files: File[]) => void;
}

export const StudioViewport: ForwardRefExoticComponent<
  StudioViewportProps & RefAttributes<StudioViewportHandle>
>;
```

---

## 4. Agent 3 (`precision-worker-engineer`) Exact Exports

> **Worker TypeScript Note**: Keep `tsconfig.json` clean (`lib: ["ES2022", "DOM", "DOM.Iterable"]`). Inside `src/workers/precision.worker.ts`, avoid importing DOM `window`; type `postMessage`/`onmessage` safely using a minimal local worker global interface so `tsc --noEmit` stays 100% green with zero lib conflicts!

### 4.1 `src/services/precisionClient.ts`
Main-thread Promise RPC facade over `src/workers/precision.worker.ts` (using `new Worker(new URL('../workers/precision.worker.ts', import.meta.url), { type: 'module' })` + Transferable `ArrayBuffer`), plus ergonomic DataURL helpers for UI & orchestrator.

```ts
import type { ColorGuardMetrics, TriZoneConfig } from '../types/document';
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
  imageUrlToRgba(url: string, targetWidth?: number, targetHeight?: number): Promise<RgbaBufferPayload>;
  rgbaToPngDataUrl(buffer: RgbaBufferPayload): Promise<string>;

  terminate(): void;
}

export const precisionClient: PrecisionClient;
```

### 4.2 `src/services/psdBridge.ts`
Bidirectional `.psd` bridge backed by `ag-psd@34.2.8`.

```ts
import type { StudioDocument } from '../types/document';

export interface PsdImportResult {
  document: StudioDocument;
  importedLayerCount: number;
  warnings: string[];
}

export function importPsdFile(file: File): Promise<PsdImportResult>;
export function exportDocumentToPsdBlob(doc: StudioDocument): Promise<Blob>;
export function downloadDocumentAsPsd(doc: StudioDocument, filename?: string): Promise<void>;
```

### 4.3 `src/services/localAiMatting.ts`
Client-side fast jewelry cutout + edge halo decontamination powered by `precisionClient.refineMatte` (zero API cost, instant fallback when offline or before cloud decomposition).

```ts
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

export function extractJewelryMatteLocally(
  imageUrl: string,
  options?: LocalMattingOptions,
): Promise<LocalMattingResult>;
```

---

## 5. Agent 4 (`kabuda-bff-engineer`) Exact BFF Routes

Entry file: `server/index.ts`, listening on `process.env.PORT || 8787`.  
Reads `.env` via `dotenv/config`:
- `KABUDA_API_KEY`
- `KABUDA_BASE_URL` (default `https://39.96.211.22/v1`)
- `KABUDA_ORIGIN` (default `https://39.96.211.22`)
- `KABUDA_VERIFY_SSL` (default `false` — handle self-signed TLS on `39.96.211.22` cleanly using Node `https.Agent({ rejectUnauthorized: false })` or `undici` dispatcher when `KABUDA_VERIFY_SSL === 'false'`)

Every endpoint MUST strictly conform to the request/response TypeScript types exported by `src/services/apiClient.ts`:

| Method | Route | Request Type (`apiClient.ts`) | Response Type (`apiClient.ts`) |
| :---: | :--- | :--- | :--- |
| `GET` | `/api/health` | — | `HealthResponse` |
| `GET` | `/api/kabuda/balance` | — | `KabudaBalanceResponse` |
| `GET` | `/api/kabuda/models` | — | `KabudaModelsResponse` |
| `POST` | `/api/kabuda/generate` | `GenerateSceneRequest` | `GenerateSceneResponse` |
| `POST` | `/api/kabuda/roi-wear` | `RoiWearRequest` | `RoiWearResponse` |
| `POST` | `/api/kabuda/decompose-bg` | `DecomposeBgRequest` | `DecomposeBgResponse` |
| `POST` | `/api/kabuda/perception` | `PerceptionRequest` | `PerceptionResponse` |
| `POST` | `/api/kabuda/svg-promo` | `SvgPromoRequest` | `SvgPromoResponse` |
| `POST` | `/api/qa/judge` | `QaJudgeRequest` | `QaJudgeResponse` |
| `POST` | `/api/agent/plan` | `AgentPlanRequest` | `AgentPlanResponse` |

**Graceful Degradation Requirement**:
- When `KABUDA_API_KEY` is configured, call live Kabuda AI Studio (`https://39.96.211.22/v1`) and return `mode: 'live'`.
- When `KABUDA_API_KEY` is empty/unset (or upstream returns auth error in local demo without key), return clean, realistic `mode: 'mock'` payloads (including valid SVG/PNG data URLs, realistic `StudioCommand[]` plans in `/api/agent/plan`, and valid `QaJudgeReport`) so the full UI + Worker Tri-Zone pipeline can be demonstrated end-to-end with zero crashes!

---

## 6. Agent 5 (`studio-ui-engineer`) Integration Notes

1. **Store & Command Bus**:
   - Import `useStudioStore`, `studioHistory`, and `registerAsyncCommandHandler` from `./store/studioStore`.
   - Every local user action (slider, layer toggle, blend mode, preset click, text creation, ROI change) SHOULD dispatch via `dispatchCommand(cmd, 'ui')` so the Unified Command Log shows both UI and Agent operations identically!
   - Mount `useStudioOrchestrator()` once inside `App.tsx`: it registers the async handler for `TRIGGER_AI_SCENE`, `TRIGGER_AI_ROI_WEARING`, and `TRIGGER_LAB_COLOR_LOCK`:
     - Calls `apiClient.generateScene(...)` / `apiClient.roiWear(...)`
     - Automatically runs `precisionClient.applyTriZoneLockFromUrls(...)` when `triZone.enabled` (or `autoColorLock !== false`)
     - Stores both `rawImageUrl` and locked `imageUrl` + `ColorGuardMetrics` into `addStagingCandidate(...)`
     - Optionally triggers `apiClient.judgeQa(...)` to badge the candidate with Structure/Color/Shadow scores
     - Marks `resolveCommandLog(logId, 'completed')` or `'failed'`.
2. **Canvas Mount**:
   - Render `<StudioViewport ref={viewportRef} onDropFiles={handleDropFiles} />` inside the center canvas well.
   - Use `viewportRef.current?.exportFlattenedPng()` for PNG export and `downloadDocumentAsPsd(document)` for PSD export.
3. **Theme Tokens**:
   - Use the dark luxury tokens defined in `src/index.css` (`#0e0f13` obsidian, `#15171e` panel, `#1c1f29` elevated, `#292d3b` hairline, `#e6c27a` champagne gold, `.lumina-checkerboard`, `.lumina-slider`).
