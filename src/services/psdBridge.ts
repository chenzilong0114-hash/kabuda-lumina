/**
 * Lumina Jewelry Studio (Route B) — Bidirectional Photoshop (.psd) Bridge
 *
 * Powered by `ag-psd@34.2.8` (`readPsd`, `writePsd`).
 *   - Import: parses layered PSDs (including nested groups, text layers, raster layers,
 *     blend modes, opacity, visibility, lock flags, and layer masks) into `StudioDocument`.
 *   - Export: pre-renders raster, vector text, and SVG overlay layers onto offscreen
 *     `HTMLCanvasElement`s (plus a flattened composite canvas for instant Finder/PS previews)
 *     and writes a standards-compliant multi-layer `.psd` Blob.
 */

import {
  readPsd,
  writePsd,
  type BlendMode as PsdBlendMode,
  type Color as PsdColor,
  type Layer as PsdLayer,
  type LayerMaskData,
  type PixelData,
  type Psd,
} from 'ag-psd';
import {
  DEFAULT_ADJUSTMENT_DATA,
  DEFAULT_RELIGHT_CONFIG,
  DEFAULT_TRIZONE_CONFIG,
  type BlendMode,
  type LayerNode,
  type LayerRole,
  type StudioDocument,
  type TextLayerData,
} from '../types/document';

/* ============================================================================
 * Public Contract Interfaces (matches docs/ARCHITECTURE_CONTRACT.md §4.2)
 * ============================================================================ */

export interface PsdImportResult {
  document: StudioDocument;
  importedLayerCount: number;
  warnings: string[];
}

/* ============================================================================
 * Blend Mode & Color Conversion Helpers
 * ============================================================================ */

const STUDIO_TO_PSD_BLEND: Record<BlendMode, PsdBlendMode> = {
  normal: 'normal',
  multiply: 'multiply',
  screen: 'screen',
  overlay: 'overlay',
  'soft-light': 'soft light',
  'hard-light': 'hard light',
  darken: 'darken',
  lighten: 'lighten',
  color: 'color',
  luminosity: 'luminosity',
};

const PSD_TO_STUDIO_BLEND: Partial<Record<PsdBlendMode, BlendMode>> = {
  normal: 'normal',
  multiply: 'multiply',
  screen: 'screen',
  overlay: 'overlay',
  'soft light': 'soft-light',
  'hard light': 'hard-light',
  darken: 'darken',
  lighten: 'lighten',
  color: 'color',
  luminosity: 'luminosity',
};

const CANVAS_BLEND_MAP: Record<BlendMode, GlobalCompositeOperation> = {
  normal: 'source-over',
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

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function hexToRgbObj(hex: string): { r: number; g: number; b: number } {
  const cleaned = hex.trim().replace(/^#/, '');
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return { r, g, b };
    }
  } else if (cleaned.length >= 6) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return { r, g, b };
    }
  }
  return { r: 230, g: 194, b: 122 };
}

function psdColorToHex(color?: PsdColor): string {
  if (!color || typeof color !== 'object') return '#f5f5f5';
  if ('r' in color && 'g' in color && 'b' in color) {
    const r = clamp(Math.round(color.r), 0, 255).toString(16).padStart(2, '0');
    const g = clamp(Math.round(color.g), 0, 255).toString(16).padStart(2, '0');
    const b = clamp(Math.round(color.b), 0, 255).toString(16).padStart(2, '0');
    return `#${r}${g}${b}`;
  }
  if ('fr' in color && 'fg' in color && 'fb' in color) {
    const r = clamp(Math.round(color.fr * 255), 0, 255).toString(16).padStart(2, '0');
    const g = clamp(Math.round(color.fg * 255), 0, 255).toString(16).padStart(2, '0');
    const b = clamp(Math.round(color.fb * 255), 0, 255).toString(16).padStart(2, '0');
    return `#${r}${g}${b}`;
  }
  if ('k' in color) {
    const v = clamp(Math.round(255 - color.k), 0, 255).toString(16).padStart(2, '0');
    return `#${v}${v}${v}`;
  }
  return '#f5f5f5';
}

/* ============================================================================
 * Offscreen HTMLCanvasElement & Image Rendering Utilities
 * ============================================================================ */

function makeCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  if (typeof document === 'undefined') {
    throw new Error('PSD rendering requires a browser DOM Canvas environment.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to create 2D canvas context for PSD export/import.');
  }
  return { canvas, ctx };
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!url.startsWith('data:') && !url.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Unable to load layer image: ${url.slice(0, 96)}`));
    img.src = url;
  });
}

function pixelDataToCanvas(pixelData: PixelData): HTMLCanvasElement {
  const { width, height, data } = pixelData;
  const { canvas, ctx } = makeCanvas(width, height);
  const bytes = new Uint8ClampedArray(width * height * 4);
  if (data instanceof Uint8ClampedArray || data instanceof Uint8Array) {
    bytes.set(data.subarray(0, bytes.length));
  } else if (data instanceof Uint16Array) {
    for (let i = 0; i < bytes.length && i < data.length; i++) {
      bytes[i] = data[i] >>> 8;
    }
  } else {
    for (let i = 0; i < bytes.length && i < data.length; i++) {
      bytes[i] = clamp(Math.round(data[i] * 255), 0, 255);
    }
  }
  ctx.putImageData(new ImageData(bytes, width, height), 0, 0);
  return canvas;
}

function extractCanvasFromPsdObject(
  source: { canvas?: HTMLCanvasElement; imageData?: PixelData } | undefined,
): HTMLCanvasElement | null {
  if (!source) return null;
  if (source.canvas) return source.canvas;
  if (source.imageData && source.imageData.width > 0 && source.imageData.height > 0) {
    return pixelDataToCanvas(source.imageData);
  }
  return null;
}

function inferLayerRole(name: string, index: number, isText: boolean): LayerRole {
  if (isText) return 'text';
  const lower = name.toLowerCase();
  if (
    lower.includes('background') ||
    lower.includes('背景') ||
    lower.includes('底图') ||
    index === 0
  ) {
    return 'background';
  }
  if (
    lower.includes('jewelry') ||
    lower.includes('ring') ||
    lower.includes('pendant') ||
    lower.includes('necklace') ||
    lower.includes('earring') ||
    lower.includes('珠宝') ||
    lower.includes('钻戒') ||
    lower.includes('主体')
  ) {
    return 'jewelry_subject';
  }
  if (lower.includes('model') || lower.includes('hand') || lower.includes('模特')) {
    return 'model_base';
  }
  if (lower.includes('promo') || lower.includes('badge') || lower.includes('角标') || lower.includes('促销')) {
    return 'promo_overlay';
  }
  return 'ai_composite';
}

/* ============================================================================
 * 1. PSD Import (`importPsdFile`)
 * ============================================================================ */

function extractMaskDataUrl(mask: LayerMaskData | undefined): string | undefined {
  const canvas = extractCanvasFromPsdObject(mask);
  if (!canvas) return undefined;
  try {
    return canvas.toDataURL('image/png');
  } catch {
    return undefined;
  }
}

function extractTextData(layer: PsdLayer): TextLayerData | undefined {
  const t = layer.text;
  if (!t || typeof t.text !== 'string') return undefined;
  const style = t.style ?? t.styleRuns?.[0]?.style;
  const para = t.paragraphStyle ?? t.paragraphStyleRuns?.[0]?.style;
  const fontSize = Math.max(8, Math.round(style?.fontSize ?? 36));
  const leading = style?.leading;
  const lineHeight =
    leading && leading > 0 ? Math.round((leading / fontSize) * 100) / 100 : 1.3;
  const justification = para?.justification;
  const align: TextLayerData['align'] =
    justification === 'center' || justification === 'justify-center'
      ? 'center'
      : justification === 'right' || justification === 'justify-right'
        ? 'right'
        : 'left';

  return {
    text: t.text.replace(/\r/g, '\n'),
    fontFamily: style?.font?.name || 'Georgia, "Noto Serif SC", serif',
    fontSize,
    fontWeight: style?.fauxBold ? 700 : 500,
    color: psdColorToHex(style?.fillColor),
    letterSpacing: style?.tracking ? Math.round((style.tracking / 1000) * fontSize * 10) / 10 : 0,
    lineHeight,
    align,
  };
}

/**
 * Parse a Photoshop `.psd` File into a Lumina `StudioDocument`.
 * Preserves layer ordering (bottom-to-top), names, blend modes, opacity, visibility,
 * positions, masks, and text metadata.
 */
export async function importPsdFile(file: File): Promise<PsdImportResult> {
  const warnings: string[] = [];
  const arrayBuffer = await file.arrayBuffer();
  const psd = readPsd(arrayBuffer, {
    skipThumbnail: true,
    logMissingFeatures: false,
  });

  const docWidth = Math.max(64, Math.round(psd.width || 1024));
  const docHeight = Math.max(64, Math.round(psd.height || 1024));
  const layers: LayerNode[] = [];

  const walkLayers = (
    children: PsdLayer[] | undefined,
    groupPrefix: string,
    inheritedHidden: boolean,
    inheritedOpacity: number,
  ): void => {
    if (!children || children.length === 0) return;

    for (const child of children) {
      const rawName = (child.name || '未命名图层').trim();
      const displayName = groupPrefix ? `${groupPrefix} / ${rawName}` : rawName;
      const isHidden = inheritedHidden || Boolean(child.hidden);
      const layerOpacity = clamp((child.opacity ?? 1) * inheritedOpacity, 0, 1);

      if (child.children && child.children.length > 0) {
        warnings.push(`图层组「${displayName}」已展开为平铺图层序列以适配工作台。`);
        walkLayers(child.children, displayName, isHidden, layerOpacity);
        continue;
      }

      const psdBlend = child.blendMode ?? 'normal';
      const mappedBlend = PSD_TO_STUDIO_BLEND[psdBlend];
      if (!mappedBlend && psdBlend !== 'pass through') {
        warnings.push(`图层「${displayName}」混合模式 "${psdBlend}" 已回退为 normal。`);
      }

      const left = Math.round(child.left ?? 0);
      const top = Math.round(child.top ?? 0);
      const alphaMaskUrl = extractMaskDataUrl(child.mask);
      const locked = Boolean(
        child.protected?.all || child.protected?.position || child.protected?.composite,
      );

      // Adjustment layer
      if (child.adjustment) {
        const adj = { ...DEFAULT_ADJUSTMENT_DATA };
        if (child.adjustment.type === 'brightness/contrast') {
          adj.exposure = clamp((child.adjustment.brightness ?? 0) / 100, -1, 1);
          adj.contrast = clamp((child.adjustment.contrast ?? 0) / 100, -1, 1);
        } else if (child.adjustment.type === 'exposure') {
          adj.exposure = clamp(child.adjustment.exposure ?? 0, -2, 2);
        } else if (child.adjustment.type === 'vibrance') {
          adj.saturation = clamp((child.adjustment.saturation ?? 0) / 100, -1, 1);
        }
        layers.push({
          id: createId('psd_adj'),
          name: displayName,
          type: 'adjustment',
          role: 'adjustment',
          visible: !isHidden,
          locked,
          opacity: layerOpacity,
          blendMode: mappedBlend ?? 'normal',
          transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
          adjustments: adj,
          alphaMaskUrl,
        });
        continue;
      }

      const layerCanvas = extractCanvasFromPsdObject(child);
      const textData = extractTextData(child);

      // Editable Text Layer (with optional raster preview preserved)
      if (textData) {
        const previewDataUrl = layerCanvas ? layerCanvas.toDataURL('image/png') : undefined;
        layers.push({
          id: createId('psd_txt'),
          name: displayName,
          type: 'vector_text',
          role: 'text',
          visible: !isHidden,
          locked,
          opacity: layerOpacity,
          blendMode: mappedBlend ?? 'normal',
          transform: { x: left, y: top, scaleX: 1, scaleY: 1, rotation: 0 },
          textData,
          imageDataUrl: previewDataUrl,
          naturalWidth: layerCanvas?.width,
          naturalHeight: layerCanvas?.height,
          alphaMaskUrl,
        });
        continue;
      }

      if (!layerCanvas) {
        warnings.push(`跳过无像素数据的空图层「${displayName}」。`);
        continue;
      }

      const dataUrl = layerCanvas.toDataURL('image/png');
      const role = inferLayerRole(displayName, layers.length, false);
      layers.push({
        id: createId('psd_layer'),
        name: displayName,
        type: 'raster',
        role,
        visible: !isHidden,
        locked,
        opacity: layerOpacity,
        blendMode: mappedBlend ?? 'normal',
        transform: { x: left, y: top, scaleX: 1, scaleY: 1, rotation: 0 },
        imageDataUrl: dataUrl,
        originalImageDataUrl: dataUrl,
        naturalWidth: layerCanvas.width,
        naturalHeight: layerCanvas.height,
        alphaMaskUrl,
      });
    }
  };

  walkLayers(psd.children, '', false, 1);

  // Fallback for flattened PSD files without individual layer records
  if (layers.length === 0) {
    const compositeCanvas = extractCanvasFromPsdObject(psd);
    if (compositeCanvas) {
      const compositeUrl = compositeCanvas.toDataURL('image/png');
      layers.push({
        id: createId('psd_comp'),
        name: 'PSD 拼合底图',
        type: 'raster',
        role: 'background',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'normal',
        transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
        imageDataUrl: compositeUrl,
        originalImageDataUrl: compositeUrl,
        naturalWidth: compositeCanvas.width,
        naturalHeight: compositeCanvas.height,
      });
      warnings.push('该 PSD 未包含独立分层数据，已导入拼合后的复合图像。');
    } else {
      warnings.push('PSD 文件中未检测到可解码的图层或复合图像。');
    }
  }

  const baseName = file.name.replace(/\.psd$/i, '').trim() || '导入 PSD 文档';
  const document: StudioDocument = {
    id: createId('doc_psd'),
    name: baseName,
    width: docWidth,
    height: docHeight,
    layers,
    roiBox: null,
    stagingCandidates: [],
    activeCandidateId: null,
    splitWipeRatio: 0.5,
    splitWipeEnabled: false,
    loupeEnabled: false,
    relight: { ...DEFAULT_RELIGHT_CONFIG },
    triZone: { ...DEFAULT_TRIZONE_CONFIG },
    lastColorMetrics: null,
    caliper: null,
  };

  return {
    document,
    importedLayerCount: layers.length,
    warnings,
  };
}

/* ============================================================================
 * 2. Offscreen Layer Rasterizers for PSD Export
 * ============================================================================ */

interface RenderedLayerBitmap {
  canvas: HTMLCanvasElement;
  left: number;
  top: number;
}

function buildCssFilterForAdjustments(layer: LayerNode): string {
  const adj = layer.adjustments;
  if (!adj) return 'none';
  const parts: string[] = [];
  if (Math.abs(adj.exposure) > 0.005) {
    parts.push(`brightness(${clamp(1 + adj.exposure * 0.65, 0.2, 2.5).toFixed(3)})`);
  }
  if (Math.abs(adj.contrast) > 0.005) {
    parts.push(`contrast(${clamp(1 + adj.contrast * 0.75, 0.2, 2.5).toFixed(3)})`);
  }
  if (Math.abs(adj.saturation) > 0.005) {
    parts.push(`saturate(${clamp(1 + adj.saturation, 0, 2.5).toFixed(3)})`);
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function renderTextLayerToCanvas(layer: LayerNode): RenderedLayerBitmap {
  const t: TextLayerData = layer.textData ?? {
    text: layer.name,
    fontFamily: 'Georgia, serif',
    fontSize: 36,
    fontWeight: 600,
    color: '#e6c27a',
    letterSpacing: 0,
    lineHeight: 1.3,
    align: 'left',
  };

  const scaleX = Math.max(0.05, Math.abs(layer.transform.scaleX || 1));
  const scaleY = Math.max(0.05, Math.abs(layer.transform.scaleY || 1));
  const fontSize = Math.max(8, t.fontSize * Math.max(scaleX, scaleY));
  const padding = Math.round((t.padding ?? 12) * Math.max(scaleX, scaleY));
  const lineH = Math.ceil(fontSize * (t.lineHeight || 1.3));
  const lines = (t.text || ' ').split(/\r?\n/);

  // Measure lines on scratch canvas
  const { ctx: measureCtx } = makeCanvas(16, 16);
  const fontSpec = `${t.fontWeight} ${fontSize}px ${t.fontFamily}`;
  measureCtx.font = fontSpec;
  const letterSpacing = (t.letterSpacing || 0) * scaleX;

  const measureLineWidth = (line: string): number => {
    const base = measureCtx.measureText(line).width;
    return base + Math.max(0, line.length - 1) * letterSpacing;
  };

  let maxLineW = 32;
  for (const line of lines) {
    maxLineW = Math.max(maxLineW, measureLineWidth(line));
  }

  const width = Math.ceil(maxLineW + padding * 2 + 8);
  const height = Math.ceil(lines.length * lineH + padding * 2 + 8);
  const { canvas, ctx } = makeCanvas(width, height);

  if (t.backgroundColor) {
    ctx.save();
    ctx.fillStyle = t.backgroundColor;
    drawRoundedRectPath(ctx, 0, 0, width, height, (t.borderRadius ?? 6) * scaleX);
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.font = fontSpec;
  ctx.fillStyle = t.color || '#f5f5f5';
  ctx.textBaseline = 'top';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lw = measureLineWidth(line);
    let startX = padding;
    if (t.align === 'center') {
      startX = (width - lw) / 2;
    } else if (t.align === 'right') {
      startX = width - padding - lw;
    }
    const y = padding + i * lineH;

    if (Math.abs(letterSpacing) < 0.05) {
      ctx.fillText(line, startX, y);
    } else {
      let cursorX = startX;
      for (const ch of line) {
        ctx.fillText(ch, cursorX, y);
        cursorX += ctx.measureText(ch).width + letterSpacing;
      }
    }
  }
  ctx.restore();

  return {
    canvas,
    left: Math.round(layer.transform.x),
    top: Math.round(layer.transform.y),
  };
}

async function renderImageLayerToCanvas(
  layer: LayerNode,
  imageUrl: string,
  docWidth: number,
  docHeight: number,
): Promise<RenderedLayerBitmap> {
  const img = await loadImage(imageUrl);
  const natW = img.naturalWidth || img.width || layer.naturalWidth || 512;
  const natH = img.naturalHeight || img.height || layer.naturalHeight || 512;

  const { x, y, scaleX, scaleY, rotation } = layer.transform;
  const sx = scaleX || 1;
  const sy = scaleY || 1;
  const rotDeg = rotation || 0;
  const filter = buildCssFilterForAdjustments(layer);

  // Fast path: axis-aligned unrotated image keeps tight bounding box at exact (left, top)
  if (Math.abs(rotDeg % 360) < 0.01 && sx > 0 && sy > 0) {
    const drawW = Math.max(1, Math.round(natW * sx));
    const drawH = Math.max(1, Math.round(natH * sy));
    const { canvas, ctx } = makeCanvas(drawW, drawH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (filter !== 'none') ctx.filter = filter;
    ctx.drawImage(img, 0, 0, drawW, drawH);
    return {
      canvas,
      left: Math.round(x),
      top: Math.round(y),
    };
  }

  // Rotated / flipped layer: render accurately into full document canvas bounds
  const { canvas, ctx } = makeCanvas(docWidth, docHeight);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.save();
  if (filter !== 'none') ctx.filter = filter;
  ctx.translate(x, y);
  ctx.rotate((rotDeg * Math.PI) / 180);
  ctx.scale(sx, sy);
  ctx.drawImage(img, 0, 0, natW, natH);
  ctx.restore();

  return { canvas, left: 0, top: 0 };
}

async function renderMaskToCanvas(
  maskUrl: string,
  width: number,
  height: number,
): Promise<HTMLCanvasElement | null> {
  try {
    const img = await loadImage(maskUrl);
    const { canvas, ctx } = makeCanvas(width, height);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas;
  } catch {
    return null;
  }
}

/* ============================================================================
 * 3. PSD Export (`exportDocumentToPsdBlob` & `downloadDocumentAsPsd`)
 * ============================================================================ */

/**
 * Export a Lumina `StudioDocument` into a layered Photoshop `.psd` Blob.
 * Every raster, vector text, and SVG overlay layer is pre-rendered onto an offscreen
 * `HTMLCanvasElement` per `ag-psd` requirements while preserving names, opacity,
 * visibility, blend modes, coordinates, masks, and text metadata.
 */
export async function exportDocumentToPsdBlob(doc: StudioDocument): Promise<Blob> {
  const docWidth = Math.max(64, Math.round(doc.width));
  const docHeight = Math.max(64, Math.round(doc.height));

  const { canvas: compositeCanvas, ctx: compositeCtx } = makeCanvas(docWidth, docHeight);
  compositeCtx.clearRect(0, 0, docWidth, docHeight);

  const psdChildren: PsdLayer[] = [];

  for (const layer of doc.layers) {
    const blendMode = STUDIO_TO_PSD_BLEND[layer.blendMode] ?? 'normal';
    const opacity = clamp(layer.opacity, 0, 1);
    const hidden = !layer.visible;
    const protectedFlags = layer.locked
      ? { position: true, composite: true }
      : undefined;

    if (layer.type === 'adjustment') {
      const adj = layer.adjustments ?? DEFAULT_ADJUSTMENT_DATA;
      psdChildren.push({
        name: layer.name,
        blendMode,
        opacity,
        hidden,
        protected: protectedFlags,
        adjustment: {
          type: 'brightness/contrast',
          brightness: Math.round(clamp(adj.exposure * 100, -150, 150)),
          contrast: Math.round(clamp(adj.contrast * 100, -50, 100)),
          useLegacy: false,
        },
      });
      continue;
    }

    let rendered: RenderedLayerBitmap | null = null;
    let psdText: PsdLayer['text'] | undefined;

    if (layer.type === 'vector_text') {
      rendered = renderTextLayerToCanvas(layer);
      if (layer.textData) {
        const td = layer.textData;
        const fillRgb = hexToRgbObj(td.color);
        psdText = {
          text: td.text,
          transform: [
            layer.transform.scaleX || 1,
            0,
            0,
            layer.transform.scaleY || 1,
            layer.transform.x,
            layer.transform.y + td.fontSize,
          ],
          style: {
            font: { name: td.fontFamily.split(',')[0]?.replace(/['"]/g, '').trim() || 'Georgia' },
            fontSize: td.fontSize,
            leading: Math.round(td.fontSize * (td.lineHeight || 1.3)),
            fauxBold: Number(td.fontWeight) >= 600 || td.fontWeight === 'bold',
            fillColor: fillRgb,
          },
          paragraphStyle: {
            justification: td.align,
          },
        };
      }
    } else if (layer.type === 'svg_overlay') {
      const svgSource =
        layer.svgContent && layer.svgContent.trim().length > 0
          ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(layer.svgContent.trim())}`
          : layer.imageDataUrl;
      if (svgSource) {
        rendered = await renderImageLayerToCanvas(layer, svgSource, docWidth, docHeight);
      }
    } else if (layer.imageDataUrl) {
      rendered = await renderImageLayerToCanvas(layer, layer.imageDataUrl, docWidth, docHeight);
    }

    if (!rendered) {
      continue;
    }

    // Attach optional layer mask
    let mask: LayerMaskData | undefined;
    if (layer.alphaMaskUrl) {
      const maskCanvas = await renderMaskToCanvas(
        layer.alphaMaskUrl,
        rendered.canvas.width,
        rendered.canvas.height,
      );
      if (maskCanvas) {
        mask = {
          canvas: maskCanvas,
          left: rendered.left,
          top: rendered.top,
          bottom: rendered.top + maskCanvas.height,
          right: rendered.left + maskCanvas.width,
          defaultColor: 0,
          disabled: false,
        };
      }
    }

    const psdLayer: PsdLayer = {
      name: layer.name,
      left: rendered.left,
      top: rendered.top,
      bottom: rendered.top + rendered.canvas.height,
      right: rendered.left + rendered.canvas.width,
      blendMode,
      opacity,
      hidden,
      protected: protectedFlags,
      canvas: rendered.canvas,
      mask,
      text: psdText,
    };
    psdChildren.push(psdLayer);

    // Paint onto flattened composite canvas when visible
    if (layer.visible && opacity > 0) {
      compositeCtx.save();
      compositeCtx.globalAlpha = opacity;
      compositeCtx.globalCompositeOperation = CANVAS_BLEND_MAP[layer.blendMode] ?? 'source-over';
      compositeCtx.drawImage(rendered.canvas, rendered.left, rendered.top);
      compositeCtx.restore();
    }
  }

  const psd: Psd = {
    width: docWidth,
    height: docHeight,
    channels: 4,
    bitsPerChannel: 8,
    colorMode: 3 as Psd['colorMode'], // ColorMode.RGB (avoids isolatedModules const enum access)
    canvas: compositeCanvas,
    children: psdChildren,
  };

  const arrayBuffer = writePsd(psd, {
    generateThumbnail: false,
    invalidateTextLayers: false,
    noBackground: true,
  });

  return new Blob([arrayBuffer], { type: 'image/vnd.adobe.photoshop' });
}

/** Alias kept for ergonomics alongside `exportDocumentToPsdBlob`. */
export const exportStudioToPsd = exportDocumentToPsdBlob;

/** Export `StudioDocument` as `.psd` and trigger a browser download. */
export async function downloadDocumentAsPsd(
  doc: StudioDocument,
  filename?: string,
): Promise<void> {
  const blob = await exportDocumentToPsdBlob(doc);
  const rawName = (filename || doc.name || 'lumina-jewelry-studio').trim();
  const safeName = rawName.replace(/[\\/:*?"<>|]+/g, '_');
  const finalName = safeName.toLowerCase().endsWith('.psd') ? safeName : `${safeName}.psd`;

  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return;
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = finalName;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    globalThis.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  }
}
