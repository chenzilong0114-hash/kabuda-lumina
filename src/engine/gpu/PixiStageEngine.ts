/**
 * Lumina Jewelry Studio — PixiJS v8 Lower GPU Pixel Engine
 *
 * Responsibilities:
 *  - WebGL2 GPU rendering pipeline via PixiJS v8 (`app.init({ preference: 'webgl' })`)
 *    with all 10 Photoshop-grade blend modes enabled (`useBackBuffer: true`)
 *  - Exact 1:1 shared viewport transform with `EditorOverlayCanvas`:
 *      screenX = containerW / 2 + panX + (docX - docW / 2) * zoom
 *      screenY = containerH / 2 + panY + (docY - docH / 2) * zoom
 *  - Multi-layer Z-order compositing (`layers[0]` bottom -> last top) across
 *    `raster`, `vector_text`, `svg_overlay`, and `adjustment` layers
 *  - Per-layer 2.5D GPU `JewelryRelightFilter` with cached normal/depth/alpha maps
 *  - Zero-copy A/B Split-Wipe comparison (`originalImageDataUrl` un-relit Left vs
 *    locked + relit `imageDataUrl` Right)
 *  - Hash-keyed Texture LRU cache to prevent WebGL VRAM leaks
 *  - Native-resolution PNG/JPEG composite export, single-layer canvas export (for PSD),
 *    and 60fps 200%-400% precision Loupe patch sampling
 */

import {
  Application,
  ColorBlend,
  Container,
  DarkenBlend,
  Graphics,
  HardLightBlend,
  ImageSource,
  LightenBlend,
  LuminosityBlend,
  OverlayBlend,
  Rectangle,
  SoftLightBlend,
  Sprite,
  Text,
  TextStyle,
  Texture,
  extensions,
} from 'pixi.js';
import type { BLEND_MODES, TextStyleFontWeight } from 'pixi.js';
import type {
  AdjustmentData,
  BlendMode,
  LayerNode,
  RelightConfig,
  StudioDocument,
  TextLayerData,
  ViewportState,
} from '../../types/document';
import { DEFAULT_ADJUSTMENT_DATA } from '../../types/document';
import {
  JewelryRelightFilter,
  hasActiveAdjustments,
} from './jewelryRelightFilter';

let advancedBlendsRegistered = false;
function ensureAdvancedBlendModesRegistered(): void {
  if (advancedBlendsRegistered) return;
  advancedBlendsRegistered = true;
  extensions.add(
    ColorBlend,
    DarkenBlend,
    HardLightBlend,
    LightenBlend,
    LuminosityBlend,
    OverlayBlend,
    SoftLightBlend,
  );
}

const BLEND_MODE_MAP: Record<BlendMode, BLEND_MODES> = {
  normal: 'normal',
  multiply: 'multiply',
  screen: 'screen',
  overlay: 'overlay',
  'soft-light': 'soft-light',
  'hard-light': 'hard-light',
  darken: 'darken',
  lighten: 'lighten',
  color: 'color',
  luminosity: 'luminosity',
};

const VALID_FONT_WEIGHTS = new Set<TextStyleFontWeight>([
  'normal',
  'bold',
  'bolder',
  'lighter',
  '100',
  '200',
  '300',
  '400',
  '500',
  '600',
  '700',
  '800',
  '900',
]);

function toPixiFontWeight(weight: number | string): TextStyleFontWeight {
  const s = String(weight).trim().toLowerCase() as TextStyleFontWeight;
  return VALID_FONT_WEIGHTS.has(s) ? s : '600';
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/** Fast deterministic signature for long DataURLs / image URLs (FNV-1a sampled). */
function hashImageSourceKey(url: string): string {
  const len = url.length;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  const stride = len > 4096 ? Math.floor(len / 512) : 1;
  for (let i = 0; i < len; i += stride) {
    const c = url.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const head = url.slice(0, 32);
  const tail = len > 32 ? url.slice(-24) : '';
  return `${len}:${(h1 >>> 0).toString(16)}:${(h2 >>> 0).toString(16)}:${head}:${tail}`;
}

function encodeSvgContentToDataUrl(svgContent: string): string {
  const trimmed = svgContent.trim();
  if (trimmed.startsWith('data:image/svg+xml')) return trimmed;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(trimmed)}`;
}

interface CachedTextureEntry {
  key: string;
  texture: Texture;
  lastUsedAt: number;
}

interface LayerNodeBundle {
  layerId: string;
  type: LayerNode['type'];
  afterWrapper: Container;
  beforeWrapper: Container;
  afterSprite?: Sprite;
  beforeSprite?: Sprite;
  afterTextGroup?: Container;
  beforeTextGroup?: Container;
  relightFilter?: JewelryRelightFilter;
  lastTextSignature?: string;
}

export interface PixiStageInitOptions {
  container: HTMLElement;
  backgroundColor?: number; // default 0x090a0d
  resolution?: number; // default window.devicePixelRatio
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

const MAX_CACHED_TEXTURES = 48;

export class PixiStageEngine {
  private readonly _container: HTMLElement;
  private readonly _backgroundColor: number;
  private readonly _resolution: number;

  private _app: Application | null = null;
  private _initPromise: Promise<void> | null = null;
  private _initialized = false;
  private _destroyed = false;

  private _containerWidth = 1;
  private _containerHeight = 1;
  private _docWidth = 1024;
  private _docHeight = 1024;
  private _viewport: ViewportState = { panX: 0, panY: 0, zoom: 1 };

  // Scene hierarchy inside app.stage
  private _docRoot: Container | null = null;
  private _artboardShadow: Graphics | null = null;
  private _checkerboardBackdrop: Graphics | null = null;
  private _beforeContainer: Container | null = null;
  private _afterContainer: Container | null = null;
  private _beforeClipMask: Graphics | null = null;
  private _afterClipMask: Graphics | null = null;
  private _globalGradeFilter: JewelryRelightFilter | null = null;

  private _lastArtboardKey = '';
  private _lastDoc: StudioDocument | null = null;
  private _syncVersion = 0;

  private readonly _layerBundles = new Map<string, LayerNodeBundle>();
  private readonly _textureCache = new Map<string, CachedTextureEntry>();
  private readonly _inFlightTextures = new Map<string, Promise<Texture | null>>();
  private _activeTextureKeys = new Set<string>();

  private _loupeScratchCanvas: HTMLCanvasElement | null = null;
  private _loupeScratchCtx: CanvasRenderingContext2D | null = null;

  constructor(options: PixiStageInitOptions) {
    ensureAdvancedBlendModesRegistered();
    this._container = options.container;
    this._backgroundColor = options.backgroundColor ?? 0x090a0d;
    this._resolution =
      options.resolution ??
      (typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1);
  }

  /** Async PixiJS v8 `app.init(...)` lifecycle. Idempotent and StrictMode-safe. */
  public init(): Promise<void> {
    if (this._initialized) return Promise.resolve();
    if (this._initPromise) return this._initPromise;
    if (this._destroyed) return Promise.resolve();

    this._initPromise = this._doInit();
    return this._initPromise;
  }

  private async _doInit(): Promise<void> {
    const rect = this._container.getBoundingClientRect();
    this._containerWidth = Math.max(1, Math.round(rect.width || this._container.clientWidth || 800));
    this._containerHeight = Math.max(1, Math.round(rect.height || this._container.clientHeight || 600));

    let app = new Application();
    const baseOptions = {
      width: this._containerWidth,
      height: this._containerHeight,
      backgroundColor: this._backgroundColor,
      antialias: true,
      resolution: this._resolution,
      autoDensity: true,
      preserveDrawingBuffer: true,
      useBackBuffer: true,
      powerPreference: 'high-performance' as const,
    };

    try {
      // Lock WebGL2 first so custom GLSL GlProgram JewelryRelightFilter runs on all browsers
      await app.init({
        ...baseOptions,
        preference: 'webgl',
      });
    } catch {
      this._safeDestroyApp(app);
      if (this._destroyed) return;
      // Fallback on a clean Application instance if WebGL init fails in a constrained environment
      app = new Application();
      await app.init(baseOptions);
    }

    if (this._destroyed || !app.renderer) {
      this._safeDestroyApp(app);
      return;
    }

    this._app = app;

    const canvas = app.canvas;
    canvas.style.position = 'absolute';
    canvas.style.inset = '0';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.pointerEvents = 'none';
    canvas.style.zIndex = '0';
    this._container.appendChild(canvas);

    // Build canonical document root & dual before/after split-wipe containers
    const docRoot = new Container();
    docRoot.label = 'lumina-doc-root';

    const artboardShadow = new Graphics();
    const checkerboardBackdrop = new Graphics();

    const beforeClipMask = new Graphics();
    const afterClipMask = new Graphics();

    const beforeContainer = new Container();
    beforeContainer.label = 'lumina-before-split';
    beforeContainer.mask = beforeClipMask;
    beforeContainer.visible = false;

    const afterContainer = new Container();
    afterContainer.label = 'lumina-after-active';
    afterContainer.mask = afterClipMask;

    docRoot.addChild(artboardShadow);
    docRoot.addChild(checkerboardBackdrop);
    docRoot.addChild(beforeClipMask);
    docRoot.addChild(afterClipMask);
    docRoot.addChild(beforeContainer);
    docRoot.addChild(afterContainer);

    app.stage.addChild(docRoot);

    this._docRoot = docRoot;
    this._artboardShadow = artboardShadow;
    this._checkerboardBackdrop = checkerboardBackdrop;
    this._beforeContainer = beforeContainer;
    this._afterContainer = afterContainer;
    this._beforeClipMask = beforeClipMask;
    this._afterClipMask = afterClipMask;

    this._initialized = true;
    this._redrawArtboardBackdrop(this._docWidth, this._docHeight);
    this._updateSplitMasks(false, 0.5, this._docWidth, this._docHeight);
    this._applyViewportTransform();

    if (this._lastDoc) {
      await this.syncDocument(this._lastDoc);
    }
  }

  public getRendererBackend(): 'webgl' | 'webgpu' | 'canvas' | 'uninitialized' {
    if (!this._app || !this._app.renderer || !this._initialized) return 'uninitialized';
    const name = String(this._app.renderer.name ?? '').toLowerCase();
    if (name.includes('webgpu')) return 'webgpu';
    if (name.includes('webgl')) return 'webgl';
    return 'canvas';
  }

  /** Sync complete document layers, relight uniforms, and split-wipe state. */
  public async syncDocument(doc: StudioDocument): Promise<void> {
    this._lastDoc = doc;
    if (this._destroyed) return;
    if (!this._initialized) {
      await this.init();
      if (this._destroyed || !this._initialized) return;
    }

    const version = ++this._syncVersion;
    const beforeContainer = this._beforeContainer;
    const afterContainer = this._afterContainer;
    if (!beforeContainer || !afterContainer) return;

    this._docWidth = Math.max(1, doc.width);
    this._docHeight = Math.max(1, doc.height);
    this._redrawArtboardBackdrop(this._docWidth, this._docHeight);
    this._applyViewportTransform();

    // 1. Preload all textures required by this document concurrently
    const activeKeys = new Set<string>();
    const urlLoadMap = new Map<string, Promise<Texture | null>>();

    const enqueueUrl = (url?: string): void => {
      if (!url) return;
      const key = hashImageSourceKey(url);
      activeKeys.add(key);
      if (!urlLoadMap.has(key)) {
        urlLoadMap.set(key, this._loadTexture(url, key));
      }
    };

    for (const layer of doc.layers) {
      if (layer.type === 'raster') {
        enqueueUrl(layer.imageDataUrl);
        if (doc.splitWipeEnabled && layer.originalImageDataUrl) {
          enqueueUrl(layer.originalImageDataUrl);
        }
        enqueueUrl(layer.normalMapUrl);
        enqueueUrl(layer.depthMapUrl);
        enqueueUrl(layer.alphaMaskUrl);
      } else if (layer.type === 'svg_overlay' && (layer.svgContent || layer.imageDataUrl)) {
        enqueueUrl(
          layer.svgContent
            ? encodeSvgContentToDataUrl(layer.svgContent)
            : layer.imageDataUrl,
        );
      }
    }

    const resolvedTextures = new Map<string, Texture | null>();
    await Promise.all(
      Array.from(urlLoadMap.entries()).map(async ([key, promise]) => {
        const tex = await promise;
        resolvedTextures.set(key, tex);
      }),
    );

    // Abort stale sync if a newer syncDocument call superseded this one
    if (this._destroyed || version !== this._syncVersion) return;

    this._activeTextureKeys = activeKeys;

    // 2. Determine which layers receive document-level GPU Relight
    const hasDedicatedRelightTarget = doc.layers.some(
      (l) =>
        l.visible &&
        l.type === 'raster' &&
        (l.role === 'jewelry_subject' ||
          l.role === 'ai_composite' ||
          Boolean(l.normalMapUrl) ||
          Boolean(l.depthMapUrl) ||
          Boolean(l.relight)),
    );
    const fallbackTopRasterId = !hasDedicatedRelightTarget
      ? ([...doc.layers].reverse().find((l) => l.visible && l.type === 'raster')?.id ?? null)
      : null;

    // 3. Aggregate visible global adjustment layers
    const globalAdj = this._aggregateGlobalAdjustments(doc.layers);

    // 4. Prune removed layer bundles cleanly
    const incomingIds = new Set(doc.layers.map((l) => l.id));
    for (const [id, bundle] of this._layerBundles.entries()) {
      if (!incomingIds.has(id)) {
        this._destroyLayerBundle(bundle);
        this._layerBundles.delete(id);
      }
    }

    // Detach children before re-adding in exact Z-order (layers[0] bottom -> last top)
    beforeContainer.removeChildren();
    afterContainer.removeChildren();

    // 5. Update and attach every layer in canonical Z-order
    for (const layer of doc.layers) {
      if (layer.type === 'adjustment') {
        // Adjustment layers act globally on the composite container
        continue;
      }

      let bundle = this._layerBundles.get(layer.id);
      if (!bundle || bundle.type !== layer.type) {
        if (bundle) this._destroyLayerBundle(bundle);
        bundle = this._createLayerBundle(layer);
        this._layerBundles.set(layer.id, bundle);
      }

      this._applyCommonLayerProps(bundle.afterWrapper, layer);
      this._applyCommonLayerProps(bundle.beforeWrapper, layer);

      if (layer.type === 'raster') {
        const activeTex = layer.imageDataUrl
          ? (resolvedTextures.get(hashImageSourceKey(layer.imageDataUrl)) ?? null)
          : null;
        const beforeUrl = layer.originalImageDataUrl ?? layer.imageDataUrl;
        const beforeTex =
          doc.splitWipeEnabled && beforeUrl
            ? (resolvedTextures.get(hashImageSourceKey(beforeUrl)) ?? activeTex)
            : null;

        const normalTex = layer.normalMapUrl
          ? (resolvedTextures.get(hashImageSourceKey(layer.normalMapUrl)) ?? null)
          : null;
        const depthTex = layer.depthMapUrl
          ? (resolvedTextures.get(hashImageSourceKey(layer.depthMapUrl)) ?? null)
          : null;
        const alphaTex = layer.alphaMaskUrl
          ? (resolvedTextures.get(hashImageSourceKey(layer.alphaMaskUrl)) ?? null)
          : null;

        const afterSprite = bundle.afterSprite!;
        const beforeSprite = bundle.beforeSprite!;

        if (activeTex) {
          afterSprite.texture = activeTex;
          afterSprite.visible = true;
          this._fitSpriteToNaturalDimensions(afterSprite, layer, activeTex);
        } else {
          afterSprite.visible = false;
        }

        if (doc.splitWipeEnabled && beforeTex) {
          beforeSprite.texture = beforeTex;
          beforeSprite.visible = true;
          this._fitSpriteToNaturalDimensions(beforeSprite, layer, beforeTex);
        } else {
          beforeSprite.visible = false;
        }

        // Attach or update GPU JewelryRelightFilter on active sprite
        const effectiveRelight: RelightConfig | null = this._resolveLayerRelight(
          layer,
          doc.relight,
          fallbackTopRasterId,
        );
        const layerAdj = layer.adjustments ?? null;
        const needsFilter =
          Boolean(effectiveRelight?.enabled) || hasActiveAdjustments(layerAdj);

        if (needsFilter && activeTex) {
          if (!bundle.relightFilter) {
            bundle.relightFilter = new JewelryRelightFilter({
              targetSprite: afterSprite,
              resolution: this._resolution,
            });
          }
          bundle.relightFilter.setTargetSprite(afterSprite);
          bundle.relightFilter.setMaps({
            normalTexture: normalTex,
            depthTexture: depthTex,
            alphaTexture: alphaTex,
          });
          bundle.relightFilter.updateRelight(
            effectiveRelight ?? { ...doc.relight, enabled: false },
          );
          bundle.relightFilter.updateAdjustments(layerAdj);
          bundle.relightFilter.enabled = true;
          afterSprite.filters = [bundle.relightFilter];
        } else {
          afterSprite.filters = null;
        }
      } else if (layer.type === 'svg_overlay') {
        const svgUrl = layer.svgContent
          ? encodeSvgContentToDataUrl(layer.svgContent)
          : (layer.imageDataUrl ?? '');
        const svgTex = svgUrl
          ? (resolvedTextures.get(hashImageSourceKey(svgUrl)) ?? null)
          : null;
        const afterSprite = bundle.afterSprite!;
        const beforeSprite = bundle.beforeSprite!;

        if (svgTex) {
          afterSprite.texture = svgTex;
          afterSprite.visible = true;
          this._fitSpriteToNaturalDimensions(afterSprite, layer, svgTex);

          beforeSprite.texture = svgTex;
          beforeSprite.visible = doc.splitWipeEnabled;
          this._fitSpriteToNaturalDimensions(beforeSprite, layer, svgTex);
        } else {
          afterSprite.visible = false;
          beforeSprite.visible = false;
        }
      } else if (layer.type === 'vector_text' && layer.textData) {
        const sig = JSON.stringify(layer.textData);
        if (bundle.lastTextSignature !== sig) {
          this._rebuildTextGroup(bundle.afterTextGroup!, layer.textData);
          this._rebuildTextGroup(bundle.beforeTextGroup!, layer.textData);
          bundle.lastTextSignature = sig;
        }
      }

      afterContainer.addChild(bundle.afterWrapper);
      if (doc.splitWipeEnabled) {
        beforeContainer.addChild(bundle.beforeWrapper);
      }
    }

    // 6. Apply global adjustment layer grade to active composite if non-zero
    if (hasActiveAdjustments(globalAdj)) {
      if (!this._globalGradeFilter) {
        this._globalGradeFilter = new JewelryRelightFilter({
          padding: 0,
          resolution: this._resolution,
        });
      }
      this._globalGradeFilter.updateRelight({ ...doc.relight, enabled: false });
      this._globalGradeFilter.updateAdjustments(globalAdj);
      this._globalGradeFilter.enabled = true;
      afterContainer.filters = [this._globalGradeFilter];
    } else {
      afterContainer.filters = null;
    }

    // 7. Sync Split-Wipe clip masks
    this._updateSplitMasks(
      doc.splitWipeEnabled,
      doc.splitWipeRatio,
      this._docWidth,
      this._docHeight,
    );

    // 8. Evict stale LRU textures above VRAM cap
    this._evictUnusedTextures();

    this._safeRender();
  }

  /** Update pan/zoom transform at 60fps without rebuilding textures. */
  public syncViewport(viewport: ViewportState, docWidth: number, docHeight: number): void {
    this._viewport = { ...viewport };
    const sizeChanged = docWidth !== this._docWidth || docHeight !== this._docHeight;
    this._docWidth = Math.max(1, docWidth);
    this._docHeight = Math.max(1, docHeight);

    if (sizeChanged && this._initialized) {
      this._redrawArtboardBackdrop(this._docWidth, this._docHeight);
      if (this._lastDoc) {
        this._updateSplitMasks(
          this._lastDoc.splitWipeEnabled,
          this._lastDoc.splitWipeRatio,
          this._docWidth,
          this._docHeight,
        );
      }
    }

    this._applyViewportTransform();
    // Synchronously flush Pixi frame so upper LeaferJS overlay stays locked at 0-frame lag
    this._safeRender();
  }

  /** Resize canvas to match container ResizeObserver bounds. */
  public resize(width: number, height: number): void {
    this._containerWidth = Math.max(1, Math.round(width));
    this._containerHeight = Math.max(1, Math.round(height));
    if (!this._app || !this._app.renderer || !this._initialized || this._destroyed) return;

    this._app.renderer.resize(this._containerWidth, this._containerHeight);
    this._applyViewportTransform();
    this._safeRender();
  }

  /** Export flattened document bitmap at native `doc.width × doc.height`. */
  public async exportFlattenedDataUrl(
    mimeType: 'image/png' | 'image/jpeg' = 'image/png',
    quality = 0.94,
  ): Promise<string> {
    if (
      !this._app ||
      !this._app.renderer ||
      !this._initialized ||
      !this._afterContainer ||
      !this._docRoot
    ) {
      return '';
    }

    const docRoot = this._docRoot;
    const afterContainer = this._afterContainer;
    const beforeContainer = this._beforeContainer;
    const afterMask = this._afterClipMask;

    const prevX = docRoot.x;
    const prevY = docRoot.y;
    const prevScaleX = docRoot.scale.x;
    const prevScaleY = docRoot.scale.y;
    const prevBeforeVis = beforeContainer?.visible ?? false;
    const prevAfterMask = afterContainer.mask;

    try {
      // Reset document root to identity and expose full active artboard cleanly
      docRoot.position.set(0, 0);
      docRoot.scale.set(1, 1);
      if (beforeContainer) beforeContainer.visible = false;
      if (afterMask) {
        afterMask.clear();
        afterMask.rect(0, 0, this._docWidth, this._docHeight).fill(0xffffff);
        afterContainer.mask = afterMask;
      }

      const extracted = this._app.renderer.extract.canvas({
        target: afterContainer,
        frame: new Rectangle(0, 0, this._docWidth, this._docHeight),
        resolution: 1,
        antialias: true,
        clearColor: mimeType === 'image/jpeg' ? '#090a0d' : '#00000000',
      });

      const htmlCanvas = extracted as unknown as HTMLCanvasElement;
      if (typeof htmlCanvas.toDataURL === 'function') {
        return htmlCanvas.toDataURL(mimeType, quality);
      }
      return '';
    } finally {
      docRoot.position.set(prevX, prevY);
      docRoot.scale.set(prevScaleX, prevScaleY);
      if (beforeContainer) beforeContainer.visible = prevBeforeVis;
      afterContainer.mask = prevAfterMask;
      if (this._lastDoc) {
        this._updateSplitMasks(
          this._lastDoc.splitWipeEnabled,
          this._lastDoc.splitWipeRatio,
          this._docWidth,
          this._docHeight,
        );
      }
      this._safeRender();
    }
  }

  /** Alias for `exportFlattenedDataUrl` for composite PNG/JPEG export callers. */
  public exportCompositeDataUrl(
    mimeType: 'image/png' | 'image/jpeg' = 'image/png',
    quality = 0.94,
  ): Promise<string> {
    return this.exportFlattenedDataUrl(mimeType, quality);
  }

  /**
   * Exports an individual layer (including GPU relight filters or vector text)
   * onto a clean offscreen `HTMLCanvasElement` for PSD layer export.
   */
  public async exportLayerCanvas(layerId: string): Promise<HTMLCanvasElement | null> {
    if (!this._app || !this._app.renderer || !this._initialized || !this._docRoot) return null;
    const bundle = this._layerBundles.get(layerId);
    if (!bundle) return null;

    const docRoot = this._docRoot;
    const prevX = docRoot.x;
    const prevY = docRoot.y;
    const prevScaleX = docRoot.scale.x;
    const prevScaleY = docRoot.scale.y;
    const prevVis = bundle.afterWrapper.visible;

    try {
      docRoot.position.set(0, 0);
      docRoot.scale.set(1, 1);
      bundle.afterWrapper.visible = true;

      const extracted = this._app.renderer.extract.canvas({
        target: bundle.afterWrapper,
        frame: new Rectangle(0, 0, this._docWidth, this._docHeight),
        resolution: 1,
        antialias: true,
        clearColor: '#00000000',
      });

      if (extracted instanceof HTMLCanvasElement) {
        return extracted;
      }

      // Copy from ICanvas to standard HTMLCanvasElement if needed
      const out = document.createElement('canvas');
      out.width = this._docWidth;
      out.height = this._docHeight;
      const ctx = out.getContext('2d');
      if (ctx) {
        ctx.drawImage(extracted as unknown as CanvasImageSource, 0, 0);
      }
      return out;
    } finally {
      bundle.afterWrapper.visible = prevVis;
      docRoot.position.set(prevX, prevY);
      docRoot.scale.set(prevScaleX, prevScaleY);
      this._safeRender();
    }
  }

  /**
   * Extracts a magnified dataURL patch centered around `(docX, docY)` for the
   * 200%-400% precision Loupe inspection HUD.
   */
  public sampleLoupePatch(opts: LoupeSampleOptions): string | null {
    if (!this._app || !this._app.renderer || !this._initialized || this._destroyed) return null;
    const sizePx = Math.max(32, Math.round(opts.sizePx));
    const mag = clamp(opts.magnification, 1, 12);

    // Shared frozen viewport projection (§2.1)
    const screenX =
      this._containerWidth / 2 +
      this._viewport.panX +
      (opts.docX - this._docWidth / 2) * this._viewport.zoom;
    const screenY =
      this._containerHeight / 2 +
      this._viewport.panY +
      (opts.docY - this._docHeight / 2) * this._viewport.zoom;

    const srcCanvas = this._app.canvas;
    const res = this._app.renderer.resolution;
    const srcW = srcCanvas.width;
    const srcH = srcCanvas.height;
    if (srcW <= 0 || srcH <= 0) return null;

    // Ensure latest frame is present in drawing buffer
    this._app.render();

    const sampleCssSpan = sizePx / mag;
    const samplePxSpan = sampleCssSpan * res;
    const centerSrcX = screenX * res;
    const centerSrcY = screenY * res;
    const sx = centerSrcX - samplePxSpan / 2;
    const sy = centerSrcY - samplePxSpan / 2;

    if (
      sx + samplePxSpan < 0 ||
      sy + samplePxSpan < 0 ||
      sx > srcW ||
      sy > srcH
    ) {
      return null;
    }

    if (!this._loupeScratchCanvas) {
      this._loupeScratchCanvas = document.createElement('canvas');
      this._loupeScratchCtx = this._loupeScratchCanvas.getContext('2d');
    }

    const scratch = this._loupeScratchCanvas;
    const ctx = this._loupeScratchCtx;
    if (!ctx) return null;

    if (scratch.width !== sizePx || scratch.height !== sizePx) {
      scratch.width = sizePx;
      scratch.height = sizePx;
    }

    ctx.clearRect(0, 0, sizePx, sizePx);
    ctx.fillStyle = '#090a0d';
    ctx.fillRect(0, 0, sizePx, sizePx);
    // Crisp nearest-neighbor pixels at 3x+ magnification for hallmark/edge inspection
    ctx.imageSmoothingEnabled = mag < 3;

    ctx.drawImage(
      srcCanvas,
      sx,
      sy,
      samplePxSpan,
      samplePxSpan,
      0,
      0,
      sizePx,
      sizePx,
    );

    return scratch.toDataURL('image/png');
  }

  /** Cleanly release WebGL textures, filters, and Pixi Application with zero leaks. */
  public destroy(): void {
    if (this._destroyed) return;
    this._destroyed = true;
    this._syncVersion++;

    for (const bundle of this._layerBundles.values()) {
      this._destroyLayerBundle(bundle);
    }
    this._layerBundles.clear();

    if (this._globalGradeFilter) {
      this._globalGradeFilter.destroy();
      this._globalGradeFilter = null;
    }

    for (const entry of this._textureCache.values()) {
      entry.texture.destroy(true);
    }
    this._textureCache.clear();
    this._inFlightTextures.clear();
    this._activeTextureKeys.clear();

    this._loupeScratchCanvas = null;
    this._loupeScratchCtx = null;

    if (this._app) {
      this._safeDestroyApp(this._app);
      this._app = null;
    }

    this._docRoot = null;
    this._artboardShadow = null;
    this._checkerboardBackdrop = null;
    this._beforeContainer = null;
    this._afterContainer = null;
    this._beforeClipMask = null;
    this._afterClipMask = null;
    this._initialized = false;
  }

  private _safeRender(): void {
    if (!this._app || !this._app.renderer || !this._initialized || this._destroyed) return;
    try {
      this._app.render();
    } catch {
      // Guard against transient WebGL context loss during rapid teardown
    }
  }

  private _safeDestroyApp(app: Application): void {
    try {
      const hasRenderer = Boolean((app as unknown as { renderer?: unknown }).renderer);
      const canvasEl = hasRenderer ? app.canvas : null;
      if (hasRenderer) {
        app.destroy(
          { removeView: true },
          { children: true, texture: true, textureSource: true },
        );
      } else if (app.stage) {
        app.stage.destroy({ children: true, texture: true, textureSource: true });
      }
      if (canvasEl && canvasEl.parentElement === this._container) {
        this._container.removeChild(canvasEl);
      }
    } catch {
      // Swallow teardown noise when StrictMode aborts mid-init
    }
  }

  /* ==========================================================================
   * Private Scene Graph, Filter & Texture Helpers
   * ========================================================================== */

  private _applyViewportTransform(): void {
    if (!this._docRoot) return;
    const { panX, panY, zoom } = this._viewport;
    // Exact frozen equation (§2.1):
    // screenX = containerWidth/2 + panX + (docX - docWidth/2) * zoom
    this._docRoot.scale.set(zoom);
    this._docRoot.position.set(
      this._containerWidth / 2 + panX - (this._docWidth / 2) * zoom,
      this._containerHeight / 2 + panY - (this._docHeight / 2) * zoom,
    );
  }

  private _redrawArtboardBackdrop(docW: number, docH: number): void {
    const key = `${docW}x${docH}`;
    if (key === this._lastArtboardKey) return;
    this._lastArtboardKey = key;

    if (this._artboardShadow) {
      const s = this._artboardShadow;
      s.clear();
      // Subtle luxury elevation frame behind document artboard
      s.roundRect(-14, -10, docW + 28, docH + 28, 6).fill({
        color: 0x000000,
        alpha: 0.42,
      });
      s.rect(-1, -1, docW + 2, docH + 2).stroke({
        color: 0x292d3b,
        width: 1,
        alpha: 0.9,
      });
    }

    if (this._checkerboardBackdrop) {
      const cb = this._checkerboardBackdrop;
      cb.clear();
      cb.rect(0, 0, docW, docH).fill(0x111319);
      // Lightweight dark transparency grid
      const tile = 32;
      const cols = Math.ceil(docW / tile);
      const rows = Math.ceil(docH / tile);
      for (let r = 0; r < rows; r++) {
        for (let c = (r & 1); c < cols; c += 2) {
          const x = c * tile;
          const y = r * tile;
          const w = Math.min(tile, docW - x);
          const h = Math.min(tile, docH - y);
          cb.rect(x, y, w, h);
        }
      }
      cb.fill(0x181a22);
    }
  }

  private _updateSplitMasks(
    enabled: boolean,
    ratio: number,
    docW: number,
    docH: number,
  ): void {
    const beforeMask = this._beforeClipMask;
    const afterMask = this._afterClipMask;
    const beforeContainer = this._beforeContainer;
    if (!beforeMask || !afterMask || !beforeContainer) return;

    if (!enabled) {
      beforeContainer.visible = false;
      beforeMask.clear();
      afterMask.clear();
      afterMask.rect(0, 0, docW, docH).fill(0xffffff);
      return;
    }

    const splitX = clamp(ratio, 0, 1) * docW;
    beforeContainer.visible = true;
    beforeMask.clear();
    if (splitX > 0.5) {
      beforeMask.rect(0, 0, splitX, docH).fill(0xffffff);
    }
    afterMask.clear();
    if (docW - splitX > 0.5) {
      afterMask.rect(splitX, 0, docW - splitX, docH).fill(0xffffff);
    }
  }

  private _createLayerBundle(layer: LayerNode): LayerNodeBundle {
    const afterWrapper = new Container();
    afterWrapper.label = `layer-after-${layer.id}`;
    const beforeWrapper = new Container();
    beforeWrapper.label = `layer-before-${layer.id}`;

    const bundle: LayerNodeBundle = {
      layerId: layer.id,
      type: layer.type,
      afterWrapper,
      beforeWrapper,
    };

    if (layer.type === 'raster' || layer.type === 'svg_overlay') {
      const afterSprite = new Sprite(Texture.EMPTY);
      const beforeSprite = new Sprite(Texture.EMPTY);
      afterSprite.anchor.set(0, 0);
      beforeSprite.anchor.set(0, 0);
      afterWrapper.addChild(afterSprite);
      beforeWrapper.addChild(beforeSprite);
      bundle.afterSprite = afterSprite;
      bundle.beforeSprite = beforeSprite;
    } else if (layer.type === 'vector_text') {
      const afterTextGroup = new Container();
      const beforeTextGroup = new Container();
      afterWrapper.addChild(afterTextGroup);
      beforeWrapper.addChild(beforeTextGroup);
      bundle.afterTextGroup = afterTextGroup;
      bundle.beforeTextGroup = beforeTextGroup;
    }

    return bundle;
  }

  private _destroyLayerBundle(bundle: LayerNodeBundle): void {
    if (bundle.afterSprite) {
      bundle.afterSprite.filters = null;
    }
    if (bundle.relightFilter) {
      bundle.relightFilter.destroy();
      bundle.relightFilter = undefined;
    }
    bundle.afterWrapper.destroy({ children: true, texture: false });
    bundle.beforeWrapper.destroy({ children: true, texture: false });
  }

  private _applyCommonLayerProps(container: Container, layer: LayerNode): void {
    container.visible = layer.visible;
    container.alpha = clamp(layer.opacity, 0, 1);
    container.blendMode = BLEND_MODE_MAP[layer.blendMode] ?? 'normal';
    // Contract §2.2: top-left origin (0,0), clockwise rotation in degrees
    container.position.set(layer.transform.x, layer.transform.y);
    container.scale.set(layer.transform.scaleX, layer.transform.scaleY);
    container.angle = layer.transform.rotation;
  }

  private _fitSpriteToNaturalDimensions(
    sprite: Sprite,
    layer: LayerNode,
    tex: Texture,
  ): void {
    if (layer.naturalWidth && layer.naturalWidth > 0 && tex.width > 0) {
      sprite.width = layer.naturalWidth;
    } else {
      sprite.scale.x = 1;
    }
    if (layer.naturalHeight && layer.naturalHeight > 0 && tex.height > 0) {
      sprite.height = layer.naturalHeight;
    } else {
      sprite.scale.y = 1;
    }
  }

  private _rebuildTextGroup(group: Container, textData: TextLayerData): void {
    const oldChildren = group.removeChildren();
    for (const child of oldChildren) {
      child.destroy({ children: true });
    }

    const style = new TextStyle({
      fontFamily: textData.fontFamily,
      fontSize: Math.max(6, textData.fontSize),
      fontWeight: toPixiFontWeight(textData.fontWeight),
      fill: textData.color,
      letterSpacing: textData.letterSpacing,
      lineHeight: Math.round(textData.fontSize * textData.lineHeight),
      align: textData.align,
    });

    const textNode = new Text({
      text: textData.text,
      style,
      resolution: Math.max(2, this._resolution),
    });

    const pad = textData.padding ?? 0;
    if (textData.backgroundColor) {
      const bg = new Graphics();
      const radius = textData.borderRadius ?? 6;
      bg.roundRect(
        0,
        0,
        Math.ceil(textNode.width + pad * 2),
        Math.ceil(textNode.height + pad * 2),
        radius,
      ).fill(textData.backgroundColor);
      group.addChild(bg);
      textNode.position.set(pad, pad);
    } else if (pad > 0) {
      textNode.position.set(pad, pad);
    }

    group.addChild(textNode);
  }

  private _resolveLayerRelight(
    layer: LayerNode,
    docRelight: RelightConfig,
    _fallbackTopRasterId: string | null,
  ): RelightConfig | null {
    if (layer.relight?.enabled) return layer.relight;
    if (!docRelight.enabled) return null;

    // NEVER apply synthetic 2.5D Sobel metallic bump-relighting to full-frame AI photographs
    // that lack an explicit 3D normal map or isolated cutout alpha mask — doing so causes
    // ugly embossed tin-foil artifacts across jade, silk, skin, and background surfaces.
    if (Boolean(layer.normalMapUrl) || Boolean(layer.depthMapUrl)) {
      return docRelight;
    }
    return null;
  }

  private _aggregateGlobalAdjustments(layers: LayerNode[]): AdjustmentData {
    const sum: AdjustmentData = { ...DEFAULT_ADJUSTMENT_DATA };
    for (const layer of layers) {
      if (!layer.visible || layer.type !== 'adjustment' || !layer.adjustments) continue;
      const w = clamp(layer.opacity, 0, 1);
      sum.exposure += layer.adjustments.exposure * w;
      sum.contrast += layer.adjustments.contrast * w;
      sum.highlights += layer.adjustments.highlights * w;
      sum.shadows += layer.adjustments.shadows * w;
      sum.saturation += layer.adjustments.saturation * w;
      sum.temperature += layer.adjustments.temperature * w;
      sum.tint += layer.adjustments.tint * w;
      sum.clarity += layer.adjustments.clarity * w;
    }
    return sum;
  }

  private _loadTexture(url: string, key: string): Promise<Texture | null> {
    const cached = this._textureCache.get(key);
    if (cached && !cached.texture.destroyed) {
      cached.lastUsedAt = Date.now();
      return Promise.resolve(cached.texture);
    }

    const pending = this._inFlightTextures.get(key);
    if (pending) return pending;

    const task = this._decodeImageToTexture(url)
      .then((texture) => {
        this._inFlightTextures.delete(key);
        if (!texture) return null;
        if (this._destroyed) {
          texture.destroy(true);
          return null;
        }
        this._textureCache.set(key, {
          key,
          texture,
          lastUsedAt: Date.now(),
        });
        return texture;
      })
      .catch(() => {
        this._inFlightTextures.delete(key);
        return null;
      });

    this._inFlightTextures.set(key, task);
    return task;
  }

  private _decodeImageToTexture(rawUrl: string): Promise<Texture | null> {
    let url = rawUrl;
    if (url.startsWith('data:application/octet-stream;base64,')) {
      const b64Body = url.slice('data:application/octet-stream;base64,'.length);
      const mime = b64Body.startsWith('iVBOR')
        ? 'image/png'
        : b64Body.startsWith('UklGR')
          ? 'image/webp'
          : 'image/jpeg';
      url = `data:${mime};base64,${b64Body}`;
    }
    return new Promise((resolve) => {
      const img = new Image();
      if (!url.startsWith('data:') && !url.startsWith('blob:')) {
        img.crossOrigin = 'anonymous';
      }

      img.onload = () => {
        if (this._destroyed) {
          resolve(null);
          return;
        }

        const w = img.naturalWidth || img.width || 512;
        const h = img.naturalHeight || img.height || 512;

        // Rasterize SVG data URLs onto a clean Canvas for rock-solid WebGL upload
        if (url.startsWith('data:image/svg+xml') || url.endsWith('.svg')) {
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const ctx = c.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, w, h);
            const source = new ImageSource({
              resource: c,
              scaleMode: 'linear',
              autoGenerateMipmaps: false,
            });
            resolve(new Texture({ source }));
            return;
          }
        }

        const source = new ImageSource({
          resource: img,
          scaleMode: 'linear',
          autoGenerateMipmaps: false,
        });
        resolve(new Texture({ source }));
      };

      img.onerror = () => {
        resolve(null);
      };

      img.src = url;
    });
  }

  private _evictUnusedTextures(): void {
    if (this._textureCache.size <= MAX_CACHED_TEXTURES) return;

    const evictable = Array.from(this._textureCache.values())
      .filter((entry) => !this._activeTextureKeys.has(entry.key))
      .sort((a, b) => a.lastUsedAt - b.lastUsedAt);

    let excess = this._textureCache.size - MAX_CACHED_TEXTURES;
    for (const entry of evictable) {
      if (excess <= 0) break;
      this._textureCache.delete(entry.key);
      entry.texture.destroy(true);
      excess--;
    }
  }
}
