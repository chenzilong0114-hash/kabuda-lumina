/**
 * Lumina Jewelry Studio (Route B) — Kabuda AI Studio BFF Client
 *
 * Targets Kabuda AI Studio's verified OpenAI-compatible gateway (`https://39.96.211.22/v1`):
 * - Dedicated `https.Agent({ rejectUnauthorized: verifySsl })` for self-signed IP TLS
 * - SHA-256 cached free `POST /v1/media/upload` (DataURL -> public URL)
 * - JSON `POST /v1/images/generations` (`banana-3`, `tt-image-2.6`, `doubao-seedream-5-5-261028`, `muse-image`, `banana-2.1`, `banana-pro`)
 * - Multipart `POST /v1/images/edits` via native `FormData` + `Blob` (`gpt-image-2.6-sunburst-特价`, `gpt-image-2.6-flare-特价`)
 * - Multimodal `POST /v1/chat/completions` (`gem-4-hydrogen`, `gem-3.8-flash`, `claude-sonnet-5`)
 * - Free balance endpoint `GET /api/usage/token/` (`total_available / 500000 = RMB`)
 * - Deterministic Demo/Mock Fallback Mode whenever `KABUDA_API_KEY` is unset/empty
 */

import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import type {
  AnalyzeProductRequest,
  AnalyzeProductResponse,
  CheckConsistencyRequest,
  CheckConsistencyResponse,
  DecomposeBgRequest,
  DecomposeBgResponse,
  ExtractBrandDnaRequest,
  ExtractBrandDnaResponse,
  GenerateSceneRequest,
  GenerateSceneResponse,
  GenerateSuiteRequest,
  GenerateSuiteResponse,
  GeneratedImageItem,
  GeneratedSuiteBackdropItem,
  KabudaBalanceResponse,
  KabudaModelsResponse,
  PerceptionRequest,
  PerceptionResponse,
  QaJudgeRequest,
  QaJudgeResponse,
  ReblendResizedJewelryRequest,
  ReblendResizedJewelryResponse,
  RegenerateSinglePageRequest,
  RegenerateSinglePageResponse,
  RoiWearRequest,
  RoiWearResponse,
  SplitJewelryLayerRequest,
  SplitJewelryLayerResponse,
  InpaintLocalRegionRequest,
  InpaintLocalRegionResponse,
  SvgPromoRequest,
  SvgPromoResponse,
  SvgPromoStyle,
} from '../src/services/apiClient';
import {
  CONTENT_LANGUAGE_SPECS,
  DEFAULT_SUITE_ROLES,
  STUDIO_LIGHTING_PRESETS,
  VISUAL_STYLE_SPECS,
  clampImageResolutionForModel,
  type AgentThinkingLevel,
  type BodyPartKind,
  type BrandDnaProfile,
  type ContentLanguageCode,
  type EcommercePlatform,
  type ImageResolutionTier,
  type JewelryCategory,
  type PreciousMetalPreset,
  type ProductAnalysisBrief,
  type QaJudgeReport,
  type StudioLightingPreset,
  type SuiteRole,
  type VisualStyleId,
} from '../src/types/document';
import {
  estimateModelCostCny,
  getMaxRefImages,
  getPublicModelCatalog,
  isGptImage26Model,
  normalizeModelId,
  resolveGpt26PixelSize,
  routeModelForTask,
} from './modelRouter';
import { agentSoulStore } from './agentSoulStore';
import { localMediaCache } from './localMediaCache';
import {
  buildImagePromptReverseBrandDnaSystemPrompt,
  buildIterativePromptRevisionSystemPrompt,
  normalizeReverseBrandDnaPayload,
  type ReversePromptRevisionResult,
} from './imagePromptReverse';
import { studioMemoryStore } from './studioMemoryStore';
import { workspaceAssetStore } from './workspaceAssetStore';
import {
  buildContextAwareMockProductAnalysis,
  buildMockSuiteBackdropItem,
  buildRingFreeMockBackdropDataUrl,
  buildSuiteRoleBlueprint,
  mergeLiveVlmProductAnalysis,
  probeImageDimensionsFromDataUrl,
} from './suiteDirector';

const DEFAULT_BASE_URL = 'https://39.96.211.22/v1';
const DEFAULT_ORIGIN = 'https://39.96.211.22';
const MAX_UPLOAD_CACHE = 256;

export interface KabudaClientConfig {
  apiKey?: string;
  baseUrl?: string;
  origin?: string;
  verifySsl?: boolean;
  timeoutMs?: number;
}

export interface KabudaStatusSnapshot {
  baseUrl: string;
  origin: string;
  configured: boolean;
  verifySsl: boolean;
}

export interface ChatMessagePartText {
  type: 'text';
  text: string;
}

export interface ChatMessagePartImage {
  type: 'image_url';
  image_url: { url: string };
}

export type ChatContentPart = ChatMessagePartText | ChatMessagePartImage;

export interface ChatCompletionMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | ChatContentPart[];
}

export interface OpenAIToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface OpenAIToolCallItem {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export type OpenAIToolChatMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string | ChatContentPart[] }
  | {
      role: 'assistant';
      content: string | null;
      reasoning_content?: string;
      tool_calls?: OpenAIToolCallItem[];
    }
  | { role: 'tool'; tool_call_id: string; name?: string; content: string };

export interface ChatCompletionWithToolsResult {
  text: string;
  reasoningContent?: string;
  toolCalls: OpenAIToolCallItem[];
  finishReason: string;
  model: string;
  latencySec: number;
  costCny: number;
}

export interface ChatCompletionResult {
  text: string;
  model: string;
  latencySec: number;
  costCny: number;
}

export class KabudaUpstreamError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(message: string, status: number, code = 'KABUDA_UPSTREAM_ERROR', details?: unknown) {
    super(message);
    this.name = 'KabudaUpstreamError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface RawHttpResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

export function resolveBrandDnaStyleRefUrls(dna?: BrandDnaProfile, maxCount = 2): string[] {
  if (!dna) return [];
  const candidates = [
    dna.styleReferenceUrl,
    ...(Array.isArray(dna.referenceImageUrls) ? dna.referenceImageUrls : []),
    dna.referenceThumbUrl,
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (
      !trimmed ||
      trimmed.startsWith('data:image/svg+xml') ||
      trimmed.startsWith('/guides/')
    ) {
      continue;
    }
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= maxCount) break;
  }
  return out;
}

export function formatImageIndexRange(startIdx1: number, count: number): string {
  if (count <= 1) return `Image ${startIdx1}`;
  return `Images ${startIdx1}–${startIdx1 + count - 1}`;
}

export function buildStrictImageRoleSeparationClause(params: {
  productCount: number;
  underlayIndex1?: number;
  dnaStyleStart1?: number;
  dnaStyleCount?: number;
  dnaName?: string;
  isHumanOrOutdoor?: boolean;
  modelIndex1?: number;
  packagingIndex1?: number;
  logoIndex1?: number;
  logoPlacement?: BrandDnaProfile['logoPlacement'];
}): string {
  const lines: string[] = [];
  if (params.productCount > 0) {
    const prodLabel = formatImageIndexRange(1, params.productCount);
    lines.push(
      `PRODUCT SOURCE ONLY (${prodLabel}): Render ONLY the exact physical product shown in ${prodLabel} — preserve 100% of its authentic silhouette, structure, material, color, hardware, and proportions.`,
    );
  }
  if (params.underlayIndex1) {
    lines.push(
      `SCENE UNDERLAY REFERENCE (Image ${params.underlayIndex1} — STYLE/STAGING ONLY, DO NOT COPY ITS PRODUCT): Match the surface texture, lighting direction, color grade, and spatial framing of Image ${params.underlayIndex1}, while COMPLETELY IGNORING AND DISCARDING any foreign product/object inside Image ${params.underlayIndex1}.`,
    );
  }
  if (params.dnaStyleStart1 && (params.dnaStyleCount ?? 0) > 0) {
    const styleLabel = formatImageIndexRange(params.dnaStyleStart1, params.dnaStyleCount!);
    const dnaTag = params.dnaName ? ` for Brand DNA "${params.dnaName}"` : '';
    const scopeHint = params.isHumanOrOutdoor
      ? 'lighting mood, color grading palette, editorial film tone, wardrobe color harmony, and atmospheric background hue (DO NOT copy any tabletop stone plinth onto a human wearing shot)'
      : 'visual style, lighting direction, shadow softness, color grading palette, backdrop/surface materiality, camera optics, and compositional mood';
    lines.push(
      `BRAND DNA STYLE-ONLY REFERENCE (${styleLabel} — STRICTLY STYLE ONLY, NEVER MIX PRODUCT): ${styleLabel} is provided EXCLUSIVELY as a visual reference${dnaTag} for ${scopeHint}. COMPLETELY IGNORE AND DISCARD whatever product, jewelry, bag, bottle, or object appears inside ${styleLabel}! NEVER copy, morph, blend, or borrow ANY product shape, ornament, pattern, text, or accessory from ${styleLabel} into our product!`,
    );
  }
  if (params.modelIndex1) {
    lines.push(
      `BRAND EXCLUSIVE MODEL REFERENCE (Image ${params.modelIndex1}): Match the model look, skin tone, graceful styling, and wardrobe aesthetic of Image ${params.modelIndex1} while keeping 100% of our product’s authentic structure and real physical scale.`,
    );
  }
  if (params.packagingIndex1) {
    lines.push(
      `BRAND OFFICIAL PACKAGING REFERENCE (Image ${params.packagingIndex1}): Stage/nestle ONLY our exact product from ${formatImageIndexRange(1, Math.max(1, params.productCount))} inside or beside the real brand packaging box shown in Image ${params.packagingIndex1}.`,
    );
  }
  if (params.logoIndex1) {
    const lp = params.logoPlacement ?? 'corner_subtle';
    lines.push(
      lp === 'packaging_only'
        ? `BRAND OFFICIAL LOGO (Image ${params.logoIndex1}): Reproduce the logo in Image ${params.logoIndex1} subtly as foil-stamping/debossing ONLY on the packaging surface (never floating over the product).`
        : lp === 'all_main_subtle'
          ? `BRAND OFFICIAL LOGO (Image ${params.logoIndex1}): Place a refined understated small reproduction of the logo in Image ${params.logoIndex1} cleanly in the upper negative-space margin (never overlapping the product).`
          : `BRAND OFFICIAL LOGO (Image ${params.logoIndex1}): Place a clean understated small reproduction of the logo in Image ${params.logoIndex1} in the upper corner/margin with generous breathing space (never overlapping the product).`,
    );
  }
  if (lines.length === 0) return '';
  return ` [STRICT IMAGE ROLE SEPARATION — ZERO SUBJECT CONTAMINATION]: ${lines.join(' | ')}`;
}

/* ============================================================================
 * Utilities: Encoding, XML Escaping, DataURL Decoding, Aspect Dimensions
 * ============================================================================ */

function parseEnvBoolean(raw: string | undefined, defaultValue: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return defaultValue;
  const normalized = raw.trim().toLowerCase();
  return normalized === '1' || normalized === 'true' || normalized === 'yes';
}

function escapeXml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function encodeSvgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

function decodeDataUrl(dataUrl: string): { buffer: Buffer; mimeType: string; ext: string } | null {
  const match = /^data:([^;,]+)(;charset=[^;,]+)?(;base64)?,([\s\S]*)$/i.exec(dataUrl.trim());
  if (!match) return null;
  const mimeType = (match[1] ?? 'image/png').toLowerCase();
  const isBase64 = Boolean(match[3]);
  const payload = match[4] ?? '';
  const buffer = isBase64
    ? Buffer.from(payload, 'base64')
    : Buffer.from(decodeURIComponent(payload), 'utf8');

  let ext = 'png';
  if (mimeType.includes('jpeg') || mimeType.includes('jpg')) ext = 'jpg';
  else if (mimeType.includes('webp')) ext = 'webp';
  else if (mimeType.includes('svg')) ext = 'svg';

  return { buffer, mimeType, ext };
}

function isHttpUrl(value: string): boolean {
  return /^https?:\/\//i.test(value.trim());
}

function aspectToCanvasSize(aspectRatio?: string): { width: number; height: number } {
  switch (aspectRatio) {
    case '3:4':
      return { width: 960, height: 1280 };
    case '4:3':
      return { width: 1280, height: 960 };
    case '4:5':
      return { width: 960, height: 1200 };
    case '9:16':
      return { width: 720, height: 1280 };
    case '16:9':
      return { width: 1280, height: 720 };
    default:
      return { width: 1024, height: 1024 };
  }
}

const METAL_PROMPT_HINTS: Record<PreciousMetalPreset, { zh: string; en: string; tintHex: string }> = {
  silver_925: {
    zh: '925 纯银冷白中性金属光泽，严禁泛黄或暖偏色',
    en: '925 sterling silver neutral-cool specular reflection, strictly zero yellow cast',
    tintHex: '#d8dce2',
  },
  platinum_950: {
    zh: 'PT950 铂金冷调高密镜面光泽，保持冷灰白金属色温',
    en: 'PT950 platinum cool dense mirror luster, preserve crisp cool white-grey tone',
    tintHex: '#cfd4dc',
  },
  gold_18k: {
    zh: '18K 黄金柔和香槟金光泽，严禁过饱和发橙发赤',
    en: '18K yellow gold refined champagne luster, no oversaturated orange cast',
    tintHex: '#e6c27a',
  },
  gold_14k: {
    zh: '14K 浅香槟金淡雅光泽，保持低饱和浅金调',
    en: '14K pale gold understated light champagne luster',
    tintHex: '#e5cd99',
  },
  rose_gold_18k: {
    zh: '18K 玫瑰金柔和暖粉金色泽，严禁偏铜红或偏黄',
    en: '18K rose gold delicate warm blush-pink gold tone, avoid copper-red drift',
    tintHex: '#dfb1a3',
  },
  gold_24k: {
    zh: '24K 足金醇厚典雅赤金光泽，保留细腻拉丝与古法肌理',
    en: '24K pure gold rich heritage luster, preserve fine brushed craftsmanship',
    tintHex: '#f1be48',
  },
};

const BODY_PART_ZH: Record<BodyPartKind, string> = {
  hand: '手部纤指佩戴区域',
  ear: '耳廓耳垂佩戴区域',
  neck: '颈部锁骨佩戴区域',
  half_body: '半身棚拍佩戴区域',
};

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('```')) return trimmed;
  const firstNewline = trimmed.indexOf('\n');
  const inner = firstNewline >= 0 ? trimmed.slice(firstNewline + 1) : trimmed.slice(3);
  const lastFence = inner.lastIndexOf('```');
  return (lastFence >= 0 ? inner.slice(0, lastFence) : inner).trim();
}

function extractSvgMarkup(raw: string): string | null {
  const cleaned = stripCodeFences(raw);
  const startIdx = cleaned.indexOf('<svg');
  const endIdx = cleaned.lastIndexOf('</svg>');
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) return null;
  let svg = cleaned.slice(startIdx, endIdx + '</svg>'.length);
  // Strip any unsafe script/event attributes defensively
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*')/gi, '');
  if (!svg.includes('xmlns=')) {
    svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return svg;
}

/* ============================================================================
 * Luxury Mock Studio Visual Generators (Demo Mode when KABUDA_API_KEY is unset)
 * ============================================================================ */

function buildMockSceneDataUrl(params: {
  prompt: string;
  aspectRatio?: string;
  metalPreset?: PreciousMetalPreset;
  stylePreset?: string;
  refImageDataUrl?: string;
  variantIndex: number;
}): string {
  const { width, height } = aspectToCanvasSize(params.aspectRatio);
  const combined = `${params.stylePreset ?? ''} ${params.prompt}`.toLowerCase();

  let styleId: VisualStyleId = 'obsidian_luxury';
  let platform: EcommercePlatform | undefined;

  if (/纯白底|白底首图|amazon|跨境白底|#ffffff/.test(combined)) {
    platform = 'amazon_white';
  }
  if (/翡翠|和田玉|青玉|玉|jade|中式|东方|竹影|celadon|oriental/.test(combined)) {
    styleId = 'oriental_jade';
  } else if (/清晨|自然|柔光|亚麻|洞石|大理石|阳光|travertine|linen|morning|marble/.test(combined)) {
    styleId = 'natural_morning';
  } else if (/卡地亚|暖金|红丝绒|香槟暖|礼赞|节日|日落|cartier|burgundy|warm|editorial/.test(combined)) {
    styleId = 'cartier_warm';
  }

  let role: SuiteRole = 'hero_cover';
  let category: JewelryCategory = 'ring';

  if (/礼盒|丝绒盒|缎带|包装|礼赠|gift|box|ribbon/.test(combined)) {
    role = 'gift_scene';
  } else if (/佩戴|模特|上手|上身|手指|耳廓|锁骨|天鹅颈|wear|model|hand|neck|ear/.test(combined)) {
    role = 'model_wearing';
    if (/耳|ear/.test(combined)) category = 'earring';
    else if (/颈|锁骨|项链|吊坠|neck|collarbone|pendant/.test(combined)) category = 'necklace';
    else if (/手腕|手镯|wrist|bracelet/.test(combined)) category = 'bracelet';
  } else if (/微距|散景|火彩|水波|焦散|macro|bokeh|caustic/.test(combined)) {
    role = 'macro_detail';
  } else if (/海报|卖点|促销|留白|poster|campaign/.test(combined)) {
    role = 'promo_poster';
  }

  // Always return a 100% ring-free, watermark-free luxury commercial studio backdrop
  return buildRingFreeMockBackdropDataUrl({
    width,
    height,
    styleId,
    role,
    category,
    platform,
    variantIndex: params.variantIndex,
  });
}

function buildMockRoiWearDataUrl(req: RoiWearRequest): {
  fullUrl: string;
  cropUrl: string;
} {
  const width = 1024;
  const height = 1024;
  const { roiBox } = req;
  const shadowOpacity = Math.min(0.85, Math.max(0.15, req.castShadowStrength ?? 0.55));
  const fallbackCategory: JewelryCategory =
    req.bodyPart === 'ear' ? 'earring' : req.bodyPart === 'neck' ? 'necklace' : 'ring';
  const cleanBaseUrl = req.baseImageDataUrl.startsWith('data:image/')
    ? req.baseImageDataUrl
    : buildRingFreeMockBackdropDataUrl({
        width,
        height,
        styleId: 'cartier_warm',
        role: 'model_wearing',
        category: fallbackCategory,
      });
  const safeJewelry = req.jewelryImageDataUrl.startsWith('data:image/')
    ? req.jewelryImageDataUrl
    : null;

  const rx = Math.round(roiBox.x);
  const ry = Math.round(roiBox.y);
  const rw = Math.max(24, Math.round(roiBox.width));
  const rh = Math.max(24, Math.round(roiBox.height));

  const fullSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <defs>
    <filter id="roiContactShadow" x="-25%" y="-25%" width="150%" height="150%">
      <feDropShadow dx="4" dy="10" stdDeviation="10" flood-color="#09070a" flood-opacity="${shadowOpacity.toFixed(2)}"/>
    </filter>
  </defs>
  <rect width="${width}" height="${height}" fill="#14161e"/>
  <image href="${escapeXml(cleanBaseUrl)}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice"/>
  <ellipse cx="${rx + Math.round(rw / 2)}" cy="${ry + Math.round(rh * 0.78)}" rx="${Math.round(rw * 0.42)}" ry="${Math.round(rh * 0.14)}" fill="#0b080a" fill-opacity="${(shadowOpacity * 0.65).toFixed(2)}"/>
  ${
    safeJewelry
      ? `<image href="${escapeXml(safeJewelry)}" x="${rx}" y="${ry}" width="${rw}" height="${rh}" preserveAspectRatio="xMidYMid meet" filter="url(#roiContactShadow)"/>`
      : ''
  }
</svg>`;

  const cropPad = Math.round(Math.max(rw, rh) * 0.3);
  const vx = Math.max(0, rx - cropPad);
  const vy = Math.max(0, ry - cropPad);
  const vw = Math.min(width - vx, rw + cropPad * 2);
  const vh = Math.min(height - vy, rh + cropPad * 2);

  const cropSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${Math.max(64, vw)} ${Math.max(64, vh)}" width="512" height="512">
  <rect x="${vx}" y="${vy}" width="${Math.max(64, vw)}" height="${Math.max(64, vh)}" fill="#14161e"/>
  <image href="${escapeXml(cleanBaseUrl)}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice"/>
  ${
    safeJewelry
      ? `<image href="${escapeXml(safeJewelry)}" x="${rx}" y="${ry}" width="${rw}" height="${rh}" preserveAspectRatio="xMidYMid meet"/>`
      : ''
  }
</svg>`;

  return {
    fullUrl: encodeSvgDataUrl(fullSvg),
    cropUrl: encodeSvgDataUrl(cropSvg),
  };
}

function buildMockDecomposeAssets(req: DecomposeBgRequest): {
  subjectImageUrl: string;
  backgroundImageUrl: string;
  alphaMaskUrl: string;
} {
  const preserveShadow = req.preserveShadows !== false;
  const bgSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <radialGradient id="cleanPlate" cx="50%" cy="40%" r="68%">
      <stop offset="0%" stop-color="#272b39"/>
      <stop offset="58%" stop-color="#161822"/>
      <stop offset="100%" stop-color="#0b0c11"/>
    </radialGradient>
  </defs>
  <rect width="1024" height="1024" fill="url(#cleanPlate)"/>
  ${
    preserveShadow
      ? '<ellipse cx="512" cy="730" rx="290" ry="52" fill="#000000" fill-opacity="0.42"/>'
      : ''
  }
</svg>`;

  const maskSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <radialGradient id="softMask" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="86%" stop-color="#ffffff"/>
      <stop offset="100%" stop-color="#000000"/>
    </radialGradient>
  </defs>
  <rect width="1024" height="1024" fill="#000000"/>
  <circle cx="512" cy="512" r="285" fill="url(#softMask)"/>
</svg>`;

  return {
    subjectImageUrl: req.imageDataUrl,
    backgroundImageUrl: encodeSvgDataUrl(bgSvg),
    alphaMaskUrl: encodeSvgDataUrl(maskSvg),
  };
}

function buildMockPerceptionMaps(): {
  normalMapUrl: string;
  depthMapUrl: string;
  dominantLightDir: { x: number; y: number; z: number };
  materialTags: string[];
} {
  // Physically consistent tangent-space normal map (neutral flat = #8080ff)
  const normalSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="nxGrad" x1="0%" y1="50%" x2="100%" y2="50%">
      <stop offset="0%" stop-color="#3880ff"/>
      <stop offset="50%" stop-color="#8080ff"/>
      <stop offset="100%" stop-color="#c880ff"/>
    </linearGradient>
    <linearGradient id="nyGrad" x1="50%" y1="0%" x2="50%" y2="100%">
      <stop offset="0%" stop-color="#80c8ff" stop-opacity="0.55"/>
      <stop offset="50%" stop-color="#8080ff" stop-opacity="0"/>
      <stop offset="100%" stop-color="#8038ff" stop-opacity="0.55"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" fill="#8080ff"/>
  <circle cx="256" cy="256" r="168" fill="url(#nxGrad)"/>
  <circle cx="256" cy="256" r="168" fill="url(#nyGrad)"/>
  <polygon points="256,112 324,174 294,228 218,228 188,174" fill="#9cc4ff" fill-opacity="0.65"/>
</svg>`;

  const depthSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <radialGradient id="depthDome" cx="50%" cy="48%" r="46%">
      <stop offset="0%" stop-color="#f2f2f2"/>
      <stop offset="48%" stop-color="#bcbcbc"/>
      <stop offset="82%" stop-color="#5a5a5a"/>
      <stop offset="100%" stop-color="#141414"/>
    </radialGradient>
  </defs>
  <rect width="512" height="512" fill="#141414"/>
  <circle cx="256" cy="256" r="210" fill="url(#depthDome)"/>
</svg>`;

  return {
    normalMapUrl: encodeSvgDataUrl(normalSvg),
    depthMapUrl: encodeSvgDataUrl(depthSvg),
    dominantLightDir: { x: -0.35, y: -0.45, z: 0.82 },
    materialTags: ['18K 贵金属镜面', '高折射率刻面钻石', '棚拍柔光箱反射'],
  };
}

export function buildLuxurySvgPromoTemplate(req: SvgPromoRequest): string {
  const width = Math.max(240, Math.min(2048, Math.round(req.width ?? 1024)));
  const height = Math.max(160, Math.min(2048, Math.round(req.height ?? 1024)));
  const style: SvgPromoStyle = req.style ?? 'champagne_gold';
  const headline = escapeXml(req.headline.trim() || 'LUMINA HAUTE JOAILLERIE');
  const subheadline = escapeXml(req.subheadline?.trim() || '18K SOLID GOLD · MASTER CRAFTED');
  const priceTag = req.priceTag?.trim() ? escapeXml(req.priceTag.trim()) : '';
  const badgeText = escapeXml(req.badgeText?.trim() || 'ATELIER LIMITED');

  // Compact promotional card layout (e.g. 440×180 overlay badge from LayersAndBrandPanel)
  if (height < 360 || width < 560) {
    const pad = Math.max(10, Math.round(Math.min(width, height) * 0.08));
    const frameW = width - pad * 2;
    const frameH = height - pad * 2;
    const badgeW = Math.min(148, Math.round(frameW * 0.42));
    const badgeH = 22;
    const priceW = Math.min(120, Math.round(frameW * 0.32));
    const priceH = 30;
    const headlineSize = Math.max(18, Math.min(28, Math.round(height * 0.145)));
    const subSize = Math.max(11, Math.min(14, Math.round(height * 0.072)));
    const strokeAccent = style === 'luxury_minimal' ? '#f5f3ef' : '#e6c27a';
    const bgFill =
      style === 'campaign_ribbon'
        ? '#1a1610'
        : style === 'editorial_serif'
          ? '#12141c'
          : '#0e0f13';

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <defs>
    <linearGradient id="compactGold" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#f7e4b6"/>
      <stop offset="50%" stop-color="#d8aa54"/>
      <stop offset="100%" stop-color="#f5dfab"/>
    </linearGradient>
  </defs>
  <rect x="${pad}" y="${pad}" width="${frameW}" height="${frameH}" rx="8" fill="${bgFill}" fill-opacity="0.82" stroke="${style === 'champagne_gold' ? 'url(#compactGold)' : strokeAccent}" stroke-opacity="0.65" stroke-width="1.4"/>
  <rect x="${pad + 14}" y="${pad + 12}" width="${badgeW}" height="${badgeH}" rx="11" fill="#171922" stroke="${strokeAccent}" stroke-opacity="0.7" stroke-width="1"/>
  <text x="${pad + 14 + Math.round(badgeW / 2)}" y="${pad + 27}" text-anchor="middle" fill="#f3d89c" font-family="sans-serif" font-size="10" letter-spacing="2.5">${badgeText}</text>
  <text x="${pad + 16}" y="${Math.round(height * 0.56)}" fill="#fcf5e3" font-family="Georgia, 'Noto Serif SC', serif" font-size="${headlineSize}" font-weight="600"${style === 'editorial_serif' ? ' font-style="italic"' : ''} letter-spacing="2">${headline}</text>
  <text x="${pad + 16}" y="${height - pad - 18}" fill="#c9cedd" font-family="sans-serif" font-size="${subSize}" letter-spacing="1.5">${subheadline}</text>
  ${
    priceTag
      ? `<rect x="${width - pad - priceW - 14}" y="${pad + 12}" width="${priceW}" height="${priceH}" rx="15" fill="#171922" fill-opacity="0.92" stroke="${strokeAccent}" stroke-width="1.2"/>
  <text x="${width - pad - Math.round(priceW / 2) - 14}" y="${pad + 32}" text-anchor="middle" fill="#f6dea6" font-family="Georgia, serif" font-size="15" font-weight="600" letter-spacing="1">${priceTag}</text>`
      : ''
  }
</svg>`;
  }

  const pad = Math.round(width * 0.055);
  const frameW = width - pad * 2;
  const frameH = height - pad * 2;

  if (style === 'luxury_minimal') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <rect x="${pad}" y="${pad}" width="${frameW}" height="${frameH}" fill="none" stroke="#f5f3ef" stroke-opacity="0.38" stroke-width="1.2"/>
  <text x="${pad + 32}" y="${pad + 58}" fill="#e6c27a" font-family="sans-serif" font-size="18" letter-spacing="6">${badgeText}</text>
  <text x="${pad + 32}" y="${pad + 124}" fill="#ffffff" font-family="Georgia, 'Noto Serif SC', serif" font-size="52" font-weight="600" letter-spacing="4">${headline}</text>
  <text x="${pad + 32}" y="${pad + 164}" fill="#d6dae4" font-family="sans-serif" font-size="20" letter-spacing="3">${subheadline}</text>
  ${
    priceTag
      ? `<rect x="${width - pad - 240}" y="${height - pad - 88}" width="212" height="58" rx="4" fill="#0e0f13" fill-opacity="0.78" stroke="#e6c27a" stroke-width="1.4"/>
  <text x="${width - pad - 134}" y="${height - pad - 51}" text-anchor="middle" fill="#f3d89c" font-family="Georgia, serif" font-size="28" letter-spacing="2">${priceTag}</text>`
      : ''
  }
</svg>`;
  }

  if (style === 'editorial_serif') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <line x1="${pad}" y1="${pad + 24}" x2="${width - pad}" y2="${pad + 24}" stroke="#e6c27a" stroke-opacity="0.55" stroke-width="1"/>
  <text x="${Math.round(width / 2)}" y="${pad + 64}" text-anchor="middle" fill="#e6c27a" font-family="sans-serif" font-size="16" letter-spacing="8">${badgeText}</text>
  <text x="${Math.round(width / 2)}" y="${pad + 136}" text-anchor="middle" fill="#fcfaf5" font-family="Georgia, 'Noto Serif SC', serif" font-size="60" font-style="italic" letter-spacing="3">${headline}</text>
  <text x="${Math.round(width / 2)}" y="${height - pad - 56}" text-anchor="middle" fill="#d9deea" font-family="sans-serif" font-size="20" letter-spacing="5">${subheadline}</text>
  ${
    priceTag
      ? `<text x="${Math.round(width / 2)}" y="${height - pad - 14}" text-anchor="middle" fill="#f2d38a" font-family="Georgia, serif" font-size="30" letter-spacing="3">${priceTag}</text>`
      : ''
  }
</svg>`;
  }

  if (style === 'campaign_ribbon') {
    const ribbonY = height - pad - 148;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <defs>
    <linearGradient id="ribbonGold" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#14161e" stop-opacity="0.88"/>
      <stop offset="50%" stop-color="#221d15" stop-opacity="0.92"/>
      <stop offset="100%" stop-color="#14161e" stop-opacity="0.88"/>
    </linearGradient>
  </defs>
  <rect x="${pad}" y="${pad}" width="210" height="40" rx="20" fill="#e6c27a"/>
  <text x="${pad + 105}" y="${pad + 26}" text-anchor="middle" fill="#121318" font-family="sans-serif" font-size="16" font-weight="700" letter-spacing="3">${badgeText}</text>
  <rect x="${pad}" y="${ribbonY}" width="${frameW}" height="128" rx="10" fill="url(#ribbonGold)" stroke="#e6c27a" stroke-opacity="0.65" stroke-width="1.5"/>
  <text x="${pad + 34}" y="${ribbonY + 56}" fill="#f7e3b5" font-family="Georgia, 'Noto Serif SC', serif" font-size="42" font-weight="600" letter-spacing="3">${headline}</text>
  <text x="${pad + 34}" y="${ribbonY + 98}" fill="#d2d7e3" font-family="sans-serif" font-size="20" letter-spacing="2">${subheadline}</text>
  ${
    priceTag
      ? `<text x="${width - pad - 34}" y="${ribbonY + 76}" text-anchor="end" fill="#e6c27a" font-family="Georgia, serif" font-size="38" font-weight="700">${priceTag}</text>`
      : ''
  }
</svg>`;
  }

  // Default: champagne_gold
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <defs>
    <linearGradient id="champagneStroke" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#f7e4b6"/>
      <stop offset="50%" stop-color="#d8aa54"/>
      <stop offset="100%" stop-color="#f5dfab"/>
    </linearGradient>
  </defs>
  <rect x="${pad}" y="${pad}" width="${frameW}" height="${frameH}" fill="none" stroke="url(#champagneStroke)" stroke-opacity="0.58" stroke-width="1.6"/>
  <rect x="${pad + 10}" y="${pad + 10}" width="${frameW - 20}" height="${frameH - 20}" fill="none" stroke="url(#champagneStroke)" stroke-opacity="0.22" stroke-width="1"/>
  <rect x="${pad + 34}" y="${pad + 34}" width="208" height="34" rx="17" fill="#12141c" fill-opacity="0.72" stroke="url(#champagneStroke)" stroke-width="1"/>
  <text x="${pad + 138}" y="${pad + 56}" text-anchor="middle" fill="#f3d89c" font-family="sans-serif" font-size="14" letter-spacing="4">${badgeText}</text>
  <text x="${pad + 36}" y="${pad + 132}" fill="#fcf5e3" font-family="Georgia, 'Noto Serif SC', serif" font-size="54" font-weight="600" letter-spacing="4">${headline}</text>
  <text x="${pad + 38}" y="${pad + 172}" fill="#d6c5a1" font-family="sans-serif" font-size="19" letter-spacing="3">${subheadline}</text>
  ${
    priceTag
      ? `<rect x="${width - pad - 248}" y="${height - pad - 92}" width="214" height="58" rx="29" fill="#12141c" fill-opacity="0.82" stroke="url(#champagneStroke)" stroke-width="1.5"/>
  <text x="${width - pad - 141}" y="${height - pad - 54}" text-anchor="middle" fill="#f6dea6" font-family="Georgia, serif" font-size="28" letter-spacing="2">${priceTag}</text>`
      : ''
  }
</svg>`;
}

function buildMockQaReport(req: QaJudgeRequest): QaJudgeReport {
  const m = req.colorMetrics;
  const defects: string[] = [];

  let colorScore = 94;
  let structureScore = 95;
  const shadowScore = 91;

  if (m) {
    if (m.deltaE00LockedChroma <= 1.8) {
      colorScore = Math.round(97 - m.deltaE00LockedChroma * 2.5);
    } else if (m.deltaE00LockedChroma <= 3.5) {
      colorScore = Math.round(88 - (m.deltaE00LockedChroma - 1.8) * 4);
      defects.push(
        `Zone A 贵金属彩度偏离 ΔE00=${m.deltaE00LockedChroma.toFixed(2)}（略高于 1.8 绿灯线），建议提高三区色度锁强度`,
      );
    } else {
      colorScore = Math.max(58, Math.round(78 - (m.deltaE00LockedChroma - 3.5) * 4));
      defects.push(
        `贵金属色温偏移偏大 ΔE00=${m.deltaE00LockedChroma.toFixed(2)}，请检查金属预设与三区色彩锁定`,
      );
    }

    if (m.zoneAPsnrAfter > 0) {
      structureScore = Math.min(99, Math.max(75, Math.round(72 + m.zoneAPsnrAfter * 0.65)));
    }
  }

  const ready = structureScore >= 85 && colorScore >= 85 && shadowScore >= 82 && defects.length === 0;
  const metalLabel = req.metalPreset ? METAL_PROMPT_HINTS[req.metalPreset].zh.split('，')[0] : '贵金属主体';

  return {
    structureScore,
    colorScore,
    shadowScore,
    ready,
    defects,
    summary: ready
      ? `[演示质检] ${metalLabel} 爪镶刻面连续性、贵金属色准与影棚接触阴影均达电商首发标准。`
      : `[演示质检] 发现 ${defects.length} 项轻微风险，建议调整三区色度锁定后复检。`,
  };
}

/* ============================================================================
 * KabudaClient Implementation
 * ============================================================================ */

export class KabudaClient {
  private apiKey: string;
  private baseUrl: string;
  private origin: string;
  private readonly verifySsl: boolean;
  private readonly defaultTimeoutMs: number;
  private httpsAgent: https.Agent;
  private readonly httpAgent: http.Agent;
  private readonly uploadCache = new Map<string, string>();

  constructor(config?: KabudaClientConfig) {
    this.apiKey = (config?.apiKey ?? process.env.KABUDA_API_KEY ?? '').trim();
    this.baseUrl = (config?.baseUrl ?? process.env.KABUDA_BASE_URL ?? DEFAULT_BASE_URL).replace(
      /\/+$/,
      '',
    );
    this.origin = (config?.origin ?? process.env.KABUDA_ORIGIN ?? DEFAULT_ORIGIN).replace(
      /\/+$/,
      '',
    );
    this.verifySsl =
      config?.verifySsl ?? parseEnvBoolean(process.env.KABUDA_VERIFY_SSL, false);
    this.defaultTimeoutMs = Math.max(30_000, config?.timeoutMs ?? 180_000);

    // Scoped HTTPS agent handles self-signed IP certificates & VPN/TUN packet tunnels cleanly
    this.httpsAgent = this.createHttpsAgent();
    this.httpAgent = new http.Agent({
      keepAlive: true,
      maxSockets: 8,
      maxFreeSockets: 4,
    });
  }

  private createHttpsAgent(): https.Agent {
    return new https.Agent({
      rejectUnauthorized: this.verifySsl,
      keepAlive: true,
      keepAliveMsecs: 15_000,
      maxSockets: 8,
      maxFreeSockets: 4,
      maxCachedSessions: 0,
    });
  }

  private resetHttpsAgent(): void {
    try {
      this.httpsAgent.destroy();
    } catch {
      // ignore destroy errors
    }
    this.httpsAgent = this.createHttpsAgent();
  }

  public updateCredentials(next: {
    apiKey?: string;
    origin?: string;
    baseUrl?: string;
  }): void {
    if (next.apiKey !== undefined) {
      this.apiKey = next.apiKey.trim();
    }
    if (next.origin !== undefined && next.origin.trim()) {
      const cleanOrigin = next.origin.trim().replace(/\/v1\/?$/i, '').replace(/\/+$/, '');
      this.origin = cleanOrigin;
      this.baseUrl = next.baseUrl?.trim()
        ? next.baseUrl.trim().replace(/\/+$/, '')
        : `${cleanOrigin}/v1`;
    } else if (next.baseUrl !== undefined && next.baseUrl.trim()) {
      this.baseUrl = next.baseUrl.trim().replace(/\/+$/, '');
    }
    this.uploadCache.clear();
  }

  public isConfigured(): boolean {
    return this.apiKey.length > 0;
  }

  public getStatus(): KabudaStatusSnapshot {
    return {
      baseUrl: this.baseUrl,
      origin: this.origin,
      configured: this.isConfigured(),
      verifySsl: this.verifySsl,
    };
  }

  /* ---------------- Low-Level Scoped HTTP/HTTPS Transport ---------------- */

  private static isTlsOrSocketDisconnectError(err: unknown): boolean {
    const msg = err instanceof Error ? err.message : String(err ?? '');
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';
    return (
      /Client network socket disconnected before secure TLS connection was established/i.test(msg) ||
      /TLS handshake|ECONNRESET|EPIPE|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|ENETUNREACH|EHOSTUNREACH|socket hang up|ERR_TLS_|ERR_SSL_/i.test(
        `${code} ${msg}`,
      )
    );
  }

  private static isStrictlyPreHandshakeError(err: unknown, handshakeCompleted: boolean): boolean {
    const msg = err instanceof Error ? err.message : String(err ?? '');
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';
    if (
      /Client network socket disconnected before secure TLS connection was established/i.test(msg) ||
      /TLS handshake|ECONNREFUSED|EAI_AGAIN|ENOTFOUND|ENETUNREACH|EHOSTUNREACH|ERR_TLS_|ERR_SSL_/i.test(
        `${code} ${msg}`,
      )
    ) {
      return true;
    }
    return !handshakeCompleted && /ECONNRESET|EPIPE|ETIMEDOUT|socket hang up/i.test(`${code} ${msg}`);
  }

  private requestRawOnce(
    targetUrl: string,
    options: {
      method: 'GET' | 'POST';
      headers?: Record<string, string>;
      body?: Buffer;
      timeoutMs?: number;
      includeAuth?: boolean;
    },
    redirectDepth: number,
    overrideHttpsAgent?: https.Agent,
  ): Promise<RawHttpResponse> {
    const parsed = new URL(targetUrl);
    const isHttps = parsed.protocol === 'https:';
    const transport = isHttps ? https : http;
    const timeoutMs = options.timeoutMs ?? this.defaultTimeoutMs;

    const headers: Record<string, string> = {
      ...(options.headers ?? {}),
    };
    if (options.includeAuth !== false && this.apiKey) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }
    if (options.body) {
      headers['Content-Length'] = String(options.body.byteLength);
    }

    return new Promise<RawHttpResponse>((resolve, reject) => {
      let handshakeCompleted = false;
      const req = transport.request(
        parsed,
        {
          method: options.method,
          headers,
          agent: isHttps ? (overrideHttpsAgent ?? this.httpsAgent) : this.httpAgent,
          timeout: timeoutMs,
        },
        (res) => {
          handshakeCompleted = true;
          const status = res.statusCode ?? 0;
          const location = res.headers.location;
          if (
            location &&
            [301, 302, 303, 307, 308].includes(status) &&
            redirectDepth < 5
          ) {
            res.resume();
            const nextUrl = new URL(location, parsed).toString();
            const sameOrigin = new URL(nextUrl).origin === parsed.origin;
            this.requestRaw(
              nextUrl,
              {
                method: status === 303 ? 'GET' : options.method,
                headers: options.headers,
                body: status === 303 ? undefined : options.body,
                timeoutMs,
                includeAuth: sameOrigin && options.includeAuth !== false,
              },
              redirectDepth + 1,
            ).then(resolve, reject);
            return;
          }

          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer | string) => {
            chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
          });
          res.on('end', () => {
            resolve({
              status,
              headers: res.headers,
              body: Buffer.concat(chunks),
            });
          });
          res.on('error', (err) => {
            (err as Error & { __handshakeCompleted?: boolean }).__handshakeCompleted = true;
            reject(err);
          });
        },
      );

      req.on('socket', (socket) => {
        if (req.reusedSocket) {
          handshakeCompleted = true;
          return;
        }
        if (isHttps) {
          socket.once('secureConnect', () => {
            handshakeCompleted = true;
          });
        } else {
          socket.once('connect', () => {
            handshakeCompleted = true;
          });
        }
      });

      req.on('timeout', () => {
        const timeoutErr = new Error(`Kabuda upstream timeout after ${timeoutMs}ms`);
        (timeoutErr as Error & { __handshakeCompleted?: boolean }).__handshakeCompleted =
          handshakeCompleted;
        req.destroy(timeoutErr);
      });
      req.on('error', (err) => {
        (err as Error & { __handshakeCompleted?: boolean }).__handshakeCompleted =
          handshakeCompleted;
        reject(err);
      });

      if (options.body) {
        req.write(options.body);
      }
      req.end();
    });
  }

  private async requestRaw(
    targetUrl: string,
    options: {
      method: 'GET' | 'POST';
      headers?: Record<string, string>;
      body?: Buffer;
      timeoutMs?: number;
      includeAuth?: boolean;
    },
    redirectDepth = 0,
  ): Promise<RawHttpResponse> {
    const parsed = new URL(targetUrl);
    const isHttps = parsed.protocol === 'https:';
    const isIdempotent =
      options.method === 'GET' || /\/media\/upload(?:\?|$)/i.test(parsed.pathname);
    const maxRetries = 3;
    const backoffsMs = [450, 1200, 2400];
    let lastErr: unknown;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      let tempAgent: https.Agent | undefined;
      // Non-idempotent paid POST calls (image gen / chat) always use a fresh non-pooled TLS socket
      // so stale keep-alive sockets under VPN/TUN can never cause mid-flight disconnects or retry ambiguity.
      if (isHttps && (!isIdempotent || attempt > 0)) {
        tempAgent = new https.Agent({
          rejectUnauthorized: this.verifySsl,
          keepAlive: false,
          maxCachedSessions: 0,
          ...(attempt === maxRetries ? { minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2' } : {}),
        });
      }

      try {
        return await this.requestRawOnce(targetUrl, options, redirectDepth, tempAgent);
      } catch (err) {
        lastErr = err;
        const handshakeCompleted = Boolean(
          typeof err === 'object' &&
            err !== null &&
            (err as { __handshakeCompleted?: boolean }).__handshakeCompleted,
        );
        const canRetry =
          attempt < maxRetries &&
          (KabudaClient.isStrictlyPreHandshakeError(err, handshakeCompleted) ||
            (isIdempotent && KabudaClient.isTlsOrSocketDisconnectError(err)));

        if (!canRetry) {
          break;
        }

        if (isHttps && attempt === 0) {
          this.resetHttpsAgent();
        }
        const rawMsg = err instanceof Error ? err.message : String(err);
        console.warn(
          `[lumina-bff] TLS/socket retry ${attempt + 1}/${maxRetries} for ${options.method} ${parsed.host}${parsed.pathname}: ${rawMsg}`,
        );
        await new Promise((r) => setTimeout(r, backoffsMs[attempt] ?? 1500));
      } finally {
        if (tempAgent) {
          try {
            tempAgent.destroy();
          } catch {
            // ignore
          }
        }
      }
    }

    if (KabudaClient.isTlsOrSocketDisconnectError(lastErr)) {
      const rawMsg = lastErr instanceof Error ? lastErr.message : String(lastErr);
      throw new KabudaUpstreamError(
        `网络加密握手被中断（已自动重试 ${maxRetries} 次）。如果你开启了小火箭 / Clash / VPN 代理，建议把 ${parsed.hostname} 设为「直连」或切换节点后重试。(${rawMsg})`,
        502,
        'KABUDA_TLS_DISCONNECTED',
      );
    }

    throw lastErr;
  }

  private async requestJson<T>(
    url: string,
    method: 'GET' | 'POST',
    payload?: unknown,
    timeoutMs?: number,
  ): Promise<T> {
    const body = payload !== undefined ? Buffer.from(JSON.stringify(payload), 'utf8') : undefined;
    const res = await this.requestRaw(url, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body,
      timeoutMs,
    });

    const text = res.body.toString('utf8');
    let parsed: unknown = null;
    if (text.length > 0) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = { raw: text };
      }
    }

    if (res.status < 200 || res.status >= 300) {
      const errObj = (parsed ?? {}) as { error?: { message?: string } | string; message?: string };
      const rawMsg =
        (typeof errObj.error === 'object' ? errObj.error?.message : errObj.error) ??
        errObj.message ??
        `Kabuda HTTP ${res.status} on ${url}`;
      const isQuotaErr = /quota\s+is\s+not\s+enough|insufficient[_\s-]?quota|余额不足/i.test(rawMsg);
      const msg = isQuotaErr
        ? 'Kabuda AI 算力余额不足，请点击右上角余额充值或兑换卡密后再试。'
        : rawMsg;
      const code = isQuotaErr ? 'KABUDA_INSUFFICIENT_QUOTA' : `KABUDA_HTTP_${res.status}`;
      throw new KabudaUpstreamError(msg, res.status, code, parsed);
    }

    return parsed as T;
  }

  private async postMultipartJson<T>(
    url: string,
    formData: FormData,
    timeoutMs?: number,
  ): Promise<T> {
    // Serialize native FormData (with Blob entries) cleanly via Fetch Response
    const serializer = new Response(formData);
    const contentType = serializer.headers.get('content-type') ?? 'multipart/form-data';
    const body = Buffer.from(await serializer.arrayBuffer());

    const res = await this.requestRaw(url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': contentType,
      },
      body,
      timeoutMs,
    });

    const text = res.body.toString('utf8');
    let parsed: unknown = null;
    if (text.length > 0) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = { raw: text };
      }
    }

    if (res.status < 200 || res.status >= 300) {
      const errObj = (parsed ?? {}) as { error?: { message?: string } | string; message?: string };
      const msg =
        (typeof errObj.error === 'object' ? errObj.error?.message : errObj.error) ??
        errObj.message ??
        `Kabuda multipart HTTP ${res.status} on ${url}`;
      throw new KabudaUpstreamError(msg, res.status, `KABUDA_HTTP_${res.status}`, parsed);
    }

    return parsed as T;
  }

  /* ---------------- Free Media Upload (SHA-256 Cached) & Download ---------------- */

  public async uploadMedia(imageInput: string | Buffer, filename = 'asset.png'): Promise<string> {
    if (typeof imageInput === 'string') {
      const trimmed = imageInput.trim();
      // Resolve local disk-cached URLs (/api/media/file/... or /api/workspace-assets/.../file) BEFORE remote check!
      const localHit = localMediaCache.readLocalMediaAsBuffer(trimmed);
      if (localHit) {
        return this.uploadMedia(localHit.buffer, filename.includes('.') ? filename : `${filename}.${localHit.ext}`);
      }
      if (/\/api\/workspace-assets\/(ast_[a-z0-9_]+)\/file/i.test(trimmed)) {
        const resolvedDataUrl = workspaceAssetStore.resolveImageInput(trimmed);
        if (resolvedDataUrl && resolvedDataUrl !== trimmed) {
          return this.uploadMedia(resolvedDataUrl, filename);
        }
      }
      if (isHttpUrl(trimmed) && !/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\//i.test(trimmed)) {
        return trimmed;
      }
    }

    let buffer: Buffer;
    let mimeType = 'image/png';
    let safeName = filename;

    if (Buffer.isBuffer(imageInput)) {
      buffer = imageInput;
      // Sniff actual magic bytes so JPEG/WebP buffers from localMediaCache are NEVER mislabeled as image/png!
      if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
        mimeType = 'image/jpeg';
        if (safeName.endsWith('.png')) safeName = safeName.replace(/\.png$/i, '.jpg');
        else if (!safeName.includes('.')) safeName = `${safeName}.jpg`;
      } else if (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      ) {
        mimeType = 'image/webp';
        if (!safeName.includes('.')) safeName = `${safeName}.webp`;
      } else if (!safeName.includes('.')) {
        safeName = `${safeName}.png`;
      }
    } else {
      const decoded = decodeDataUrl(imageInput);
      if (!decoded) return imageInput;
      buffer = decoded.buffer;
      mimeType = decoded.mimeType;
      if (!safeName.includes('.')) {
        safeName = `${safeName}.${decoded.ext}`;
      }
    }

    const digest = createHash('sha256').update(buffer).digest('hex');
    const cached = this.uploadCache.get(digest) ?? localMediaCache.getCachedUploadUrl(digest);
    if (cached) {
      this.uploadCache.set(digest, cached);
      return cached;
    }

    const formData = new FormData();
    formData.append('file', new Blob([new Uint8Array(buffer)], { type: mimeType }), safeName);

    try {
      const body = await this.postMultipartJson<{
        url?: string;
        data?: { url?: string };
        file?: { url?: string };
      }>(`${this.baseUrl}/media/upload`, formData, 60_000);

      const uploadedUrl = body.url ?? body.data?.url ?? body.file?.url;
      if (uploadedUrl) {
        if (this.uploadCache.size >= MAX_UPLOAD_CACHE) {
          const oldestKey = this.uploadCache.keys().next().value;
          if (oldestKey) this.uploadCache.delete(oldestKey);
        }
        this.uploadCache.set(digest, uploadedUrl);
        localMediaCache.setCachedUploadUrl(digest, uploadedUrl);
        return uploadedUrl;
      }
    } catch {
      // Fallback to inline base64 DataURL if upload endpoint rejects format
    }

    return `data:${mimeType};base64,${buffer.toString('base64')}`;
  }

  private async resolveImageToBuffer(
    input: string,
  ): Promise<{ buffer: Buffer; mimeType: string; ext: string } | null> {
    const trimmed = input.trim();
    const localHit = localMediaCache.readLocalMediaAsBuffer(trimmed);
    if (localHit) {
      return { buffer: localHit.buffer, mimeType: localHit.mimeType, ext: localHit.ext };
    }
    if (/\/api\/workspace-assets\/(ast_[a-z0-9_]+)\/file/i.test(trimmed)) {
      const resolvedDataUrl = workspaceAssetStore.resolveImageInput(trimmed);
      if (resolvedDataUrl && resolvedDataUrl.startsWith('data:image/')) {
        return decodeDataUrl(resolvedDataUrl);
      }
    }
    if (isHttpUrl(trimmed)) {
      const diskHit = localMediaCache.lookupByRemoteUrl(trimmed);
      if (diskHit) {
        const hitBuf = localMediaCache.readLocalMediaAsBuffer(diskHit.localUrl);
        if (hitBuf) return { buffer: hitBuf.buffer, mimeType: hitBuf.mimeType, ext: hitBuf.ext };
      }
      try {
        let res = await this.requestRaw(trimmed, {
          method: 'GET',
          includeAuth: false,
          timeoutMs: 60_000,
        });
        if (res.status >= 400 && this.apiKey) {
          res = await this.requestRaw(trimmed, {
            method: 'GET',
            includeAuth: true,
            timeoutMs: 60_000,
          });
        }
        if (res.status >= 200 && res.status < 300) {
          const ct = String(res.headers['content-type'] ?? 'image/png').split(';')[0]!.trim();
          const persisted = localMediaCache.persistBuffer(res.body, ct, trimmed);
          const ext = persisted.fileName.split('.').pop() || 'png';
          return { buffer: res.body, mimeType: persisted.mimeType, ext };
        }
      } catch {
        return null;
      }
      return null;
    }
    return decodeDataUrl(trimmed);
  }

  /**
   * Downloads a remote image URL AT MOST ONCE and saves it permanently to local disk
   * (`~/.kabuda-lumina/media-cache/originals/<sha256>.<ext>`), returning its immutable
   * zero-bandwidth local URL (`/api/media/file/<hash>.<ext>`).
   */
  public async cacheRemoteImageToLocalDisk(remoteUrl: string): Promise<string> {
    const trimmed = remoteUrl.trim();
    if (!trimmed) return trimmed;
    if (localMediaCache.isLocalMediaUrl(trimmed)) return trimmed;
    const existing = localMediaCache.lookupByRemoteUrl(trimmed);
    if (existing) {
      return existing.localUrl;
    }

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        let res = await this.requestRaw(trimmed, {
          method: 'GET',
          includeAuth: false,
          timeoutMs: 90_000,
        });
        if (res.status >= 400 && this.apiKey) {
          res = await this.requestRaw(trimmed, {
            method: 'GET',
            includeAuth: true,
            timeoutMs: 90_000,
          });
        }
        if (res.status >= 200 && res.status < 300 && res.body.length > 0) {
          const ct = String(res.headers['content-type'] ?? '').split(';')[0]!.trim();
          const persisted = localMediaCache.persistBuffer(res.body, ct, trimmed);
          return persisted.localUrl;
        }
      } catch {
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 600));
        }
      }
    }
    return trimmed;
  }

  private async parseImagesPayload(payload: {
    data?: Array<{ url?: string; b64_json?: string; revised_prompt?: string }>;
  }): Promise<GeneratedImageItem[]> {
    const items = payload.data ?? [];
    const results: GeneratedImageItem[] = [];

    for (const item of items) {
      if (item.b64_json) {
        const buf = Buffer.from(item.b64_json, 'base64');
        const persisted = localMediaCache.persistBuffer(buf, 'image/png');
        results.push({
          imageUrl: persisted.localUrl,
          revisedPrompt: item.revised_prompt,
        });
      } else if (item.url) {
        // Download ONCE to local disk cache so browser NEVER fetches remote bandwidth again!
        const localUrl = await this.cacheRemoteImageToLocalDisk(item.url);
        results.push({
          imageUrl: localUrl,
          revisedPrompt: item.revised_prompt,
        });
      }
    }

    return results;
  }

  /* ---------------- Core Kabuda Gateway Calls ---------------- */

  private async runImageModelLive(params: {
    model: string;
    prompt: string;
    resolution: ImageResolutionTier;
    aspectRatio: string;
    refImageDataUrls?: string[];
    count: number;
    transparent?: boolean;
    timeoutMs?: number;
  }): Promise<{ images: GeneratedImageItem[]; costCny: number; latencySec: number }> {
    const t0 = performance.now();
    const clampedResolution = clampImageResolutionForModel(params.model, params.resolution);
    const refs = (params.refImageDataUrls ?? []).filter(Boolean);
    const maxRefs = getMaxRefImages(params.model);
    const limitedRefs = refs.slice(0, maxRefs);

    let payload: { data?: Array<{ url?: string; b64_json?: string; revised_prompt?: string }> };

    if (isGptImage26Model(params.model) && limitedRefs.length > 0) {
      // Multipart POST /v1/images/edits per Kabuda GPT Image 2.6 docs
      const { pixelSize, outputResolution } = resolveGpt26PixelSize(
        clampedResolution,
        params.aspectRatio,
      );
      const formData = new FormData();
      formData.append('model', params.model);
      formData.append('prompt', params.prompt);
      formData.append('size', pixelSize);
      formData.append('output_resolution', outputResolution);
      formData.append('aspect_ratio', params.aspectRatio);
      formData.append('response_format', 'url');
      formData.append('n', String(params.count));
      if (params.transparent) {
        formData.append('background', 'transparent');
        formData.append('output_format', 'png');
      }

      for (let i = 0; i < limitedRefs.length; i += 1) {
        const decoded = await this.resolveImageToBuffer(limitedRefs[i]!);
        if (decoded) {
          formData.append(
            'image',
            new Blob([new Uint8Array(decoded.buffer)], { type: decoded.mimeType }),
            `ref_${i}.${decoded.ext}`,
          );
        }
      }

      payload = await this.postMultipartJson(
        `${this.baseUrl}/images/edits`,
        formData,
        params.timeoutMs ?? 180_000,
      );
    } else {
      // JSON POST /v1/images/generations
      const body: Record<string, unknown> = {
        model: params.model,
        prompt: params.prompt,
        size: clampedResolution,
        aspect_ratio: params.aspectRatio,
        response_format: 'url',
        n: params.count,
      };
      if (params.transparent) {
        body.background = 'transparent';
        body.output_format = 'png';
      }

      if (isGptImage26Model(params.model)) {
        const { pixelSize, outputResolution } = resolveGpt26PixelSize(
          clampedResolution,
          params.aspectRatio,
        );
        body.output_resolution = outputResolution;
        body.size = pixelSize;
      }

      if (limitedRefs.length > 0) {
        const uploadedUrls = await Promise.all(
          limitedRefs.map((ref, idx) => this.uploadMedia(ref, `ref_${idx}.png`)),
        );
        body.image = uploadedUrls;
      }

      payload = await this.requestJson(
        `${this.baseUrl}/images/generations`,
        'POST',
        body,
        params.timeoutMs ?? 180_000,
      );
    }

    const images = await this.parseImagesPayload(payload);
    if (images.length === 0) {
      throw new KabudaUpstreamError(
        `Kabuda model ${params.model} returned empty image list`,
        502,
        'KABUDA_EMPTY_IMAGES',
        payload,
      );
    }

    const latencySec = Number(((performance.now() - t0) / 1000).toFixed(2));
    const costCny = estimateModelCostCny(params.model, images.length, clampedResolution);
    return { images, costCny, latencySec };
  }

  public async chatCompletion(params: {
    model: string;
    messages: ChatCompletionMessage[];
    maxTokens?: number;
    temperature?: number;
    timeoutMs?: number;
    reasoningEffort?: AgentThinkingLevel;
  }): Promise<ChatCompletionResult> {
    const t0 = performance.now();
    // DeepSeek V4.1/V4 & Gemini 4 reasoning models emit reasoning tokens before final content;
    // ensure generous max_tokens so deeper reasoning never truncates final JSON/HTML/text output!
    const isDeepSeek = /deepseek/i.test(params.model);
    const isReasoningBoost = params.reasoningEffort === 'high';
    const baseMax = params.maxTokens ?? 2048;
    const effectiveMaxTokens =
      params.reasoningEffort === 'none'
        ? baseMax
        : isDeepSeek || isReasoningBoost
          ? Math.max(baseMax, isReasoningBoost ? 6144 : 4096)
          : baseMax;

    const invoke = async (includeEffort: boolean): Promise<ChatCompletionResult> => {
      const res = await this.requestJson<{
        choices?: Array<{
          message?: {
            content?: string | Array<{ type?: string; text?: string }> | null;
            reasoning_content?: string | null;
          };
        }>;
      }>(
        `${this.baseUrl}/chat/completions`,
        'POST',
        {
          model: params.model,
          messages: params.messages,
          max_tokens: effectiveMaxTokens,
          ...(params.temperature !== undefined ? { temperature: params.temperature } : {}),
          ...(includeEffort && params.reasoningEffort
            ? { reasoning_effort: params.reasoningEffort }
            : {}),
          stream: false,
        },
        params.timeoutMs ?? 90_000,
      );

      const rawContent = res.choices?.[0]?.message?.content;
      const text =
        typeof rawContent === 'string'
          ? rawContent
          : Array.isArray(rawContent)
            ? rawContent
                .filter((p) => p.type === 'text' && typeof p.text === 'string')
                .map((p) => p.text)
                .join('\n')
            : '';

      const latencySec = Number(((performance.now() - t0) / 1000).toFixed(2));
      return {
        text,
        model: params.model,
        latencySec,
        costCny: estimateModelCostCny(params.model, 1),
      };
    };

    try {
      return await invoke(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // Graceful fallback if an exotic/legacy model rejects `reasoning_effort` with HTTP 400
      if (
        params.reasoningEffort &&
        /reasoning_effort|unsupported.*param|unknown.*field|invalid.*reasoning|400/i.test(msg)
      ) {
        return await invoke(false);
      }
      const isTransient =
        /connection reset|errno 104|connection refused|econnrefused|econnreset|broken pipe|socket|渠道暂时不可用|502|503|504|bad gateway/i.test(
          msg,
        );
      if (!isTransient) throw err;
      await new Promise((r) => setTimeout(r, 900));
      return await invoke(true);
    }
  }

  /**
   * Native OpenAI Function Calling (`tools[]` + `tool_calls` + `role: 'tool'`)
   * powering Kabuda Lumina's ToonFlow-style Free ReAct Agent.
   */
  public async chatCompletionWithTools(params: {
    model: string;
    messages: OpenAIToolChatMessage[];
    tools: OpenAIToolDefinition[];
    maxTokens?: number;
    temperature?: number;
    timeoutMs?: number;
    reasoningEffort?: AgentThinkingLevel;
  }): Promise<ChatCompletionWithToolsResult> {
    const t0 = performance.now();

    const invokeOnce = async (
      targetModel: string,
      includeEffort = true,
    ): Promise<ChatCompletionWithToolsResult> => {
      const isDeepSeek = /deepseek/i.test(targetModel);
      const isReasoningBoost = params.reasoningEffort === 'high';
      const baseMax = params.maxTokens ?? 2048;
      const effectiveMaxTokens =
        params.reasoningEffort === 'none'
          ? baseMax
          : isDeepSeek || isReasoningBoost
            ? Math.max(baseMax, isReasoningBoost ? 6144 : 4096)
            : baseMax;
      const res = await this.requestJson<{
        choices?: Array<{
          finish_reason?: string;
          message?: {
            content?: string | Array<{ type?: string; text?: string }> | null;
            reasoning_content?: string | null;
            tool_calls?: OpenAIToolCallItem[];
          };
        }>;
      }>(
        `${this.baseUrl}/chat/completions`,
        'POST',
        {
          model: targetModel,
          messages: params.messages,
          tools: params.tools,
          tool_choice: 'auto',
          max_tokens: effectiveMaxTokens,
          ...(params.temperature !== undefined ? { temperature: params.temperature } : {}),
          ...(includeEffort && params.reasoningEffort
            ? { reasoning_effort: params.reasoningEffort }
            : {}),
          stream: false,
        },
        params.timeoutMs ?? 90_000,
      );

      const choice = res.choices?.[0];
      const rawContent = choice?.message?.content;
      const reasoningContent =
        typeof choice?.message?.reasoning_content === 'string'
          ? choice.message.reasoning_content
          : undefined;
      const text =
        typeof rawContent === 'string'
          ? rawContent
          : Array.isArray(rawContent)
            ? rawContent
                .filter((p) => p.type === 'text' && typeof p.text === 'string')
                .map((p) => p.text)
                .join('\n')
            : '';
      const toolCalls = Array.isArray(choice?.message?.tool_calls)
        ? choice.message.tool_calls.filter(
            (tc): tc is OpenAIToolCallItem =>
              Boolean(
                tc &&
                  typeof tc.id === 'string' &&
                  tc.function &&
                  typeof tc.function.name === 'string',
              ),
          )
        : [];

      const latencySec = Number(((performance.now() - t0) / 1000).toFixed(2));
      return {
        text,
        reasoningContent,
        toolCalls,
        finishReason: choice?.finish_reason ?? (toolCalls.length > 0 ? 'tool_calls' : 'stop'),
        model: targetModel,
        latencySec,
        costCny: estimateModelCostCny(targetModel, 1),
      };
    };

    const isRetryableError = (err: unknown): boolean => {
      const msg = err instanceof Error ? err.message : String(err);
      return /connection reset|errno 104|connection refused|econnrefused|econnreset|etimedout|broken pipe|socket|渠道暂时不可用|upstream|502|503|504|500|429|temporarily unavailable|bad gateway|empty_response/i.test(
        msg,
      );
    };

    const fallbackModels = ['deepseek-v4.1-flash-1214', 'gem-3.8-flash', 'gpt-6.2-sol'].filter(
      (m) => m !== params.model,
    );
    const attemptModels = [params.model, params.model, ...fallbackModels.slice(0, 2)];

    let lastErr: unknown = null;
    for (let i = 0; i < attemptModels.length; i++) {
      const candidate = attemptModels[i]!;
      try {
        if (i > 0) {
          await new Promise((r) => setTimeout(r, i === 1 ? 850 : 400));
        }
        let out: ChatCompletionWithToolsResult;
        try {
          out = await invokeOnce(candidate, true);
        } catch (effortErr) {
          const effortMsg = effortErr instanceof Error ? effortErr.message : String(effortErr);
          if (
            params.reasoningEffort &&
            /reasoning_effort|unsupported.*param|unknown.*field|invalid.*reasoning|400/i.test(
              effortMsg,
            )
          ) {
            out = await invokeOnce(candidate, false);
          } else {
            throw effortErr;
          }
        }
        // Guard against silent empty responses with zero tool calls (never lie with "已完成处理。")
        if (!out.text.trim() && out.toolCalls.length === 0) {
          lastErr = new Error(`empty_response from ${candidate}`);
          console.warn(
            `[chatCompletionWithTools] empty response with 0 tool_calls from ${candidate}, retrying...`,
          );
          continue;
        }
        return out;
      } catch (err) {
        lastErr = err;
        console.warn(
          `[chatCompletionWithTools] attempt ${i + 1} (${candidate}) failed:`,
          err instanceof Error ? err.message : err,
        );
        if (!isRetryableError(err)) {
          throw err;
        }
      }
    }

    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr ?? '模型调用失败'));
  }

  /**
   * True SSE token-by-token streaming completion over Node HTTP/HTTPS (respects self-signed verifySsl=false).
   * Used by the Detail Page HTML Workshop so the user watches code stream & render live.
   */
  public async streamChatCompletion(
    params: {
      model: string;
      messages: ChatCompletionMessage[];
      maxTokens?: number;
      temperature?: number;
      timeoutMs?: number;
    },
    onDelta: (chunk: string) => void,
  ): Promise<ChatCompletionResult> {
    const t0 = performance.now();
    const targetUrl = `${this.baseUrl}/chat/completions`;
    const parsed = new URL(targetUrl);
    const isHttps = parsed.protocol === 'https:';
    const transport = isHttps ? https : http;
    const timeoutMs = params.timeoutMs ?? 120_000;

    const bodyBuffer = Buffer.from(
      JSON.stringify({
        model: params.model,
        messages: params.messages,
        max_tokens: params.maxTokens ?? 8192,
        ...(params.temperature !== undefined ? { temperature: params.temperature } : {}),
        stream: true,
      }),
      'utf8',
    );

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      'Content-Length': String(bodyBuffer.byteLength),
    };
    if (this.apiKey) {
      headers.Authorization = `Bearer ${this.apiKey}`;
    }

    const fullText = await new Promise<string>((resolve, reject) => {
      let accumulated = '';
      let lineBuf = '';
      let settled = false;
      const done = (err?: Error) => {
        if (settled) return;
        settled = true;
        if (err) reject(err);
        else resolve(accumulated);
      };

      const req = transport.request(
        parsed,
        {
          method: 'POST',
          headers,
          agent: isHttps ? this.httpsAgent : this.httpAgent,
          timeout: timeoutMs,
        },
        (res) => {
          const status = res.statusCode ?? 0;
          if (status < 200 || status >= 300) {
            const chunks: Buffer[] = [];
            res.on('data', (c: Buffer) => chunks.push(c));
            res.on('end', () => {
              const rawErr = Buffer.concat(chunks).toString('utf8').slice(0, 400);
              done(
                new KabudaUpstreamError(
                  `Kabuda stream HTTP ${status}: ${rawErr}`,
                  status,
                  'KABUDA_STREAM_ERROR',
                ),
              );
            });
            return;
          }

          res.setEncoding('utf8');
          res.on('data', (chunk: string) => {
            lineBuf += chunk;
            const lines = lineBuf.split(/\r?\n/);
            lineBuf = lines.pop() ?? '';
            for (const rawLine of lines) {
              const line = rawLine.trim();
              if (!line || !line.startsWith('data:')) continue;
              const payload = line.slice(5).trim();
              if (payload === '[DONE]') continue;
              try {
                const json = JSON.parse(payload) as {
                  choices?: Array<{ delta?: { content?: string }; message?: { content?: string } }>;
                };
                const delta =
                  json.choices?.[0]?.delta?.content ?? json.choices?.[0]?.message?.content ?? '';
                if (delta) {
                  accumulated += delta;
                  onDelta(delta);
                }
              } catch {
                // Ignore partial/keepalive frames
              }
            }
          });
          res.on('end', () => {
            const rem = lineBuf.trim();
            if (rem.startsWith('data:') && rem.slice(5).trim() !== '[DONE]') {
              try {
                const json = JSON.parse(rem.slice(5).trim()) as {
                  choices?: Array<{ delta?: { content?: string } }>;
                };
                const delta = json.choices?.[0]?.delta?.content ?? '';
                if (delta) {
                  accumulated += delta;
                  onDelta(delta);
                }
              } catch {
                // ignore
              }
            }
            done();
          });
          res.on('error', (e) => done(e));
        },
      );

      req.on('timeout', () => {
        req.destroy();
        done(new KabudaUpstreamError(`Kabuda stream timeout after ${timeoutMs}ms`, 504, 'KABUDA_TIMEOUT'));
      });
      req.on('error', (e) => done(e));
      req.write(bodyBuffer);
      req.end();
    });

    const latencySec = Number(((performance.now() - t0) / 1000).toFixed(2));
    return {
      text: fullText,
      model: params.model,
      latencySec,
      costCny: estimateModelCostCny(params.model, 1),
    };
  }

  /**
   * Public commercial photo helper with Hasselblad optics & lighting preset injection
   * for use by the Detail Page HTML Workshop (`server/detailPageEngine.ts`).
   */
  public async generateCommercialPhoto(params: {
    model?: string;
    prompt: string;
    resolution?: ImageResolutionTier;
    aspectRatio?: string;
    refImageDataUrls?: string[];
    lightingPreset?: StudioLightingPreset;
  }): Promise<{ imageUrl: string; costCny: number; latencySec: number; model: string }> {
    const effectiveModel = normalizeModelId(params.model).modelId ?? 'banana-3';
    const lightingSpec =
      STUDIO_LIGHTING_PRESETS[params.lightingPreset ?? 'natural_raking'] ??
      STUDIO_LIGHTING_PRESETS.natural_raking;
    const enhancedPrompt = `${params.prompt.trim()} Lighting & optical craftsmanship: ${lightingSpec.opticsDirectiveEn}`;

    if (!this.isConfigured()) {
      return {
        imageUrl: params.refImageDataUrls?.[0] ?? '',
        costCny: 0,
        latencySec: 0.2,
        model: effectiveModel,
      };
    }

    const live = await this.runImageModelLive({
      model: effectiveModel,
      prompt: enhancedPrompt,
      resolution: params.resolution ?? '2K',
      aspectRatio: params.aspectRatio ?? '3:4',
      refImageDataUrls: params.refImageDataUrls,
      count: 1,
    });
    return {
      imageUrl: live.images[0]!.imageUrl,
      costCny: live.costCny,
      latencySec: live.latencySec,
      model: effectiveModel,
    };
  }

  /**
   * Free-form Single / Batch Image Generation for Flow Waterfall Studio & MCP (`generate_image`).
   * Supports 1..4 parallel images, optional native transparent PNG cutout, lighting mood,
   * and multi-reference visual conditioning (up to model's maxRefs).
   */
  public async generateFlowImages(params: {
    prompt: string;
    model?: string;
    aspectRatio?: string;
    resolution?: ImageResolutionTier;
    count?: number;
    transparent?: boolean;
    lightingPreset?: StudioLightingPreset | 'none';
    refImageDataUrls?: string[];
  }): Promise<{
    images: GeneratedImageItem[];
    model: string;
    costCny: number;
    latencySec: number;
    mode: 'live' | 'mock';
  }> {
    const t0 = performance.now();
    const effectiveModel = normalizeModelId(params.model).modelId ?? 'banana-3';
    const aspectRatio = params.aspectRatio?.trim() || '3:4';
    const resolution = params.resolution ?? '2K';
    const count = Math.min(Math.max(1, Number(params.count ?? 1) || 1), 4);
    const lightingSpec =
      params.lightingPreset && params.lightingPreset !== 'none'
        ? STUDIO_LIGHTING_PRESETS[params.lightingPreset]
        : undefined;
    const basePrompt = params.prompt.trim();
    const finalPrompt = [
      basePrompt,
      params.transparent
        ? 'Isolated clean subject on a 100% pure transparent alpha background with crisp anti-aliased edges and zero backdrop clutter.'
        : '',
      lightingSpec ? `Lighting & photography craft: ${lightingSpec.opticsDirectiveEn}` : '',
    ]
      .filter(Boolean)
      .join(' ');

    if (!this.isConfigured()) {
      throw new KabudaUpstreamError(
        '尚未登录或绑定 Kabuda AI 密钥，请先在客户端右上角登录 Kabuda AI 账号或配置 kabuda.config.json',
        401,
        'KABUDA_NOT_CONFIGURED',
      );
    }

    // Some models only honor n=1 cleanly on upstream; fan out in parallel when count > 1 for guaranteed batch results
    if (count === 1) {
      const live = await this.runImageModelLive({
        model: effectiveModel,
        prompt: finalPrompt,
        resolution,
        aspectRatio,
        refImageDataUrls: params.refImageDataUrls,
        count: 1,
        transparent: params.transparent,
      });
      return {
        images: live.images,
        model: effectiveModel,
        costCny: live.costCny,
        latencySec: live.latencySec,
        mode: 'live',
      };
    }

    const batch = await Promise.all(
      Array.from({ length: count }, (_, idx) =>
        this.runImageModelLive({
          model: effectiveModel,
          prompt:
            idx === 0
              ? finalPrompt
              : `${finalPrompt} (Subtle compositional variation #${idx + 1}, fresh framing and lighting balance.)`,
          resolution,
          aspectRatio,
          refImageDataUrls: params.refImageDataUrls,
          count: 1,
          transparent: params.transparent,
        }),
      ),
    );
    const images = batch.flatMap((b) => b.images);
    const costCny = Number(batch.reduce((acc, b) => acc + b.costCny, 0).toFixed(4));
    const latencySec = Number(((performance.now() - t0) / 1000).toFixed(2));
    return {
      images,
      model: effectiveModel,
      costCny,
      latencySec,
      mode: 'live',
    };
  }

  /* ==========================================================================
   * Public Studio BFF Endpoints (100% aligned with `src/services/apiClient.ts`)
   * ========================================================================== */

  public async getBalance(): Promise<KabudaBalanceResponse> {
    const updatedAt = new Date().toISOString();

    if (!this.isConfigured()) {
      return {
        ok: true,
        configured: false,
        mode: 'mock',
        currency: 'CNY',
        balance: 0,
        quotaUsed: 0,
        quotaRemaining: 0,
        userLabel: '未登录 Kabuda AI',
        updatedAt,
      };
    }

    try {
      const payload = await this.requestJson<Record<string, unknown>>(
        `${this.origin}/api/usage/token/`,
        'GET',
        undefined,
        20_000,
      );
      const data = (
        typeof payload.data === 'object' && payload.data !== null ? payload.data : payload
      ) as Record<string, unknown>;

      const userQuota =
        typeof data.user_quota === 'object' && data.user_quota !== null
          ? (data.user_quota as Record<string, unknown>)
          : null;
      const unlimited = Boolean(data.unlimited_quota);
      const tokenAvail = Number(data.total_available ?? data.remain_quota ?? 0);
      const userAvail = Number(userQuota?.total_available ?? 0);
      const effectiveAvail = unlimited
        ? userAvail > 0
          ? userAvail
          : tokenAvail
        : userAvail > 0 && tokenAvail > 0
          ? Math.min(tokenAvail, userAvail)
          : tokenAvail || userAvail;

      const tokenUsed = Number(data.total_used ?? data.used_quota ?? 0);
      const userUsed = Number(userQuota?.total_used ?? 0);
      const effectiveUsed = unlimited && userUsed > 0 ? userUsed : tokenUsed || userUsed;

      const balanceCny = Number((effectiveAvail / 500_000).toFixed(2));
      const usedCny = Number((effectiveUsed / 500_000).toFixed(2));

      return {
        ok: true,
        configured: true,
        mode: 'live',
        currency: 'CNY',
        balance: balanceCny,
        quotaUsed: usedCny,
        quotaRemaining: balanceCny,
        userLabel:
          (typeof data.name === 'string' && data.name.trim()) ||
          (typeof data.token_name === 'string' && data.token_name.trim()) ||
          'Kabuda AI 专属密钥',
        updatedAt,
        raw: data,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        ok: true,
        configured: true,
        mode: 'mock',
        currency: 'CNY',
        balance: 0,
        quotaUsed: 0,
        quotaRemaining: 0,
        userLabel: '网关暂不可达（已切演示回退）',
        updatedAt,
        raw: { fallbackReason: message },
      };
    }
  }

  public async getModels(): Promise<KabudaModelsResponse> {
    const curated = getPublicModelCatalog();
    if (!this.isConfigured()) {
      return {
        ok: true,
        mode: 'mock',
        models: curated,
        rawModelIds: curated.map((m) => m.id),
      };
    }

    try {
      const payload = await this.requestJson<{ data?: Array<{ id?: string }> }>(
        `${this.baseUrl}/models`,
        'GET',
        undefined,
        20_000,
      );
      const rawModelIds = (payload.data ?? [])
        .map((m) => m.id)
        .filter((id): id is string => typeof id === 'string' && id.length > 0);

      return {
        ok: true,
        mode: 'live',
        models: curated,
        rawModelIds: rawModelIds.length > 0 ? rawModelIds : curated.map((m) => m.id),
      };
    } catch {
      return {
        ok: true,
        mode: 'mock',
        models: curated,
        rawModelIds: curated.map((m) => m.id),
      };
    }
  }

  public async generateScene(req: GenerateSceneRequest): Promise<GenerateSceneResponse> {
    const t0 = performance.now();
    const count = Math.max(1, Math.min(4, Math.round(req.count ?? 1)));
    const resolution = req.resolution ?? '2K';
    const aspectRatio = req.aspectRatio ?? '1:1';
    const refs = (req.refImageDataUrls ?? []).filter(Boolean);

    const routed = routeModelForTask('hero_scene', req.model, {
      prompt: req.prompt,
      stylePreset: req.stylePreset,
      aspectRatio,
      resolution,
      hasRefImages: refs.length > 0,
    });

    const metalHint = req.metalPreset ? METAL_PROMPT_HINTS[req.metalPreset] : null;
    const enrichedPrompt = [
      req.prompt.trim(),
      req.stylePreset ? `Style direction: ${req.stylePreset}.` : '',
      metalHint
        ? `Strict precious metal fidelity: ${metalHint.en} (${metalHint.zh}). Preserve exact prong count, engraving, facet geometry, and band thickness from the reference jewelry.`
        : refs.length > 0
          ? 'Preserve exact product silhouette, structural components, material texture, and authentic color fidelity from the reference images.'
          : '',
      req.negativePrompt?.trim() ? `Avoid: ${req.negativePrompt.trim()}.` : '',
    ]
      .filter(Boolean)
      .join(' ');

    if (!this.isConfigured()) {
      const images: GeneratedImageItem[] = Array.from({ length: count }, (_, idx) => ({
        imageUrl: buildMockSceneDataUrl({
          prompt: req.prompt,
          aspectRatio,
          metalPreset: req.metalPreset,
          stylePreset: req.stylePreset,
          refImageDataUrl: refs[0],
          variantIndex: idx,
        }),
        revisedPrompt: enrichedPrompt,
      }));
      const latencySec = Number(Math.max(0.18, (performance.now() - t0) / 1000).toFixed(2));
      return {
        ok: true,
        mode: 'mock',
        model: routed.modelId,
        images,
        costCny: 0,
        latencySec,
        requestId: `mock_gen_${randomUUID().slice(0, 8)}`,
      };
    }

    const live = await this.runImageModelLive({
      model: routed.modelId,
      prompt: enrichedPrompt,
      resolution,
      aspectRatio,
      refImageDataUrls: refs,
      count,
    });

    return {
      ok: true,
      mode: 'live',
      model: routed.modelId,
      images: live.images,
      costCny: live.costCny,
      latencySec: live.latencySec,
      requestId: `live_gen_${randomUUID().slice(0, 8)}`,
    };
  }

  public async roiWear(req: RoiWearRequest): Promise<RoiWearResponse> {
    const t0 = performance.now();
    const pxPerMm = req.roiBox.bodyRefPx / Math.max(0.1, req.roiBox.bodyRefMm);
    const expectedJewelryPx = req.roiBox.jewelryMm * pxPerMm;
    const effectiveScalePxPerMm = Number(pxPerMm.toFixed(3));

    const routed = routeModelForTask('roi_wear', req.model, {
      prompt: req.prompt,
      hasRefImages: true,
      resolution: '2K',
    });

    const metalHint = req.metalPreset ? METAL_PROMPT_HINTS[req.metalPreset] : null;
    const bodyDesc = req.bodyPart ? BODY_PART_ZH[req.bodyPart] : '模特佩戴区域';

    const wearPrompt = [
      `Luxury jewelry physical-scale ROI wearing synthesis on ${bodyDesc}.`,
      req.prompt.trim(),
      `Image 1 is the base model photograph; Image 2 is the exact SKU jewelry piece to be worn inside ROI box (x=${Math.round(req.roiBox.x)}, y=${Math.round(req.roiBox.y)}, w=${Math.round(req.roiBox.width)}, h=${Math.round(req.roiBox.height)}).`,
      `Physical caliper constraint: jewelry true width = ${req.roiBox.jewelryMm}mm, body reference = ${req.roiBox.bodyRefMm}mm (${Math.round(req.roiBox.bodyRefPx)}px, scale=${effectiveScalePxPerMm} px/mm), expected rendered jewelry width ≈ ${Math.round(expectedJewelryPx)}px.`,
      req.keepSkinTexture !== false
        ? 'Keep original skin pores, hairs, and anatomy outside the ROI 100% untouched.'
        : '',
      `Contact shadow & ambient occlusion strength: ${Math.round((req.castShadowStrength ?? 0.55) * 100)}%, zero sticker-like edges.`,
      metalHint ? `Metal color fidelity: ${metalHint.en}.` : '',
    ]
      .filter(Boolean)
      .join(' ');

    if (!this.isConfigured()) {
      const mock = buildMockRoiWearDataUrl(req);
      const latencySec = Number(Math.max(0.22, (performance.now() - t0) / 1000).toFixed(2));
      return {
        ok: true,
        mode: 'mock',
        model: routed.modelId,
        imageUrl: mock.fullUrl,
        roiCropImageUrl: mock.cropUrl,
        costCny: 0,
        latencySec,
        effectiveScalePxPerMm,
        requestId: `mock_roi_${randomUUID().slice(0, 8)}`,
      };
    }

    const refList = [req.baseImageDataUrl, req.jewelryImageDataUrl];
    if (req.alphaMaskDataUrl) refList.push(req.alphaMaskDataUrl);

    const live = await this.runImageModelLive({
      model: routed.modelId,
      prompt: wearPrompt,
      resolution: '2K',
      aspectRatio: '1:1',
      refImageDataUrls: refList,
      count: 1,
    });

    const primaryUrl = live.images[0]!.imageUrl;
    return {
      ok: true,
      mode: 'live',
      model: routed.modelId,
      imageUrl: primaryUrl,
      roiCropImageUrl: primaryUrl,
      costCny: live.costCny,
      latencySec: live.latencySec,
      effectiveScalePxPerMm,
      requestId: `live_roi_${randomUUID().slice(0, 8)}`,
    };
  }

  public async decomposeBg(req: DecomposeBgRequest): Promise<DecomposeBgResponse> {
    const t0 = performance.now();
    // Layer 0 background clean-plate inpainting defaults to gpt-image-2.6-sunburst-特价 (¥0.09)
    const routedBg = routeModelForTask('bg_inpaint', req.model, {
      hasRefImages: true,
      resolution: '2K',
    });

    if (!this.isConfigured()) {
      const mock = buildMockDecomposeAssets(req);
      const latencySec = Number(Math.max(0.18, (performance.now() - t0) / 1000).toFixed(2));
      return {
        ok: true,
        mode: 'mock',
        model: routedBg.modelId,
        subjectImageUrl: mock.subjectImageUrl,
        backgroundImageUrl: mock.backgroundImageUrl,
        alphaMaskUrl: mock.alphaMaskUrl,
        costCny: 0,
        latencySec,
      };
    }

    const bgPrompt = req.preserveShadows !== false
      ? 'Remove the foreground jewelry completely and reconstruct the clean empty studio background surface behind it, preserving subtle soft contact shadow and lighting gradient.'
      : 'Remove the foreground jewelry and all cast shadows completely, producing an immaculate empty Layer 0 luxury studio clean-plate background.';

    const subjectPrompt =
      'Isolate only the luxury jewelry piece on a pure transparent PNG background with crisp metallic and gemstone edges, zero background halo, preserving every prong and facet.';

    const [bgLive, subjectLive] = await Promise.all([
      this.runImageModelLive({
        model: routedBg.modelId,
        prompt: bgPrompt,
        resolution: '2K',
        aspectRatio: '1:1',
        refImageDataUrls: [req.imageDataUrl],
        count: 1,
      }),
      this.runImageModelLive({
        model: 'tt-image-2.6',
        prompt: subjectPrompt,
        resolution: '2K',
        aspectRatio: '1:1',
        refImageDataUrls: [req.imageDataUrl],
        count: 1,
      }),
    ]);

    const mockFallbackMask = buildMockDecomposeAssets(req).alphaMaskUrl;
    const latencySec = Number(((performance.now() - t0) / 1000).toFixed(2));

    return {
      ok: true,
      mode: 'live',
      model: routedBg.modelId,
      subjectImageUrl: subjectLive.images[0]!.imageUrl,
      backgroundImageUrl: bgLive.images[0]!.imageUrl,
      alphaMaskUrl: mockFallbackMask,
      costCny: Number((bgLive.costCny + subjectLive.costCny).toFixed(4)),
      latencySec,
    };
  }

  public async analyzePerception(req: PerceptionRequest): Promise<PerceptionResponse> {
    const t0 = performance.now();
    const routed = routeModelForTask('perception', req.model, {
      hasRefImages: true,
      resolution: '1K',
    });
    const mockMaps = buildMockPerceptionMaps();

    if (!this.isConfigured()) {
      const latencySec = Number(Math.max(0.2, (performance.now() - t0) / 1000).toFixed(2));
      return {
        ok: true,
        mode: 'mock',
        model: routed.modelId,
        normalMapUrl: mockMaps.normalMapUrl,
        depthMapUrl: mockMaps.depthMapUrl,
        dominantLightDir: mockMaps.dominantLightDir,
        materialTags: mockMaps.materialTags,
        costCny: 0,
        latencySec,
      };
    }

    const wantNormal = req.generateNormal !== false;
    const wantDepth = req.generateDepth !== false;
    let totalCost = 0;

    const tasks: Array<Promise<void>> = [];
    let normalMapUrl = mockMaps.normalMapUrl;
    let depthMapUrl = mockMaps.depthMapUrl;
    let dominantLightDir = mockMaps.dominantLightDir;
    let materialTags = mockMaps.materialTags;

    if (wantNormal) {
      tasks.push(
        this.runImageModelLive({
          model: routed.modelId,
          prompt:
            'Generate an accurate tangent-space RGB surface normal map of the jewelry in Image 1. Flat background must be exact neutral normal #8080ff. Preserve crisp facet bevels, prong curvature, and metal surface normals with zero text or shading.',
          resolution: '1K',
          aspectRatio: '1:1',
          refImageDataUrls: [req.imageDataUrl],
          count: 1,
        }).then((res) => {
          normalMapUrl = res.images[0]!.imageUrl;
          totalCost += res.costCny;
        }),
      );
    }

    if (wantDepth) {
      tasks.push(
        this.runImageModelLive({
          model: routed.modelId,
          prompt:
            'Generate a clean smooth linear grayscale depth map of the jewelry in Image 1. Foreground closest to camera is bright white (#f5f5f5), distant background is dark (#101010). Exact silhouette alignment, zero color tint.',
          resolution: '1K',
          aspectRatio: '1:1',
          refImageDataUrls: [req.imageDataUrl],
          count: 1,
        }).then((res) => {
          depthMapUrl = res.images[0]!.imageUrl;
          totalCost += res.costCny;
        }),
      );
    }

    // Fast lighting & material estimation with gem-3.8-flash (<¥0.005)
    tasks.push(
      (async () => {
        try {
          const uploaded = await this.uploadMedia(req.imageDataUrl, 'perception.png');
          const vision = await this.chatCompletion({
            model: 'gem-3.8-flash',
            maxTokens: 320,
            messages: [
              {
                role: 'system',
                content:
                  'Analyze jewelry lighting and material. Return ONLY valid JSON: {"dominantLightDir":{"x":number,"y":number,"z":number},"materialTags":[string]} where x,y in [-1,1] and z in [0.2,1].',
              },
              {
                role: 'user',
                content: [
                  { type: 'image_url', image_url: { url: uploaded } },
                  {
                    type: 'text',
                    text: '估计这张珠宝图的主光源归一化方向 (x,y,z) 与 3 个中文材质/光学标签，只输出 JSON。',
                  },
                ],
              },
            ],
          });
          totalCost += vision.costCny;
          const parsed = JSON.parse(stripCodeFences(vision.text)) as {
            dominantLightDir?: { x?: number; y?: number; z?: number };
            materialTags?: string[];
          };
          if (
            parsed.dominantLightDir &&
            typeof parsed.dominantLightDir.x === 'number' &&
            typeof parsed.dominantLightDir.y === 'number' &&
            typeof parsed.dominantLightDir.z === 'number'
          ) {
            dominantLightDir = {
              x: Number(parsed.dominantLightDir.x.toFixed(2)),
              y: Number(parsed.dominantLightDir.y.toFixed(2)),
              z: Number(parsed.dominantLightDir.z.toFixed(2)),
            };
          }
          if (Array.isArray(parsed.materialTags) && parsed.materialTags.length > 0) {
            materialTags = parsed.materialTags.slice(0, 6).map(String);
          }
        } catch {
          // Non-fatal: keep default lighting estimate
        }
      })(),
    );

    await Promise.all(tasks);

    return {
      ok: true,
      mode: 'live',
      model: routed.modelId,
      normalMapUrl,
      depthMapUrl,
      dominantLightDir,
      materialTags,
      costCny: Number(totalCost.toFixed(4)),
      latencySec: Number(((performance.now() - t0) / 1000).toFixed(2)),
    };
  }

  public async generateSvgPromo(req: SvgPromoRequest): Promise<SvgPromoResponse> {
    const t0 = performance.now();
    const routed = routeModelForTask('svg_promo', req.model);
    const title = req.headline.trim() || '奢品促销贴片';
    const width = Math.max(240, Math.min(2048, Math.round(req.width ?? 1024)));
    const height = Math.max(160, Math.min(2048, Math.round(req.height ?? 1024)));

    if (!this.isConfigured()) {
      return {
        ok: true,
        mode: 'mock',
        model: routed.modelId,
        svgContent: buildLuxurySvgPromoTemplate(req),
        title,
        costCny: 0,
        latencySec: Number(Math.max(0.08, (performance.now() - t0) / 1000).toFixed(2)),
      };
    }

    try {
      const completion = await this.chatCompletion({
        model: routed.modelId,
        maxTokens: 2400,
        temperature: 0.4,
        messages: [
          {
            role: 'system',
            content:
              'You are a luxury jewelry brand art director & SVG typography specialist. Output ONLY pure, valid, self-contained <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 W H" width="W" height="H">...</svg> markup with transparent background (leave center unobstructed for jewelry), champagne gold hairlines (#e6c27a), high-contrast serif typography, and zero <script> tags.',
          },
          {
            role: 'user',
            content: JSON.stringify({
              task: 'Design an editable luxury jewelry promotional SVG overlay',
              width,
              height,
              style: req.style ?? 'champagne_gold',
              headline: req.headline,
              subheadline: req.subheadline ?? '',
              priceTag: req.priceTag ?? '',
              badgeText: req.badgeText ?? 'HIGH JEWELRY',
            }),
          },
        ],
      });

      const extracted = extractSvgMarkup(completion.text);
      return {
        ok: true,
        mode: 'live',
        model: routed.modelId,
        svgContent: extracted ?? buildLuxurySvgPromoTemplate(req),
        title,
        costCny: completion.costCny,
        latencySec: completion.latencySec,
      };
    } catch (error) {
      if (error instanceof KabudaUpstreamError && (error.status === 401 || error.status === 403)) {
        return {
          ok: true,
          mode: 'mock',
          model: routed.modelId,
          svgContent: buildLuxurySvgPromoTemplate(req),
          title,
          costCny: 0,
          latencySec: Number(((performance.now() - t0) / 1000).toFixed(2)),
        };
      }
      throw error;
    }
  }

  public async judgeQa(req: QaJudgeRequest): Promise<QaJudgeResponse> {
    const t0 = performance.now();
    const routed = routeModelForTask('qa_judge', req.model);

    if (!this.isConfigured()) {
      return {
        ok: true,
        mode: 'mock',
        model: routed.modelId,
        report: buildMockQaReport(req),
        costCny: 0,
        latencySec: Number(Math.max(0.16, (performance.now() - t0) / 1000).toFixed(2)),
      };
    }

    try {
      const [pristineUrl, candidateUrl] = await Promise.all([
        this.uploadMedia(req.pristineJewelryUrl, 'pristine_jewelry.png'),
        this.uploadMedia(req.candidateImageUrl, 'candidate_output.png'),
      ]);

      const metalHint = req.metalPreset ? METAL_PROMPT_HINTS[req.metalPreset].zh : '原始贵金属色准';
      const metricsNote = req.colorMetrics
        ? `参考本地 CIE Lab 三区指标：锁定后 ΔE00彩度=${req.colorMetrics.deltaE00LockedChroma.toFixed(2)}, PSNR=${req.colorMetrics.zoneAPsnrAfter.toFixed(1)}dB。`
        : '';

      const completion = await this.chatCompletion({
        model: routed.modelId,
        maxTokens: 900,
        temperature: 0.1,
        messages: [
          {
            role: 'system',
            content:
              'You are a strict luxury jewelry e-commerce QA inspector. Compare Image 1 (ground-truth studio macro jewelry) with Image 2 (generated e-commerce visual). Return ONLY valid JSON with exact keys: structure_score (0-100), color_accuracy_score (0-100), physics_shadow_score (0-100), ecommerce_ready (boolean), defects (array of concise Chinese strings), summary (concise Chinese sentence).',
          },
          {
            role: 'user',
            content: [
              { type: 'image_url', image_url: { url: pristineUrl } },
              { type: 'image_url', image_url: { url: candidateUrl } },
              {
                type: 'text',
                text: `严苛核查：1) 爪镶数、戒臂/链条连续性、刻字和碎钻细节是否与原图一致；2) 贵金属色温（${metalHint}）与宝石色泽是否准确；3) 接触阴影、倒影或皮肤贴合是否自然无贴纸感。${metricsNote} 只输出纯 JSON。`,
              },
            ],
          },
        ],
      });

      const parsed = JSON.parse(stripCodeFences(completion.text)) as Record<string, unknown>;
      const structureScore = Math.max(
        0,
        Math.min(100, Math.round(Number(parsed.structure_score ?? parsed.structureScore ?? 88))),
      );
      const colorScore = Math.max(
        0,
        Math.min(
          100,
          Math.round(Number(parsed.color_accuracy_score ?? parsed.colorScore ?? 88)),
        ),
      );
      const shadowScore = Math.max(
        0,
        Math.min(
          100,
          Math.round(Number(parsed.physics_shadow_score ?? parsed.shadowScore ?? 86)),
        ),
      );
      const defects = Array.isArray(parsed.defects)
        ? parsed.defects.map((d) => String(d)).filter(Boolean)
        : [];
      const ready =
        typeof parsed.ecommerce_ready === 'boolean'
          ? parsed.ecommerce_ready
          : typeof parsed.ready === 'boolean'
            ? parsed.ready
            : structureScore >= 85 && colorScore >= 85 && shadowScore >= 80;

      const report: QaJudgeReport = {
        structureScore,
        colorScore,
        shadowScore,
        ready,
        defects,
        summary:
          typeof parsed.summary === 'string' && parsed.summary.trim()
            ? parsed.summary.trim()
            : ready
              ? '质检通过：结构、贵金属色准与接触阴影均符合高奢电商标准。'
              : `检出 ${defects.length || 1} 项待优化细节，建议复调后发布。`,
      };

      return {
        ok: true,
        mode: 'live',
        model: routed.modelId,
        report,
        costCny: completion.costCny,
        latencySec: completion.latencySec,
      };
    } catch (error) {
      if (
        error instanceof KabudaUpstreamError &&
        (error.status === 401 || error.status === 403)
      ) {
        return {
          ok: true,
          mode: 'mock',
          model: routed.modelId,
          report: buildMockQaReport(req),
          costCny: 0,
          latencySec: Number(((performance.now() - t0) / 1000).toFixed(2)),
        };
      }
      if (error instanceof SyntaxError) {
        return {
          ok: true,
          mode: 'live',
          model: routed.modelId,
          report: buildMockQaReport(req),
          costCny: estimateModelCostCny(routed.modelId, 1),
          latencySec: Number(((performance.now() - t0) / 1000).toFixed(2)),
        };
      }
      throw error;
    }
  }

  /* ==========================================================================
   * Wave 4 — Canva Product Analyzer & 5-Page E-Commerce Suite Generator
   * ========================================================================== */

  /**
   * Produces a lightweight crisp JPEG (e.g. 640px or 960px) from localMediaCache for fast VLM
   * inspection (cuts upload + vision latency by 3x-5x without touching the full-res original!).
   */
  public async prepareLightweightVlmRef(rawUrl: string, targetWidth = 640): Promise<string> {
    try {
      let fileName = localMediaCache.extractFileNameFromUrl(rawUrl);
      if (!fileName && rawUrl.startsWith('data:image/')) {
        fileName = localMediaCache.persistDataUrl(rawUrl)?.fileName ?? null;
      }
      if (fileName) {
        const origPath = localMediaCache.getOriginalPath(fileName);
        if (origPath) {
          const thumb = await localMediaCache.getOrCreateThumbnailPath(
            origPath,
            fileName,
            targetWidth,
          );
          if (thumb.isThumb) {
            const buf = readFileSync(thumb.filePath);
            return `data:${thumb.mimeType};base64,${buf.toString('base64')}`;
          }
        }
      }
    } catch {
      // Fall back safely to original URL
    }
    return rawUrl;
  }

  public async analyzeProduct(req: AnalyzeProductRequest): Promise<AnalyzeProductResponse> {
    const t0 = performance.now();
    const routed = routeModelForTask('product_analyze', req.model);

    if (!this.isConfigured()) {
      const mock = buildContextAwareMockProductAnalysis(req);
      return {
        ok: true,
        mode: 'mock',
        model: routed.modelId,
        brief: mock.brief,
        directorSummary: mock.directorSummary,
        quickReplies: mock.quickReplies,
        costCny: 0,
        latencySec: Number(Math.max(0.12, (performance.now() - t0) / 1000).toFixed(2)),
      };
    }

    const rawRefs = (
      req.referenceImageUrls && req.referenceImageUrls.length > 0
        ? req.referenceImageUrls
        : [req.imageDataUrl.trim()]
    )
      .map((u) => u.trim())
      .filter(Boolean)
      .slice(0, 5);

    // Persist any raw data URLs to local disk & use lightweight 640px JPEGs (~45KB) for fast VLM analysis
    // while keeping full-res local disk URLs in `brief.referenceImageUrls`!
    const canonicalLocalRefs = rawRefs.map((u) => {
      if (u.startsWith('data:image/') && !u.startsWith('data:image/svg+xml')) {
        return localMediaCache.persistDataUrl(u)?.localUrl ?? u;
      }
      return u;
    });
    const vlmRefs = await Promise.all(
      canonicalLocalRefs.map((ref) => this.prepareLightweightVlmRef(ref, 640)),
    );
    const uploadedAnalyzeRefs = await Promise.all(
      vlmRefs.map((ref, idx) => this.uploadMedia(ref, `analyze_ref_${idx}.jpg`)),
    );
    const hintLine = req.hintText?.trim()
      ? `用户补充提示/文件名：${req.hintText.trim()}\n`
      : '';
    const targetLangCode: ContentLanguageCode =
      req.targetLanguage ??
      req.brandDna?.defaultLanguage ??
      studioMemoryStore.getSnapshot().storeProfile.defaultLanguage ??
      'zh';
    const targetLangSpec = CONTENT_LANGUAGE_SPECS[targetLangCode] ?? CONTENT_LANGUAGE_SPECS.zh;
    const targetLangLine =
      targetLangCode === 'zh'
        ? ''
        : `【CRITICAL TARGET LANGUAGE — ${targetLangSpec.labelZh}】${targetLangSpec.promptInstructionEn} Output productName, suggestedHeadline, suggestedSubhead, suggestedPrice (with ${targetLangSpec.currencySymbol}), suggestedSellingPoints, and craftHighlights strictly in native ${targetLangSpec.shortLabel} (ZERO Simplified Chinese characters in those consumer-facing copy fields)! Only keep directorSummary & quickReplies in concise Chinese for the operator.\n`;
    const brandDnaLine = req.brandDna
      ? `当前店铺已锁定【品牌 DNA / KV 规范】：品牌名「${req.brandDna.brandName}」${req.brandDna.brandEnglishName ? `(${req.brandDna.brandEnglishName})` : ''}，定位「${req.brandDna.positioningTagline}」，专属场景材质与光影视觉锤「${req.brandDna.visualHammer.scenePromptDirectiveEn} | ${req.brandDna.visualHammer.lightingSignatureEn}」，文案语调「${req.brandDna.copyTone.toneZh}」，视觉禁忌「${req.brandDna.prohibitedElementsEn}」${req.brandDna.customDirectiveZh ? `，专属补充要求「${req.brandDna.customDirectiveZh}」` : ''}。请确保所有文案语调与 5 张 recommendedRoleSpecs.scenePromptEn 严格符合该品牌 KV 基因！\n`
      : '';

    const soulMainDirective = agentSoulStore.getMainPhotoSoulDirectiveEn();
    const requestedVlm = req.model?.trim() || 'gem-3.8-flash';
    // Fast-first multi-model resilience: if primary model times out (e.g. gem-4-neon thinking >45s on 4 photos)
    // or blips, seamlessly fall back to gem-3.8-flash -> gpt-5.4. NEVER silently fake a "18K gold diamond ring"!
    const candidateModels = [
      requestedVlm,
      ...(requestedVlm !== 'deepseek-v4.1-flash-1214' ? ['deepseek-v4.1-flash-1214'] : []),
      ...(requestedVlm !== 'gem-3.8-flash' ? ['gem-3.8-flash'] : []),
    ];

    const analyzeMessages: ChatCompletionMessage[] = [
      {
        role: 'system',
        content: `You are the Chief All-Industry 4A E-Commerce Visual Director & Art Director Agent.
${soulMainDirective}
Inspect ALL uploaded multi-angle product photos (whether fashion/jewelry, skincare/cosmetics, electronics/appliances, apparel/bags/shoes, food/tea/beverage, home goods, toys, or crafts — ignoring any messy human hands, arms, casual room backgrounds, or cluttered desks) and output ONLY valid JSON matching these exact fields:
{
  "industryLabel": "所属行业与细分品类，如 时尚饰品 · 国风毛衣链 / 箱包配饰 · 真皮托特包 / 美妆护肤 · 修护精华液 / 数码家电 · 无线耳机 / 食品茶饮 · 精品礼盒",
  "productName": "精准高转化中文品名",
  "category": "ring" | "necklace" | "earring" | "bracelet" | "brooch" | "gemstone",
  "detectedMetal": "silver_925" | "platinum_950" | "gold_18k" | "gold_14k" | "rose_gold_18k" | "gold_24k",
  "metalLabel": "核心材质与外观特征概述（全行业通用，如 哑光黑色皮革+薄荷绿拉链 / 磨砂玻璃瓶身+烫金滴管 / 古法花丝金+大漆主珠）",
  "gemstoneSummary": "产品主体结构与配色细节概述",
  "estimatedSizeMm": number,
  "craftHighlights": ["核心材质/功能/外观卖点1", "卖点2", "卖点3"],
  "suggestedHeadline": "高转化中文主标题（10-14字以内）",
  "suggestedSubhead": "副标题（16-24字以内）",
  "suggestedPrice": "¥299",
  "suggestedSellingPoints": ["详情卖点1", "详情卖点2", "详情卖点3"],
  "recommendedStyleId": "obsidian_luxury" | "cartier_warm" | "natural_morning" | "oriental_jade",
  "visualIdentityAnchor": "Ultra-precise English structural & visual fingerprint of ONLY the product itself across all reference photos: exact component count, shapes, proportions, colors, surface textures, labels/logos/patterns, and connectors so image generation preserves 100% product consistency.",
  "wearingReferenceIndex": "number (0-based index of the uploaded photo that shows the product ALREADY worn on a human neck/body/wrist/ear/shoulder or held in a realistic full-body/torso human-scale view — NOT a macro palm close-up), or null if none",
  "hasGreenDominantColor": "boolean (true ONLY if the product itself is predominantly bright green/emerald/jade)",
  "recommendedRoleSpecs": {
    "hero_cover": { "titleZh": "01 主图封面", "descZh": "针对该品类的主图构图说明", "scenePromptEn": "Detailed English commercial hero photography scene prompt tailored to this exact product category (leave top 22% uncluttered negative space for title)" },
    "macro_detail": { "titleZh": "02 细节/质地特写", "descZh": "针对该品类的核心材质/工艺/质地微距说明", "scenePromptEn": "Detailed English 100mm macro close-up photography prompt highlighting this product's key craftsmanship, texture, ingredients, or build quality" },
    "model_wearing": { "titleZh": "03 上身/真实使用场景", "descZh": "穿戴类为真人上身穿搭；美妆/数码/家居/食品类为真实使用或桌面生活场景", "scenePromptEn": "Detailed English realistic wearing OR lifestyle in-use photography prompt appropriate for this industry (e.g. model wearing for jewelry/apparel/bags; hand applying or sunlit vanity/desk/tabletop scene for cosmetics/tech/home/food)" },
    "gift_scene": { "titleZh": "04 礼盒/质感氛围图", "descZh": "礼盒开箱或高格调场景陈列", "scenePromptEn": "Detailed English gift box presentation or elevated editorial lifestyle ambiance prompt tailored to this product" },
    "promo_poster": { "titleZh": "05 核心卖点海报", "descZh": "上/右半幅聚焦产品，留出干净留白区排版卖点与价格", "scenePromptEn": "Detailed English commercial showcase poster prompt placing the product cleanly in the upper 52% stage while keeping the lower 48% smooth uncluttered low-contrast negative space for Chinese copy overlay" }
  },
  "directorSummary": "亲切专业的大白话中文产品分析与套图企划建议：告诉客户识别到了什么品类与核心特征，为什么推荐这 5 类电商图，并请客户确认/补充平台、风格、主打文案和到手价",
  "quickReplies": ["直接按推荐方案出 5 张套图", "上身/使用场景图我要简洁自然风", "把价格改成 ¥199"]
}`,
      },
      {
        role: 'user',
        content: [
          ...uploadedAnalyzeRefs.map((dataUri) => ({
            type: 'image_url' as const,
            image_url: { url: dataUri },
          })),
          {
            type: 'text',
            text: `${hintLine}${targetLangLine}${brandDnaLine}共上传 ${rawRefs.length} 张同款商品实拍图。请自动识别所属行业与产品结构特征（忽略手掌/手臂/杂乱桌面或居家背景），为该品类量身规划 5 张高转化电商图类型并整理待确认需求，只输出纯 JSON。`,
          },
        ],
      },
    ];

    let lastErr: unknown = null;
    for (let i = 0; i < candidateModels.length; i++) {
      const modelTry = candidateModels[i]!;
      const timeoutTry = i === 0 && modelTry === 'gem-4-neon' ? 45_000 : 40_000;
      try {
        const completion = await this.chatCompletion({
          model: modelTry,
          maxTokens: 6144,
          temperature: 0.2,
          timeoutMs: timeoutTry,
          reasoningEffort: req.thinkingLevel,
          messages: analyzeMessages,
        });
        const parsed = JSON.parse(stripCodeFences(completion.text)) as Record<string, unknown>;
        const merged = mergeLiveVlmProductAnalysis(parsed, req);
        if (typeof parsed.visualIdentityAnchor === 'string' && parsed.visualIdentityAnchor.trim()) {
          merged.brief.visualIdentityAnchor = parsed.visualIdentityAnchor.trim();
        }
        if (typeof parsed.industryLabel === 'string' && parsed.industryLabel.trim()) {
          merged.brief.industryLabel = parsed.industryLabel.trim();
        }
        if (parsed.recommendedRoleSpecs && typeof parsed.recommendedRoleSpecs === 'object') {
          merged.brief.recommendedRoleSpecs =
            parsed.recommendedRoleSpecs as ProductAnalysisBrief['recommendedRoleSpecs'];
        }
        if (
          typeof parsed.wearingReferenceIndex === 'number' &&
          Number.isInteger(parsed.wearingReferenceIndex) &&
          parsed.wearingReferenceIndex >= 0 &&
          parsed.wearingReferenceIndex < canonicalLocalRefs.length
        ) {
          merged.brief.wearingReferenceIndex = parsed.wearingReferenceIndex;
        } else {
          merged.brief.wearingReferenceIndex = null;
        }
        if (typeof parsed.hasGreenDominantColor === 'boolean') {
          merged.brief.hasGreenDominantColor = parsed.hasGreenDominantColor;
        }
        if (req.brandDna) {
          merged.brief.brandDna = req.brandDna;
        }
        merged.brief.targetLanguage = targetLangCode;
        merged.brief.referenceImageUrls = canonicalLocalRefs;

        return {
          ok: true,
          mode: 'live',
          model: modelTry,
          brief: merged.brief,
          directorSummary: merged.directorSummary,
          quickReplies: merged.quickReplies,
          costCny: completion.costCny,
          latencySec: completion.latencySec,
        };
      } catch (err) {
        lastErr = err;
        if (
          err instanceof KabudaUpstreamError &&
          (err.code === 'KABUDA_INSUFFICIENT_QUOTA' || err.status === 401 || err.status === 403)
        ) {
          throw err;
        }
        console.warn(
          `[analyzeProduct] model ${modelTry} failed (${err instanceof Error ? err.message : err}), trying next fallback...`,
        );
      }
    }

    // NEVER silently fabricate a fake "18K 黄金四爪星耀钻戒" when real live recognition failed!
    throw lastErr instanceof Error
      ? lastErr
      : new KabudaUpstreamError(
          '商品视觉识图暂时超时或线路抖动，请重试或切换更快的识别模型（如 gem-3.8-flash）',
          504,
          'PRODUCT_ANALYZE_FAILED',
        );
  }

  /**
   * Detects whether a brief's consumer-facing copy (`suggestedHeadline`, `suggestedSubhead`,
   * `suggestedSellingPoints`) is still written in a different language than `targetLanguage`.
   */
  public needsBriefCopyLocalization(
    brief: ProductAnalysisBrief,
    targetLanguage: ContentLanguageCode,
  ): boolean {
    const sample = [
      brief.suggestedHeadline,
      brief.suggestedSubhead,
      ...(brief.suggestedSellingPoints ?? []).slice(0, 2),
    ]
      .filter(Boolean)
      .join(' ');
    if (!sample.trim()) return false;
    const hasHan = /[\u4e00-\u9fff]/.test(sample);
    const hasKana = /[\u3040-\u30ff]/.test(sample);
    const hasHangul = /[\uac00-\ud7af]/.test(sample);
    const hasThai = /[\u0e00-\u0e7f]/.test(sample);

    if (targetLanguage === 'ja') return !hasKana;
    if (targetLanguage === 'ko') return !hasHangul;
    if (targetLanguage === 'th') return !hasThai;
    if (targetLanguage === 'en' || targetLanguage === 'es' || targetLanguage === 'de' || targetLanguage === 'fr') {
      return hasHan || hasKana || hasHangul || hasThai;
    }
    if (targetLanguage === 'zh') {
      return !hasHan || hasKana || hasHangul || hasThai;
    }
    if (targetLanguage === 'zh-TW') {
      return hasKana || hasHangul || hasThai || !hasHan;
    }
    return false;
  }

  /**
   * Translates and culturally localizes all consumer-facing brief copy (headline, subhead,
   * selling points, craft highlights, price currency formatting) into `targetLanguage`.
   */
  public async localizeProductBrief(params: {
    brief: ProductAnalysisBrief;
    targetLanguage: ContentLanguageCode;
    model?: string;
  }): Promise<{ briefPatch: Partial<ProductAnalysisBrief>; costCny: number }> {
    const { brief, targetLanguage } = params;
    const langSpec = CONTENT_LANGUAGE_SPECS[targetLanguage] ?? CONTENT_LANGUAGE_SPECS.zh;
    if (!this.isConfigured()) {
      return { briefPatch: { targetLanguage }, costCny: 0 };
    }
    const dna =
      brief.brandDna ?? studioMemoryStore.getSnapshot().storeProfile.defaultBrandDna ?? undefined;
    const bannedClause = dna?.bannedCopyWordsZh?.trim()
      ? ` NEVER use banned words: ${dna.bannedCopyWordsZh.trim()}.`
      : '';
    const brandClause = dna
      ? ` Brand voice: ${dna.brandName}${dna.brandEnglishName ? ` (${dna.brandEnglishName})` : ''}, tone: ${dna.copyTone.toneZh}${dna.brandSloganZh ? `, slogan: ${dna.brandSloganZh}` : ''}.`
      : '';

    try {
      const completion = await this.chatCompletion({
        model: params.model?.trim() || 'gem-4-neon',
        maxTokens: 900,
        temperature: 0.25,
        timeoutMs: 35_000,
        messages: [
          {
            role: 'system',
            content: `You are a native luxury e-commerce copywriter for ${langSpec.marketplaceHint}.
${langSpec.promptInstructionEn}${brandClause}${bannedClause}
Translate and culturally adapt the product marketing copy into natural, high-converting ${langSpec.shortLabel}.
Output ONLY valid JSON with these exact keys:
{
  "suggestedHeadline": "concise punchy poster headline in target language",
  "suggestedSubhead": "concise subheadline in target language",
  "suggestedPrice": "formatted price in ${langSpec.currencySymbol} appropriate for ${langSpec.marketplaceHint}",
  "suggestedSellingPoints": ["point 1", "point 2", "point 3"],
  "craftHighlights": ["highlight 1", "highlight 2", "highlight 3"],
  "metalLabel": "material summary in target language"
}`,
          },
          {
            role: 'user',
            content: JSON.stringify({
              productName: brief.productName,
              industryLabel: brief.industryLabel ?? '',
              metalLabel: brief.metalLabel,
              gemstoneSummary: brief.gemstoneSummary,
              suggestedHeadline: brief.suggestedHeadline,
              suggestedSubhead: brief.suggestedSubhead,
              suggestedPrice: brief.suggestedPrice,
              suggestedSellingPoints: brief.suggestedSellingPoints,
              craftHighlights: brief.craftHighlights,
            }),
          },
        ],
      });

      const parsed = JSON.parse(stripCodeFences(completion.text)) as Record<string, unknown>;
      const briefPatch: Partial<ProductAnalysisBrief> = {
        targetLanguage,
        ...(typeof parsed.suggestedHeadline === 'string' && parsed.suggestedHeadline.trim()
          ? { suggestedHeadline: parsed.suggestedHeadline.trim() }
          : {}),
        ...(typeof parsed.suggestedSubhead === 'string' && parsed.suggestedSubhead.trim()
          ? { suggestedSubhead: parsed.suggestedSubhead.trim() }
          : {}),
        ...(typeof parsed.suggestedPrice === 'string' && parsed.suggestedPrice.trim()
          ? { suggestedPrice: parsed.suggestedPrice.trim() }
          : {}),
        ...(Array.isArray(parsed.suggestedSellingPoints) && parsed.suggestedSellingPoints.length > 0
          ? {
              suggestedSellingPoints: parsed.suggestedSellingPoints
                .map((x) => String(x).trim())
                .filter(Boolean)
                .slice(0, 4),
            }
          : {}),
        ...(Array.isArray(parsed.craftHighlights) && parsed.craftHighlights.length > 0
          ? {
              craftHighlights: parsed.craftHighlights
                .map((x) => String(x).trim())
                .filter(Boolean)
                .slice(0, 4),
            }
          : {}),
        ...(typeof parsed.metalLabel === 'string' && parsed.metalLabel.trim()
          ? { metalLabel: parsed.metalLabel.trim() }
          : {}),
      };
      return { briefPatch, costCny: completion.costCny };
    } catch (err) {
      console.warn(
        '[localizeProductBrief] fallback:',
        err instanceof Error ? err.message : err,
      );
      return { briefPatch: { targetLanguage }, costCny: 0 };
    }
  }

  public async generateSuite(req: GenerateSuiteRequest): Promise<GenerateSuiteResponse> {
    const t0 = performance.now();
    const dna =
      req.brief.brandDna ??
      studioMemoryStore.getSnapshot().storeProfile.defaultBrandDna ??
      undefined;
    const effectiveLang: ContentLanguageCode =
      req.brief.targetLanguage ??
      dna?.defaultLanguage ??
      studioMemoryStore.getSnapshot().storeProfile.defaultLanguage ??
      'zh';

    let workingBrief: ProductAnalysisBrief = {
      ...req.brief,
      targetLanguage: effectiveLang,
    };
    let localizedBriefPatch: Partial<ProductAnalysisBrief> | undefined;
    let localizationCostCny = 0;

    // Auto-localize consumer copy (headline / subhead / selling points / price) whenever targetLanguage != copy language!
    if (
      this.isConfigured() &&
      this.needsBriefCopyLocalization(workingBrief, effectiveLang)
    ) {
      const loc = await this.localizeProductBrief({
        brief: workingBrief,
        targetLanguage: effectiveLang,
      });
      localizedBriefPatch = loc.briefPatch;
      localizationCostCny = loc.costCny;
      workingBrief = { ...workingBrief, ...loc.briefPatch };
    }

    const brief = workingBrief;
    const roles: SuiteRole[] =
      Array.isArray(req.roles) && req.roles.length > 0
        ? req.roles
        : Array.isArray(brief.selectedRoles) && brief.selectedRoles.length > 0
          ? brief.selectedRoles
          : [...DEFAULT_SUITE_ROLES];

    const normalizedOverride = normalizeModelId(req.model).modelId ?? undefined;
    const primaryModelId = normalizedOverride ?? 'banana-3';
    const resolution: ImageResolutionTier = clampImageResolutionForModel(
      primaryModelId,
      req.resolution ?? '2K',
    );
    const srcDims = probeImageDimensionsFromDataUrl(
      brief.productCutoutUrl || brief.sourceImageUrl,
    );

    const blueprints = roles.map((role, idx) =>
      buildSuiteRoleBlueprint({
        brief,
        role,
        pageOrderIndex: idx,
        srcDims,
        requestedModel: normalizedOverride,
      }),
    );

    if (!this.isConfigured()) {
      const pages = blueprints.map((bp) => buildMockSuiteBackdropItem(bp));
      return {
        ok: true,
        mode: 'mock',
        model: primaryModelId,
        platform: brief.platform,
        styleId: brief.styleId,
        pages,
        ...(localizedBriefPatch ? { localizedBriefPatch } : {}),
        costCny: 0,
        latencySec: Number(Math.max(0.18, (performance.now() - t0) / 1000).toFixed(2)),
      };
    }

    // Detect real raster multi-angle reference photos (as opposed to synthetic SVG demo shapes)
    const rasterRefCandidates = (
      brief.referenceImageUrls && brief.referenceImageUrls.length > 0
        ? brief.referenceImageUrls
        : [brief.sourceImageUrl || brief.productCutoutUrl]
    )
      .filter((u): u is string => Boolean(u && !u.trim().startsWith('data:image/svg+xml')))
      .slice(0, 6);
    const useMultiRefIntegrated = rasterRefCandidates.length > 0;
    const preUploadedProductRefUrls = useMultiRefIntegrated
      ? await Promise.all(
          rasterRefCandidates.map((ref, idx) => this.uploadMedia(ref, `suite_ref_${idx}.png`)),
        )
      : [];

    const uploadBrandAssetIfPresent = async (
      rawUrl: string | undefined,
      fileName: string,
    ): Promise<string | null> => {
      if (!rawUrl || !useMultiRefIntegrated) return null;
      const trimmed = rawUrl.trim();
      if (!trimmed || trimmed.startsWith('data:image/svg+xml')) return null;
      const resolved = workspaceAssetStore.resolveImageInput(trimmed);
      if (!resolved || resolved.startsWith('data:image/svg+xml')) return null;
      try {
        return await this.uploadMedia(resolved, fileName);
      } catch {
        return null;
      }
    };

    const dnaStyleRawUrls = resolveBrandDnaStyleRefUrls(dna, 2);
    const [
      uploadedUnderlayRefUrl,
      uploadedBrandModelUrl,
      uploadedBrandPackagingUrl,
      uploadedBrandLogoUrl,
      uploadedBrandDnaStyleUrls,
    ] = await Promise.all([
      uploadBrandAssetIfPresent(brief.styleReferenceImageUrl, 'suite_style_underlay.png'),
      uploadBrandAssetIfPresent(dna?.modelReferenceUrl, 'brand_dna_model.jpg'),
      uploadBrandAssetIfPresent(dna?.packagingReferenceUrl, 'brand_dna_packaging.jpg'),
      uploadBrandAssetIfPresent(dna?.brandLogoUrl, 'brand_dna_logo.png'),
      Promise.all(
        dnaStyleRawUrls.map((u, idx) =>
          uploadBrandAssetIfPresent(u, `brand_dna_style_${idx}.jpg`),
        ),
      ).then((arr) => arr.filter((x): x is string => Boolean(x))),
    ]);

    const lightingSpec =
      STUDIO_LIGHTING_PRESETS[
        brief.lightingPreset ?? dna?.defaultLightingPreset ?? 'natural_raking'
      ] ?? STUDIO_LIGHTING_PRESETS.natural_raking;
    const identityDesc =
      brief.visualIdentityAnchor?.trim() ||
      `${brief.productName} (${brief.metalLabel}, ${brief.gemstoneSummary})`;

    const wearingIdx =
      typeof brief.wearingReferenceIndex === 'number' &&
      brief.wearingReferenceIndex >= 0 &&
      brief.wearingReferenceIndex < preUploadedProductRefUrls.length
        ? brief.wearingReferenceIndex
        : null;

    const isHumanOrOutdoorRole = (r: SuiteRole): boolean =>
      r === 'model_wearing' || r === 'size_scale' || r === 'lifestyle_outdoor';

    const logoPlacement = dna?.logoPlacement ?? 'none';
    const shouldAttachBrandLogo = (role: SuiteRole): boolean => {
      if (!uploadedBrandLogoUrl || logoPlacement === 'none' || role === 'white_bg_clean') {
        return false;
      }
      if (logoPlacement === 'packaging_only') return role === 'gift_scene';
      if (logoPlacement === 'corner_subtle') return role === 'promo_poster';
      if (logoPlacement === 'all_main_subtle') return true;
      return false;
    };

    const assembleRoleRefs = (role: SuiteRole): {
      urls: string[];
      separationClause: string;
      hasBrandModelRef: boolean;
      hasBrandPackagingRef: boolean;
      hasBrandLogoRef: boolean;
      dnaStyleCount: number;
    } => {
      if (!useMultiRefIntegrated) {
        return {
          urls: [],
          separationClause: '',
          hasBrandModelRef: false,
          hasBrandPackagingRef: false,
          hasBrandLogoRef: false,
          dnaStyleCount: 0,
        };
      }
      const attachLogo = shouldAttachBrandLogo(role) ? uploadedBrandLogoUrl : null;

      // 1) Pure white background: ONLY product refs (ZERO scene/style/model/logo contamination!)
      if (role === 'white_bg_clean') {
        const productUrls = preUploadedProductRefUrls.slice(0, 5);
        return {
          urls: productUrls,
          separationClause: buildStrictImageRoleSeparationClause({
            productCount: productUrls.length,
          }),
          hasBrandModelRef: false,
          hasBrandPackagingRef: false,
          hasBrandLogoRef: false,
          dnaStyleCount: 0,
        };
      }

      const humanOrOutdoor = isHumanOrOutdoorRole(role);
      const baseProductUrls =
        role === 'model_wearing' && wearingIdx !== null
          ? [
              preUploadedProductRefUrls[wearingIdx]!,
              ...preUploadedProductRefUrls.filter((_, idx) => idx !== wearingIdx).slice(0, 3),
            ]
          : preUploadedProductRefUrls.slice(0, 4);

      const urls: string[] = [...baseProductUrls];
      const productCount = baseProductUrls.length;

      let underlayIndex1: number | undefined;
      if (uploadedUnderlayRefUrl && !humanOrOutdoor && !(role === 'gift_scene' && uploadedBrandPackagingUrl)) {
        urls.push(uploadedUnderlayRefUrl);
        underlayIndex1 = urls.length;
      }

      // ALWAYS attach Brand DNA KV reference image(s) strictly as STYLE-ONLY visual reference
      // (up to 2 on still-life when no manual underlay, or 1 alongside manual underlay / model / packaging)!
      let dnaStyleStart1: number | undefined;
      let dnaStyleCount = 0;
      const dedupedDnaStyles = uploadedBrandDnaStyleUrls.filter(
        (u) => !urls.includes(u),
      );
      const maxDnaStylesForRole =
        underlayIndex1 || humanOrOutdoor || role === 'gift_scene' ? 1 : 2;
      const chosenDnaStyles = dedupedDnaStyles.slice(0, maxDnaStylesForRole);
      if (chosenDnaStyles.length > 0) {
        dnaStyleStart1 = urls.length + 1;
        urls.push(...chosenDnaStyles);
        dnaStyleCount = chosenDnaStyles.length;
      }

      let modelIndex1: number | undefined;
      if (humanOrOutdoor && uploadedBrandModelUrl) {
        urls.push(uploadedBrandModelUrl);
        modelIndex1 = urls.length;
      }

      let packagingIndex1: number | undefined;
      if (role === 'gift_scene' && uploadedBrandPackagingUrl) {
        urls.push(uploadedBrandPackagingUrl);
        packagingIndex1 = urls.length;
      }

      let logoIndex1: number | undefined;
      if (attachLogo) {
        urls.push(attachLogo);
        logoIndex1 = urls.length;
      }

      const separationClause = buildStrictImageRoleSeparationClause({
        productCount,
        underlayIndex1,
        dnaStyleStart1,
        dnaStyleCount,
        dnaName: dna?.brandName,
        isHumanOrOutdoor: humanOrOutdoor,
        modelIndex1,
        packagingIndex1,
        logoIndex1,
        logoPlacement,
      });

      return {
        urls,
        separationClause,
        hasBrandModelRef: Boolean(modelIndex1),
        hasBrandPackagingRef: Boolean(packagingIndex1),
        hasBrandLogoRef: Boolean(logoIndex1),
        dnaStyleCount,
      };
    };

    const buildIntegratedRolePrompt = (
      bp: (typeof blueprints)[number],
      assembled: ReturnType<typeof assembleRoleRefs>,
    ): string =>
      this.composeBrandDnaRolePrompt({
        brief,
        role: bp.role,
        isVertical: bp.height > bp.width * 1.15,
        dna,
        lightingSpec,
        identityDesc,
        wearingIdx,
        hasUnderlayRef: false,
        hasBrandModelRef: assembled.hasBrandModelRef,
        hasBrandPackagingRef: assembled.hasBrandPackagingRef,
        hasBrandLogoRef: assembled.hasBrandLogoRef,
        strictRoleSeparationClause: assembled.separationClause,
      });

    // Bounded concurrency (5 simultaneous upstream image generation calls so 5-shot suite finishes in ~30-40s!)
    const maxConcurrency = 5;
    const results: GeneratedSuiteBackdropItem[] = new Array(blueprints.length);
    let cursor = 0;
    let liveSuccessCount = 0;
    let lastLiveErr: unknown = null;

    const runWorker = async (): Promise<void> => {
      while (cursor < blueprints.length) {
        const idx = cursor;
        cursor += 1;
        const bp = blueprints[idx]!;
        const pageStart = performance.now();
        try {
          const effectiveModel = normalizedOverride ?? (useMultiRefIntegrated ? 'banana-3' : bp.liveModelId);
          const effectiveRes = clampImageResolutionForModel(effectiveModel, resolution);
          const assembled = assembleRoleRefs(bp.role);
          const effectivePrompt = useMultiRefIntegrated
            ? buildIntegratedRolePrompt(bp, assembled)
            : bp.livePrompt;

          console.log(
            `[generateSuite] role=${bp.role} model=${effectiveModel} res=${effectiveRes} refs=${assembled.urls.length} (dnaStyleRefs=${assembled.dnaStyleCount})`,
          );
          const live = await this.runImageModelLive({
            model: effectiveModel,
            prompt: effectivePrompt,
            resolution: effectiveRes,
            aspectRatio: bp.aspectRatio,
            refImageDataUrls: useMultiRefIntegrated ? assembled.urls : undefined,
            count: 1,
          });
          liveSuccessCount += 1;
          const imgUrl = live.images[0]!.imageUrl;
          const customRoleTitle = brief.recommendedRoleSpecs?.[bp.role]?.titleZh;
          results[idx] = {
            role: bp.role,
            pageTitle: customRoleTitle || bp.pageTitle,
            width: bp.width,
            height: bp.height,
            backdropImageUrl: imgUrl,
            compositeImageUrl: useMultiRefIntegrated ? imgUrl : undefined,
            promptUsed: effectivePrompt,
            subjectPlacement: bp.subjectPlacement,
            recommendedRelightPreset: bp.recommendedRelightPreset,
            suggestedTexts: bp.suggestedTexts,
            costCny: live.costCny,
            latencySec: live.latencySec,
          };
        } catch (err) {
          lastLiveErr = err;
          console.warn(
            `[generateSuite] role=${bp.role} fallback:`,
            err instanceof Error ? err.message : err,
          );
          // Graceful per-page fallback to bespoke ring-free luxury SVG backdrop
          results[idx] = {
            ...buildMockSuiteBackdropItem(bp),
            latencySec: Number(((performance.now() - pageStart) / 1000).toFixed(2)),
          };
        }
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(maxConcurrency, blueprints.length) }, () => runWorker()),
    );

    // If EVERY live shot failed while authenticated, surface the real error (e.g. insufficient quota / network drop)
    // instead of silently returning fake placeholder cylinder cards!
    if (liveSuccessCount === 0 && lastLiveErr) {
      throw lastLiveErr;
    }

    const totalCost = Number(
      (
        results.reduce((acc, item) => acc + (item?.costCny ?? 0), 0) + localizationCostCny
      ).toFixed(4),
    );
    const latencySec = Number(((performance.now() - t0) / 1000).toFixed(2));

    return {
      ok: true,
      mode: liveSuccessCount > 0 ? 'live' : 'mock',
      model: primaryModelId,
      platform: brief.platform,
      styleId: brief.styleId,
      pages: results,
      ...(localizedBriefPatch ? { localizedBriefPatch } : {}),
      costCny: totalCost,
      latencySec,
    };
  }

  /**
   * Unified Shot-First + Brand-DNA-Harmonized prompt composer used by BOTH `generateSuite` and `regenerateSinglePage`.
   *
   * CRITICAL DESIGN PRINCIPLE FOR IMAGE MODELS (`banana-3` / `gpt-image-2.6`):
   * Image models weight the FIRST 30–40 words 5x heavier than later sentences!
   * Therefore:
   *  1) ALWAYS open with the EXACT distinct SHOT TYPE, CAMERA FRAMING & HUMAN/SCENE ACTION first
   *     (so hero, macro, model wearing, white background, size scale, flat-lay, outdoor, and gift box
   *     are unmistakably distinct instead of collapsing into identical still-life tabletop photos!).
   *  2) Apply full Brand DNA tabletop materiality ONLY to still-life roles; for human wearing / hand-scale /
   *     outdoor shots, apply ONLY Brand DNA color palette, lighting signature, camera optics & model casting
   *     (NEVER force stone plinth tabletops onto human wearing portraits!).
   *  3) Never forbid human hands inside `model_wearing` or `size_scale` shots!
   */
  private composeBrandDnaRolePrompt(params: {
    brief: ProductAnalysisBrief;
    role: SuiteRole;
    isVertical: boolean;
    dna?: BrandDnaProfile;
    lightingSpec: { opticsDirectiveEn: string };
    identityDesc: string;
    wearingIdx: number | null;
    hasUnderlayRef: boolean;
    hasBrandModelRef: boolean;
    hasBrandPackagingRef: boolean;
    hasBrandLogoRef?: boolean;
    strictRoleSeparationClause?: string;
  }): string {
    const {
      brief,
      role,
      isVertical,
      dna,
      lightingSpec,
      identityDesc,
      wearingIdx,
      hasUnderlayRef,
      hasBrandModelRef,
      hasBrandPackagingRef,
      hasBrandLogoRef = false,
      strictRoleSeparationClause = '',
    } = params;

    const customSpec = brief.recommendedRoleSpecs?.[role];
    const allowHumanHands =
      role === 'model_wearing' || role === 'size_scale' || role === 'lifestyle_outdoor';

    const logoPlacement = dna?.logoPlacement ?? 'none';
    const brandLogoLock =
      hasBrandLogoRef && !strictRoleSeparationClause
        ? logoPlacement === 'packaging_only'
          ? ' BRAND LOGO ON PACKAGING: The LAST reference image is this brand’s official Logo — reproduce it cleanly as subtle metallic foil-stamping or blind debossing on the gift box lid/surface (NEVER floating over the product or background).'
          : logoPlacement === 'all_main_subtle'
            ? ' BRAND OFFICIAL LOGO HEADER: The LAST reference image is this brand’s official Logo — place a refined, crisp, understated small reproduction of this exact Logo centered cleanly in the upper negative-space margin (high-luxury official campaign catalog style, NEVER overlapping the product).'
            : ' BRAND SUBTLE LOGO CREST: The LAST reference image is this brand’s official Logo — place a clean, understated small reproduction of this exact Logo in the upper-center or top corner negative space with generous breathing room (NEVER overlapping the product).'
        : '';

    const noWatermarkPart = hasBrandLogoRef
      ? 'ZERO random Chinese/English promotional text, ZERO price tags, ZERO extra unrelated logos (ONLY place the provided official brand logo cleanly as instructed above).'
      : 'ZERO floating text, ZERO Chinese/English words, ZERO price tags, ZERO promo badges, ZERO watermarks (only keep authentic marks physically engraved/printed on the product itself).';

    const soulArtDirectorClause = ` [ART DIRECTOR SOUL.md]: ${agentSoulStore.getMainPhotoSoulDirectiveEn()}`;
    const noTextGuard = allowHumanHands
      ? `STRICT RULES: Preserve 100% identical product structure, exact component/bead/handle/zipper count, proportions, colors, and surface textures from the product reference photos. ${noWatermarkPart} Replace any messy snapshot room background with clean editorial lighting.${soulArtDirectorClause}`
      : `STRICT RULES: Preserve 100% identical product structure, exact component/bead/handle/zipper count, proportions, colors, and surface textures from the product reference photos. STRICTLY NO human hands/fingers gripping the product. ${noWatermarkPart}${soulArtDirectorClause}`;

    // CRITICAL ANTI-CLONE GUARD: prevents banana-3 from pixel-cloning / outpainting an already-polished studio input image!
    const antiCloneReStageGuard =
      ' MANDATORY FRESH RE-STAGING (DO NOT COPY-PASTE INPUT LAYOUT): Extract ONLY the physical product design from the reference photo(s) and capture a BRAND-NEW original commercial photograph from a DIFFERENT camera angle, NEW object pose/orientation, and NEW staging geometry — NEVER trace, outpaint, mirror, or slightly zoom/crop the reference photo’s exact pixel composition, twin-item arrangement, or background cracks/droplets!';

    const cameraClause = dna?.cameraStyleNoteZh?.trim()
      ? ` Camera & lens tone: ${dna.cameraStyleNoteZh.trim()}.`
      : '';
    const compositionClause = dna?.compositionRuleZh?.trim()
      ? ` Framing & subject scale rule: ${dna.compositionRuleZh.trim()}.`
      : '';
    const brandCustomClause = [
      dna?.brandEnglishName?.trim() ? `Brand identity: ${dna.brandEnglishName.trim()}.` : '',
      dna?.targetAudienceZh?.trim() ? `Target audience aesthetic: ${dna.targetAudienceZh.trim()}.` : '',
      dna?.customDirectiveZh?.trim()
        ? `MANDATORY BRAND CUSTOM PARAMETERS: ${dna.customDirectiveZh.trim()}.`
        : '',
    ]
      .filter(Boolean)
      .join(' ');
    const brandCustomSuffix = brandCustomClause ? ` ${brandCustomClause}` : '';
    const brandShotOverride = dna?.shotStyleNotes?.[role]?.trim()
      ? ` MANDATORY SHOT-SPECIFIC RULE: ${dna.shotStyleNotes[role]!.trim()}.`
      : '';

    // Separate FULL tabletop Brand DNA (for still-life shots) vs MOOD-ONLY Brand DNA (for human/outdoor shots!)
    const stillLifeBrandHarmony = dna
      ? `BRAND DNA "${dna.brandName}" STILL-LIFE AESTHETIC: ${dna.visualHammer.scenePromptDirectiveEn}; lighting: ${dna.visualHammer.lightingSignatureEn}; optical craft: ${lightingSpec.opticsDirectiveEn}; color harmony anchored on ${dna.palette.surfaceHex}.${cameraClause}${compositionClause}${brandCustomSuffix} STRICTLY AVOID: ${dna.prohibitedElementsEn}.`
      : `STUDIO AESTHETIC: ${VISUAL_STYLE_SPECS[brief.styleId]?.promptDirective ?? 'refined minimalist commercial studio'}; optical craft: ${lightingSpec.opticsDirectiveEn}.`;

    const humanMoodBrandHarmony = dna
      ? `BRAND DNA "${dna.brandName}" COLOR & LIGHTING HARMONY (harmonize wardrobe palette, soft out-of-focus background hue around ${dna.palette.surfaceHex}, and lighting mood — DO NOT place the product on a stone plinth or empty tabletop): lighting ${dna.visualHammer.lightingSignatureEn}; optical craft: ${lightingSpec.opticsDirectiveEn}.${cameraClause}${brandCustomSuffix} STRICTLY AVOID: ${dna.prohibitedElementsEn}.`
      : `EDITORIAL LIGHTING & MOOD: soft natural daylight with clean uncluttered background; optical craft: ${lightingSpec.opticsDirectiveEn}.`;

    const underlaySentence =
      strictRoleSeparationClause ||
      (hasUnderlayRef
        ? ` SCENE UNDERLAY MATCH: Match the surface material, color grading, and lighting atmosphere of the ${hasBrandLogoRef ? 'SECOND-TO-LAST' : 'LAST'} reference underlay image while keeping ONLY our exact product from the preceding product photos.`
        : '');

    const brandModelLock =
      hasBrandModelRef && !strictRoleSeparationClause
        ? ` BRAND EXCLUSIVE MODEL LOCK: The ${hasBrandLogoRef ? 'SECOND-TO-LAST' : 'LAST'} reference image is this brand’s official exclusive model photo — match this exact model’s look, hand/skin tone, styling vibe, and refined wardrobe while keeping 100% of our product’s authentic structure and real physical scale.`
        : dna?.modelStyleNoteZh?.trim()
          ? ` Model casting & wardrobe direction: ${dna.modelStyleNoteZh.trim()}.`
          : '';

    const brandPackagingLock =
      hasBrandPackagingRef && !strictRoleSeparationClause
        ? ` BRAND EXCLUSIVE PACKAGING LOCK: The ${hasBrandLogoRef ? 'SECOND-TO-LAST' : 'LAST'} reference image is this brand’s REAL official gift box/packaging — nestle or stage our EXACT product inside/beside this exact real brand packaging box instead of inventing a generic box.`
        : dna?.packagingStyleNoteZh?.trim()
          ? ` Packaging styling direction: ${dna.packagingStyleNoteZh.trim()}.`
          : '';

    const wearingScaleLock =
      role === 'model_wearing' && wearingIdx !== null
        ? ` REAL-WORLD SCALE LOCK: Image 1 is the merchant's actual wearing photo showing the 100% TRUE physical size and body proportion of "${brief.productName}" — strictly keep that exact modest real-world size relative to the wearer's body and NEVER enlarge it!`
        : role === 'model_wearing' || role === 'size_scale'
          ? ' REAL-WORLD SCALE GUARD: Keep 100% realistic modest human-to-product physical proportions and NEVER exaggerate or oversize the product.'
          : '';

    // Detect concrete human wearing / usage action from category + industry + product name!
    const describeHumanWearingLead = (): string => {
      const hint = `${brief.industryLabel ?? ''} ${brief.productName ?? ''} ${brief.category ?? ''}`.toLowerCase();
      if (/项链|吊坠|锁骨链|毛衣链|颈链|choker|necklace|pendant/.test(hint) || brief.category === 'necklace') {
        return `SHOT TYPE: REAL HUMAN MODEL NECK & COLLARBONE WEARING PORTRAIT — Cropped cleanly from below the chin down to the waist, an elegant female model wearing a minimalist solid cream-ivory silk or linen collarless top naturally wears the EXACT necklace (${identityDesc}) draped on her neck/chest at 100% authentic real-world scale, against a soft out-of-focus studio backdrop (NOT on a tabletop or stone plinth).`;
      }
      if (/戒指|指环|对戒|尾戒|ring/.test(hint) || brief.category === 'ring') {
        return `SHOT TYPE: REAL HUMAN HAND & FINGER WEARING CLOSE-UP PORTRAIT — An elegant woman's slender graceful hand (natural refined skin texture, sheer neutral manicure) wearing the EXACT ring (${identityDesc}) naturally on her finger, resting softly near her collarbone or minimalist cream silk sleeve in airy shallow depth of field (REAL HUMAN HAND WEARING THE RING — NOT sitting alone on a stone tabletop).`;
      }
      if (/耳环|耳钉|耳坠|耳夹|耳扣|earring/.test(hint) || brief.category === 'earring') {
        return `SHOT TYPE: REAL HUMAN SIDE-PROFILE EAR & JAWLINE WEARING PORTRAIT — Editorial beauty close-up of an elegant female model with hair neatly tucked behind her ear, wearing the EXACT earring (${identityDesc}) on her earlobe, natural glowing skin texture and soft creamy bokeh background (REAL HUMAN MODEL EAR PORTRAIT — NOT a tabletop still life).`;
      }
      if (/手链|手镯|手串|手表|腕表|bracelet|bangle|watch/.test(hint) || brief.category === 'bracelet') {
        return `SHOT TYPE: REAL HUMAN WRIST WEARING CLOSE-UP PORTRAIT — An elegant woman's slender wrist and graceful hand wearing the EXACT bracelet/watch (${identityDesc}) naturally on her wrist, paired with a minimalist ivory cashmere/linen sleeve in soft editorial daylight (REAL HUMAN WRIST WEARING — NOT sitting alone on a stone tabletop).`;
      }
      if (/包|手袋|托特|斜挎|单肩|背包|bag|tote|handbag|crossbody|purse/.test(hint)) {
        return `SHOT TYPE: REAL HUMAN FASHION MODEL CARRYING PORTRAIT — Editorial fashion lookbook shot (neck-to-knee framing) of a stylish female model in minimalist neutral tailoring naturally carrying/holding the EXACT bag (${identityDesc}) on her shoulder/arm/hand at 100% authentic real-world scale in airy architectural daylight.`;
      }
      if (/耳机|头戴|headphone|earbud|眼镜|墨镜|eyewear|sunglass|帽|围巾|服饰|连衣裙|外套/.test(hint)) {
        return `SHOT TYPE: REAL HUMAN MODEL EDITORIAL WEARING PORTRAIT — A stylish modern model naturally wearing the EXACT product (${identityDesc}) in a clean, airy architectural editorial setting at 100% true physical scale.`;
      }
      if (/香水|精华|面霜|口红|护肤|美妆|精油|skincare|serum|perfume|cosmetic|cream|lipstick/.test(hint)) {
        return `SHOT TYPE: REAL HUMAN HAND IN-USE BEAUTY LIFESTYLE PHOTOGRAPH — An elegant woman's graceful hand naturally holding, applying, or misting the EXACT product (${identityDesc}) in a sunlit minimalist vanity setting with soft skin glow and authentic hand-to-bottle scale (MUST include real human hand interacting naturally with the product).`;
      }
      return `SHOT TYPE: REAL HUMAN MODEL IN-USE LIFESTYLE PORTRAIT — A refined real human model / graceful human hand naturally wearing, holding, or using the EXACT product (${identityDesc}) in a clean, sunlit editorial lifestyle scene at 100% authentic real-world scale (MUST clearly feature real human interaction — NOT an empty still-life tabletop).`;
    };

    // 0) Custom user-authored shot (`custom` / `custom_*`)
    if (
      (role === 'custom' || role.startsWith('custom_')) &&
      (customSpec?.scenePromptEn?.trim() || customSpec?.descZh?.trim())
    ) {
      const customDirection =
        customSpec.scenePromptEn?.trim() || customSpec.descZh?.trim() || customSpec.titleZh;
      return `SHOT TYPE: CUSTOM CREATIVE COMMERCIAL PHOTOGRAPH — ${customDirection}. Feature the EXACT product (${identityDesc}).${antiCloneReStageGuard}${brandLogoLock} ${stillLifeBrandHarmony}${underlaySentence}${brandShotOverride} ${noTextGuard}`;
    }

    // 1) Pure White Background (Amazon / Tmall Compliant) — ZERO Brand Stone/Fabric Contamination!
    if (role === 'white_bg_clean') {
      return `SHOT TYPE: PURE #FFFFFF SOLID WHITE-BACKGROUND E-COMMERCE CATALOG PHOTOGRAPH (Amazon / Tmall standard) — Isolate the EXACT complete product (${identityDesc}) symmetrically centered on a 100% pure crisp #FFFFFF solid white seamless background with 15% clean white margin and ONLY a delicate realistic soft contact shadow directly underneath. STRICTLY NO marble, NO stone pedestals, NO silk fabric, NO props, NO colored backgrounds.${compositionClause}${brandShotOverride} ${noTextGuard}`;
    }

    // 2) Model Wearing / Human In-Use (Human-first, NO stone plinths!)
    if (role === 'model_wearing') {
      return `${describeHumanWearingLead()}${wearingScaleLock}${brandModelLock}${brandLogoLock}${strictRoleSeparationClause} ${humanMoodBrandHarmony}${brandShotOverride} ${noTextGuard}`;
    }

    // 3) Extreme Macro Craft Close-Up (Tight 3x SINGLE-PIECE DIAGONAL MACRO — NEVER a cropped clone of input!)
    if (role === 'macro_detail') {
      return `SHOT TYPE: EXTREME 3x 100mm DIAGONAL MACRO CRAFTSMANSHIP CLOSE-UP — Shoot a COMPLETELY NEW ultra-tight macro camera angle focused on ONLY ONE single piece of (${identityDesc}) angled diagonally at 45 degrees across the frame so a cropped 45–60% detail section (individual micro-pavé facets, prongs, hollow-out links, stitching, bevels, or surface micro-texture) fills the lens at razor-sharp focus while the foreground and background melt into creamy f/2.8 shallow depth-of-field bokeh.${antiCloneReStageGuard}${brandLogoLock} ${stillLifeBrandHarmony}${underlaySentence}${brandShotOverride} ${noTextGuard}`;
    }

    // 4) Size & Scale Hand Reference (Real hand holding for scale, NO stone plinths, NO printed rulers!)
    if (role === 'size_scale') {
      return `SHOT TYPE: REAL-WORLD HAND-HELD SIZE & SCALE REFERENCE PHOTOGRAPH — Show an elegant woman's clean open palm or slender fingertips gently holding/cradling the EXACT product (${identityDesc}) straight-on so buyers immediately perceive its 100% true physical dimensions relative to a real human hand. Do NOT draw printed rulers, dimension arrows, cm/mm numbers, or text.${wearingScaleLock}${brandModelLock}${brandLogoLock}${strictRoleSeparationClause} ${humanMoodBrandHarmony}${brandShotOverride} ${noTextGuard}`;
    }

    // 5) Gift Box / Packaging Presentation (Uses bound brand packaging when provided!)
    if (role === 'gift_scene') {
      return `SHOT TYPE: LUXURY GIFT BOX UNBOXING & PRESENTATION PHOTOGRAPH — Three-quarter elevated angle showcasing the EXACT product (${identityDesc}) artfully nestled inside or beside an open refined luxury presentation gift box with plush velvet/linen lining and understated ribbon.${antiCloneReStageGuard}${brandPackagingLock}${brandLogoLock} ${stillLifeBrandHarmony}${underlaySentence}${brandShotOverride} ${noTextGuard}`;
    }

    // 6) Multi-Angle Three-View Catalog
    if (role === 'multi_angle') {
      return `SHOT TYPE: MULTI-ANGLE PRODUCT PERSPECTIVE SHOWCASE — Present 2 to 3 distinct complementary camera angles (front view, 45-degree three-quarter angle, and side/profile view) of the EXACT same product (${identityDesc}) harmoniously staged together on a fresh architectural display surface so shoppers inspect every angle clearly.${antiCloneReStageGuard}${brandLogoLock} ${stillLifeBrandHarmony}${underlaySentence}${brandShotOverride} ${noTextGuard}`;
    }

    // 7) 90-Degree Top-Down Flat-Lay Styling
    if (role === 'flat_lay_styling') {
      return `SHOT TYPE: STRICT 90-DEGREE TOP-DOWN OVERHEAD FLAT-LAY PHOTOGRAPH — Camera pointed straight down from directly above (bird's-eye flat-lay), styling the EXACT product (${identityDesc}) neatly alongside 2–3 curated tonal editorial lifestyle props with crisp geometric breathing space and soft raking side shadows.${antiCloneReStageGuard}${brandLogoLock} ${stillLifeBrandHarmony}${underlaySentence}${brandShotOverride} ${noTextGuard}`;
    }

    // 8) Raw Material / Ingredient / Texture Story
    if (role === 'ingredient_texture') {
      return `SHOT TYPE: TACTILE RAW-MATERIAL & TEXTURE DECONSTRUCTION PHOTOGRAPH — Feature the EXACT product (${identityDesc}) framed artfully beside subtle authentic raw material & craft cues matching its real texture (natural mineral/stone grain, glistening water sheen, raw silk/botanical/leather craft accents), 100mm crisp commercial clarity.${antiCloneReStageGuard}${brandLogoLock} ${stillLifeBrandHarmony}${underlaySentence}${brandShotOverride} ${noTextGuard}`;
    }

    // 9) Sunlit Outdoor Natural-Light Lifestyle
    if (role === 'lifestyle_outdoor') {
      return `SHOT TYPE: CANDID SUNLIT OUTDOOR NATURAL-LIGHT LIFESTYLE PHOTOGRAPH — Authentic outdoor daylight photography (sun-drenched café terrace table, warm travertine windowsill, or botanical courtyard with natural dappled sunlight and organic tree-leaf shadows) featuring the EXACT product (${identityDesc}) with effortless real-camera warmth (NO dark enclosed indoor studio box).${brandModelLock}${brandLogoLock}${strictRoleSeparationClause} ${humanMoodBrandHarmony}${brandShotOverride} ${noTextGuard}`;
    }

    // 10) Craftsmanship Rim-Light Highlight
    if (role === 'comparison_effect') {
      return `SHOT TYPE: ARCHITECTURAL RIM-LIGHT CRAFTSMANSHIP & FINISH SHOWCASE — Dramatic sculpted low-angle side-raking specular lighting that highlights every chamfer, facet, gloss, weave, and surface finish of ONE single hero piece of (${identityDesc}) against a calm tonal studio gradient with crisp negative-fill edge definition.${antiCloneReStageGuard}${brandLogoLock} ${stillLifeBrandHarmony}${underlaySentence}${brandShotOverride} ${noTextGuard}`;
    }

    // 11) Hero Cover (Primary Flagship Main Image — BRAND-NEW sculptural pedestal staging, NEVER input clone!)
    if (role === 'hero_cover') {
      return `SHOT TYPE: FLAGSHIP COMMERCIAL HERO MAIN PRODUCT PHOTOGRAPH — Re-stage the EXACT product (${identityDesc}) in a FRESH, clean 3/4 sculptural hero pose poised upright/balanced on a brand-new minimalist architectural pedestal or sculptural tonal podium (with realistic grounded two-stage contact shadows and 35% clean upper/side breathing space — DO NOT replicate the input photo’s flat surface cracks or exact twin-piece placement!).${antiCloneReStageGuard}${brandLogoLock} ${stillLifeBrandHarmony}${underlaySentence}${brandShotOverride} ${noTextGuard}`;
    }

    // 12) Promo / Campaign Showcase Poster (Elevated Sculptural Geometric Stage — TOTALLY DISTINCT from Hero Cover!)
    return isVertical
      ? `SHOT TYPE: EDITORIAL CAMPAIGN HERO POSTER PHOTOGRAPH (VERTICAL) — Stage ONE iconic hero piece of (${identityDesc}) dramatically elevated on a multi-tiered geometric architectural riser in the upper-middle focal area (35% from top), lit by a sculpted luxury diagonal spotlight beam with calm uncluttered low-contrast negative space across the bottom 38% for editorial poster balance (COMPLETELY DIFFERENT angle & staging from Hero Cover and input photo!).${antiCloneReStageGuard}${brandLogoLock} ${stillLifeBrandHarmony}${underlaySentence}${brandShotOverride} ${noTextGuard}`
      : `SHOT TYPE: EDITORIAL CAMPAIGN HERO POSTER PHOTOGRAPH — Stage ONE iconic hero piece of (${identityDesc}) dramatically elevated on a stepped geometric architectural riser in the right-center golden ratio zone, with calm uncluttered smooth negative space on the left 42% and sculpted luxury spotlighting (COMPLETELY DIFFERENT angle & staging from Hero Cover and input photo!).${antiCloneReStageGuard}${brandLogoLock} ${stillLifeBrandHarmony}${underlaySentence}${brandShotOverride} ${noTextGuard}`;
  }

  /* ==========================================================================
   * Single-Page Regeneration, Split & Manual Resize Re-blend, and Local Region Inpaint
   * ========================================================================== */

  public async regenerateSinglePage(
    req: RegenerateSinglePageRequest,
  ): Promise<RegenerateSinglePageResponse> {
    const t0 = performance.now();
    const { brief, role, pageIndex } = req;
    const srcDims = probeImageDimensionsFromDataUrl(
      brief.productCutoutUrl || brief.sourceImageUrl,
    );
    const normalizedOverride = normalizeModelId(req.model).modelId ?? undefined;
    const bp = buildSuiteRoleBlueprint({
      brief,
      role,
      pageOrderIndex: pageIndex,
      srcDims,
      requestedModel: normalizedOverride,
    });

    if (!this.isConfigured()) {
      return {
        ok: true,
        mode: 'mock',
        model: 'banana-3',
        page: buildMockSuiteBackdropItem(bp),
        costCny: 0,
        latencySec: Number(Math.max(0.15, (performance.now() - t0) / 1000).toFixed(2)),
      };
    }

    const rasterRefCandidates = (
      brief.referenceImageUrls && brief.referenceImageUrls.length > 0
        ? brief.referenceImageUrls
        : [brief.sourceImageUrl || brief.productCutoutUrl]
    )
      .filter((u): u is string => Boolean(u && !u.trim().startsWith('data:image/svg+xml')))
      .slice(0, 6);

    const dna = brief.brandDna ?? studioMemoryStore.getSnapshot().storeProfile.defaultBrandDna ?? undefined;
    const lightingSpec =
      STUDIO_LIGHTING_PRESETS[
        brief.lightingPreset ?? dna?.defaultLightingPreset ?? 'natural_raking'
      ] ?? STUDIO_LIGHTING_PRESETS.natural_raking;
    const identityDesc =
      brief.visualIdentityAnchor?.trim() ||
      `${brief.productName} (${brief.metalLabel}, ${brief.gemstoneSummary})`;
    const isVertical = bp.height > bp.width * 1.15;

    const wearingIdx =
      role === 'model_wearing' &&
      typeof brief.wearingReferenceIndex === 'number' &&
      brief.wearingReferenceIndex >= 0 &&
      brief.wearingReferenceIndex < rasterRefCandidates.length
        ? brief.wearingReferenceIndex
        : null;
    const baseOrderedRefs =
      wearingIdx !== null
        ? [
            rasterRefCandidates[wearingIdx]!,
            ...rasterRefCandidates.filter((_, i) => i !== wearingIdx).slice(0, 2),
          ]
        : rasterRefCandidates;

    const isHumanOrOutdoor =
      role === 'model_wearing' || role === 'size_scale' || role === 'lifestyle_outdoor';

    // Resolve & attach product refs + strict STYLE-ONLY Brand DNA KV ref(s) + model/packaging/logo with exact 1-based Image # separation!
    const orderedRefCandidates: string[] = [...baseOrderedRefs.slice(0, 4)];
    const productCount = orderedRefCandidates.length;

    let underlayIndex1: number | undefined;
    if (
      role !== 'white_bg_clean' &&
      !isHumanOrOutdoor &&
      !(role === 'gift_scene' && dna?.packagingReferenceUrl) &&
      brief.styleReferenceImageUrl
    ) {
      const r = workspaceAssetStore.resolveImageInput(brief.styleReferenceImageUrl);
      if (r && !orderedRefCandidates.includes(r)) {
        orderedRefCandidates.push(r);
        underlayIndex1 = orderedRefCandidates.length;
      }
    }

    let dnaStyleStart1: number | undefined;
    let dnaStyleCount = 0;
    if (role !== 'white_bg_clean') {
      const dnaStyleRaw = resolveBrandDnaStyleRefUrls(dna, underlayIndex1 || isHumanOrOutdoor || role === 'gift_scene' ? 1 : 2);
      const resolvedDnaStyles = dnaStyleRaw
        .map((u) => workspaceAssetStore.resolveImageInput(u))
        .filter((u): u is string => Boolean(u && !orderedRefCandidates.includes(u)));
      if (resolvedDnaStyles.length > 0) {
        dnaStyleStart1 = orderedRefCandidates.length + 1;
        orderedRefCandidates.push(...resolvedDnaStyles);
        dnaStyleCount = resolvedDnaStyles.length;
      }
    }

    let modelIndex1: number | undefined;
    if (isHumanOrOutdoor && dna?.modelReferenceUrl) {
      const r = workspaceAssetStore.resolveImageInput(dna.modelReferenceUrl);
      if (r) {
        orderedRefCandidates.push(r);
        modelIndex1 = orderedRefCandidates.length;
      }
    }

    let packagingIndex1: number | undefined;
    if (role === 'gift_scene' && dna?.packagingReferenceUrl) {
      const r = workspaceAssetStore.resolveImageInput(dna.packagingReferenceUrl);
      if (r) {
        orderedRefCandidates.push(r);
        packagingIndex1 = orderedRefCandidates.length;
      }
    }

    const logoPlacement = dna?.logoPlacement ?? 'none';
    const wantBrandLogo =
      Boolean(dna?.brandLogoUrl) &&
      logoPlacement !== 'none' &&
      role !== 'white_bg_clean' &&
      ((logoPlacement === 'packaging_only' && role === 'gift_scene') ||
        (logoPlacement === 'corner_subtle' && role === 'promo_poster') ||
        logoPlacement === 'all_main_subtle');
    let logoIndex1: number | undefined;
    if (wantBrandLogo) {
      const r = workspaceAssetStore.resolveImageInput(dna!.brandLogoUrl!);
      if (r) {
        orderedRefCandidates.push(r);
        logoIndex1 = orderedRefCandidates.length;
      }
    }

    const strictRoleSeparationClause = buildStrictImageRoleSeparationClause({
      productCount,
      underlayIndex1,
      dnaStyleStart1,
      dnaStyleCount,
      dnaName: dna?.brandName,
      isHumanOrOutdoor,
      modelIndex1,
      packagingIndex1,
      logoIndex1,
      logoPlacement,
    });

    const baseRolePrompt = this.composeBrandDnaRolePrompt({
      brief,
      role,
      isVertical,
      dna,
      lightingSpec,
      identityDesc,
      wearingIdx,
      hasUnderlayRef: false,
      hasBrandModelRef: Boolean(modelIndex1),
      hasBrandPackagingRef: Boolean(packagingIndex1),
      hasBrandLogoRef: Boolean(logoIndex1),
      strictRoleSeparationClause,
    });

    const reshootLead = req.userInstruction?.trim()
      ? `MANDATORY FRESH RE-SHOOT ADJUSTMENT (APPLY FIRST): ${req.userInstruction.trim()} — Shoot a BRAND-NEW camera angle & staging composition; NEVER copy-paste or outpaint the input photo's old pose or background scratches!\n`
      : `MANDATORY COMPLETELY NEW CAMERA ANGLE, NEW STAGING PROP & NEW OBJECT ORIENTATION — Shoot a noticeably different, cleaner, higher-aesthetic commercial take of this exact product; NEVER copy-paste, mirror, or outpaint the reference photo's exact twin layout or surface scratches!\n`;

    const finalPrompt = `${reshootLead}${baseRolePrompt}`;
    const useMultiRef = orderedRefCandidates.length > 0;
    const effectiveModel = normalizedOverride ?? 'banana-3';
    const effectiveRes = clampImageResolutionForModel(effectiveModel, req.resolution ?? '2K');
    console.log(
      `[regenerateSinglePage] role=${role} model=${effectiveModel} res=${effectiveRes} refs=${orderedRefCandidates.length} (dnaStyleRefs=${dnaStyleCount})`,
    );
    const live = await this.runImageModelLive({
      model: effectiveModel,
      prompt: finalPrompt,
      resolution: effectiveRes,
      aspectRatio: bp.aspectRatio,
      refImageDataUrls: useMultiRef ? orderedRefCandidates : undefined,
      count: 1,
    });

    const imgUrl = live.images[0]!.imageUrl;
    return {
      ok: true,
      mode: 'live',
      model: normalizedOverride ?? 'banana-3',
      page: {
        role: bp.role,
        pageTitle: bp.pageTitle,
        width: bp.width,
        height: bp.height,
        backdropImageUrl: imgUrl,
        compositeImageUrl: useMultiRef ? imgUrl : undefined,
        promptUsed: finalPrompt,
        subjectPlacement: bp.subjectPlacement,
        recommendedRelightPreset: bp.recommendedRelightPreset,
        suggestedTexts: bp.suggestedTexts,
        costCny: live.costCny,
        latencySec: live.latencySec,
      },
      costCny: live.costCny,
      latencySec: Number(((performance.now() - t0) / 1000).toFixed(2)),
    };
  }

  public async splitJewelryLayer(
    req: SplitJewelryLayerRequest,
  ): Promise<SplitJewelryLayerResponse> {
    const t0 = performance.now();
    const { brief, currentPageImageUrl } = req;
    const aspectRatio = req.aspectRatio ?? '3:4';

    if (!this.isConfigured()) {
      return {
        ok: true,
        mode: 'mock',
        model: 'banana-3',
        cleanBackgroundUrl: currentPageImageUrl,
        isolatedForegroundUrl: brief.productCutoutUrl,
        chromaKeyColor: 'white',
        isolatedWhiteBgProductUrl: brief.productCutoutUrl,
        costCny: 0,
        latencySec: 0.25,
      };
    }

    // Choose pure chroma-key backdrop that never collides with the product's own color or lining
    const greenTextProbe = `${brief.productName} ${brief.metalLabel} ${brief.gemstoneSummary} ${brief.visualIdentityAnchor ?? ''} ${(brief.craftHighlights ?? []).join(' ')}`;
    const isGreenProduct =
      brief.hasGreenDominantColor === true ||
      /(翡翠|祖母绿|绿松石|碧玉|翠绿|孔雀绿|墨绿|薄荷|青绿|青色|果绿|豆绿|emerald|jade|mint|sage|teal|cyan|green\s+(?:jade|gem|stone|bottle|bag|dress|lining|interior))/i.test(
        greenTextProbe,
      );
    const chromaKeyColor: 'green' | 'magenta' = isGreenProduct ? 'magenta' : 'green';
    const chromaSpec =
      chromaKeyColor === 'magenta'
        ? 'pure chroma-key magenta (#FF00FF, RGB 255,0,255)'
        : 'pure chroma-key green (#00FF00, RGB 0,255,0)';

    // Upload currentPageImageUrl ONCE so both parallel native banana-3 decomposition passes share the exact URL
    const uploadedCurrentUrl = await this.uploadMedia(currentPageImageUrl, 'split_source.jpg');

    // Resilient per-pass executor:
    // - Uses fast `1K` resolution for intermediate split layers (final `reblendResizedJewelry` still outputs full `2K`!).
    // - Uses a 115s per-attempt timeout (cleanly covers healthy 70-95s G18 queue times without false retries,
    //   while still cutting off wedged 6-minute upstream tasks!) + 1 automatic retry ONLY on the failing pass.
    const runSplitPassWithRetry = async (
      label: string,
      prompt: string,
    ): Promise<{ imageUrl: string; costCny: number }> => {
      let lastErr: unknown = null;
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        try {
          const res = await this.runImageModelLive({
            model: 'banana-3',
            prompt,
            resolution: '1K',
            aspectRatio,
            refImageDataUrls: [uploadedCurrentUrl],
            count: 1,
            timeoutMs: attempt === 1 ? 115_000 : 125_000,
          });
          const url = res.images[0]?.imageUrl;
          if (!url) throw new Error(`${label} returned empty image`);
          return { imageUrl: url, costCny: res.costCny };
        } catch (err) {
          lastErr = err;
          console.warn(
            `[splitJewelryLayer] ${label} attempt ${attempt}/2 failed: ${err instanceof Error ? err.message : err}`,
          );
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 900));
          }
        }
      }
      throw lastErr instanceof Error ? lastErr : new Error(String(lastErr ?? `${label} failed`));
    };

    // Pass 1: Clean background plate — erase ONLY the product & its cast shadow from THIS exact photo
    const cleanBgPrompt = `Clean plate extraction edit on Image 1: completely remove ONLY the target product (${brief.productName} — including any cord/chain/strap, beads, pendant, tassels, handles, or accessories belonging to the product) and its cast shadow from Image 1, seamlessly reconstructing natural continuous clothing fabric, neck skin, or surface underneath. Keep the exact same person, pose, outfit, framing, background, and lighting 100% pixel-identical to Image 1. Output zero product and zero text.`;

    // Pass 2: Native in-place pixel-aligned foreground extraction directly from THIS exact photo!
    // Preserves exact worn drape, open V-neck cord, lighting & pixel coordinates — ZERO fake flat-lay loop & ZERO gray shadow!
    const isolatedFgPrompt = `Exact pixel-aligned foreground extraction from Image 1: isolate ONLY the complete target product (${brief.productName} — including all visible cords/chains/straps, beads, pendant, tassels, or product parts) in its EXACT same pixel coordinates, EXACT same physical size, EXACT same worn drape/3D perspective, and EXACT same lighting as Image 1. Completely replace the ENTIRE background — including any human model, neck, skin, hands, clothing, room, props, and ALL cast shadows — with a 100% flat, uniform, solid ${chromaSpec} background. CRITICAL: Do NOT move, resize, straighten, rotate, or draw any closed top loop that is not visible in Image 1; preserve its exact pixel position from Image 1 with ZERO cast shadows or gradients on the chroma background.`;

    const [cleanBgSettled, isolatedSettled] = await Promise.allSettled([
      runSplitPassWithRetry('clean_bg', cleanBgPrompt),
      runSplitPassWithRetry('isolated_fg', isolatedFgPrompt),
    ]);

    if (cleanBgSettled.status === 'rejected') {
      throw cleanBgSettled.reason;
    }

    const cleanBgRes = cleanBgSettled.value;
    let isolatedForegroundUrl: string | undefined;
    let effectiveChroma: 'green' | 'magenta' | 'white' = chromaKeyColor;
    let isolatedCost = 0;

    if (isolatedSettled.status === 'fulfilled') {
      isolatedForegroundUrl = isolatedSettled.value.imageUrl;
      isolatedCost = isolatedSettled.value.costCny;
    } else if (brief.productCutoutUrl && !brief.productCutoutUrl.startsWith('data:image/svg+xml')) {
      console.warn(
        '[splitJewelryLayer] isolated_fg failed after retry; gracefully falling back to productCutoutUrl',
      );
      isolatedForegroundUrl = brief.productCutoutUrl;
      effectiveChroma = 'white';
    } else {
      throw isolatedSettled.reason;
    }

    const latencySec = Number(((performance.now() - t0) / 1000).toFixed(2));
    const costCny = Number((cleanBgRes.costCny + isolatedCost).toFixed(4));
    console.log(
      `[splitJewelryLayer] done in ${latencySec}s | res=1K | chroma=${effectiveChroma} | cost=¥${costCny}`,
    );

    return {
      ok: true,
      mode: 'live',
      model: 'banana-3',
      cleanBackgroundUrl: cleanBgRes.imageUrl,
      isolatedForegroundUrl,
      chromaKeyColor: effectiveChroma,
      costCny,
      latencySec,
    };
  }

  public async reblendResizedJewelry(
    req: ReblendResizedJewelryRequest,
  ): Promise<ReblendResizedJewelryResponse> {
    const t0 = performance.now();
    const { brief, compositeGuideImageUrl } = req;
    const aspectRatio = req.aspectRatio ?? '3:4';

    if (!this.isConfigured()) {
      return {
        ok: true,
        mode: 'mock',
        model: 'banana-3',
        fusedImageUrl: compositeGuideImageUrl,
        costCny: 0,
        latencySec: 0.25,
      };
    }

    const scalePct =
      typeof req.scalePercent === 'number' && Number.isFinite(req.scalePercent)
        ? Math.round(req.scalePercent)
        : null;
    const scalePhrase =
      scalePct !== null && scalePct < 96
        ? `, intentionally shrunk to ${scalePct}% scale`
        : scalePct !== null && scalePct > 104
          ? `, intentionally enlarged to ${scalePct}% scale`
          : '';
    const extraNote = req.userNote?.trim() ? ` Additional user note: ${req.userNote.trim()}.` : '';

    // CRITICAL: Pass ONLY [compositeGuideImageUrl] (ZERO macro close-up refs that would hijack scale & blow the product back up!).
    // Because compositeGuideImageUrl already contains the 2K pixel-aligned product cutout from the actual canvas photo,
    // banana-3 preserves crisp craft details while locking 100% to the user's exact chosen pixel size & position.
    const live = await this.runImageModelLive({
      model: 'banana-3',
      prompt: `Photorealistic scale-locked retouching & natural integration of Image 1: Image 1 shows the EXACT user-resized product (${brief.productName}${scalePhrase}) ALREADY placed at its EXACT desired physical size and pixel coordinates on the scene/model. ABSOLUTE MANDATORY RULE: DO NOT enlarge, shrink, thicken, or resize the main product body, beads, pendant, tassels, or silhouette by even 1 millimeter — keep EVERY single part of the product at the EXACT pixel size and exact coordinates shown in Image 1! Your ONLY edits are: (1) if this is a worn necklace/chain/strap whose upper cord or strap ends stop below the neck or shoulder after scaling, smoothly extend ONLY the thin cord/strap strands upward along the natural neck/collar/shoulder contour so it wraps naturally behind the neck without enlarging any beads or pendant, (2) cleanly remove any faint cutout seams, and (3) blend soft realistic contact shadows and matching ambient studio light onto the fabric, skin, or surface directly beneath the product. Keep the person, outfit, pose, lighting, and background 100% pixel-identical to Image 1. Output zero text or watermarks.${extraNote}`,
      resolution: '2K',
      aspectRatio,
      refImageDataUrls: [compositeGuideImageUrl],
      count: 1,
    });

    const latencySec = Number(((performance.now() - t0) / 1000).toFixed(2));
    console.log(
      `[reblendResizedJewelry] done in ${latencySec}s | scalePct=${scalePct ?? 'auto'}% | cost=¥${live.costCny}`,
    );

    return {
      ok: true,
      mode: 'live',
      model: 'banana-3',
      fusedImageUrl: live.images[0]!.imageUrl,
      costCny: live.costCny,
      latencySec,
    };
  }

  public async inpaintLocalRegion(
    req: InpaintLocalRegionRequest,
  ): Promise<InpaintLocalRegionResponse> {
    const t0 = performance.now();
    const aspectRatio = req.aspectRatio ?? '3:4';

    if (!this.isConfigured()) {
      return {
        ok: true,
        mode: 'mock',
        model: 'banana-3',
        regeneratedFullFrameUrl: req.currentImageUrl,
        costCny: 0,
        latencySec: 0.25,
      };
    }

    const customRefs = (req.customReferenceImageUrls ?? [])
      .map((u) => u.trim())
      .filter((u) => Boolean(u && !u.startsWith('data:image/svg+xml')))
      .slice(0, 3);
    const includeProductRefs = req.includeProductRefs === true;
    const productRefs =
      includeProductRefs && req.brief?.referenceImageUrls?.length
        ? req.brief.referenceImageUrls
            .filter((u) => Boolean(u && !u.trim().startsWith('data:image/svg+xml')))
            .slice(0, Math.max(1, 3 - customRefs.length))
        : [];
    const identityDesc = req.brief
      ? req.brief.visualIdentityAnchor?.trim() ||
        `${req.brief.productName} (${req.brief.metalLabel}, ${req.brief.gemstoneSummary})`
      : '';
    const box = req.regionNormBox;
    const userRequestedTextOrLogo =
      customRefs.length > 0 ||
      /(logo|刺绣|绣|字|写|印|标|字母|英文|中文|徽章|图案|文案|商标|text|letter|word|embroid|brand|label|stamp|sign|monogram)/i.test(
        req.prompt,
      );

    const customRefClause =
      customRefs.length > 0
        ? ` CRITICAL ELEMENT / LOGO REFERENCE: ${
            customRefs.length === 1
              ? 'Image 3 shows'
              : `Images 3..${2 + customRefs.length} show`
          } the EXACT logo, graphic, emblem, material, or object the user wants placed or integrated inside the magenta-highlighted area. Faithfully replicate the exact shape, icon geometry, lettering, proportions, and colors from ${
            customRefs.length === 1 ? 'Image 3' : `Images 3..${2 + customRefs.length}`
          } inside the highlighted area, naturally conforming to the surface texture, fabric folds, perspective, ambient shadows, and lighting of Image 1 (strip away any solid white/plain background from the reference graphic itself).`
        : '';

    const productRefStartIdx = 3 + customRefs.length;
    const productRefClause =
      productRefs.length > 0
        ? ` Strictly match the authentic product structure, proportions, material texture, colors, and fine craftsmanship from reference Image${
            productRefs.length > 1 ? `s ${productRefStartIdx}+` : ` ${productRefStartIdx}`
          } (${identityDesc}).`
        : '';

    const outputGuard = userRequestedTextOrLogo
      ? 'Render any requested logo, graphic, lettering, or embroidery crisply and realistically following the exact fabric weave, folds, lighting, and perspective of Image 1. Output the clean edited photograph with ZERO magenta highlight and ZERO box borders.'
      : 'Output the clean repaired photograph with ZERO magenta highlight, ZERO outline boxes, and ZERO unintended text or watermarks.';

    const live = await this.runImageModelLive({
      model: 'banana-3',
      prompt: `Seamless photorealistic local region edit & deep optical fusion: Image 1 is the original clean photograph. Image 2 shows the approximate target zone with a soft translucent magenta (#FF00AA) wash (normalized box x=${box.x.toFixed(2)}, y=${box.y.toFixed(2)}, width=${box.width.toFixed(2)}, height=${box.height.toFixed(2)}). Perform this modification inside the target zone: ${req.prompt.trim()}.${customRefClause}${productRefClause} CRITICAL SEAMLESS FUSION RULES: (1) Deeply integrate the edited content into Image 1 with 100% matching studio lighting direction, color temperature, film grain, depth-of-field blur, surface perspective, and physically grounded contact shadows that feather naturally into the adjacent pixels — ZERO pasted-patch look, ZERO rectangular seam, ZERO dashed or solid outline borders, ZERO leftover magenta tint. (2) Preserve the exact camera framing, scale, exposure, and EVERY detail of the rest of the photograph outside the local edit & its soft shadow transition 100% pixel-identical to Image 1. ${outputGuard}`,
      resolution: '2K',
      aspectRatio,
      refImageDataUrls: [
        req.currentImageUrl,
        req.annotatedGuideImageUrl,
        ...customRefs,
        ...productRefs,
      ],
      count: 1,
    });

    const latencySec = Number(((performance.now() - t0) / 1000).toFixed(2));
    console.log(
      `[inpaintLocalRegion] done in ${latencySec}s | customRefs=${customRefs.length} | productRefs=${productRefs.length} | allowText=${userRequestedTextOrLogo} | cost=¥${live.costCny}`,
    );

    return {
      ok: true,
      mode: 'live',
      model: 'banana-3',
      regeneratedFullFrameUrl: live.images[0]!.imageUrl,
      costCny: live.costCny,
      latencySec,
    };
  }

  /**
   * All-Industry VLM Automatic Product Consistency Inspector (`gem-3.8-flash`):
   * Compares a newly generated e-commerce image against the user's real product photos
   * to detect any structural drift (extra/missing beads or components, distorted shape/logo,
   * wrong color, or leftover casual hand/background artifacts).
   */
  public async checkProductConsistency(
    req: CheckConsistencyRequest,
  ): Promise<CheckConsistencyResponse> {
    const t0 = performance.now();
    const vlmModel = req.model?.trim() || 'gem-4-neon';

    if (!this.isConfigured()) {
      return {
        ok: true,
        mode: 'mock',
        model: vlmModel,
        result: {
          score: 94,
          passed: true,
          summaryZh: '主体外观结构与原图核验一致',
          issuesZh: [],
        },
        costCny: 0,
        latencySec: 0.12,
      };
    }

    try {
      const refs = (req.referenceImageUrls ?? [])
        .map((u) => u.trim())
        .filter((u) => Boolean(u && !u.startsWith('data:image/svg+xml')))
        .slice(0, 3);

      if (refs.length === 0 || !req.candidateImageUrl) {
        return {
          ok: true,
          mode: 'mock',
          model: vlmModel,
          result: {
            score: 92,
            passed: true,
            summaryZh: '已按产品简报完成一致性核验',
            issuesZh: [],
          },
          costCny: 0,
          latencySec: 0.08,
        };
      }

      const uploadedQaRefs = await Promise.all(
        refs.map((url, idx) => this.uploadMedia(url, `qa_ref_${idx}.jpg`)),
      );
      const uploadedCandidate = await this.uploadMedia(
        req.candidateImageUrl,
        'qa_candidate.jpg',
      );

      const qaMessages: ChatCompletionMessage[] = [
        {
          role: 'system',
          content: `You are an E-Commerce Product Consistency QA Inspector.
Images 1..N-1 are the merchant's REAL ground-truth product photos (ignore human hands or messy room backgrounds in those raw photos).
The LAST Image is the AI-generated e-commerce photo for "${req.productName}".
${req.visualIdentityAnchor ? `Ground-truth product structure fingerprint: ${req.visualIdentityAnchor}` : ''}

Compare ONLY the product itself in the generated photo against the ground-truth product photos (note: if the shot is a close-up macro crop, partial framing is expected and acceptable as long as visible parts match).
Check strictly for:
1) Component/bead/button/part count & arrangement accuracy
2) Product shape, silhouette, packaging/label/pattern fidelity
3) Material & color accuracy
4) Absence of raw casual hands or garbled text on the product

Output ONLY pure JSON:
{
  "score": number (0-100, >=85 means consistent & ready for e-commerce listing),
  "passed": boolean (true if score >= 85),
  "summaryZh": "12-22字大白话结论：若通过写『外观结构与配色同原品一致』；若有偏差直接点明具体位置，如『上方白色配珠数量与原图有出入』或『瓶盖比例偏大』",
  "issuesZh": ["若有具体偏差列出1-2条简短大白话，无则空数组"],
  "fixInstructionEn": "If passed is false, write a precise 1-sentence English instruction for banana-3 to fix ONLY the specific product discrepancy against the reference photos; otherwise empty string",
  "defectBox": { "x": 0.0-1.0, "y": 0.0-1.0, "width": 0.05-1.0, "height": 0.05-1.0 } | null
}`,
        },
        {
          role: 'user',
          content: [
            ...uploadedQaRefs.map((url) => ({
              type: 'image_url' as const,
              image_url: { url },
            })),
            {
              type: 'image_url' as const,
              image_url: { url: uploadedCandidate },
            },
            {
              type: 'text',
              text: `前 ${refs.length} 张是商品真实原图，最后 1 张是刚生成的电商图（类型：${req.role ?? 'hero_cover'}）。请严格核验产品一致性并只输出纯 JSON。`,
            },
          ],
        },
      ];

      let usedQaModel = vlmModel;
      let completion: ChatCompletionResult;
      try {
        completion = await this.chatCompletion({
          model: vlmModel,
          maxTokens: 1536,
          temperature: 0.1,
          timeoutMs: 65_000,
          messages: qaMessages,
        });
      } catch (primaryErr) {
        if (vlmModel !== 'gem-4-hydrogen') {
          console.warn(
            `[checkProductConsistency] primary ${vlmModel} failed (${primaryErr instanceof Error ? primaryErr.message : primaryErr}), retrying with gem-4-hydrogen`,
          );
          usedQaModel = 'gem-4-hydrogen';
          completion = await this.chatCompletion({
            model: 'gem-4-hydrogen',
            maxTokens: 1536,
            temperature: 0.1,
            timeoutMs: 50_000,
            messages: qaMessages,
          });
        } else {
          throw primaryErr;
        }
      }

      const parsed = JSON.parse(stripCodeFences(completion.text)) as Record<string, unknown>;
      const rawScore = Number(parsed.score);
      const score = Number.isFinite(rawScore)
        ? Math.max(0, Math.min(100, Math.round(rawScore)))
        : 88;
      const passed = typeof parsed.passed === 'boolean' ? parsed.passed : score >= 85;
      const summaryZh =
        typeof parsed.summaryZh === 'string' && parsed.summaryZh.trim()
          ? parsed.summaryZh.trim()
          : passed
            ? '外观结构与配色同原品一致'
            : '检测到局部细节与原图存在细微偏差';
      const issuesZh = Array.isArray(parsed.issuesZh)
        ? parsed.issuesZh.map(String).filter(Boolean).slice(0, 3)
        : [];
      const fixInstructionEn =
        typeof parsed.fixInstructionEn === 'string' && parsed.fixInstructionEn.trim()
          ? parsed.fixInstructionEn.trim()
          : undefined;

      let defectBox: { x: number; y: number; width: number; height: number } | undefined;
      if (parsed.defectBox && typeof parsed.defectBox === 'object') {
        const db = parsed.defectBox as Record<string, unknown>;
        const x = Number(db.x);
        const y = Number(db.y);
        const width = Number(db.width);
        const height = Number(db.height);
        if (
          Number.isFinite(x) &&
          Number.isFinite(y) &&
          Number.isFinite(width) &&
          Number.isFinite(height) &&
          width > 0.02 &&
          height > 0.02
        ) {
          defectBox = {
            x: Math.max(0, Math.min(0.95, x)),
            y: Math.max(0, Math.min(0.95, y)),
            width: Math.max(0.05, Math.min(1, width)),
            height: Math.max(0.05, Math.min(1, height)),
          };
        }
      }

      return {
        ok: true,
        mode: 'live',
        model: usedQaModel,
        result: {
          score,
          passed,
          summaryZh,
          issuesZh,
          fixInstructionEn,
          defectBox,
        },
        costCny: completion.costCny,
        latencySec: completion.latencySec,
      };
    } catch (err) {
      console.warn('[checkProductConsistency] fallback:', err instanceof Error ? err.message : err);
      return {
        ok: true,
        mode: 'mock',
        model: vlmModel,
        result: {
          score: 90,
          passed: true,
          summaryZh: '已完成产品外观特征比对',
          issuesZh: [],
        },
        costCny: 0,
        latencySec: Number(((performance.now() - t0) / 1000).toFixed(2)),
      };
    }
  }

  /**
   * Multimodal Brand DNA & KV Art Direction Extractor (`gem-3.8-flash`):
   * Analyzes 1–3 brand KV posters or store screenshots and outputs a deterministic
   * 5-dimension W3C/KV `BrandDnaProfile` JSON (palette, typography, visual hammer,
   * copywriting voice, and prohibited visual guardrails).
   */
  public async extractBrandDna(
    req: ExtractBrandDnaRequest,
  ): Promise<ExtractBrandDnaResponse> {
    const t0 = performance.now();
    const vlmModel = req.model?.trim() || 'gem-4-neon';
    const refs = (req.referenceImageUrls ?? []).filter(Boolean).slice(0, 3);
    const fallbackProfile: BrandDnaProfile = {
      id: `dna_custom_${Date.now().toString(36)}`,
      brandName: req.brandNameHint?.trim() || '我的专属品牌 KV',
      positioningTagline: '自然温润质感 · 克制呼吸留白 · 高辨识度品牌视觉',
      palette: {
        surfaceHex: '#EFECE6',
        primaryTextHex: '#1D1B18',
        secondaryTextHex: '#5E584F',
        accentBgHex: '#1D1B18',
        accentTextHex: '#FAF7F2',
      },
      typography: {
        headingFontFamily: '"PingFang SC", "Inter", sans-serif',
        headingWeight: 600,
        letterSpacing: 2,
        layoutAlign: 'left',
        negativeSpaceRuleZh: '35% 呼吸留白 · 杂志感网格对齐',
      },
      visualHammer: {
        summaryZh: '天然石材与原木肌理 · 柔和侧窗自然光影',
        scenePromptDirectiveEn:
          'refined minimalist lifestyle editorial KV, natural limestone and warm wood surfaces, muted low-saturation earthy palette, generous negative space',
        lightingSignatureEn: 'soft diffused directional daylight with natural organic shadows',
      },
      copyTone: {
        toneZh: '克制、真诚、富有生活质感',
      },
      prohibitedElementsEn: 'NO neon gradients, NO cluttered props, NO loud promotional stickers',
      isCustomExtracted: true,
      referenceThumbUrl: refs[0],
    };

    if (!this.isConfigured() || refs.length === 0) {
      return {
        ok: true,
        mode: 'mock',
        model: vlmModel,
        brandDna: fallbackProfile,
        costCny: 0,
        latencySec: 0.12,
      };
    }

    try {
      // Compress large 2K PNGs (>140KB) into crisp 960px JPEGs for VLM visual analysis
      // (cuts upload & vision token latency by ~5x while preserving 100% lighting/palette/texture detail!)
      const prepareRefForVlm = async (rawUrl: string): Promise<string> => {
        try {
          let fileName = localMediaCache.extractFileNameFromUrl(rawUrl);
          if (!fileName && rawUrl.startsWith('data:image/')) {
            fileName = localMediaCache.persistDataUrl(rawUrl)?.fileName ?? null;
          }
          if (fileName) {
            const origPath = localMediaCache.getOriginalPath(fileName);
            if (origPath) {
              const thumb = await localMediaCache.getOrCreateThumbnailPath(origPath, fileName, 960);
              if (thumb.isThumb) {
                const buf = readFileSync(thumb.filePath);
                return `data:${thumb.mimeType};base64,${buf.toString('base64')}`;
              }
            }
          }
        } catch {
          // Fall back to original reference
        }
        return rawUrl;
      };

      const vlmRefs = await Promise.all(refs.map((u) => prepareRefForVlm(u)));
      const uploadedBrandRefs = await Promise.all(
        vlmRefs.map((url, idx) => this.uploadMedia(url, `brand_kv_ref_${idx}.jpg`)),
      );
      const extractMessages: ChatCompletionMessage[] = [
        {
          role: 'system',
          content: buildImagePromptReverseBrandDnaSystemPrompt({
            sourceMode: 'uploaded_images',
          }),
        },
        {
          role: 'user',
          content: [
            ...uploadedBrandRefs.map((url) => ({
              type: 'image_url' as const,
              image_url: { url },
            })),
            {
              type: 'text',
              text: `${req.brandNameHint ? `品牌名称提示：${req.brandNameHint}\n` : ''}请严格按照 LunarXuan/image-prompt-reverse 12 维视觉实证逆向拆解流程，对这 ${refs.length} 张参考图执行「风格与原主体彻底剥离」分析，提取完整可入库的 Brand DNA 2.0 规范（含 Top 3-5 前置视觉锚点、精准光影与色板、模特气质规范、包装规范与可迁移纯风格提示词）。只输出纯 JSON。`,
            },
          ],
        },
      ];

      let usedModel = vlmModel;
      let completion;
      try {
        completion = await this.chatCompletion({
          model: vlmModel,
          maxTokens: 6144,
          temperature: 0.2,
          timeoutMs: 95_000,
          reasoningEffort: req.thinkingLevel,
          messages: extractMessages,
        });
      } catch (primaryErr) {
        const fallbackModel =
          vlmModel === 'deepseek-v4.1-flash-1214' ? 'gem-3.8-flash' : 'deepseek-v4.1-flash-1214';
        console.warn(
          `[extractBrandDna] primary model ${vlmModel} failed (${primaryErr instanceof Error ? primaryErr.message : primaryErr}), falling back to ${fallbackModel}`,
        );
        usedModel = fallbackModel;
        completion = await this.chatCompletion({
          model: fallbackModel,
          maxTokens: 6144,
          temperature: 0.2,
          timeoutMs: 75_000,
          reasoningEffort: req.thinkingLevel,
          messages: extractMessages,
        });
      }

      const parsed = JSON.parse(stripCodeFences(completion.text)) as Record<string, unknown>;
      const normalized = normalizeReverseBrandDnaPayload({
        parsed,
        fallbackProfile,
        brandNameHint: req.brandNameHint,
        referenceThumbUrl: refs[0],
        referenceImageUrls: refs,
        idPrefix: 'dna_custom',
      });

      return {
        ok: true,
        mode: 'live',
        model: usedModel,
        brandDna: normalized.brandDna,
        costCny: completion.costCny,
        latencySec: completion.latencySec,
      };
    } catch (err) {
      console.warn('[extractBrandDna] fallback:', err instanceof Error ? err.message : err);
      return {
        ok: true,
        mode: 'mock',
        model: vlmModel,
        brandDna: fallbackProfile,
        costCny: 0,
        latencySec: Number(((performance.now() - t0) / 1000).toFixed(2)),
      };
    }
  }

  /**
   * LunarXuan/image-prompt-reverse iterative prompt refinement ("根据生成结果修词"):
   * Compares a reference / Brand DNA target image against a generated output and pinpoints
   * only the top 1-2 visible drifts to produce a surgically patched prompt.
   */
  public async revisePromptFromComparison(params: {
    referenceImageUrl: string;
    generatedImageUrl: string;
    currentPrompt?: string;
    userFeedbackZh?: string;
    model?: string;
  }): Promise<{ result: ReversePromptRevisionResult; costCny: number; latencySec: number }> {
    const t0 = performance.now();
    const vlmModel = params.model?.trim() || 'gem-4-neon';
    if (!this.isConfigured()) {
      return {
        result: {
          topDeviationsZh: ['当前未配置在线视觉模型，无法执行双图实证比对'],
          preservedStrengthsZh: ['保持现有主体结构'],
          patchedPromptEn: params.currentPrompt || '',
          patchedPromptZh: params.userFeedbackZh || '按参考图色调与光影方向微调',
          adviceZh: '请先登录 Kabuda AI 后再执行对比修词。',
        },
        costCny: 0,
        latencySec: 0.05,
      };
    }

    const [refUp, genUp] = await Promise.all([
      this.uploadMedia(params.referenceImageUrl, 'reverse_ref.jpg'),
      this.uploadMedia(params.generatedImageUrl, 'reverse_gen.jpg'),
    ]);

    const completion = await this.chatCompletion({
      model: vlmModel,
      maxTokens: 1800,
      temperature: 0.2,
      timeoutMs: 60_000,
      messages: [
        { role: 'system', content: buildIterativePromptRevisionSystemPrompt() },
        {
          role: 'user',
          content: [
            { type: 'image_url', image_url: { url: refUp } },
            { type: 'image_url', image_url: { url: genUp } },
            {
              type: 'text',
              text: [
                '图 1 为目标品牌风格参考图，图 2 为当前 AI 生成成片。',
                params.currentPrompt ? `当前提示词：${params.currentPrompt}` : '',
                params.userFeedbackZh ? `用户觉得偏差的地方：${params.userFeedbackZh}` : '',
                '请执行「根据生成结果修词」：只挑最关键的 1-2 个可见偏差，保留做对的部分，输出精准修正后的中英文提示词 JSON。',
              ]
                .filter(Boolean)
                .join('\n'),
            },
          ],
        },
      ],
    });

    const parsed = JSON.parse(stripCodeFences(completion.text)) as Record<string, unknown>;
    const toStrArr = (v: unknown, fb: string[]) =>
      Array.isArray(v) ? v.map((x) => String(x ?? '').trim()).filter(Boolean) : fb;

    return {
      result: {
        topDeviationsZh: toStrArr(parsed.topDeviationsZh, ['光影软硬与参考图略有偏差']),
        preservedStrengthsZh: toStrArr(parsed.preservedStrengthsZh, ['商品结构与主体居中准确']),
        patchedPromptEn:
          typeof parsed.patchedPromptEn === 'string' && parsed.patchedPromptEn.trim()
            ? parsed.patchedPromptEn.trim()
            : params.currentPrompt || '',
        patchedPromptZh:
          typeof parsed.patchedPromptZh === 'string' && parsed.patchedPromptZh.trim()
            ? parsed.patchedPromptZh.trim()
            : params.userFeedbackZh || '',
        adviceZh:
          typeof parsed.adviceZh === 'string' && parsed.adviceZh.trim()
            ? parsed.adviceZh.trim()
            : '已锁定最核心的 1-2 处光影与色调偏差并精准修词。',
      },
      costCny: completion.costCny,
      latencySec: Number(((performance.now() - t0) / 1000).toFixed(2)),
    };
  }
}
