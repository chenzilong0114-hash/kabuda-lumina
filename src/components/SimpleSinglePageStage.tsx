import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Box,
  Check,
  Download,
  Eraser,
  Eye,
  Image as ImageIcon,
  ImagePlus,
  Maximize2,
  Minus,
  Move,
  Paintbrush,
  Pencil,
  Plus,
  RefreshCw,
  Scissors,
  Sparkles,
  SquareDashedMousePointer,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { apiClient } from '../services/apiClient';
import { studioHistory, useStudioStore } from '../store/studioStore';
import type { LayerNode } from '../types/document';

export type SingleEditMode = 'text' | 'split_resize' | 'region_inpaint';

export interface SplitResizeSession {
  pageId: string;
  cleanBackgroundUrl: string;
  cutoutUrl: string;
  cutoutNaturalW: number;
  cutoutNaturalH: number;
  /** Center X in document pixels */
  cx: number;
  /** Center Y in document pixels */
  cy: number;
  /** Original pixel-aligned center X at 100% scale */
  origCx?: number;
  /** Original pixel-aligned center Y at 100% scale */
  origCy?: number;
  /** Base width in document pixels at scale = 1.0 */
  baseW: number;
  /** Base height in document pixels at scale = 1.0 */
  baseH: number;
  /** User-controlled scale multiplier (0.25 .. 2.2) */
  scale: number;
}

interface SimpleSinglePageStageProps {
  editMode: SingleEditMode;
  onChangeEditMode: (mode: SingleEditMode) => void;
  splitSession: SplitResizeSession | null;
  onUpdateSplitSession: (patch: Partial<SplitResizeSession>) => void;
  onStartSplitResize: () => Promise<void>;
  onConfirmSplitReblend: (userNote?: string) => Promise<void>;
  onApplySplitDirectWithoutAi: () => Promise<void>;
  onCancelSplitResize: () => void;
  onConfirmRegionInpaint: (
    maskCanvas: HTMLCanvasElement,
    prompt: string,
    options?: { includeProductRefs?: boolean; customReferenceImageUrls?: string[] },
  ) => Promise<boolean>;
  onRegenerateThisPage: (instruction?: string) => Promise<void>;
  onDownloadThisPage: () => Promise<void>;
  onUploadProductFiles: (files: File[]) => Promise<void>;
  onOpenDirector3D?: (imageUrl: string, title: string) => void;
}

const QUICK_TEXT_COLORS = [
  { hex: '#ffffff', label: '纯白' },
  { hex: '#f4e3be', label: '浅香槟' },
  { hex: '#e6c27a', label: '暖金' },
  { hex: '#2b2118', label: '深墨棕' },
  { hex: '#15171e', label: '炭黑' },
];

const REGION_QUICK_PROMPTS = [
  {
    label: '对照原图修准细节',
    includeRefs: true,
    prompt:
      'Strictly reconstruct ONLY the product details inside this area to 100% match the exact structure, colors, material texture, and fine craftsmanship in the uploaded reference photos.',
  },
  {
    label: '去掉这块多余杂物',
    includeRefs: false,
    prompt:
      'Cleanly remove the unwanted object, flaw, or artifact inside this area and reconstruct smooth natural background, fabric, or skin seamlessly.',
  },
  {
    label: '优化此处质感与光影',
    includeRefs: false,
    prompt:
      'Naturally refine the material texture, smoothness, and lighting integration inside this area so it blends seamlessly with the surrounding photograph.',
  },
];

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('读取参考图失败'));
    reader.readAsDataURL(file);
  });
}

async function normalizeRegionRefFile(file: File): Promise<string> {
  let dataUrl = await readFileAsDataUrl(file);
  const lower = file.name.toLowerCase();
  if (
    lower.endsWith('.heic') ||
    lower.endsWith('.heif') ||
    file.type.includes('heic') ||
    file.type.includes('heif')
  ) {
    const conv = await apiClient.normalizeUploadedFile({
      dataUrl,
      fileName: file.name,
    });
    dataUrl = conv.imageDataUrl;
  }
  return await new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxSide = 1280;
      const w0 = img.naturalWidth || img.width || 1024;
      const h0 = img.naturalHeight || img.height || 1024;
      const scale = Math.min(1, maxSide / Math.max(w0, h0));
      const w = Math.max(32, Math.round(w0 * scale));
      const h = Math.max(32, Math.round(h0 * scale));
      if (scale === 1 && dataUrl.length < 1_800_000) {
        resolve(dataUrl);
        return;
      }
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      const keepPng =
        file.type === 'image/png' ||
        file.type === 'image/webp' ||
        lower.endsWith('.png') ||
        lower.endsWith('.webp');
      if (!keepPng) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(keepPng ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.92));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function inferIncludeProductRefs(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  // Explicit clothing/background/text/logo/removal edits should NOT inject product macro photos!
  if (
    /(去掉|删除|清除|擦掉|移除|刺绣|logo|写一个|加一个|印上|加字|文字|背景|衣服|袖子|领口|皮肤|头发|阴影|换成|改为|改成)/i.test(
      t,
    )
  ) {
    return false;
  }
  return /(原图|修准|还原|一致|珠子|花丝|材质|款|产品|商品|细节)/i.test(t);
}

export const SimpleSinglePageStage: React.FC<SimpleSinglePageStageProps> = ({
  editMode,
  onChangeEditMode,
  splitSession,
  onUpdateSplitSession,
  onStartSplitResize,
  onConfirmSplitReblend,
  onApplySplitDirectWithoutAi,
  onCancelSplitResize,
  onConfirmRegionInpaint,
  onRegenerateThisPage,
  onDownloadThisPage,
  onUploadProductFiles,
  onOpenDirector3D,
}) => {
  const doc = useStudioStore((s) => s.document);
  const activePageIndex = useStudioStore((s) => s.activePageIndex);
  const setCanvaViewMode = useStudioStore((s) => s.setCanvaViewMode);
  const selectedLayerId = useStudioStore((s) => s.selectedLayerId);
  const selectLayer = useStudioStore((s) => s.selectLayer);
  const dispatchCommand = useStudioStore((s) => s.dispatchCommand);
  const isProcessing = useStudioStore((s) => s.isProcessing);
  const processingLabel = useStudioStore((s) => s.processingLabel);

  const stageContainerRef = useRef<HTMLDivElement>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement>(null);
  const regionInputRef = useRef<HTMLTextAreaElement>(null);
  const regionRefInputRef = useRef<HTMLInputElement>(null);

  const [fitScale, setFitScale] = useState(0.5);
  const [editingTextLayerId, setEditingTextLayerId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState('');
  const [dragFileOver, setDragFileOver] = useState(false);

  // Split-resize note
  const [splitNote, setSplitNote] = useState('');

  // Region inpaint drawing & on-canvas floating prompt bar state
  const [regionTool, setRegionTool] = useState<'box' | 'brush'>('box');
  const [brushSizeDocPx, setBrushSizeDocPx] = useState(56);
  const [hasMaskSelection, setHasMaskSelection] = useState(false);
  const [regionPrompt, setRegionPrompt] = useState('');
  const [regionRefMode, setRegionRefMode] = useState<'auto' | 'on' | 'off'>('auto');
  const [regionCustomRefs, setRegionCustomRefs] = useState<
    Array<{ id: string; name: string; dataUrl: string }>
  >([]);
  const [loadingRegionRefs, setLoadingRegionRefs] = useState(false);
  const [selectionDocBounds, setSelectionDocBounds] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const [liveBoxPreview, setLiveBoxPreview] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);
  const [lastInpaintBeforeUrl, setLastInpaintBeforeUrl] = useState<string | null>(null);
  const [holdingCompareBefore, setHoldingCompareBefore] = useState(false);

  const effectiveIncludeRefs = useMemo(() => {
    if (regionRefMode === 'on') return true;
    if (regionRefMode === 'off') return false;
    if (regionCustomRefs.length > 0) return false;
    return inferIncludeProductRefs(regionPrompt);
  }, [regionPrompt, regionRefMode, regionCustomRefs.length]);

  const handleAttachRegionRefFiles = useCallback(async (files: File[]) => {
    const imageFiles = files.filter(
      (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|heic|heif)$/i.test(f.name),
    );
    if (imageFiles.length === 0) return;
    setLoadingRegionRefs(true);
    try {
      const normalized = await Promise.all(
        imageFiles.slice(0, 3).map(async (file) => ({
          id: `rref_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          name: file.name || '参考图.png',
          dataUrl: await normalizeRegionRefFile(file),
        })),
      );
      setRegionCustomRefs((prev) => [...prev, ...normalized].slice(0, 3));
      window.requestAnimationFrame(() => regionInputRef.current?.focus());
    } finally {
      setLoadingRegionRefs(false);
    }
  }, []);

  // Measure container to fit artboard cleanly
  useEffect(() => {
    const el = stageContainerRef.current;
    if (!el) return;
    const updateFit = () => {
      const rect = el.getBoundingClientRect();
      const availW = Math.max(240, rect.width - 48);
      const availH = Math.max(240, rect.height - 32);
      const next = Math.min(availW / Math.max(1, doc.width), availH / Math.max(1, doc.height), 1);
      setFitScale(Number(Math.max(0.18, next).toFixed(4)));
    };
    updateFit();
    const ro = new ResizeObserver(updateFit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [doc.width, doc.height]);

  // Reset inline text edit & clear region mask when switching pages or modes
  useEffect(() => {
    setEditingTextLayerId(null);
    if (maskCanvasRef.current) {
      const ctx = maskCanvasRef.current.getContext('2d');
      ctx?.clearRect(0, 0, maskCanvasRef.current.width, maskCanvasRef.current.height);
    }
    setHasMaskSelection(false);
    setSelectionDocBounds(null);
    setLiveBoxPreview(null);
    setRegionPrompt('');
    setRegionRefMode('auto');
    setRegionCustomRefs([]);
    setLastInpaintBeforeUrl(null);
    setHoldingCompareBefore(false);
  }, [doc.id, editMode]);

  // Auto-focus the floating prompt input the instant a user completes a selection box / brush stroke
  useEffect(() => {
    if (editMode === 'region_inpaint' && selectionDocBounds && !isProcessing) {
      const id = window.requestAnimationFrame(() => {
        regionInputRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(id);
    }
  }, [editMode, selectionDocBounds, isProcessing]);

  // Esc clears current region selection cleanly
  useEffect(() => {
    if (editMode !== 'region_inpaint' || !hasMaskSelection) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isProcessing) {
        e.preventDefault();
        const canvas = maskCanvasRef.current;
        if (canvas) {
          canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
        }
        setHasMaskSelection(false);
        setSelectionDocBounds(null);
        setLiveBoxPreview(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editMode, hasMaskSelection, isProcessing]);

  const selectedTextLayer = useMemo(
    () =>
      doc.layers.find(
        (l) => l.id === selectedLayerId && l.type === 'vector_text' && l.textData,
      ) ?? null,
    [doc.layers, selectedLayerId],
  );

  /* ---------------- Text Drag & Inline Edit Handlers ---------------- */
  const textDragRef = useRef<{
    layerId: string;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const handleTextPointerDown = (e: React.PointerEvent, layer: LayerNode) => {
    if (editMode !== 'text' || editingTextLayerId === layer.id) return;
    e.stopPropagation();
    selectLayer(layer.id);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    textDragRef.current = {
      layerId: layer.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: layer.transform.x,
      origY: layer.transform.y,
    };
  };

  const handleTextPointerMove = (e: React.PointerEvent, layer: LayerNode) => {
    const drag = textDragRef.current;
    if (!drag || drag.layerId !== layer.id) return;
    const dx = (e.clientX - drag.startClientX) / fitScale;
    const dy = (e.clientY - drag.startClientY) / fitScale;
    dispatchCommand(
      {
        type: 'MOVE_LAYER',
        layerId: layer.id,
        x: Math.round(drag.origX + dx),
        y: Math.round(drag.origY + dy),
        scaleX: layer.transform.scaleX,
        scaleY: layer.transform.scaleY,
        rotation: layer.transform.rotation,
      },
      'ui',
    );
  };

  const handleTextPointerUp = () => {
    textDragRef.current = null;
  };

  const beginInlineTextEdit = (layer: LayerNode) => {
    if (!layer.textData) return;
    selectLayer(layer.id);
    setEditingTextLayerId(layer.id);
    setDraftText(layer.textData.text);
  };

  const commitInlineTextEdit = () => {
    if (!editingTextLayerId) return;
    const trimmed = draftText.trim();
    if (trimmed) {
      dispatchCommand(
        {
          type: 'UPDATE_TEXT_LAYER',
          layerId: editingTextLayerId,
          patch: { text: trimmed },
        },
        'ui',
      );
    }
    setEditingTextLayerId(null);
  };

  const handleAddNewText = () => {
    onChangeEditMode('text');
    dispatchCommand(
      {
        type: 'ADD_TEXT_LAYER',
        name: '新增文案',
        text: '双击此处修改文案',
        x: Math.round(doc.width * 0.14),
        y: Math.round(doc.height * 0.16),
        fontSize: Math.round(Math.min(doc.width, doc.height) * 0.042),
        fontFamily: 'Georgia, "Noto Serif SC", serif',
        fontWeight: 600,
        color: '#ffffff',
        backgroundColor: 'rgba(18, 16, 14, 0.55)',
        padding: 14,
        borderRadius: 10,
      },
      'ui',
    );
  };

  /* ---------------- Split & Manual Resize Drag / Corner Scale Handlers ---------------- */
  const splitDragRef = useRef<{
    kind: 'move' | 'scale';
    startClientX: number;
    startClientY: number;
    origCx: number;
    origCy: number;
    origScale: number;
    origHalfDiagPx: number;
  } | null>(null);

  const beginSplitMove = (e: React.PointerEvent) => {
    if (!splitSession || isProcessing) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    splitDragRef.current = {
      kind: 'move',
      startClientX: e.clientX,
      startClientY: e.clientY,
      origCx: splitSession.cx,
      origCy: splitSession.cy,
      origScale: splitSession.scale,
      origHalfDiagPx: 100,
    };
  };

  const beginSplitCornerScale = (e: React.PointerEvent, artboardEl: HTMLElement | null) => {
    if (!splitSession || !artboardEl || isProcessing) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const rect = artboardEl.getBoundingClientRect();
    const centerScreenX = rect.left + splitSession.cx * fitScale;
    const centerScreenY = rect.top + splitSession.cy * fitScale;
    const dist = Math.max(
      24,
      Math.hypot(e.clientX - centerScreenX, e.clientY - centerScreenY),
    );
    splitDragRef.current = {
      kind: 'scale',
      startClientX: centerScreenX,
      startClientY: centerScreenY,
      origCx: splitSession.cx,
      origCy: splitSession.cy,
      origScale: splitSession.scale,
      origHalfDiagPx: dist,
    };
  };

  const handleSplitPointerMove = (e: React.PointerEvent) => {
    const drag = splitDragRef.current;
    if (!drag || !splitSession) return;
    if (drag.kind === 'move') {
      const dx = (e.clientX - drag.startClientX) / fitScale;
      const dy = (e.clientY - drag.startClientY) / fitScale;
      onUpdateSplitSession({
        cx: Math.round(drag.origCx + dx),
        cy: Math.round(drag.origCy + dy),
      });
    } else {
      const curDist = Math.max(
        16,
        Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY),
      );
      const ratio = curDist / drag.origHalfDiagPx;
      const nextScale = Number(Math.min(2.2, Math.max(0.22, drag.origScale * ratio)).toFixed(3));
      onUpdateSplitSession({ scale: nextScale });
    }
  };

  const endSplitPointer = () => {
    splitDragRef.current = null;
  };

  /* ---------------- Region Inpaint Box / Brush Drawing Handlers ---------------- */
  const regionDrawRef = useRef<{
    active: boolean;
    startDocX: number;
    startDocY: number;
    lastDocX: number;
    lastDocY: number;
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  } | null>(null);

  const artboardRef = useRef<HTMLDivElement>(null);

  const clientToDocCoords = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const el = artboardRef.current;
      if (!el) return { x: 0, y: 0 };
      const rect = el.getBoundingClientRect();
      const x = Math.max(0, Math.min(doc.width, (clientX - rect.left) / fitScale));
      const y = Math.max(0, Math.min(doc.height, (clientY - rect.top) / fitScale));
      return { x, y };
    },
    [doc.width, doc.height, fitScale],
  );

  const clearRegionMask = useCallback(() => {
    const canvas = maskCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasMaskSelection(false);
    setSelectionDocBounds(null);
    setLiveBoxPreview(null);
    setRegionCustomRefs([]);
  }, []);

  const handleSubmitRegionInpaint = useCallback(async () => {
    const promptText = regionPrompt.trim();
    const hasCustomRefs = regionCustomRefs.length > 0;
    if (!maskCanvasRef.current || !hasMaskSelection || (!promptText && !hasCustomRefs) || isProcessing) {
      return;
    }
    const baseRaster = doc.layers.find((l) => l.type === 'raster' && l.imageDataUrl);
    const beforeSnapshot = baseRaster?.imageDataUrl ?? null;
    const matchedPreset = REGION_QUICK_PROMPTS.find((p) => p.label === promptText);
    const effectivePrompt = matchedPreset
      ? matchedPreset.prompt
      : promptText || '将上传参考图中的 Logo / 元素自然逼真地融合放置到圈选区域内';
    const ok = await onConfirmRegionInpaint(maskCanvasRef.current, effectivePrompt, {
      includeProductRefs: matchedPreset ? matchedPreset.includeRefs : effectiveIncludeRefs,
      customReferenceImageUrls: hasCustomRefs
        ? regionCustomRefs.map((r) => r.dataUrl)
        : undefined,
    });
    if (ok) {
      clearRegionMask();
      setRegionPrompt('');
      setRegionRefMode('auto');
      setLastInpaintBeforeUrl(beforeSnapshot);
    }
  }, [
    clearRegionMask,
    doc.layers,
    effectiveIncludeRefs,
    hasMaskSelection,
    isProcessing,
    onConfirmRegionInpaint,
    regionCustomRefs,
    regionPrompt,
  ]);

  const handleRegionPointerDown = (e: React.PointerEvent) => {
    if (editMode !== 'region_inpaint' || isProcessing) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setLastInpaintBeforeUrl(null);
    const pt = clientToDocCoords(e.clientX, e.clientY);
    const halfBrush = brushSizeDocPx / 2;
    regionDrawRef.current = {
      active: true,
      startDocX: pt.x,
      startDocY: pt.y,
      lastDocX: pt.x,
      lastDocY: pt.y,
      minX: Math.max(0, pt.x - halfBrush),
      minY: Math.max(0, pt.y - halfBrush),
      maxX: Math.min(doc.width, pt.x + halfBrush),
      maxY: Math.min(doc.height, pt.y + halfBrush),
    };

    if (regionTool === 'box') {
      // Clear previous box when dragging a fresh rectangle so beginners don't accumulate stray boxes
      const canvas = maskCanvasRef.current;
      if (canvas) {
        canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
      }
      setHasMaskSelection(false);
      setSelectionDocBounds(null);
      setLiveBoxPreview({ x: pt.x, y: pt.y, w: 2, h: 2 });
    } else {
      const canvas = maskCanvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        // Store pure 100% opaque solid pixels in maskCanvas; visual translucency comes from canvas CSS opacity
        ctx.fillStyle = '#ff00aa';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, halfBrush, 0, Math.PI * 2);
        ctx.fill();
        setHasMaskSelection(true);
      }
    }
  };

  const handleRegionPointerMove = (e: React.PointerEvent) => {
    const draw = regionDrawRef.current;
    if (!draw?.active || editMode !== 'region_inpaint') return;
    const pt = clientToDocCoords(e.clientX, e.clientY);

    if (regionTool === 'box') {
      const x = Math.min(draw.startDocX, pt.x);
      const y = Math.min(draw.startDocY, pt.y);
      const w = Math.abs(pt.x - draw.startDocX);
      const h = Math.abs(pt.y - draw.startDocY);
      setLiveBoxPreview({ x, y, w, h });
    } else {
      const canvas = maskCanvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        const halfBrush = brushSizeDocPx / 2;
        ctx.strokeStyle = '#ff00aa';
        ctx.lineWidth = brushSizeDocPx;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(draw.lastDocX, draw.lastDocY);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
        draw.lastDocX = pt.x;
        draw.lastDocY = pt.y;
        draw.minX = Math.max(0, Math.min(draw.minX, pt.x - halfBrush));
        draw.minY = Math.max(0, Math.min(draw.minY, pt.y - halfBrush));
        draw.maxX = Math.min(doc.width, Math.max(draw.maxX, pt.x + halfBrush));
        draw.maxY = Math.min(doc.height, Math.max(draw.maxY, pt.y + halfBrush));
        setHasMaskSelection(true);
      }
    }
  };

  const handleRegionPointerUp = () => {
    const draw = regionDrawRef.current;
    if (!draw?.active) return;
    regionDrawRef.current = null;

    if (regionTool === 'box' && liveBoxPreview) {
      if (liveBoxPreview.w >= 14 && liveBoxPreview.h >= 14) {
        const canvas = maskCanvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (ctx) {
          // Pure 100% solid binary fill ONLY — never draw dashed strokes onto maskCanvas!
          // Visual dashed border is rendered purely as a separate CSS overlay div.
          ctx.fillStyle = '#ff00aa';
          ctx.fillRect(
            liveBoxPreview.x,
            liveBoxPreview.y,
            liveBoxPreview.w,
            liveBoxPreview.h,
          );
          setHasMaskSelection(true);
          setSelectionDocBounds({ ...liveBoxPreview });
        }
      }
      setLiveBoxPreview(null);
    } else if (regionTool === 'brush') {
      setSelectionDocBounds((prev) => {
        const cur = {
          x: draw.minX,
          y: draw.minY,
          w: Math.max(24, draw.maxX - draw.minX),
          h: Math.max(24, draw.maxY - draw.minY),
        };
        if (!prev) return cur;
        const minX = Math.min(prev.x, cur.x);
        const minY = Math.min(prev.y, cur.y);
        const maxX = Math.max(prev.x + prev.w, cur.x + cur.w);
        const maxY = Math.max(prev.y + prev.h, cur.y + cur.h);
        return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
      });
    }
  };

  const scaledW = Math.round(doc.width * fitScale);
  const scaledH = Math.round(doc.height * fitScale);

  const splitBox = useMemo(() => {
    if (!splitSession) return null;
    const w = splitSession.baseW * splitSession.scale;
    const h = splitSession.baseH * splitSession.scale;
    return {
      x: splitSession.cx - w / 2,
      y: splitSession.cy - h / 2,
      w,
      h,
    };
  }, [splitSession]);

  return (
    <div
      className="atelier-canvas-dotgrid relative flex min-h-0 flex-1 flex-col overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragFileOver(true);
      }}
      onDragLeave={() => setDragFileOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragFileOver(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length === 0) return;
        if (editMode === 'region_inpaint' && hasMaskSelection) {
          void handleAttachRegionRefFiles(files);
        } else {
          void onUploadProductFiles(files);
        }
      }}
    >
      {/* ==================== TOP BEGINNER ACTION BAR ==================== */}
      <div className="z-20 flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e7eb] bg-white px-4 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (splitSession) onCancelSplitResize();
              setCanvaViewMode('suite_grid');
            }}
            className="flex h-8 items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[13.5px] font-medium text-[#18181b] transition-colors hover:border-[#18181b]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>返回总览</span>
          </button>

          <span className="hidden text-[13.5px] font-medium text-[#71717a] lg:inline">
            {doc.pageTitle ?? `第 ${activePageIndex + 1} 张`}
          </span>
        </div>

        {/* 3 Plain-Chinese Beginner Mode Buttons */}
        <div className="flex flex-wrap items-center gap-1 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] p-1">
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => {
              if (splitSession) onCancelSplitResize();
              onChangeEditMode('text');
            }}
            className={`flex h-7.5 items-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-semibold transition-all ${
              editMode === 'text'
                ? 'bg-[#18181b] text-white shadow-xs'
                : 'text-[#52525b] hover:text-[#18181b]'
            }`}
          >
            <Pencil className="h-3.5 w-3.5" />
            <span>改文字</span>
          </button>

          <button
            type="button"
            disabled={isProcessing}
            onClick={() => {
              onChangeEditMode('split_resize');
              if (!splitSession || splitSession.pageId !== doc.id) {
                void onStartSplitResize();
              }
            }}
            className={`flex h-7.5 items-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-semibold transition-all ${
              editMode === 'split_resize'
                ? 'bg-[#18181b] text-white shadow-xs'
                : 'text-[#52525b] hover:text-[#18181b]'
            }`}
          >
            <Scissors className="h-3.5 w-3.5" />
            <span>拆出调大小</span>
          </button>

          <button
            type="button"
            disabled={isProcessing}
            onClick={() => {
              if (splitSession) onCancelSplitResize();
              onChangeEditMode('region_inpaint');
            }}
            className={`flex h-7.5 items-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-semibold transition-all ${
              editMode === 'region_inpaint'
                ? 'bg-[#18181b] text-white shadow-xs'
                : 'text-[#52525b] hover:text-[#18181b]'
            }`}
          >
            <SquareDashedMousePointer className="h-3.5 w-3.5" />
            <span>圈出局部重画</span>
          </button>

          {onOpenDirector3D && (
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => {
                const raster = doc.layers.find((l) => l.type === 'raster' && l.imageDataUrl);
                if (raster?.imageDataUrl) {
                  onOpenDirector3D(raster.imageDataUrl, doc.pageTitle || doc.name);
                }
              }}
              title="打开 3D 导演台：自由拖拽 3D 灯球重打光影或旋转 3D 摄影机换视角"
              className="flex h-7.5 items-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-semibold text-[#1d4ed8] transition-all hover:bg-[#eff6ff]"
            >
              <Box className="h-3.5 w-3.5 text-[#2563eb]" />
              <span>3D 导演台</span>
            </button>
          )}
        </div>

        {/* Right Quick Actions */}
        <div className="flex items-center gap-1.5">
          {editMode === 'text' && (
            <button
              type="button"
              disabled={isProcessing}
              onClick={handleAddNewText}
              className="flex h-8 items-center gap-1 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[13.5px] font-medium text-[#18181b] hover:border-[#18181b]"
            >
              <Type className="h-3.5 w-3.5" />
              <span>加字</span>
            </button>
          )}
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => void onRegenerateThisPage()}
            className="flex h-8 items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[13.5px] font-medium text-[#18181b] hover:border-[#18181b] disabled:opacity-45"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isProcessing ? 'animate-spin' : ''}`} />
            <span>重拍这张</span>
          </button>
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => void onDownloadThisPage()}
            className="flex h-8 items-center gap-1.5 rounded-full bg-[#18181b] px-3.5 text-[13.5px] font-semibold text-white hover:bg-[#27272a]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>下载</span>
          </button>
        </div>
      </div>

      {/* ==================== CONTEXTUAL HELPER BAR ==================== */}
      {editMode === 'text' && selectedTextLayer?.textData && (
        <div className="z-20 flex flex-wrap items-center justify-center gap-2 border-b border-[#e5e7eb] bg-white/95 px-4 py-2 backdrop-blur-xs">
          <button
            type="button"
            onClick={() => beginInlineTextEdit(selectedTextLayer)}
            className="flex h-7 items-center gap-1 rounded-full bg-[#18181b] px-3 text-[14px] font-semibold text-white hover:bg-[#27272a]"
          >
            <Pencil className="h-3 w-3" />
            <span>修改文字内容</span>
          </button>

          <div className="flex h-7 items-center rounded-full border border-[#e5e7eb] bg-[#f8f9fb]">
            <button
              type="button"
              onClick={() =>
                dispatchCommand(
                  {
                    type: 'UPDATE_TEXT_LAYER',
                    layerId: selectedTextLayer.id,
                    patch: {
                      fontSize: Math.max(14, Math.round(selectedTextLayer.textData!.fontSize - 4)),
                    },
                  },
                  'ui',
                )
              }
              className="px-2 text-[#52525b] hover:text-[#18181b]"
              title="字号调小"
            >
              <Minus className="h-3 w-3" />
            </button>
            <span className="px-1.5 font-mono text-[14px] font-medium text-[#18181b]">
              {Math.round(selectedTextLayer.textData.fontSize)}
            </span>
            <button
              type="button"
              onClick={() =>
                dispatchCommand(
                  {
                    type: 'UPDATE_TEXT_LAYER',
                    layerId: selectedTextLayer.id,
                    patch: {
                      fontSize: Math.min(140, Math.round(selectedTextLayer.textData!.fontSize + 4)),
                    },
                  },
                  'ui',
                )
              }
              className="px-2 text-[#52525b] hover:text-[#18181b]"
              title="字号调大"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 px-1">
            {QUICK_TEXT_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                title={c.label}
                onClick={() =>
                  dispatchCommand(
                    {
                      type: 'UPDATE_TEXT_LAYER',
                      layerId: selectedTextLayer.id,
                      patch: { color: c.hex },
                    },
                    'ui',
                  )
                }
                className={`h-5 w-5 rounded-full border transition-transform hover:scale-110 ${
                  selectedTextLayer.textData?.color.toLowerCase() === c.hex.toLowerCase()
                    ? 'scale-110 border-2 border-[#18181b]'
                    : 'border-black/20'
                }`}
                style={{ backgroundColor: c.hex }}
              />
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              const hasBg = Boolean(selectedTextLayer.textData?.backgroundColor);
              dispatchCommand(
                {
                  type: 'UPDATE_TEXT_LAYER',
                  layerId: selectedTextLayer.id,
                  patch: {
                    backgroundColor: hasBg ? undefined : 'rgba(24, 24, 27, 0.72)',
                    padding: hasBg ? 0 : 12,
                    borderRadius: hasBg ? 0 : 10,
                  },
                },
                'ui',
              );
            }}
            className={`h-7 rounded-full border px-3 text-[14px] font-medium ${
              selectedTextLayer.textData.backgroundColor
                ? 'border-[#18181b] bg-[#18181b] text-white'
                : 'border-[#e5e7eb] bg-[#f8f9fb] text-[#52525b] hover:border-[#18181b] hover:text-[#18181b]'
            }`}
          >
            深色底衬
          </button>

          <button
            type="button"
            onClick={() => {
              dispatchCommand({ type: 'DELETE_LAYER', layerId: selectedTextLayer.id }, 'ui');
              selectLayer(null);
            }}
            className="flex h-7 items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 text-[14px] font-medium text-red-600 hover:bg-red-100"
          >
            <Trash2 className="h-3 w-3" />
            <span>删字</span>
          </button>
        </div>
      )}

      {editMode === 'split_resize' && splitSession && (
        <div className="z-20 flex flex-wrap items-center justify-center gap-3 border-b border-[#e5e7eb] bg-white/95 px-4 py-2.5 backdrop-blur-xs">
          <span className="text-[13.5px] font-medium text-[#18181b]">
            直接拖动图上商品位置，或拉滑块调到真实比例：
          </span>

          <div className="flex items-center gap-2 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3 py-1">
            <button
              type="button"
              onClick={() =>
                onUpdateSplitSession({
                  scale: Number(Math.max(0.25, splitSession.scale * 0.9).toFixed(3)),
                })
              }
              className="rounded-full px-1.5 py-0.5 text-[14px] font-medium text-[#52525b] hover:bg-white hover:text-[#18181b]"
            >
              调小
            </button>
            <input
              type="range"
              min={25}
              max={185}
              value={Math.round(splitSession.scale * 100)}
              onChange={(e) =>
                onUpdateSplitSession({ scale: Number((Number(e.target.value) / 100).toFixed(3)) })
              }
              className="lumina-slider w-32 accent-[#18181b]"
            />
            <button
              type="button"
              onClick={() =>
                onUpdateSplitSession({
                  scale: Number(Math.min(2.1, splitSession.scale * 1.1).toFixed(3)),
                })
              }
              className="rounded-full px-1.5 py-0.5 text-[14px] font-medium text-[#52525b] hover:bg-white hover:text-[#18181b]"
            >
              调大
            </button>
            <span className="min-w-[44px] text-right font-mono text-[14px] font-semibold text-[#18181b]">
              {Math.round(splitSession.scale * 100)}%
            </span>
            {Math.round(splitSession.scale * 100) !== 100 && (
              <button
                type="button"
                onClick={() =>
                  onUpdateSplitSession({
                    scale: 1,
                    ...(splitSession.origCx !== undefined ? { cx: splitSession.origCx } : {}),
                    ...(splitSession.origCy !== undefined ? { cy: splitSession.origCy } : {}),
                  })
                }
                className="rounded-full border border-[#e5e7eb] bg-white px-2 py-0.5 text-[13.5px] font-medium text-[#52525b] hover:border-[#18181b] hover:text-[#18181b]"
              >
                原大
              </button>
            )}
          </div>

          <input
            type="text"
            value={splitNote}
            onChange={(e) => setSplitNote(e.target.value)}
            placeholder="可选补充：如 自然挂在肩下..."
            className="h-8 w-44 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[14px] text-[#18181b] outline-none focus:border-[#18181b] focus:bg-white"
          />

          <button
            type="button"
            disabled={isProcessing}
            onClick={() => void onConfirmSplitReblend(splitNote)}
            className="flex h-8 items-center gap-1.5 rounded-full bg-[#18181b] px-4 text-[13.5px] font-semibold text-white shadow-sm hover:bg-[#27272a] disabled:opacity-45"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>按这个大小重新生成</span>
          </button>

          <button
            type="button"
            disabled={isProcessing}
            onClick={() => void onApplySplitDirectWithoutAi()}
            title="不调大模型，直接保留当前摆放效果"
            className="flex h-8 items-center gap-1 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[14px] font-medium text-[#18181b] hover:border-[#18181b]"
          >
            <Check className="h-3.5 w-3.5 text-emerald-600" />
            <span>直接保留</span>
          </button>

          <button
            type="button"
            disabled={isProcessing}
            onClick={onCancelSplitResize}
            className="flex h-8 items-center gap-1 rounded-full px-2 text-[14px] text-[#71717a] hover:text-[#18181b]"
          >
            <X className="h-3.5 w-3.5" />
            <span>取消</span>
          </button>
        </div>
      )}

      {editMode === 'region_inpaint' && (
        <div className="z-20 flex flex-wrap items-center justify-center gap-3 border-b border-[#e5e7eb] bg-white/95 px-4 py-2 backdrop-blur-xs">
          <div className="flex items-center rounded-full border border-[#e5e7eb] bg-[#f8f9fb] p-0.5">
            <button
              type="button"
              onClick={() => setRegionTool('box')}
              className={`flex h-7 items-center gap-1 rounded-full px-3 text-[14px] font-semibold transition-colors ${
                regionTool === 'box'
                  ? 'bg-[#18181b] text-white'
                  : 'text-[#52525b] hover:text-[#18181b]'
              }`}
            >
              <Maximize2 className="h-3 w-3" />
              <span>拉框圈选</span>
            </button>
            <button
              type="button"
              onClick={() => setRegionTool('brush')}
              className={`flex h-7 items-center gap-1 rounded-full px-3 text-[14px] font-semibold transition-colors ${
                regionTool === 'brush'
                  ? 'bg-[#18181b] text-white'
                  : 'text-[#52525b] hover:text-[#18181b]'
              }`}
            >
              <Paintbrush className="h-3 w-3" />
              <span>画笔涂抹</span>
            </button>
          </div>

          {regionTool === 'brush' && (
            <div className="flex items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3 py-1 text-[14px] text-[#52525b]">
              <span>笔刷</span>
              <input
                type="range"
                min={20}
                max={120}
                value={brushSizeDocPx}
                onChange={(e) => setBrushSizeDocPx(Number(e.target.value))}
                className="w-20 accent-[#18181b]"
              />
            </div>
          )}

          <span className="text-[13px] text-[#71717a]">
            {hasMaskSelection
              ? '在选区下方直接输入修改要求，按 Enter 即可生成（Esc 取消选区）'
              : '直接在图片上拖框或涂抹要修改的区域，松手即可就地输入提示词'}
          </span>

          {hasMaskSelection && (
            <button
              type="button"
              onClick={clearRegionMask}
              className="flex h-7 items-center gap-1 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-2.5 text-[14px] font-medium text-[#52525b] hover:border-red-300 hover:bg-red-50 hover:text-red-600"
            >
              <Eraser className="h-3 w-3" />
              <span>清除选区</span>
            </button>
          )}
        </div>
      )}

      {/* ==================== MAIN 100% WYSIWYG ARTBOARD STAGE ==================== */}
      <div
        ref={stageContainerRef}
        onClick={() => {
          if (editMode === 'text') {
            selectLayer(null);
          }
        }}
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4"
      >
        <div
          ref={artboardRef}
          style={{ width: scaledW, height: scaledH }}
          className="relative select-none overflow-hidden rounded-2xl border border-[#e2dfd7] bg-white shadow-[0_24px_60px_rgba(24,24,27,0.12)]"
        >
          {/* Scaled Virtual Document Coordinate Space (doc.width × doc.height) */}
          <div
            style={{
              width: doc.width,
              height: doc.height,
              transform: `scale(${fitScale})`,
              transformOrigin: '0 0',
            }}
            className="relative"
          >
            {/* MODE A: SPLIT & MANUAL RESIZE LIVE LAYER VIEW */}
            {editMode === 'split_resize' && splitSession && splitBox ? (
              <>
                <img
                  src={splitSession.cleanBackgroundUrl}
                  alt="干净无饰品底图"
                  draggable={false}
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: 0,
                    width: doc.width,
                    height: doc.height,
                    objectFit: 'cover',
                  }}
                />
                {/* Draggable + Corner-Resizable Isolated Product Cutout */}
                <div
                  onPointerDown={beginSplitMove}
                  onPointerMove={handleSplitPointerMove}
                  onPointerUp={endSplitPointer}
                  style={{
                    position: 'absolute',
                    left: splitBox.x,
                    top: splitBox.y,
                    width: splitBox.w,
                    height: splitBox.h,
                  }}
                  className="cursor-move border-2 border-dashed border-[#e6c27a] shadow-[0_0_0_1px_rgba(0,0,0,0.5)]"
                >
                  <img
                    src={splitSession.cutoutUrl}
                    alt="可缩放商品真身"
                    draggable={false}
                    className="pointer-events-none h-full w-full object-contain drop-shadow-[0_12px_20px_rgba(0,0,0,0.38)]"
                  />

                  {/* Top Floating Drag Badge */}
                  <div className="pointer-events-none absolute -top-9 left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-[#18181b] px-3 py-1 text-[16px] font-bold text-white shadow-lg">
                    <Move className="h-4 w-4 text-[#e6c27a]" />
                    <span>拖动调位置 · 拉四角调大小 ({Math.round(splitSession.scale * 100)}%)</span>
                  </div>

                  {/* 4 Large Corner Resize Handles */}
                  {(
                    [
                      ['-left-3 -top-3 cursor-nwse-resize', 'tl'],
                      ['-right-3 -top-3 cursor-nesw-resize', 'tr'],
                      ['-left-3 -bottom-3 cursor-nesw-resize', 'bl'],
                      ['-right-3 -bottom-3 cursor-nwse-resize', 'br'],
                    ] as const
                  ).map(([posCls, key]) => (
                    <div
                      key={key}
                      onPointerDown={(e) => beginSplitCornerScale(e, artboardRef.current)}
                      onPointerMove={handleSplitPointerMove}
                      onPointerUp={endSplitPointer}
                      className={`absolute ${posCls} h-6 w-6 rounded-full border-2 border-[#0e0f13] bg-[#e6c27a] shadow-md transition-transform hover:scale-125`}
                    />
                  ))}
                </div>
              </>
            ) : (
              /* MODE B: NORMAL WYSIWYG DOCUMENT LAYERS (Zero Fake Filter!) */
              doc.layers.map((layer) => {
                if (!layer.visible || layer.type === 'adjustment') return null;

                const baseStyle: React.CSSProperties = {
                  position: 'absolute',
                  left: layer.transform.x,
                  top: layer.transform.y,
                  opacity: layer.opacity,
                  transformOrigin: '0 0',
                  transform: `rotate(${layer.transform.rotation}deg) scale(${layer.transform.scaleX}, ${layer.transform.scaleY})`,
                };

                if (layer.type === 'raster' && layer.imageDataUrl) {
                  const w =
                    layer.naturalWidth ?? (layer.role === 'background' ? doc.width : 512);
                  const h =
                    layer.naturalHeight ?? (layer.role === 'background' ? doc.height : 512);
                  return (
                    <img
                      key={layer.id}
                      src={layer.imageDataUrl}
                      alt={layer.name}
                      draggable={false}
                      style={{
                        ...baseStyle,
                        width: w,
                        height: h,
                        objectFit: layer.role === 'background' ? 'cover' : 'contain',
                      }}
                      className="pointer-events-none"
                    />
                  );
                }

                if (layer.type === 'vector_text' && layer.textData) {
                  const td = layer.textData;
                  const isSelected = selectedLayerId === layer.id && editMode === 'text';
                  const isEditingThis = editingTextLayerId === layer.id;

                  return (
                    <div
                      key={layer.id}
                      onClick={(e) => {
                        if (editMode !== 'text') return;
                        e.stopPropagation();
                        selectLayer(layer.id);
                      }}
                      onDoubleClick={(e) => {
                        if (editMode !== 'text') return;
                        e.stopPropagation();
                        beginInlineTextEdit(layer);
                      }}
                      onPointerDown={(e) => handleTextPointerDown(e, layer)}
                      onPointerMove={(e) => handleTextPointerMove(e, layer)}
                      onPointerUp={handleTextPointerUp}
                      style={{
                        ...baseStyle,
                        fontFamily: td.fontFamily,
                        fontSize: td.fontSize,
                        fontWeight: td.fontWeight as React.CSSProperties['fontWeight'],
                        color: td.color,
                        letterSpacing: `${td.letterSpacing}px`,
                        lineHeight: td.lineHeight,
                        textAlign: td.align,
                        backgroundColor: td.backgroundColor,
                        padding: td.padding ? `${td.padding}px` : undefined,
                        borderRadius: td.borderRadius ? `${td.borderRadius}px` : undefined,
                        whiteSpace: 'pre',
                        cursor: editMode === 'text' ? 'move' : 'default',
                        pointerEvents: editMode === 'text' ? 'auto' : 'none',
                      }}
                      className={
                        isSelected && !isEditingThis
                          ? 'ring-2 ring-[#e6c27a] ring-offset-2 ring-offset-transparent'
                          : editMode === 'text'
                            ? 'hover:ring-1 hover:ring-[#e6c27a]/60'
                            : ''
                      }
                    >
                      {isEditingThis ? (
                        <textarea
                          autoFocus
                          value={draftText}
                          rows={Math.max(1, draftText.split('\n').length)}
                          onChange={(e) => setDraftText(e.target.value)}
                          onBlur={commitInlineTextEdit}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.preventDefault();
                              setEditingTextLayerId(null);
                            } else if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              commitInlineTextEdit();
                            }
                          }}
                          style={{
                            fontFamily: td.fontFamily,
                            fontSize: td.fontSize,
                            fontWeight: td.fontWeight as React.CSSProperties['fontWeight'],
                            color: '#ffffff',
                            lineHeight: td.lineHeight,
                            minWidth: 260,
                          }}
                          className="rounded-lg border-2 border-[#e6c27a] bg-[#0e1017]/95 px-3 py-1.5 outline-none"
                        />
                      ) : (
                        td.text
                      )}
                    </div>
                  );
                }

                return null;
              })
            )}

            {/* REGION INPAINT INTERACTIVE DRAWING CANVAS OVERLAY (Pure solid mask data rendered softly via CSS opacity) */}
            <canvas
              ref={maskCanvasRef}
              width={doc.width}
              height={doc.height}
              onPointerDown={handleRegionPointerDown}
              onPointerMove={handleRegionPointerMove}
              onPointerUp={handleRegionPointerUp}
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: doc.width,
                height: doc.height,
                pointerEvents: editMode === 'region_inpaint' ? 'auto' : 'none',
                opacity: editMode === 'region_inpaint' ? 0.32 : 0,
                cursor: editMode === 'region_inpaint' ? 'crosshair' : 'default',
              }}
            />

            {/* Pure Visual Dashed Border for Finalized Box Selection (Never Baked into Mask Pixels!) */}
            {editMode === 'region_inpaint' &&
              regionTool === 'box' &&
              hasMaskSelection &&
              selectionDocBounds &&
              !liveBoxPreview &&
              !isProcessing && (
                <div
                  style={{
                    position: 'absolute',
                    left: selectionDocBounds.x,
                    top: selectionDocBounds.y,
                    width: selectionDocBounds.w,
                    height: selectionDocBounds.h,
                    border: '3px dashed #ff2a9d',
                    pointerEvents: 'none',
                  }}
                />
              )}

            {/* Live Rubber-Band Rectangle While Dragging Region Box */}
            {editMode === 'region_inpaint' && liveBoxPreview && (
              <div
                style={{
                  position: 'absolute',
                  left: liveBoxPreview.x,
                  top: liveBoxPreview.y,
                  width: liveBoxPreview.w,
                  height: liveBoxPreview.h,
                  backgroundColor: 'rgba(255, 0, 170, 0.22)',
                  border: '4px dashed #ff2a9d',
                  pointerEvents: 'none',
                }}
              />
            )}

            {/* Press-and-Hold Before Image Preview Overlay right after local inpaint */}
            {holdingCompareBefore && lastInpaintBeforeUrl && (
              <img
                src={lastInpaintBeforeUrl}
                alt="修改前原图对比"
                draggable={false}
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  width: doc.width,
                  height: doc.height,
                  objectFit: 'cover',
                  pointerEvents: 'none',
                }}
              />
            )}
          </div>

          {/* Processing Overlay With Scanning Light Beam Right Over Artboard */}
          {isProcessing && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-white/75 backdrop-blur-xs">
              <div className="atelier-scan-beam" />
              <div className="h-9 w-9 animate-spin rounded-full border-2.5 border-[#18181b] border-t-transparent" />
              <div className="mt-3 rounded-full border border-[#e5e7eb] bg-white px-4 py-2 text-[14px] font-semibold text-[#18181b] shadow-lg">
                {processingLabel ?? '正在渲染生成中...'}
              </div>
            </div>
          )}
        </div>

        {/* ==================== ON-CANVAS FLOATING GENERATIVE FILL PROMPT BAR ==================== */}
        {editMode === 'region_inpaint' &&
          hasMaskSelection &&
          selectionDocBounds &&
          !isProcessing && (() => {
            const stageEl = stageContainerRef.current;
            const artEl = artboardRef.current;
            const stageW = stageEl?.clientWidth ?? 800;
            const stageH = stageEl?.clientHeight ?? 640;
            const artLeft = artEl ? artEl.offsetLeft : Math.max(16, (stageW - scaledW) / 2);
            const artTop = artEl ? artEl.offsetTop : Math.max(16, (stageH - scaledH) / 2);

            const boxCenterX = artLeft + (selectionDocBounds.x + selectionDocBounds.w / 2) * fitScale;
            const boxBottomY = artTop + (selectionDocBounds.y + selectionDocBounds.h) * fitScale;
            const boxTopY = artTop + selectionDocBounds.y * fitScale;

            const cardW = Math.min(436, Math.max(306, stageW - 32));
            const leftPx = Math.max(16, Math.min(stageW - cardW - 16, boxCenterX - cardW / 2));
            const estCardH = regionCustomRefs.length > 0 ? 212 : 162;
            const preferBelow = boxBottomY + estCardH + 12 <= stageH;
            const topPx = preferBelow
              ? Math.min(stageH - estCardH, boxBottomY + 12)
              : Math.max(14, boxTopY - estCardH - 8);

            return (
              <div
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setDragFileOver(false);
                  const files = Array.from(e.dataTransfer.files);
                  if (files.length > 0) void handleAttachRegionRefFiles(files);
                }}
                style={{ left: leftPx, top: topPx, width: cardW }}
                className="absolute z-30 rounded-2xl border border-[#18181b]/15 bg-white/96 p-2.5 shadow-[0_18px_48px_rgba(24,24,27,0.22)] backdrop-blur-md"
              >
                <input
                  ref={regionRefInputRef}
                  type="file"
                  accept="image/*,.heic,.heif"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const files = Array.from(e.target.files ?? []);
                    if (files.length > 0) void handleAttachRegionRefFiles(files);
                    e.currentTarget.value = '';
                  }}
                />

                {/* Attached Custom Element / Logo Reference Thumbnails */}
                {regionCustomRefs.length > 0 && (
                  <div className="mb-2 flex flex-wrap items-center gap-1.5">
                    {regionCustomRefs.map((refItem) => (
                      <div
                        key={refItem.id}
                        className="group relative flex items-center gap-1.5 rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] p-1 pr-2"
                      >
                        <img
                          src={refItem.dataUrl}
                          alt={refItem.name}
                          className="h-9 w-9 rounded-lg border border-black/5 bg-white object-contain"
                        />
                        <div className="flex flex-col">
                          <span className="max-w-[96px] truncate text-[13.5px] font-semibold text-[#18181b]">
                            {refItem.name}
                          </span>
                          <span className="text-[13px] text-emerald-600">局部参考图</span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setRegionCustomRefs((prev) => prev.filter((r) => r.id !== refItem.id))
                          }
                          title="移除这张参考图"
                          className="ml-0.5 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-black/5 text-[#71717a] hover:bg-red-100 hover:text-red-600"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    ))}
                    {regionCustomRefs.length < 3 && (
                      <button
                        type="button"
                        onClick={() => regionRefInputRef.current?.click()}
                        title="继续添加参考图（最多 3 张）"
                        className="flex h-11 w-11 items-center justify-center rounded-xl border border-dashed border-[#d1d5db] bg-[#f8f9fb] text-[#71717a] transition-colors hover:border-[#18181b] hover:bg-white hover:text-[#18181b]"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                )}

                <div className="flex items-start gap-2">
                  <textarea
                    ref={regionInputRef}
                    rows={2}
                    value={regionPrompt}
                    onChange={(e) => setRegionPrompt(e.target.value)}
                    onPaste={(e) => {
                      const items = Array.from(e.clipboardData?.items ?? []);
                      const pastedImages = items
                        .filter((it) => it.type.startsWith('image/'))
                        .map((it) => it.getAsFile())
                        .filter((f): f is File => Boolean(f));
                      if (pastedImages.length > 0) {
                        e.preventDefault();
                        void handleAttachRegionRefFiles(pastedImages);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void handleSubmitRegionInpaint();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        clearRegionMask();
                      }
                    }}
                    placeholder={
                      regionCustomRefs.length > 0
                        ? '说明怎么把参考图放进选区（如：绣成深棕色刺绣 logo / 印在瓶身 / 摆在桌面）...'
                        : '描述圈出区域怎么改（支持直接 ⌘V 粘贴或点下方传 Logo / 道具参考图）...'
                    }
                    className="min-h-[44px] flex-1 resize-none rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] px-3 py-2 text-[14px] leading-snug text-[#18181b] outline-none placeholder:text-[#a1a1aa] focus:border-[#18181b] focus:bg-white"
                  />
                </div>

                {/* Quick universal presets when input is empty and no custom ref */}
                {!regionPrompt.trim() && regionCustomRefs.length === 0 && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {REGION_QUICK_PROMPTS.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => {
                          setRegionPrompt(item.label);
                          setRegionRefMode(item.includeRefs ? 'on' : 'off');
                          regionInputRef.current?.focus();
                        }}
                        className="rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-2.5 py-0.5 text-[14px] font-medium text-[#52525b] transition-colors hover:border-[#18181b] hover:bg-white hover:text-[#18181b]"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                )}

                <div className="mt-2 flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={loadingRegionRefs || regionCustomRefs.length >= 3}
                      onClick={() => regionRefInputRef.current?.click()}
                      title="上传 Logo 图、道具图或纹理图作为这块局部重画的参考（也支持直接 ⌘V 粘贴或拖进来）"
                      className={`flex h-7 items-center gap-1 rounded-full border px-2.5 text-[14px] font-semibold transition-colors disabled:opacity-45 ${
                        regionCustomRefs.length > 0
                          ? 'border-[#18181b] bg-[#18181b] text-white'
                          : 'border-[#e5e7eb] bg-[#f8f9fb] text-[#18181b] hover:border-[#18181b] hover:bg-white'
                      }`}
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      <span>
                        {loadingRegionRefs
                          ? '读取中...'
                          : regionCustomRefs.length > 0
                            ? `参考图 (${regionCustomRefs.length}/3)`
                            : '传参考图'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setRegionRefMode((prev) =>
                          prev === 'auto'
                            ? effectiveIncludeRefs
                              ? 'off'
                              : 'on'
                            : prev === 'on'
                              ? 'off'
                              : 'on',
                        )
                      }
                      title="修商品细节时开启对照商品原图；改衣服/背景/放 Logo 图时关闭更干净"
                      className={`flex h-7 items-center gap-1 rounded-full border px-2.5 text-[14px] font-medium transition-colors ${
                        effectiveIncludeRefs
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                          : 'border-[#e5e7eb] bg-[#f8f9fb] text-[#71717a] hover:border-[#18181b] hover:text-[#18181b]'
                      }`}
                    >
                      <ImageIcon className="h-3 w-3" />
                      <span>对照原图：{effectiveIncludeRefs ? '开' : '关'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={clearRegionMask}
                      className="flex h-7 items-center gap-1 rounded-full px-2 text-[14px] text-[#71717a] hover:bg-[#f8f9fb] hover:text-[#18181b]"
                    >
                      <X className="h-3 w-3" />
                      <span>取消</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={isProcessing || (!regionPrompt.trim() && regionCustomRefs.length === 0)}
                    onClick={() => void handleSubmitRegionInpaint()}
                    className="flex h-7.5 shrink-0 items-center gap-1.5 rounded-full bg-[#18181b] px-4 text-[13.5px] font-semibold text-white shadow-xs transition-colors hover:bg-[#27272a] disabled:opacity-40"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#e6c27a]" />
                    <span>生成</span>
                  </button>
                </div>
              </div>
            );
          })()}

        {/* Post-Inpaint Floating Compare / Undo Pill */}
        {editMode === 'region_inpaint' &&
          !hasMaskSelection &&
          lastInpaintBeforeUrl &&
          !isProcessing && (
            <div className="absolute bottom-5 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#18181b]/15 bg-white/95 px-3.5 py-1.5 shadow-[0_12px_32px_rgba(24,24,27,0.16)] backdrop-blur-md">
              <span className="flex items-center gap-1 text-[13px] font-semibold text-emerald-700">
                <Check className="h-3.5 w-3.5" />
                <span>局部重画完成</span>
              </span>
              <span className="h-3.5 w-px bg-[#e5e7eb]" />
              <button
                type="button"
                onPointerDown={() => setHoldingCompareBefore(true)}
                onPointerUp={() => setHoldingCompareBefore(false)}
                onPointerLeave={() => setHoldingCompareBefore(false)}
                className="flex h-6.5 items-center gap-1 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-2.5 text-[14px] font-medium text-[#18181b] hover:border-[#18181b]"
              >
                <Eye className="h-3 w-3" />
                <span>{holdingCompareBefore ? '正在查看修改前' : '按住对比原图'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  studioHistory.undo();
                  setLastInpaintBeforeUrl(null);
                }}
                className="flex h-6.5 items-center gap-1 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-2.5 text-[14px] font-medium text-[#18181b] hover:border-[#18181b]"
              >
                <Undo2 className="h-3 w-3" />
                <span>撤销</span>
              </button>
              <button
                type="button"
                onClick={() => setLastInpaintBeforeUrl(null)}
                className="ml-0.5 text-[#a1a1aa] hover:text-[#18181b]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

        {/* Drag-and-drop overlay (smart-switches between region ref & new product upload!) */}
        {dragFileOver && (
          <div className="pointer-events-none absolute inset-4 z-40 flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-[#18181b] bg-white/88 backdrop-blur-xs">
            <span className="text-[14px] font-semibold text-[#18181b]">
              {editMode === 'region_inpaint' && hasMaskSelection
                ? '松手添加为本次圈选区域的参考图（如 Logo / 道具 / 纹理，最多 3 张）'
                : '松手上传新商品实拍图（支持多张拖拽 & 苹果 HEIC）'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
