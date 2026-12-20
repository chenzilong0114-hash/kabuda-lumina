/**
 * Lumina Jewelry Studio — Upper Interactive LeaferJS Vector Overlay Canvas
 *
 * Mounts transparently over `PixiStageEngine` and shares the EXACT frozen
 * dual-canvas viewport transform (§2.1):
 *   screenX = containerW / 2 + viewport.panX + (docX - docW / 2) * viewport.zoom
 *   screenY = containerH / 2 + viewport.panY + (docY - docH / 2) * viewport.zoom
 *
 * Supports ALL studio tools at 60fps:
 *  - `select`: click/drag/resize (8 handles)/rotate active layer with smart center
 *              & edge snapping guides + crisp vector text/SVG selection frames
 *  - `roi`:    InvokeAI-style wearing ROI box with golden dashed frame, dark scrim,
 *              8 handles, and live pixel + physical millimeter HUD badge (§2.3)
 *  - `mask_brush`: Tri-Zone paint/erase brush overlay canvas, live scaled cursor ring,
 *              and white-on-black mask DataURL export
 *  - `caliper`: 2-point millimeter scale ruler across model body part (`bodyRefPx`)
 *  - `relight`: interactive 360° virtual studio dome + glowing draggable light orb
 *               steering `(lightX, lightY)` at 60fps
 *  - `text`:   click-to-place vector typography trigger
 *  - `hand` / Spacebar / middle-drag pan + cursor-anchored wheel zoom
 *  - Global A/B Split-Wipe vertical divider handle drag (active in any tool)
 */

import {
  Canvas as LeaferCanvasNode,
  Ellipse,
  Group,
  Leafer,
  Line,
  Polygon,
  Rect,
  Text as LeaferText,
} from 'leafer-ui';
import type {
  CaliperMeasurement,
  LayerNode,
  LayerTransform,
  RoiBox,
  StudioDocument,
  ToolId,
  ViewportState,
} from '../../types/document';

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
  onHoverDocumentPoint?: (
    point: { docX: number; docY: number; screenX: number; screenY: number } | null,
  ) => void;
  /** Optional Tri-Zone mask brush change notification (white-on-black PNG DataURL). */
  onMaskChange?: (maskDataUrl: string) => void;
}

export interface OverlaySyncParams {
  document: StudioDocument;
  selectedLayerId: string | null;
  activeTool: ToolId;
  viewport: ViewportState;
}

export interface MaskBrushOptions {
  radiusPx?: number;
  mode?: 'paint' | 'erase';
}

type HandleId = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface Point2D {
  x: number;
  y: number;
}

interface LayerBoxInfo {
  width: number;
  height: number;
}

type ActiveGesture =
  | { kind: 'none' }
  | { kind: 'pan'; lastScreenX: number; lastScreenY: number }
  | { kind: 'split_wipe' }
  | { kind: 'relight' }
  | {
      kind: 'move_layer';
      layerId: string;
      startDocX: number;
      startDocY: number;
      initialTransform: LayerTransform;
      box: LayerBoxInfo;
    }
  | {
      kind: 'resize_layer';
      layerId: string;
      handle: HandleId;
      initialTransform: LayerTransform;
      box: LayerBoxInfo;
      anchorDoc: Point2D;
      cosR: number;
      sinR: number;
    }
  | {
      kind: 'rotate_layer';
      layerId: string;
      initialTransform: LayerTransform;
      box: LayerBoxInfo;
      centerDoc: Point2D;
      startAngleRad: number;
    }
  | {
      kind: 'draw_roi';
      anchorDocX: number;
      anchorDocY: number;
      baseRoi: Pick<RoiBox, 'jewelryMm' | 'bodyRefMm' | 'bodyRefPx'>;
    }
  | {
      kind: 'move_roi';
      startDocX: number;
      startDocY: number;
      initialRoi: RoiBox;
    }
  | {
      kind: 'resize_roi';
      handle: HandleId;
      initialRoi: RoiBox;
    }
  | {
      kind: 'caliper_draw';
      anchorDocX: number;
      anchorDocY: number;
      refMm: number;
    }
  | {
      kind: 'caliper_handle';
      endpoint: 'p1' | 'p2';
      initial: CaliperMeasurement;
    }
  | {
      kind: 'mask_brush';
      erase: boolean;
      lastDocX: number;
      lastDocY: number;
    };

const GOLD = '#e6c27a';
const GOLD_BRIGHT = '#f4d89b';
const GOLD_GLOW = 'rgba(230, 194, 122, 0.28)';
const CYAN = '#38bdf8';
const OBSIDIAN = '#0e0f13';
const PANEL_BG = 'rgba(15, 17, 24, 0.88)';
const HAIRLINE = '#2f3444';
const SNAP_THRESHOLD_SCREEN_PX = 6;
const HANDLE_HIT_RADIUS_PX = 9;
const ROTATE_STEM_PX = 24;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

function normalizeDeg(deg: number): number {
  let a = deg % 360;
  if (a > 180) a -= 360;
  if (a <= -180) a += 360;
  return a;
}

export class EditorOverlayCanvas {
  private readonly _container: HTMLElement;
  private readonly _callbacks: OverlayCallbacks;
  private readonly _hostEl: HTMLDivElement;
  private _leafer: Leafer | null = null;
  private _destroyed = false;

  private _width = 1;
  private _height = 1;

  // Current synced snapshot
  private _doc: StudioDocument | null = null;
  private _selectedLayerId: string | null = null;
  private _activeTool: ToolId = 'select';
  private _viewport: ViewportState = { panX: 0, panY: 0, zoom: 1 };

  // Retained Leafer groups rendered in deterministic screen-space layers
  private readonly _artboardGroup = new Group();
  private readonly _maskPreviewGroup = new Group();
  private readonly _vectorFramesGroup = new Group();
  private readonly _selectionGroup = new Group();
  private readonly _snapGuidesGroup = new Group();
  private readonly _roiGroup = new Group();
  private readonly _caliperGroup = new Group();
  private readonly _relightGroup = new Group();
  private readonly _splitWipeGroup = new Group();
  private readonly _cursorGroup = new Group();

  // Persistent Leafer Canvas node for Tri-Zone mask overlay
  private _maskLeaferCanvas: LeaferCanvasNode | null = null;
  private _maskBackingCanvas: HTMLCanvasElement | null = null;
  private _maskBackingCtx: CanvasRenderingContext2D | null = null;
  private _maskTintCanvas: HTMLCanvasElement | null = null;
  private _maskTintCtx: CanvasRenderingContext2D | null = null;
  private _hasMaskStrokes = false;
  private _maskDirty = false;

  private _brushRadiusPx = 24;
  private _brushMode: 'paint' | 'erase' = 'paint';

  // Pointer & modifier state
  private _gesture: ActiveGesture = { kind: 'none' };
  private _spaceHeld = false;
  private _shiftHeld = false;
  private _altHeld = false;
  private _pointerScreen: Point2D | null = null;
  private _hoveredLayerId: string | null = null;
  private _snapGuideX: number | null = null;
  private _snapGuideY: number | null = null;

  // Text measurement canvas (for crisp selection box dimensions on vector_text layers)
  private _measureCtx: CanvasRenderingContext2D | null = null;

  constructor(container: HTMLElement, callbacks: OverlayCallbacks) {
    this._container = container;
    this._callbacks = callbacks;

    const rect = container.getBoundingClientRect();
    this._width = Math.max(1, Math.round(rect.width || container.clientWidth || 800));
    this._height = Math.max(1, Math.round(rect.height || container.clientHeight || 600));

    // Create dedicated transparent overlay host on top of Pixi canvas
    const hostEl = document.createElement('div');
    hostEl.style.position = 'absolute';
    hostEl.style.inset = '0';
    hostEl.style.width = '100%';
    hostEl.style.height = '100%';
    hostEl.style.overflow = 'hidden';
    hostEl.style.touchAction = 'none';
    hostEl.style.userSelect = 'none';
    hostEl.style.zIndex = '10';
    this._container.appendChild(hostEl);
    this._hostEl = hostEl;

    // Initialize LeaferJS retained vector surface (viewport controlled strictly by us)
    const leafer = new Leafer({
      view: hostEl,
      width: this._width,
      height: this._height,
      fill: 'transparent',
      zoom: { disabled: true },
      move: { disabled: true },
      pointer: { preventDefaultMenu: true },
    });

    leafer.add(this._artboardGroup);
    leafer.add(this._maskPreviewGroup);
    leafer.add(this._vectorFramesGroup);
    leafer.add(this._selectionGroup);
    leafer.add(this._snapGuidesGroup);
    leafer.add(this._roiGroup);
    leafer.add(this._caliperGroup);
    leafer.add(this._relightGroup);
    leafer.add(this._splitWipeGroup);
    leafer.add(this._cursorGroup);

    this._leafer = leafer;

    const measureCanvas = document.createElement('canvas');
    this._measureCtx = measureCanvas.getContext('2d');

    this._bindEvents();
  }

  public syncState(params: OverlaySyncParams): void {
    if (this._destroyed) return;
    const prevDocW = this._doc?.width ?? 0;
    const prevDocH = this._doc?.height ?? 0;

    this._doc = params.document;
    this._selectedLayerId = params.selectedLayerId;
    this._activeTool = params.activeTool;
    this._viewport = { ...params.viewport };

    if (prevDocW !== params.document.width || prevDocH !== params.document.height) {
      this._ensureMaskBackingSize(params.document.width, params.document.height);
    }

    this._updateCursorStyle();
    this._renderAll();
  }

  public resize(width: number, height: number): void {
    this._width = Math.max(1, Math.round(width));
    this._height = Math.max(1, Math.round(height));
    if (this._destroyed || !this._leafer) return;

    this._leafer.resize({ width: this._width, height: this._height });
    this._renderAll();
  }

  public setBrushOptions(options: MaskBrushOptions): void {
    if (options.radiusPx !== undefined) {
      this._brushRadiusPx = clamp(options.radiusPx, 2, 200);
    }
    if (options.mode !== undefined) {
      this._brushMode = options.mode;
    }
    this._renderCursor();
  }

  public clearMask(): void {
    if (this._maskBackingCanvas && this._maskBackingCtx) {
      this._maskBackingCtx.fillStyle = '#000000';
      this._maskBackingCtx.fillRect(
        0,
        0,
        this._maskBackingCanvas.width,
        this._maskBackingCanvas.height,
      );
    }
    if (this._maskTintCanvas && this._maskTintCtx) {
      this._maskTintCtx.clearRect(
        0,
        0,
        this._maskTintCanvas.width,
        this._maskTintCanvas.height,
      );
    }
    this._hasMaskStrokes = false;
    this._maskDirty = true;
    this._renderMaskPreview();
    const url = this.getMaskDataUrl();
    if (url) this._callbacks.onMaskChange?.(url);
  }

  public getMaskDataUrl(): string | null {
    if (!this._maskBackingCanvas) return null;
    return this._maskBackingCanvas.toDataURL('image/png');
  }

  public destroy(): void {
    if (this._destroyed) return;
    this._destroyed = true;

    this._unbindEvents();

    if (this._leafer) {
      this._leafer.destroy(true);
      this._leafer = null;
    }
    if (this._hostEl.parentElement === this._container) {
      this._container.removeChild(this._hostEl);
    }

    this._maskLeaferCanvas = null;
    this._maskBackingCanvas = null;
    this._maskBackingCtx = null;
    this._maskTintCanvas = null;
    this._maskTintCtx = null;
    this._measureCtx = null;
  }

  /* ==========================================================================
   * Exact Frozen Dual-Canvas Coordinate Mapping (§2.1)
   * ========================================================================== */

  private _docToScreen(docX: number, docY: number): Point2D {
    const docW = this._doc?.width ?? 1024;
    const docH = this._doc?.height ?? 1024;
    const { panX, panY, zoom } = this._viewport;
    return {
      x: this._width / 2 + panX + (docX - docW / 2) * zoom,
      y: this._height / 2 + panY + (docY - docH / 2) * zoom,
    };
  }

  private _screenToDoc(screenX: number, screenY: number): Point2D {
    const docW = this._doc?.width ?? 1024;
    const docH = this._doc?.height ?? 1024;
    const { panX, panY, zoom } = this._viewport;
    return {
      x: (screenX - this._width / 2 - panX) / zoom + docW / 2,
      y: (screenY - this._height / 2 - panY) / zoom + docH / 2,
    };
  }

  private _getEventScreenPoint(e: PointerEvent | WheelEvent): Point2D {
    const rect = this._hostEl.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  /* ==========================================================================
   * Layer Geometry & Rotated Hit-Testing (§2.2 Top-Left Origin, CW Degrees)
   * ========================================================================== */

  private _getLayerIntrinsicBox(layer: LayerNode): LayerBoxInfo {
    if (layer.type === 'vector_text' && layer.textData) {
      const td = layer.textData;
      const lines = td.text.split('\n');
      const pad = td.padding ?? 0;
      let maxLineW = td.fontSize * 2;

      if (this._measureCtx) {
        this._measureCtx.font = `${td.fontWeight} ${td.fontSize}px ${td.fontFamily}`;
        maxLineW = 0;
        for (const line of lines) {
          const metrics = this._measureCtx.measureText(line);
          const extraSpacing = Math.max(0, line.length - 1) * td.letterSpacing;
          maxLineW = Math.max(maxLineW, metrics.width + extraSpacing);
        }
      }

      const lineH = td.fontSize * td.lineHeight;
      return {
        width: Math.max(24, Math.ceil(maxLineW + pad * 2)),
        height: Math.max(20, Math.ceil(lines.length * lineH + pad * 2)),
      };
    }

    if (layer.naturalWidth && layer.naturalHeight) {
      return { width: layer.naturalWidth, height: layer.naturalHeight };
    }

    if (layer.role === 'background') {
      return {
        width: this._doc?.width ?? 1024,
        height: this._doc?.height ?? 1024,
      };
    }

    return { width: 512, height: 512 };
  }

  /** Transform local unscaled point (lx, ly) inside layer -> document coordinates. */
  private _localToDoc(t: LayerTransform, lx: number, ly: number): Point2D {
    const rad = degToRad(t.rotation);
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const sx = lx * t.scaleX;
    const sy = ly * t.scaleY;
    return {
      x: t.x + sx * cos - sy * sin,
      y: t.y + sx * sin + sy * cos,
    };
  }

  /** Inverse transform document coordinates -> local unscaled layer space. */
  private _docToLocal(t: LayerTransform, docX: number, docY: number): Point2D {
    const dx = docX - t.x;
    const dy = docY - t.y;
    const rad = degToRad(t.rotation);
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const rx = dx * cos + dy * sin;
    const ry = -dx * sin + dy * cos;
    return {
      x: rx / (Math.abs(t.scaleX) > 1e-4 ? t.scaleX : 1),
      y: ry / (Math.abs(t.scaleY) > 1e-4 ? t.scaleY : 1),
    };
  }

  private _getLayerCornersScreen(layer: LayerNode): [Point2D, Point2D, Point2D, Point2D] {
    const box = this._getLayerIntrinsicBox(layer);
    const t = layer.transform;
    const tl = this._localToDoc(t, 0, 0);
    const tr = this._localToDoc(t, box.width, 0);
    const br = this._localToDoc(t, box.width, box.height);
    const bl = this._localToDoc(t, 0, box.height);
    return [
      this._docToScreen(tl.x, tl.y),
      this._docToScreen(tr.x, tr.y),
      this._docToScreen(br.x, br.y),
      this._docToScreen(bl.x, bl.y),
    ];
  }

  private _getLayerHandleScreenPositions(layer: LayerNode): {
    handles: Record<HandleId, Point2D>;
    rotateHandle: Point2D;
    topMid: Point2D;
  } {
    const box = this._getLayerIntrinsicBox(layer);
    const t = layer.transform;
    const w = box.width;
    const h = box.height;

    const pt = (lx: number, ly: number): Point2D => {
      const d = this._localToDoc(t, lx, ly);
      return this._docToScreen(d.x, d.y);
    };

    const nw = pt(0, 0);
    const n = pt(w * 0.5, 0);
    const ne = pt(w, 0);
    const e = pt(w, h * 0.5);
    const se = pt(w, h);
    const s = pt(w * 0.5, h);
    const sw = pt(0, h);
    const west = pt(0, h * 0.5);

    // Outward normal from top edge for the rotation knob
    const edgeDx = ne.x - nw.x;
    const edgeDy = ne.y - nw.y;
    const edgeLen = Math.hypot(edgeDx, edgeDy) || 1;
    // Perpendicular pointing "up" relative to top edge in screen coords
    const outX = edgeDy / edgeLen;
    const outY = -edgeDx / edgeLen;

    const rotateHandle: Point2D = {
      x: n.x + outX * ROTATE_STEM_PX,
      y: n.y + outY * ROTATE_STEM_PX,
    };

    return {
      handles: { nw, n, ne, e, se, s, sw, w: west },
      rotateHandle,
      topMid: n,
    };
  }

  private _hitTestLayerAtDocPoint(docX: number, docY: number): LayerNode | null {
    if (!this._doc) return null;
    // Traverse top-most -> bottom-most
    for (let i = this._doc.layers.length - 1; i >= 0; i--) {
      const layer = this._doc.layers[i]!;
      if (!layer.visible || layer.type === 'adjustment') continue;
      const box = this._getLayerIntrinsicBox(layer);
      const local = this._docToLocal(layer.transform, docX, docY);
      if (local.x >= 0 && local.x <= box.width && local.y >= 0 && local.y <= box.height) {
        return layer;
      }
    }
    return null;
  }

  private _hitTestSelectedLayerHandles(
    screenPt: Point2D,
  ): { kind: 'rotate' } | { kind: 'resize'; handle: HandleId } | null {
    const layer = this._getSelectedEditableLayer();
    if (!layer) return null;

    const { handles, rotateHandle } = this._getLayerHandleScreenPositions(layer);
    if (Math.hypot(screenPt.x - rotateHandle.x, screenPt.y - rotateHandle.y) <= HANDLE_HIT_RADIUS_PX + 2) {
      return { kind: 'rotate' };
    }

    const order: HandleId[] = ['nw', 'ne', 'se', 'sw', 'n', 'e', 's', 'w'];
    for (const id of order) {
      const hp = handles[id];
      if (Math.hypot(screenPt.x - hp.x, screenPt.y - hp.y) <= HANDLE_HIT_RADIUS_PX) {
        return { kind: 'resize', handle: id };
      }
    }
    return null;
  }

  private _getSelectedEditableLayer(): LayerNode | null {
    if (!this._doc || !this._selectedLayerId) return null;
    const found = this._doc.layers.find((l) => l.id === this._selectedLayerId);
    if (!found || !found.visible || found.type === 'adjustment') return null;
    return found;
  }

  /* ==========================================================================
   * Split-Wipe, ROI, Caliper & Relight Hit Testing
   * ========================================================================== */

  private _hitTestSplitWipe(screenPt: Point2D): boolean {
    if (!this._doc || !this._doc.splitWipeEnabled) return false;
    const splitDocX = this._doc.width * clamp(this._doc.splitWipeRatio, 0, 1);
    const top = this._docToScreen(splitDocX, 0);
    const bot = this._docToScreen(splitDocX, this._doc.height);
    if (screenPt.y < top.y - 24 || screenPt.y > bot.y + 24) return false;
    return Math.abs(screenPt.x - top.x) <= 14;
  }

  private _getRoiHandlesScreen(roi: RoiBox): Record<HandleId, Point2D> {
    const p = (dx: number, dy: number): Point2D => this._docToScreen(dx, dy);
    return {
      nw: p(roi.x, roi.y),
      n: p(roi.x + roi.width * 0.5, roi.y),
      ne: p(roi.x + roi.width, roi.y),
      e: p(roi.x + roi.width, roi.y + roi.height * 0.5),
      se: p(roi.x + roi.width, roi.y + roi.height),
      s: p(roi.x + roi.width * 0.5, roi.y + roi.height),
      sw: p(roi.x, roi.y + roi.height),
      w: p(roi.x, roi.y + roi.height * 0.5),
    };
  }

  private _hitTestRoi(screenPt: Point2D): { kind: 'handle'; handle: HandleId } | { kind: 'inside' } | null {
    const roi = this._doc?.roiBox;
    if (!roi) return null;
    const handles = this._getRoiHandlesScreen(roi);
    const order: HandleId[] = ['nw', 'ne', 'se', 'sw', 'n', 'e', 's', 'w'];
    for (const h of order) {
      const pt = handles[h];
      if (Math.hypot(screenPt.x - pt.x, screenPt.y - pt.y) <= HANDLE_HIT_RADIUS_PX + 1) {
        return { kind: 'handle', handle: h };
      }
    }
    const tl = handles.nw;
    const br = handles.se;
    if (screenPt.x >= tl.x && screenPt.x <= br.x && screenPt.y >= tl.y && screenPt.y <= br.y) {
      return { kind: 'inside' };
    }
    return null;
  }

  private _hitTestCaliperHandle(screenPt: Point2D): 'p1' | 'p2' | null {
    const cal = this._doc?.caliper;
    if (!cal) return null;
    const s1 = this._docToScreen(cal.x1, cal.y1);
    const s2 = this._docToScreen(cal.x2, cal.y2);
    if (Math.hypot(screenPt.x - s1.x, screenPt.y - s1.y) <= 12) return 'p1';
    if (Math.hypot(screenPt.x - s2.x, screenPt.y - s2.y) <= 12) return 'p2';
    return null;
  }

  /* ==========================================================================
   * DOM Event Wiring (Pointer Capture, Wheel Zoom, Spacebar Pan)
   * ========================================================================== */

  private _bindEvents(): void {
    this._hostEl.addEventListener('pointerdown', this._onPointerDown);
    this._hostEl.addEventListener('pointermove', this._onPointerMove);
    this._hostEl.addEventListener('pointerup', this._onPointerUp);
    this._hostEl.addEventListener('pointercancel', this._onPointerUp);
    this._hostEl.addEventListener('pointerleave', this._onPointerLeave);
    this._hostEl.addEventListener('wheel', this._onWheel, { passive: false });
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onWindowBlur);
  }

  private _unbindEvents(): void {
    this._hostEl.removeEventListener('pointerdown', this._onPointerDown);
    this._hostEl.removeEventListener('pointermove', this._onPointerMove);
    this._hostEl.removeEventListener('pointerup', this._onPointerUp);
    this._hostEl.removeEventListener('pointercancel', this._onPointerUp);
    this._hostEl.removeEventListener('pointerleave', this._onPointerLeave);
    this._hostEl.removeEventListener('wheel', this._onWheel);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onWindowBlur);
  }

  private readonly _onWindowBlur = (): void => {
    this._spaceHeld = false;
    this._shiftHeld = false;
    this._altHeld = false;
    if (this._gesture.kind === 'pan') {
      this._gesture = { kind: 'none' };
    }
    this._updateCursorStyle();
  };

  private readonly _onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Space' && !this._isEditableFocus(e.target)) {
      this._spaceHeld = true;
      this._updateCursorStyle();
    }
    if (e.key === 'Shift') this._shiftHeld = true;
    if (e.key === 'Alt') {
      this._altHeld = true;
      if (this._activeTool === 'mask_brush') this._renderCursor();
    }
  };

  private readonly _onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'Space') {
      this._spaceHeld = false;
      this._updateCursorStyle();
    }
    if (e.key === 'Shift') this._shiftHeld = false;
    if (e.key === 'Alt') {
      this._altHeld = false;
      if (this._activeTool === 'mask_brush') this._renderCursor();
    }
  };

  private _isEditableFocus(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  private readonly _onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const screenPt = this._getEventScreenPoint(e);
    // Smooth zoom factor across trackpad pinch and mouse wheel
    const delta = clamp(-e.deltaY, -180, 180);
    const factor = Math.exp(delta * 0.0022);
    this._callbacks.onZoomViewport(factor, screenPt.x, screenPt.y);
  };

  private readonly _onPointerLeave = (): void => {
    this._pointerScreen = null;
    this._hoveredLayerId = null;
    this._callbacks.onHoverDocumentPoint?.(null);
    this._renderCursor();
    this._renderVectorFrames();
  };

  private readonly _onPointerDown = (e: PointerEvent): void => {
    if (!this._doc || this._destroyed) return;
    const screenPt = this._getEventScreenPoint(e);
    const docPt = this._screenToDoc(screenPt.x, screenPt.y);
    this._pointerScreen = screenPt;
    this._shiftHeld = e.shiftKey;
    this._altHeld = e.altKey;

    try {
      this._hostEl.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointerId
    }

    // 1. Universal Pan (middle button, hand tool, or holding Space)
    if (e.button === 1 || this._activeTool === 'hand' || this._spaceHeld) {
      this._gesture = { kind: 'pan', lastScreenX: screenPt.x, lastScreenY: screenPt.y };
      this._updateCursorStyle();
      return;
    }

    if (e.button !== 0) return;

    // 2. Universal A/B Split-Wipe Divider grab (highest priority when active)
    if (this._hitTestSplitWipe(screenPt)) {
      this._gesture = { kind: 'split_wipe' };
      this._updateSplitWipeFromDocX(docPt.x);
      return;
    }

    // 3. Tool-specific interaction routing
    switch (this._activeTool) {
      case 'relight': {
        this._gesture = { kind: 'relight' };
        this._updateLightFromDocPoint(docPt.x, docPt.y);
        return;
      }

      case 'text': {
        const clampedX = clamp(docPt.x, 0, this._doc.width);
        const clampedY = clamp(docPt.y, 0, this._doc.height);
        this._callbacks.onRequestAddText(Math.round(clampedX), Math.round(clampedY));
        return;
      }

      case 'roi': {
        const roiHit = this._hitTestRoi(screenPt);
        if (roiHit && this._doc.roiBox) {
          if (roiHit.kind === 'handle') {
            this._gesture = {
              kind: 'resize_roi',
              handle: roiHit.handle,
              initialRoi: { ...this._doc.roiBox },
            };
          } else {
            this._gesture = {
              kind: 'move_roi',
              startDocX: docPt.x,
              startDocY: docPt.y,
              initialRoi: { ...this._doc.roiBox },
            };
          }
          return;
        }

        // Start drawing a fresh ROI wearing box inheriting physical scale defaults
        const activeLayer = this._getSelectedEditableLayer();
        const prevRoi = this._doc.roiBox;
        const caliperSpan = this._doc.caliper
          ? Math.hypot(
              this._doc.caliper.x2 - this._doc.caliper.x1,
              this._doc.caliper.y2 - this._doc.caliper.y1,
            )
          : 0;
        const baseRoi = {
          jewelryMm: prevRoi?.jewelryMm ?? activeLayer?.realWidthMm ?? 14.5,
          bodyRefMm: prevRoi?.bodyRefMm ?? this._doc.caliper?.refMm ?? 16,
          bodyRefPx:
            caliperSpan > 4
              ? Number(caliperSpan.toFixed(1))
              : (prevRoi?.bodyRefPx ?? 185),
        };
        const ax = clamp(docPt.x, 0, this._doc.width);
        const ay = clamp(docPt.y, 0, this._doc.height);
        this._gesture = { kind: 'draw_roi', anchorDocX: ax, anchorDocY: ay, baseRoi };
        this._callbacks.onChangeRoiBox({
          x: Math.round(ax),
          y: Math.round(ay),
          width: 4,
          height: 4,
          ...baseRoi,
        });
        return;
      }

      case 'caliper': {
        const calHandle = this._hitTestCaliperHandle(screenPt);
        if (calHandle && this._doc.caliper) {
          this._gesture = {
            kind: 'caliper_handle',
            endpoint: calHandle,
            initial: { ...this._doc.caliper },
          };
          return;
        }
        const refMm = this._doc.caliper?.refMm ?? this._doc.roiBox?.bodyRefMm ?? 16;
        this._gesture = {
          kind: 'caliper_draw',
          anchorDocX: docPt.x,
          anchorDocY: docPt.y,
          refMm,
        };
        this._callbacks.onChangeCaliper({
          x1: Math.round(docPt.x),
          y1: Math.round(docPt.y),
          x2: Math.round(docPt.x),
          y2: Math.round(docPt.y),
          refMm,
        });
        return;
      }

      case 'mask_brush': {
        const erase = this._brushMode === 'erase' || e.altKey;
        this._ensureMaskBackingSize(this._doc.width, this._doc.height);
        this._gesture = {
          kind: 'mask_brush',
          erase,
          lastDocX: docPt.x,
          lastDocY: docPt.y,
        };
        this._paintMaskSegment(docPt.x, docPt.y, docPt.x, docPt.y, erase);
        this._renderMaskPreview();
        return;
      }

      case 'select': {
        // 3a. Check active layer transform handles first
        const selected = this._getSelectedEditableLayer();
        if (selected && !selected.locked) {
          const handleHit = this._hitTestSelectedLayerHandles(screenPt);
          if (handleHit) {
            const box = this._getLayerIntrinsicBox(selected);
            const initT = { ...selected.transform };
            if (handleHit.kind === 'rotate') {
              const centerDoc = this._localToDoc(initT, box.width * 0.5, box.height * 0.5);
              const startAngleRad = Math.atan2(docPt.y - centerDoc.y, docPt.x - centerDoc.x);
              this._gesture = {
                kind: 'rotate_layer',
                layerId: selected.id,
                initialTransform: initT,
                box,
                centerDoc,
                startAngleRad,
              };
              return;
            }
            // Resize handle: keep opposite corner/edge anchored in document space!
            const opp = this._oppositeLocalPoint(handleHit.handle, box.width, box.height);
            const anchorDoc = this._localToDoc(initT, opp.x, opp.y);
            const rad = degToRad(initT.rotation);
            this._gesture = {
              kind: 'resize_layer',
              layerId: selected.id,
              handle: handleHit.handle,
              initialTransform: initT,
              box,
              anchorDoc,
              cosR: Math.cos(rad),
              sinR: Math.sin(rad),
            };
            return;
          }
        }

        // 3b. Hit-test layers top-to-bottom
        const hitLayer = this._hitTestLayerAtDocPoint(docPt.x, docPt.y);
        if (hitLayer) {
          if (hitLayer.id !== this._selectedLayerId) {
            this._callbacks.onSelectLayer(hitLayer.id);
          }
          if (!hitLayer.locked) {
            this._gesture = {
              kind: 'move_layer',
              layerId: hitLayer.id,
              startDocX: docPt.x,
              startDocY: docPt.y,
              initialTransform: { ...hitLayer.transform },
              box: this._getLayerIntrinsicBox(hitLayer),
            };
          }
        } else {
          this._callbacks.onSelectLayer(null);
        }
        return;
      }
    }
  };

  private readonly _onPointerMove = (e: PointerEvent): void => {
    if (!this._doc || this._destroyed) return;
    const screenPt = this._getEventScreenPoint(e);
    const docPt = this._screenToDoc(screenPt.x, screenPt.y);
    this._pointerScreen = screenPt;
    this._shiftHeld = e.shiftKey;
    this._altHeld = e.altKey;

    this._callbacks.onHoverDocumentPoint?.({
      docX: Number(docPt.x.toFixed(1)),
      docY: Number(docPt.y.toFixed(1)),
      screenX: Number(screenPt.x.toFixed(1)),
      screenY: Number(screenPt.y.toFixed(1)),
    });

    if (this._gesture.kind === 'none') {
      this._updateHoverFeedback(screenPt, docPt);
      if (this._activeTool === 'mask_brush') {
        this._renderCursor();
      }
      return;
    }

    switch (this._gesture.kind) {
      case 'pan': {
        const dx = screenPt.x - this._gesture.lastScreenX;
        const dy = screenPt.y - this._gesture.lastScreenY;
        this._gesture.lastScreenX = screenPt.x;
        this._gesture.lastScreenY = screenPt.y;
        if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
          this._callbacks.onPanViewport(dx, dy);
        }
        break;
      }

      case 'split_wipe': {
        this._updateSplitWipeFromDocX(docPt.x);
        break;
      }

      case 'relight': {
        this._updateLightFromDocPoint(docPt.x, docPt.y);
        break;
      }

      case 'move_layer': {
        const g = this._gesture;
        let nextX = g.initialTransform.x + (docPt.x - g.startDocX);
        let nextY = g.initialTransform.y + (docPt.y - g.startDocY);

        // Smart center & edge snapping (hold Alt to bypass)
        this._snapGuideX = null;
        this._snapGuideY = null;
        if (!this._altHeld) {
          const snapped = this._computeLayerSnap(nextX, nextY, g.initialTransform, g.box);
          nextX = snapped.x;
          nextY = snapped.y;
          this._snapGuideX = snapped.guideX;
          this._snapGuideY = snapped.guideY;
        }

        this._callbacks.onTransformLayer(g.layerId, {
          ...g.initialTransform,
          x: Math.round(nextX * 10) / 10,
          y: Math.round(nextY * 10) / 10,
        });
        this._renderSnapGuides();
        break;
      }

      case 'resize_layer': {
        const nextTransform = this._computeResizedLayerTransform(this._gesture, docPt);
        this._callbacks.onTransformLayer(this._gesture.layerId, nextTransform);
        break;
      }

      case 'rotate_layer': {
        const g = this._gesture;
        const curAngle = Math.atan2(docPt.y - g.centerDoc.y, docPt.x - g.centerDoc.x);
        let nextDeg = normalizeDeg(
          g.initialTransform.rotation + radToDeg(curAngle - g.startAngleRad),
        );
        if (this._shiftHeld) {
          nextDeg = Math.round(nextDeg / 15) * 15;
        }
        // Keep layer center pinned at g.centerDoc while rotating around top-left origin
        const rad = degToRad(nextDeg);
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const halfW = g.box.width * 0.5 * g.initialTransform.scaleX;
        const halfH = g.box.height * 0.5 * g.initialTransform.scaleY;
        const nextX = g.centerDoc.x - (halfW * cos - halfH * sin);
        const nextY = g.centerDoc.y - (halfW * sin + halfH * cos);

        this._callbacks.onTransformLayer(g.layerId, {
          ...g.initialTransform,
          x: Math.round(nextX * 10) / 10,
          y: Math.round(nextY * 10) / 10,
          rotation: Math.round(nextDeg * 10) / 10,
        });
        break;
      }

      case 'draw_roi': {
        const g = this._gesture;
        const cx = clamp(docPt.x, 0, this._doc.width);
        const cy = clamp(docPt.y, 0, this._doc.height);
        const x = Math.min(g.anchorDocX, cx);
        const y = Math.min(g.anchorDocY, cy);
        const width = Math.max(8, Math.abs(cx - g.anchorDocX));
        const height = Math.max(8, Math.abs(cy - g.anchorDocY));
        this._callbacks.onChangeRoiBox({
          x: Math.round(x),
          y: Math.round(y),
          width: Math.round(width),
          height: Math.round(height),
          ...g.baseRoi,
        });
        break;
      }

      case 'move_roi': {
        const g = this._gesture;
        const nx = clamp(
          g.initialRoi.x + (docPt.x - g.startDocX),
          0,
          Math.max(0, this._doc.width - g.initialRoi.width),
        );
        const ny = clamp(
          g.initialRoi.y + (docPt.y - g.startDocY),
          0,
          Math.max(0, this._doc.height - g.initialRoi.height),
        );
        this._callbacks.onChangeRoiBox({
          ...g.initialRoi,
          x: Math.round(nx),
          y: Math.round(ny),
        });
        break;
      }

      case 'resize_roi': {
        const g = this._gesture;
        const r = g.initialRoi;
        let left = r.x;
        let top = r.y;
        let right = r.x + r.width;
        let bottom = r.y + r.height;
        const cx = clamp(docPt.x, 0, this._doc.width);
        const cy = clamp(docPt.y, 0, this._doc.height);

        if (g.handle.includes('w')) left = Math.min(cx, right - 16);
        if (g.handle.includes('e')) right = Math.max(cx, left + 16);
        if (g.handle.includes('n')) top = Math.min(cy, bottom - 16);
        if (g.handle.includes('s')) bottom = Math.max(cy, top + 16);

        this._callbacks.onChangeRoiBox({
          ...r,
          x: Math.round(left),
          y: Math.round(top),
          width: Math.round(right - left),
          height: Math.round(bottom - top),
        });
        break;
      }

      case 'caliper_draw': {
        const g = this._gesture;
        let x2 = docPt.x;
        let y2 = docPt.y;
        if (this._shiftHeld) {
          const dx = x2 - g.anchorDocX;
          const dy = y2 - g.anchorDocY;
          if (Math.abs(dx) > Math.abs(dy)) y2 = g.anchorDocY;
          else x2 = g.anchorDocX;
        }
        this._callbacks.onChangeCaliper({
          x1: Math.round(g.anchorDocX * 10) / 10,
          y1: Math.round(g.anchorDocY * 10) / 10,
          x2: Math.round(x2 * 10) / 10,
          y2: Math.round(y2 * 10) / 10,
          refMm: g.refMm,
        });
        break;
      }

      case 'caliper_handle': {
        const g = this._gesture;
        const next: CaliperMeasurement = { ...g.initial };
        if (g.endpoint === 'p1') {
          next.x1 = Math.round(docPt.x * 10) / 10;
          next.y1 = Math.round(docPt.y * 10) / 10;
        } else {
          next.x2 = Math.round(docPt.x * 10) / 10;
          next.y2 = Math.round(docPt.y * 10) / 10;
        }
        this._callbacks.onChangeCaliper(next);
        break;
      }

      case 'mask_brush': {
        const g = this._gesture;
        this._paintMaskSegment(g.lastDocX, g.lastDocY, docPt.x, docPt.y, g.erase);
        g.lastDocX = docPt.x;
        g.lastDocY = docPt.y;
        this._renderMaskPreview();
        this._renderCursor();
        break;
      }
    }
  };

  private readonly _onPointerUp = (e: PointerEvent): void => {
    try {
      if (this._hostEl.hasPointerCapture(e.pointerId)) {
        this._hostEl.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore synthetic events
    }

    const finished = this._gesture;
    this._gesture = { kind: 'none' };
    this._snapGuideX = null;
    this._snapGuideY = null;
    this._renderSnapGuides();
    this._updateCursorStyle();

    if (finished.kind === 'mask_brush') {
      const url = this.getMaskDataUrl();
      if (url) this._callbacks.onMaskChange?.(url);
    } else if (finished.kind === 'caliper_draw' || finished.kind === 'caliper_handle') {
      // Sync measured bodyRefPx into existing ROI box if present so physical scale updates live
      if (this._doc?.caliper && this._doc.roiBox) {
        const span = Math.hypot(
          this._doc.caliper.x2 - this._doc.caliper.x1,
          this._doc.caliper.y2 - this._doc.caliper.y1,
        );
        if (span >= 4) {
          this._callbacks.onChangeRoiBox({
            ...this._doc.roiBox,
            bodyRefPx: Number(span.toFixed(1)),
            bodyRefMm: this._doc.caliper.refMm,
          });
        }
      }
    }
  };

  private _updateSplitWipeFromDocX(docX: number): void {
    if (!this._doc) return;
    const ratio = clamp(docX / Math.max(1, this._doc.width), 0.02, 0.98);
    this._callbacks.onChangeSplitWipe(Number(ratio.toFixed(4)));
  }

  private _updateLightFromDocPoint(docX: number, docY: number): void {
    if (!this._doc) return;
    const radius = Math.min(this._doc.width, this._doc.height) * 0.42;
    const lx = clamp((docX - this._doc.width * 0.5) / radius, -1, 1);
    const ly = clamp((docY - this._doc.height * 0.5) / radius, -1, 1);
    this._callbacks.onChangeLightDirection(
      Number(lx.toFixed(3)),
      Number(ly.toFixed(3)),
    );
  }

  private _oppositeLocalPoint(handle: HandleId, w: number, h: number): Point2D {
    return {
      x: handle.includes('w') ? w : handle.includes('e') ? 0 : w * 0.5,
      y: handle.includes('n') ? h : handle.includes('s') ? 0 : h * 0.5,
    };
  }

  private _computeResizedLayerTransform(
    g: Extract<ActiveGesture, { kind: 'resize_layer' }>,
    docPt: Point2D,
  ): LayerTransform {
    // Vector from anchor to pointer in rotated layer-aligned space
    const dx = docPt.x - g.anchorDoc.x;
    const dy = docPt.y - g.anchorDoc.y;
    const projX = dx * g.cosR + dy * g.sinR;
    const projY = -dx * g.sinR + dy * g.cosR;

    let nextScaleX = g.initialTransform.scaleX;
    let nextScaleY = g.initialTransform.scaleY;

    const minScale = 0.04;
    const signX = g.handle.includes('w') ? -1 : 1;
    const signY = g.handle.includes('n') ? -1 : 1;

    if (g.handle.includes('e') || g.handle.includes('w')) {
      nextScaleX = Math.max(minScale, (projX * signX) / Math.max(1, g.box.width));
    }
    if (g.handle.includes('n') || g.handle.includes('s')) {
      nextScaleY = Math.max(minScale, (projY * signY) / Math.max(1, g.box.height));
    }

    // Proportional lock on corner handles or when Shift is held
    const isCorner = g.handle.length === 2;
    if (isCorner || this._shiftHeld) {
      const ratioX = nextScaleX / Math.max(1e-4, g.initialTransform.scaleX);
      const ratioY = nextScaleY / Math.max(1e-4, g.initialTransform.scaleY);
      const uniform = Math.abs(ratioX - 1) >= Math.abs(ratioY - 1) ? ratioX : ratioY;
      nextScaleX = Math.max(minScale, g.initialTransform.scaleX * uniform);
      nextScaleY = Math.max(minScale, g.initialTransform.scaleY * uniform);
    }

    // Recompute top-left (x, y) so anchor local point stays locked at g.anchorDoc
    const opp = this._oppositeLocalPoint(g.handle, g.box.width, g.box.height);
    const sx = opp.x * nextScaleX;
    const sy = opp.y * nextScaleY;
    const nextX = g.anchorDoc.x - (sx * g.cosR - sy * g.sinR);
    const nextY = g.anchorDoc.y - (sx * g.sinR + sy * g.cosR);

    return {
      ...g.initialTransform,
      x: Math.round(nextX * 10) / 10,
      y: Math.round(nextY * 10) / 10,
      scaleX: Number(nextScaleX.toFixed(4)),
      scaleY: Number(nextScaleY.toFixed(4)),
    };
  }

  private _computeLayerSnap(
    nextX: number,
    nextY: number,
    initT: LayerTransform,
    box: LayerBoxInfo,
  ): { x: number; y: number; guideX: number | null; guideY: number | null } {
    if (!this._doc) return { x: nextX, y: nextY, guideX: null, guideY: null };
    const threshDoc = SNAP_THRESHOLD_SCREEN_PX / Math.max(0.1, this._viewport.zoom);
    const tempT: LayerTransform = { ...initT, x: nextX, y: nextY };
    const center = this._localToDoc(tempT, box.width * 0.5, box.height * 0.5);

    const docCenterX = this._doc.width * 0.5;
    const docCenterY = this._doc.height * 0.5;

    let outX = nextX;
    let outY = nextY;
    let guideX: number | null = null;
    let guideY: number | null = null;

    if (Math.abs(center.x - docCenterX) <= threshDoc) {
      outX += docCenterX - center.x;
      guideX = docCenterX;
    } else if (Math.abs(nextX) <= threshDoc) {
      outX = 0;
      guideX = 0;
    } else if (Math.abs(nextX + box.width * initT.scaleX - this._doc.width) <= threshDoc) {
      outX = this._doc.width - box.width * initT.scaleX;
      guideX = this._doc.width;
    }

    if (Math.abs(center.y - docCenterY) <= threshDoc) {
      outY += docCenterY - center.y;
      guideY = docCenterY;
    } else if (Math.abs(nextY) <= threshDoc) {
      outY = 0;
      guideY = 0;
    } else if (Math.abs(nextY + box.height * initT.scaleY - this._doc.height) <= threshDoc) {
      outY = this._doc.height - box.height * initT.scaleY;
      guideY = this._doc.height;
    }

    return { x: outX, y: outY, guideX, guideY };
  }

  private _updateHoverFeedback(screenPt: Point2D, docPt: Point2D): void {
    // Dynamic cursor feedback across split-wipe, handles, and tools
    if (this._spaceHeld || this._activeTool === 'hand') {
      this._hostEl.style.cursor = 'grab';
      return;
    }
    if (this._hitTestSplitWipe(screenPt)) {
      this._hostEl.style.cursor = 'ew-resize';
      return;
    }

    if (this._activeTool === 'select') {
      const handleHit = this._hitTestSelectedLayerHandles(screenPt);
      if (handleHit) {
        this._hostEl.style.cursor =
          handleHit.kind === 'rotate' ? 'grab' : this._cursorForHandle(handleHit.handle);
      } else {
        const hit = this._hitTestLayerAtDocPoint(docPt.x, docPt.y);
        const nextHover = hit?.id ?? null;
        if (nextHover !== this._hoveredLayerId) {
          this._hoveredLayerId = nextHover;
          this._renderVectorFrames();
        }
        this._hostEl.style.cursor = hit && !hit.locked ? 'move' : 'default';
      }
      return;
    }

    if (this._activeTool === 'roi') {
      const hit = this._hitTestRoi(screenPt);
      if (hit?.kind === 'handle') {
        this._hostEl.style.cursor = this._cursorForHandle(hit.handle);
      } else if (hit?.kind === 'inside') {
        this._hostEl.style.cursor = 'move';
      } else {
        this._hostEl.style.cursor = 'crosshair';
      }
      return;
    }

    if (this._activeTool === 'caliper') {
      const h = this._hitTestCaliperHandle(screenPt);
      this._hostEl.style.cursor = h ? 'pointer' : 'crosshair';
      return;
    }

    if (this._activeTool === 'relight') {
      this._hostEl.style.cursor = 'pointer';
      return;
    }

    if (this._activeTool === 'mask_brush') {
      this._hostEl.style.cursor = 'none';
      return;
    }

    if (this._activeTool === 'text') {
      this._hostEl.style.cursor = 'text';
      return;
    }

    this._hostEl.style.cursor = 'default';
  }

  private _cursorForHandle(h: HandleId): string {
    switch (h) {
      case 'nw':
      case 'se':
        return 'nwse-resize';
      case 'ne':
      case 'sw':
        return 'nesw-resize';
      case 'n':
      case 's':
        return 'ns-resize';
      case 'e':
      case 'w':
        return 'ew-resize';
    }
  }

  private _updateCursorStyle(): void {
    if (this._gesture.kind === 'pan') {
      this._hostEl.style.cursor = 'grabbing';
      return;
    }
    if (this._spaceHeld || this._activeTool === 'hand') {
      this._hostEl.style.cursor = 'grab';
      return;
    }
    if (this._activeTool === 'mask_brush') {
      this._hostEl.style.cursor = 'none';
      return;
    }
    if (this._activeTool === 'roi' || this._activeTool === 'caliper') {
      this._hostEl.style.cursor = 'crosshair';
      return;
    }
    if (this._activeTool === 'text') {
      this._hostEl.style.cursor = 'text';
      return;
    }
    if (this._activeTool === 'relight') {
      this._hostEl.style.cursor = 'pointer';
      return;
    }
    this._hostEl.style.cursor = 'default';
  }

  /* ==========================================================================
   * Tri-Zone Mask Brush Offscreen Buffer
   * ========================================================================== */

  private _ensureMaskBackingSize(docW: number, docH: number): void {
    if (
      this._maskBackingCanvas &&
      this._maskBackingCanvas.width === docW &&
      this._maskBackingCanvas.height === docH
    ) {
      return;
    }

    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = Math.max(1, docW);
    maskCanvas.height = Math.max(1, docH);
    const mCtx = maskCanvas.getContext('2d');
    if (mCtx) {
      mCtx.fillStyle = '#000000';
      mCtx.fillRect(0, 0, maskCanvas.width, maskCanvas.height);
    }

    const tintCanvas = document.createElement('canvas');
    tintCanvas.width = Math.max(1, docW);
    tintCanvas.height = Math.max(1, docH);
    const tCtx = tintCanvas.getContext('2d');

    this._maskBackingCanvas = maskCanvas;
    this._maskBackingCtx = mCtx;
    this._maskTintCanvas = tintCanvas;
    this._maskTintCtx = tCtx;
    this._hasMaskStrokes = false;
    this._maskDirty = true;
  }

  private _paintMaskSegment(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    erase: boolean,
  ): void {
    const mCtx = this._maskBackingCtx;
    const tCtx = this._maskTintCtx;
    if (!mCtx || !tCtx) return;

    const r = this._brushRadiusPx;
    const dist = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.ceil(dist / Math.max(2, r * 0.28)));

    mCtx.save();
    mCtx.fillStyle = erase ? '#000000' : '#ffffff';

    tCtx.save();
    tCtx.globalCompositeOperation = erase ? 'destination-out' : 'source-over';
    tCtx.fillStyle = 'rgba(230, 194, 122, 0.42)';

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t;

      mCtx.beginPath();
      mCtx.arc(x, y, r, 0, Math.PI * 2);
      mCtx.fill();

      tCtx.beginPath();
      tCtx.arc(x, y, r, 0, Math.PI * 2);
      tCtx.fill();
    }

    mCtx.restore();
    tCtx.restore();

    if (!erase) this._hasMaskStrokes = true;
    this._maskDirty = true;
  }

  /* ==========================================================================
   * LeaferJS Vector Overlay Rendering (Screen-Space Crispness at Any Zoom)
   * ========================================================================== */

  private _renderAll(): void {
    if (this._destroyed || !this._leafer || !this._doc) return;
    this._renderArtboardFrame();
    this._renderMaskPreview();
    this._renderVectorFrames();
    this._renderSelectionGizmo();
    this._renderSnapGuides();
    this._renderRoiBox();
    this._renderCaliper();
    this._renderRelightDome();
    this._renderSplitWipe();
    this._renderCursor();
  }

  private _renderArtboardFrame(): void {
    this._artboardGroup.clear();
    if (!this._doc) return;

    const tl = this._docToScreen(0, 0);
    const br = this._docToScreen(this._doc.width, this._doc.height);
    const w = br.x - tl.x;
    const h = br.y - tl.y;

    this._artboardGroup.add(
      new Rect({
        x: tl.x,
        y: tl.y,
        width: w,
        height: h,
        stroke: HAIRLINE,
        strokeWidth: 1,
        hittable: false,
      }),
    );

    // Subtle luxury corner crop ticks outside artboard
    const tick = 8;
    const gap = 4;
    const ticks: number[][] = [
      [tl.x - gap - tick, tl.y, tl.x - gap, tl.y],
      [tl.x, tl.y - gap - tick, tl.x, tl.y - gap],
      [br.x + gap, tl.y, br.x + gap + tick, tl.y],
      [br.x, tl.y - gap - tick, br.x, tl.y - gap],
      [tl.x - gap - tick, br.y, tl.x - gap, br.y],
      [tl.x, br.y + gap, tl.x, br.y + gap + tick],
      [br.x + gap, br.y, br.x + gap + tick, br.y],
      [br.x, br.y + gap, br.x, br.y + gap + tick],
    ];
    for (const pts of ticks) {
      this._artboardGroup.add(
        new Line({
          points: pts,
          stroke: 'rgba(230, 194, 122, 0.32)',
          strokeWidth: 1,
          hittable: false,
        }),
      );
    }
  }

  private _renderMaskPreview(): void {
    if (!this._doc || (!this._hasMaskStrokes && this._activeTool !== 'mask_brush')) {
      if (this._maskLeaferCanvas) {
        this._maskLeaferCanvas.visible = false;
      }
      return;
    }

    const tl = this._docToScreen(0, 0);
    const br = this._docToScreen(this._doc.width, this._doc.height);
    const screenW = Math.max(1, br.x - tl.x);
    const screenH = Math.max(1, br.y - tl.y);

    // Keep backing Leafer Canvas bounded at document size (<= 2048px) and use GPU scaleX/scaleY
    // so zooming to 1600% never allocates a giant canvas or stalls pan/zoom redraws.
    const maxBacking = 2048;
    const scaleDown = Math.min(1, maxBacking / Math.max(this._doc.width, this._doc.height, 1));
    const backingW = Math.max(1, Math.round(this._doc.width * scaleDown));
    const backingH = Math.max(1, Math.round(this._doc.height * scaleDown));

    let needsBlit = this._maskDirty;
    if (!this._maskLeaferCanvas) {
      this._maskLeaferCanvas = new LeaferCanvasNode({
        x: tl.x,
        y: tl.y,
        width: backingW,
        height: backingH,
        scaleX: screenW / backingW,
        scaleY: screenH / backingH,
        hittable: false,
      });
      this._maskPreviewGroup.add(this._maskLeaferCanvas);
      needsBlit = true;
    } else {
      this._maskLeaferCanvas.visible = true;
      this._maskLeaferCanvas.x = tl.x;
      this._maskLeaferCanvas.y = tl.y;
      if (this._maskLeaferCanvas.width !== backingW || this._maskLeaferCanvas.height !== backingH) {
        this._maskLeaferCanvas.width = backingW;
        this._maskLeaferCanvas.height = backingH;
        needsBlit = true;
      }
      this._maskLeaferCanvas.scaleX = screenW / backingW;
      this._maskLeaferCanvas.scaleY = screenH / backingH;
    }

    if (needsBlit && this._maskTintCanvas) {
      const ctx = this._maskLeaferCanvas.context;
      ctx.clearRect(0, 0, backingW, backingH);
      ctx.drawImage(this._maskTintCanvas, 0, 0, backingW, backingH);
      this._maskLeaferCanvas.paint();
      this._maskDirty = false;
    }
  }

  private _renderVectorFrames(): void {
    this._vectorFramesGroup.clear();
    if (!this._doc || this._activeTool !== 'select') return;

    for (const layer of this._doc.layers) {
      if (!layer.visible) continue;
      if (layer.type !== 'vector_text' && layer.type !== 'svg_overlay') continue;
      if (layer.id === this._selectedLayerId) continue;

      const isHover = layer.id === this._hoveredLayerId;
      const [tl, tr, br, bl] = this._getLayerCornersScreen(layer);
      this._vectorFramesGroup.add(
        new Polygon({
          points: [tl.x, tl.y, tr.x, tr.y, br.x, br.y, bl.x, bl.y],
          stroke: isHover ? GOLD_BRIGHT : 'rgba(230, 194, 122, 0.32)',
          strokeWidth: isHover ? 1.25 : 1,
          dashPattern: isHover ? undefined : [4, 4],
          hittable: false,
        }),
      );
    }
  }

  private _renderSelectionGizmo(): void {
    this._selectionGroup.clear();
    if (!this._doc || this._activeTool !== 'select') return;

    const layer = this._getSelectedEditableLayer();
    if (!layer) return;

    const [tl, tr, br, bl] = this._getLayerCornersScreen(layer);
    const { handles, rotateHandle, topMid } = this._getLayerHandleScreenPositions(layer);
    const locked = layer.locked;

    // Oriented crisp luxury selection outline
    this._selectionGroup.add(
      new Polygon({
        points: [tl.x, tl.y, tr.x, tr.y, br.x, br.y, bl.x, bl.y],
        stroke: locked ? '#6c7285' : GOLD,
        strokeWidth: 1.5,
        dashPattern: locked ? [5, 4] : undefined,
        hittable: false,
      }),
    );

    if (!locked) {
      // Rotation stem + circular knob
      this._selectionGroup.add(
        new Line({
          points: [topMid.x, topMid.y, rotateHandle.x, rotateHandle.y],
          stroke: GOLD,
          strokeWidth: 1.25,
          hittable: false,
        }),
      );
      this._selectionGroup.add(
        new Ellipse({
          x: rotateHandle.x - 5,
          y: rotateHandle.y - 5,
          width: 10,
          height: 10,
          fill: OBSIDIAN,
          stroke: GOLD_BRIGHT,
          strokeWidth: 1.5,
          hittable: false,
        }),
      );

      // 8 square resize handles
      const handleSize = 8;
      const ids: HandleId[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
      for (const id of ids) {
        const pt = handles[id];
        this._selectionGroup.add(
          new Rect({
            x: pt.x - handleSize / 2,
            y: pt.y - handleSize / 2,
            width: handleSize,
            height: handleSize,
            fill: OBSIDIAN,
            stroke: GOLD_BRIGHT,
            strokeWidth: 1.5,
            cornerRadius: id.length === 2 ? 1.5 : 4,
            hittable: false,
          }),
        );
      }
    }

    // Compact live layer badge (shows vector badge or live transform telemetry)
    const box = this._getLayerIntrinsicBox(layer);
    const scaledW = Math.round(box.width * layer.transform.scaleX);
    const scaledH = Math.round(box.height * layer.transform.scaleY);
    const badgeTag =
      layer.type === 'vector_text'
        ? 'TEXT'
        : layer.type === 'svg_overlay'
          ? 'SVG'
          : locked
            ? 'LOCKED'
            : `${scaledW}×${scaledH}`;
    const rotPart =
      Math.abs(layer.transform.rotation) > 0.1
        ? ` · ${Math.round(layer.transform.rotation)}°`
        : '';
    const labelText = `${badgeTag} · (${Math.round(layer.transform.x)}, ${Math.round(layer.transform.y)})${rotPart}`;

    const minY = Math.min(tl.y, tr.y, br.y, bl.y);
    const minX = Math.min(tl.x, tr.x, br.x, bl.x);
    this._addHudPill(this._selectionGroup, minX, minY - 26, labelText, GOLD);
  }

  private _renderSnapGuides(): void {
    this._snapGuidesGroup.clear();
    if (!this._doc) return;

    const topLeft = this._docToScreen(0, 0);
    const botRight = this._docToScreen(this._doc.width, this._doc.height);

    if (this._snapGuideX !== null) {
      const sx = this._docToScreen(this._snapGuideX, 0).x;
      this._snapGuidesGroup.add(
        new Line({
          points: [sx, topLeft.y - 16, sx, botRight.y + 16],
          stroke: GOLD_BRIGHT,
          strokeWidth: 1,
          dashPattern: [5, 4],
          hittable: false,
        }),
      );
    }

    if (this._snapGuideY !== null) {
      const sy = this._docToScreen(0, this._snapGuideY).y;
      this._snapGuidesGroup.add(
        new Line({
          points: [topLeft.x - 16, sy, botRight.x + 16, sy],
          stroke: GOLD_BRIGHT,
          strokeWidth: 1,
          dashPattern: [5, 4],
          hittable: false,
        }),
      );
    }
  }

  private _renderRoiBox(): void {
    this._roiGroup.clear();
    const roi = this._doc?.roiBox;
    if (!this._doc || !roi) return;

    const artTL = this._docToScreen(0, 0);
    const artBR = this._docToScreen(this._doc.width, this._doc.height);
    const tl = this._docToScreen(roi.x, roi.y);
    const br = this._docToScreen(roi.x + roi.width, roi.y + roi.height);
    const rw = Math.max(1, br.x - tl.x);
    const rh = Math.max(1, br.y - tl.y);

    // InvokeAI-style darkened scrim outside ROI inside artboard
    const scrimColor = 'rgba(6, 7, 11, 0.46)';
    const scrims = [
      // Top band
      { x: artTL.x, y: artTL.y, w: artBR.x - artTL.x, h: Math.max(0, tl.y - artTL.y) },
      // Bottom band
      { x: artTL.x, y: br.y, w: artBR.x - artTL.x, h: Math.max(0, artBR.y - br.y) },
      // Left band
      { x: artTL.x, y: tl.y, w: Math.max(0, tl.x - artTL.x), h: rh },
      // Right band
      { x: br.x, y: tl.y, w: Math.max(0, artBR.x - br.x), h: rh },
    ];
    for (const sc of scrims) {
      if (sc.w > 0.5 && sc.h > 0.5) {
        this._roiGroup.add(
          new Rect({
            x: sc.x,
            y: sc.y,
            width: sc.w,
            height: sc.h,
            fill: scrimColor,
            hittable: false,
          }),
        );
      }
    }

    // Golden dashed ROI bounding frame
    this._roiGroup.add(
      new Rect({
        x: tl.x,
        y: tl.y,
        width: rw,
        height: rh,
        fill: 'rgba(230, 194, 122, 0.04)',
        stroke: GOLD,
        strokeWidth: 1.75,
        dashPattern: [7, 5],
        hittable: false,
      }),
    );

    // Corner luxury brackets
    const bLen = Math.min(14, rw * 0.25, rh * 0.25);
    const brackets: number[][] = [
      [tl.x, tl.y + bLen, tl.x, tl.y, tl.x + bLen, tl.y],
      [br.x - bLen, tl.y, br.x, tl.y, br.x, tl.y + bLen],
      [br.x, br.y - bLen, br.x, br.y, br.x - bLen, br.y],
      [tl.x + bLen, br.y, tl.x, br.y, tl.x, br.y - bLen],
    ];
    for (const pts of brackets) {
      this._roiGroup.add(
        new Line({
          points: pts,
          stroke: GOLD_BRIGHT,
          strokeWidth: 2.5,
          hittable: false,
        }),
      );
    }

    // 8 interactive ROI handles when ROI tool is active
    if (this._activeTool === 'roi') {
      const handles = this._getRoiHandlesScreen(roi);
      const ids: HandleId[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
      for (const id of ids) {
        const pt = handles[id];
        this._roiGroup.add(
          new Rect({
            x: pt.x - 4,
            y: pt.y - 4,
            width: 8,
            height: 8,
            fill: OBSIDIAN,
            stroke: GOLD_BRIGHT,
            strokeWidth: 1.5,
            cornerRadius: 1.5,
            hittable: false,
          }),
        );
      }
    }

    // Physical-scale Caliper & ROI math badge (§2.3)
    const pxPerMm = roi.bodyRefPx / Math.max(0.1, roi.bodyRefMm);
    const expectedJewelryPx = roi.jewelryMm * pxPerMm;
    const widthMm = roi.width / Math.max(0.01, pxPerMm);
    const heightMm = roi.height / Math.max(0.01, pxPerMm);
    const hudText = `ROI ${Math.round(roi.width)}×${Math.round(roi.height)}px (${widthMm.toFixed(1)}×${heightMm.toFixed(1)}mm) · SKU ${roi.jewelryMm}mm ≈ ${Math.round(expectedJewelryPx)}px`;

    this._addHudPill(this._roiGroup, tl.x, tl.y - 28, hudText, GOLD_BRIGHT);
  }

  private _renderCaliper(): void {
    this._caliperGroup.clear();
    const cal = this._doc?.caliper;
    if (!cal) return;

    const p1 = this._docToScreen(cal.x1, cal.y1);
    const p2 = this._docToScreen(cal.x2, cal.y2);
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const screenLen = Math.hypot(dx, dy) || 1;
    const nx = -dy / screenLen;
    const ny = dx / screenLen;
    const cap = 9;

    // Main laser ruler line
    this._caliperGroup.add(
      new Line({
        points: [p1.x, p1.y, p2.x, p2.y],
        stroke: CYAN,
        strokeWidth: 1.75,
        hittable: false,
      }),
    );

    // Perpendicular caliper end-caps
    this._caliperGroup.add(
      new Line({
        points: [p1.x - nx * cap, p1.y - ny * cap, p1.x + nx * cap, p1.y + ny * cap],
        stroke: GOLD_BRIGHT,
        strokeWidth: 1.75,
        hittable: false,
      }),
    );
    this._caliperGroup.add(
      new Line({
        points: [p2.x - nx * cap, p2.y - ny * cap, p2.x + nx * cap, p2.y + ny * cap],
        stroke: GOLD_BRIGHT,
        strokeWidth: 1.75,
        hittable: false,
      }),
    );

    // Draggable endpoints
    for (const pt of [p1, p2]) {
      this._caliperGroup.add(
        new Ellipse({
          x: pt.x - 5,
          y: pt.y - 5,
          width: 10,
          height: 10,
          fill: OBSIDIAN,
          stroke: CYAN,
          strokeWidth: 2,
          hittable: false,
        }),
      );
    }

    const docPx = Math.hypot(cal.x2 - cal.x1, cal.y2 - cal.y1);
    const pxPerMm = docPx / Math.max(0.1, cal.refMm);
    const midX = (p1.x + p2.x) * 0.5;
    const midY = (p1.y + p2.y) * 0.5;
    const text = `卡尺 ${docPx.toFixed(1)}px = ${cal.refMm.toFixed(1)}mm (${pxPerMm.toFixed(1)} px/mm)`;
    this._addHudPill(this._caliperGroup, midX - 96, midY - 30, text, CYAN);
  }

  private _renderRelightDome(): void {
    this._relightGroup.clear();
    if (!this._doc || this._activeTool !== 'relight') return;

    const { lightX, lightY, blackCard, rim } = this._doc.relight;
    const center = this._docToScreen(this._doc.width * 0.5, this._doc.height * 0.5);
    const domeDocRadius = Math.min(this._doc.width, this._doc.height) * 0.42;
    const domeRadius = domeDocRadius * this._viewport.zoom;

    // Outer & inner virtual jewelry studio reflection dome rings
    this._relightGroup.add(
      new Ellipse({
        x: center.x - domeRadius,
        y: center.y - domeRadius,
        width: domeRadius * 2,
        height: domeRadius * 2,
        stroke: 'rgba(230, 194, 122, 0.30)',
        strokeWidth: 1,
        dashPattern: [6, 6],
        hittable: false,
      }),
    );
    this._relightGroup.add(
      new Ellipse({
        x: center.x - domeRadius * 0.5,
        y: center.y - domeRadius * 0.5,
        width: domeRadius,
        height: domeRadius,
        stroke: 'rgba(230, 194, 122, 0.14)',
        strokeWidth: 1,
        hittable: false,
      }),
    );

    // Subtle center reticle
    this._relightGroup.add(
      new Line({
        points: [center.x - 8, center.y, center.x + 8, center.y],
        stroke: 'rgba(230, 194, 122, 0.45)',
        strokeWidth: 1,
        hittable: false,
      }),
    );
    this._relightGroup.add(
      new Line({
        points: [center.x, center.y - 8, center.x, center.y + 8],
        stroke: 'rgba(230, 194, 122, 0.45)',
        strokeWidth: 1,
        hittable: false,
      }),
    );

    const orbX = center.x + lightX * domeRadius;
    const orbY = center.y + lightY * domeRadius;

    // Opposite rim strip indicator
    if (rim > 0.05) {
      const rimX = center.x - lightX * domeRadius * 0.92;
      const rimY = center.y - lightY * domeRadius * 0.92;
      this._relightGroup.add(
        new Ellipse({
          x: rimX - 6,
          y: rimY - 6,
          width: 12,
          height: 12,
          fill: 'rgba(186, 230, 253, 0.22)',
          stroke: '#bae6fd',
          strokeWidth: 1.25,
          hittable: false,
        }),
      );
    }

    // Black absorber card indicator
    if (blackCard > 0.05) {
      const bx = center.x + clamp(-lightX * 0.72 - 0.25, -0.95, 0.95) * domeRadius;
      const by = center.y + clamp(-lightY * 0.55 + 0.35, -0.95, 0.95) * domeRadius;
      this._relightGroup.add(
        new Rect({
          x: bx - 10,
          y: by - 6,
          width: 20,
          height: 12,
          fill: '#0b0c10',
          stroke: '#6c7285',
          strokeWidth: 1.25,
          cornerRadius: 2,
          hittable: false,
        }),
      );
    }

    // Ray line from center to key softbox orb
    this._relightGroup.add(
      new Line({
        points: [center.x, center.y, orbX, orbY],
        stroke: 'rgba(244, 216, 155, 0.58)',
        strokeWidth: 1.5,
        dashPattern: [4, 4],
        hittable: false,
      }),
    );

    // Multi-layered glowing virtual studio light orb
    this._relightGroup.add(
      new Ellipse({
        x: orbX - 24,
        y: orbY - 24,
        width: 48,
        height: 48,
        fill: GOLD_GLOW,
        hittable: false,
      }),
    );
    this._relightGroup.add(
      new Ellipse({
        x: orbX - 13,
        y: orbY - 13,
        width: 26,
        height: 26,
        fill: 'rgba(255, 246, 220, 0.92)',
        stroke: GOLD_BRIGHT,
        strokeWidth: 2,
        hittable: false,
      }),
    );
    this._relightGroup.add(
      new Ellipse({
        x: orbX - 5,
        y: orbY - 5,
        width: 10,
        height: 10,
        fill: '#ffffff',
        hittable: false,
      }),
    );

    const azimuth = Math.round(((Math.atan2(lightY, lightX) * 180) / Math.PI + 360) % 360);
    const label = `虚拟影棚主灯 (${lightX >= 0 ? '+' : ''}${lightX.toFixed(2)}, ${lightY >= 0 ? '+' : ''}${lightY.toFixed(2)}) · ${azimuth}°`;
    this._addHudPill(this._relightGroup, orbX - 90, orbY - 46, label, GOLD_BRIGHT);
  }

  private _renderSplitWipe(): void {
    this._splitWipeGroup.clear();
    if (!this._doc || !this._doc.splitWipeEnabled) return;

    const splitDocX = this._doc.width * clamp(this._doc.splitWipeRatio, 0, 1);
    const top = this._docToScreen(splitDocX, 0);
    const bot = this._docToScreen(splitDocX, this._doc.height);
    const midY = (top.y + bot.y) * 0.5;

    // Vertical divider hairline
    this._splitWipeGroup.add(
      new Line({
        points: [top.x, top.y, bot.x, bot.y],
        stroke: GOLD_BRIGHT,
        strokeWidth: 2,
        hittable: false,
      }),
    );

    // Circular drag knob centered on divider
    this._splitWipeGroup.add(
      new Ellipse({
        x: top.x - 16,
        y: midY - 16,
        width: 32,
        height: 32,
        fill: OBSIDIAN,
        stroke: GOLD_BRIGHT,
        strokeWidth: 2,
        hittable: false,
      }),
    );
    this._splitWipeGroup.add(
      new LeaferText({
        x: top.x - 12,
        y: midY - 8,
        width: 24,
        text: '◀▶',
        fill: GOLD_BRIGHT,
        fontSize: 11,
        fontWeight: 600,
        textAlign: 'center',
        hittable: false,
      }),
    );

    // Before / After top badges
    this._addHudPill(this._splitWipeGroup, top.x - 96, top.y + 12, '原图 RAW', '#a1a7b8');
    this._addHudPill(this._splitWipeGroup, top.x + 12, top.y + 12, '精修 LOCKED', GOLD_BRIGHT);
  }

  private _renderCursor(): void {
    this._cursorGroup.clear();
    if (this._activeTool !== 'mask_brush' || !this._pointerScreen) return;

    const radiusScreen = Math.max(4, this._brushRadiusPx * this._viewport.zoom);
    const isErase = this._brushMode === 'erase' || this._altHeld;
    const strokeColor = isErase ? '#f87171' : GOLD_BRIGHT;

    this._cursorGroup.add(
      new Ellipse({
        x: this._pointerScreen.x - radiusScreen,
        y: this._pointerScreen.y - radiusScreen,
        width: radiusScreen * 2,
        height: radiusScreen * 2,
        fill: isErase ? 'rgba(248, 113, 113, 0.12)' : 'rgba(230, 194, 122, 0.14)',
        stroke: strokeColor,
        strokeWidth: 1.5,
        dashPattern: isErase ? [4, 3] : undefined,
        hittable: false,
      }),
    );
    this._cursorGroup.add(
      new Ellipse({
        x: this._pointerScreen.x - 2,
        y: this._pointerScreen.y - 2,
        width: 4,
        height: 4,
        fill: strokeColor,
        hittable: false,
      }),
    );
  }

  private _addHudPill(
    group: Group,
    x: number,
    y: number,
    text: string,
    accentColor: string,
  ): void {
    let textWidth = 0;
    for (let i = 0; i < text.length; i++) {
      textWidth += text.charCodeAt(i) > 0x2e80 ? 11.4 : 6.9;
    }
    const estWidth = Math.max(68, Math.round(textWidth + 18));
    const pillH = 22;
    const clampedX = clamp(x, 8, Math.max(8, this._width - estWidth - 8));
    const clampedY = clamp(y, 8, Math.max(8, this._height - pillH - 8));

    group.add(
      new Rect({
        x: clampedX,
        y: clampedY,
        width: estWidth,
        height: pillH,
        fill: PANEL_BG,
        stroke: accentColor,
        strokeWidth: 1,
        cornerRadius: 6,
        hittable: false,
      }),
    );
    group.add(
      new LeaferText({
        x: clampedX + 8,
        y: clampedY + 4,
        text,
        fill: accentColor,
        fontSize: 11,
        fontFamily: '"JetBrains Mono", "Inter", monospace',
        fontWeight: 500,
        hittable: false,
      }),
    );
  }
}
