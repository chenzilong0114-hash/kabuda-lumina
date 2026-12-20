import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Activity,
  Check,
  Columns2,
  Crosshair,
  Eraser,
  LayoutGrid,
  Paintbrush,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { PixiStageEngine } from '../engine/gpu/PixiStageEngine';
import { EditorOverlayCanvas } from '../engine/overlay/EditorOverlayCanvas';
import { useStudioStore } from '../store/studioStore';
import {
  PRECIOUS_METAL_SPECS,
  type ColorGuardStatus,
  type LayerNode,
  type StagingCandidate,
  type TextLayerData,
} from '../types/document';

let sharedTextMeasureCtx: CanvasRenderingContext2D | null | undefined;

function getSharedTextMeasureCtx(): CanvasRenderingContext2D | null {
  if (sharedTextMeasureCtx !== undefined) return sharedTextMeasureCtx;
  if (typeof document === 'undefined') {
    sharedTextMeasureCtx = null;
    return null;
  }
  const canvas = document.createElement('canvas');
  sharedTextMeasureCtx = canvas.getContext('2d');
  return sharedTextMeasureCtx;
}

function measureVectorTextBox(td: TextLayerData): { width: number; height: number } {
  const lines = td.text.split('\n');
  const pad = td.padding ?? 0;
  const letterSpacing = td.letterSpacing || 0;
  const ctx = getSharedTextMeasureCtx();
  let maxLineW = 0;

  if (ctx) {
    ctx.font = `${td.fontWeight} ${td.fontSize}px ${td.fontFamily}`;
    for (const line of lines) {
      const measured = ctx.measureText(line).width;
      const extraSpacing = Math.max(0, Array.from(line).length - 1) * letterSpacing;
      maxLineW = Math.max(maxLineW, measured + extraSpacing);
    }
  } else {
    for (const line of lines) {
      const chars = Array.from(line);
      let est = 0;
      for (const ch of chars) {
        est += /[\u2e80-\u9fff\uff00-\uffef]/.test(ch) ? td.fontSize : td.fontSize * 0.6;
      }
      est += Math.max(0, chars.length - 1) * letterSpacing;
      maxLineW = Math.max(maxLineW, est);
    }
  }

  const lineH = td.fontSize * (td.lineHeight || 1.25);
  return {
    width: Math.max(24, Math.ceil(maxLineW + pad * 2)),
    height: Math.max(20, Math.ceil(lines.length * lineH + pad * 2)),
  };
}

function hitTestVectorTextLayerAtDocPoint(
  layer: LayerNode,
  docX: number,
  docY: number,
  hitPadDocPx: number,
): boolean {
  if (!layer.visible || layer.locked || layer.type !== 'vector_text' || !layer.textData) {
    return false;
  }
  const t = layer.transform;
  const dx = docX - t.x;
  const dy = docY - t.y;
  const rad = (t.rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const scaleX = Math.abs(t.scaleX) > 1e-4 ? t.scaleX : 1;
  const scaleY = Math.abs(t.scaleY) > 1e-4 ? t.scaleY : 1;
  const localX = (dx * cos + dy * sin) / scaleX;
  const localY = (-dx * sin + dy * cos) / scaleY;
  const box = measureVectorTextBox(layer.textData);
  return (
    localX >= -hitPadDocPx &&
    localX <= box.width + hitPadDocPx &&
    localY >= -hitPadDocPx &&
    localY <= box.height + hitPadDocPx
  );
}

export interface StudioViewportHandle {
  exportFlattenedPng: () => Promise<string>;
  fitToScreen: () => void;
}

interface CanvasWorkspaceProps {
  compareCandidateId: string | null;
  onCloseCompare: () => void;
  onOpenCompare: (candidateId: string) => void;
  onPromoteAndLock: (candidateId: string) => void;
  onRunQaJudge: (candidateId: string) => void;
  onDropFiles: (files: File[]) => void;
  canvaTopOverlay?: React.ReactNode;
  suiteGridOverlay?: React.ReactNode;
  children?: React.ReactNode;
}

type MatrixSortKey = 'newest' | 'deltaE' | 'qa' | 'cost';
type CompareLeftSource = 'raw_ai' | 'pristine_jewelry';

const TOOL_LABELS: Record<string, string> = {
  select: '选择变换 (V)',
  roi: 'ROI 佩戴框 (M)',
  mask_brush: '三区蒙版画笔 (B)',
  caliper: '毫米物理尺标 (R)',
  relight: '2.5D 打光球 (L)',
  text: '矢量文字 (T)',
  hand: '抓手平移 (H)',
};

function statusColorClasses(status?: ColorGuardStatus): {
  dot: string;
  text: string;
  badge: string;
  label: string;
} {
  if (status === 'green') {
    return {
      dot: 'bg-[#34d399] shadow-[0_0_6px_#34d399]',
      text: 'text-[#34d399]',
      badge: 'border-[#34d399]/35 bg-[#34d399]/10 text-[#34d399]',
      label: '色准通过',
    };
  }
  if (status === 'yellow') {
    return {
      dot: 'bg-[#fbbf24] shadow-[0_0_6px_#fbbf24]',
      text: 'text-[#fbbf24]',
      badge: 'border-[#fbbf24]/35 bg-[#fbbf24]/10 text-[#fbbf24]',
      label: '轻微偏移',
    };
  }
  if (status === 'red') {
    return {
      dot: 'bg-[#f87171] shadow-[0_0_6px_#f87171]',
      text: 'text-[#f87171]',
      badge: 'border-[#f87171]/40 bg-[#f87171]/10 text-[#f87171]',
      label: '严重偏色',
    };
  }
  return {
    dot: 'bg-[#6c7285]',
    text: 'text-[#a1a7b8]',
    badge: 'border-[#292d3b] bg-[#1c1f29] text-[#a1a7b8]',
    label: '待测 ΔE₀₀',
  };
}

interface HoverLoupeState {
  mode: 'css_image' | 'patch_data_url';
  imageUrl: string;
  label: string;
  relX?: number;
  relY?: number;
  docX?: number;
  docY?: number;
  clientX: number;
  clientY: number;
}

const MagnifierLens: React.FC<{ state: HoverLoupeState; magnification?: number }> = ({
  state,
  magnification = 4,
}) => {
  const lensSize = 164;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  const offsetX = state.clientX > vw - 260 ? -lensSize - 22 : 24;
  const offsetY = state.clientY > vh - 220 ? -lensSize - 18 : -lensSize / 2;

  return (
    <div
      className="pointer-events-none fixed z-50 overflow-hidden rounded-full border-2 border-[#e6c27a] bg-[#090a0d] shadow-[0_12px_40px_rgba(0,0,0,0.85),0_0_0_1px_rgba(230,194,122,0.35)]"
      style={{
        width: lensSize,
        height: lensSize,
        left: state.clientX + offsetX,
        top: state.clientY + offsetY,
      }}
    >
      {state.mode === 'patch_data_url' ? (
        <img
          src={state.imageUrl}
          alt="400% Live Loupe"
          className="h-full w-full object-cover"
          style={{ imageRendering: 'pixelated' }}
        />
      ) : (
        <div
          className="h-full w-full lumina-checkerboard"
          style={{
            backgroundImage: `url("${state.imageUrl}")`,
            backgroundRepeat: 'no-repeat',
            backgroundSize: `${magnification * 100}% ${magnification * 100}%`,
            backgroundPosition: `${(state.relX ?? 0.5) * 100}% ${(state.relY ?? 0.5) * 100}%`,
          }}
        />
      )}
      {/* Precision Crosshair Reticle */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div className="h-px w-5 bg-[#e6c27a]/80" />
        <div className="absolute h-5 w-px bg-[#e6c27a]/80" />
        <div className="absolute h-2 w-2 rounded-full border border-[#e6c27a]" />
      </div>
      {/* Macro Telemetry Pill */}
      <div className="absolute inset-x-0 bottom-1.5 flex justify-center">
        <span className="rounded-full border border-[#e6c27a]/45 bg-[#0e0f13]/92 px-2 py-0.5 font-mono text-[9px] tabular-nums text-[#f4d89b]">
          {magnification * 100}% ·{' '}
          {state.docX !== undefined && state.docY !== undefined
            ? `${Math.round(state.docX)},${Math.round(state.docY)}`
            : state.label}
        </span>
      </div>
    </div>
  );
};

export const CanvasWorkspace = forwardRef<StudioViewportHandle, CanvasWorkspaceProps>(
  function CanvasWorkspace(
    {
      compareCandidateId,
      onCloseCompare,
      onOpenCompare,
      onPromoteAndLock,
      onRunQaJudge,
      onDropFiles,
      canvaTopOverlay,
      suiteGridOverlay,
      children,
    },
    ref,
  ) {
    const uiEdition = useStudioStore((s) => s.uiEdition);
    const canvaViewMode = useStudioStore((s) => s.canvaViewMode);
    const activePageIndex = useStudioStore((s) => s.activePageIndex);
    const inlineEditingLayerId = useStudioStore((s) => s.inlineEditingLayerId);
    const setInlineEditingLayerId = useStudioStore((s) => s.setInlineEditingLayerId);
    const selectLayer = useStudioStore((s) => s.selectLayer);
    const workspaceMode = useStudioStore((s) => s.workspaceMode);
    const setWorkspaceMode = useStudioStore((s) => s.setWorkspaceMode);
    const activeTool = useStudioStore((s) => s.activeTool);
    const selectedLayerId = useStudioStore((s) => s.selectedLayerId);
    const viewport = useStudioStore((s) => s.viewport);
    const doc = useStudioStore((s) => s.document);
    const isProcessing = useStudioStore((s) => s.isProcessing);
    const processingLabel = useStudioStore((s) => s.processingLabel);
    const dispatchCommand = useStudioStore((s) => s.dispatchCommand);
    const removeStagingCandidate = useStudioStore((s) => s.removeStagingCandidate);
    const setCaliper = useStudioStore((s) => s.setCaliper);

    const stageHostRef = useRef<HTMLDivElement>(null);
    const pixiRef = useRef<PixiStageEngine | null>(null);
    const overlayRef = useRef<EditorOverlayCanvas | null>(null);
    const loupeRafRef = useRef<number | null>(null);
    const compareFrameRef = useRef<HTMLDivElement>(null);
    const inlineTextareaRef = useRef<HTMLTextAreaElement>(null);

    const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
      width: 960,
      height: 720,
    });
    const [inlineDraftText, setInlineDraftText] = useState('');

    // Local UI state for Mask Brush HUD, Drag-Drop, Candidate Compare, Loupe, Matrix
    const [maskBrushZone, setMaskBrushZone] = useState<'A' | 'B' | 'C'>('A');
    const [maskBrushMode, setMaskBrushMode] = useState<'paint' | 'erase'>('paint');
    const [maskBrushSize, setMaskBrushSize] = useState(22);
    const [dragFileActive, setDragFileActive] = useState(false);

    const [compareLeftSource, setCompareLeftSource] = useState<CompareLeftSource>('raw_ai');
    const [draggingDivider, setDraggingDivider] = useState(false);
    const [loupeState, setLoupeState] = useState<HoverLoupeState | null>(null);

    // Matrix view controls
    const [matrixCols, setMatrixCols] = useState<2 | 3 | 4>(3);
    const [matrixSort, setMatrixSort] = useState<MatrixSortKey>('newest');
    const [matrixShowRaw, setMatrixShowRaw] = useState(false);

    /* ---------------- Fit-to-Screen Calculation ---------------- */
    const fitToScreen = useCallback(() => {
      const el = stageHostRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width < 40 || rect.height < 40) return;
      const st = useStudioStore.getState();
      const isCanva = st.uiEdition === 'canva';
      const availW = Math.max(200, rect.width - (isCanva ? 88 : 72));
      const availH = Math.max(200, rect.height - (isCanva ? 148 : 176));
      const curDoc = st.document;
      const nextZoom = Math.min(availW / curDoc.width, availH / curDoc.height, 1);
      st.setViewport({
        zoom: Number(Math.max(0.15, nextZoom).toFixed(3)),
        panX: 0,
        panY: isCanva ? -6 : -32,
      });
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        exportFlattenedPng: async () => {
          const engine = pixiRef.current;
          if (!engine) return '';
          return engine.exportFlattenedDataUrl('image/png', 0.96);
        },
        fitToScreen,
      }),
      [fitToScreen],
    );

    /* ---------------- Dual-Canvas Host Lifecycle (PixiJS v8 + LeaferJS) ---------------- */
    useEffect(() => {
      const container = stageHostRef.current;
      if (!container) return;

      let disposed = false;

      const pixi = new PixiStageEngine({
        container,
        backgroundColor: 0x090a0d,
      });
      pixiRef.current = pixi;

      const overlay = new EditorOverlayCanvas(container, {
        onSelectLayer: (layerId) => {
          useStudioStore.getState().selectLayer(layerId);
        },
        onTransformLayer: (layerId, transform) => {
          useStudioStore.getState().dispatchCommand(
            {
              type: 'MOVE_LAYER',
              layerId,
              x: transform.x,
              y: transform.y,
              scaleX: transform.scaleX,
              scaleY: transform.scaleY,
              rotation: transform.rotation,
            },
            'ui',
          );
        },
        onChangeRoiBox: (roiBox) => {
          useStudioStore.getState().dispatchCommand({ type: 'SET_ROI_BOX', roiBox }, 'ui');
        },
        onChangeCaliper: (caliper) => {
          useStudioStore.getState().setCaliper(caliper);
        },
        onChangeLightDirection: (lightX, lightY) => {
          useStudioStore.getState().dispatchCommand(
            { type: 'UPDATE_RELIGHT', patch: { enabled: true, lightX, lightY } },
            'ui',
          );
        },
        onChangeSplitWipe: (ratio) => {
          useStudioStore.getState().dispatchCommand(
            { type: 'SET_SPLIT_WIPE', enabled: true, ratio },
            'ui',
          );
        },
        onRequestAddText: (docX, docY) => {
          const store = useStudioStore.getState();
          store.dispatchCommand(
            {
              type: 'ADD_TEXT_LAYER',
              text: 'LUMINA 18K',
              x: Math.round(docX),
              y: Math.round(docY),
              fontSize: 42,
              letterSpacing: 4,
            },
            'ui',
          );
          store.setActiveTool('select');
        },
        onPanViewport: (dx, dy) => {
          const vp = useStudioStore.getState().viewport;
          useStudioStore.getState().setViewport({
            panX: vp.panX + dx,
            panY: vp.panY + dy,
          });
        },
        onZoomViewport: (factor, anchorScreenX, anchorScreenY) => {
          const rect = container.getBoundingClientRect();
          useStudioStore.getState().zoomBy(factor, {
            x: anchorScreenX - rect.width / 2,
            y: anchorScreenY - rect.height / 2,
          });
        },
        onHoverDocumentPoint: (point) => {
          const state = useStudioStore.getState();
          if (!point || !state.document.loupeEnabled) {
            if (loupeRafRef.current !== null) {
              cancelAnimationFrame(loupeRafRef.current);
              loupeRafRef.current = null;
            }
            setLoupeState(null);
            return;
          }

          if (loupeRafRef.current !== null) {
            cancelAnimationFrame(loupeRafRef.current);
          }

          loupeRafRef.current = requestAnimationFrame(() => {
            loupeRafRef.current = null;
            if (disposed || !pixiRef.current) return;
            const patch = pixiRef.current.sampleLoupePatch({
              docX: point.docX,
              docY: point.docY,
              sizePx: 164,
              magnification: 4,
            });
            if (!patch) {
              setLoupeState(null);
              return;
            }
            const rect = container.getBoundingClientRect();
            setLoupeState({
              mode: 'patch_data_url',
              imageUrl: patch,
              label: 'WebGL 400%',
              docX: point.docX,
              docY: point.docY,
              clientX: rect.left + point.screenX,
              clientY: rect.top + point.screenY,
            });
          });
        },
        onMaskChange: (maskDataUrl) => {
          const state = useStudioStore.getState();
          const target =
            (state.selectedLayerId
              ? state.document.layers.find((l) => l.id === state.selectedLayerId)
              : undefined) ??
            state.document.layers.find((l) => l.role === 'jewelry_subject');
          if (target) {
            state.setLayerPerceptionMaps(target.id, { alphaMaskUrl: maskDataUrl });
          }
        },
      });
      overlayRef.current = overlay;

      void pixi
        .init()
        .then(async () => {
          if (disposed) return;
          const rect = container.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            pixi.resize(rect.width, rect.height);
            overlay.resize(rect.width, rect.height);
          }
          const st = useStudioStore.getState();
          // Auto-fit initial artboard comfortably above the floating bottom ROI bar
          const availW = Math.max(200, (rect.width || 900) - 72);
          const availH = Math.max(200, (rect.height || 700) - 180);
          const fitZoom = Math.min(availW / st.document.width, availH / st.document.height, 1);
          st.setViewport({
            zoom: Number(Math.max(0.2, fitZoom).toFixed(3)),
            panX: 0,
            panY: -34,
          });
          const fresh = useStudioStore.getState();
          pixi.syncViewport(fresh.viewport, fresh.document.width, fresh.document.height);
          await pixi.syncDocument(fresh.document);
          overlay.syncState({
            document: fresh.document,
            selectedLayerId: fresh.selectedLayerId,
            activeTool: fresh.activeTool,
            viewport: fresh.viewport,
          });
        })
        .catch((err: unknown) => {
          if (!disposed) {
            console.warn('[lumina-canvas] PixiStageEngine init degraded:', err);
          }
        });

      const ro = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry || disposed) return;
        const { width, height } = entry.contentRect;
        if (width < 4 || height < 4) return;
        setStageSize({ width, height });
        pixi.resize(width, height);
        overlay.resize(width, height);
      });
      ro.observe(container);

      return () => {
        disposed = true;
        if (loupeRafRef.current !== null) {
          cancelAnimationFrame(loupeRafRef.current);
          loupeRafRef.current = null;
        }
        ro.disconnect();
        overlay.destroy();
        pixi.destroy();
        overlayRef.current = null;
        pixiRef.current = null;
      };
    }, []);

    /* ---------------- Synchronize Document, Viewport & Tool to Dual Canvases ---------------- */
    useEffect(() => {
      void pixiRef.current?.syncDocument(doc);
    }, [doc]);

    useEffect(() => {
      pixiRef.current?.syncViewport(viewport, doc.width, doc.height);
    }, [viewport, doc.width, doc.height]);

    useEffect(() => {
      overlayRef.current?.syncState({
        document: doc,
        selectedLayerId,
        activeTool,
        viewport,
      });
    }, [doc, selectedLayerId, activeTool, viewport]);

    useEffect(() => {
      overlayRef.current?.setBrushOptions({
        radiusPx: maskBrushSize,
        mode: maskBrushMode,
      });
    }, [maskBrushSize, maskBrushMode]);

    // Clear loupe when toggled off
    useEffect(() => {
      if (!doc.loupeEnabled) setLoupeState(null);
    }, [doc.loupeEnabled]);

    // Auto-fit cleanly when switching pages or document dimensions change
    useEffect(() => {
      const timer = window.setTimeout(() => {
        fitToScreen();
      }, 24);
      return () => window.clearTimeout(timer);
    }, [activePageIndex, doc.width, doc.height, uiEdition, fitToScreen]);

    // Sync inline text editor draft when `inlineEditingLayerId` opens
    const inlineEditingLayer = useMemo(
      () =>
        inlineEditingLayerId
          ? doc.layers.find(
              (l): l is LayerNode & { textData: NonNullable<LayerNode['textData']> } =>
                l.id === inlineEditingLayerId &&
                l.type === 'vector_text' &&
                Boolean(l.textData),
            ) ?? null
          : null,
      [doc.layers, inlineEditingLayerId],
    );

    useEffect(() => {
      if (inlineEditingLayer) {
        setInlineDraftText(inlineEditingLayer.textData.text);
        window.setTimeout(() => {
          inlineTextareaRef.current?.focus();
          inlineTextareaRef.current?.select();
        }, 16);
      }
    }, [inlineEditingLayer]);

    const commitInlineTextEdit = useCallback(() => {
      if (!inlineEditingLayer) {
        setInlineEditingLayerId(null);
        return;
      }
      const nextText = inlineDraftText.trim().length > 0 ? inlineDraftText : inlineEditingLayer.textData.text;
      if (nextText !== inlineEditingLayer.textData.text) {
        dispatchCommand(
          {
            type: 'UPDATE_TEXT_LAYER',
            layerId: inlineEditingLayer.id,
            patch: { text: nextText },
          },
          'ui',
        );
      }
      setInlineEditingLayerId(null);
    }, [dispatchCommand, inlineDraftText, inlineEditingLayer, setInlineEditingLayerId]);

    const handleStageDoubleClick = useCallback(
      (e: React.MouseEvent<HTMLDivElement>) => {
        const host = stageHostRef.current;
        if (!host) return;
        const rect = host.getBoundingClientRect();
        const screenX = e.clientX - rect.left;
        const screenY = e.clientY - rect.top;
        const st = useStudioStore.getState();
        const curDoc = st.document;
        const vp = st.viewport;
        const docX = (screenX - rect.width / 2 - vp.panX) / vp.zoom + curDoc.width / 2;
        const docY = (screenY - rect.height / 2 - vp.panY) / vp.zoom + curDoc.height / 2;
        const hitPadDocPx = 12 / Math.max(0.25, vp.zoom);

        // Hit-test visible vector_text layers in top-to-bottom reverse painter's order
        // (supports rotated/scaled text and works regardless of active tool or prior selection!)
        for (let i = curDoc.layers.length - 1; i >= 0; i--) {
          const layer = curDoc.layers[i]!;
          if (hitTestVectorTextLayerAtDocPoint(layer, docX, docY, hitPadDocPx)) {
            if (st.activeTool !== 'select') {
              st.setActiveTool('select');
            }
            selectLayer(layer.id);
            setInlineEditingLayerId(layer.id);
            return;
          }
        }
      },
      [selectLayer, setInlineEditingLayerId],
    );

    const metalSpec = PRECIOUS_METAL_SPECS[doc.triZone.metalPreset];
    const pristineLayer = useMemo(
      () =>
        doc.layers.find(
          (l) => l.role === 'jewelry_subject' && (l.originalImageDataUrl || l.imageDataUrl),
        ) ?? doc.layers.find((l) => l.type === 'raster' && l.imageDataUrl),
      [doc.layers],
    );
    const pristineUrl = pristineLayer?.originalImageDataUrl ?? pristineLayer?.imageDataUrl;

    const compareCandidate = useMemo(
      () =>
        compareCandidateId
          ? doc.stagingCandidates.find((c) => c.id === compareCandidateId) ?? null
          : null,
      [compareCandidateId, doc.stagingCandidates],
    );

    const sortedCandidates = useMemo(() => {
      const items = [...doc.stagingCandidates];
      items.sort((a, b) => {
        if (matrixSort === 'deltaE') {
          const da = a.metrics?.deltaE00LockedChroma ?? 99;
          const db = b.metrics?.deltaE00LockedChroma ?? 99;
          return da - db;
        }
        if (matrixSort === 'qa') {
          const qa = a.qaJudge
            ? (a.qaJudge.structureScore + a.qaJudge.colorScore + a.qaJudge.shadowScore) / 3
            : -1;
          const qb = b.qaJudge
            ? (b.qaJudge.structureScore + b.qaJudge.colorScore + b.qaJudge.shadowScore) / 3
            : -1;
          return qb - qa;
        }
        if (matrixSort === 'cost') {
          return a.costCny - b.costCny;
        }
        return b.createdAt - a.createdAt;
      });
      return items;
    }, [doc.stagingCandidates, matrixSort]);

    const caliperStats = useMemo(() => {
      if (!doc.caliper) return null;
      const distPx = Math.hypot(
        doc.caliper.x2 - doc.caliper.x1,
        doc.caliper.y2 - doc.caliper.y1,
      );
      const pxPerMm = distPx / Math.max(0.1, doc.caliper.refMm);
      return { distPx, pxPerMm };
    }, [doc.caliper]);

    const roiStats = useMemo(() => {
      if (!doc.roiBox) return null;
      const pxPerMm = doc.roiBox.bodyRefPx / Math.max(0.1, doc.roiBox.bodyRefMm);
      const expectedJewelryPx = doc.roiBox.jewelryMm * pxPerMm;
      return { pxPerMm, expectedJewelryPx };
    }, [doc.roiBox]);

    const updateDividerFromClientX = (clientX: number) => {
      const rect = compareFrameRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const ratio = Math.min(0.98, Math.max(0.02, (clientX - rect.left) / rect.width));
      dispatchCommand({ type: 'SET_SPLIT_WIPE', enabled: true, ratio }, 'ui');
    };

    const handleComparePointerMove = (
      e: React.PointerEvent<HTMLDivElement>,
      leftImg: string,
      rightImg: string,
      leftLabel: string,
      rightLabel: string,
    ) => {
      if (draggingDivider) {
        updateDividerFromClientX(e.clientX);
      }
      if (!doc.loupeEnabled) {
        if (loupeState) setLoupeState(null);
        return;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      const relX = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      const relY = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
      const isLeftSide = relX < doc.splitWipeRatio;
      setLoupeState({
        mode: 'css_image',
        imageUrl: isLeftSide ? leftImg : rightImg,
        label: isLeftSide ? leftLabel : rightLabel,
        relX,
        relY,
        clientX: e.clientX,
        clientY: e.clientY,
      });
    };

    const handleMatrixCardMouseMove = (
      e: React.MouseEvent<HTMLDivElement>,
      imageUrl: string,
      label: string,
    ) => {
      if (!doc.loupeEnabled) {
        if (loupeState) setLoupeState(null);
        return;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      const relX = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      const relY = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
      setLoupeState({
        mode: 'css_image',
        imageUrl,
        label,
        relX,
        relY,
        clientX: e.clientX,
        clientY: e.clientY,
      });
    };

    return (
      <main
        className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[#090a0d]"
        onDragOver={(e) => {
          e.preventDefault();
          if (!dragFileActive) setDragFileActive(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          setDragFileActive(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragFileActive(false);
          const files = Array.from(e.dataTransfer.files);
          if (files.length > 0) onDropFiles(files);
        }}
      >
        {/* Persistent Dual-Canvas GPU (PixiJS v8) + Vector Overlay (LeaferJS) Stage */}
        <div
          className={`relative h-full w-full flex-1 ${
            workspaceMode === 'matrix' ? 'pointer-events-none opacity-0' : 'opacity-100'
          }`}
        >
          {/* Synchronized Dual-Canvas Container */}
          <div
            ref={stageHostRef}
            onPointerDownCapture={() => {
              if (useStudioStore.getState().inlineEditingLayerId !== null) {
                inlineTextareaRef.current?.blur();
              }
            }}
            onDoubleClick={handleStageDoubleClick}
            className="relative h-full w-full overflow-hidden bg-[#090a0d]"
            data-testid="lumina-dual-canvas-host"
          />

          {/* In-Place Floating Text Editor Overlay (§2.2 Exact Dual-Canvas Coordinate Mapping) */}
          {inlineEditingLayer && (() => {
            const rawScreenX =
              stageSize.width / 2 +
              viewport.panX +
              (inlineEditingLayer.transform.x - doc.width / 2) * viewport.zoom;
            const rawScreenY =
              stageSize.height / 2 +
              viewport.panY +
              (inlineEditingLayer.transform.y - doc.height / 2) * viewport.zoom;
            const effectiveFontSizePx = Math.min(
              44,
              Math.max(
                14,
                Math.round(
                  inlineEditingLayer.textData.fontSize *
                    inlineEditingLayer.transform.scaleY *
                    viewport.zoom,
                ),
              ),
            );
            const clampedLeft = Math.max(
              16,
              Math.min(Math.max(16, stageSize.width - 340), rawScreenX),
            );
            const clampedTop = Math.max(
              62,
              Math.min(Math.max(62, stageSize.height - 176), rawScreenY),
            );
            const lineCount = Math.max(2, inlineDraftText.split('\n').length);

            return (
              <div
                className="pointer-events-auto absolute z-30 min-w-[300px] max-w-[480px] rounded-xl border-2 border-[#e6c27a] bg-[#131620]/96 p-2.5 shadow-[0_18px_48px_rgba(0,0,0,0.82)] backdrop-blur-md"
                style={{
                  left: clampedLeft,
                  top: clampedTop,
                }}
              >
                <textarea
                  ref={inlineTextareaRef}
                  rows={Math.min(6, lineCount)}
                  value={inlineDraftText}
                  onChange={(e) => setInlineDraftText(e.target.value)}
                  onBlur={() => commitInlineTextEdit()}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setInlineEditingLayerId(null);
                      return;
                    }
                    if (e.key === 'Enter' && (!e.shiftKey || e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      commitInlineTextEdit();
                    }
                  }}
                  style={{
                    fontFamily: inlineEditingLayer.textData.fontFamily,
                    fontSize: `${effectiveFontSizePx}px`,
                    fontWeight:
                      inlineEditingLayer.textData
                        .fontWeight as React.CSSProperties['fontWeight'],
                    color:
                      inlineEditingLayer.textData.color === '#15171e' ||
                      inlineEditingLayer.textData.color === '#11131a'
                        ? '#f4e3be'
                        : inlineEditingLayer.textData.color,
                    lineHeight: 1.35,
                  }}
                  className="w-full resize-y rounded-lg border border-[#2a3044] bg-[#0b0d13] px-2.5 py-1.5 outline-none focus:border-[#e6c27a]"
                />
                <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#8e95a8]">
                  <span>Enter 完成 · Shift+Enter 换行 · Esc 取消</span>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      commitInlineTextEdit();
                    }}
                    className="flex items-center gap-1 rounded-md bg-[#e6c27a] px-2.5 py-0.5 font-semibold text-[#0e0f13] hover:bg-[#f4d89b]"
                  >
                    <Check className="h-3 w-3" />
                    <span>完成</span>
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Drag-and-Drop Luxury Halo */}
          {dragFileActive && (
            <div className="pointer-events-none absolute inset-4 z-30 flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-[#e6c27a] bg-[#0e0f13]/82 backdrop-blur-sm">
              <Upload className="h-7 w-7 text-[#e6c27a]" />
              <div className="mt-2 text-[13px] font-semibold text-[#f4d89b]">
                释放即可导入饰品图片或 .psd 分层文件
              </div>
              <div className="mt-0.5 text-[11px] text-[#a1a7b8]">
                支持 PNG / JPG / WebP / SVG 与多层 Adobe Photoshop (.psd)
              </div>
            </div>
          )}

          {/* Canva Mode Top Context Pill OR Pro Mode Technical Telemetry HUD */}
          {uiEdition === 'canva' ? (
            canvaViewMode === 'single' ? canvaTopOverlay : null
          ) : (
            <div className="pointer-events-none absolute inset-x-3 top-2.5 z-20 flex items-start justify-between gap-2">
            {/* Left HUD Cluster */}
            <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
              <div className="flex items-center gap-2 rounded border border-[#292d3b] bg-[#0e0f13]/88 px-2.5 py-1 text-[11px] backdrop-blur-md">
                <span className="font-mono text-[10px] tabular-nums text-[#a1a7b8]">
                  {doc.width}×{doc.height}
                </span>
                <span className="h-3 w-px bg-[#292d3b]" />
                <span className="font-medium text-[#f4d89b]">
                  {TOOL_LABELS[activeTool] ?? activeTool}
                </span>
                <span className="h-3 w-px bg-[#292d3b]" />
                <span className="flex items-center gap-1.5 text-[10px] text-[#a1a7b8]">
                  <span
                    className="h-2 w-2 rounded-full border border-white/25"
                    style={{ backgroundColor: metalSpec.swatchHex }}
                  />
                  {metalSpec.labelZh}
                </span>
              </div>

              {/* Contextual Tool Micro-HUDs */}
              {activeTool === 'mask_brush' && (
                <div className="flex items-center gap-2 rounded border border-[#e6c27a]/35 bg-[#15171e]/94 px-2.5 py-1 text-[10px] backdrop-blur-md">
                  <div className="flex items-center rounded border border-[#292d3b] bg-[#0e0f13] p-0.5">
                    <button
                      type="button"
                      onClick={() => setMaskBrushMode('paint')}
                      className={`flex items-center gap-1 rounded px-1.5 py-0.5 ${
                        maskBrushMode === 'paint'
                          ? 'bg-[#e6c27a]/20 text-[#f4d89b]'
                          : 'text-[#a1a7b8]'
                      }`}
                    >
                      <Paintbrush className="h-2.5 w-2.5" />
                      涂抹
                    </button>
                    <button
                      type="button"
                      onClick={() => setMaskBrushMode('erase')}
                      className={`flex items-center gap-1 rounded px-1.5 py-0.5 ${
                        maskBrushMode === 'erase'
                          ? 'bg-[#e6c27a]/20 text-[#f4d89b]'
                          : 'text-[#a1a7b8]'
                      }`}
                    >
                      <Eraser className="h-2.5 w-2.5" />
                      擦除
                    </button>
                  </div>
                  {(['A', 'B', 'C'] as const).map((zone) => (
                    <button
                      key={zone}
                      type="button"
                      onClick={() => {
                        setMaskBrushZone(zone);
                        dispatchCommand(
                          {
                            type: 'UPDATE_TRIZONE',
                            patch: {
                              mode:
                                zone === 'A'
                                  ? 'strict'
                                  : zone === 'B'
                                    ? 'metal_edge'
                                    : 'gem_refract',
                              edgeAbsorptionPx: zone === 'A' ? 2 : zone === 'B' ? 6 : 12,
                            },
                          },
                          'ui',
                        );
                      }}
                      className={`rounded px-1.5 py-0.5 font-medium transition-colors ${
                        maskBrushZone === zone
                          ? 'bg-[#e6c27a]/20 text-[#f4d89b]'
                          : 'text-[#a1a7b8] hover:text-[#eef0f6]'
                      }`}
                    >
                      {zone === 'A'
                        ? 'Zone A'
                        : zone === 'B'
                          ? 'Zone B'
                          : 'Zone C'}
                    </button>
                  ))}
                  <span className="font-mono tabular-nums text-[#a1a7b8]">
                    {maskBrushSize}px
                  </span>
                  <input
                    type="range"
                    min={4}
                    max={80}
                    value={maskBrushSize}
                    onChange={(e) => setMaskBrushSize(Number(e.target.value))}
                    className="lumina-slider w-16"
                  />
                  <button
                    type="button"
                    onClick={() => overlayRef.current?.clearMask()}
                    className="text-[#a1a7b8] hover:text-[#f87171]"
                  >
                    清空
                  </button>
                </div>
              )}

              {activeTool === 'caliper' && (
                <div className="flex items-center gap-2 rounded border border-[#e6c27a]/35 bg-[#15171e]/94 px-2.5 py-1 text-[10px] backdrop-blur-md">
                  <Crosshair className="h-3 w-3 text-[#e6c27a]" />
                  {caliperStats ? (
                    <>
                      <span className="font-mono tabular-nums text-[#eef0f6]">
                        {Math.round(caliperStats.distPx)}px = {doc.caliper?.refMm}mm
                      </span>
                      <span className="font-mono tabular-nums text-[#e6c27a]">
                        ({caliperStats.pxPerMm.toFixed(2)} px/mm)
                      </span>
                      <button
                        type="button"
                        onClick={() => setCaliper(null)}
                        className="text-[#6c7285] hover:text-[#eef0f6]"
                      >
                        清除
                      </button>
                    </>
                  ) : (
                    <span className="text-[#a1a7b8]">
                      在画布两点拖拽标定指宽/耳垂物理长度
                    </span>
                  )}
                </div>
              )}

              {activeTool === 'roi' && (
                <div className="flex items-center gap-2 rounded border border-[#e6c27a]/35 bg-[#15171e]/94 px-2.5 py-1 text-[10px] backdrop-blur-md">
                  {doc.roiBox && roiStats ? (
                    <>
                      <span className="font-mono tabular-nums text-[#eef0f6]">
                        ROI {Math.round(doc.roiBox.width)}×{Math.round(doc.roiBox.height)}px
                      </span>
                      <span className="text-[#292d3b]">|</span>
                      <span className="font-mono tabular-nums text-[#e6c27a]">
                        饰品 {doc.roiBox.jewelryMm}mm ≈ {Math.round(roiStats.expectedJewelryPx)}px
                      </span>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        dispatchCommand(
                          {
                            type: 'SET_ROI_BOX',
                            roiBox: {
                              x: Math.round(doc.width * 0.28),
                              y: Math.round(doc.height * 0.28),
                              width: Math.round(doc.width * 0.44),
                              height: Math.round(doc.height * 0.44),
                              jewelryMm: pristineLayer?.realWidthMm ?? 14.5,
                              bodyRefMm: 16,
                              bodyRefPx: 140,
                            },
                          },
                          'ui',
                        )
                      }
                      className="text-[#f4d89b] hover:underline"
                    >
                      + 在画布拖拽或点击生成标准佩戴 ROI 框
                    </button>
                  )}
                </div>
              )}

              {activeTool === 'relight' && (
                <div className="flex items-center gap-2 rounded border border-[#e6c27a]/35 bg-[#15171e]/94 px-2.5 py-1 font-mono text-[10px] tabular-nums text-[#f4d89b] backdrop-blur-md">
                  <span>
                    主光 ({doc.relight.lightX.toFixed(2)}, {doc.relight.lightY.toFixed(2)})
                  </span>
                  <span className="text-[#6c7285]">· 拖拽画布光球实时重打光</span>
                </div>
              )}
            </div>

            {/* Right HUD Cluster */}
            <div className="pointer-events-auto flex items-center gap-1.5">
              {isProcessing && (
                <div className="flex items-center gap-2 rounded border border-[#e6c27a]/45 bg-[#191611]/95 px-2.5 py-1 text-[11px] text-[#f4d89b] shadow-lg backdrop-blur-md">
                  <Activity className="h-3.5 w-3.5 animate-pulse text-[#e6c27a]" />
                  <span className="max-w-[260px] truncate">{processingLabel ?? '处理中...'}</span>
                </div>
              )}

              {doc.splitWipeEnabled && !compareCandidate && (
                <div className="flex items-center gap-1.5 rounded border border-[#e6c27a]/40 bg-[#0e0f13]/90 px-2 py-1 font-mono text-[10px] tabular-nums text-[#f4d89b] backdrop-blur-md">
                  <Columns2 className="h-3 w-3 text-[#e6c27a]" />
                  <span>卷帘 {Math.round(doc.splitWipeRatio * 100)}%</span>
                </div>
              )}

              {doc.loupeEnabled && !compareCandidate && (
                <div className="flex items-center gap-1.5 rounded border border-[#e6c27a]/40 bg-[#0e0f13]/90 px-2 py-1 font-mono text-[10px] text-[#f4d89b] backdrop-blur-md">
                  <Search className="h-3 w-3 text-[#e6c27a]" />
                  <span>400% 微距镜开启</span>
                </div>
              )}
            </div>
          </div>
          )}

          {/* Interactive Candidate Before/After Split-Wipe + 400% Loupe Inspection Overlay */}
          {compareCandidate && (
            <div className="absolute inset-0 z-[25] flex flex-col bg-[#090a0d]/95 backdrop-blur-sm">
              {/* Compare Overlay Header */}
              <div className="flex h-10 shrink-0 items-center justify-between border-b border-[#292d3b] bg-[#15171e] px-3">
                <div className="flex items-center gap-2.5">
                  <Columns2 className="h-3.5 w-3.5 text-[#e6c27a]" />
                  <span className="text-[11px] font-semibold text-[#eef0f6]">
                    候选卷帘精审 · {compareCandidate.model}
                  </span>
                  <div className="flex items-center rounded border border-[#292d3b] bg-[#0e0f13] p-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setCompareLeftSource('raw_ai')}
                      className={`rounded px-2 py-0.5 transition-colors ${
                        compareLeftSource === 'raw_ai'
                          ? 'bg-[#1c1f29] text-[#f4d89b]'
                          : 'text-[#a1a7b8] hover:text-[#eef0f6]'
                      }`}
                    >
                      左侧: AI 未锁色原图
                    </button>
                    <button
                      type="button"
                      onClick={() => setCompareLeftSource('pristine_jewelry')}
                      className={`rounded px-2 py-0.5 transition-colors ${
                        compareLeftSource === 'pristine_jewelry'
                          ? 'bg-[#1c1f29] text-[#f4d89b]'
                          : 'text-[#a1a7b8] hover:text-[#eef0f6]'
                      }`}
                    >
                      左侧: 原始锁定饰品
                    </button>
                  </div>
                  {compareCandidate.metrics && (
                    <span
                      className={`flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                        statusColorClasses(compareCandidate.metrics.status).badge
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          statusColorClasses(compareCandidate.metrics.status).dot
                        }`}
                      />
                      ΔE₀₀ {compareCandidate.metrics.deltaE00RawChroma.toFixed(2)} →{' '}
                      {compareCandidate.metrics.deltaE00LockedChroma.toFixed(2)}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => dispatchCommand({ type: 'TOGGLE_LOUPE' }, 'ui')}
                    className={`flex items-center gap-1 rounded border px-2 py-1 text-[10px] transition-colors ${
                      doc.loupeEnabled
                        ? 'border-[#e6c27a] bg-[#e6c27a]/15 text-[#f4d89b]'
                        : 'border-[#292d3b] bg-[#1c1f29] text-[#a1a7b8] hover:text-[#eef0f6]'
                    }`}
                  >
                    <Search className="h-3 w-3" />
                    400% 放大镜
                  </button>
                  <button
                    type="button"
                    onClick={() => onRunQaJudge(compareCandidate.id)}
                    className="flex items-center gap-1 rounded border border-[#292d3b] bg-[#1c1f29] px-2 py-1 text-[10px] text-[#eef0f6] hover:border-[#373c4f]"
                  >
                    <ShieldCheck className="h-3 w-3 text-[#e6c27a]" />
                    AI 质检
                  </button>
                  <button
                    type="button"
                    onClick={() => onPromoteAndLock(compareCandidate.id)}
                    className="flex items-center gap-1 rounded bg-[#e6c27a] px-2.5 py-1 text-[10px] font-semibold text-[#0e0f13] hover:bg-[#f4d89b]"
                  >
                    <Check className="h-3 w-3" />
                    采纳并执行高低频+色度锁
                  </button>
                  <button
                    type="button"
                    onClick={onCloseCompare}
                    className="rounded p-1 text-[#a1a7b8] hover:bg-[#1c1f29] hover:text-[#eef0f6]"
                    aria-label="退出卷帘对比"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Interactive Split-Wipe Frame */}
              <div className="flex min-h-0 flex-1 items-center justify-center p-6 pb-28">
                {(() => {
                  const leftImg =
                    compareLeftSource === 'pristine_jewelry' && pristineUrl
                      ? pristineUrl
                      : compareCandidate.rawImageUrl;
                  const rightImg = compareCandidate.imageUrl;
                  const leftLabel =
                    compareLeftSource === 'pristine_jewelry' ? '原始饰品' : 'AI Raw';
                  const rightLabel = 'Tri-Zone 锁色';

                  return (
                    <div
                      ref={compareFrameRef}
                      onPointerMove={(e) =>
                        handleComparePointerMove(e, leftImg, rightImg, leftLabel, rightLabel)
                      }
                      onPointerUp={() => setDraggingDivider(false)}
                      onPointerLeave={() => {
                        setDraggingDivider(false);
                        setLoupeState(null);
                      }}
                      className="relative aspect-square h-full max-h-[680px] max-w-[680px] select-none overflow-hidden rounded-md border border-[#373c4f] lumina-checkerboard shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
                    >
                      {/* Right Layer (Tri-Zone Locked Final) */}
                      <img
                        src={rightImg}
                        alt="Tri-Zone Locked Candidate"
                        draggable={false}
                        className="h-full w-full object-contain"
                      />

                      {/* Left Layer (Raw AI or Pristine Jewelry, clipped by splitWipeRatio) */}
                      <div
                        className="absolute inset-0 overflow-hidden"
                        style={{
                          clipPath: `inset(0 ${(1 - doc.splitWipeRatio) * 100}% 0 0)`,
                        }}
                      >
                        <img
                          src={leftImg}
                          alt="Comparison Base"
                          draggable={false}
                          className="h-full w-full object-contain"
                        />
                      </div>

                      {/* Corner Labels */}
                      <div className="pointer-events-none absolute left-3 top-3 rounded border border-[#292d3b] bg-[#0e0f13]/85 px-2 py-0.5 text-[10px] font-medium text-[#a1a7b8]">
                        {leftLabel}
                      </div>
                      <div className="pointer-events-none absolute right-3 top-3 rounded border border-[#e6c27a]/40 bg-[#0e0f13]/85 px-2 py-0.5 text-[10px] font-medium text-[#f4d89b]">
                        {rightLabel}
                      </div>

                      {/* Champagne Vertical Divider Handle */}
                      <div
                        role="slider"
                        aria-label="卷帘对比分割线"
                        aria-valuemin={2}
                        aria-valuemax={98}
                        aria-valuenow={Math.round(doc.splitWipeRatio * 100)}
                        tabIndex={0}
                        onPointerDown={(e) => {
                          e.currentTarget.setPointerCapture(e.pointerId);
                          setDraggingDivider(true);
                          updateDividerFromClientX(e.clientX);
                        }}
                        className="absolute inset-y-0 z-10 w-6 -translate-x-1/2 cursor-ew-resize"
                        style={{ left: `${doc.splitWipeRatio * 100}%` }}
                      >
                        <div className="mx-auto h-full w-[1.5px] bg-[#e6c27a] shadow-[0_0_10px_rgba(230,194,122,0.8)]" />
                        <div className="absolute left-1/2 top-1/2 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#e6c27a] bg-[#0e0f13]/95 text-[#f4d89b] shadow-lg">
                          <Columns2 className="h-3.5 w-3.5" />
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>
          )}

          {/* Bottom Floating ROI / Staging Drawer OR Canva Multi-Page Filmstrip */}
          {children}

          {/* Canva 5-Page Suite Storyboard Grid Overlay */}
          {uiEdition === 'canva' && canvaViewMode === 'suite_grid' && suiteGridOverlay}
        </div>

        {/* Multi-Image Comparison Matrix View */}
        {workspaceMode === 'matrix' && (
          <section
            className="absolute inset-0 z-30 flex flex-col overflow-hidden bg-[#090a0d]"
            aria-label="多图对比矩阵"
          >
            {/* Matrix Header Toolbar */}
            <div className="flex h-11 shrink-0 items-center justify-between border-b border-[#292d3b] bg-[#15171e] px-4">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#eef0f6]">
                  <LayoutGrid className="h-3.5 w-3.5 text-[#e6c27a]" />
                  <span>多图对比选片矩阵</span>
                </div>
                <span className="font-mono text-[11px] tabular-nums text-[#a1a7b8]">
                  {doc.stagingCandidates.length} 张候选 · SKU 基准已锁定
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center rounded border border-[#292d3b] bg-[#0e0f13] p-0.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setMatrixShowRaw(false)}
                    className={`rounded px-2 py-0.5 ${
                      !matrixShowRaw ? 'bg-[#1c1f29] text-[#f4d89b]' : 'text-[#a1a7b8]'
                    }`}
                  >
                    Tri-Zone 锁色态
                  </button>
                  <button
                    type="button"
                    onClick={() => setMatrixShowRaw(true)}
                    className={`rounded px-2 py-0.5 ${
                      matrixShowRaw ? 'bg-[#1c1f29] text-[#f4d89b]' : 'text-[#a1a7b8]'
                    }`}
                  >
                    AI 原始直出
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => dispatchCommand({ type: 'TOGGLE_LOUPE' }, 'ui')}
                  className={`flex items-center gap-1 rounded border px-2 py-1 text-[10px] ${
                    doc.loupeEnabled
                      ? 'border-[#e6c27a] bg-[#e6c27a]/15 text-[#f4d89b]'
                      : 'border-[#292d3b] bg-[#1c1f29] text-[#a1a7b8] hover:text-[#eef0f6]'
                  }`}
                >
                  <Search className="h-3 w-3" />
                  400% 悬停检视
                </button>

                <select
                  value={matrixSort}
                  onChange={(e) => setMatrixSort(e.target.value as MatrixSortKey)}
                  aria-label="排序方式"
                  className="h-7 rounded border border-[#292d3b] bg-[#0e0f13] px-2 text-[10px] text-[#eef0f6] outline-none focus:border-[#e6c27a]"
                >
                  <option value="newest">按最新生成</option>
                  <option value="deltaE">按 ΔE₀₀ 色准最优</option>
                  <option value="qa">按 AI 质检最高</option>
                  <option value="cost">按单张成本最低</option>
                </select>

                <div className="flex items-center rounded border border-[#292d3b] bg-[#0e0f13] p-0.5 font-mono text-[10px]">
                  {([2, 3, 4] as const).map((cols) => (
                    <button
                      key={cols}
                      type="button"
                      onClick={() => setMatrixCols(cols)}
                      className={`rounded px-1.5 py-0.5 ${
                        matrixCols === cols ? 'bg-[#1c1f29] text-[#e6c27a]' : 'text-[#6c7285]'
                      }`}
                    >
                      {cols}列
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Matrix Content Grid */}
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {sortedCandidates.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center rounded-lg border border-dashed border-[#292d3b] bg-[#0e0f13]/60 px-6 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[#e6c27a]/35 bg-[#15171e] text-[#e6c27a]">
                    <Sparkles className="h-5 w-5" />
                  </div>
                  <h2 className="mt-3 text-[14px] font-semibold text-[#eef0f6]">
                    尚无待选 AI 生成候选图
                  </h2>
                  <p className="mt-1 max-w-md text-[11px] leading-relaxed text-[#a1a7b8]">
                    在精修画布底部的 ROI 候选抽屉中批量生成不同模型（Banana-3 / GPT-Image 2.6 / SeeDream 5.5）方案后，可在此并排对比 CIEDE2000 ΔE₀₀ 色差、Zone A 结构 PSNR 与单张成本。
                  </p>
                  <div className="mt-4 flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setWorkspaceMode('studio')}
                      className="rounded border border-[#373c4f] bg-[#1c1f29] px-3 py-1.5 text-[11px] text-[#eef0f6] hover:border-[#e6c27a]/50"
                    >
                      返回精修画布
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        dispatchCommand(
                          {
                            type: 'TRIGGER_AI_SCENE',
                            prompt:
                              '高奢珠宝微距棚拍，黑曜石丝绒台面，冷调黑白卡高光勾边，严格保持原始贵金属色度与镶爪结构',
                            resolution: '2K',
                            autoColorLock: true,
                          },
                          'ui',
                        );
                      }}
                      className="rounded bg-[#e6c27a] px-3.5 py-1.5 text-[11px] font-semibold text-[#0e0f13] hover:bg-[#f4d89b]"
                    >
                      立即生成首张对比样图
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  className={`grid gap-3.5 ${
                    matrixCols === 2
                      ? 'grid-cols-2'
                      : matrixCols === 4
                        ? 'grid-cols-2 xl:grid-cols-4'
                        : 'grid-cols-2 lg:grid-cols-3'
                  }`}
                >
                  {/* Reference Pristine Jewelry Anchor Card */}
                  {pristineUrl && (
                    <article className="flex flex-col overflow-hidden rounded-md border border-[#e6c27a]/35 bg-[#15171e]">
                      <div
                        onMouseMove={(e) =>
                          handleMatrixCardMouseMove(e, pristineUrl, '原始基准 SKU')
                        }
                        onMouseLeave={() => setLoupeState(null)}
                        className="relative aspect-square w-full overflow-hidden border-b border-[#292d3b] lumina-checkerboard"
                      >
                        <img
                          src={pristineUrl}
                          alt="Pristine Reference"
                          className="h-full w-full object-contain p-3"
                        />
                        <span className="absolute left-2 top-2 rounded border border-[#e6c27a]/50 bg-[#0e0f13]/90 px-2 py-0.5 text-[10px] font-semibold text-[#f4d89b]">
                          基准原饰品 · 锚定锚点
                        </span>
                      </div>
                      <div className="flex flex-1 flex-col justify-between p-3">
                        <div>
                          <div className="truncate text-[12px] font-medium text-[#eef0f6]">
                            {pristineLayer?.name ?? '锁定原饰品主体'}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-[#a1a7b8]">
                            <span className="rounded bg-[#1c1f29] px-1.5 py-0.5 text-[#e6c27a]">
                              ΔE₀₀ 0.00
                            </span>
                            <span className="rounded bg-[#1c1f29] px-1.5 py-0.5">
                              {metalSpec.labelZh}
                            </span>
                            {pristineLayer?.realWidthMm && (
                              <span className="rounded bg-[#1c1f29] px-1.5 py-0.5">
                                {pristineLayer.realWidthMm}mm
                              </span>
                            )}
                          </div>
                        </div>
                        <p className="mt-2 text-[10px] text-[#6c7285]">
                          所有候选方案均以此底片作为 Zone A 高频纹理与 CIE Lab 色度锁的物理基准。
                        </p>
                      </div>
                    </article>
                  )}

                  {/* Candidate Comparison Cards */}
                  {sortedCandidates.map((cand: StagingCandidate) => {
                    const st = statusColorClasses(cand.metrics?.status);
                    const displayUrl = matrixShowRaw ? cand.rawImageUrl : cand.imageUrl;
                    const isActive = doc.activeCandidateId === cand.id;
                    const avgQa = cand.qaJudge
                      ? Math.round(
                          (cand.qaJudge.structureScore +
                            cand.qaJudge.colorScore +
                            cand.qaJudge.shadowScore) /
                            3,
                        )
                      : null;

                    return (
                      <article
                        key={cand.id}
                        className={`flex flex-col overflow-hidden rounded-md border bg-[#15171e] transition-colors ${
                          isActive
                            ? 'border-[#e6c27a]/70 shadow-[0_0_24px_rgba(230,194,122,0.12)]'
                            : 'border-[#292d3b] hover:border-[#373c4f]'
                        }`}
                      >
                        <div
                          onMouseMove={(e) =>
                            handleMatrixCardMouseMove(
                              e,
                              displayUrl,
                              matrixShowRaw ? `${cand.model} Raw` : `${cand.model} 锁色`,
                            )
                          }
                          onMouseLeave={() => setLoupeState(null)}
                          className="relative aspect-square w-full overflow-hidden border-b border-[#292d3b] lumina-checkerboard"
                        >
                          <img
                            src={displayUrl}
                            alt={cand.prompt}
                            className="h-full w-full object-contain"
                          />
                          <div className="absolute left-2 top-2 flex items-center gap-1">
                            <span className="rounded border border-[#292d3b] bg-[#0e0f13]/90 px-1.5 py-0.5 font-mono text-[9px] text-[#eef0f6]">
                              {cand.model}
                            </span>
                            <span className="rounded border border-[#292d3b] bg-[#0e0f13]/85 px-1.5 py-0.5 text-[9px] text-[#a1a7b8]">
                              {cand.kind === 'roi_wear' ? 'ROI佩戴' : '场景图'}
                            </span>
                          </div>

                          <div className="absolute right-2 top-2 flex items-center gap-1 font-mono text-[10px] tabular-nums">
                            <span className="rounded bg-[#0e0f13]/90 px-1.5 py-0.5 text-[#e6c27a]">
                              ¥{cand.costCny.toFixed(3)}
                            </span>
                            <span className="rounded bg-[#0e0f13]/90 px-1.5 py-0.5 text-[#a1a7b8]">
                              {cand.latencySec.toFixed(1)}s
                            </span>
                          </div>

                          {cand.metrics && (
                            <div
                              className={`absolute bottom-2 left-2 flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] tabular-nums backdrop-blur-md ${st.badge}`}
                            >
                              <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                              <span>ΔE₀₀ {cand.metrics.deltaE00LockedChroma.toFixed(2)}</span>
                              <span className="opacity-70">
                                (PSNR {cand.metrics.zoneAPsnrAfter.toFixed(1)}dB)
                              </span>
                            </div>
                          )}

                          {avgQa !== null && (
                            <div className="absolute bottom-2 right-2 rounded border border-[#e6c27a]/40 bg-[#0e0f13]/90 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[#f4d89b]">
                              QA {avgQa}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-1 flex-col justify-between p-3">
                          <div>
                            <p className="line-clamp-2 text-[11px] leading-snug text-[#eef0f6]">
                              {cand.prompt}
                            </p>
                            {cand.qaJudge && (
                              <div className="mt-2 grid grid-cols-3 gap-1.5 font-mono text-[9px] tabular-nums">
                                <div className="rounded bg-[#0e0f13] px-1.5 py-1 text-center">
                                  <div className="text-[#6c7285]">结构</div>
                                  <div className="text-[#eef0f6]">{cand.qaJudge.structureScore}</div>
                                </div>
                                <div className="rounded bg-[#0e0f13] px-1.5 py-1 text-center">
                                  <div className="text-[#6c7285]">色准</div>
                                  <div className="text-[#34d399]">{cand.qaJudge.colorScore}</div>
                                </div>
                                <div className="rounded bg-[#0e0f13] px-1.5 py-1 text-center">
                                  <div className="text-[#6c7285]">光影</div>
                                  <div className="text-[#e6c27a]">{cand.qaJudge.shadowScore}</div>
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="mt-3 flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setWorkspaceMode('studio');
                                onOpenCompare(cand.id);
                              }}
                              className="flex flex-1 items-center justify-center gap-1 rounded border border-[#292d3b] bg-[#1c1f29] py-1 text-[10px] text-[#eef0f6] hover:border-[#373c4f]"
                            >
                              <Columns2 className="h-3 w-3 text-[#e6c27a]" />
                              卷帘
                            </button>
                            <button
                              type="button"
                              onClick={() => onRunQaJudge(cand.id)}
                              className="flex items-center justify-center rounded border border-[#292d3b] bg-[#1c1f29] px-2 py-1 text-[10px] text-[#a1a7b8] hover:border-[#373c4f] hover:text-[#eef0f6]"
                              title="运行 gem-4-hydrogen AI 质检"
                            >
                              <ShieldCheck className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onPromoteAndLock(cand.id);
                                setWorkspaceMode('studio');
                              }}
                              className="flex flex-1 items-center justify-center gap-1 rounded bg-[#e6c27a] py-1 text-[10px] font-semibold text-[#0e0f13] hover:bg-[#f4d89b]"
                            >
                              <Check className="h-3 w-3" />
                              采纳
                            </button>
                            <button
                              type="button"
                              onClick={() => removeStagingCandidate(cand.id)}
                              className="rounded border border-[#292d3b] bg-[#1c1f29] p-1 text-[#6c7285] hover:border-[#f87171]/40 hover:text-[#f87171]"
                              aria-label="删除候选"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}

        {/* 400% Floating Circular Precision Magnifier Loupe */}
        {loupeState && doc.loupeEnabled && <MagnifierLens state={loupeState} magnification={4} />}
      </main>
    );
  },
);
