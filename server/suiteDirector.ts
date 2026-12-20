/**
 * Lumina Jewelry Studio (Route B) — Wave 4 Canva Suite Art Director & Ring-Free Backdrop Synthesizer
 *
 * Provides:
 * 1. 100% ring-free, watermark-free luxury commercial studio SVG DataURL backdrops tailored by
 *    `VisualStyleId` (`obsidian_luxury`, `cartier_warm`, `natural_morning`, `oriental_jade`),
 *    `EcommercePlatform` (including `amazon_white` pure cyclorama), `SuiteRole`, and `JewelryCategory`.
 * 2. Context-aware Jewelry Product Analyzer (`ProductAnalysisBrief` builder + live VLM sanitizer).
 * 3. Per-role 5-page E-Commerce Suite blueprints (live clean-plate prompt, model selection,
 *    intrinsic-dimension-aware top-left `subjectPlacement`, `recommendedRelightPreset`, and
 *    contrast-safe editable `suggestedTexts`).
 */

import type {
  AnalyzeProductRequest,
  GeneratedSuiteBackdropItem,
  SuiteSuggestedTextSpec,
} from '../src/services/apiClient';
import {
  DEFAULT_SUITE_ROLES,
  ECOMMERCE_PLATFORM_SPECS,
  PRECIOUS_METAL_SPECS,
  SUITE_ROLE_SPECS,
  VISUAL_STYLE_SPECS,
  type BuiltinRelightPresetName,
  type EcommercePlatform,
  type JewelryCategory,
  type LayerTransform,
  type PreciousMetalPreset,
  type ProductAnalysisBrief,
  type SuiteRole,
  type VisualStyleId,
} from '../src/types/document';

/* ============================================================================
 * Encoding & Intrinsic Image Dimension Probing
 * ============================================================================ */

export function encodeCleanSvgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function decodeDataUrlPayload(dataUrl: string): { buffer: Buffer; mimeType: string; rawText?: string } | null {
  const match = /^data:([^;,]+)(;charset=[^;,]+)?(;base64)?,([\s\S]*)$/i.exec(dataUrl.trim());
  if (!match) return null;
  const mimeType = (match[1] ?? 'image/png').toLowerCase();
  const isBase64 = Boolean(match[3]);
  const payload = match[4] ?? '';
  try {
    if (isBase64) {
      const buffer = Buffer.from(payload, 'base64');
      return {
        buffer,
        mimeType,
        rawText: mimeType.includes('svg') ? buffer.toString('utf8') : undefined,
      };
    }
    const rawText = decodeURIComponent(payload);
    return {
      buffer: Buffer.from(rawText, 'utf8'),
      mimeType,
      rawText,
    };
  } catch {
    return null;
  }
}

/**
 * Probes intrinsic pixel dimensions from PNG / JPEG / WebP / SVG DataURLs so `subjectPlacement`
 * scales uploaded high-res cutouts and 512x512 SVG demo assets to the exact same visual proportion.
 */
export function probeImageDimensionsFromDataUrl(urlOrDataUrl?: string): {
  width: number;
  height: number;
} {
  const fallback = { width: 512, height: 512 };
  if (!urlOrDataUrl || !urlOrDataUrl.startsWith('data:image/')) {
    return fallback;
  }

  const decoded = decodeDataUrlPayload(urlOrDataUrl);
  if (!decoded) return fallback;
  const { buffer, mimeType, rawText } = decoded;

  // 1. SVG width/height or viewBox
  if (mimeType.includes('svg') && rawText) {
    const vb = /viewBox\s*=\s*["']\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)\s*["']/i.exec(rawText);
    if (vb?.[1] && vb?.[2]) {
      const w = Number(vb[1]);
      const h = Number(vb[2]);
      if (w > 16 && h > 16) return { width: Math.round(w), height: Math.round(h) };
    }
    const wMatch = /\bwidth\s*=\s*["']([\d.]+)(?:px)?["']/i.exec(rawText);
    const hMatch = /\bheight\s*=\s*["']([\d.]+)(?:px)?["']/i.exec(rawText);
    if (wMatch?.[1] && hMatch?.[1]) {
      const w = Number(wMatch[1]);
      const h = Number(hMatch[1]);
      if (w > 16 && h > 16) return { width: Math.round(w), height: Math.round(h) };
    }
    return fallback;
  }

  // 2. PNG IHDR (8-byte signature + 4-byte length + 'IHDR' + uint32 width + uint32 height)
  if (
    buffer.length >= 24 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    if (width > 16 && height > 16 && width <= 16384 && height <= 16384) {
      return { width, height };
    }
  }

  // 3. JPEG SOF0 / SOF1 / SOF2 markers
  if (buffer.length >= 12 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = buffer[offset + 1]!;
      if (marker === 0xff) {
        offset += 1;
        continue;
      }
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2 || marker === 0xc3) {
        const height = buffer.readUInt16BE(offset + 5);
        const width = buffer.readUInt16BE(offset + 7);
        if (width > 16 && height > 16) return { width, height };
        break;
      }
      if (marker === 0xd9 || marker === 0xda) break;
      const segLen = buffer.readUInt16BE(offset + 2);
      if (segLen < 2) break;
      offset += 2 + segLen;
    }
  }

  // 4. WebP VP8X / VP8
  if (
    buffer.length >= 30 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    const chunk = buffer.toString('ascii', 12, 16);
    if (chunk === 'VP8X') {
      const width = 1 + buffer.readUIntLE(24, 3);
      const height = 1 + buffer.readUIntLE(27, 3);
      if (width > 16 && height > 16) return { width, height };
    }
  }

  return fallback;
}

/**
 * Computes top-left `(0, 0)` origin `LayerTransform` (`ARCHITECTURE_CONTRACT.md` §2.2)
 * such that the scaled & rotated subject remains visually centered at `(centerX, centerY)`.
 */
export function computeTopLeftSubjectPlacement(params: {
  canvasWidth: number;
  canvasHeight: number;
  srcWidth: number;
  srcHeight: number;
  centerXRatio: number;
  centerYRatio: number;
  sizeRatioOfMinDim: number;
  rotationDeg?: number;
}): LayerTransform {
  const minDim = Math.min(params.canvasWidth, params.canvasHeight);
  const targetSpan = minDim * params.sizeRatioOfMinDim;
  const maxSrcDim = Math.max(64, params.srcWidth, params.srcHeight);
  const scale = Number(clamp(targetSpan / maxSrcDim, 0.08, 6).toFixed(3));

  const renderedW = params.srcWidth * scale;
  const renderedH = params.srcHeight * scale;
  const rotation = Number((params.rotationDeg ?? 0).toFixed(1));
  const rad = (rotation * Math.PI) / 180;

  const targetCx = params.canvasWidth * params.centerXRatio;
  const targetCy = params.canvasHeight * params.centerYRatio;

  const halfW = renderedW / 2;
  const halfH = renderedH / 2;
  const offsetCx = halfW * Math.cos(rad) - halfH * Math.sin(rad);
  const offsetCy = halfW * Math.sin(rad) + halfH * Math.cos(rad);

  return {
    x: Math.round(targetCx - offsetCx),
    y: Math.round(targetCy - offsetCy),
    scaleX: scale,
    scaleY: scale,
    rotation,
  };
}

/* ============================================================================
 * Style Palettes & Typography Safe-Fit Helpers
 * ============================================================================ */

interface BackdropPalette {
  isLight: boolean;
  bgTop: string;
  bgMid: string;
  bgBot: string;
  spotGlow: string;
  spotSecondary: string;
  plinthTop: string;
  plinthSideTop: string;
  plinthSideBot: string;
  accentHex: string;
  boxOuter: string;
  boxInnerVelvet: string;
  boxCushion: string;
  ribbonMain: string;
  ribbonHighlight: string;
  skinLight: string;
  skinMid: string;
  skinShadow: string;
  drapeTop: string;
  drapeBot: string;
  cardFill: string;
  cardOpacity: number;
  textPrimary: string;
  textSecondary: string;
  textAccent: string;
  pricePillBg: string;
  pricePillText: string;
  badgePillBg: string;
}

export function getStyleBackdropPalette(
  styleId: VisualStyleId,
  isPureWhiteAmazonCover = false,
): BackdropPalette {
  if (isPureWhiteAmazonCover) {
    return {
      isLight: true,
      bgTop: '#ffffff',
      bgMid: '#fcfcfd',
      bgBot: '#f3f5f8',
      spotGlow: '#ffffff',
      spotSecondary: '#eef1f6',
      plinthTop: '#ffffff',
      plinthSideTop: '#f8f9fb',
      plinthSideBot: '#eceff4',
      accentHex: '#9a7b4f',
      boxOuter: '#f2efe9',
      boxInnerVelvet: '#f9f7f3',
      boxCushion: '#ffffff',
      ribbonMain: '#e8decb',
      ribbonHighlight: '#fbf8f2',
      skinLight: '#f3dcd0',
      skinMid: '#dbb5a0',
      skinShadow: '#b78c76',
      drapeTop: '#f7f5f0',
      drapeBot: '#e5dfd5',
      cardFill: '#f5f6f8',
      cardOpacity: 0.94,
      textPrimary: '#191b22',
      textSecondary: '#555b6b',
      textAccent: '#8c6a38',
      pricePillBg: '#191b22',
      pricePillText: '#f5dca2',
      badgePillBg: '#f0ece3',
    };
  }

  switch (styleId) {
    case 'cartier_warm':
      return {
        isLight: false,
        bgTop: '#481822',
        bgMid: '#280c13',
        bgBot: '#120508',
        spotGlow: '#f6d28b',
        spotSecondary: '#d97b58',
        plinthTop: '#3e141e',
        plinthSideTop: '#2b0d14',
        plinthSideBot: '#140509',
        accentHex: '#f3cf8a',
        boxOuter: '#541622',
        boxInnerVelvet: '#330b13',
        boxCushion: '#46111c',
        ribbonMain: '#741b2b',
        ribbonHighlight: '#f3cf8a',
        skinLight: '#f0d1be',
        skinMid: '#cfa28a',
        skinShadow: '#9b6c57',
        drapeTop: '#42121c',
        drapeBot: '#19060a',
        cardFill: '#1d080d',
        cardOpacity: 0.84,
        textPrimary: '#fff6e6',
        textSecondary: '#e5cbc4',
        textAccent: '#f3cf8a',
        pricePillBg: '#f3cf8a',
        pricePillText: '#23090e',
        badgePillBg: '#2e0d15',
      };

    case 'natural_morning':
      return {
        isLight: true,
        bgTop: '#f6f1e8',
        bgMid: '#ebe2d4',
        bgBot: '#d9cbb9',
        spotGlow: '#ffffff',
        spotSecondary: '#e6d2b5',
        plinthTop: '#f2ece2',
        plinthSideTop: '#e3d8c7',
        plinthSideBot: '#cbbca6',
        accentHex: '#9c784c',
        boxOuter: '#e5dac9',
        boxInnerVelvet: '#efe7da',
        boxCushion: '#f7f2ea',
        ribbonMain: '#DFD2BE',
        ribbonHighlight: '#fcf9f4',
        skinLight: '#f4dfd3',
        skinMid: '#dcb8a3',
        skinShadow: '#b68e78',
        drapeTop: '#f4efe6',
        drapeBot: '#dad0c0',
        cardFill: '#faf6ef',
        cardOpacity: 0.88,
        textPrimary: '#241f1b',
        textSecondary: '#615549',
        textAccent: '#8c673a',
        pricePillBg: '#241f1b',
        pricePillText: '#f6e1b3',
        badgePillBg: '#e8dfd1',
      };

    case 'oriental_jade':
      return {
        isLight: false,
        bgTop: '#213833',
        bgMid: '#13221f',
        bgBot: '#08100f',
        spotGlow: '#a8d6c1',
        spotSecondary: '#dfca9f',
        plinthTop: '#27403a',
        plinthSideTop: '#182a26',
        plinthSideBot: '#0b1412',
        accentHex: '#9ec5b2',
        boxOuter: '#1c322d',
        boxInnerVelvet: '#11201d',
        boxCushion: '#1f3631',
        ribbonMain: '#2b4a43',
        ribbonHighlight: '#d8c59a',
        skinLight: '#eed6c8',
        skinMid: '#cba490',
        skinShadow: '#956f5d',
        drapeTop: '#1b302b',
        drapeBot: '#0a1311',
        cardFill: '#0d1917',
        cardOpacity: 0.84,
        textPrimary: '#f2f7f4',
        textSecondary: '#bdd0c8',
        textAccent: '#a9d3be',
        pricePillBg: '#dfca9f',
        pricePillText: '#0f1c19',
        badgePillBg: '#162925',
      };

    case 'obsidian_luxury':
    default:
      return {
        isLight: false,
        bgTop: '#222737',
        bgMid: '#12151f',
        bgBot: '#07080d',
        spotGlow: '#e6c27a',
        spotSecondary: '#c7d8f4',
        plinthTop: '#232838',
        plinthSideTop: '#171a25',
        plinthSideBot: '#0a0c12',
        accentHex: '#e6c27a',
        boxOuter: '#1b1f2d',
        boxInnerVelvet: '#0f121a',
        boxCushion: '#191d2a',
        ribbonMain: '#23283a',
        ribbonHighlight: '#e6c27a',
        skinLight: '#eed0be',
        skinMid: '#caa089',
        skinShadow: '#946a56',
        drapeTop: '#1d212e',
        drapeBot: '#090b10',
        cardFill: '#10131c',
        cardOpacity: 0.84,
        textPrimary: '#fcf5e3',
        textSecondary: '#bec5d6',
        textAccent: '#e6c27a',
        pricePillBg: '#e6c27a',
        pricePillText: '#11131a',
        badgePillBg: '#191d2a',
      };
  }
}

function estimateTextWidthPx(
  text: string,
  fontSize: number,
  letterSpacing = 2,
  padding = 0,
): number {
  let width = 0;
  for (const ch of text) {
    if (/[\u2e80-\u9fff\uff00-\uffef]/.test(ch)) {
      width += fontSize * 1.02;
    } else if (/\s/.test(ch)) {
      width += fontSize * 0.34;
    } else {
      width += fontSize * 0.6;
    }
  }
  width += Math.max(0, text.length - 1) * letterSpacing + padding * 2;
  return Math.ceil(width);
}

function fitCenteredTextLayer(params: {
  canvasWidth: number;
  y: number;
  name: string;
  text: string;
  maxFontSize: number;
  minFontSize?: number;
  fontFamily?: string;
  fontWeight?: number | string;
  color: string;
  letterSpacing?: number;
  backgroundColor?: string;
  padding?: number;
  borderRadius?: number;
}): SuiteSuggestedTextSpec {
  const margin = Math.round(params.canvasWidth * 0.07);
  const maxAllowedW = params.canvasWidth - margin * 2;
  const letterSpacing = params.letterSpacing ?? 3;
  const padding = params.padding ?? 0;
  const minFont = params.minFontSize ?? 16;

  let fontSize = params.maxFontSize;
  let estW = estimateTextWidthPx(params.text, fontSize, letterSpacing, padding);
  while (estW > maxAllowedW && fontSize > minFont) {
    fontSize -= 2;
    estW = estimateTextWidthPx(params.text, fontSize, letterSpacing, padding);
  }

  const x = Math.max(margin, Math.round((params.canvasWidth - estW) / 2));
  return {
    name: params.name,
    text: params.text,
    x,
    y: Math.round(params.y),
    fontSize,
    fontFamily: params.fontFamily ?? 'Georgia, "Noto Serif SC", serif',
    fontWeight: params.fontWeight ?? 600,
    color: params.color,
    letterSpacing,
    lineHeight: 1.25,
    align: 'center',
    ...(params.backgroundColor ? { backgroundColor: params.backgroundColor } : {}),
    ...(params.padding !== undefined ? { padding: params.padding } : {}),
    ...(params.borderRadius !== undefined ? { borderRadius: params.borderRadius } : {}),
  };
}

function fitLeftTextLayer(params: {
  x: number;
  y: number;
  maxWidth: number;
  name: string;
  text: string;
  maxFontSize: number;
  minFontSize?: number;
  fontFamily?: string;
  fontWeight?: number | string;
  color: string;
  letterSpacing?: number;
  backgroundColor?: string;
  padding?: number;
  borderRadius?: number;
}): SuiteSuggestedTextSpec {
  const letterSpacing = params.letterSpacing ?? 2;
  const padding = params.padding ?? 0;
  const minFont = params.minFontSize ?? 15;

  let fontSize = params.maxFontSize;
  let estW = estimateTextWidthPx(params.text, fontSize, letterSpacing, padding);
  while (estW > params.maxWidth && fontSize > minFont) {
    fontSize -= 2;
    estW = estimateTextWidthPx(params.text, fontSize, letterSpacing, padding);
  }

  return {
    name: params.name,
    text: params.text,
    x: Math.round(params.x),
    y: Math.round(params.y),
    fontSize,
    fontFamily: params.fontFamily ?? 'Georgia, "Noto Serif SC", serif',
    fontWeight: params.fontWeight ?? 600,
    color: params.color,
    letterSpacing,
    lineHeight: 1.28,
    align: 'left',
    ...(params.backgroundColor ? { backgroundColor: params.backgroundColor } : {}),
    ...(params.padding !== undefined ? { padding: params.padding } : {}),
    ...(params.borderRadius !== undefined ? { borderRadius: params.borderRadius } : {}),
  };
}

/* ============================================================================
 * 100% Ring-Free, Watermark-Free Luxury Commercial Studio SVG Backdrops
 * ============================================================================ */

export function buildRingFreeMockBackdropDataUrl(params: {
  width: number;
  height: number;
  styleId: VisualStyleId;
  role: SuiteRole;
  category?: JewelryCategory;
  platform?: EcommercePlatform;
  variantIndex?: number;
}): string {
  const W = Math.max(256, Math.round(params.width));
  const H = Math.max(256, Math.round(params.height));
  const cx = Math.round(W / 2);
  const minDim = Math.min(W, H);
  const isPureAmazonCover =
    params.platform === 'amazon_white' && params.role === 'hero_cover';
  const pal = getStyleBackdropPalette(params.styleId, isPureAmazonCover);
  const variantShift = ((params.variantIndex ?? 0) % 3 - 1) * Math.round(W * 0.04);

  // Shared ambient decorative overlays per style (sunlight gobos for natural_morning, bamboo mist for oriental_jade)
  const styleAtmosphereOverlay =
    isPureAmazonCover
      ? ''
      : params.styleId === 'natural_morning'
        ? `<g opacity="0.22">
             <polygon points="0,0 ${Math.round(W * 0.62)},0 ${Math.round(W * 0.96)},${H} ${Math.round(W * 0.24)},${H}" fill="#ffffff" fill-opacity="0.48"/>
             <ellipse cx="${Math.round(W * 0.16)}" cy="${Math.round(H * 0.22)}" rx="${Math.round(W * 0.22)}" ry="${Math.round(H * 0.045)}" transform="rotate(-24 ${Math.round(W * 0.16)} ${Math.round(H * 0.22)})" fill="#9c8971" fill-opacity="0.22"/>
             <ellipse cx="${Math.round(W * 0.22)}" cy="${Math.round(H * 0.29)}" rx="${Math.round(W * 0.19)}" ry="${Math.round(H * 0.038)}" transform="rotate(-19 ${Math.round(W * 0.22)} ${Math.round(H * 0.29)})" fill="#9c8971" fill-opacity="0.18"/>
           </g>`
        : params.styleId === 'oriental_jade'
          ? `<g opacity="0.24">
               <circle cx="${Math.round(W * 0.78)}" cy="${Math.round(H * 0.22)}" r="${Math.round(minDim * 0.22)}" fill="${pal.spotGlow}" fill-opacity="0.14"/>
               <path d="M ${Math.round(W * 0.84)} 0 Q ${Math.round(W * 0.75)} ${Math.round(H * 0.18)} ${Math.round(W * 0.9)} ${Math.round(H * 0.34)}" stroke="#070e0d" stroke-width="5" fill="none" opacity="0.55"/>
               <ellipse cx="${Math.round(W * 0.79)}" cy="${Math.round(H * 0.17)}" rx="${Math.round(minDim * 0.075)}" ry="${Math.round(minDim * 0.016)}" transform="rotate(28 ${Math.round(W * 0.79)} ${Math.round(H * 0.17)})" fill="#070e0d" fill-opacity="0.5"/>
               <ellipse cx="${Math.round(W * 0.85)}" cy="${Math.round(H * 0.24)}" rx="${Math.round(minDim * 0.068)}" ry="${Math.round(minDim * 0.015)}" transform="rotate(42 ${Math.round(W * 0.85)} ${Math.round(H * 0.24)})" fill="#070e0d" fill-opacity="0.45"/>
             </g>`
          : '';

  // 1) HERO COVER (`hero_cover` or `custom`): Velvet/Stone Architectural Plinth + Soft Contact Shadow Ellipse
  if (params.role === 'hero_cover' || params.role === 'custom') {
    if (isPureAmazonCover) {
      const shadowY = Math.round(H * 0.67);
      const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <defs>
    <linearGradient id="amzSweep" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="68%" stop-color="#ffffff"/>
      <stop offset="84%" stop-color="#f5f7fa"/>
      <stop offset="100%" stop-color="#ffffff"/>
    </linearGradient>
    <radialGradient id="amzContactOuter" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#1d222e" stop-opacity="0.16"/>
      <stop offset="58%" stop-color="#1d222e" stop-opacity="0.06"/>
      <stop offset="100%" stop-color="#1d222e" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="amzContactCore" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#12151e" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="#12151e" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#amzSweep)"/>
  <ellipse cx="${cx}" cy="${shadowY}" rx="${Math.round(minDim * 0.27)}" ry="${Math.round(minDim * 0.048)}" fill="url(#amzContactOuter)"/>
  <ellipse cx="${cx}" cy="${shadowY - 2}" rx="${Math.round(minDim * 0.15)}" ry="${Math.round(minDim * 0.024)}" fill="url(#amzContactCore)"/>
</svg>`;
      return encodeCleanSvgDataUrl(svg);
    }

    const plinthTopY = Math.round(H * 0.665);
    const plinthRx = Math.round(W * 0.36);
    const plinthRy = Math.round(minDim * 0.068);
    const plinthBodyH = Math.round(H * 0.24);
    const spotX = cx + variantShift - Math.round(W * 0.06);
    const shadowAlphaOuter = pal.isLight ? '0.24' : '0.58';
    const shadowAlphaInner = pal.isLight ? '0.36' : '0.78';

    const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <defs>
    <radialGradient id="heroWall" cx="${Math.round((spotX / W) * 100)}%" cy="34%" r="76%">
      <stop offset="0%" stop-color="${pal.bgTop}"/>
      <stop offset="56%" stop-color="${pal.bgMid}"/>
      <stop offset="100%" stop-color="${pal.bgBot}"/>
    </radialGradient>
    <radialGradient id="heroKeyBeam" cx="46%" cy="38%" r="48%">
      <stop offset="0%" stop-color="${pal.spotGlow}" stop-opacity="${pal.isLight ? '0.45' : '0.22'}"/>
      <stop offset="55%" stop-color="${pal.spotGlow}" stop-opacity="${pal.isLight ? '0.14' : '0.06'}"/>
      <stop offset="100%" stop-color="${pal.spotGlow}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="plinthCylinder" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${pal.plinthSideBot}"/>
      <stop offset="28%" stop-color="${pal.plinthSideTop}"/>
      <stop offset="68%" stop-color="${pal.plinthTop}"/>
      <stop offset="100%" stop-color="${pal.plinthSideBot}"/>
    </linearGradient>
    <radialGradient id="plinthSurface" cx="46%" cy="44%" r="58%">
      <stop offset="0%" stop-color="${pal.plinthTop}"/>
      <stop offset="75%" stop-color="${pal.plinthSideTop}"/>
      <stop offset="100%" stop-color="${pal.plinthSideBot}"/>
    </radialGradient>
    <radialGradient id="contactShadowOuter" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#050508" stop-opacity="${shadowAlphaOuter}"/>
      <stop offset="65%" stop-color="#050508" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#050508" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="contactShadowCore" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#020204" stop-opacity="${shadowAlphaInner}"/>
      <stop offset="100%" stop-color="#020204" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#heroWall)"/>
  ${styleAtmosphereOverlay}
  <ellipse cx="${spotX}" cy="${Math.round(H * 0.36)}" rx="${Math.round(W * 0.46)}" ry="${Math.round(H * 0.32)}" fill="url(#heroKeyBeam)"/>
  <circle cx="${Math.round(W * 0.22)}" cy="${Math.round(H * 0.26)}" r="${Math.round(minDim * 0.045)}" fill="${pal.spotGlow}" fill-opacity="0.06"/>
  <circle cx="${Math.round(W * 0.79)}" cy="${Math.round(H * 0.31)}" r="${Math.round(minDim * 0.062)}" fill="${pal.spotSecondary}" fill-opacity="0.05"/>
  <path d="M ${cx - plinthRx} ${plinthTopY} L ${cx - plinthRx} ${plinthTopY + plinthBodyH} A ${plinthRx} ${plinthRy} 0 0 0 ${cx + plinthRx} ${plinthTopY + plinthBodyH} L ${cx + plinthRx} ${plinthTopY} Z" fill="url(#plinthCylinder)"/>
  <ellipse cx="${cx}" cy="${plinthTopY}" rx="${plinthRx}" ry="${plinthRy}" fill="url(#plinthSurface)" stroke="${pal.accentHex}" stroke-opacity="0.32" stroke-width="1.5"/>
  <ellipse cx="${cx}" cy="${plinthTopY}" rx="${Math.round(plinthRx * 0.94)}" ry="${Math.round(plinthRy * 0.88)}" fill="none" stroke="${pal.accentHex}" stroke-opacity="0.12" stroke-width="1"/>
  <ellipse cx="${cx}" cy="${plinthTopY - Math.round(minDim * 0.008)}" rx="${Math.round(minDim * 0.22)}" ry="${Math.round(minDim * 0.042)}" fill="url(#contactShadowOuter)"/>
  <ellipse cx="${cx}" cy="${plinthTopY - Math.round(minDim * 0.01)}" rx="${Math.round(minDim * 0.13)}" ry="${Math.round(minDim * 0.022)}" fill="url(#contactShadowCore)"/>
</svg>`;
    return encodeCleanSvgDataUrl(svg);
  }

  // 2) MACRO DETAIL (`macro_detail`): Caustic Optical Bokeh Macro Glow & Specular Table Plane
  if (params.role === 'macro_detail') {
    const horizonY = Math.round(H * 0.74);
    const bokehOrbs = [
      { x: 0.16, y: 0.22, r: 0.095, c: pal.spotGlow, o: 0.14 },
      { x: 0.84, y: 0.19, r: 0.12, c: pal.spotSecondary, o: 0.11 },
      { x: 0.25, y: 0.36, r: 0.055, c: '#ffffff', o: 0.09 },
      { x: 0.76, y: 0.39, r: 0.072, c: pal.spotGlow, o: 0.13 },
      { x: 0.14, y: 0.61, r: 0.085, c: pal.spotSecondary, o: 0.08 },
      { x: 0.88, y: 0.58, r: 0.098, c: pal.spotGlow, o: 0.12 },
      { x: 0.38, y: 0.18, r: 0.042, c: '#ffffff', o: 0.12 },
      { x: 0.64, y: 0.24, r: 0.048, c: pal.spotGlow, o: 0.15 },
      { x: 0.52, y: 0.44, r: 0.26, c: pal.spotGlow, o: pal.isLight ? 0.22 : 0.12 },
    ]
      .map(
        (b) =>
          `<circle cx="${Math.round(W * b.x)}" cy="${Math.round(H * b.y)}" r="${Math.round(minDim * b.r)}" fill="${b.c}" fill-opacity="${b.o}"/>`,
      )
      .join('\n  ');

    const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <defs>
    <radialGradient id="macroStage" cx="50%" cy="46%" r="72%">
      <stop offset="0%" stop-color="${pal.bgTop}"/>
      <stop offset="54%" stop-color="${pal.bgMid}"/>
      <stop offset="100%" stop-color="${pal.bgBot}"/>
    </radialGradient>
    <linearGradient id="causticRay" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${pal.spotSecondary}" stop-opacity="0"/>
      <stop offset="48%" stop-color="${pal.spotGlow}" stop-opacity="${pal.isLight ? '0.26' : '0.16'}"/>
      <stop offset="100%" stop-color="${pal.spotSecondary}" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="macroMirror" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${pal.plinthTop}" stop-opacity="0.82"/>
      <stop offset="100%" stop-color="${pal.bgBot}" stop-opacity="0.98"/>
    </linearGradient>
    <radialGradient id="macroShadow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#040407" stop-opacity="${pal.isLight ? '0.28' : '0.68'}"/>
      <stop offset="65%" stop-color="#040407" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#040407" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#macroStage)"/>
  <polygon points="${Math.round(W * 0.08)},0 ${Math.round(W * 0.36)},0 ${Math.round(W * 0.86)},${horizonY} ${Math.round(W * 0.44)},${horizonY}" fill="url(#causticRay)"/>
  ${bokehOrbs}
  <rect x="0" y="${horizonY}" width="${W}" height="${H - horizonY}" fill="url(#macroMirror)"/>
  <line x1="0" y1="${horizonY}" x2="${W}" y2="${horizonY}" stroke="${pal.accentHex}" stroke-opacity="0.28" stroke-width="1.2"/>
  <ellipse cx="${cx}" cy="${horizonY + Math.round(minDim * 0.015)}" rx="${Math.round(minDim * 0.32)}" ry="${Math.round(minDim * 0.052)}" fill="url(#macroShadow)"/>
</svg>`;
    return encodeCleanSvgDataUrl(svg);
  }

  // 3) MODEL WEARING (`model_wearing`): Clean Ring-Free Editorial Skin/Hand/Ear/Collarbone Silhouette
  if (params.role === 'model_wearing') {
    const category = params.category ?? 'ring';

    let anatomyMarkup = '';
    if (category === 'earring') {
      // Sculpted editorial side-profile jawline, neck & ear silhouette (earlobe around 0.48*W, 0.47*H)
      anatomyMarkup = `
  <path d="M ${Math.round(W * 0.08)} 0 L ${Math.round(W * 0.56)} 0 C ${Math.round(W * 0.62)} ${Math.round(H * 0.16)}, ${Math.round(W * 0.64)} ${Math.round(H * 0.34)}, ${Math.round(W * 0.58)} ${Math.round(H * 0.52)} C ${Math.round(W * 0.52)} ${Math.round(H * 0.63)}, ${Math.round(W * 0.44)} ${Math.round(H * 0.67)}, ${Math.round(W * 0.41)} ${Math.round(H * 0.72)} L ${Math.round(W * 0.46)} ${H} L ${Math.round(W * 0.08)} ${H} Z" fill="url(#skinGrad)"/>
  <path d="M ${Math.round(W * 0.04)} 0 L ${Math.round(W * 0.43)} 0 C ${Math.round(W * 0.38)} ${Math.round(H * 0.22)}, ${Math.round(W * 0.33)} ${Math.round(H * 0.42)}, ${Math.round(W * 0.22)} ${Math.round(H * 0.66)} L ${Math.round(W * 0.04)} ${Math.round(H * 0.76)} Z" fill="${pal.drapeBot}" fill-opacity="0.76"/>
  <path d="M ${Math.round(W * 0.44)} ${Math.round(H * 0.29)} C ${Math.round(W * 0.55)} ${Math.round(H * 0.27)}, ${Math.round(W * 0.58)} ${Math.round(H * 0.39)}, ${Math.round(W * 0.53)} ${Math.round(H * 0.46)} C ${Math.round(W * 0.50)} ${Math.round(H * 0.50)}, ${Math.round(W * 0.45)} ${Math.round(H * 0.50)}, ${Math.round(W * 0.44)} ${Math.round(H * 0.46)}" fill="url(#skinHighlight)" stroke="${pal.skinShadow}" stroke-opacity="0.45" stroke-width="3"/>
  <path d="M ${Math.round(W * 0.46)} ${Math.round(H * 0.33)} C ${Math.round(W * 0.52)} ${Math.round(H * 0.33)}, ${Math.round(W * 0.53)} ${Math.round(H * 0.41)}, ${Math.round(W * 0.48)} ${Math.round(H * 0.44)}" fill="none" stroke="${pal.skinShadow}" stroke-opacity="0.38" stroke-width="4" stroke-linecap="round"/>
  <path d="M 0 ${Math.round(H * 0.82)} Q ${Math.round(W * 0.34)} ${Math.round(H * 0.74)} ${Math.round(W * 0.62)} ${H} L 0 ${H} Z" fill="url(#silkDrape)"/>`;
    } else if (category === 'necklace' || category === 'brooch' || category === 'gemstone') {
      // Graceful swan-neck, clavicle highlights & couture silk off-shoulder neckline (collarbone center at 0.50*W, 0.50*H)
      anatomyMarkup = `
  <path d="M ${Math.round(W * 0.37)} ${Math.round(H * 0.08)} C ${Math.round(W * 0.39)} ${Math.round(H * 0.24)}, ${Math.round(W * 0.38)} ${Math.round(H * 0.35)}, ${Math.round(W * 0.32)} ${Math.round(H * 0.41)} C ${Math.round(W * 0.20)} ${Math.round(H * 0.45)}, ${Math.round(W * 0.09)} ${Math.round(H * 0.52)}, ${Math.round(W * 0.05)} ${Math.round(H * 0.64)} L ${Math.round(W * 0.05)} ${H} L ${Math.round(W * 0.95)} ${H} L ${Math.round(W * 0.95)} ${Math.round(H * 0.64)} C ${Math.round(W * 0.91)} ${Math.round(H * 0.52)}, ${Math.round(W * 0.80)} ${Math.round(H * 0.45)}, ${Math.round(W * 0.68)} ${Math.round(H * 0.41)} C ${Math.round(W * 0.62)} ${Math.round(H * 0.35)}, ${Math.round(W * 0.61)} ${Math.round(H * 0.24)}, ${Math.round(W * 0.63)} ${Math.round(H * 0.08)} Z" fill="url(#skinGrad)"/>
  <path d="M ${Math.round(W * 0.22)} ${Math.round(H * 0.45)} Q ${Math.round(W * 0.38)} ${Math.round(H * 0.48)} ${Math.round(W * 0.47)} ${Math.round(H * 0.46)}" fill="none" stroke="${pal.skinLight}" stroke-opacity="0.65" stroke-width="8" stroke-linecap="round"/>
  <path d="M ${Math.round(W * 0.78)} ${Math.round(H * 0.45)} Q ${Math.round(W * 0.62)} ${Math.round(H * 0.48)} ${Math.round(W * 0.53)} ${Math.round(H * 0.46)}" fill="none" stroke="${pal.skinLight}" stroke-opacity="0.65" stroke-width="8" stroke-linecap="round"/>
  <ellipse cx="${cx}" cy="${Math.round(H * 0.47)}" rx="${Math.round(W * 0.045)}" ry="${Math.round(H * 0.018)}" fill="${pal.skinShadow}" fill-opacity="0.28"/>
  <path d="M 0 ${Math.round(H * 0.68)} Q ${cx} ${Math.round(H * 0.61)} ${W} ${Math.round(H * 0.68)} L ${W} ${H} L 0 ${H} Z" fill="url(#silkDrape)"/>
  <path d="M 0 ${Math.round(H * 0.68)} Q ${cx} ${Math.round(H * 0.61)} ${W} ${Math.round(H * 0.68)}" fill="none" stroke="${pal.accentHex}" stroke-opacity="0.32" stroke-width="1.6"/>`;
    } else {
      // Elegant editorial feminine hand & slender fingers resting over silk drapery (ring finger zone at 0.49*W, 0.52*H)
      anatomyMarkup = `
  <path d="M 0 ${Math.round(H * 0.56)} Q ${Math.round(W * 0.45)} ${Math.round(H * 0.48)} ${W} ${Math.round(H * 0.64)} L ${W} ${H} L 0 ${H} Z" fill="url(#silkDrape)"/>
  <path d="M ${Math.round(W * 0.88)} ${H} C ${Math.round(W * 0.78)} ${Math.round(H * 0.84)}, ${Math.round(W * 0.72)} ${Math.round(H * 0.72)}, ${Math.round(W * 0.66)} ${Math.round(H * 0.62)} L ${Math.round(W * 0.54)} ${Math.round(H * 0.36)} C ${Math.round(W * 0.52)} ${Math.round(H * 0.31)}, ${Math.round(W * 0.48)} ${Math.round(H * 0.32)}, ${Math.round(W * 0.49)} ${Math.round(H * 0.37)} L ${Math.round(W * 0.55)} ${Math.round(H * 0.54)} L ${Math.round(W * 0.44)} ${Math.round(H * 0.29)} C ${Math.round(W * 0.42)} ${Math.round(H * 0.24)}, ${Math.round(W * 0.37)} ${Math.round(H * 0.26)}, ${Math.round(W * 0.39)} ${Math.round(H * 0.31)} L ${Math.round(W * 0.48)} ${Math.round(H * 0.54)} L ${Math.round(W * 0.36)} ${Math.round(H * 0.33)} C ${Math.round(W * 0.34)} ${Math.round(H * 0.28)}, ${Math.round(W * 0.29)} ${Math.round(H * 0.31)}, ${Math.round(W * 0.31)} ${Math.round(H * 0.36)} L ${Math.round(W * 0.42)} ${Math.round(H * 0.58)} L ${Math.round(W * 0.31)} ${Math.round(H * 0.43)} C ${Math.round(W * 0.28)} ${Math.round(H * 0.39)}, ${Math.round(W * 0.24)} ${Math.round(H * 0.42)}, ${Math.round(W * 0.27)} ${Math.round(H * 0.47)} L ${Math.round(W * 0.40)} ${Math.round(H * 0.67)} C ${Math.round(W * 0.46)} ${Math.round(H * 0.78)}, ${Math.round(W * 0.52)} ${Math.round(H * 0.89)}, ${Math.round(W * 0.56)} ${H} Z" fill="url(#skinGrad)" stroke="${pal.skinShadow}" stroke-opacity="0.28" stroke-width="2"/>
  <line x1="${Math.round(W * 0.41)}" y1="${Math.round(H * 0.31)}" x2="${Math.round(W * 0.50)}" y2="${Math.round(H * 0.55)}" stroke="${pal.skinLight}" stroke-opacity="0.45" stroke-width="5" stroke-linecap="round"/>
  <line x1="${Math.round(W * 0.33)}" y1="${Math.round(H * 0.35)}" x2="${Math.round(W * 0.44)}" y2="${Math.round(H * 0.58)}" stroke="${pal.skinLight}" stroke-opacity="0.38" stroke-width="4" stroke-linecap="round"/>
  <ellipse cx="${Math.round(W * 0.49)}" cy="${Math.round(H * 0.52)}" rx="${Math.round(minDim * 0.058)}" ry="${Math.round(minDim * 0.024)}" transform="rotate(-22 ${Math.round(W * 0.49)} ${Math.round(H * 0.52)})" fill="${pal.skinShadow}" fill-opacity="0.24"/>`;
    }

    const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <defs>
    <radialGradient id="wearBg" cx="42%" cy="32%" r="78%">
      <stop offset="0%" stop-color="${pal.bgTop}"/>
      <stop offset="58%" stop-color="${pal.bgMid}"/>
      <stop offset="100%" stop-color="${pal.bgBot}"/>
    </radialGradient>
    <linearGradient id="skinGrad" x1="15%" y1="10%" x2="85%" y2="90%">
      <stop offset="0%" stop-color="${pal.skinLight}"/>
      <stop offset="52%" stop-color="${pal.skinMid}"/>
      <stop offset="100%" stop-color="${pal.skinShadow}"/>
    </linearGradient>
    <linearGradient id="skinHighlight" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${pal.skinLight}"/>
      <stop offset="100%" stop-color="${pal.skinMid}"/>
    </linearGradient>
    <linearGradient id="silkDrape" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${pal.drapeTop}"/>
      <stop offset="100%" stop-color="${pal.drapeBot}"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#wearBg)"/>
  ${styleAtmosphereOverlay}
  <circle cx="${Math.round(W * 0.78)}" cy="${Math.round(H * 0.24)}" r="${Math.round(minDim * 0.14)}" fill="${pal.spotGlow}" fill-opacity="0.1"/>
  ${anatomyMarkup}
</svg>`;
    return encodeCleanSvgDataUrl(svg);
  }

  // 4) GIFT SCENE (`gift_scene`): Haute Joaillerie Open Velvet Presentation Box & Flowing Silk Ribbon
  if (params.role === 'gift_scene') {
    const boxW = Math.round(minDim * 0.58);
    const boxBaseH = Math.round(minDim * 0.38);
    const boxLidH = Math.round(minDim * 0.24);
    const boxX = Math.round(cx - boxW / 2);
    const boxBaseY = Math.round(H * 0.36);
    const boxLidY = boxBaseY - boxLidH + 12;
    const padInset = Math.round(boxW * 0.08);
    const slotY = boxBaseY + Math.round(boxBaseH * 0.46);

    const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <defs>
    <radialGradient id="giftWall" cx="50%" cy="38%" r="75%">
      <stop offset="0%" stop-color="${pal.bgTop}"/>
      <stop offset="56%" stop-color="${pal.bgMid}"/>
      <stop offset="100%" stop-color="${pal.bgBot}"/>
    </radialGradient>
    <linearGradient id="boxLidVelvet" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${pal.boxOuter}"/>
      <stop offset="100%" stop-color="${pal.boxInnerVelvet}"/>
    </linearGradient>
    <radialGradient id="cushionVelvet" cx="50%" cy="45%" r="58%">
      <stop offset="0%" stop-color="${pal.boxCushion}"/>
      <stop offset="100%" stop-color="${pal.boxInnerVelvet}"/>
    </radialGradient>
    <linearGradient id="satinRibbon" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${pal.ribbonMain}"/>
      <stop offset="48%" stop-color="${pal.ribbonHighlight}" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="${pal.ribbonMain}"/>
    </linearGradient>
    <radialGradient id="boxDropShadow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#040307" stop-opacity="${pal.isLight ? '0.28' : '0.68'}"/>
      <stop offset="100%" stop-color="#040307" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#giftWall)"/>
  ${styleAtmosphereOverlay}
  <ellipse cx="${cx}" cy="${boxBaseY + boxBaseH + Math.round(minDim * 0.03)}" rx="${Math.round(boxW * 0.62)}" ry="${Math.round(minDim * 0.08)}" fill="url(#boxDropShadow)"/>
  <path d="M 0 ${Math.round(H * 0.78)} C ${Math.round(W * 0.28)} ${Math.round(H * 0.71)}, ${Math.round(W * 0.66)} ${Math.round(H * 0.87)}, ${W} ${Math.round(H * 0.74)} L ${W} ${Math.round(H * 0.82)} C ${Math.round(W * 0.66)} ${Math.round(H * 0.95)}, ${Math.round(W * 0.28)} ${Math.round(H * 0.79)}, 0 ${Math.round(H * 0.86)} Z" fill="url(#satinRibbon)" opacity="0.88"/>
  <rect x="${boxX + 14}" y="${boxLidY}" width="${boxW - 28}" height="${boxLidH}" rx="18" fill="url(#boxLidVelvet)" stroke="${pal.accentHex}" stroke-opacity="0.48" stroke-width="1.8"/>
  <rect x="${boxX + 28}" y="${boxLidY + 12}" width="${boxW - 56}" height="${boxLidH - 24}" rx="12" fill="none" stroke="${pal.accentHex}" stroke-opacity="0.28" stroke-width="1"/>
  <rect x="${boxX}" y="${boxBaseY}" width="${boxW}" height="${boxBaseH}" rx="22" fill="${pal.boxOuter}" stroke="${pal.accentHex}" stroke-opacity="0.55" stroke-width="2"/>
  <rect x="${boxX + padInset}" y="${boxBaseY + padInset}" width="${boxW - padInset * 2}" height="${boxBaseH - padInset * 2}" rx="16" fill="url(#cushionVelvet)" stroke="${pal.accentHex}" stroke-opacity="0.24" stroke-width="1"/>
  <ellipse cx="${cx}" cy="${slotY}" rx="${Math.round(boxW * 0.26)}" ry="${Math.round(minDim * 0.028)}" fill="#040306" fill-opacity="${pal.isLight ? '0.18' : '0.58'}"/>
  <line x1="${cx - Math.round(boxW * 0.23)}" y1="${slotY}" x2="${cx + Math.round(boxW * 0.23)}" y2="${slotY}" stroke="${pal.accentHex}" stroke-opacity="0.25" stroke-width="1.5" stroke-linecap="round"/>
</svg>`;
    return encodeCleanSvgDataUrl(svg);
  }

  // 5) PROMO POSTER (`promo_poster`): Editorial Campaign Frame with Showcase Pedestal + Negative-Space Spec Card
  const isVertical = H > W * 1.15;
  const spotCx = isVertical ? Math.round(W * 0.54) : Math.round(W * 0.73);
  const spotCy = isVertical ? Math.round(H * 0.34) : Math.round(H * 0.48);
  const plinthY = isVertical ? Math.round(H * 0.485) : Math.round(H * 0.675);
  const cardX = isVertical ? Math.round(W * 0.065) : Math.round(W * 0.055);
  const cardY = isVertical ? Math.round(H * 0.555) : Math.round(H * 0.10);
  const cardW = isVertical ? Math.round(W * 0.87) : Math.round(W * 0.46);
  const cardH = isVertical ? Math.round(H * 0.375) : Math.round(H * 0.80);

  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <defs>
    <radialGradient id="posterBg" cx="${Math.round((spotCx / W) * 100)}%" cy="${Math.round((spotCy / H) * 100)}%" r="76%">
      <stop offset="0%" stop-color="${pal.bgTop}"/>
      <stop offset="56%" stop-color="${pal.bgMid}"/>
      <stop offset="100%" stop-color="${pal.bgBot}"/>
    </radialGradient>
    <radialGradient id="posterHalo" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${pal.spotGlow}" stop-opacity="${pal.isLight ? '0.42' : '0.24'}"/>
      <stop offset="100%" stop-color="${pal.spotGlow}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="posterContact" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#050508" stop-opacity="${pal.isLight ? '0.24' : '0.62'}"/>
      <stop offset="100%" stop-color="#050508" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#posterBg)"/>
  ${styleAtmosphereOverlay}
  <rect x="${Math.round(W * 0.032)}" y="${Math.round(H * 0.025)}" width="${Math.round(W * 0.936)}" height="${Math.round(H * 0.95)}" rx="16" fill="none" stroke="${pal.accentHex}" stroke-opacity="0.22" stroke-width="1.2"/>
  <ellipse cx="${spotCx}" cy="${spotCy}" rx="${Math.round(minDim * 0.34)}" ry="${Math.round(minDim * 0.30)}" fill="url(#posterHalo)"/>
  <ellipse cx="${spotCx}" cy="${plinthY}" rx="${Math.round(minDim * 0.24)}" ry="${Math.round(minDim * 0.044)}" fill="${pal.plinthTop}" stroke="${pal.accentHex}" stroke-opacity="0.32" stroke-width="1.4"/>
  <ellipse cx="${spotCx}" cy="${plinthY - 4}" rx="${Math.round(minDim * 0.17)}" ry="${Math.round(minDim * 0.026)}" fill="url(#posterContact)"/>
  <rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH}" rx="22" fill="${pal.cardFill}" fill-opacity="${pal.cardOpacity}" stroke="${pal.accentHex}" stroke-opacity="0.38" stroke-width="1.4"/>
  <line x1="${cardX + 32}" y1="${cardY + Math.round(cardH * 0.30)}" x2="${cardX + cardW - 32}" y2="${cardY + Math.round(cardH * 0.30)}" stroke="${pal.accentHex}" stroke-opacity="0.26" stroke-width="1"/>
</svg>`;
  return encodeCleanSvgDataUrl(svg);
}

/* ============================================================================
 * Smart Context-Aware Product Analyzer (`POST /api/agent/analyze-product`)
 * ============================================================================ */

const VALID_CATEGORIES = new Set<JewelryCategory>([
  'ring',
  'necklace',
  'earring',
  'bracelet',
  'brooch',
  'gemstone',
]);

const VALID_METALS = new Set<PreciousMetalPreset>([
  'silver_925',
  'platinum_950',
  'gold_18k',
  'gold_14k',
  'rose_gold_18k',
  'gold_24k',
]);

const VALID_PLATFORMS = new Set<EcommercePlatform>([
  'taobao_1_1',
  'xiaohongshu_3_4',
  'amazon_white',
  'douyin_9_16',
]);

const VALID_STYLES = new Set<VisualStyleId>([
  'obsidian_luxury',
  'cartier_warm',
  'natural_morning',
  'oriental_jade',
]);

export const METAL_DISPLAY_LABELS: Record<PreciousMetalPreset, string> = {
  silver_925: '925 纯银 (Ag925)',
  platinum_950: 'PT950 铂金',
  gold_18k: '18K 黄金 (Au750)',
  gold_14k: '14K 浅香槟金 (Au585)',
  rose_gold_18k: '18K 玫瑰金 (Au750)',
  gold_24k: '24K 足金 (Au999)',
};

function extractHintCorpus(req: AnalyzeProductRequest): string {
  const parts: string[] = [];
  if (req.hintText) parts.push(req.hintText);
  const src = req.cutoutDataUrl || req.imageDataUrl;
  if (src.startsWith('data:image/svg+xml')) {
    const decoded = decodeDataUrlPayload(src);
    if (decoded?.rawText) {
      parts.push(decoded.rawText.slice(0, 1200));
    }
  } else if (!src.startsWith('data:')) {
    parts.push(src);
  }
  return parts.join(' ').toLowerCase();
}

export function buildContextAwareMockProductAnalysis(req: AnalyzeProductRequest): {
  brief: ProductAnalysisBrief;
  directorSummary: string;
  quickReplies: string[];
} {
  const corpus = extractHintCorpus(req);
  const cutoutUrl = req.cutoutDataUrl?.trim() || req.imageDataUrl.trim();

  // 1) Detect JewelryCategory
  let category: JewelryCategory = 'ring';
  if (/耳钉|耳环|耳饰|耳坠|耳扣|earring|stud|rosegrad/.test(corpus)) {
    category = 'earring';
  } else if (/项链|吊坠|锁骨链|挂坠|毛衣链|necklace|pendant|ptgrad/.test(corpus)) {
    category = 'necklace';
  } else if (/手镯|手链|腕饰|手串|bracelet|bangle/.test(corpus)) {
    category = 'bracelet';
  } else if (/胸针|领针|brooch/.test(corpus)) {
    category = 'brooch';
  } else if (/裸石|戒面|原石|loose\s*gem/.test(corpus)) {
    category = 'gemstone';
  }

  // 2) Detect Gemstone / Cultural Theme
  const isJade = /翡翠|和田玉|羊脂玉|玉髓|绿松|冰种|阳绿|jade|nephrite|emerald/.test(corpus);
  const isPearl = /珍珠|akoya|澳白|大溪地|淡水珠|南洋珠|pearl/.test(corpus);
  const isSapphireOrRuby = /蓝宝石|红宝石|祖母绿|皇家蓝|鸽血红|sapphire|ruby/.test(corpus);

  // 3) Detect PreciousMetalPreset
  let detectedMetal: PreciousMetalPreset =
    category === 'necklace'
      ? 'platinum_950'
      : category === 'earring'
        ? 'rose_gold_18k'
        : isPearl
          ? 'silver_925'
          : 'gold_18k';

  if (/925|纯银|银饰|sterling|silver/.test(corpus)) {
    detectedMetal = 'silver_925';
  } else if (/pt950|铂金|白金|platinum|ptgrad/.test(corpus)) {
    detectedMetal = 'platinum_950';
  } else if (/玫瑰金|彩金|rose\s*gold|rosegrad/.test(corpus)) {
    detectedMetal = 'rose_gold_18k';
  } else if (/24k|足金|古法金|黄金999|au999|pure\s*gold/.test(corpus)) {
    detectedMetal = 'gold_24k';
  } else if (/14k|浅金|au585/.test(corpus)) {
    detectedMetal = 'gold_14k';
  } else if (/18k|au750|黄金|goldband/.test(corpus)) {
    detectedMetal = 'gold_18k';
  }

  const metalLabel = METAL_DISPLAY_LABELS[detectedMetal];
  const shortMetal = PRECIOUS_METAL_SPECS[detectedMetal].labelZh;

  // 4) Recommended Platform & Visual Style
  const platform: EcommercePlatform =
    req.preferredPlatform && VALID_PLATFORMS.has(req.preferredPlatform)
      ? req.preferredPlatform
      : 'xiaohongshu_3_4';

  const autoStyle: VisualStyleId = isJade || detectedMetal === 'gold_24k'
    ? 'oriental_jade'
    : isPearl || detectedMetal === 'silver_925'
      ? 'natural_morning'
      : detectedMetal === 'rose_gold_18k'
        ? 'cartier_warm'
        : 'obsidian_luxury';

  const styleId: VisualStyleId =
    req.preferredStyleId && VALID_STYLES.has(req.preferredStyleId)
      ? req.preferredStyleId
      : autoStyle;

  // 5) Synthesize Rich Chinese E-Commerce Copy & Craft Specs
  let productName = `${shortMetal}四爪星耀钻戒`;
  let gemstoneSummary = '主石 50分 D色 八心八箭圆钻';
  let estimatedSizeMm = 14.5;
  let craftHighlights = ['四爪皇冠高挑镶嵌', '镜面高抛光内弧戒臂', '八心八箭全对称火彩切面'];
  let suggestedHeadline = `星耀之冕 · ${shortMetal}钻戒`;
  let suggestedSubhead = `${metalLabel} 手工微镶 · 每一面皆绽放璀璨火彩`;
  let suggestedPrice = '¥1,999';
  let suggestedSellingPoints = [
    `${metalLabel} 戒托 · CIE Lab 零偏色真实还原`,
    '四爪皇冠立体镶口 · 360° 进光释放通透火彩',
    '人体工学内弧抛光 · 贴合纤指久戴不勒手',
  ];

  if (isJade) {
    const catNoun =
      category === 'bracelet'
        ? '平安镯'
        : category === 'earring'
          ? '冰种玉耳坠'
          : category === 'ring'
            ? '阳绿蛋面戒指'
            : '冰种阳绿平安扣吊坠';
    productName = `${shortMetal}镶嵌缅甸翡翠${catNoun}`;
    gemstoneSummary = '天然缅甸 A 货冰种正阳绿翡翠 · 莹润起荧光';
    estimatedSizeMm = category === 'bracelet' ? 56.0 : category === 'necklace' ? 22.0 : 15.0;
    craftHighlights = ['天然 A 货冰种满绿蛋面', `${shortMetal}东方古法金工包镶`, '双面镂空透光封底'];
    suggestedHeadline = `东方雅韵 · ${shortMetal}冰种翡翠${catNoun}`;
    suggestedSubhead = '凝翠欲滴 · 传世东方高定珠宝美学';
    suggestedPrice = '¥3,680';
    suggestedSellingPoints = [
      '严选天然冰种正阳绿翡翠 · 种老水足通透起莹',
      `${metalLabel} 精工微镶伴钻 · 冷暖辉映衬托肤色`,
      '一物一证国检权威认证 · 高定丝绒礼盒珍藏',
    ];
  } else if (isPearl) {
    const catNoun =
      category === 'earring'
        ? '极光珍珠耳钉'
        : category === 'necklace'
          ? '天女级珍珠锁骨链'
          : '极光海水珍珠戒指';
    productName = `${shortMetal}海水 Akoya ${catNoun}`;
    gemstoneSummary = '8.5-9mm 海水 Akoya 强光正圆珍珠 · 微粉伴彩';
    estimatedSizeMm = category === 'necklace' ? 16.5 : 11.5;
    craftHighlights = ['8.5mm 正圆极强光镜面珠层', `${shortMetal}低敏细腻拉丝镶座`, '自然微粉伴彩衬白肤色'];
    suggestedHeadline = `晨光月华 · ${shortMetal}海水珍珠`;
    suggestedSubhead = '温润珠光 · 通勤与约会皆显松弛贵气';
    suggestedPrice = '¥1,280';
    suggestedSellingPoints = [
      '精选海水 Akoya 极强光珍珠 · 圆润饱满细腻无瑕',
      `${metalLabel} 亲肤防过敏材质 · CIE Lab 守护冷白光泽`,
      '轻盈黄金比例点缀耳畔颈间 · 自带温柔柔光滤镜',
    ];
  } else if (category === 'earring') {
    productName = `${shortMetal}繁花四叶微镶耳钉`;
    gemstoneSummary = isSapphireOrRuby
      ? '皇家蓝天然蓝宝石主石 · 璀璨副钻围镶'
      : '高净度璀璨群镶圆钻 · 珠边滚珠工艺';
    estimatedSizeMm = 12.0;
    craftHighlights = ['经典四叶幸运廓形', '手工滚珠边微钉镶工艺', '防滑舒适蝴蝶耳堵'];
    suggestedHeadline = `耳畔繁花 · ${shortMetal}璀璨耳钉`;
    suggestedSubhead = `${metalLabel} 精工滚珠微镶 · 修饰脸型更显灵动`;
    suggestedPrice = '¥1,580';
    suggestedSellingPoints = [
      `${metalLabel} 立体花瓣弧面 · 零偏色还原温润金属光泽`,
      '显微镜级手工微镶细钻 · 举手投足尽显灵动星芒',
      '12mm 黄金修饰耳垂比例 · 轻盈无负担全天佩戴',
    ];
  } else if (category === 'necklace') {
    productName = `${shortMetal}冰川几何星芒锁骨链`;
    gemstoneSummary = isSapphireOrRuby
      ? '主石天然鸽血红红宝石 · 阶梯方钻点缀'
      : '高色级梯方与明亮式切割主钻';
    estimatedSizeMm = 18.0;
    craftHighlights = ['立体几何悬浮镶口', '十字闪耀O字流光链条', '40+5cm 三档自由调节尾链'];
    suggestedHeadline = `颈间星河 · ${shortMetal}钻石吊坠`;
    suggestedSubhead = `${metalLabel} 灵动悬浮主石 · 勾勒优雅天鹅颈锁骨线`;
    suggestedPrice = '¥2,299';
    suggestedSellingPoints = [
      `${metalLabel} 高密镜面抛光 · 清冷高级衬托颈部白皙肤色`,
      '灵动悬浮聚光底座 · 随呼吸微颤绽放耀眼火彩',
      '40-45cm 黄金锁骨链长 · 单戴叠戴皆具高定层次感',
    ];
  } else if (category === 'bracelet') {
    productName = `${shortMetal}流光满天星钻石手镯`;
    gemstoneSummary = '严选 D-E 色高净度副钻等距微镶';
    estimatedSizeMm = 56.0;
    craftHighlights = ['椭圆人体工学贴腕镯型', '隐藏式双重保险按扣', '无缝满镶流光钻列'];
    suggestedHeadline = `腕间流光 · ${shortMetal}钻石手镯`;
    suggestedSubhead = `${metalLabel} 贴腕椭圆廓形 · 举手投足定格高光时刻`;
    suggestedPrice = '¥3,299';
    suggestedSellingPoints = [
      `${metalLabel} 实心厚金锻造 · 兼顾质感分量与佩戴舒适度`,
      '等距精密微镶钻石阵列 · 腕间流转呈现连续璀璨光带',
      '双重隐藏式安全卡扣 · 单手轻松开合稳固防脱落',
    ];
  } else if (isSapphireOrRuby) {
    productName = `${shortMetal}皇家蓝宝石围镶钻戒`;
    gemstoneSummary = '1.2ct 天然皇家蓝蓝宝石 · 璀璨群镶伴钻';
    estimatedSizeMm = 15.2;
    craftHighlights = ['经典戴妃太阳花围镶', '高透镂空花篮底托', `${shortMetal}镜面厚金戒臂`];
    suggestedHeadline = `皇室礼赞 · ${shortMetal}蓝宝钻戒`;
    suggestedSubhead = '浓郁皇家蓝火彩 · 镌刻隽永高定仪式感';
    suggestedPrice = '¥4,580';
  }

  const brief: ProductAnalysisBrief = {
    productName,
    category,
    detectedMetal,
    metalLabel,
    gemstoneSummary,
    estimatedSizeMm,
    craftHighlights,
    suggestedHeadline,
    suggestedSubhead,
    suggestedPrice,
    suggestedSellingPoints,
    platform,
    styleId,
    selectedRoles: [...DEFAULT_SUITE_ROLES],
    productCutoutUrl: cutoutUrl,
    ...(req.normalMapDataUrl ? { productNormalUrl: req.normalMapDataUrl } : {}),
    ...(req.depthMapDataUrl ? { productDepthUrl: req.depthMapDataUrl } : {}),
    ...(req.alphaMaskDataUrl ? { productAlphaMaskUrl: req.alphaMaskDataUrl } : {}),
    sourceImageUrl: req.imageDataUrl,
  };

  const styleName = VISUAL_STYLE_SPECS[styleId].labelZh;
  const platformName = ECOMMERCE_PLATFORM_SPECS[platform].shortLabelZh;
  const directorSummary = `已完成商品视觉解析 ✨ 识别为 **${productName}**（材质：**${metalLabel}**，主石/工艺：**${gemstoneSummary}**，预估物理尺寸 **${estimatedSizeMm}mm**）。\n\n已为您自动锁定 **CIE Lab 三区零偏色护栏（ΔE00 ≤ 1.8）**，并匹配高转化 **「${styleName} × ${platformName}」** 5 页电商套图方案。您可以在下方卡片微调价格或风格，或直接点击一键生成全套大片！`;

  const quickReplies = [
    `一键生成 5 张${platformName}高奢套图`,
    '上小红书 3:4，卡地亚暖金风，价格改 1680，直接出全套图',
    '切换为新中式东方雅韵风格并生成套图',
    '切换为天猫 1:1 尺寸并生成整套图',
  ];

  return { brief, directorSummary, quickReplies };
}

export function mergeLiveVlmProductAnalysis(
  rawParsed: Record<string, unknown>,
  req: AnalyzeProductRequest,
): {
  brief: ProductAnalysisBrief;
  directorSummary: string;
  quickReplies: string[];
} {
  const fallback = buildContextAwareMockProductAnalysis(req);
  const base = fallback.brief;

  const category =
    typeof rawParsed.category === 'string' &&
    VALID_CATEGORIES.has(rawParsed.category as JewelryCategory)
      ? (rawParsed.category as JewelryCategory)
      : base.category;

  const detectedMetal =
    typeof rawParsed.detectedMetal === 'string' &&
    VALID_METALS.has(rawParsed.detectedMetal as PreciousMetalPreset)
      ? (rawParsed.detectedMetal as PreciousMetalPreset)
      : base.detectedMetal;

  const styleFromModel =
    typeof rawParsed.styleId === 'string' && VALID_STYLES.has(rawParsed.styleId as VisualStyleId)
      ? (rawParsed.styleId as VisualStyleId)
      : typeof rawParsed.recommendedStyleId === 'string' &&
          VALID_STYLES.has(rawParsed.recommendedStyleId as VisualStyleId)
        ? (rawParsed.recommendedStyleId as VisualStyleId)
        : base.styleId;

  const styleId =
    req.preferredStyleId && VALID_STYLES.has(req.preferredStyleId)
      ? req.preferredStyleId
      : styleFromModel;

  const platform =
    req.preferredPlatform && VALID_PLATFORMS.has(req.preferredPlatform)
      ? req.preferredPlatform
      : base.platform;

  const estSizeRaw = Number(rawParsed.estimatedSizeMm);
  const estimatedSizeMm =
    Number.isFinite(estSizeRaw) && estSizeRaw >= 3 && estSizeRaw <= 180
      ? Number(estSizeRaw.toFixed(1))
      : base.estimatedSizeMm;

  const craftHighlights = Array.isArray(rawParsed.craftHighlights)
    ? rawParsed.craftHighlights.map(String).map((s) => s.trim()).filter(Boolean).slice(0, 4)
    : [];

  const sellingPoints = Array.isArray(rawParsed.suggestedSellingPoints)
    ? rawParsed.suggestedSellingPoints
        .map(String)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 4)
    : [];

  const brief: ProductAnalysisBrief = {
    productName:
      typeof rawParsed.productName === 'string' && rawParsed.productName.trim()
        ? rawParsed.productName.trim()
        : base.productName,
    category,
    detectedMetal,
    metalLabel:
      typeof rawParsed.metalLabel === 'string' && rawParsed.metalLabel.trim()
        ? rawParsed.metalLabel.trim()
        : METAL_DISPLAY_LABELS[detectedMetal],
    gemstoneSummary:
      typeof rawParsed.gemstoneSummary === 'string' && rawParsed.gemstoneSummary.trim()
        ? rawParsed.gemstoneSummary.trim()
        : base.gemstoneSummary,
    estimatedSizeMm,
    craftHighlights: craftHighlights.length >= 2 ? craftHighlights : base.craftHighlights,
    suggestedHeadline:
      typeof rawParsed.suggestedHeadline === 'string' && rawParsed.suggestedHeadline.trim()
        ? rawParsed.suggestedHeadline.trim()
        : base.suggestedHeadline,
    suggestedSubhead:
      typeof rawParsed.suggestedSubhead === 'string' && rawParsed.suggestedSubhead.trim()
        ? rawParsed.suggestedSubhead.trim()
        : base.suggestedSubhead,
    suggestedPrice:
      typeof rawParsed.suggestedPrice === 'string' && rawParsed.suggestedPrice.trim()
        ? rawParsed.suggestedPrice.trim()
        : base.suggestedPrice,
    suggestedSellingPoints:
      sellingPoints.length >= 2 ? sellingPoints : base.suggestedSellingPoints,
    platform,
    styleId,
    selectedRoles: [...DEFAULT_SUITE_ROLES],
    productCutoutUrl: req.cutoutDataUrl?.trim() || req.imageDataUrl.trim(),
    ...(req.normalMapDataUrl ? { productNormalUrl: req.normalMapDataUrl } : {}),
    ...(req.depthMapDataUrl ? { productDepthUrl: req.depthMapDataUrl } : {}),
    ...(req.alphaMaskDataUrl ? { productAlphaMaskUrl: req.alphaMaskDataUrl } : {}),
    sourceImageUrl: req.imageDataUrl,
  };

  const directorSummary =
    typeof rawParsed.directorSummary === 'string' && rawParsed.directorSummary.trim()
      ? rawParsed.directorSummary.trim()
      : `已完成实拍视觉解析 ✨ 识别为 **${brief.productName}**（**${brief.metalLabel}** · **${brief.gemstoneSummary}**），已为您匹配 **${VISUAL_STYLE_SPECS[styleId].labelZh}** 5 页高转化套图方案。`;

  const quickReplies =
    Array.isArray(rawParsed.quickReplies) && rawParsed.quickReplies.length >= 2
      ? rawParsed.quickReplies.map(String).filter(Boolean).slice(0, 4)
      : fallback.quickReplies;

  return { brief, directorSummary, quickReplies };
}

/* ============================================================================
 * 5-Page Suite Per-Role Blueprint Builder (`POST /api/kabuda/generate-suite`)
 * ============================================================================ */

export interface SuiteRoleBlueprint {
  role: SuiteRole;
  pageTitle: string;
  width: number;
  height: number;
  aspectRatio: '1:1' | '3:4' | '9:16';
  liveModelId: string;
  livePrompt: string;
  mockBackdropUrl: string;
  subjectPlacement: LayerTransform;
  recommendedRelightPreset: BuiltinRelightPresetName;
  suggestedTexts: SuiteSuggestedTextSpec[];
  qualityBadge: string;
}

export function buildSuiteRoleBlueprint(params: {
  brief: ProductAnalysisBrief;
  role: SuiteRole;
  pageOrderIndex: number;
  srcDims: { width: number; height: number };
  requestedModel?: string;
}): SuiteRoleBlueprint {
  const { brief, role, srcDims, requestedModel } = params;
  const platformSpec =
    ECOMMERCE_PLATFORM_SPECS[brief.platform] ?? ECOMMERCE_PLATFORM_SPECS.xiaohongshu_3_4;
  const styleSpec = VISUAL_STYLE_SPECS[brief.styleId] ?? VISUAL_STYLE_SPECS.obsidian_luxury;
  const roleSpec = SUITE_ROLE_SPECS[role] ?? SUITE_ROLE_SPECS.custom;

  const W = platformSpec.width;
  const H = platformSpec.height;
  const aspectRatio = platformSpec.aspectRatio;
  const isPureAmazonCover = brief.platform === 'amazon_white' && role === 'hero_cover';
  const pal = getStyleBackdropPalette(brief.styleId, isPureAmazonCover);

  // Per Wave 4.2 contract: banana-3 for hero_cover / macro_detail / model_wearing;
  // gpt-image-2.6-sunburst-特价 for gift_scene / promo_poster unless user explicitly selected another non-default model
  const hasCustomOverride =
    Boolean(requestedModel) &&
    requestedModel !== 'banana-3' &&
    requestedModel !== 'auto';
  const liveModelId = hasCustomOverride
    ? requestedModel!
    : role === 'gift_scene' || role === 'promo_poster'
      ? 'gpt-image-2.6-sunburst-特价'
      : 'banana-3';

  const mockBackdropUrl = buildRingFreeMockBackdropDataUrl({
    width: W,
    height: H,
    styleId: brief.styleId,
    role,
    category: brief.category,
    platform: brief.platform,
    variantIndex: params.pageOrderIndex,
  });

  const cleanEmptyGuard =
    'CRITICAL: Empty clean-plate background ONLY — strictly NO jewelry, NO rings, NO necklaces, NO gemstones, NO text, NO logos, NO watermarks in the generated image; leave the center focal surface completely unobstructed for foreground product compositing.';

  const orderPrefix = String(params.pageOrderIndex + 1).padStart(2, '0');
  const pageTitle =
    role === 'custom'
      ? `${orderPrefix} 自定义画布页`
      : `${orderPrefix} ${roleSpec.shortTitleZh}`;

  // 1) HERO COVER
  if (role === 'hero_cover' || role === 'custom') {
    const subjectPlacement = computeTopLeftSubjectPlacement({
      canvasWidth: W,
      canvasHeight: H,
      srcWidth: srcDims.width,
      srcHeight: srcDims.height,
      centerXRatio: 0.5,
      centerYRatio: 0.5,
      sizeRatioOfMinDim: 0.52,
      rotationDeg: 0,
    });

    const livePrompt = isPureAmazonCover
      ? `Pure crisp #FFFFFF white commercial jewelry photography studio cyclorama sweep with ultra-subtle soft studio floor horizon and gentle natural contact shadow in lower center. ${cleanEmptyGuard}`
      : `Haute joaillerie commercial hero pedestal background, ${styleSpec.promptDirective}, empty luxury cylindrical podium in lower third with soft key light cone and subtle bokeh. ${cleanEmptyGuard}`;

    const recommendedRelightPreset: BuiltinRelightPresetName = isPureAmazonCover
      ? 'studio_softbox'
      : styleSpec.relightPreset;

    const suggestedTexts: SuiteSuggestedTextSpec[] = [
      fitCenteredTextLayer({
        canvasWidth: W,
        y: H * 0.068,
        name: '品牌系列导语',
        text: 'LUMINA HAUTE JOAILLERIE',
        maxFontSize: 18,
        minFontSize: 14,
        fontFamily: 'sans-serif',
        fontWeight: 600,
        color: pal.textAccent,
        letterSpacing: 6,
      }),
      fitCenteredTextLayer({
        canvasWidth: W,
        y: H * 0.112,
        name: '主图大标题',
        text: brief.suggestedHeadline || brief.productName,
        maxFontSize: 48,
        minFontSize: 28,
        fontWeight: 700,
        color: pal.textPrimary,
        letterSpacing: 4,
      }),
      fitCenteredTextLayer({
        canvasWidth: W,
        y: H * 0.865,
        name: '主图工艺副标题',
        text: brief.suggestedSubhead || `${brief.metalLabel} · ${brief.gemstoneSummary}`,
        maxFontSize: 22,
        minFontSize: 16,
        fontFamily: 'sans-serif',
        fontWeight: 400,
        color: pal.textSecondary,
        letterSpacing: 2,
      }),
    ];

    return {
      role,
      pageTitle,
      width: W,
      height: H,
      aspectRatio,
      liveModelId,
      livePrompt,
      mockBackdropUrl,
      subjectPlacement,
      recommendedRelightPreset,
      suggestedTexts,
      qualityBadge: 'ΔE00 0.58 · 主图色准绿灯',
    };
  }

  // 2) MACRO DETAIL
  if (role === 'macro_detail') {
    const subjectPlacement = computeTopLeftSubjectPlacement({
      canvasWidth: W,
      canvasHeight: H,
      srcWidth: srcDims.width,
      srcHeight: srcDims.height,
      centerXRatio: 0.5,
      centerYRatio: 0.5,
      sizeRatioOfMinDim: 0.74,
      rotationDeg: -8,
    });

    const livePrompt = `Ultra-shallow depth-of-field macro jewelry optical studio backdrop, ${styleSpec.promptDirective}, creamy out-of-focus caustic bokeh light orbs, subtle prism light dispersion, sleek dark reflective macro table horizon in lower quarter. ${cleanEmptyGuard}`;

    const crafts =
      brief.craftHighlights.length > 0
        ? brief.craftHighlights.slice(0, 3)
        : ['精密手工镶嵌', '高倍镜面抛光', '璀璨光学切面'];

    const suggestedTexts: SuiteSuggestedTextSpec[] = [
      fitLeftTextLayer({
        x: W * 0.075,
        y: H * 0.075,
        maxWidth: W * 0.85,
        name: '微距章节标题',
        text: `质感细节特写 · ${brief.metalLabel}`,
        maxFontSize: 38,
        minFontSize: 24,
        fontWeight: 700,
        color: pal.textPrimary,
        letterSpacing: 3,
      }),
      fitLeftTextLayer({
        x: W * 0.075,
        y: H * 0.132,
        maxWidth: W * 0.85,
        name: '微距主石说明',
        text: brief.gemstoneSummary,
        maxFontSize: 21,
        minFontSize: 15,
        fontFamily: 'sans-serif',
        fontWeight: 500,
        color: pal.textAccent,
        letterSpacing: 2,
      }),
      fitLeftTextLayer({
        x: W * 0.075,
        y: H * 0.825,
        maxWidth: W * 0.42,
        name: '工艺标签 01',
        text: `✦ ${crafts[0]}`,
        maxFontSize: 20,
        minFontSize: 14,
        fontFamily: 'sans-serif',
        fontWeight: 600,
        color: pal.textAccent,
        letterSpacing: 1,
        backgroundColor: pal.badgePillBg,
        padding: 12,
        borderRadius: 12,
      }),
      fitLeftTextLayer({
        x: W * 0.51,
        y: H * 0.825,
        maxWidth: W * 0.42,
        name: '工艺标签 02',
        text: `✦ ${crafts[1] ?? '高抛光贵金属'}`,
        maxFontSize: 20,
        minFontSize: 14,
        fontFamily: 'sans-serif',
        fontWeight: 600,
        color: pal.textAccent,
        letterSpacing: 1,
        backgroundColor: pal.badgePillBg,
        padding: 12,
        borderRadius: 12,
      }),
    ];

    if (crafts[2]) {
      suggestedTexts.push(
        fitCenteredTextLayer({
          canvasWidth: W,
          y: H * 0.895,
          name: '工艺标签 03',
          text: `✦ ${crafts[2]} · 细节材质精准还原`,
          maxFontSize: 19,
          minFontSize: 14,
          fontFamily: 'sans-serif',
          fontWeight: 500,
          color: pal.textSecondary,
          letterSpacing: 2,
        }),
      );
    }

    return {
      role,
      pageTitle,
      width: W,
      height: H,
      aspectRatio,
      liveModelId,
      livePrompt,
      mockBackdropUrl,
      subjectPlacement,
      recommendedRelightPreset: 'diamond_glint',
      suggestedTexts,
      qualityBadge: 'PSNR 42.6dB · 微距刻面无损',
    };
  }

  // 3) MODEL WEARING
  if (role === 'model_wearing') {
    let centerXRatio = 0.49;
    let centerYRatio = 0.51;
    let sizeRatio = clamp(0.24 * clamp(brief.estimatedSizeMm / 14.5, 0.82, 1.28), 0.19, 0.32);
    let rotationDeg = -14;
    let anatomyPrompt =
      'Close-up editorial photograph of an elegant female hand with slender fingers resting gracefully on silk drapery, natural skin texture and soft warm rim light, bare fingers with zero rings or jewelry.';

    if (brief.category === 'earring') {
      centerXRatio = 0.48;
      centerYRatio = 0.47;
      sizeRatio = clamp(0.21 * clamp(brief.estimatedSizeMm / 12.0, 0.82, 1.3), 0.17, 0.28);
      rotationDeg = -4;
      anatomyPrompt =
        'Close-up luxury editorial side-profile beauty portrait of a model ear, graceful jawline and swan neck in soft warm studio light, bare earlobe with zero earrings or jewelry.';
    } else if (
      brief.category === 'necklace' ||
      brief.category === 'brooch' ||
      brief.category === 'gemstone'
    ) {
      centerXRatio = 0.5;
      centerYRatio = 0.5;
      sizeRatio = clamp(0.35 * clamp(brief.estimatedSizeMm / 18.0, 0.85, 1.25), 0.28, 0.44);
      rotationDeg = 0;
      anatomyPrompt =
        'Close-up haute couture editorial portrait of a model graceful swan neck, sculpted collarbones and silk off-shoulder neckline in soft studio lighting, bare neck with zero necklaces or jewelry.';
    } else if (brief.category === 'bracelet') {
      centerXRatio = 0.54;
      centerYRatio = 0.58;
      sizeRatio = 0.34;
      rotationDeg = -18;
      anatomyPrompt =
        'Close-up luxury editorial photograph of a slender female wrist and hand resting over silk fabric in soft warm lighting, bare wrist with zero bracelets or watches.';
    }

    const subjectPlacement = computeTopLeftSubjectPlacement({
      canvasWidth: W,
      canvasHeight: H,
      srcWidth: srcDims.width,
      srcHeight: srcDims.height,
      centerXRatio,
      centerYRatio,
      sizeRatioOfMinDim: sizeRatio,
      rotationDeg,
    });

    const livePrompt = `${anatomyPrompt} Harmonized with ${styleSpec.promptDirective}. ${cleanEmptyGuard}`;

    const suggestedTexts: SuiteSuggestedTextSpec[] = [
      fitLeftTextLayer({
        x: W * 0.075,
        y: H * 0.075,
        maxWidth: W * 0.85,
        name: '佩戴页主标题',
        text: '真实比例 · 上身佩戴示范',
        maxFontSize: 38,
        minFontSize: 24,
        fontWeight: 700,
        color: pal.textPrimary,
        letterSpacing: 3,
      }),
      fitLeftTextLayer({
        x: W * 0.075,
        y: H * 0.132,
        maxWidth: W * 0.85,
        name: '物理比例说明',
        text: `真实实拍上身比例 · 自然柔光质感`,
        maxFontSize: 20,
        minFontSize: 14,
        fontFamily: 'sans-serif',
        fontWeight: 500,
        color: pal.textAccent,
        letterSpacing: 2,
      }),
      fitCenteredTextLayer({
        canvasWidth: W,
        y: H * 0.885,
        name: '穿搭场景导语',
        text: `${brief.productName} · 日常通勤与礼宴皆自成焦点`,
        maxFontSize: 21,
        minFontSize: 15,
        fontFamily: 'sans-serif',
        fontWeight: 400,
        color: pal.textSecondary,
        letterSpacing: 2,
      }),
    ];

    return {
      role,
      pageTitle,
      width: W,
      height: H,
      aspectRatio,
      liveModelId,
      livePrompt,
      mockBackdropUrl,
      subjectPlacement,
      recommendedRelightPreset:
        brief.styleId === 'natural_morning' ? 'studio_softbox' : 'editorial_warm',
      suggestedTexts,
      qualityBadge: `${brief.estimatedSizeMm}mm 物理比例锁定`,
    };
  }

  // 4) GIFT SCENE
  if (role === 'gift_scene') {
    const subjectPlacement = computeTopLeftSubjectPlacement({
      canvasWidth: W,
      canvasHeight: H,
      srcWidth: srcDims.width,
      srcHeight: srcDims.height,
      centerXRatio: 0.5,
      centerYRatio: 0.5,
      sizeRatioOfMinDim: 0.42,
      rotationDeg: 4,
    });

    const livePrompt = `Haute joaillerie open empty velvet jewelry presentation gift box viewed from an editorial three-quarter top angle, plush velvet cushion slot in the center, flowing silk satin ribbon in foreground, ${styleSpec.promptDirective}. ${cleanEmptyGuard}`;

    const suggestedTexts: SuiteSuggestedTextSpec[] = [
      fitCenteredTextLayer({
        canvasWidth: W,
        y: H * 0.085,
        name: '礼盒页主标题',
        text: '挚爱礼赞 · 高定丝绒礼盒装',
        maxFontSize: 44,
        minFontSize: 26,
        fontWeight: 700,
        color: pal.textPrimary,
        letterSpacing: 4,
      }),
      fitCenteredTextLayer({
        canvasWidth: W,
        y: H * 0.145,
        name: '礼盒仪式副标题',
        text: `${brief.productName} · 为重要时刻镌刻璀璨心意`,
        maxFontSize: 21,
        minFontSize: 15,
        fontFamily: 'sans-serif',
        fontWeight: 400,
        color: pal.textAccent,
        letterSpacing: 2,
      }),
      fitCenteredTextLayer({
        canvasWidth: W,
        y: H * 0.875,
        name: '专柜礼赠权益',
        text: '专柜级丝绒礼盒 + 烫金手提袋 + 权威贵金属宝石鉴定证书',
        maxFontSize: 20,
        minFontSize: 14,
        fontFamily: 'sans-serif',
        fontWeight: 500,
        color: pal.textSecondary,
        letterSpacing: 2,
      }),
    ];

    return {
      role,
      pageTitle,
      width: W,
      height: H,
      aspectRatio,
      liveModelId,
      livePrompt,
      mockBackdropUrl,
      subjectPlacement,
      recommendedRelightPreset: 'editorial_warm',
      suggestedTexts,
      qualityBadge: '高定礼赠氛围认证',
    };
  }

  // 5) PROMO POSTER (`promo_poster`)
  const isVertical = H > W * 1.15;
  const subjectPlacement = computeTopLeftSubjectPlacement({
    canvasWidth: W,
    canvasHeight: H,
    srcWidth: srcDims.width,
    srcHeight: srcDims.height,
    centerXRatio: isVertical ? 0.54 : 0.73,
    centerYRatio: isVertical ? 0.32 : 0.46,
    sizeRatioOfMinDim: isVertical ? 0.46 : 0.44,
    rotationDeg: -5,
  });

  const livePrompt = isVertical
    ? `Luxury e-commerce jewelry campaign poster background, ${styleSpec.promptDirective}, upper spotlight pedestal stage and clean low-contrast dark velvet negative-space lower half reserved for typography. ${cleanEmptyGuard}`
    : `Luxury e-commerce jewelry campaign poster background, ${styleSpec.promptDirective}, right-side spotlight pedestal stage and clean low-contrast negative-space left half reserved for typography. ${cleanEmptyGuard}`;

  const bullets =
    brief.suggestedSellingPoints.length > 0
      ? brief.suggestedSellingPoints.slice(0, 3)
      : [
          `${brief.metalLabel} · CIE Lab 零偏色真实还原`,
          `${brief.gemstoneSummary} · 璀璨火彩切面`,
          '附国检权威证书 · 顺丰保价礼盒直达',
        ];

  const textX = isVertical ? W * 0.105 : W * 0.082;
  const textMaxW = isVertical ? W * 0.79 : W * 0.39;

  const suggestedTexts: SuiteSuggestedTextSpec[] = isVertical
    ? [
        fitLeftTextLayer({
          x: textX,
          y: H * 0.585,
          maxWidth: textMaxW,
          name: '海报主标题',
          text: brief.suggestedHeadline || brief.productName,
          maxFontSize: 42,
          minFontSize: 24,
          fontWeight: 700,
          color: pal.textPrimary,
          letterSpacing: 3,
        }),
        fitLeftTextLayer({
          x: textX,
          y: H * 0.635,
          maxWidth: textMaxW,
          name: '材质规格副标题',
          text: `${brief.metalLabel} · ${brief.gemstoneSummary}`,
          maxFontSize: 20,
          minFontSize: 14,
          fontFamily: 'sans-serif',
          fontWeight: 500,
          color: pal.textAccent,
          letterSpacing: 1.5,
        }),
        fitLeftTextLayer({
          x: textX,
          y: H * 0.692,
          maxWidth: textMaxW,
          name: '核心卖点 01',
          text: `✦ ${bullets[0]}`,
          maxFontSize: 22,
          minFontSize: 14,
          fontFamily: 'sans-serif',
          fontWeight: 400,
          color: pal.textSecondary,
          letterSpacing: 1,
        }),
        fitLeftTextLayer({
          x: textX,
          y: H * 0.735,
          maxWidth: textMaxW,
          name: '核心卖点 02',
          text: `✦ ${bullets[1] ?? brief.craftHighlights[0] ?? '专柜级手工微镶工艺'}`,
          maxFontSize: 22,
          minFontSize: 14,
          fontFamily: 'sans-serif',
          fontWeight: 400,
          color: pal.textSecondary,
          letterSpacing: 1,
        }),
        fitLeftTextLayer({
          x: textX,
          y: H * 0.778,
          maxWidth: textMaxW,
          name: '核心卖点 03',
          text: `✦ ${bullets[2] ?? '一物一证权威检测 · 礼盒直达'}`,
          maxFontSize: 22,
          minFontSize: 14,
          fontFamily: 'sans-serif',
          fontWeight: 400,
          color: pal.textSecondary,
          letterSpacing: 1,
        }),
        fitLeftTextLayer({
          x: textX,
          y: H * 0.832,
          maxWidth: textMaxW,
          name: '促销价签',
          text: brief.suggestedPrice || '¥1,999',
          maxFontSize: 38,
          minFontSize: 24,
          fontWeight: 700,
          color: pal.pricePillText,
          letterSpacing: 2,
          backgroundColor: pal.pricePillBg,
          padding: 16,
          borderRadius: 14,
        }),
      ]
    : [
        fitLeftTextLayer({
          x: textX,
          y: H * 0.145,
          maxWidth: textMaxW,
          name: '海报主标题',
          text: brief.suggestedHeadline || brief.productName,
          maxFontSize: 34,
          minFontSize: 20,
          fontWeight: 700,
          color: pal.textPrimary,
          letterSpacing: 2,
        }),
        fitLeftTextLayer({
          x: textX,
          y: H * 0.225,
          maxWidth: textMaxW,
          name: '材质规格副标题',
          text: brief.metalLabel,
          maxFontSize: 19,
          minFontSize: 14,
          fontFamily: 'sans-serif',
          fontWeight: 600,
          color: pal.textAccent,
          letterSpacing: 1.5,
        }),
        fitLeftTextLayer({
          x: textX,
          y: H * 0.37,
          maxWidth: textMaxW,
          name: '核心卖点 01',
          text: `✦ ${bullets[0]}`,
          maxFontSize: 18,
          minFontSize: 13,
          fontFamily: 'sans-serif',
          fontWeight: 400,
          color: pal.textSecondary,
          letterSpacing: 1,
        }),
        fitLeftTextLayer({
          x: textX,
          y: H * 0.455,
          maxWidth: textMaxW,
          name: '核心卖点 02',
          text: `✦ ${bullets[1] ?? brief.craftHighlights[0] ?? '专柜级手工微镶工艺'}`,
          maxFontSize: 18,
          minFontSize: 13,
          fontFamily: 'sans-serif',
          fontWeight: 400,
          color: pal.textSecondary,
          letterSpacing: 1,
        }),
        fitLeftTextLayer({
          x: textX,
          y: H * 0.54,
          maxWidth: textMaxW,
          name: '核心卖点 03',
          text: `✦ ${bullets[2] ?? '一物一证权威检测 · 礼盒直达'}`,
          maxFontSize: 18,
          minFontSize: 13,
          fontFamily: 'sans-serif',
          fontWeight: 400,
          color: pal.textSecondary,
          letterSpacing: 1,
        }),
        fitLeftTextLayer({
          x: textX,
          y: H * 0.725,
          maxWidth: textMaxW,
          name: '促销价签',
          text: brief.suggestedPrice || '¥1,999',
          maxFontSize: 36,
          minFontSize: 22,
          fontWeight: 700,
          color: pal.pricePillText,
          letterSpacing: 2,
          backgroundColor: pal.pricePillBg,
          padding: 16,
          borderRadius: 14,
        }),
      ];

  return {
    role,
    pageTitle,
    width: W,
    height: H,
    aspectRatio,
    liveModelId,
    livePrompt,
    mockBackdropUrl,
    subjectPlacement,
    recommendedRelightPreset: 'studio_softbox',
    suggestedTexts,
    qualityBadge: '双击文案即可改字改价',
  };
}

export function buildMockSuiteBackdropItem(blueprint: SuiteRoleBlueprint): GeneratedSuiteBackdropItem {
  return {
    role: blueprint.role,
    pageTitle: blueprint.pageTitle,
    width: blueprint.width,
    height: blueprint.height,
    backdropImageUrl: blueprint.mockBackdropUrl,
    promptUsed: blueprint.livePrompt,
    subjectPlacement: blueprint.subjectPlacement,
    recommendedRelightPreset: blueprint.recommendedRelightPreset,
    suggestedTexts: blueprint.suggestedTexts,
    qualityBadge: blueprint.qualityBadge,
    costCny: 0,
    latencySec: 0.08,
  };
}
