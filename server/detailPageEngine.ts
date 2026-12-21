/**
 * Lumina 4A E-Commerce Detail Page Engine
 *
 * Designed specifically for high-converting Taobao / Tmall / Douyin / Xiaohongshu brand storefronts
 * (NOT blog/WeChat-article white cards!):
 *  1) Reverse Information Collection (`planDetailPageIntake`) — asks category-specific missing specs
 *     & optional real assets (size chart, certificate, gift box) BEFORE building.
 *  2) Full-Bleed Magazine Poster System (`renderBrandDnaDetailPoster`) — edge-to-edge photography,
 *     high-contrast dark/light visual pacing, vertical serif poetry, leader-line callout pins,
 *     engineering SVG dimension rulers, and Brand DNA seal stamps.
 *  3) Real-Time Section-by-Section Live Assembly SSE Stream — the left visual stage visibly builds
 *     screen-by-screen with live animations (no scary code wall needed!).
 *  4) Agent Pinpoint Section Editing (`editDetailPageSection`) — click any screen on canvas and tell
 *     the right-side Agent to rewrite copy/colors/layout OR re-shoot that exact screen's 2K photo.
 *  5) Headless Chromium 2x Retina (1500px wide) pixel-perfect PNG export (seamless long strip + 6 slices).
 */

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import {
  STUDIO_LIGHTING_PRESETS,
  type AgentThinkingLevel,
  type DetailChannelStyle,
  type DetailCreativeConcept,
  type DetailFontPreset,
  type DetailIntakeExtraAssetSlot,
  type DetailIntakeField,
  type DetailIntakePayload,
  type DetailPageModuleMeta,
  type DetailPagePhotoSlot,
  type DetailPageSectionBlock,
  type DetailPinpointTarget,
  type ImageResolutionTier,
  type ProductAnalysisBrief,
  type StudioLightingPreset,
} from '../src/types/document';
import {
  buildDetailFontCssBlock,
  DETAIL_LOCAL_FONT_FILES,
  resolveDefaultDetailFontPreset,
} from '../src/services/detailFonts';
import { agentSoulStore } from './agentSoulStore';
import { resolveCrossPlatformBrowserExecutable } from './builtinBrowserEngine';
import { localMediaCache } from './localMediaCache';
import { probeImageDimensionsFromDataUrl } from './suiteDirector';
import { studioMemoryStore } from './studioMemoryStore';
import { workspaceAssetStore } from './workspaceAssetStore';
import {
  CONTENT_LANGUAGE_SPECS,
  type ContentLanguageCode,
} from '../src/types/document';
import {
  buildStrictImageRoleSeparationClause,
  resolveBrandDnaStyleRefUrls,
  type ChatContentPart,
  type KabudaClient,
} from './kabudaClient';

export interface DetailStreamEmitter {
  send(event: string, data: unknown): void;
}

export interface GenerateDetailPageStreamParams {
  brief: ProductAnalysisBrief;
  lightingPreset: StudioLightingPreset;
  channel?: DetailChannelStyle;
  intakeFields?: DetailIntakeField[];
  extraAssets?: DetailIntakeExtraAssetSlot[];
  imageModel?: string;
  imageResolution?: ImageResolutionTier;
  agentModel?: string;
  thinkingLevel?: AgentThinkingLevel;
  fontPreset?: DetailFontPreset;
  reusedPhotos?: Partial<Record<DetailPagePhotoSlot['slotKey'], string>>;
  userInstruction?: string;
}

interface BrandPosterTheme {
  brandName: string;
  brandEnglishName?: string;
  brandSloganZh?: string;
  targetAudienceZh?: string;
  customDirectiveZh?: string;
  brandLogoDataUrl?: string;
  logoPlacement?: 'none' | 'corner_subtle' | 'packaging_only' | 'all_main_subtle';
  tagline: string;
  paperBg: string;
  darkBlockBg: string;
  darkBlockInk: string;
  darkMutedInk: string;
  softTintBg: string;
  primaryInk: string;
  mutedInk: string;
  accent: string;
  accentOnLight: string;
  accentOnDark: string;
  accentInk: string;
  sealColor: string;
  isOriental: boolean;
  isDarkBrand: boolean;
  copyTone: string;
  sceneDir: string;
  lightingSig: string;
  prohibited: string;
}

interface DetailChromeLabels {
  officialPrice: string;
  whyThisPiece: string;
  craftKicker: string;
  craftMaterialLabel: string;
  craftSpecLabel: string;
  lookbookKicker: string;
  defaultOccasionTags: [string, string, string];
  dimensionsKicker: string;
  unboxingKicker: string;
  rulerPrefix: string;
}

function getDetailChromeLabels(lang: ContentLanguageCode): DetailChromeLabels {
  switch (lang) {
    case 'ja':
      return {
        officialPrice: '公式価格',
        whyThisPiece: 'WHY THIS PIECE / 選ばれる理由',
        craftKicker: 'MACRO ANATOMY / クラフトマンシップ',
        craftMaterialLabel: '素材・仕上げ',
        craftSpecLabel: '仕様・サイズ目安',
        lookbookKicker: 'LOOKBOOK / 着用イメージ',
        defaultOccasionTags: ['01 デイリー・通勤', '02 デート・ディナー', '03 フォーマル・ギフト'],
        dimensionsKicker: 'DIMENSIONS & SPECS / サイズ・仕様',
        unboxingKicker: 'UNBOXING & GUARANTEE / ギフトBOX・安心保証',
        rulerPrefix: '※ ',
      };
    case 'en':
      return {
        officialPrice: 'OFFICIAL PRICE',
        whyThisPiece: 'WHY THIS PIECE / SIGNATURE CRAFT',
        craftKicker: 'MACRO ANATOMY / CRAFTSMANSHIP',
        craftMaterialLabel: 'MATERIALS & FINISH',
        craftSpecLabel: 'SPECIFICATIONS',
        lookbookKicker: 'LOOKBOOK / REAL-WORLD STYLING',
        defaultOccasionTags: ['01 DAILY WEAR', '02 EVENING & DATE', '03 GIFTING & GALA'],
        dimensionsKicker: 'DIMENSIONS & SPECS',
        unboxingKicker: 'UNBOXING & GUARANTEE',
        rulerPrefix: '* ',
      };
    case 'ko':
      return {
        officialPrice: '공식 판매가',
        whyThisPiece: 'WHY THIS PIECE / 시그니처 포인트',
        craftKicker: 'MACRO ANATOMY / 장인 디테일',
        craftMaterialLabel: '소재 및 마감',
        craftSpecLabel: '규격 참고',
        lookbookKicker: 'LOOKBOOK / 착용 스타일링',
        defaultOccasionTags: ['01 데일리 · 출근', '02 데이트 · 모임', '03 포멀 · 기프트'],
        dimensionsKicker: 'DIMENSIONS & SPECS / 실측 사이즈',
        unboxingKicker: 'UNBOXING & GUARANTEE / 패키지 및 보증',
        rulerPrefix: '※ ',
      };
    case 'zh-TW':
      return {
        officialPrice: '官方售價',
        whyThisPiece: 'WHY THIS PIECE / 核心主張',
        craftKicker: 'MACRO ANATOMY / 工藝解剖',
        craftMaterialLabel: '材質工藝',
        craftSpecLabel: '規格參考',
        lookbookKicker: 'LOOKBOOK / 實拍佩戴氛圍',
        defaultOccasionTags: ['01 日常通勤', '02 雅集 / 約會', '03 禮宴 / 送禮'],
        dimensionsKicker: 'DIMENSIONS & SPECS / 實測尺寸參數',
        unboxingKicker: 'UNBOXING & GUARANTEE / 開箱禮遇',
        rulerPrefix: '※ ',
      };
    case 'es':
      return {
        officialPrice: 'PRECIO OFICIAL',
        whyThisPiece: 'POR QUÉ ELEGIR ESTA PIEZA',
        craftKicker: 'ANATOMÍA MACRO / ARTESANÍA',
        craftMaterialLabel: 'MATERIALES Y ACABADO',
        craftSpecLabel: 'ESPECIFICACIONES',
        lookbookKicker: 'LOOKBOOK / ESTILO REAL',
        defaultOccasionTags: ['01 USO DIARIO', '02 CITA Y NOCHE', '03 EVENTO Y REGALO'],
        dimensionsKicker: 'DIMENSIONES Y ESPECIFICACIONES',
        unboxingKicker: 'PRESENTACIÓN Y GARANTÍA',
        rulerPrefix: '* ',
      };
    case 'de':
      return {
        officialPrice: 'OFFIZIELLER PREIS',
        whyThisPiece: 'WARUM DIESES STÜCK',
        craftKicker: 'MAKRO-ANATOMIE / HANDWERK',
        craftMaterialLabel: 'MATERIAL & FINISH',
        craftSpecLabel: 'SPEZIFIKATIONEN',
        lookbookKicker: 'LOOKBOOK / STYLING',
        defaultOccasionTags: ['01 ALLTAG & OFFICE', '02 ABEND & DINNER', '03 ANLASS & GESCHENK'],
        dimensionsKicker: 'MASSE & SPEZIFIKATIONEN',
        unboxingKicker: 'VERPACKUNG & GARANTIE',
        rulerPrefix: '* ',
      };
    case 'fr':
      return {
        officialPrice: 'PRIX OFFICIEL',
        whyThisPiece: 'L’ESPRIT DE LA PIÈCE',
        craftKicker: 'ANATOMIE MACRO / SAVOIR-FAIRE',
        craftMaterialLabel: 'MATIÈRES & FINITIONS',
        craftSpecLabel: 'CARACTÉRISTIQUES',
        lookbookKicker: 'LOOKBOOK / PORTÉ RÉEL',
        defaultOccasionTags: ['01 QUOTIDIEN', '02 SOIRÉE & DÎNER', '03 CADEAU & GALA'],
        dimensionsKicker: 'DIMENSIONS & DÉTAILS',
        unboxingKicker: 'ÉCRIN & GARANTIE',
        rulerPrefix: '* ',
      };
    case 'th':
      return {
        officialPrice: 'ราคาทางการ',
        whyThisPiece: 'จุดเด่นของชิ้นงาน',
        craftKicker: 'รายละเอียดงานฝีมือระดับมาโคร',
        craftMaterialLabel: 'วัสดุและการขัดแต่ง',
        craftSpecLabel: 'ข้อมูลจำเพาะ',
        lookbookKicker: 'LOOKBOOK / ภาพการสวมใส่จริง',
        defaultOccasionTags: ['01 สวมใส่ประจำวัน', '02 ออกเดทและดินเนอร์', '03 ของขวัญและออกงาน'],
        dimensionsKicker: 'ขนาดและรายละเอียดสินค้า',
        unboxingKicker: 'กล่องของขวัญและการรับประกัน',
        rulerPrefix: '* ',
      };
    default:
      return {
        officialPrice: 'OFFICIAL PRICE',
        whyThisPiece: 'WHY THIS PIECE / 核心主张',
        craftKicker: 'MACRO ANATOMY / 工艺解剖',
        craftMaterialLabel: '材质工艺',
        craftSpecLabel: '规格参考',
        lookbookKicker: 'LOOKBOOK / 实拍佩戴氛围',
        defaultOccasionTags: ['01 日常通勤', '02 雅集 / 约会', '03 礼宴 / 送礼'],
        dimensionsKicker: 'DIMENSIONS & SPECS / 实测尺寸参数',
        unboxingKicker: 'UNBOXING & GUARANTEE / 开箱礼遇',
        rulerPrefix: '※ ',
      };
  }
}

function hasWrongLanguageLeak(text: string, lang: ContentLanguageCode): boolean {
  if (!text || lang === 'zh') return false;
  if (lang === 'zh-TW') {
    return /[材质工艺规格参考约会礼宴送礼实拍无忧售后精装]/.test(text);
  }
  if (lang === 'ja') {
    return (
      /[材质工艺规格参考约会礼宴送礼实拍无忧售后精装]/.test(text) ||
      /日常通勤|雅集|礼宴|送礼|工艺解剖|材质工艺|规格参考/.test(text)
    );
  }
  return /[\u4e00-\u9fff]/.test(text);
}

interface StructuredPosterCopy {
  heroEyebrow: string;
  heroVerticalPoetry: string;
  heroHeadline: string;
  heroSubhead: string;
  heroTags: string[];
  priceDisplay: string;
  manifestoWatermarkEn: string;
  manifestoTitle: string;
  manifestoQuote: string;
  sellingPoints: Array<{ title: string; metric: string; desc: string }>;
  craftEyebrow: string;
  craftTitle: string;
  craftLead: string;
  calloutPins: Array<{ label: string; sub: string; xPct: number; yPct: number; align: 'left' | 'right' }>;
  craftMetrics: Array<{ label: string; value: string }>;
  lookbookTitle: string;
  lookbookVerticalLine: string;
  lookbookStory: string;
  occasions: Array<{ tag: string; tip: string }>;
  dimensionTitle: string;
  rulerTopLabel: string;
  rulerSideLabel: string;
  rulerNote: string;
  specRows: Array<{ label: string; value: string }>;
  careNote: string;
  giftHeadline: string;
  giftSubhead: string;
  trustStamps: Array<{ title: string; sub: string }>;
  sealChars: string;
}

const DEFAULT_MODULES: DetailPageModuleMeta[] = [
  { id: 'kv_banner', titleZh: '01 首屏视觉封面', subtitleZh: '满幅 KV 大片 · 零遮挡主视觉 + 品牌价签' },
  { id: 'brand_manifesto', titleZh: '02 核心卖点三支柱', subtitleZh: '深色品牌撞色 · 三列高转化卡片一眼扫完' },
  { id: 'craft_callout', titleZh: '03 工艺微距解剖', subtitleZh: '满幅无遮挡微距 + 三大工艺结构拆解栏' },
  { id: 'lookbook_scene', titleZh: '04 满幅佩戴种草', subtitleZh: '750px 满幅真人实拍 + 三场景穿搭指南' },
  { id: 'dimension_spec', titleZh: '05 瑞士白底尺寸参数', subtitleZh: '双色高对比标尺蓝图 + 极简参数表格墙' },
  { id: 'gift_assurance', titleZh: '06 礼盒开箱与保障', subtitleZh: '满幅礼盒仪式感 · 三重信任卡与品牌落款' },
];

function escHtml(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripJsonFences(raw: string): string {
  let t = raw.trim();
  if (t.startsWith('```')) {
    t = t.replace(/^```(?:json|JSON)?\s*\r?\n?/, '').replace(/\r?\n?```\s*$/, '');
  }
  const first = t.indexOf('{');
  const last = t.lastIndexOf('}');
  if (first >= 0 && last > first) return t.slice(first, last + 1);
  return t;
}

function stripHtmlFences(raw: string): string {
  let t = raw.trim();
  if (t.startsWith('```')) {
    t = t.replace(/^```(?:html|HTML)?\s*\r?\n?/, '').replace(/\r?\n?```\s*$/, '');
  }
  return t.trim();
}

function parseHexRgb(hex: string | undefined): [number, number, number] | null {
  if (!hex) return null;
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return [
      parseInt(clean[0]! + clean[0]!, 16),
      parseInt(clean[1]! + clean[1]!, 16),
      parseInt(clean[2]! + clean[2]!, 16),
    ];
  }
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return null;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

function mixHex(hexA: string, hexB: string, weightA: number): string {
  const a = parseHexRgb(hexA);
  const b = parseHexRgb(hexB);
  if (!a || !b) return hexB;
  const w = Math.max(0, Math.min(1, weightA));
  return rgbToHex(
    a[0] * w + b[0] * (1 - w),
    a[1] * w + b[1] * (1 - w),
    a[2] * w + b[2] * (1 - w),
  );
}

function relativeLuminance(hex: string): number {
  const rgb = parseHexRgb(hex);
  if (!rgb) return 0.5;
  const linear = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

function isChromaticHex(hex: string): boolean {
  const rgb = parseHexRgb(hex);
  if (!rgb) return false;
  const max = Math.max(rgb[0], rgb[1], rgb[2]);
  const min = Math.min(rgb[0], rgb[1], rgb[2]);
  return max - min >= 28;
}

function resolveBrandPosterTheme(brief: ProductAnalysisBrief): BrandPosterTheme {
  const dna =
    brief.brandDna ?? studioMemoryStore.getSnapshot().storeProfile.defaultBrandDna ?? undefined;
  const textProbe = dna
    ? `${dna.brandName ?? ''} ${dna.positioningTagline ?? ''}`
    : `${brief.industryLabel ?? ''} ${brief.productName}`;
  const isOriental = dna
    ? /东方|宣纸|宋|新中式|观夏|禅|青瓷|雅韵/.test(textProbe)
    : /东方|宣纸|宋|新中式|观夏|禅|漆|古法|青瓷|茶|玉|翠|国风|雅韵/.test(textProbe) ||
      brief.styleId === 'oriental_jade';

  const rawSurface = dna?.palette?.surfaceHex || (brief.styleId === 'obsidian_luxury' ? '#141416' : '#F6F3EC');
  const rawAccent = dna?.palette?.accentBgHex || '#B68D52';
  const surfaceLum = relativeLuminance(rawSurface);
  const isDarkBrand = surfaceLum < 0.22;
  const surfaceIsChromatic = isChromaticHex(rawSurface);

  // 4A Senior Art Director Color Derivation:
  // ALWAYS alternate calm, gallery-grade light paper (#FAF8F4 / #F7F8FA) with rich brand-tinted obsidian dark blocks!
  // NEVER flood 4000px of detail page with saturated raw #8B0000 or put black accent text on black blocks!
  const paperBg =
    !isDarkBrand && !surfaceIsChromatic && surfaceLum > 0.78
      ? mixHex(rawSurface, '#FAF8F4', 0.45)
      : isOriental
        ? '#F8F4EC'
        : '#FAF8F5';
  const softTintBg = isOriental ? '#EFE9DD' : '#F2EFEA';
  const primaryInk = '#18181B';
  const mutedInk = '#57534E';

  // Rich brand-tinted dark block (e.g. APM #8B0000 -> luxury deep oxblood-obsidian #2A0C0E!)
  const darkBlockBg = surfaceIsChromatic
    ? mixHex(rawSurface, '#121010', 0.24)
    : isOriental
      ? '#1E1A16'
      : '#141312';
  const darkBlockInk = '#FAF7F2';
  const darkMutedInk = 'rgba(250, 247, 242, 0.76)';

  // Pick mathematically WCAG-verified accent colors (>= 4.5:1) for BOTH light paper and dark obsidian sections!
  const accentCandidatesLight = [
    surfaceIsChromatic && isDarkBrand ? rawSurface : '',
    isChromaticHex(rawAccent) ? rawAccent : '',
    isOriental ? '#9A6F38' : '#8E6830',
  ].filter(Boolean);
  const accentOnLight =
    accentCandidatesLight.find((c) => contrastRatio(c, paperBg) >= 4.5) ??
    (isOriental ? '#8E632D' : '#7C5A28');

  const accentCandidatesDark = [
    isChromaticHex(rawAccent) ? rawAccent : '',
    surfaceIsChromatic ? mixHex(rawSurface, '#F5DEC0', 0.35) : '',
    '#DFBE7A',
  ].filter(Boolean);
  const accentOnDark =
    accentCandidatesDark.find((c) => contrastRatio(c, darkBlockBg) >= 5.2) ?? '#DFBE7A';

  const resolvedLogoDataUrl =
    dna?.brandLogoUrl && dna.logoPlacement !== 'none'
      ? workspaceAssetStore.resolveImageInput(dna.brandLogoUrl) || undefined
      : undefined;

  return {
    brandName: dna?.brandName || (isOriental ? '东方雅集 · LUMINA' : 'LUMINA ATELIER'),
    brandEnglishName: dna?.brandEnglishName?.trim() || undefined,
    brandSloganZh: dna?.brandSloganZh?.trim() || undefined,
    targetAudienceZh: dna?.targetAudienceZh?.trim() || undefined,
    customDirectiveZh: dna?.customDirectiveZh?.trim() || undefined,
    brandLogoDataUrl: resolvedLogoDataUrl,
    logoPlacement: dna?.logoPlacement ?? 'none',
    tagline:
      dna?.positioningTagline ||
      (isOriental ? '器物有灵 · 东方克制留白美学' : '现代高定商业视觉'),
    paperBg,
    darkBlockBg,
    darkBlockInk,
    darkMutedInk,
    softTintBg,
    primaryInk,
    mutedInk,
    accent: accentOnDark,
    accentOnLight,
    accentOnDark,
    accentInk: '#FAF7F2',
    sealColor: isOriental ? '#A94432' : accentOnDark,
    isOriental,
    isDarkBrand,
    copyTone: dna?.copyTone?.toneZh || '克制优雅、直击材质与佩戴价值的品牌叙事',
    sceneDir:
      dna?.visualHammer?.scenePromptDirectiveEn ||
      'tactile warm limestone, handmade paper and quiet architectural shadow',
    lightingSig:
      dna?.visualHammer?.lightingSignatureEn ||
      'sculpted directional daylight with crisp contact shadow',
    prohibited:
      dna?.prohibitedElementsEn ||
      'cluttered props, neon lighting, cheap gradients, watermark text',
  };
}

/**
 * Reverse Information Collection Planner:
 * Inspects the analyzed product brief and generates category-tailored questions &
 * optional real-asset upload slots (size chart / detail cert / gift box) so the
 * detail page uses TRUE merchant measurements instead of made-up numbers.
 */
export function planDetailPageIntake(brief: ProductAnalysisBrief): DetailIntakePayload {
  const probe = `${brief.industryLabel ?? ''} ${brief.productName} ${brief.category}`;
  const isBag = /包|袋|tote|bag|手提|斜挎|托特|双肩/i.test(probe);
  const isSkincare = /护肤|精华|面霜|乳液|水乳|香水|香氛|美妆|口红|粉底|瓶/i.test(probe);
  const isTech = /耳机|音箱|键盘|鼠标|数码|家电|手表|相机|充电|支架/i.test(probe);
  const isTeaFood = /茶|礼盒|咖啡|食品|零食|酒|蜜|饮/i.test(probe);

  let fields: DetailIntakeField[];
  let extraAssets: DetailIntakeExtraAssetSlot[];
  let summaryZh: string;

  // IMPORTANT ZERO-FABRICATION DESIGN:
  // NEVER pre-fill AI's guessed dimensions, weights, materials, or prices into `value`!
  // Leave factual fields empty so only merchant-confirmed truth is printed as hard specs;
  // any field left blank will NEVER be fabricated by AI (AI adapts layout to pure visual craft).
  if (isBag) {
    fields = [
      { key: 'material', labelZh: '真实材质 / 五金', placeholderZh: '如：头层牛皮 + 浅金五金（看图无法确认，留空绝不杜撰）', value: '' },
      { key: 'dimensions', labelZh: '包身长×宽×高', placeholderZh: '如：长24 × 宽10 × 高16 cm（留空则不画假标尺）', value: '' },
      { key: 'weight', labelZh: '包身自重', placeholderZh: '如：约 380g（选填，留空不写克重）', value: '' },
      { key: 'capacity', labelZh: '实测收纳容量', placeholderZh: '如：可装手机、粉饼、短伞、卡包', value: '' },
      { key: 'price', labelZh: '官方售价', placeholderZh: '如：¥699（留空则首屏不放假价签）', value: '' },
      { key: 'painPoint', labelZh: '核心卖点 / 背法', placeholderZh: '如：手提/单肩/斜挎 · 职场通勤轻盈百搭', value: '' },
    ];
    extraAssets = [
      { slotKey: 'SIZE_CHART', labelZh: '实测尺寸 / 容量图', hintZh: '可选：未传则仅展示真实外观，绝不伪造数字' },
      { slotKey: 'DETAIL_CERT', labelZh: '内里 / 五金细节实拍', hintZh: '可选：有更清晰的五金或走线图可补传' },
      { slotKey: 'GIFT_BOX', labelZh: '防尘袋 / 礼盒实拍', hintZh: '可选：未传则由影棚自动生成礼赠氛围图' },
    ];
    summaryZh = `开工搭 **${brief.productName}** 详情页前，我先向你核实几个**看照片没法 100% 确定的真实参数**（真实皮质、长宽高、自重、售价），防止 AI 瞎编参数出错。\n\n你可以花 10 秒把有的填上；**没有的直接留空——留空项我绝不杜撰数字或材质，会自动改为纯视觉美学与工艺表达**！`;
  } else if (isSkincare) {
    fields = [
      { key: 'ingredients', labelZh: '真实核心成分', placeholderZh: '如：玻色因 / 烟酰胺 5%（看图无法确认，留空绝不杜撰）', value: '' },
      { key: 'dimensions', labelZh: '净含量 / 规格', placeholderZh: '如：30ml / 50g（留空不写假容量）', value: '' },
      { key: 'skinType', labelZh: '适用肤质 / 肤感', placeholderZh: '如：干敏肌适用 · 清透不黏腻', value: '' },
      { key: 'usage', labelZh: '建议用法用量', placeholderZh: '如：早晚爽肤后取 2-3 滴按压吸收', value: '' },
      { key: 'price', labelZh: '官方售价', placeholderZh: '如：¥298（留空则首屏不放假价签）', value: '' },
      { key: 'painPoint', labelZh: '主打功效 / 痛点', placeholderZh: '如：修护维稳 / 改善暗沉', value: '' },
    ];
    extraAssets = [
      { slotKey: 'SIZE_CHART', labelZh: '质地涂抹 / 对比图', hintZh: '可选：有真实质地或前后实拍可直接补传' },
      { slotKey: 'DETAIL_CERT', labelZh: '权威检测 / 备案报告', hintZh: '可选：上传真实检测证可大幅提升信任背书' },
      { slotKey: 'GIFT_BOX', labelZh: '礼盒 / 包装实拍图', hintZh: '可选：未传则由影棚自动生成氛围礼盒图' },
    ];
    summaryZh = `护肤美妆最忌讳 AI 瞎编成分和毫升数！动笔做 **${brief.productName}** 详情页前，请先填一下**真实成分、净含量和售价**（有检测报告也可以直接补传）；**没填的留空，AI 绝不编造参数**，会自动切换成纯视觉质感排版。`;
  } else if (isTech) {
    fields = [
      { key: 'specs', labelZh: '真实性能参数', placeholderZh: '如：40h 续航 / 蓝牙 5.4 / 主动降噪（留空绝不杜撰）', value: '' },
      { key: 'dimensions', labelZh: '实物尺寸与重量', placeholderZh: '如：185×165mm · 净重 245g（留空不画假标尺）', value: '' },
      { key: 'material', labelZh: '机身材质工艺', placeholderZh: '如：阳极氧化铝合金 / 亲肤蛋白皮', value: '' },
      { key: 'packageList', labelZh: '包装配件清单', placeholderZh: '如：主机 + Type-C 线 + 收纳包 + 说明书', value: '' },
      { key: 'price', labelZh: '官方售价', placeholderZh: '如：¥899（留空则首屏不放假价签）', value: '' },
      { key: 'warranty', labelZh: '质保售后政策', placeholderZh: '如：1 年官方质保 · 7 天无理由', value: '' },
    ];
    extraAssets = [
      { slotKey: 'SIZE_CHART', labelZh: '实测尺寸 / 接口图', hintZh: '可选：有真实接口或结构尺寸图可直接上传' },
      { slotKey: 'DETAIL_CERT', labelZh: '核心结构 / 认证图', hintZh: '可选：有声学曲线或 3C 认证图可补传' },
      { slotKey: 'GIFT_BOX', labelZh: '全家福 / 包装图', hintZh: '可选：未传则由影棚自动生成开箱图' },
    ];
    summaryZh = `数码家电参数容不得半点瞎编！生成 **${brief.productName}** 原创详情页前，请先填一下你确认的**核心配置、真实尺寸/重量、配件和售价**；**暂缺的参数直接留空，AI 绝不虚构数字**。`;
  } else if (isTeaFood) {
    fields = [
      { key: 'origin', labelZh: '真实产地与原料', placeholderZh: '如：核心产区明前头采（留空绝不杜撰）', value: '' },
      { key: 'dimensions', labelZh: '净含量 / 规格', placeholderZh: '如：250g（5g×50 独立小泡）', value: '' },
      { key: 'flavor', labelZh: '风味口感描述', placeholderZh: '如：花香清雅、回甘持久', value: '' },
      { key: 'shelfLife', labelZh: '保质期与储存', placeholderZh: '如：18 个月 · 阴凉干燥避光密封', value: '' },
      { key: 'price', labelZh: '官方售价', placeholderZh: '如：¥268（留空则首屏不放假价签）', value: '' },
      { key: 'painPoint', labelZh: '主打送礼/自饮场景', placeholderZh: '如：商务伴手礼 / 节庆走亲访友', value: '' },
    ];
    extraAssets = [
      { slotKey: 'SIZE_CHART', labelZh: '礼盒尺寸 / 冲泡图', hintZh: '可选：有真实泡开或礼盒尺寸图可直接补传' },
      { slotKey: 'DETAIL_CERT', labelZh: '检测报告 / 干茶实拍', hintZh: '可选：真实检验证书大幅提升下单信任' },
      { slotKey: 'GIFT_BOX', labelZh: '手提袋 / 礼盒实拍', hintZh: '可选：未传则由影棚自动拍摄礼赠图' },
    ];
    summaryZh = `搭建 **${brief.productName}** 原创详情页前，请先核实**真实产地、净含量、保质期与售价**，防止 AI 猜错克数或产地；**没有的直接留空，留空项 AI 绝不杜撰**。`;
  } else {
    // Jewelry / Fashion Accessories (strict zero-fabrication)
    const isNecklace = brief.category === 'necklace' || /链|坠|颈/.test(probe);
    fields = [
      {
        key: 'material',
        labelZh: '真实材质 / 工艺',
        placeholderZh: '如：S925纯银镀白金 / 18K金 / 黄铜镶锆石（看图无法确认，留空绝不杜撰）',
        value: '',
      },
      {
        key: 'dimensions',
        labelZh: isNecklace ? '吊坠 / 主珠实测尺寸' : '主体实测尺寸',
        placeholderZh: isNecklace
          ? '如：主珠直径 16mm、流苏长 4cm（留空则不画假标尺）'
          : '如：戒面宽 4.5mm / 直径 16mm（留空则不画假标尺）',
        value: '',
      },
      {
        key: 'chainLength',
        labelZh: isNecklace ? '链长 / 调节范围' : '圈口 / 佩戴规格',
        placeholderZh: isNecklace
          ? '如：链长 45+5cm 可调节（留空不写数字）'
          : '如：美码 6-8 号 / 开口可调节（留空不写数字）',
        value: '',
      },
      {
        key: 'weight',
        labelZh: '实测克重',
        placeholderZh: '如：约 3.8g（选填，留空绝不瞎猜克重）',
        value: '',
      },
      {
        key: 'price',
        labelZh: '官方售价',
        placeholderZh: '如：¥398 / ¥12,500（留空则首屏不放假价格牌）',
        value: '',
      },
      {
        key: 'painPoint',
        labelZh: '想突出的卖点 / 场景',
        placeholderZh: '如：显手指修长 / 叠戴高级感 / 礼盒送人（选填）',
        value: '',
      },
    ];
    extraAssets = [
      { slotKey: 'SIZE_CHART', labelZh: '实测尺寸 / 参照对比图', hintZh: '可选：有真实卡尺/尺码表图片可直接上传' },
      { slotKey: 'DETAIL_CERT', labelZh: '微距细节 / 材质证书图', hintZh: '可选：有国检/GIA/材质证书可直接嵌入' },
      { slotKey: 'GIFT_BOX', labelZh: '真实礼盒包装图', hintZh: '可选：未传则由影棚按品牌 DNA 自动拍摄礼盒图' },
    ];
    summaryZh = `动笔策划 **${brief.productName}** 的专属详情页前，我先跟你核实几个**光看图绝对猜不准的真实信息**（真实材质、精确尺寸、克重、售价），避免 AI 瞎编材质或毫米数！\n\n有准确数据的填一下就行；**暂时没有的直接留空——留空项我绝不杜撰，会自动按纯视觉美学与工艺质感来策划版式**！`;
  }

  const defaultChannel: DetailChannelStyle =
    brief.platform === 'douyin_9_16' || brief.platform === 'xiaohongshu_3_4'
      ? 'douyin_xhs'
      : 'taobao_tmall';

  return {
    channel: defaultChannel,
    summaryZh,
    fields,
    extraAssets,
  };
}

export function buildDetailPhotoSlots(brief: ProductAnalysisBrief): DetailPagePhotoSlot[] {
  const theme = resolveBrandPosterTheme(brief);
  const identity =
    brief.visualIdentityAnchor?.trim() ||
    `${brief.productName} (${brief.metalLabel}, ${brief.gemstoneSummary})`;
  const noText =
    'CRITICAL: Pure commercial photograph ONLY — zero text, zero watermarks, zero extra logos, zero raw casual human hands holding the product. Preserve 100% authentic product structure, exact component/bead/handle count, materials, and true colors from reference images.';

  const hasWearingRef =
    typeof brief.wearingReferenceIndex === 'number' && brief.wearingReferenceIndex >= 0;
  const wearingScaleNote = hasWearingRef
    ? `CRITICAL REAL-WORLD ON-BODY SCALE LOCK: Image 1 is the merchant's ACTUAL real-world wearing photograph showing the 100% TRUE physical size and product-to-body ratio of "${brief.productName}". Strictly lock that exact modest authentic physical proportion relative to the wearer's neck/shoulders/torso — DO NOT enlarge! Upgrade ONLY clothing, styling, lighting, and studio backdrop.`
    : 'PHYSICAL SCALE GUARD: Keep authentic modest real-world wearing/in-use proportion relative to the human body or scene props — never exaggerate or oversize the product.';

  const fullSubjectFraming =
    'MANDATORY COMPLETE-SUBJECT COMPOSITION LOCK: Frame the ENTIRE product 100% intact inside the image with at least 18%–26% clean breathing negative space on ALL FOUR sides (top, bottom, left, right). NEVER crop, amputate, or clip bag handles, straps, product bottom edges, pendant chains, or model posture awkwardly against the frame border!';

  return [
    {
      slotKey: 'PHOTO_HERO',
      labelZh: '首屏 KV 商业大片',
      descZh: '用于 01 首屏满幅海报，立体侧逆光 + 下方自然压暗留白区',
      aspectRatio: '3:4',
      status: 'pending',
      promptEn: `${fullSubjectFraming} High-fashion luxury commercial e-commerce campaign cover photograph of the COMPLETE EXACT product (${identity}) staged artfully on ${theme.sceneDir}. ${theme.lightingSig}. Position the product cleanly in the upper-middle focal stage with generous breathing space around all edges and in the lower 24% for magazine typography. Avoid: ${theme.prohibited}. ${noText}`,
    },
    {
      slotKey: 'PHOTO_MACRO',
      labelZh: '120mm 工艺解剖微距',
      descZh: '用于 03 材质工艺引线标注屏，极致清晰展现肌理与光泽',
      aspectRatio: '1:1',
      status: 'pending',
      promptEn: `Refined 120mm commercial macro close-up photograph composed with intentional gallery rule-of-thirds framing on the signature craftsmanship, fine material grain, hardware/stitching/gemstone luster, and structural artistry of the EXACT product (${identity}) resting on ${theme.sceneDir}. Balanced focal breathing space, razor-sharp micro-contrast, pinpoint specular highlights, tactile depth. Avoid: ${theme.prohibited}. ${noText}`,
    },
    {
      slotKey: 'PHOTO_WEARING',
      labelZh: '杂志上身 / 场景大片',
      descZh: '用于 04 不对称穿搭场景拼版，严格锁定实拍物理比例',
      aspectRatio: '3:4',
      status: 'pending',
      promptEn: `${wearingScaleNote} ${fullSubjectFraming} Three-quarter editorial lookbook photograph (medium-wide magazine framing from shoulders/head or collarbone to below hips so BOTH the wearer's relaxed posture AND the 100% COMPLETE product — including full handles, straps, and entire bottom base — sit comfortably inside the frame with generous top and bottom margins, NEVER tightly zoomed in or cropping off the bottom of a bag or top of handles!) featuring the EXACT product (${identity}) styled cleanly to harmonize with ${theme.sceneDir} (${theme.lightingSig}). Quiet minimalist studio atmosphere, authentic lived-in luxury. Avoid: ${theme.prohibited}. ${noText}`,
    },
    {
      slotKey: 'PHOTO_SPEC',
      labelZh: '正视平拍 · 尺寸标尺底图',
      descZh: '用于 05 工程双箭头尺寸标尺图，居中端正无透视变形',
      aspectRatio: '4:3',
      status: 'pending',
      promptEn: `${fullSubjectFraming} Clean orthographic commercial studio catalog photograph displaying the 100% COMPLETE exact product (${identity}) laid straight, symmetrical, and crystal-clear dead-center with generous 24% even margins on all four sides over a smooth neutral matte surface (${theme.sceneDir}), soft physically grounded contact shadow. Avoid: ${theme.prohibited}. ${noText}`,
    },
    {
      slotKey: 'PHOTO_GIFT',
      labelZh: '礼盒仪式感大片',
      descZh: '用于 06 满幅开箱体验与印章背书屏',
      aspectRatio: '4:3',
      status: 'pending',
      promptEn: `${fullSubjectFraming} Elevated luxury gift unboxing campaign photograph: the 100% COMPLETE exact product (${identity}) artfully presented beside a refined minimalist rigid gift box and tactile ribbon/paper accents on ${theme.sceneDir} (${theme.lightingSig}). Balanced architectural staging with generous margins on all sides and clean lower 24% for brand assurance copy. Avoid: ${theme.prohibited}. ${noText}`,
    },
  ];
}

function compactPhrase(text: string, maxLen: number): string {
  const clean = String(text ?? '')
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .trim();
  const isLatin = !/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(clean);
  const limit = isLatin ? Math.max(maxLen * 3, 28) : maxLen;
  if (clean.length <= limit) return clean;
  if (isLatin) {
    // NEVER chop English words mid-word (e.g. "Precision-c...") — break cleanly on whole words!
    const words = clean.split(/\s+/).filter(Boolean);
    let out = '';
    for (const w of words) {
      const cand = out ? `${out} ${w}` : w;
      if (cand.length <= limit) {
        out = cand;
      } else {
        break;
      }
    }
    return out || clean.slice(0, limit).trim();
  }
  // Split cleanly on natural Chinese/punctuation clause separators instead of slicing mid-word
  const parts = clean
    .split(/[·、，,+/；;|]/)
    .map((p) => p.trim())
    .filter(Boolean);
  let out = '';
  for (const part of parts) {
    const candidate = out ? `${out} · ${part}` : part;
    if (candidate.length <= limit) {
      out = candidate;
    } else if (!out) {
      out = part.length <= limit ? part : part.slice(0, limit);
      break;
    } else {
      break;
    }
  }
  return out || clean.slice(0, limit);
}

function compactRulerLabel(text: string, maxLen = 14): string {
  const clean = String(text ?? '')
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .trim();
  return compactPhrase(clean, maxLen);
}

/**
 * Checks whether rendered visible text inside an HTML `<section>` accidentally contains
 * Simplified/Traditional Chinese characters when targeting a non-Chinese marketplace (en/es/de/fr/ko/th).
 */
function hasUnexpectedHanLeak(html: string, targetLangCode: ContentLanguageCode): boolean {
  if (targetLangCode === 'zh' || targetLangCode === 'zh-TW' || targetLangCode === 'ja') {
    return false;
  }
  const visibleOnly = html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
  return /[\u4e00-\u9fff]/.test(visibleOnly);
}

function localizeSpecKeyEn(key: string, fallbackZh: string): string {
  const map: Record<string, string> = {
    dimensions: 'Dimensions',
    chainLength: 'Length / Size',
    strap: 'Strap / Drop',
    weight: 'Weight',
    material: 'Materials',
    ingredients: 'Key Ingredients',
    capacity: 'Capacity',
    price: 'Price',
    painPoint: 'Signature Highlight',
    origin: 'Origin',
  };
  return map[key] || (/[\u4e00-\u9fff]/.test(fallbackZh) ? 'Specification' : fallbackZh);
}

function resolveLocalizedBrandTitle(theme: BrandPosterTheme, targetLangCode: ContentLanguageCode): string {
  if (targetLangCode === 'zh' || targetLangCode === 'zh-TW') return theme.brandName;
  if (theme.brandEnglishName && !/[\u4e00-\u9fff]/.test(theme.brandEnglishName)) {
    return theme.brandEnglishName.trim();
  }
  if (!/[\u4e00-\u9fff]/.test(theme.brandName)) return theme.brandName.trim();
  return 'ATELIER FINE EDITION';
}

function buildFallbackPosterCopy(
  brief: ProductAnalysisBrief,
  intakeFields: DetailIntakeField[],
  channel: DetailChannelStyle,
  targetLangCode: ContentLanguageCode = 'zh',
): StructuredPosterCopy {
  const theme = resolveBrandPosterTheme(brief);
  const byKey = (k: string) => intakeFields.find((f) => f.key === k)?.value?.trim();
  const isNonZh = targetLangCode !== 'zh' && targetLangCode !== 'zh-TW';

  if (isNonZh) {
    const cleanEn = (s?: string, fb = ''): string => {
      const t = String(s ?? '').trim();
      if (!t || /[\u4e00-\u9fff]/.test(t)) return fb;
      return t;
    };
    const brandEn = resolveLocalizedBrandTitle(theme, targetLangCode);
    const prodNameEn = cleanEn(brief.productName, 'Atelier Signature Edition');
    const matValEn = cleanEn(byKey('material') || byKey('ingredients') || brief.metalLabel, 'Fine Atelier Finish');
    const dimValEn = cleanEn(byKey('dimensions'), '');
    const sideValEn = cleanEn(byKey('chainLength') || byKey('strap') || byKey('weight'), '');
    const painValEn = cleanEn(byKey('painPoint'), 'Refined everyday silhouette crafted for effortless styling');
    const highlightsEn = (
      brief.craftHighlights?.filter((h) => !/[\u4e00-\u9fff]/.test(h))?.length
        ? brief.craftHighlights.filter((h) => !/[\u4e00-\u9fff]/.test(h))
        : brief.suggestedSellingPoints?.filter((h) => !/[\u4e00-\u9fff]/.test(h))?.length
          ? brief.suggestedSellingPoints.filter((h) => !/[\u4e00-\u9fff]/.test(h))
          : ['Architectural Silhouette', 'Hand-Finished Craftsmanship', 'Effortless Everyday Balance']
    ).slice(0, 3);

    const specRowsEn: Array<{ label: string; value: string }> = [
      { label: 'Product', value: prodNameEn },
      ...(matValEn ? [{ label: 'Materials', value: matValEn }] : []),
      ...intakeFields
        .filter((f) => f.value.trim() && f.key !== 'material' && f.key !== 'painPoint' && !/[\u4e00-\u9fff]/.test(f.value))
        .map((f) => ({ label: localizeSpecKeyEn(f.key, f.labelZh), value: f.value.trim() })),
      ...(brief.suggestedPrice && !/[\u4e00-\u9fff]/.test(brief.suggestedPrice)
        ? [{ label: 'Official Price', value: brief.suggestedPrice }]
        : []),
    ].slice(0, 6);

    return {
      heroEyebrow: `${brandEn} · SIGNATURE COLLECTION`,
      heroVerticalPoetry: 'MODERN ATELIER CRAFT',
      heroHeadline: cleanEn(brief.suggestedHeadline, prodNameEn),
      heroSubhead: cleanEn(brief.suggestedSubhead, painValEn),
      heroTags: [
        compactPhrase(highlightsEn[0] || 'Refined Craft', 12),
        compactPhrase(highlightsEn[1] || 'Balanced Scale', 12),
        'Gift-Ready Edition',
      ],
      priceDisplay:
        brief.suggestedPrice && !/[\u4e00-\u9fff]/.test(brief.suggestedPrice)
          ? brief.suggestedPrice
          : '',
      manifestoWatermarkEn: 'ATELIER EDITION',
      manifestoTitle: 'Designed to Hold the Light',
      manifestoQuote: painValEn,
      sellingPoints: [
        {
          title: compactPhrase(highlightsEn[0] || 'Architectural Craft', 14),
          metric: 'CRAFT 01',
          desc: 'Precision-finished contours and balanced reflection designed to stay timeless up close.',
        },
        {
          title: compactPhrase(highlightsEn[1] || 'True-to-Life Scale', 14),
          metric: 'SCALE 02',
          desc: 'Calibrated to real-world anatomical proportion for an understated, effortless presence.',
        },
        {
          title: compactPhrase(highlightsEn[2] || 'Versatile Styling', 14),
          metric: 'STYLE 03',
          desc: 'Pairs seamlessly with tailored daytime silhouettes and elevated evening attire.',
        },
      ],
      craftEyebrow: 'MACRO ANATOMY / CRAFTSMANSHIP',
      craftTitle: 'Craftsmanship Worth Examining Up Close',
      craftLead: cleanEn(
        brief.gemstoneSummary,
        'Every edge, polish transition, and structural join is individually inspected for lasting brilliance.',
      ),
      calloutPins: [
        { label: compactPhrase(highlightsEn[0] || 'Signature Focal Detail', 12), sub: dimValEn || 'Balanced form', xPct: 32, yPct: 34, align: 'left' },
        { label: compactPhrase(highlightsEn[1] || 'Hand-Polished Finish', 12), sub: 'Soft specular sheen', xPct: 68, yPct: 54, align: 'right' },
        { label: compactPhrase(highlightsEn[2] || 'Comfort-Fit Profile', 12), sub: 'All-day ease', xPct: 34, yPct: 74, align: 'left' },
      ],
      craftMetrics: [
        { label: 'FINISH', value: matValEn },
        { label: 'PROPORTION', value: [dimValEn, sideValEn].filter(Boolean).join(' · ') || 'Authentic Studio Scale' },
      ],
      lookbookTitle: 'Effortless Real-World Proportion',
      lookbookVerticalLine: 'QUIET LUXURY · TRUE SCALE',
      lookbookStory:
        'Photographed at authentic physical scale—designed to elevate crisp shirting, cashmere knits, and evening tailoring without overwhelming the silhouette.',
      occasions: [
        { tag: '01 DAILY WEAR', tip: 'Subtle sculptural accent with crisp daytime tailoring' },
        { tag: '02 EVENING & DATE', tip: 'Catches warm ambient light with understated poise' },
        { tag: '03 GIFTING', tip: 'Presented in our signature rigid gift box, ready to give' },
      ],
      dimensionTitle: 'Dimensions & Specifications',
      rulerTopLabel: dimValEn || 'Authentic Scale',
      rulerSideLabel: sideValEn || 'Ergonomic Fit',
      rulerNote: 'Hand-measured studio specifications; minor artisanal tolerances are natural to hand-finished pieces.',
      specRows: specRowsEn,
      careNote:
        'Care Guide: Avoid direct contact with fragrance, lotions, or harsh chemicals. Wipe gently with a soft dry cloth and store inside the lined presentation box.',
      giftHeadline: 'Signature Gift Presentation',
      giftSubhead: 'Thoughtfully packaged for self-gifting or milestone occasions, arriving in museum-grade protective presentation.',
      trustStamps: [
        { title: 'TRUE TO PHOTO', sub: 'Authentic studio capture' },
        { title: 'SIGNATURE BOX', sub: 'Protective gift packaging' },
        { title: 'WORRY-FREE CARE', sub: 'Dedicated after-sales support' },
      ],
      sealChars: 'ATELIER',
    };
  }

  const dimVal = byKey('dimensions') || '';
  const sideVal = byKey('chainLength') || byKey('strap') || byKey('weight') || '';
  const weightVal = byKey('weight') || byKey('capacity') || '';
  const matVal = byKey('material') || byKey('ingredients') || brief.metalLabel || '以实拍材质为准';
  const painVal = byKey('painPoint') || '日常通勤优雅不撞款 · 礼赠体面';

  const highlights = (
    brief.craftHighlights?.length
      ? brief.craftHighlights
      : brief.suggestedSellingPoints?.length
        ? brief.suggestedSellingPoints
        : ['甄选核心材质', '手工细节打磨', '百搭克制高级感']
  ).slice(0, 3);

  const specRows: Array<{ label: string; value: string }> = [
    { label: '商品名称', value: brief.productName },
    { label: '核心材质', value: matVal },
    ...intakeFields
      .filter((f) => f.value.trim() && f.key !== 'material' && f.key !== 'painPoint')
      .map((f) => ({ label: f.labelZh, value: f.value.trim() })),
    ...(brief.suggestedPrice ? [{ label: '官方参考价', value: brief.suggestedPrice }] : []),
  ].slice(0, 6);

  return {
    heroEyebrow: `${theme.brandName} · ${brief.industryLabel || '高定系列'}`,
    heroVerticalPoetry: theme.isOriental ? '器物有灵 · 颈间宋韵' : '克制线条 · 日常高定',
    heroHeadline: brief.suggestedHeadline || compactPhrase(brief.productName, 10),
    heroSubhead:
      channel === 'douyin_xhs'
        ? `${compactPhrase(highlights[0] ?? matVal, 12)} · ${compactPhrase(painVal, 16)}`
        : brief.suggestedSubhead || compactPhrase(brief.gemstoneSummary || matVal, 28),
    heroTags: [
      compactPhrase(highlights[0] || '甄选材质', 8),
      compactPhrase(highlights[1] || '精工细作', 8),
      channel === 'douyin_xhs' ? '实拍锁比例' : '礼盒直发',
    ],
    priceDisplay: brief.suggestedPrice || '¥368',
    manifestoWatermarkEn: theme.isOriental ? 'ORIENTAL CRAFT' : 'ATELIER EDITION',
    manifestoTitle:
      channel === 'douyin_xhs' ? '为什么一眼就显高级？' : '不喧哗的东方器物美学',
    manifestoQuote:
      channel === 'douyin_xhs'
        ? `拒绝廉价通货与夸张比例——${painVal}，近看细节、远看气质。`
        : `以克制留白呼应真实材质肌理，摒弃繁复堆砌，让每一次日常佩戴都自带从容气场。`,
    sellingPoints: [
      {
        title: compactPhrase(highlights[0] || '甄选材质肌理', 12),
        metric: 'CRAFT 01',
        desc: `${matVal}，经多道手工修整打磨，近距微距下依然温润耐看。`,
      },
      {
        title: compactPhrase(highlights[1] || '黄金真实比例', 12),
        metric: 'SCALE 02',
        desc: `${dimVal}${weightVal ? `，${weightVal}` : ''}，视觉轻盈灵动不累赘。`,
      },
      {
        title: compactPhrase(highlights[2] || '多场景自成焦点', 12),
        metric: 'STYLE 03',
        desc: `${painVal}，素衣通勤与雅致礼宴皆能轻松驾驭。`,
      },
    ],
    craftEyebrow: 'MACRO ANATOMY / 工艺解剖',
    craftTitle: '放大 10 倍，仍经得起细品',
    craftLead: brief.gemstoneSummary || '每一处接缝、肌理与光泽均按实体原品 1:1 苛刻打磨',
    calloutPins: [
      {
        label: compactPhrase(highlights[0] || '核心主材肌理', 10),
        sub: compactRulerLabel(dimVal, 14),
        xPct: 32,
        yPct: 34,
        align: 'left',
      },
      {
        label: compactPhrase(highlights[1] || '手工细节工艺', 10),
        sub: '立体柔光质感',
        xPct: 68,
        yPct: 54,
        align: 'right',
      },
      {
        label: compactPhrase(highlights[2] || '精致收尾细节', 10),
        sub: '温润亲肤耐用',
        xPct: 34,
        yPct: 74,
        align: 'left',
      },
    ],
    craftMetrics: [
      { label: '核心材质', value: compactPhrase(matVal, 26) },
      {
        label: '实测规格',
        value: `${compactRulerLabel(dimVal, 16)}${sideVal ? ` · ${compactRulerLabel(sideVal, 12)}` : ''}`,
      },
    ],
    lookbookTitle: channel === 'douyin_xhs' ? '真实上身 · 不夸张不显老' : '素衣微光 · 自在气韵',
    lookbookVerticalLine: theme.isOriental ? '一念清雅 · 四季皆宜' : '松弛美学 · 真实比例',
    lookbookStory: `严格对照真实上身比例呈现，搭配米白棉麻、真丝针织或极简西装，轻松提亮整体穿搭质感，告别呆板老气。`,
    occasions: [
      { tag: '01 日常通勤', tip: '配素色针织/衬衫，低调点睛' },
      { tag: '02 雅集茶叙', tip: '呼应新中式/棉麻质感，温润耐看' },
      { tag: '03 礼宴赠礼', tip: '精致礼盒直发，自留送人皆体面' },
    ],
    dimensionTitle: '实测尺寸与商品参数',
    rulerTopLabel: compactRulerLabel(dimVal, 16),
    rulerSideLabel: compactRulerLabel(sideVal, 12),
    rulerNote: '以上尺寸为实物手工平铺测量，因批次及测量方式不同可能存在 ±1-2mm 细微误差',
    specRows,
    careNote: '保养建议：避免接触香水/化学洗涤剂与剧烈磕碰，不佩戴时请擦拭干净放回绒布礼盒密封保存。',
    giftHeadline: '仪式感礼盒 · 安心直达',
    giftSubhead: '无论是犒赏自己还是节日赠礼，开箱瞬间即享品牌画册级体面质感',
    trustStamps: [
      { title: '原品实拍', sub: '外观与实拍严格一致' },
      { title: '精装礼盒', sub: '防震礼盒完好发出' },
      { title: '无忧售后', sub: '7 天无理由 · 专属保养' },
    ],
    sealChars: theme.isOriental ? '雅韵' : '甄选',
  };
}

/**
 * Generates shared global CSS for the 750px full-bleed luxury e-commerce poster system,
 * strictly inheriting the locked Brand DNA palette, self-hosted SIL-OFL luxury fonts,
 * and unified typography tokens (`--font-display`, `--font-body`, `--display-weight`).
 */
export function buildDetailPosterGlobalCss(
  theme: BrandPosterTheme,
  targetLangCode: ContentLanguageCode = 'zh',
  fontPreset?: DetailFontPreset,
): string {
  const effectiveFontPreset =
    fontPreset ?? resolveDefaultDetailFontPreset(targetLangCode, theme.isOriental);
  const fontCssBlock = buildDetailFontCssBlock(effectiveFontPreset, targetLangCode);
  return `
  ${fontCssBlock}
  :root {
    --paper-bg: ${theme.paperBg};
    --dark-bg: ${theme.darkBlockBg};
    --dark-ink: ${theme.darkBlockInk};
    --dark-muted: ${theme.darkMutedInk};
    --tint-bg: ${theme.softTintBg};
    --ink: ${theme.primaryInk};
    --muted: ${theme.mutedInk};
    --accent: ${theme.accentOnDark};
    --accent-dark: ${theme.accentOnDark};
    --accent-light: ${theme.accentOnLight};
    --accent-ink: ${theme.accentInk};
    --seal: ${theme.sealColor};
    --hairline: rgba(24, 24, 27, 0.12);
    --hairline-dark: rgba(250, 247, 242, 0.16);
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 750px;
    margin: 0 auto;
    background: var(--paper-bg);
    color: var(--ink);
    font-family: var(--font-body);
    -webkit-font-smoothing: antialiased;
    text-rendering: optimizeLegibility;
  }
  .serif { font-family: var(--font-display); }
  .v-rl { writing-mode: vertical-rl; text-orientation: upright; letter-spacing: 6px; }
  .dp-brand-logo-wrap { display: inline-flex; align-items: center; gap: 12px; }
  .dp-brand-logo { max-height: 40px; max-width: 168px; width: auto; height: auto; object-fit: contain; filter: drop-shadow(0 2px 8px rgba(0,0,0,0.32)); }
  .dp-brand-logo-footer { max-height: 28px; max-width: 132px; width: auto; height: auto; object-fit: contain; }
  section.dp-sec { width: 750px; position: relative; overflow: hidden; display: block; }
  img.dp-img { display: block; width: 100%; height: 100%; object-fit: cover; }

  /* 01 FULL-BLEED FLAGSHIP HERO (Unobstructed Center Product + Clean Bottom Editorial Lockup) */
  .dp-hero { height: 1000px; background: var(--dark-bg); }
  .dp-hero-top {
    position: absolute; top: 0; left: 0; right: 0; padding: 34px 44px 72px;
    display: flex; justify-content: space-between; align-items: center; gap: 16px;
    background: linear-gradient(180deg, rgba(14,11,10,0.62) 0%, rgba(14,11,10,0) 100%);
    color: #FAF7F2;
  }
  .dp-masthead { font-size: 13px; letter-spacing: 3px; font-weight: 600; opacity: 0.94; text-transform: uppercase; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 440px; }
  .dp-hero-edition {
    flex-shrink: 0; font-size: 12px; letter-spacing: 2px; color: var(--accent-dark);
    border: 1px solid rgba(250,247,242,0.28); background: rgba(14,11,10,0.34);
    padding: 5px 14px; backdrop-filter: blur(8px); white-space: nowrap;
  }
  .dp-hero-vert {
    font-size: 18px; color: rgba(250,247,242,0.92); padding-right: 10px;
    border-right: 1px solid rgba(250,247,242,0.45); line-height: 1.4;
  }
  .dp-hero-bottom {
    position: absolute; bottom: 0; left: 0; right: 0; padding: 130px 44px 44px;
    background: linear-gradient(0deg, rgba(14,11,10,0.94) 0%, rgba(14,11,10,0.72) 52%, rgba(14,11,10,0) 100%);
    color: #FAF7F2;
  }
  .dp-hero-title {
    font-size: 46px; font-weight: var(--display-weight, 500); letter-spacing: var(--display-tracking, 0.02em); line-height: 1.2;
    word-break: keep-all; overflow-wrap: anywhere; text-shadow: 0 2px 16px rgba(0,0,0,0.35);
  }
  .dp-hero-rule { width: 48px; height: 2px; background: var(--accent-dark); margin: 16px 0 14px; }
  .dp-hero-foot { display: flex; align-items: flex-end; justify-content: space-between; gap: 22px; }
  .dp-hero-left { min-width: 0; flex: 1; }
  .dp-hero-sub { font-size: 18px; line-height: 1.58; color: rgba(250,247,242,0.86); }
  .dp-hero-tags { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px; }
  .dp-hero-tag {
    font-size: 13.5px; letter-spacing: 1px; padding: 4px 12px;
    border: 1px solid rgba(250,247,242,0.3); background: rgba(255,255,255,0.08);
    color: #FAF7F2; border-radius: 2px;
  }
  .dp-price-stamp {
    flex-shrink: 0; border: 1px solid var(--accent-dark); background: rgba(14,11,10,0.68);
    backdrop-filter: blur(8px); padding: 12px 22px; text-align: right; min-width: 158px;
  }
  .dp-price-stamp small { display: block; font-size: 11.5px; letter-spacing: 2.5px; color: var(--accent-dark); font-weight: 600; margin-bottom: 4px; }
  .dp-price-stamp strong { font-size: 32px; font-weight: 700; color: #FFFFFF; letter-spacing: 1px; }

  /* 02 DARK LUXURY 3-PILLAR VALUE CARDS (Scannable in 1 Glance — Zero Text Wall!) */
  .dp-manifesto { background: var(--dark-bg); color: var(--dark-ink); padding: 64px 44px 68px; }
  .dp-watermark {
    position: absolute; top: 20px; left: 44px; right: 44px; text-align: right; font-size: 80px; font-weight: 700;
    letter-spacing: 6px; color: rgba(250,247,242,0.045); white-space: nowrap; overflow: hidden; pointer-events: none;
  }
  .dp-man-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 24px; margin-bottom: 36px; }
  .dp-kicker-dark { font-size: 12.5px; letter-spacing: 3.5px; color: var(--accent-dark); font-weight: 600; text-transform: uppercase; }
  .dp-kicker { font-size: 12.5px; letter-spacing: 3.5px; color: var(--accent-light); font-weight: 700; text-transform: uppercase; }
  .dp-man-title { font-size: 36px; font-weight: var(--display-weight, 500); letter-spacing: var(--display-tracking, 0.02em); line-height: 1.24; margin-top: 10px; color: var(--dark-ink); }
  .dp-man-quote { margin-top: 12px; font-size: 17.5px; line-height: 1.68; color: var(--dark-muted); max-width: 580px; }
  .dp-seal-box {
    flex-shrink: 0; width: 44px; padding: 9px 0; border: 1.5px solid var(--seal);
    color: var(--seal); font-size: 20px; font-weight: 700; text-align: center; line-height: 1.3;
  }
  .dp-val-cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
  .dp-val-card {
    background: rgba(255,255,255,0.045); border: 1px solid var(--hairline-dark);
    border-top: 2px solid var(--accent-dark); padding: 24px 20px 26px;
    display: flex; flex-direction: column; justify-content: flex-start;
  }
  .dp-val-card-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; }
  .dp-val-num { font-size: 30px; font-weight: 700; color: var(--accent-dark); line-height: 1; }
  .dp-val-badge {
    font-size: 11px; letter-spacing: 1.5px; color: var(--accent-dark); font-weight: 600;
    border: 1px solid rgba(223,190,122,0.4); padding: 2px 8px;
  }
  .dp-val-card h3 { font-size: 20px; font-weight: 700; color: var(--dark-ink); line-height: 1.35; margin-bottom: 10px; }
  .dp-val-card p { font-size: 15px; line-height: 1.65; color: var(--dark-muted); }

  /* 03 GALLERY PAPER CRAFT ANATOMY (Unobstructed Macro + Structured 3-Point Breakdown!) */
  .dp-craft { background: var(--paper-bg); color: var(--ink); }
  .dp-craft-head { padding: 58px 44px 30px; }
  .dp-h2 { font-size: 36px; font-weight: var(--display-weight, 500); letter-spacing: var(--display-tracking, 0.02em); margin-top: 10px; line-height: 1.22; color: var(--ink); }
  .dp-lead { font-size: 17px; color: var(--muted); margin-top: 10px; line-height: 1.6; max-width: 620px; }
  .dp-macro-stage { position: relative; width: 750px; height: 640px; background: var(--tint-bg); overflow: hidden; }
  .dp-anatomy-bar {
    display: grid; grid-template-columns: repeat(3, 1fr);
    background: #FFFFFF; border-top: 1px solid var(--hairline); border-bottom: 1px solid var(--hairline);
  }
  .dp-anatomy-item { padding: 24px 22px; border-right: 1px solid var(--hairline); }
  .dp-anatomy-item:last-child { border-right: none; }
  .dp-anatomy-idx {
    display: inline-block; font-size: 12px; font-weight: 700; letter-spacing: 2px;
    color: var(--accent-light); margin-bottom: 8px;
  }
  .dp-anatomy-item strong { display: block; font-size: 18px; font-weight: 700; color: var(--ink); line-height: 1.35; }
  .dp-anatomy-item span { display: block; font-size: 14.5px; color: var(--muted); margin-top: 6px; line-height: 1.55; }
  .dp-craft-strip {
    display: grid; grid-template-columns: 1fr 1fr;
    background: var(--tint-bg); border-bottom: 1px solid var(--hairline);
  }
  .dp-craft-cell { padding: 24px 44px; }
  .dp-craft-cell:first-child { border-right: 1px solid var(--hairline); }
  .dp-craft-cell small { display: block; font-size: 12.5px; letter-spacing: 2.5px; color: var(--muted); font-weight: 600; margin-bottom: 6px; }
  .dp-craft-cell strong { font-size: 18px; line-height: 1.48; color: var(--ink); font-weight: 700; }

  /* 04 FULL-BLEED 750px EDITORIAL LOOKBOOK (Maximum Visual Impact — No Wasted Narrow Split!) */
  .dp-lookbook { background: var(--paper-bg); color: var(--ink); padding-top: 58px; }
  .dp-look-head { padding: 0 44px 28px; }
  .dp-look-story-top { margin-top: 12px; font-size: 17px; color: var(--muted); line-height: 1.65; max-width: 640px; }
  .dp-look-photo-full { position: relative; width: 750px; height: 780px; overflow: hidden; background: var(--tint-bg); }
  .dp-look-caption-pill {
    position: absolute; right: 28px; bottom: 24px;
    background: rgba(20,18,17,0.82); backdrop-filter: blur(8px);
    border-left: 2.5px solid var(--accent-dark); color: #FAF7F2;
    padding: 10px 18px; font-size: 15px; letter-spacing: 2px; font-weight: 600;
  }
  .dp-occ-bar {
    display: grid; grid-template-columns: repeat(3, 1fr);
    background: var(--dark-bg); color: var(--dark-ink);
  }
  .dp-occ-item { padding: 26px 24px; border-right: 1px solid var(--hairline-dark); }
  .dp-occ-item:last-child { border-right: none; }
  .dp-occ-item strong { display: block; font-size: 17.5px; color: var(--accent-dark); font-weight: 700; letter-spacing: 1px; margin-bottom: 7px; }
  .dp-occ-item span { font-size: 14.5px; color: var(--dark-muted); line-height: 1.55; }

  /* 05 SWISS GALLERY DIMENSION BLUEPRINT + SPEC SHEET (Pure Legibility & Rational Trust) */
  .dp-dim { background: #FFFFFF; color: var(--ink); padding: 60px 0 60px; }
  .dp-dim-head { padding: 0 44px 26px; display: flex; justify-content: space-between; align-items: baseline; }
  .dp-ruler-frame {
    position: relative; margin: 0 44px; width: 662px; height: 470px;
    border-radius: 14px; overflow: hidden; background: var(--tint-bg);
    border: 1px solid var(--hairline); box-shadow: 0 10px 28px rgba(24,24,27,0.06);
  }
  .dp-ruler-top {
    position: absolute; top: 16px; left: 54px; right: 54px;
    display: flex; align-items: center; gap: 10px; z-index: 3;
  }
  .dp-ruler-line-h {
    flex: 1; height: 2px; background: rgba(255,255,255,0.92);
    box-shadow: 0 1px 4px rgba(0,0,0,0.65); position: relative;
  }
  .dp-ruler-line-h::before, .dp-ruler-line-h::after {
    content: ""; position: absolute; top: -5px; width: 2px; height: 12px;
    background: rgba(255,255,255,0.92); box-shadow: 0 1px 4px rgba(0,0,0,0.65);
  }
  .dp-ruler-line-h::before { left: 0; }
  .dp-ruler-line-h::after { right: 0; }
  .dp-ruler-pill {
    background: rgba(20,20,22,0.88); color: #FFFFFF; padding: 6px 15px; border-radius: 999px;
    border: 1px solid rgba(255,255,255,0.28); font-size: 14.5px; font-weight: 600;
    letter-spacing: 0.8px; white-space: nowrap; box-shadow: 0 4px 12px rgba(0,0,0,0.28);
  }
  .dp-ruler-side {
    position: absolute; top: 72px; bottom: 38px; right: 18px;
    display: flex; flex-direction: column; align-items: center; gap: 8px; z-index: 3;
  }
  .dp-ruler-side .dp-ruler-pill {
    max-width: 196px; white-space: nowrap; text-align: center;
    font-size: 13px; line-height: 1.35; padding: 6px 13px; border-radius: 999px;
  }
  .dp-ruler-line-v {
    flex: 1; width: 2px; background: rgba(255,255,255,0.92);
    box-shadow: 0 1px 4px rgba(0,0,0,0.65); position: relative;
  }
  .dp-ruler-line-v::before, .dp-ruler-line-v::after {
    content: ""; position: absolute; left: -5px; height: 2px; width: 12px;
    background: rgba(255,255,255,0.92); box-shadow: 0 1px 4px rgba(0,0,0,0.65);
  }
  .dp-ruler-line-v::before { top: 0; }
  .dp-ruler-line-v::after { bottom: 0; }
  .dp-ruler-note { padding: 14px 44px 0; font-size: 13.5px; color: var(--muted); }
  .dp-spec-grid {
    margin: 28px 44px 0; border-top: 2px solid var(--ink);
    display: grid; grid-template-columns: 1fr 1fr;
  }
  .dp-spec-cell {
    padding: 18px 18px 18px 0; border-bottom: 1px solid var(--hairline);
  }
  .dp-spec-cell:nth-child(2n) { padding-left: 24px; padding-right: 0; border-left: 1px solid var(--hairline); }
  .dp-spec-cell small { display: block; font-size: 12.5px; letter-spacing: 1.5px; color: var(--muted); font-weight: 600; margin-bottom: 5px; }
  .dp-spec-cell strong { font-size: 18px; font-weight: 700; color: var(--ink); line-height: 1.45; }
  .dp-care-strip {
    margin: 26px 44px 0; padding: 18px 22px; background: var(--tint-bg);
    border-left: 3.5px solid var(--accent-light); font-size: 14.5px; color: #3F3F46; line-height: 1.65;
  }

  /* 06 FULL-BLEED GIFT RITUAL + BORDERED GUARANTEE CARDS + BRAND COLOPHON */
  .dp-gift { background: var(--dark-bg); color: var(--dark-ink); }
  .dp-gift-photo { position: relative; width: 750px; height: 500px; overflow: hidden; }
  .dp-gift-photo::after {
    content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 120px;
    background: linear-gradient(180deg, rgba(20,18,17,0) 0%, var(--dark-bg) 100%);
    pointer-events: none;
  }
  .dp-gift-body { padding: 24px 44px 54px; background: var(--dark-bg); position: relative; z-index: 2; }
  .dp-gift-title { font-size: 36px; font-weight: var(--display-weight, 500); letter-spacing: var(--display-tracking, 0.02em); margin-top: 8px; color: var(--dark-ink); }
  .dp-gift-sub { font-size: 17.5px; color: var(--dark-muted); margin-top: 10px; line-height: 1.6; max-width: 620px; }
  .dp-trust-row {
    margin-top: 30px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px;
  }
  .dp-trust-cell {
    padding: 20px 12px; text-align: center;
    background: rgba(255,255,255,0.045); border: 1px solid var(--hairline-dark);
  }
  .dp-trust-cell strong { display: block; font-size: 18px; color: var(--accent-dark); font-weight: 700; letter-spacing: 1.5px; margin-bottom: 7px; }
  .dp-trust-cell span { display: block; font-size: 13px; color: var(--dark-muted); line-height: 1.55; text-wrap: balance; word-break: keep-all; overflow-wrap: anywhere; }
  .dp-colophon {
    margin-top: 32px; padding-top: 22px; border-top: 1px solid var(--hairline-dark);
    display: flex; justify-content: space-between; align-items: center;
    font-size: 14px; letter-spacing: 3px; color: rgba(250,247,242,0.72);
  }
  .dp-seal-mini {
    border: 1.5px solid var(--seal); color: var(--seal); background: rgba(223,190,122,0.08);
    padding: 4px 10px; font-size: 14px; font-weight: 700; letter-spacing: 2.5px;
  }
`;
}

export function renderDetailSectionBlocks(
  brief: ProductAnalysisBrief,
  copy: StructuredPosterCopy,
  theme: BrandPosterTheme,
  targetLangCode: ContentLanguageCode = 'zh',
): DetailPageSectionBlock[] {
  const chrome = getDetailChromeLabels(targetLangCode);
  const showHeroLogo = Boolean(
    theme.brandLogoDataUrl &&
      (theme.logoPlacement === 'corner_subtle' || theme.logoPlacement === 'all_main_subtle'),
  );
  const showFooterLogo = Boolean(theme.brandLogoDataUrl && theme.logoPlacement !== 'none');
  const colophonBrandText =
    targetLangCode === 'zh' || targetLangCode === 'zh-TW'
      ? `${theme.brandEnglishName || theme.brandName} · ${theme.brandSloganZh || theme.tagline}`
      : `${theme.brandEnglishName || copy.heroEyebrow}`;

  const sections: DetailPageSectionBlock[] = [
    {
      id: 'kv_banner',
      order: 1,
      titleZh: '01 首屏视觉封面',
      subtitleZh: '满幅 KV 大片 · 零遮挡主视觉 + 品牌价签',
      slotKey: 'PHOTO_HERO',
      status: 'done',
      html: `<section class="dp-sec dp-hero" data-module="kv_banner" data-title="01 首屏视觉封面">
  <img class="dp-img" src="{{PHOTO_HERO}}" alt="${escHtml(brief.productName)}" />
  <div class="dp-hero-top">
    <div class="dp-brand-logo-wrap">
      ${showHeroLogo ? `<img class="dp-brand-logo" src="${theme.brandLogoDataUrl}" alt="${escHtml(theme.brandEnglishName || theme.brandName)}" />` : ''}
      <div class="dp-masthead">${escHtml(copy.heroEyebrow)}</div>
    </div>
    ${theme.isOriental ? `<div class="serif v-rl dp-hero-vert">${escHtml(copy.heroVerticalPoetry)}</div>` : `<div class="dp-hero-edition">${escHtml(copy.manifestoWatermarkEn || 'ATELIER EDITION')}</div>`}
  </div>
  <div class="dp-hero-bottom">
    <h1 class="serif dp-hero-title">${escHtml(copy.heroHeadline)}</h1>
    <div class="dp-hero-rule"></div>
    <div class="dp-hero-foot">
      <div class="dp-hero-left">
        <p class="dp-hero-sub">${escHtml(copy.heroSubhead)}</p>
        <div class="dp-hero-tags">
          ${copy.heroTags.slice(0, 3).map((t) => `<span class="dp-hero-tag">${escHtml(t)}</span>`).join('')}
        </div>
      </div>
      <div class="dp-price-stamp">
        <small>${escHtml(chrome.officialPrice)}</small>
        <strong class="serif">${escHtml(copy.priceDisplay)}</strong>
      </div>
    </div>
  </div>
</section>`,
    },
    {
      id: 'brand_manifesto',
      order: 2,
      titleZh: '02 核心卖点三支柱',
      subtitleZh: '深色品牌撞色 · 三列高转化卡片一眼扫完',
      status: 'done',
      html: `<section class="dp-sec dp-manifesto" data-module="brand_manifesto" data-title="02 核心卖点三支柱">
  <div class="serif dp-watermark">${escHtml(copy.manifestoWatermarkEn)}</div>
  <div class="dp-man-top">
    <div>
      <div class="dp-kicker-dark">${escHtml(chrome.whyThisPiece)}</div>
      <h2 class="serif dp-man-title">${escHtml(copy.manifestoTitle)}</h2>
      <p class="dp-man-quote">${escHtml(copy.manifestoQuote)}</p>
    </div>
    ${theme.isOriental ? `<div class="serif dp-seal-box">${escHtml(copy.sealChars)}</div>` : ''}
  </div>
  <div class="dp-val-cards">
    ${copy.sellingPoints
      .slice(0, 3)
      .map(
        (sp, i) => `<div class="dp-val-card">
      <div class="dp-val-card-head">
        <div class="serif dp-val-num">0${i + 1}</div>
        <span class="dp-val-badge">${escHtml(sp.metric)}</span>
      </div>
      <h3>${escHtml(sp.title)}</h3>
      <p>${escHtml(sp.desc)}</p>
    </div>`,
      )
      .join('\n    ')}
  </div>
</section>`,
    },
    {
      id: 'craft_callout',
      order: 3,
      titleZh: '03 工艺微距解剖',
      subtitleZh: '满幅无遮挡微距 + 三大工艺结构拆解栏',
      slotKey: 'PHOTO_MACRO',
      status: 'done',
      html: `<section class="dp-sec dp-craft" data-module="craft_callout" data-title="03 工艺微距解剖">
  <div class="dp-craft-head">
    <div class="dp-kicker">${escHtml(hasWrongLanguageLeak(copy.craftEyebrow || '', targetLangCode) ? chrome.craftKicker : copy.craftEyebrow || chrome.craftKicker)}</div>
    <h2 class="serif dp-h2">${escHtml(copy.craftTitle)}</h2>
    <p class="dp-lead">${escHtml(copy.craftLead)}</p>
  </div>
  <div class="dp-macro-stage">
    <img class="dp-img" src="{{PHOTO_MACRO}}" alt="${escHtml(brief.productName)} 工艺微距" />
  </div>
  <div class="dp-anatomy-bar">
    ${copy.calloutPins
      .slice(0, 3)
      .map(
        (pin, i) => `<div class="dp-anatomy-item">
      <span class="dp-anatomy-idx">DETAIL 0${i + 1}</span>
      <strong>${escHtml(pin.label)}</strong>
      <span>${escHtml(pin.sub)}</span>
    </div>`,
      )
      .join('\n    ')}
  </div>
  <div class="dp-craft-strip">
    ${copy.craftMetrics
      .slice(0, 2)
      .map((m, idx) => {
        const cleanLabel =
          hasWrongLanguageLeak(m.label || '', targetLangCode)
            ? idx === 0
              ? chrome.craftMaterialLabel
              : chrome.craftSpecLabel
            : m.label || (idx === 0 ? chrome.craftMaterialLabel : chrome.craftSpecLabel);
        return `<div class="dp-craft-cell">
      <small>${escHtml(cleanLabel)}</small>
      <strong>${escHtml(m.value)}</strong>
    </div>`;
      })
      .join('\n    ')}
  </div>
</section>`,
    },
    {
      id: 'lookbook_scene',
      order: 4,
      titleZh: '04 满幅佩戴种草',
      subtitleZh: '750px 满幅真人实拍 + 三场景穿搭指南',
      slotKey: 'PHOTO_WEARING',
      status: 'done',
      html: `<section class="dp-sec dp-lookbook" data-module="lookbook_scene" data-title="04 满幅佩戴种草">
  <div class="dp-look-head">
    <div class="dp-kicker">${escHtml(chrome.lookbookKicker)}</div>
    <h2 class="serif dp-h2">${escHtml(copy.lookbookTitle)}</h2>
    <p class="dp-look-story-top">${escHtml(copy.lookbookStory)}</p>
  </div>
  <div class="dp-look-photo-full">
    <img class="dp-img" src="{{PHOTO_WEARING}}" alt="${escHtml(brief.productName)} 上身场景" />
    ${copy.lookbookVerticalLine ? `<div class="serif dp-look-caption-pill">${escHtml(copy.lookbookVerticalLine)}</div>` : ''}
  </div>
  <div class="dp-occ-bar">
    ${copy.occasions
      .slice(0, 3)
      .map((o, idx) => {
        const cleanTag =
          hasWrongLanguageLeak(o.tag || '', targetLangCode)
            ? chrome.defaultOccasionTags[idx] ?? chrome.defaultOccasionTags[0]
            : o.tag || chrome.defaultOccasionTags[idx] || '';
        return `<div class="dp-occ-item">
      <strong>${escHtml(cleanTag)}</strong>
      <span>${escHtml(o.tip)}</span>
    </div>`;
      })
      .join('\n    ')}
  </div>
</section>`,
    },
    {
      id: 'dimension_spec',
      order: 5,
      titleZh: '05 瑞士白底尺寸参数',
      subtitleZh: '双色高对比标尺蓝图 + 极简参数表格墙',
      slotKey: 'PHOTO_SPEC',
      status: 'done',
      html: `<section class="dp-sec dp-dim" data-module="dimension_spec" data-title="05 瑞士白底尺寸参数">
  <div class="dp-dim-head">
    <div>
      <div class="dp-kicker">${escHtml(chrome.dimensionsKicker)}</div>
      <h2 class="serif dp-h2">${escHtml(copy.dimensionTitle)}</h2>
    </div>
  </div>
  <div class="dp-ruler-frame">
    <img class="dp-img" src="{{PHOTO_SPEC}}" alt="${escHtml(brief.productName)} 尺寸平拍" />
    <div class="dp-ruler-top">
      <div class="dp-ruler-line-h"></div>
      <span class="dp-ruler-pill">${escHtml(compactRulerLabel(copy.rulerTopLabel, 18))}</span>
      <div class="dp-ruler-line-h"></div>
    </div>
    <div class="dp-ruler-side">
      <div class="dp-ruler-line-v"></div>
      <span class="dp-ruler-pill">${escHtml(compactRulerLabel(copy.rulerSideLabel, 12))}</span>
      <div class="dp-ruler-line-v"></div>
    </div>
  </div>
  <p class="dp-ruler-note">${escHtml(chrome.rulerPrefix)}${escHtml(String(copy.rulerNote || '').replace(/^[※*・•\s]+/, ''))}</p>
  <div class="dp-spec-grid">
    ${copy.specRows
      .map(
        (r) => `<div class="dp-spec-cell">
      <small>${escHtml(r.label)}</small>
      <strong>${escHtml(r.value)}</strong>
    </div>`,
      )
      .join('\n    ')}
  </div>
  <div class="dp-care-strip">${escHtml(copy.careNote)}</div>
</section>`,
    },
    {
      id: 'gift_assurance',
      order: 6,
      titleZh: '06 礼盒开箱与保障',
      subtitleZh: '满幅礼盒仪式感 · 三重信任卡与品牌落款',
      slotKey: 'PHOTO_GIFT',
      status: 'done',
      html: `<section class="dp-sec dp-gift" data-module="gift_assurance" data-title="06 礼盒开箱与保障">
  <div class="dp-gift-photo">
    <img class="dp-img" src="{{PHOTO_GIFT}}" alt="${escHtml(brief.productName)} 礼盒包装" />
  </div>
  <div class="dp-gift-body">
    <div class="dp-kicker-dark">${escHtml(chrome.unboxingKicker)}</div>
    <h2 class="serif dp-gift-title">${escHtml(copy.giftHeadline)}</h2>
    <p class="dp-gift-sub">${escHtml(copy.giftSubhead)}</p>
    <div class="dp-trust-row">
      ${copy.trustStamps
        .slice(0, 3)
        .map(
          (st) => `<div class="dp-trust-cell">
        <strong class="serif">${escHtml(st.title)}</strong>
        <span>${escHtml(st.sub)}</span>
      </div>`,
        )
        .join('\n      ')}
    </div>
    <div class="dp-colophon">
      <div class="dp-brand-logo-wrap">
        ${showFooterLogo ? `<img class="dp-brand-logo-footer" src="${theme.brandLogoDataUrl}" alt="${escHtml(theme.brandEnglishName || theme.brandName)}" />` : ''}
        <span class="serif">${escHtml(colophonBrandText)}</span>
      </div>
      ${theme.isOriental ? `<span class="serif dp-seal-mini">${escHtml(copy.sealChars)}</span>` : `<span class="dp-kicker-dark">OFFICIAL FLAGSHIP</span>`}
    </div>
  </div>
</section>`,
    },
  ];
  return sections;
}

export function composeFullDetailHtml(
  title: string,
  globalCss: string,
  sections: DetailPageSectionBlock[],
  targetLangCode: ContentLanguageCode = 'zh',
): string {
  const suffix =
    targetLangCode === 'zh' || targetLangCode === 'zh-TW' ? '品牌详情页' : 'Editorial Detail Page';
  return `<!DOCTYPE html>
<html lang="${escHtml(targetLangCode)}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=750, initial-scale=1.0" />
<title>${escHtml(title)} · ${suffix}</title>
<style>${globalCss}</style>
</head>
<body>
${sections.map((s) => s.html).join('\n')}
</body>
</html>`;
}

interface BespokeSectionPlan {
  id: string;
  titleZh: string;
  subtitleZh: string;
  slotKey?: DetailPagePhotoSlot['slotKey'] | null;
  colorMode: 'photo_full' | 'dark_luxury' | 'gallery_light' | 'pure_white' | 'tint_editorial';
  layoutBlueprintEn: string;
  targetCopy: {
    kicker?: string;
    headline: string;
    subhead?: string;
    bodyPoints?: string[];
    priceOrBadge?: string;
    captionOrNote?: string;
  };
}

interface BespokeDetailBlueprint {
  conceptTitleZh: string;
  designRationaleZh: string;
  visualDirectionEn: string;
  themePalette?: {
    paperBg?: string;
    darkBlockBg?: string;
    tintBg?: string;
    accentHex?: string;
  };
  sections: BespokeSectionPlan[];
}

function mergeBespokePaletteWithWcagGuard(
  base: BrandPosterTheme,
  aiPalette?: BespokeDetailBlueprint['themePalette'],
): BrandPosterTheme {
  if (!aiPalette) return base;
  const validHex = (s?: string) => (s && /^#[0-9a-fA-F]{6}$/.test(s.trim()) ? s.trim() : null);

  let paperBg = base.paperBg;
  const candPaper = validHex(aiPalette.paperBg);
  if (candPaper && relativeLuminance(candPaper) >= 0.78) {
    paperBg = candPaper;
  }

  let tintBg = base.softTintBg;
  const candTint = validHex(aiPalette.tintBg);
  if (candTint && relativeLuminance(candTint) >= 0.68 && relativeLuminance(candTint) <= 0.96) {
    tintBg = candTint;
  }

  let darkBlockBg = base.darkBlockBg;
  const candDark = validHex(aiPalette.darkBlockBg);
  if (candDark) {
    const lum = relativeLuminance(candDark);
    darkBlockBg = lum <= 0.12 ? candDark : mixHex(candDark, '#0F0F12', 0.78);
  }

  let accentOnDark = base.accentOnDark;
  let accentOnLight = base.accentOnLight;
  const candAccent = validHex(aiPalette.accentHex);
  if (candAccent && isChromaticHex(candAccent)) {
    const onDark =
      contrastRatio(candAccent, darkBlockBg) >= 4.6
        ? candAccent
        : mixHex(candAccent, '#F8EFE2', 0.56);
    accentOnDark = contrastRatio(onDark, darkBlockBg) >= 4.5 ? onDark : base.accentOnDark;

    const onLight =
      contrastRatio(candAccent, paperBg) >= 4.6
        ? candAccent
        : mixHex(candAccent, '#18181B', 0.45);
    accentOnLight = contrastRatio(onLight, paperBg) >= 4.5 ? onLight : base.accentOnLight;
  }

  return {
    ...base,
    paperBg,
    softTintBg: tintBg,
    darkBlockBg,
    accentOnDark,
    accentOnLight,
    accent: accentOnDark,
  };
}

function sanitizeSafeSectionId(raw: string, order: number): string {
  const slug = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);
  return slug || `bespoke_sec_${order}`;
}

/**
 * Deterministic Typography Unifier:
 * Prevents adjacent AI-authored screens from mixing inconsistent system fallback fonts
 * (e.g., chunky Georgia Bold on Screen 2 vs thin Didot on Screen 3 vs Arial on Screen 4).
 * Rewrites hardcoded serif/sans font-family overrides cleanly onto our unified CSS variables
 * (`var(--font-display)` / `var(--font-body)`) so ALL screens stay 100% cohesive AND respond
 * instantaneously to the 1-click Font Pairing Switcher!
 */
function rewriteFontFamilyDecl(rawVal: string, originalMatch: string): string {
  const val = rawVal.trim();
  if (!val || /var\(\s*--font-/i.test(val) || /monospace|courier|menlo|consolas/i.test(val)) {
    return originalMatch;
  }
  const hasImportant = /!important/i.test(val);
  const importantSuffix = hasImportant ? ' !important' : '';
  const isSans =
    /sans-serif|inter|jakarta|helvetica|arial|sf pro|pingfang|yahei|roboto|hiragino sans|apple sd|system-ui/i.test(
      val,
    );
  const isSerif =
    !isSans &&
    /\bserif\b|georgia|times|didot|bodoni|playfair|cormorant|garamond|baskerville|songti|stsong|simsun|mincho|noto serif/i.test(
      val,
    );
  if (isSerif) return `font-family: var(--font-display)${importantSuffix}`;
  if (isSans) return `font-family: var(--font-body)${importantSuffix}`;
  return originalMatch;
}

function normalizeSectionTypographyCss(html: string): string {
  // 1) Normalize `font-family: ...` inside `<style>...</style>` blocks (supports double & single quotes!)
  let out = html.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (_m, attrs: string, css: string) => {
    const normalizedCss = css.replace(/font-family\s*:\s*([^;}]+)/gi, (full, val: string) =>
      rewriteFontFamilyDecl(val, full),
    );
    return `<style${attrs}>${normalizedCss}</style>`;
  });
  // 2) Normalize `font-family: ...` inside inline `style="..."` and `style='...'` attributes
  out = out.replace(/\bstyle="([^"]*)"/gi, (_m, styleBody: string) => {
    const normalized = styleBody.replace(/font-family\s*:\s*([^;"]+)/gi, (full, val: string) =>
      rewriteFontFamilyDecl(val, full),
    );
    return `style="${normalized}"`;
  });
  out = out.replace(/\bstyle='([^']*)'/gi, (_m, styleBody: string) => {
    const normalized = styleBody.replace(/font-family\s*:\s*([^;']+)/gi, (full, val: string) =>
      rewriteFontFamilyDecl(val, full),
    );
    return `style='${normalized}'`;
  });
  return out;
}

function sanitizeBespokeSectionHtml(
  rawText: string,
  meta: {
    id: string;
    titleZh: string;
    slotKey?: DetailPagePhotoSlot['slotKey'] | null;
    brandLogoDataUrl?: string;
  },
): string | null {
  let cleaned = stripHtmlFences(rawText).trim();
  if (!cleaned) return null;

  // Strip dangerous or external resource tags
  cleaned = cleaned
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<iframe\b[\s\S]*?<\/iframe>/gi, '')
    .replace(/<(?:object|embed|link|meta)\b[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');

  // If the LLM placed a <style> block immediately before <section>, pull it cleanly inside <section>
  let leadingStyles = '';
  const secStart = cleaned.search(/<section\b/i);
  const secEnd = cleaned.toLowerCase().lastIndexOf('</section>');
  if (secStart < 0 || secEnd < secStart) return null;

  const beforeSec = cleaned.slice(0, secStart);
  const styleMatches = beforeSec.match(/<style\b[\s\S]*?<\/style>/gi);
  if (styleMatches) {
    leadingStyles = styleMatches.join('\n');
  }

  let secHtml = cleaned.slice(secStart, secEnd + '</section>'.length);

  // Replace optional lightweight {{BRAND_LOGO}} token with real data URL (or remove img if unavailable)
  if (meta.brandLogoDataUrl) {
    secHtml = secHtml.replaceAll('{{BRAND_LOGO}}', meta.brandLogoDataUrl);
  } else {
    secHtml = secHtml.replace(/<img[^>]*src=["']\{\{BRAND_LOGO\}\}["'][^>]*\/?>/gi, '');
  }

  // Strip any hallucinated external http(s):// image URLs (only {{PHOTO_*}} or data:image/ allowed!)
  secHtml = secHtml.replace(
    /(<img\b[^>]*\bsrc=["'])(https?:\/\/[^"']+)(["'])/gi,
    (_m, pre, _url, post) => `${pre}${meta.slotKey ? `{{${meta.slotKey}}}` : ''}${post}`,
  );

  // Normalize outer <section ...> tag to guarantee id, class="dp-sec", data-module, data-title
  const openTagMatch = secHtml.match(/^<section\b([^>]*)>/i);
  if (!openTagMatch) return null;
  const rawAttrs = openTagMatch[1] ?? '';
  const existingClassMatch = rawAttrs.match(/\bclass=["']([^"']*)["']/i);
  const classNames = new Set((existingClassMatch?.[1] ?? '').split(/\s+/).filter(Boolean));
  classNames.add('dp-sec');
  const existingStyleMatch = rawAttrs.match(/\bstyle=["']([^"']*)["']/i);
  const inlineStyle = existingStyleMatch?.[1]?.trim() ?? '';

  const normalizedOpenTag = `<section id="dp-${meta.id}" class="${Array.from(classNames).join(' ')}" data-module="${meta.id}" data-title="${escHtml(meta.titleZh)}"${inlineStyle ? ` style="${escHtml(inlineStyle)}"` : ''}>`;
  secHtml = normalizedOpenTag + (leadingStyles ? `\n${leadingStyles}\n` : '') + secHtml.slice(openTagMatch[0].length);

  // Ensure assigned photo slot placeholder is actually present
  if (meta.slotKey && !secHtml.includes(`{{${meta.slotKey}}}`)) {
    return null;
  }

  // Ensure meaningful HTML content (not empty stub)
  if (secHtml.length < 180) return null;

  // Enforce 100% consistent cross-screen luxury typography variables
  secHtml = normalizeSectionTypographyCss(secHtml);

  return secHtml;
}

const VALID_PHOTO_SLOT_KEYS = new Set<DetailPagePhotoSlot['slotKey']>([
  'PHOTO_HERO',
  'PHOTO_MACRO',
  'PHOTO_WEARING',
  'PHOTO_SPEC',
  'PHOTO_GIFT',
]);

async function planBespokeDetailBlueprint(
  kabudaClient: KabudaClient,
  params: {
    brief: ProductAnalysisBrief;
    theme: BrandPosterTheme;
    channel: DetailChannelStyle;
    intakeFields: DetailIntakeField[];
    targetLangCode: ContentLanguageCode;
    agentModel: string;
    thinkingLevel?: AgentThinkingLevel;
    userInstruction?: string;
    visualSampleUrls: string[];
  },
): Promise<{ blueprint: BespokeDetailBlueprint; costCny: number; latencySec: number } | null> {
  if (!kabudaClient.isConfigured()) return null;

  const { brief, theme, channel, intakeFields, targetLangCode, agentModel, userInstruction, visualSampleUrls } =
    params;
  const targetLangSpec = CONTENT_LANGUAGE_SPECS[targetLangCode] ?? CONTENT_LANGUAGE_SPECS.zh;
  const verifiedFields = intakeFields.filter((f) => typeof f.value === 'string' && f.value.trim().length > 0);
  const unprovidedFields = intakeFields
    .filter((f) => !f.value || !f.value.trim())
    .map((f) => f.labelZh);
  const hasVerifiedDimensions = verifiedFields.some((f) =>
    /dimensions|size|chainLength|weight|capacity/i.test(f.key),
  );
  const hasVerifiedMaterial = verifiedFields.some((f) =>
    /material|ingredients|origin|specs/i.test(f.key),
  );
  const hasVerifiedPrice = verifiedFields.some((f) => /price/i.test(f.key));

  const verifiedSummary =
    verifiedFields.length > 0
      ? verifiedFields.map((f) => `- [已核实真实参数] ${f.labelZh}: ${f.value.trim()}`).join('\n')
      : '（商家本次未提供精确尺寸/材质/定价数字 —— 必须 100% 采用纯视觉美学、设计工艺观感与穿搭场景叙事，严禁编造任何毫米数、克重、材质纯度或价格！）';
  const unprovidedClause =
    unprovidedFields.length > 0
      ? `\n⚠️【ZERO-FABRICATION COMPLIANCE RED LINE — 商家未提供的参数，严禁编造！】\n以下字段商家未填写：${unprovidedFields.join('、')}。\n- ${!hasVerifiedDimensions ? '未提供尺寸/克重：绝不生成带假毫米/厘米/克重数字的尺寸标尺屏！改策划为“立体轮廓比例/多角度实拍赏析/佩戴细节”屏（或仅提示“详见SKU规格表”）。' : '仅使用上方已核实的尺寸数据，不得自行编造额外未给出的数值。'}\n- ${!hasVerifiedMaterial ? '未提供材质/成分：绝不编造“925纯银 / 18K金 / 头层牛皮 / 某百分比成分”等未经证实的材质背书！仅描述肉眼可见的光泽、工艺细节、造型与质感。' : '仅使用上方已核实的材质/成分名称，不得夸大或编造。'}\n- ${!hasVerifiedPrice ? '未提供官方售价：首屏绝不捏造假价格牌（priceOrBadge 留空或改用品牌系列徽标如 ATELIER EDITION）。' : '首屏价签严格使用商家已核实的售价。'}\n`
      : '';
  const detailSoul = agentSoulStore.getDetailPageSoulPrompt();
  const lockedDna =
    brief.brandDna ?? studioMemoryStore.getSnapshot().storeProfile.defaultBrandDna ?? undefined;
  const bannedWordsClause = lockedDna?.bannedCopyWordsZh?.trim()
    ? `\nBANNED WORDS (NEVER USE): ${lockedDna.bannedCopyWordsZh.trim()}\n`
    : '';
  const langClause =
    targetLangCode === 'zh'
      ? 'All consumer-facing `targetCopy` fields MUST be written in concise, commercial Simplified Chinese (简体中文).'
      : `CRITICAL LANGUAGE RULE: Target marketplace is ${targetLangSpec.labelZh} (${targetLangSpec.marketplaceHint}, currency ${targetLangSpec.currencySymbol}). ${targetLangSpec.promptInstructionEn} EVERY SINGLE field inside \`targetCopy\` (kicker, headline, subhead, bodyPoints, priceOrBadge, captionOrNote) MUST be 100% fluent native ${targetLangSpec.shortLabel} with ZERO Simplified Chinese characters! Only \`conceptTitleZh\`, \`designRationaleZh\`, \`titleZh\`, and \`subtitleZh\` stay in Chinese for the operator UI.`;

  const systemContent = `You are a Principal 4A E-Commerce Art Director & Visual Strategist (Tmall Flagship / Rakuten / Amazon / Douyin Luxury Tier).
${detailSoul}

YOUR MISSION:
Do NOT force this product into a generic fixed 6-screen template!
Instead, FIRST look carefully at the attached product / main-photo image(s), the product category, Brand DNA, channel, and real measurements — then ACTIVELY THINK & INVENT a **100% bespoke 5-to-7-screen e-commerce detail page architecture** with genuinely tailored modules, storytelling rhythm, and custom layout choreography for THIS exact product!

Examples of how you adapt proactively by category & photo vibe (DO NOT blindly copy — invent what fits THIS product best!):
- Haute French/Modern Jewelry: Asymmetric museum gallery cover -> Architectural facet/light study -> Full-bleed hand/neck stacking & styling lookbook -> Skin-friendly metal & craftsmanship proof -> Architectural millimeter blueprint & ring/chain sizing -> Flagship gift unboxing & guarantee.
- Oriental Jade / Lacquer Craft: Quiet negative-space scroll hero -> Poetic material provenance -> Macro texture appreciation -> Everyday Zen styling -> Real dimension & weight blueprint -> Heirloom gift box & care.
- Skincare / Beauty: Editorial bottle cover -> Clinical active-ingredient ratio bar chart (pure data screen!) -> Texture & absorption macro -> AM/PM ritual steps & skin-type match -> Safety certification & full spec sheet.
- Luxury Bags / Leather Goods: Editorial cover -> What-Fits-Inside visual capacity breakdown (phone/tablet/essentials!) -> Leather grain & hardware macro -> Multi-way carrying height lookbook -> Exact cm/weight blueprint -> Dust-bag & authenticity guarantee.
- Tech / Gadgets / Home: Dramatic hardware hero -> Apple-style Bento core performance stat grid -> Acoustic/engineering craft close-up -> Real desk/travel lifestyle scene -> Full technical spec matrix -> What's in the box & warranty.

AVAILABLE PHOTO SLOTS YOU CAN ASSIGN ACROSS YOUR SECTIONS (use at least 4 of them, each slot at most once; you may also include 1-2 pure typographic/Bento/data screens with \`slotKey: null\`):
- "PHOTO_HERO" (Main flagship hero shot — ALWAYS assign to Section 1!)
- "PHOTO_MACRO" (Extreme macro texture / craft / detail shot)
- "PHOTO_WEARING" (Real human wearing / in-use lifestyle shot)
- "PHOTO_SPEC" (Clean flat-lay / front scale shot for dimensions & specs)
- "PHOTO_GIFT" (Gift box / packaging / unboxing presentation shot)

OUTPUT ONLY VALID JSON (no markdown fences):
{
  "conceptTitleZh": "10-18字中文原创策展主题名（如：南法冷光画廊 · 现代轻奢珠宝 6 屏策展）",
  "designRationaleZh": "2-3句大白话设计思路：说明你从主图色调/品类特征看到了什么，为什么决定拆成这几屏、每屏为什么用这种版式",
  "visualDirectionEn": "Concise 4A design-system spec for cohesive HTML/CSS authoring across all sections (grid geometry, corner radius, borders/hairlines, display typography character, alternating dark/light pacing)",
  "themePalette": {
    "paperBg": "#FAF8F5 (light gallery paper, luminance >= 0.80)",
    "darkBlockBg": "#1B1716 (deep refined brand-tinted dark block, NEVER glaring bright neon/blood-red!)",
    "tintBg": "#F1ECE4 (subtle light surface tint)",
    "accentHex": "#C89B62 (refined brand accent)"
  },
  "sections": [
    {
      "id": "unique_snake_case_slug",
      "titleZh": "01 中文模块标题（8字内）",
      "subtitleZh": "简短说明这一屏的原创版式与转化目的（16字内）",
      "slotKey": "PHOTO_HERO | PHOTO_MACRO | PHOTO_WEARING | PHOTO_SPEC | PHOTO_GIFT | null",
      "colorMode": "photo_full | dark_luxury | gallery_light | pure_white | tint_editorial",
      "layoutBlueprintEn": "EXACT bespoke visual layout choreography for THIS screen (35-65 words): specify exact composition (e.g., full-bleed hero with bottom editorial lockup, 2-col asymmetric bento stat grid, top-photo + 3-col numbered anatomy strip, split header + dual-contrast SVG dimension blueprint, horizontal 3-card ritual timeline, etc.). Make adjacent screens visually DISTINCT!",
      "targetCopy": {
        "kicker": "Short uppercase or bilingual section eyebrow in target language",
        "headline": "Punchy commercial headline in target language",
        "subhead": "Concise 1-2 sentence value subhead in target language",
        "bodyPoints": ["Structured data points / bullet items / spec pairs ('Label: Value') / tags / ritual steps / trust promises in target language"],
        "priceOrBadge": "Optional price (e.g. ¥12,500) or short edition badge",
        "captionOrNote": "Optional care note / measurement tolerance / photo caption in target language"
      }
    }
  ]
}`;

  const localizedBrandName = resolveLocalizedBrandTitle(theme, targetLangCode);
  const localizedVerifiedSummary =
    targetLangCode === 'zh' || targetLangCode === 'zh-TW'
      ? verifiedSummary
      : intakeFields
          .filter((f) => typeof f.value === 'string' && f.value.trim().length > 0)
          .map((f) => `- ${localizeSpecKeyEn(f.key, f.labelZh)}: ${f.value.trim()}`)
          .join('\n') || 'NONE PROVIDED';

  const userText = `Product Name: ${brief.productName}
Category: ${brief.industryLabel || brief.category}
Visual Observation (appearance only; NEVER print unverified purity/specs unless explicitly confirmed below): ${brief.gemstoneSummary}
Locked Brand DNA: "${localizedBrandName}" · Positioning: "${theme.tagline}" · Tone: "${theme.copyTone}" · Palette (light ${theme.paperBg} / dark ${theme.darkBlockBg} / dark-accent ${theme.accentOnDark} / light-accent ${theme.accentOnLight}) · Aesthetic Heritage: ${theme.isOriental && targetLangCode === 'zh' ? 'Oriental / New-Chinese aesthetic' : 'Modern International Luxury Editorial (Cartier / Tiffany / Aesop / Apple caliber)'}
${theme.customDirectiveZh ? `Brand Custom Directive: ${theme.customDirectiveZh}\n` : ''}Channel Pace: ${channel === 'douyin_xhs' ? 'High-conversion visual storytelling (editorial impact + crisp proof points)' : 'Flagship luxury storefront (museum gallery narrative + craftsmanship proof + high-trust conversion)'}
Merchant Verified Real Specs (ONLY factual numbers/materials allowed — if values contain Chinese when targeting ${targetLangSpec.shortLabel}, translate them cleanly into fluent ${targetLangSpec.shortLabel}!):
${localizedVerifiedSummary}${unprovidedClause}
${userInstruction?.trim() ? `Extra Merchant Instruction: ${userInstruction.trim()}\n` : ''}${bannedWordsClause}
${langClause}

IMPORTANT DESIGN STANDARD (4A LUXURY STOREFRONT — ZERO AMATEUR TEMPLATES):
- NEVER use ellipsis word truncation (e.g. "Precision-c...") or cramped 3-narrow-box text soup.
- NEVER place dark pills or ruler callouts directly on top of the product centerpiece!
- Compose 5–6 genuinely varied editorial screens (e.g., full-bleed dramatic hero with lower dark editorial gradient lockup -> asymmetric 2-column gallery manifesto -> macro craftsmanship close-up with clean structured horizontal spec band below -> full-bleed wearing lookbook with spacious bottom 3-occasion row -> clean architectural specification & dimension blueprint with ZERO overlapping product text -> refined luxury unboxing & assurance finale).
Output ONLY valid JSON.`;

  const userContent: string | ChatContentPart[] =
    visualSampleUrls.length > 0
      ? [
          { type: 'text', text: userText },
          ...visualSampleUrls.slice(0, 2).map((url) => ({
            type: 'image_url' as const,
            image_url: { url },
          })),
        ]
      : userText;

  // Multi-model resilient blueprint planning WITH JSON parsing INSIDE the retry loop so
  // truncated JSON or transient timeouts NEVER silently crash down to the old fallback template!
  const blueprintCandidates = [
    agentModel,
    ...(agentModel !== 'deepseek-v4.1-flash-1214' ? ['deepseek-v4.1-flash-1214'] : []),
    ...(agentModel !== 'gem-3.8-flash' ? ['gem-3.8-flash'] : []),
  ];

  let res: { text: string; costCny: number; latencySec: number } | null = null;
  let parsed: Partial<BespokeDetailBlueprint> | null = null;
  let lastBlueprintErr: unknown = null;

  for (let i = 0; i < blueprintCandidates.length; i++) {
    const modelId = blueprintCandidates[i]!;
    const timeoutMs = i === 0 ? 55_000 : 42_000;
    try {
      const attempt = await kabudaClient.chatCompletion({
        model: modelId,
        maxTokens: 7500,
        temperature: 0.42,
        timeoutMs,
        reasoningEffort: params.thinkingLevel,
        messages: [
          { role: 'system', content: systemContent },
          { role: 'user', content: userContent },
        ],
      });
      const candidateParsed = JSON.parse(
        stripJsonFences(attempt.text),
      ) as Partial<BespokeDetailBlueprint>;
      if (Array.isArray(candidateParsed.sections) && candidateParsed.sections.length >= 4) {
        res = attempt;
        parsed = candidateParsed;
        break;
      }
      lastBlueprintErr = new Error(`Model ${modelId} returned fewer than 4 sections`);
    } catch (err) {
      lastBlueprintErr = err;
      console.warn(
        `[detailPageEngine] blueprint model ${modelId} failed (${err instanceof Error ? err.message : err}), trying next fallback...`,
      );
    }
  }

  if (!res || !parsed || !Array.isArray(parsed.sections) || parsed.sections.length < 4) {
    console.warn(
      '[detailPageEngine] all bespoke blueprint models failed:',
      lastBlueprintErr instanceof Error ? lastBlueprintErr.message : lastBlueprintErr,
    );
    return null;
  }

  // Normalize IDs, unique slugs, valid slotKeys, and ensure PHOTO_HERO is mounted on screen 1
  const usedIds = new Set<string>();
  const usedSlots = new Set<DetailPagePhotoSlot['slotKey']>();
  const normalizedSections: BespokeSectionPlan[] = parsed.sections.slice(0, 7).map((sec, idx) => {
    let id = sanitizeSafeSectionId(sec.id || `sec_${idx + 1}`, idx + 1);
    while (usedIds.has(id)) {
      id = `${id}_${idx + 1}`;
    }
    usedIds.add(id);

    let slotKey: DetailPagePhotoSlot['slotKey'] | null =
      sec.slotKey && VALID_PHOTO_SLOT_KEYS.has(sec.slotKey) ? sec.slotKey : null;
    if (idx === 0) slotKey = 'PHOTO_HERO';
    if (slotKey && usedSlots.has(slotKey)) {
      slotKey = null;
    }
    if (slotKey) usedSlots.add(slotKey);

    const colorMode: BespokeSectionPlan['colorMode'] =
      sec.colorMode === 'photo_full' ||
      sec.colorMode === 'dark_luxury' ||
      sec.colorMode === 'gallery_light' ||
      sec.colorMode === 'pure_white' ||
      sec.colorMode === 'tint_editorial'
        ? sec.colorMode
        : idx === 0
          ? 'photo_full'
          : idx % 2 === 1
            ? 'dark_luxury'
            : 'gallery_light';

    return {
      id,
      titleZh: String(sec.titleZh || `0${idx + 1} 详情模块`).slice(0, 22),
      subtitleZh: String(sec.subtitleZh || 'AI 原创视觉版式').slice(0, 32),
      slotKey,
      colorMode,
      layoutBlueprintEn: String(
        sec.layoutBlueprintEn ||
          'Editorial 750px e-commerce section with clean visual hierarchy and balanced negative space.',
      ),
      targetCopy: {
        kicker: sec.targetCopy?.kicker ? String(sec.targetCopy.kicker) : undefined,
        headline: String(sec.targetCopy?.headline || brief.productName),
        subhead: sec.targetCopy?.subhead ? String(sec.targetCopy.subhead) : undefined,
        bodyPoints: Array.isArray(sec.targetCopy?.bodyPoints)
          ? sec.targetCopy.bodyPoints.map((x) => String(x)).filter(Boolean)
          : [],
        priceOrBadge: sec.targetCopy?.priceOrBadge ? String(sec.targetCopy.priceOrBadge) : undefined,
        captionOrNote: sec.targetCopy?.captionOrNote ? String(sec.targetCopy.captionOrNote) : undefined,
      },
    };
  });

  // Guarantee unused available studio photos get thoughtfully assigned if there are empty slots beyond 1 pure data screen
  const remainingSlots: DetailPagePhotoSlot['slotKey'][] = (
    ['PHOTO_MACRO', 'PHOTO_WEARING', 'PHOTO_SPEC', 'PHOTO_GIFT'] as const
  ).filter((k) => !usedSlots.has(k));
  const emptyCandidates = normalizedSections.filter((s, idx) => idx > 0 && !s.slotKey);
  while (remainingSlots.length > 0 && emptyCandidates.length > 1) {
    const targetSec = emptyCandidates.pop()!;
    targetSec.slotKey = remainingSlots.shift()!;
  }

  return {
    blueprint: {
      conceptTitleZh: String(parsed.conceptTitleZh || `${theme.brandName} · AI 原创视觉策展`).slice(0, 42),
      designRationaleZh: String(
        parsed.designRationaleZh ||
          `结合「${brief.productName}」的品类特点与主图实拍光影，自主规划了 ${normalizedSections.length} 屏差异化版式与明暗转化节奏。`,
      ).slice(0, 240),
      visualDirectionEn: String(
        parsed.visualDirectionEn ||
          'Luxury editorial 750px mobile storefront with alternating dark/light rhythm, crisp hairline borders, serif display headlines, and high-contrast WCAG legibility.',
      ),
      themePalette: parsed.themePalette,
      sections: normalizedSections,
    },
    costCny: res.costCny,
    latencySec: res.latencySec,
  };
}

async function authorBespokeSectionHtml(
  kabudaClient: KabudaClient,
  params: {
    section: BespokeSectionPlan;
    order: number;
    total: number;
    prevTitle?: string;
    nextTitle?: string;
    blueprint: BespokeDetailBlueprint;
    brief: ProductAnalysisBrief;
    theme: BrandPosterTheme;
    intakeFields: DetailIntakeField[];
    targetLangCode: ContentLanguageCode;
    agentModel: string;
    thinkingLevel?: AgentThinkingLevel;
    slotAspectHint?: string;
  },
): Promise<{ html: string; costCny: number; latencySec: number } | null> {
  const {
    section,
    order,
    total,
    prevTitle,
    nextTitle,
    blueprint,
    brief,
    theme,
    intakeFields,
    targetLangCode,
    agentModel,
    slotAspectHint,
  } = params;
  const targetLangSpec = CONTENT_LANGUAGE_SPECS[targetLangCode] ?? CONTENT_LANGUAGE_SPECS.zh;
  const detailSoul = agentSoulStore.getDetailPageSoulPrompt();
  const showLogoHere = Boolean(
    theme.brandLogoDataUrl &&
      ((order === 1 &&
        (theme.logoPlacement === 'corner_subtle' || theme.logoPlacement === 'all_main_subtle')) ||
        (order === total && theme.logoPlacement !== 'none')),
  );

  const langGuard =
    targetLangCode === 'zh'
      ? 'Write ALL visible copy in crisp, refined Simplified Chinese (简体中文).'
      : `STRICT TARGET LANGUAGE: ${targetLangSpec.labelZh} (${targetLangSpec.shortLabel}, currency ${targetLangSpec.currencySymbol}). EVERY SINGLE visible word, kicker, badge, SVG text, metric label, and footnote inside the HTML MUST be 100% native ${targetLangSpec.shortLabel} — ZERO Simplified Chinese characters allowed anywhere!`;

  const systemPrompt = `You are a Principal 4A E-Commerce Front-End Art Director authoring ONE bespoke, magazine-grade 750px mobile storefront \`<section>\` in pure HTML + scoped CSS (+ optional crisp inline SVG graphics/icons/rulers/charts).

${detailSoul}

COHESIVE SHARED VISUAL SYSTEM FOR THIS ENTIRE DETAIL PAGE:
- Concept: ${blueprint.conceptTitleZh}
- Design System Direction: ${blueprint.visualDirectionEn}
- Brand Heritage: ${theme.brandEnglishName || theme.brandName} (${theme.isOriental ? 'Oriental / New-Chinese aesthetic — restrained vertical accents or seal stamps allowed if tasteful' : 'Modern / Western / International aesthetic — clean horizontal editorial typography ONLY, NO Chinese seal stamps or vertical calligraphy!'})
- Already-defined global CSS variables in :root (USE THESE SO EVERY SCREEN HAS GUARANTEED WCAG >= 4.5:1 CONTRAST!):
  - \`var(--paper-bg)\` = ${theme.paperBg} (gallery light background)
  - \`var(--tint-bg)\` = ${theme.softTintBg} (soft warm/cool light tint card)
  - \`var(--dark-bg)\` = ${theme.darkBlockBg} (deep refined brand-tinted dark background)
  - \`var(--ink)\` = ${theme.primaryInk} (primary dark text on LIGHT backgrounds)
  - \`var(--muted)\` = ${theme.mutedInk} (secondary dark text on LIGHT backgrounds)
  - \`var(--accent-light)\` = ${theme.accentOnLight} (high-contrast brand accent on LIGHT backgrounds)
  - \`var(--dark-ink)\` = ${theme.darkBlockInk} (luminous primary text on DARK backgrounds)
  - \`var(--dark-muted)\` = ${theme.darkMutedInk} (readable secondary text on DARK backgrounds)
  - \`var(--accent-dark)\` = ${theme.accentOnDark} (luminous gold/brand accent on DARK backgrounds)
  - \`var(--hairline)\` = rgba(24,24,27,0.12) | \`var(--hairline-dark)\` = rgba(250,247,242,0.16)
  - UNIFIED TYPOGRAPHY TOKENS (MANDATORY — NEVER MIX RANDOM SYSTEM FONTS ACROSS SCREENS!):
    - Display Headings & Editorial Numerals: ALWAYS use \`font-family: var(--font-display); font-weight: var(--display-weight, 400);\` (or class \`.serif\`). NEVER hardcode \`Georgia\`, \`Times New Roman\`, \`Didot\`, \`Bodoni\`, or chunky \`font-weight: 700/800\` bold on luxury display serifs!
    - Body Copy, Kickers, Labels & Specs: ALWAYS use \`font-family: var(--font-body);\` (weight \`400\` for body copy, \`500\`/\`600\` for uppercase tracked kickers \`letter-spacing: 0.16em\`).

STRICT ENGINEERING CONTRACT:
1. Output ONLY ONE self-contained \`<section id="dp-${section.id}" class="dp-sec" data-module="${section.id}" data-title="${escHtml(section.titleZh)}">\` containing a scoped \`<style>\` block inside it followed by clean semantic HTML. NO \`<!DOCTYPE>\`, NO \`<html>\`, NO \`<body>\`, NO \`<script>\`, NO markdown code fences, NO explanation text.
2. Prefix EVERY single CSS selector inside your \`<style>\` with \`#dp-${section.id}\` so styles NEVER leak to neighboring screens!
3. Width MUST be strictly \`750px; position: relative; overflow: hidden; box-sizing: border-box;\`. Keep height tight and purposeful (typically 520px–1120px — zero giant empty voids!).
4. ${
    section.slotKey
      ? `THIS SECTION OWNS STUDIO PHOTO \`{{${section.slotKey}}}\` (${slotAspectHint || '3:4 portrait or 1:1 square'}) — you MUST render \`<img src="{{${section.slotKey}}}" alt="${escHtml(brief.productName)}" ... />\`.
   **CRITICAL ANTI-CROP COMPOSITION RULE (ZERO AMPUTATED PRODUCTS!)**:
   - Match the image container's aspect ratio to this photo's natural aspect ratio (${slotAspectHint || '3:4 portrait'})! Best practice: use \`width: 100%; height: auto; display: block;\` OR \`aspect-ratio: ${slotAspectHint?.startsWith('4:3') ? '4 / 3' : slotAspectHint?.startsWith('1:1') ? '1 / 1' : '3 / 4'}; width: 100%; object-fit: cover; object-position: center;\`!
   - **STRICTLY FORBIDDEN** to cram a vertical \`3:4\` portrait photo into a short wide landscape box (e.g. \`width: 750px; height: 480px; object-fit: cover;\`) — doing so violently slices off bag handles, model heads, and product bottoms!
   - NEVER invent external URLs, NEVER put text over the center focal product, and NEVER draw random misaligned callout dots on top of the product!`
      : 'THIS IS A PURE TYPOGRAPHIC / DATA / BENTO / INFOGRAPHIC SCREEN (NO photo slot assigned) — make it visually stunning using architectural CSS grids, Bento metric cards, typographic hierarchy, and/or crisp inline SVG visual charts/icons/diagrams!'
  }
5. ${
    showLogoHere
      ? 'OFFICIAL BRAND LOGO AVAILABLE: You may render `<img src="{{BRAND_LOGO}}" alt="Brand Logo" style="max-height:36px;max-width:156px;object-fit:contain;" />` cleanly in the top masthead or bottom colophon (NEVER covering the product).'
      : 'Do NOT render any `{{BRAND_LOGO}}` image tag.'
  }
6. 4A CARTIER / TIFFANY / APPLE EDITORIAL TYPOGRAPHY & CONTRAST PERFECTION:
   - Use generous editorial spacing (\`padding: 56px 48px\` on content blocks), crisp 1px hairlines, large authoritative serif display headlines (\`40px–50px\`, tight tracking \`-0.015em\`, \`line-height: 1.15\`), and airy readable body copy (\`15px–16.5px\`, \`line-height: 1.72\`).
   - **NEVER truncate words with ellipsis (\`...\` or \`text-overflow: ellipsis\`)!** Write crisp complete phrases that breathe comfortably without wrapping into ugly 1-word orphans.
   - **NEVER cram 3 narrow text-heavy boxes side by side if text exceeds 2 short lines** — prefer refined 2-column asymmetric gallery splits, stacked editorial rows with hairline dividers, or spacious numbered manifesto bands!
   - **NEVER slap floating black ruler pills or dimension tags directly over the focal product / gemstone / bag center!** Keep product imagery 100% pure and unobstructed; place dimension callouts and spec matrices cleanly in a dedicated architectural band BELOW or BESIDE the framed photograph!
   - Use \`word-break: keep-all; overflow-wrap: break-word;\` on headlines and labels.
   - NEVER use dark text on dark surfaces or white text on light surfaces!
   - For non-Chinese storefronts (${targetLangCode !== 'zh' && targetLangCode !== 'zh-TW' ? `ACTIVE: ${targetLangSpec.shortLabel}` : 'inactive'}), translate EVERY brand title, material term (e.g. "18K金" -> "18K Gold"), measurement (e.g. "主体约 18mm" -> "Approx. 18mm"), and footnote into 100% fluent native ${targetLangSpec.shortLabel} — ZERO Chinese characters anywhere in visible text!
7. ZERO-FABRICATION COMPLIANCE: NEVER invent unverified millimeter/cm dimensions, gram weights, metal purity (like 925 silver / 18K gold), chemical percentages, or prices that are NOT explicitly provided in Merchant Verified Real Specs or Content Brief!
8. ${langGuard}`;

  const localizedBrandForSection = resolveLocalizedBrandTitle(theme, targetLangCode);
  const verifiedSpecsText = intakeFields
    .filter((f) => typeof f.value === 'string' && f.value.trim().length > 0)
    .map((f) =>
      targetLangCode === 'zh' || targetLangCode === 'zh-TW'
        ? `${f.labelZh}: ${f.value.trim()}`
        : `${localizeSpecKeyEn(f.key, f.labelZh)}: ${f.value.trim()}`,
    )
    .join(' | ');

  const userPrompt = `Design Screen ${order} of ${total}: "${section.titleZh}" (${section.subtitleZh})
Brand Display Title (use this exact localized title — NEVER raw Chinese on English pages!): ${localizedBrandForSection}
Neighboring rhythm: Previous screen = ${prevTitle || '(Top of page)'} | Next screen = ${nextTitle || '(Bottom footer)'}
Color mode for this screen: ${section.colorMode}
Bespoke Layout Choreography (implement this with genuine 4A luxury editorial artistry — generous whitespace, crisp hairlines, zero cramped boxes, zero overlapping product pills, zero truncated words!):
${section.layoutBlueprintEn}

Product Context: ${brief.productName} (${brief.industryLabel || brief.category})
Merchant Verified Real Specs (ONLY factual numbers/materials allowed; translate any Chinese units/terms into fluent ${targetLangSpec.shortLabel}!): ${verifiedSpecsText || 'NONE PROVIDED — DO NOT FABRICATE ANY DIMENSIONS, WEIGHTS, MATERIAL PURITY, OR PRICES!'}
Content Brief for This Screen (render all key messages faithfully in 100% native ${targetLangSpec.shortLabel}):
${JSON.stringify(section.targetCopy, null, 2)}

Output ONLY the raw \`<section id="dp-${section.id}" ...>...</section>\` HTML now.`;

  const runModel = async (modelId: string, timeoutMs: number) =>
    kabudaClient.chatCompletion({
      model: modelId,
      maxTokens: 5200,
      temperature: 0.42,
      timeoutMs,
      reasoningEffort: params.thinkingLevel,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    });

  // Hard Zero-Chinese-Leakage Scrubber: if ANY Chinese character slipped into a non-Chinese storefront,
  // run an instant targeted translation pass preserving 100% of the bespoke HTML/CSS!
  const scrubLeakedChineseIfNeeded = async (validHtml: string): Promise<string> => {
    if (!hasUnexpectedHanLeak(validHtml, targetLangCode)) return validHtml;
    try {
      const cleanRes = await kabudaClient.chatCompletion({
        model: 'gem-3.8-flash',
        maxTokens: 4800,
        temperature: 0.15,
        timeoutMs: 28_000,
        messages: [
          {
            role: 'system',
            content: `You are a native ${targetLangSpec.shortLabel} luxury copyeditor. Rewrite ONLY the visible Chinese text nodes inside this HTML \`<section>\` into fluent, refined native ${targetLangSpec.shortLabel} (e.g., "18K金" -> "18K Gold", "主体约 18mm" -> "Approx. 18mm", Chinese brand names -> "${localizedBrandForSection}"). Keep ALL HTML tags, IDs, CSS styles, \`{{PHOTO_*}}\` placeholders, and structure 100% IDENTICAL. Output ONLY the raw \`<section>...</section>\` HTML with ZERO Chinese characters remaining in visible text.`,
          },
          { role: 'user', content: validHtml },
        ],
      });
      costCny += cleanRes.costCny;
      const scrubbed = sanitizeBespokeSectionHtml(cleanRes.text, {
        id: section.id,
        titleZh: section.titleZh,
        slotKey: section.slotKey,
        brandLogoDataUrl: showLogoHere ? theme.brandLogoDataUrl : undefined,
      });
      if (scrubbed && !hasUnexpectedHanLeak(scrubbed, targetLangCode)) {
        return scrubbed;
      }
    } catch {
      // keep original if scrub fails
    }
    return validHtml;
  };

  let costCny = 0;
  const t0 = performance.now();
  const sectionCandidates = [
    agentModel,
    ...(agentModel !== 'deepseek-v4.1-flash-1214' ? ['deepseek-v4.1-flash-1214'] : []),
    ...(agentModel !== 'gem-3.8-flash' ? ['gem-3.8-flash'] : []),
  ];

  for (let i = 0; i < sectionCandidates.length; i++) {
    const modelId = sectionCandidates[i]!;
    try {
      const resAttempt = await runModel(modelId, i === 0 ? 48_000 : 35_000);
      costCny += resAttempt.costCny;
      const valid = sanitizeBespokeSectionHtml(resAttempt.text, {
        id: section.id,
        titleZh: section.titleZh,
        slotKey: section.slotKey,
        brandLogoDataUrl: showLogoHere ? theme.brandLogoDataUrl : undefined,
      });
      if (valid) {
        const finalClean = await scrubLeakedChineseIfNeeded(valid);
        return {
          html: finalClean,
          costCny,
          latencySec: Number(((performance.now() - t0) / 1000).toFixed(2)),
        };
      }
    } catch {
      // try next resilient model
    }
  }
  return null;
}

function buildEmergencyBespokeFallbackSection(
  sec: BespokeSectionPlan,
  brief: ProductAnalysisBrief,
): string {
  const isDark = sec.colorMode === 'dark_luxury' || sec.colorMode === 'photo_full';
  const bg = isDark ? 'var(--dark-bg)' : sec.colorMode === 'pure_white' ? '#FFFFFF' : 'var(--paper-bg)';
  const fg = isDark ? 'var(--dark-ink)' : 'var(--ink)';
  const muted = isDark ? 'var(--dark-muted)' : 'var(--muted)';
  const acc = isDark ? 'var(--accent-dark)' : 'var(--accent-light)';
  const pts = (sec.targetCopy.bodyPoints ?? []).slice(0, 4);
  return `<section id="dp-${sec.id}" class="dp-sec" data-module="${sec.id}" data-title="${escHtml(sec.titleZh)}" style="background:${bg};color:${fg};padding:52px 44px;">
  ${sec.targetCopy.kicker ? `<div style="font-size:12px;letter-spacing:3px;color:${acc};font-weight:700;text-transform:uppercase;">${escHtml(sec.targetCopy.kicker)}</div>` : ''}
  <h2 class="serif" style="font-size:36px;font-weight:700;line-height:1.25;margin-top:10px;word-break:keep-all;">${escHtml(sec.targetCopy.headline)}</h2>
  ${sec.targetCopy.subhead ? `<p style="font-size:17px;line-height:1.65;color:${muted};margin-top:12px;">${escHtml(sec.targetCopy.subhead)}</p>` : ''}
  ${sec.slotKey ? `<div style="margin-top:26px;width:100%;overflow:hidden;border-radius:6px;"><img src="{{${sec.slotKey}}}" alt="${escHtml(brief.productName)}" style="width:100%;height:auto;display:block;" /></div>` : ''}
  ${
    pts.length > 0
      ? `<div style="margin-top:24px;display:grid;grid-template-columns:repeat(${pts.length === 4 ? 2 : Math.min(pts.length, 3)},1fr);gap:14px;">${pts
          .map(
            (p) =>
              `<div style="padding:16px;border:1px solid ${isDark ? 'var(--hairline-dark)' : 'var(--hairline)'};font-size:14.5px;line-height:1.55;color:${fg};">${escHtml(p)}</div>`,
          )
          .join('')}</div>`
      : ''
  }
</section>`;
}

/**
 * Generates the complete Autonomous Bespoke E-Commerce Detail Page with real-time SSE visual assembly:
 *  Stage 1: Vision Art Director (guided by SOUL.md) inspects the actual product & main-photo style and invents a
 *           bespoke 5–7 screen creative architecture & layout choreography (NO rigid cookie-cutter template!).
 *  Stage 2: Concurrently prepares/reuses the 5 studio photos AND authors genuinely bespoke scoped HTML/CSS for
 *           every single screen in parallel, streaming each screen live to the visual stage!
 */
export async function generateDetailPageStream(
  kabudaClient: KabudaClient,
  params: GenerateDetailPageStreamParams,
  emitter: DetailStreamEmitter,
): Promise<void> {
  const t0 = performance.now();
  const { brief, lightingPreset } = params;
  const channel: DetailChannelStyle = params.channel ?? 'taobao_tmall';
  const intakeFields = params.intakeFields ?? planDetailPageIntake(brief).fields;
  const extraAssets = params.extraAssets ?? [];
  const imageModel = params.imageModel || 'banana-3';
  const imageResolution: ImageResolutionTier = params.imageResolution || '2K';
  const agentModel = params.agentModel || 'gem-4-neon';
  const baseTheme = resolveBrandPosterTheme(brief);
  const lockedDnaForLang =
    brief.brandDna ?? studioMemoryStore.getSnapshot().storeProfile.defaultBrandDna ?? undefined;
  const resolvedTargetLang: ContentLanguageCode =
    brief.targetLanguage ??
    lockedDnaForLang?.defaultLanguage ??
    studioMemoryStore.getSnapshot().storeProfile.defaultLanguage ??
    'zh';
  const lightingSpec =
    STUDIO_LIGHTING_PRESETS[lightingPreset] ?? STUDIO_LIGHTING_PRESETS.natural_raking;

  const log = (text: string) =>
    emitter.send('log', { time: new Date().toLocaleTimeString('zh-CN', { hour12: false }), text });

  emitter.send('stage', {
    stage: 'plan',
    label: `① AI 视觉总监（SOUL.md）正在审视商品与主图风格，独立构思专属详情页策划方案...`,
    progress: 10,
  });
  log(
    `启动原创策展模式（拒绝套固定模板）· 品牌「${baseTheme.brandName}」· 渠道「${channel === 'douyin_xhs' ? '抖音/小红书' : '淘宝/天猫旗舰'}」· 光影「${lightingSpec.labelZh}」`,
  );

  const photos = buildDetailPhotoSlots(brief);

  // Check if merchant supplied real extra assets (SIZE_CHART -> PHOTO_SPEC, DETAIL_CERT -> PHOTO_MACRO, GIFT_BOX -> PHOTO_GIFT)
  const assetBySlot: Partial<Record<DetailPagePhotoSlot['slotKey'], string>> = {};
  for (const a of extraAssets) {
    if (!a.imageUrl) continue;
    if (a.slotKey === 'SIZE_CHART') assetBySlot.PHOTO_SPEC = a.imageUrl;
    if (a.slotKey === 'DETAIL_CERT') assetBySlot.PHOTO_MACRO = a.imageUrl;
    if (a.slotKey === 'GIFT_BOX') assetBySlot.PHOTO_GIFT = a.imageUrl;
  }

  const rawProductRefs = (
    brief.referenceImageUrls && brief.referenceImageUrls.length > 0
      ? brief.referenceImageUrls
      : [brief.sourceImageUrl || brief.productCutoutUrl]
  )
    .filter((u): u is string => Boolean(u && !u.trim().startsWith('data:image/svg+xml')))
    .slice(0, 5);

  // Prepare 1–2 visual anchor images so the Vision Art Director literally SEES the main photo tone & product!
  const visionAnchorInputs = [
    params.reusedPhotos?.PHOTO_HERO,
    params.reusedPhotos?.PHOTO_MACRO,
    rawProductRefs[0],
  ].filter((u): u is string => Boolean(u && !u.trim().startsWith('data:image/svg+xml')));

  const dedupedVisionInputs = Array.from(new Set(visionAnchorInputs)).slice(0, 2);
  let totalCostCny = 0;

  // STAGE 1 + STAGE 2A IN PARALLEL:
  // (A) Vision Art Director plans bespoke screen count, storytelling arc, palette & per-screen layout blueprints
  // (B) Studio photo slots reuse existing main photos or shoot any missing 2K photos concurrently!
  const blueprintPromise = (async () => {
    if (!kabudaClient.isConfigured()) return null;
    try {
      // Compress vision anchor samples to crisp 640px JPEGs so blueprint planning finishes in ~8-14s (never 48s+ timeout!)
      const lightweightVisionSamples = await Promise.all(
        dedupedVisionInputs.map((u) => kabudaClient.prepareLightweightVlmRef(u, 640)),
      );
      const uploadedVisionSamples = await Promise.all(
        lightweightVisionSamples.map((u, i) =>
          kabudaClient.uploadMedia(u, `detail_vision_anchor_${i}.jpg`).catch(() => u),
        ),
      );
      log(
        `AI 美工总监 (${agentModel}) 已读取 SOUL.md 并接入 ${uploadedVisionSamples.length} 张主图实拍画面，正在原创策展专属结构与版式...`,
      );
      const planned = await planBespokeDetailBlueprint(kabudaClient, {
        brief,
        theme: baseTheme,
        channel,
        intakeFields,
        targetLangCode: resolvedTargetLang,
        agentModel,
        thinkingLevel: params.thinkingLevel,
        userInstruction: params.userInstruction,
        visualSampleUrls: uploadedVisionSamples,
      });
      if (planned) {
        totalCostCny += planned.costCny;
        log(
          `原创策展完成（${planned.latencySec}s）：「${planned.blueprint.conceptTitleZh}」· 共自主策划 ${planned.blueprint.sections.length} 屏`,
        );
        log(`设计思路：${planned.blueprint.designRationaleZh}`);
      }
      return planned?.blueprint ?? null;
    } catch (err) {
      log(
        `原创策展降级至兜底结构：${err instanceof Error ? err.message : String(err)}`,
      );
      return null;
    }
  })();

  const photosPromise = (async () => {
    const needAnyShoot = photos.some(
      (s) => !assetBySlot[s.slotKey] && !params.reusedPhotos?.[s.slotKey],
    );
    const uploadedRefs =
      needAnyShoot && rawProductRefs.length > 0 && kabudaClient.isConfigured()
        ? await Promise.all(
            rawProductRefs.map((u, idx) => kabudaClient.uploadMedia(u, `detail_ref_${idx}.jpg`)),
          )
        : [];

    const lockedBrandDnaForPhotos =
      brief.brandDna ?? studioMemoryStore.getSnapshot().storeProfile.defaultBrandDna ?? undefined;
    const dnaStyleRawForPhotos = resolveBrandDnaStyleRefUrls(lockedBrandDnaForPhotos, 1);
    const [uploadedBrandModelPhotoUrl, uploadedBrandGiftPhotoUrl, uploadedBrandDnaStylePhotoUrl] =
      needAnyShoot && kabudaClient.isConfigured()
        ? await Promise.all([
            lockedBrandDnaForPhotos?.modelReferenceUrl
              ? kabudaClient
                  .uploadMedia(
                    workspaceAssetStore.resolveImageInput(lockedBrandDnaForPhotos.modelReferenceUrl),
                    'detail_brand_model.jpg',
                  )
                  .catch(() => null)
              : Promise.resolve(null),
            lockedBrandDnaForPhotos?.packagingReferenceUrl
              ? kabudaClient
                  .uploadMedia(
                    workspaceAssetStore.resolveImageInput(
                      lockedBrandDnaForPhotos.packagingReferenceUrl,
                    ),
                    'detail_brand_packaging.jpg',
                  )
                  .catch(() => null)
              : Promise.resolve(null),
            dnaStyleRawForPhotos[0]
              ? kabudaClient
                  .uploadMedia(
                    workspaceAssetStore.resolveImageInput(dnaStyleRawForPhotos[0]),
                    'detail_brand_dna_style.jpg',
                  )
                  .catch(() => null)
              : Promise.resolve(null),
          ])
        : [null, null, null];

    const wearingIdx =
      typeof brief.wearingReferenceIndex === 'number' &&
      brief.wearingReferenceIndex >= 0 &&
      brief.wearingReferenceIndex < uploadedRefs.length
        ? brief.wearingReferenceIndex
        : null;

    let completedPhotos = 0;

    await Promise.all(
      photos.map(async (slot) => {
        const merchantSupplied = assetBySlot[slot.slotKey];
        const reusedUrl = merchantSupplied || params.reusedPhotos?.[slot.slotKey];
        if (reusedUrl && !reusedUrl.startsWith('data:image/svg+xml')) {
          slot.status = 'done';
          slot.imageUrl = reusedUrl;
          slot.latencySec = 0;
          slot.costCny = 0;
          completedPhotos += 1;
          log(
            merchantSupplied
              ? `已接入你补传的真实素材：${slot.labelZh}`
              : `已接入高清主图底图：${slot.labelZh}`,
          );
          emitter.send('photo_update', {
            slotKey: slot.slotKey,
            status: 'done',
            imageUrl: reusedUrl,
            latencySec: 0,
            costCny: 0,
          });
          return;
        }

        slot.status = 'generating';
        emitter.send('photo_update', { slotKey: slot.slotKey, status: 'generating' });
        log(`影棚开拍 2K 底图：${slot.labelZh}`);

        try {
          let baseProductSlotRefs = uploadedRefs.slice(0, 4);
          let slotPrompt = `${slot.promptEn} ${agentSoulStore.getMainPhotoSoulDirectiveEn()}`;
          if (slot.slotKey === 'PHOTO_WEARING' && wearingIdx !== null) {
            baseProductSlotRefs = [
              uploadedRefs[wearingIdx]!,
              ...uploadedRefs.filter((_, i) => i !== wearingIdx).slice(0, 2),
            ];
          }
          const slotRefs: string[] = [...baseProductSlotRefs];
          const productCount = slotRefs.length;

          let dnaStyleStart1: number | undefined;
          let dnaStyleCount = 0;
          if (uploadedBrandDnaStylePhotoUrl && !slotRefs.includes(uploadedBrandDnaStylePhotoUrl)) {
            dnaStyleStart1 = slotRefs.length + 1;
            slotRefs.push(uploadedBrandDnaStylePhotoUrl);
            dnaStyleCount = 1;
          }

          let modelIndex1: number | undefined;
          let packagingIndex1: number | undefined;
          if (slot.slotKey === 'PHOTO_WEARING') {
            if (uploadedBrandModelPhotoUrl) {
              slotRefs.push(uploadedBrandModelPhotoUrl);
              modelIndex1 = slotRefs.length;
            } else if (lockedBrandDnaForPhotos?.modelStyleNoteZh?.trim()) {
              slotPrompt = `${slotPrompt} Brand model direction: ${lockedBrandDnaForPhotos.modelStyleNoteZh.trim()}.`;
            }
          } else if (slot.slotKey === 'PHOTO_GIFT') {
            if (uploadedBrandGiftPhotoUrl) {
              slotRefs.push(uploadedBrandGiftPhotoUrl);
              packagingIndex1 = slotRefs.length;
            } else if (lockedBrandDnaForPhotos?.packagingStyleNoteZh?.trim()) {
              slotPrompt = `${slotPrompt} Brand packaging direction: ${lockedBrandDnaForPhotos.packagingStyleNoteZh.trim()}.`;
            }
          }

          slotPrompt = `${slotPrompt}${buildStrictImageRoleSeparationClause({
            productCount,
            dnaStyleStart1,
            dnaStyleCount,
            dnaName: lockedBrandDnaForPhotos?.brandName,
            isHumanOrOutdoor: slot.slotKey === 'PHOTO_WEARING',
            modelIndex1,
            packagingIndex1,
          })}`;

          const photoRes = await kabudaClient.generateCommercialPhoto({
            model: imageModel,
            prompt: slotPrompt,
            resolution: imageResolution,
            aspectRatio: slot.aspectRatio,
            refImageDataUrls: slotRefs.length > 0 ? slotRefs : undefined,
            lightingPreset,
          });
          slot.status = 'done';
          slot.imageUrl = photoRes.imageUrl;
          slot.latencySec = photoRes.latencySec;
          slot.costCny = photoRes.costCny;
          totalCostCny += photoRes.costCny;
          completedPhotos += 1;
          log(`底图显影完成：${slot.labelZh}（${photoRes.latencySec}s）`);
          emitter.send('photo_update', {
            slotKey: slot.slotKey,
            status: 'done',
            imageUrl: photoRes.imageUrl,
            latencySec: photoRes.latencySec,
            costCny: photoRes.costCny,
          });
          emitter.send('stage', {
            stage: 'photos',
            label: `② 影棚底图显影进度 ${completedPhotos}/${photos.length}...`,
            progress: 24 + Math.round((completedPhotos / photos.length) * 24),
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          slot.status = 'done';
          slot.imageUrl = rawProductRefs[0] || brief.productCutoutUrl;
          slot.errorMsg = msg;
          completedPhotos += 1;
          emitter.send('photo_update', {
            slotKey: slot.slotKey,
            status: 'done',
            imageUrl: slot.imageUrl,
            errorMsg: msg,
          });
        }
      }),
    );
  })();

  // Wait for the AI's bespoke blueprint FIRST so we can immediately unveil its original structure on canvas!
  const blueprint = await blueprintPromise;

  // Offline/Mock fallback when gateway is unconfigured or blueprint failed
  const resolvedFontPreset: DetailFontPreset =
    params.fontPreset ?? resolveDefaultDetailFontPreset(resolvedTargetLang, baseTheme.isOriental);

  if (!blueprint) {
    await photosPromise;
    const globalCss = buildDetailPosterGlobalCss(baseTheme, resolvedTargetLang, resolvedFontPreset);
    const fallbackCopy = buildFallbackPosterCopy(
      brief,
      intakeFields,
      channel,
      resolvedTargetLang,
    );
    const builtSections = renderDetailSectionBlocks(
      brief,
      fallbackCopy,
      baseTheme,
      resolvedTargetLang,
    );
    const modules = DEFAULT_MODULES;
    emitter.send('plan_ready', {
      modules,
      photos,
      sections: builtSections.map((s) => ({ ...s, html: '', status: 'pending' })),
      globalCss,
      fontPreset: resolvedFontPreset,
      lightingPreset,
      channel,
    });
    for (let i = 0; i < builtSections.length; i += 1) {
      const sec = builtSections[i]!;
      emitter.send('section_ready', {
        section: sec,
        progress: 70 + Math.round(((i + 1) / builtSections.length) * 28),
      });
    }
    const finalHtml = composeFullDetailHtml(
      brief.productName,
      globalCss,
      builtSections,
      resolvedTargetLang,
    );
    const totalLatencySec = Number(((performance.now() - t0) / 1000).toFixed(2));
    emitter.send('done', {
      html: finalHtml,
      globalCss,
      fontPreset: resolvedFontPreset,
      sections: builtSections,
      channel,
      intakeFields,
      photos,
      modules,
      lightingPreset,
      totalCostCny: Number(totalCostCny.toFixed(4)),
      totalLatencySec,
    });
    return;
  }

  // Merge AI's bespoke photo-harmonized palette through our mathematical WCAG contrast guard!
  const theme = mergeBespokePaletteWithWcagGuard(baseTheme, blueprint.themePalette);
  const globalCss = buildDetailPosterGlobalCss(theme, resolvedTargetLang, resolvedFontPreset);
  const creativeConcept: DetailCreativeConcept = {
    conceptTitleZh: blueprint.conceptTitleZh,
    designRationaleZh: blueprint.designRationaleZh,
    visualDirectionEn: blueprint.visualDirectionEn,
    sectionCount: blueprint.sections.length,
    authoredByAi: true,
  };

  const modules: DetailPageModuleMeta[] = blueprint.sections.map((s) => ({
    id: s.id,
    titleZh: s.titleZh,
    subtitleZh: s.subtitleZh,
  }));
  const skeletonSections: DetailPageSectionBlock[] = blueprint.sections.map((s, idx) => ({
    id: s.id,
    order: idx + 1,
    titleZh: s.titleZh,
    subtitleZh: s.subtitleZh,
    slotKey: s.slotKey ?? undefined,
    html: '',
    status: 'building',
  }));

  emitter.send('plan_ready', {
    modules,
    photos,
    sections: skeletonSections,
    globalCss,
    fontPreset: resolvedFontPreset,
    creativeConcept,
    lightingPreset,
    channel,
  });

  emitter.send('stage', {
    stage: 'html',
    label: `③ AI 美工正在并发原创设计 ${blueprint.sections.length} 屏专属版式（${blueprint.conceptTitleZh}）...`,
    progress: 52,
  });

  // STAGE 2B: Author ALL 5–7 bespoke HTML/CSS sections CONCURRENTLY in parallel with remaining photo shots!
  let authoredCount = 0;
  const builtSections: DetailPageSectionBlock[] = new Array(blueprint.sections.length);

  // Compute actual aspect-ratio hint per photo slot (probing real dimensions of reused photos!)
  // so authorBespokeSectionHtml NEVER stuffs a 3:4 portrait photo into a squashed wide box!
  const slotAspectHints: Partial<Record<DetailPagePhotoSlot['slotKey'], string>> = {};
  for (const slot of photos) {
    const reusedUrl = assetBySlot[slot.slotKey] || params.reusedPhotos?.[slot.slotKey];
    let ratioStr: string = slot.aspectRatio;
    if (reusedUrl) {
      const dims = probeImageDimensionsFromDataUrl(reusedUrl);
      if (dims && dims.width > 0 && dims.height > 0) {
        const r = dims.width / dims.height;
        if (r < 0.85) ratioStr = '3:4 (vertical portrait — MUST use width:100%;height:auto or aspect-ratio:3/4, NEVER a short landscape box!)';
        else if (r > 1.18) ratioStr = '4:3 (horizontal landscape — use aspect-ratio:4/3 or height:auto)';
        else ratioStr = '1:1 (square — use aspect-ratio:1/1 or height:auto)';
      }
    } else if (slot.aspectRatio === '3:4') {
      ratioStr = '3:4 (vertical portrait — MUST use width:100%;height:auto or aspect-ratio:3/4, NEVER a short landscape box!)';
    } else if (slot.aspectRatio === '4:3') {
      ratioStr = '4:3 (horizontal landscape — use aspect-ratio:4/3 or height:auto)';
    } else {
      ratioStr = '1:1 (square — use aspect-ratio:1/1 or height:auto)';
    }
    slotAspectHints[slot.slotKey] = ratioStr;
  }

  const authorAllPromise = Promise.all(
    blueprint.sections.map(async (secPlan, idx) => {
      emitter.send('section_building', {
        sectionId: secPlan.id,
        titleZh: secPlan.titleZh,
        order: idx + 1,
      });

      const authored = await authorBespokeSectionHtml(kabudaClient, {
        section: secPlan,
        order: idx + 1,
        total: blueprint.sections.length,
        prevTitle: idx > 0 ? blueprint.sections[idx - 1]?.titleZh : undefined,
        nextTitle:
          idx + 1 < blueprint.sections.length ? blueprint.sections[idx + 1]?.titleZh : undefined,
        blueprint,
        brief,
        theme,
        intakeFields,
        targetLangCode: resolvedTargetLang,
        agentModel,
        thinkingLevel: params.thinkingLevel,
        slotAspectHint: secPlan.slotKey ? slotAspectHints[secPlan.slotKey] : undefined,
      });

      if (authored) {
        totalCostCny += authored.costCny;
        log(`原创版式完稿：${secPlan.titleZh}（${authored.latencySec}s）`);
      } else {
        log(`版式安全兜底：${secPlan.titleZh}`);
      }

      const block: DetailPageSectionBlock = {
        id: secPlan.id,
        order: idx + 1,
        titleZh: secPlan.titleZh,
        subtitleZh: secPlan.subtitleZh,
        slotKey: secPlan.slotKey ?? undefined,
        html: authored?.html ?? buildEmergencyBespokeFallbackSection(secPlan, brief),
        status: 'done',
      };
      builtSections[idx] = block;
      authoredCount += 1;

      emitter.send('section_ready', {
        section: block,
        progress: 54 + Math.round((authoredCount / blueprint.sections.length) * 42),
      });
    }),
  );

  await Promise.all([photosPromise, authorAllPromise]);

  const finalHtml = composeFullDetailHtml(
    brief.productName,
    globalCss,
    builtSections,
    resolvedTargetLang,
  );
  const totalLatencySec = Number(((performance.now() - t0) / 1000).toFixed(2));
  const roundedCost = Number(totalCostCny.toFixed(4));
  console.log(
    `[detailPageEngine] AI authored ${builtSections.length} BESPOKE sections ("${blueprint.conceptTitleZh}") in ${totalLatencySec}s | channel=${channel} | cost=¥${roundedCost}`,
  );

  emitter.send('stage', {
    stage: 'done',
    label: `AI 美工原创 ${builtSections.length} 屏详情页搭建完成（${totalLatencySec}s · ${blueprint.conceptTitleZh}）`,
    progress: 100,
  });
  emitter.send('done', {
    html: finalHtml,
    globalCss,
    fontPreset: resolvedFontPreset,
    sections: builtSections,
    creativeConcept,
    channel,
    intakeFields,
    photos,
    modules,
    lightingPreset,
    totalCostCny: roundedCost,
    totalLatencySec,
  });
}

/**
 * Agent Pinpoint Section Editor:
 * Modifies ONLY the targeted `<section>` on the detail page (copy, color, layout, callouts,
 * ruler dimensions) AND/OR re-shoots ONLY that section's embedded 2K commercial photo!
 */
export async function editDetailPageSection(
  kabudaClient: KabudaClient,
  params: {
    section: DetailPageSectionBlock;
    globalCss: string;
    instruction: string;
    target?: DetailPinpointTarget | null;
    brief?: ProductAnalysisBrief | null;
    photos: DetailPagePhotoSlot[];
    lightingPreset: StudioLightingPreset;
    agentModel?: string;
    imageModel?: string;
    imageResolution?: ImageResolutionTier;
    thinkingLevel?: AgentThinkingLevel;
  },
): Promise<{
  section: DetailPageSectionBlock;
  updatedPhoto?: { slotKey: DetailPagePhotoSlot['slotKey']; imageUrl: string; latencySec: number; costCny: number };
  replyZh: string;
  costCny: number;
  latencySec: number;
}> {
  const t0 = performance.now();
  const { section, instruction, target, brief, photos, lightingPreset } = params;
  const agentModel = params.agentModel || 'gem-4-neon';
  let totalCost = 0;

  const isTargetImageOnly = Boolean(target?.mode === 'element' && target.isImage);
  const wantsReshoot =
    Boolean(section.slotKey) &&
    (isTargetImageOnly ||
      /(重拍|换一张图|换个图|照片.*改|光影|太暗|太亮|景深|背景换成|重新拍|画面)/i.test(instruction));
  const onlyReshoot =
    wantsReshoot &&
    (isTargetImageOnly ||
      !/(文案|标题|字|颜色|底色|尺寸|价格|卖点|标签|排版|删|加一行|改成\s*\d)/i.test(instruction));

  let updatedPhoto:
    | { slotKey: DetailPagePhotoSlot['slotKey']; imageUrl: string; latencySec: number; costCny: number }
    | undefined;

  if (wantsReshoot && section.slotKey && brief) {
    const slot = photos.find((p) => p.slotKey === section.slotKey);
    if (slot) {
      const reshoot = await reshootDetailPagePhoto(kabudaClient, {
        brief,
        slot,
        lightingPreset,
        userInstruction: instruction,
        model: params.imageModel || 'banana-3',
        resolution: params.imageResolution,
      });
      updatedPhoto = {
        slotKey: slot.slotKey,
        imageUrl: reshoot.imageUrl,
        latencySec: reshoot.latencySec,
        costCny: reshoot.costCny,
      };
      totalCost += reshoot.costCny;
    }
  }

  let nextSectionHtml = section.html;
  let replyZh = updatedPhoto
    ? `已按你的要求重新拍摄了 **${section.titleZh}** 的 2K 影棚底图，左侧画面已实时替换！`
    : `已为你精准更新 **${section.titleZh}** 的版面与内容！`;

  // Build surgical element/region pinpoint prompt block when user clicked an element or dragged a marquee box!
  let pinpointPromptBlock = '';
  if (target?.mode === 'element') {
    pinpointPromptBlock = `
🎯 用户在画布上【精准点选】了具体元素：
- 元素类型：${target.elementRoleZh || '页面元素'} (<${target.elementTag || 'div'}>)
- 当前文字内容：${target.elementText || '(无文字/图片)'}
- 所在坐标比例：左 ${target.boxPct?.x ?? 0}%，上 ${target.boxPct?.y ?? 0}%，宽 ${target.boxPct?.w ?? 0}%，高 ${target.boxPct?.h ?? 0}%
- 当前元素 HTML 片段：
${target.elementOuterHtml || ''}

【严格聚焦规则】：优先且精准修改上述被点选的元素（文案、字号、字体颜色、背景色、位置、边框、增删等）；除非用户明确要求，否则不要改动本屏其它未选中的元素！`;
  } else if (target?.mode === 'region') {
    const hitList = (target.regionElements ?? [])
      .map(
        (el, i) =>
          `  ${i + 1}. [${el.roleZh} <${el.tag}>] 「${el.text}」\n     HTML: ${el.outerHtml}`,
      )
      .join('\n');
    pinpointPromptBlock = `
⬚ 用户在画布上【拖拽框选】了一个精准区域：
- 框选位置（占本屏百分比）：左 ${target.boxPct?.x ?? 0}%，上 ${target.boxPct?.y ?? 0}%，宽 ${target.boxPct?.w ?? 0}%，高 ${target.boxPct?.h ?? 0}%
- 框选区域内命中的页面元素：
${hitList || '  （该区域内主要是背景或底图留白区，可根据用户需求在该坐标位置新增标注/浮标/徽章或调整周围元素）'}

【严格聚焦规则】：只针对这个框选区域及其中的元素进行精准修改（若用户要在该空白位置加文字/贴纸/价格签/印章，请用绝对定位放在对应的 top/left 百分比位置），保持本屏其余区域原样不动！`;
  }

  if (!onlyReshoot && kabudaClient.isConfigured()) {
    const detailSoulBlock = agentSoulStore.getDetailPageSoulPrompt();
    const messages = [
      {
        role: 'system' as const,
        content: `You are a Principal 4A E-Commerce Visual Designer editing ONLY ONE single \`<section>\` module of a 750px luxury mobile detail page.
${detailSoulBlock}

CRITICAL RULES:
1. Keep the outer \`<section class="..." data-module="${section.id}" data-title="${section.titleZh}">...</section>\` wrapper and exact 750px width.
2. Preserve any existing \`{{PHOTO_HERO}}\`, \`{{PHOTO_MACRO}}\`, \`{{PHOTO_WEARING}}\`, \`{{PHOTO_SPEC}}\`, \`{{PHOTO_GIFT}}\` image placeholders intact!
3. When the user pinpointed a SPECIFIC ELEMENT or MARQUEE REGION, surgically edit ONLY that targeted element/area (using clean inline styles or scoped \`<style>\` rules inside the section if needed for font size, colors, highlights, layout, or absolute positioning) and leave untouched elements intact!
4. Keep high-end luxury Taobao/Tmall/Douyin magazine poster aesthetics (NO ugly blog cards).
5. Return ONLY valid JSON:
{
  "sectionHtml": "<section ...>...</section>",
  "replyZh": "一句简短大白话回复，明确说出精准改了哪个位置/元素（20-50字）"
}`,
      },
      {
        role: 'user' as const,
        content: `目标模块：${section.titleZh}（${section.id}）${pinpointPromptBlock}
用户修改要求：${instruction.trim()}

当前完整模块 HTML：
${section.html}

请只输出纯 JSON。`,
      },
    ];

    let completion;
    try {
      completion = await kabudaClient.chatCompletion({
        model: agentModel,
        maxTokens: 4200,
        temperature: 0.25,
        timeoutMs: 42_000,
        reasoningEffort: params.thinkingLevel,
        messages,
      });
    } catch (primaryErr) {
      if (agentModel !== 'gem-3.8-flash') {
        completion = await kabudaClient.chatCompletion({
          model: 'gem-3.8-flash',
          maxTokens: 4000,
          temperature: 0.25,
          timeoutMs: 25_000,
          reasoningEffort: params.thinkingLevel,
          messages,
        });
      } else {
        throw primaryErr;
      }
    }

    totalCost += completion.costCny;
    try {
      const parsed = JSON.parse(stripJsonFences(completion.text)) as {
        sectionHtml?: string;
        replyZh?: string;
      };
      if (parsed.sectionHtml && parsed.sectionHtml.includes('<section')) {
        nextSectionHtml = normalizeSectionTypographyCss(stripHtmlFences(parsed.sectionHtml));
      }
      if (parsed.replyZh?.trim()) {
        replyZh = updatedPhoto
          ? `${parsed.replyZh.trim()}，同时已同步重拍该屏影棚底图！`
          : parsed.replyZh.trim();
      }
    } catch {
      const raw = stripHtmlFences(completion.text);
      if (raw.includes('<section')) nextSectionHtml = normalizeSectionTypographyCss(raw);
    }
  }

  return {
    section: { ...section, html: nextSectionHtml, status: 'done', updating: false },
    updatedPhoto,
    replyZh,
    costCny: Number(totalCost.toFixed(4)),
    latencySec: Number(((performance.now() - t0) / 1000).toFixed(2)),
  };
}

export async function refineDetailPageHtml(
  kabudaClient: KabudaClient,
  params: {
    currentHtml: string;
    instruction: string;
    brief?: ProductAnalysisBrief | null;
    model?: string;
    thinkingLevel?: AgentThinkingLevel;
  },
): Promise<{ html: string; costCny: number; latencySec: number; model: string }> {
  const model = params.model || 'gem-4-neon';
  if (!kabudaClient.isConfigured()) {
    return { html: params.currentHtml, costCny: 0, latencySec: 0.1, model };
  }
  const completion = await kabudaClient.chatCompletion({
    model,
    maxTokens: 7000,
    temperature: 0.25,
    timeoutMs: 90_000,
    reasoningEffort: params.thinkingLevel,
    messages: [
      {
        role: 'system',
        content: `You are an expert 4A e-commerce HTML/CSS detail page designer.
${agentSoulStore.getDetailPageSoulPrompt()}
Apply the merchant's modification to this 750px full-bleed mobile detail page HTML.
Preserve ALL \`{{PHOTO_HERO}}\`, \`{{PHOTO_MACRO}}\`, \`{{PHOTO_WEARING}}\`, \`{{PHOTO_SPEC}}\`, \`{{PHOTO_GIFT}}\` tokens and \`<section data-module="..." data-title="...">\` attributes.
Output ONLY complete HTML starting with \`<!DOCTYPE html>\` (no markdown fences).`,
      },
      {
        role: 'user',
        content: `修改要求：${params.instruction.trim()}\n\n当前 HTML：\n${params.currentHtml}`,
      },
    ],
  });
  const html = stripHtmlFences(completion.text);
  return {
    html: html.length > 300 ? html : params.currentHtml,
    costCny: completion.costCny,
    latencySec: completion.latencySec,
    model,
  };
}

export async function reshootDetailPagePhoto(
  kabudaClient: KabudaClient,
  params: {
    brief: ProductAnalysisBrief;
    slot: DetailPagePhotoSlot;
    lightingPreset: StudioLightingPreset;
    userInstruction?: string;
    model?: string;
    resolution?: ImageResolutionTier;
  },
): Promise<{ imageUrl: string; costCny: number; latencySec: number; model: string }> {
  const rawRefs = (
    params.brief.referenceImageUrls && params.brief.referenceImageUrls.length > 0
      ? params.brief.referenceImageUrls
      : [params.brief.sourceImageUrl || params.brief.productCutoutUrl]
  )
    .filter((u): u is string => Boolean(u && !u.trim().startsWith('data:image/svg+xml')))
    .slice(0, 4);

  const wearingIdx =
    params.slot.slotKey === 'PHOTO_WEARING' &&
    typeof params.brief.wearingReferenceIndex === 'number' &&
    params.brief.wearingReferenceIndex >= 0 &&
    params.brief.wearingReferenceIndex < rawRefs.length
      ? params.brief.wearingReferenceIndex
      : null;

  const baseOrderedRefs =
    wearingIdx !== null
      ? [rawRefs[wearingIdx]!, ...rawRefs.filter((_, i) => i !== wearingIdx).slice(0, 2)]
      : rawRefs;

  const lockedDna =
    params.brief.brandDna ?? studioMemoryStore.getSnapshot().storeProfile.defaultBrandDna ?? undefined;
  const dnaStyleRaw = resolveBrandDnaStyleRefUrls(lockedDna, 1);
  const orderedRefs = [...baseOrderedRefs];
  const productCount = orderedRefs.length;
  let dnaStyleStart1: number | undefined;
  let dnaStyleCount = 0;
  if (dnaStyleRaw[0]) {
    const resolvedStyle = workspaceAssetStore.resolveImageInput(dnaStyleRaw[0]);
    if (resolvedStyle && !orderedRefs.includes(resolvedStyle)) {
      dnaStyleStart1 = orderedRefs.length + 1;
      orderedRefs.push(resolvedStyle);
      dnaStyleCount = 1;
    }
  }

  const sepClause = buildStrictImageRoleSeparationClause({
    productCount,
    dnaStyleStart1,
    dnaStyleCount,
    dnaName: lockedDna?.brandName,
    isHumanOrOutdoor: params.slot.slotKey === 'PHOTO_WEARING',
  });

  const prompt = `${
    params.userInstruction?.trim()
      ? `${params.slot.promptEn}\nHIGH-PRIORITY USER ADJUSTMENT: ${params.userInstruction.trim()}`
      : `${params.slot.promptEn}\nCreate a fresher, even more refined commercial angle with heightened optical depth and specular realism.`
  }${sepClause}`;

  return kabudaClient.generateCommercialPhoto({
    model: params.model || 'banana-3',
    prompt,
    resolution: params.resolution ?? '2K',
    aspectRatio: params.slot.aspectRatio,
    refImageDataUrls: orderedRefs.length > 0 ? orderedRefs : undefined,
    lightingPreset: params.lightingPreset,
  });
}

let cachedLocalFontDataUrls: Map<string, string> | null = null;

function resolveLocalFontDataUrls(): Map<string, string> {
  if (cachedLocalFontDataUrls) return cachedLocalFontDataUrls;
  const map = new Map<string, string>();
  const fontDirs = [
    process.env.LUMINA_STATIC_DIR ? path.join(process.env.LUMINA_STATIC_DIR, 'fonts') : '',
    path.resolve(process.cwd(), 'dist', 'fonts'),
    path.resolve(process.cwd(), 'public', 'fonts'),
  ].filter(Boolean);

  for (const spec of DETAIL_LOCAL_FONT_FILES) {
    for (const dir of fontDirs) {
      const fp = path.join(dir, spec.fileName);
      if (existsSync(fp)) {
        try {
          const b64 = readFileSync(fp).toString('base64');
          map.set(spec.fileName, `data:font/woff2;base64,${b64}`);
          break;
        } catch {
          // try next dir
        }
      }
    }
  }
  cachedLocalFontDataUrls = map;
  return map;
}

export function hydrateDetailHtmlWithPhotos(
  html: string,
  photos: Array<{ slotKey: string; imageUrl?: string }>,
): string {
  let out = html;
  for (const p of photos) {
    if (p.imageUrl) {
      // Inline local disk cache files as data URLs for offline headless Chromium screenshot export
      const resolvedForChromium =
        localMediaCache.readLocalMediaAsDataUrl(p.imageUrl) ||
        (/\/api\/workspace-assets\/ast_/i.test(p.imageUrl)
          ? workspaceAssetStore.resolveImageInput(p.imageUrl)
          : p.imageUrl);
      out = out.split(`{{${p.slotKey}}}`).join(resolvedForChromium);
    }
  }
  // Inline self-hosted luxury .woff2 fonts as base64 data URIs so headless Chromium renders
  // 100% identical Cormorant Garamond / Playfair Display / Plus Jakarta Sans completely offline!
  const fontMap = resolveLocalFontDataUrls();
  if (fontMap.size > 0) {
    out = out.replace(
      /url\(\s*(["']?)(?:https?:\/\/[^/"')]+)?\/fonts\/([^"')]+)\1\s*\)/gi,
      (full, _q, fileName: string) => {
        const dataUri = fontMap.get(fileName.trim());
        return dataUri ? `url("${dataUri}")` : full;
      },
    );
  }
  return out;
}

export interface DetailExportSlice {
  id: string;
  titleZh: string;
  imageDataUrl: string;
  width: number;
  height: number;
}

export async function exportDetailPageToPng(params: {
  html: string;
  photos: Array<{ slotKey: string; imageUrl?: string }>;
  mode: 'long' | 'slices';
}): Promise<{
  mode: 'long' | 'slices';
  longImageDataUrl?: string;
  width?: number;
  height?: number;
  slices?: DetailExportSlice[];
}> {
  const exec = resolveCrossPlatformBrowserExecutable();
  if (!exec.executablePath) {
    throw new Error('未检测到本地 Chrome / Edge 浏览器，无法服务端高清截图导出');
  }

  const hydratedHtml = hydrateDetailHtmlWithPhotos(params.html, params.photos);
  const browser = await chromium.launch({
    executablePath: exec.executablePath,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  try {
    const context = await browser.newContext({
      viewport: { width: 750, height: 1200 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    await page.setContent(hydratedHtml, { waitUntil: 'load', timeout: 30_000 });
    await page.evaluate(async () => {
      if (document.fonts?.ready) {
        await document.fonts.ready;
      }
      const imgs = Array.from(document.querySelectorAll('img'));
      await Promise.all(
        imgs.map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise<void>((res) => {
                img.addEventListener('load', () => res(), { once: true });
                img.addEventListener('error', () => res(), { once: true });
              }),
        ),
      );
    });

    if (params.mode === 'long') {
      const dims = await page.evaluate(() => ({
        width: Math.max(750, document.documentElement.scrollWidth),
        height: document.documentElement.scrollHeight,
      }));
      const pngBuf = await page.screenshot({ fullPage: true, type: 'png' });
      return {
        mode: 'long',
        longImageDataUrl: `data:image/png;base64,${pngBuf.toString('base64')}`,
        width: dims.width * 2,
        height: dims.height * 2,
      };
    }

    const sectionLocs = page.locator('section[data-module]');
    const count = await sectionLocs.count();
    const slices: DetailExportSlice[] = [];
    for (let i = 0; i < count; i += 1) {
      const loc = sectionLocs.nth(i);
      const meta = await loc.evaluate((el) => ({
        id: el.getAttribute('data-module') || 'section',
        titleZh: el.getAttribute('data-title') || el.getAttribute('data-module') || '详情模块',
        w: Math.round(el.getBoundingClientRect().width),
        h: Math.round(el.getBoundingClientRect().height),
      }));
      if (meta.w < 10 || meta.h < 10) continue;
      const buf = await loc.screenshot({ type: 'png' });
      slices.push({
        id: meta.id,
        titleZh: meta.titleZh,
        imageDataUrl: `data:image/png;base64,${buf.toString('base64')}`,
        width: meta.w * 2,
        height: meta.h * 2,
      });
    }
    return { mode: 'slices', slices };
  } finally {
    await browser.close();
  }
}
