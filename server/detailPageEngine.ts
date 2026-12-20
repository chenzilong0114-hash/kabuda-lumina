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

import { chromium } from 'playwright-core';
import {
  STUDIO_LIGHTING_PRESETS,
  type DetailChannelStyle,
  type DetailIntakeExtraAssetSlot,
  type DetailIntakeField,
  type DetailIntakePayload,
  type DetailPageModuleMeta,
  type DetailPagePhotoSlot,
  type DetailPageSectionBlock,
  type DetailPinpointTarget,
  type ProductAnalysisBrief,
  type StudioLightingPreset,
} from '../src/types/document';
import { resolveCrossPlatformBrowserExecutable } from './builtinBrowserEngine';
import type { KabudaClient } from './kabudaClient';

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
  agentModel?: string;
  reusedPhotos?: Partial<Record<DetailPagePhotoSlot['slotKey'], string>>;
  userInstruction?: string;
}

interface BrandPosterTheme {
  brandName: string;
  tagline: string;
  paperBg: string;
  darkBlockBg: string;
  darkBlockInk: string;
  softTintBg: string;
  primaryInk: string;
  mutedInk: string;
  accent: string;
  accentInk: string;
  sealColor: string;
  isOriental: boolean;
  isDarkBrand: boolean;
  copyTone: string;
  sceneDir: string;
  lightingSig: string;
  prohibited: string;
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
  { id: 'kv_banner', titleZh: '01 首屏视觉封面', subtitleZh: '满幅 KV 大片 · 3 秒定调品牌溢价' },
  { id: 'brand_manifesto', titleZh: '02 撞色卖点主张', subtitleZh: '深色情绪撞色 · 三大核心下单理由' },
  { id: 'craft_callout', titleZh: '03 工艺解剖标注', subtitleZh: '120mm 微距 + 引线圆点实景标注' },
  { id: 'lookbook_scene', titleZh: '04 杂志穿搭场景', subtitleZh: '锁实拍比例 · 不对称场景氛围拼版' },
  { id: 'dimension_spec', titleZh: '05 尺寸标尺规格', subtitleZh: '工程双箭头实测标尺 + 极简参数墙' },
  { id: 'gift_assurance', titleZh: '06 礼盒印章保障', subtitleZh: '满幅开箱仪式感 · 三重售后背书' },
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

function resolveBrandPosterTheme(brief: ProductAnalysisBrief): BrandPosterTheme {
  const dna = brief.brandDna;
  const textProbe = `${dna?.brandName ?? ''} ${dna?.positioningTagline ?? ''} ${brief.industryLabel ?? ''} ${brief.productName}`;
  const isOriental =
    /东方|宣纸|宋|新中式|观夏|禅|漆|古法|青瓷|茶|玉|翠|国风|雅韵/.test(textProbe) ||
    brief.styleId === 'oriental_jade';
  const isDarkBrand =
    brief.styleId === 'obsidian_luxury' ||
    (dna?.palette?.surfaceHex ? /^#(0|1|2)[0-9a-f]/i.test(dna.palette.surfaceHex) : false);

  if (dna) {
    const surface = dna.palette?.surfaceHex || '#F3EFE6';
    return {
      brandName: dna.brandName || (isOriental ? '东方雅集 · LUMINA' : 'LUMINA ATELIER'),
      tagline: dna.positioningTagline || (isOriental ? '器物有灵 · 东方克制留白美学' : '现代高定商业视觉'),
      paperBg: isDarkBrand ? '#141416' : surface,
      darkBlockBg: isDarkBrand ? '#0B0B0D' : isOriental ? '#231E19' : '#1B1917',
      darkBlockInk: '#F5EFE4',
      softTintBg: isDarkBrand ? '#1C1C20' : '#EAE4D8',
      primaryInk: dna.palette?.primaryTextHex || (isDarkBrand ? '#F4EFE6' : '#1C1917'),
      mutedInk: dna.palette?.secondaryTextHex || (isDarkBrand ? '#A19B91' : '#6E655B'),
      accent: isOriental ? '#B68D52' : dna.palette?.accentBgHex || '#B68D52',
      accentInk: dna.palette?.accentTextHex || '#FAF6EE',
      sealColor: isOriental ? '#9E3E2F' : '#B68D52',
      isOriental,
      isDarkBrand,
      copyTone: dna.copyTone?.toneZh || '克制优雅、直击材质与佩戴价值的品牌叙事',
      sceneDir:
        dna.visualHammer?.scenePromptDirectiveEn ||
        'tactile warm limestone, handmade paper and quiet architectural shadow',
      lightingSig:
        dna.visualHammer?.lightingSignatureEn ||
        'sculpted directional daylight with crisp contact shadow',
      prohibited:
        dna.prohibitedElementsEn ||
        'cluttered props, neon lighting, cheap gradients, watermark text',
    };
  }

  return {
    brandName: isOriental ? '东方雅集 · LUMINA' : 'LUMINA ATELIER',
    tagline: isOriental ? '器物有灵 · 东方克制留白美学' : '现代高定商业视觉',
    paperBg: isDarkBrand ? '#131316' : '#F4EFE6',
    darkBlockBg: isDarkBrand ? '#0A0A0C' : '#231E19',
    darkBlockInk: '#F5EFE4',
    softTintBg: isDarkBrand ? '#1D1D22' : '#EBE5D9',
    primaryInk: isDarkBrand ? '#F5F0E6' : '#1C1917',
    mutedInk: isDarkBrand ? '#A19B91' : '#6F665C',
    accent: '#C49A5A',
    accentInk: '#FAF6EE',
    sealColor: isOriental ? '#9E3E2F' : '#C49A5A',
    isOriental,
    isDarkBrand,
    copyTone: '克制优雅、直击材质与佩戴价值的品牌叙事',
    sceneDir: 'tactile warm limestone, handmade paper and quiet architectural shadow',
    lightingSig: 'sculpted directional daylight with crisp contact shadow',
    prohibited: 'cluttered props, neon lighting, cheap gradients, watermark text',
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

  if (isBag) {
    fields = [
      { key: 'dimensions', labelZh: '包身长×宽×高', placeholderZh: '如：长24 × 宽10 × 高16 cm', value: '约 24 × 10 × 16 cm' },
      { key: 'weight', labelZh: '包身自重', placeholderZh: '如：约 380g（轻盈不压肩）', value: '约 380g（轻盈不压肩）' },
      { key: 'capacity', labelZh: '实测收纳容量', placeholderZh: '如：可装手机、粉饼、短伞、卡包', value: '可轻松装下手机、粉饼、钥匙与护手霜' },
      { key: 'strap', labelZh: '肩带与背法', placeholderZh: '如：手提/单肩/斜挎，肩带可调 95-115cm', value: '手提 / 单肩 / 斜挎多背法' },
      { key: 'material', labelZh: '皮质与五金卖点', placeholderZh: '如：头层牛皮 + 绒面撞色内胆', value: brief.metalLabel || '精选面料与定制五金' },
      { key: 'painPoint', labelZh: '核心种草人群', placeholderZh: '如：职场通勤松弛感 · 实用大容量', value: '职场通勤松弛感 · 轻盈能装' },
    ];
    extraAssets = [
      { slotKey: 'SIZE_CHART', labelZh: '实测尺寸 / 容量图', hintZh: '可选：未传则自动用平拍图+工程标尺线生成' },
      { slotKey: 'DETAIL_CERT', labelZh: '内里 / 五金细节实拍', hintZh: '可选：有更清晰的五金或走线图可补传' },
      { slotKey: 'GIFT_BOX', labelZh: '防尘袋 / 礼盒实拍', hintZh: '可选：未传则由影棚自动生成开箱礼赠图' },
    ];
    summaryZh = `为了做出真正高转化的 **${brief.productName}** 电商详情页（不再是泛泛文案），请花 10 秒核对一下**长宽高、容量与自重**；如果手头有现成的尺寸图/内里图也可以直接补传，没传的我自动用影棚实拍+工程标尺补齐。`;
  } else if (isSkincare) {
    fields = [
      { key: 'dimensions', labelZh: '净含量 / 规格', placeholderZh: '如：30ml / 50g', value: '30ml 正装' },
      { key: 'ingredients', labelZh: '核心活性成分', placeholderZh: '如：玻色因 / 植萃精粹 / 烟酰胺', value: brief.metalLabel || '核心植萃修护配方' },
      { key: 'skinType', labelZh: '适用肤质 / 肤感', placeholderZh: '如：干敏肌适用 · 清透不黏腻', value: '全肤质适用 · 润而不腻易吸收' },
      { key: 'usage', labelZh: '建议用法用量', placeholderZh: '如：早晚爽肤后取 2-3 滴按压吸收', value: '早晚洁面爽肤后取适量轻拍吸收' },
      { key: 'painPoint', labelZh: '主打解决痛点', placeholderZh: '如：熬夜暗沉 / 换季泛红维稳', value: '改善暗沉粗糙 · 细腻透亮' },
    ];
    extraAssets = [
      { slotKey: 'SIZE_CHART', labelZh: '质地涂抹 / 对比图', hintZh: '可选：未传则由 AI 自动补拍质地细节' },
      { slotKey: 'DETAIL_CERT', labelZh: '权威检测 / 备案报告', hintZh: '可选：上传可大幅提升详情页信任背书' },
      { slotKey: 'GIFT_BOX', labelZh: '礼盒 / 包装实拍图', hintZh: '可选：未传则由影棚自动生成仪式感礼盒图' },
    ];
    summaryZh = `准备为你搭建 **${brief.productName}** 商业详情页。护肤美妆转化最看重**真实规格、成分与检测背书**——你可以核对下方核心信息，有质地图或检测报告可直接补传，确认后我按品牌 DNA 逐屏可视化搭建。`;
  } else if (isTech) {
    fields = [
      { key: 'dimensions', labelZh: '产品尺寸与重量', placeholderZh: '如：185×165mm · 净重 245g', value: '轻量化人体工学机身' },
      { key: 'specs', labelZh: '核心性能参数', placeholderZh: '如：40h 长续航 / 蓝牙 5.4 / 主动降噪', value: brief.metalLabel || '旗舰级核心硬件配置' },
      { key: 'packageList', labelZh: '包装配件清单', placeholderZh: '如：主机 + Type-C 线 + 收纳包 + 说明书', value: '主机 + 充电线 + 精致礼盒 + 说明书' },
      { key: 'warranty', labelZh: '质保售后政策', placeholderZh: '如：1 年只换不修 · 7 天无理由', value: '1 年官方质保 · 7 天无理由退换' },
      { key: 'painPoint', labelZh: '核心使用场景', placeholderZh: '如：通勤降噪 / 办公桌搭颜值', value: '日常通勤与极简桌面美学' },
    ];
    extraAssets = [
      { slotKey: 'SIZE_CHART', labelZh: '实测尺寸 / 接口图', hintZh: '可选：未传则自动生成工程标尺规格图' },
      { slotKey: 'DETAIL_CERT', labelZh: '核心结构 / 认证图', hintZh: '可选：有声学曲线或 3C 认证图可补传' },
      { slotKey: 'GIFT_BOX', labelZh: '全家福 / 包装图', hintZh: '可选：未传则由影棚自动生成开箱图' },
    ];
    summaryZh = `准备为你搭建 **${brief.productName}** 商业详情页。请先核对核心性能、尺寸和质保信息（可顺手补传实测结构图），确认后我将按品牌 DNA 逐屏动效搭建。`;
  } else if (isTeaFood) {
    fields = [
      { key: 'dimensions', labelZh: '净含量 / 盒装规格', placeholderZh: '如：250g（5g×50 独立小泡）', value: '礼盒精装 · 独立锁鲜包装' },
      { key: 'origin', labelZh: '产地与原料等级', placeholderZh: '如：核心产区明前头采', value: brief.metalLabel || '核心产区甄选原料' },
      { key: 'flavor', labelZh: '风味口感描述', placeholderZh: '如：花香清雅、回甘持久', value: brief.gemstoneSummary || '清雅甘醇、余韵悠长' },
      { key: 'shelfLife', labelZh: '保质期与储存方式', placeholderZh: '如：18 个月 · 阴凉干燥避光密封', value: '18 个月 · 密封避光干燥保存' },
      { key: 'painPoint', labelZh: '主打送礼/自饮场景', placeholderZh: '如：商务伴手礼 / 节庆走亲访友', value: '自饮雅赏与体面节庆礼赠' },
    ];
    extraAssets = [
      { slotKey: 'SIZE_CHART', labelZh: '礼盒尺寸 / 冲泡图', hintZh: '可选：未传则自动生成标尺规格展示' },
      { slotKey: 'DETAIL_CERT', labelZh: '检测报告 / 干茶实拍', hintZh: '可选：提升信任转化' },
      { slotKey: 'GIFT_BOX', labelZh: '手提袋 / 礼盒实拍', hintZh: '可选：未传则由影棚自动拍摄礼赠图' },
    ];
    summaryZh = `准备为你搭建 **${brief.productName}** 高转化详情页。请先确认净含量、原料风味与礼赠卖点，确认后立即按品牌 DNA 逐屏动效搭建。`;
  } else {
    // Jewelry / Fashion Accessories (default high-precision set)
    const sizeMm = brief.estimatedSizeMm || 18;
    const isNecklace = brief.category === 'necklace' || /链|坠|颈/.test(probe);
    fields = [
      {
        key: 'dimensions',
        labelZh: isNecklace ? '主珠 / 吊坠尺寸' : '主体实测尺寸',
        placeholderZh: '如：大漆主珠约 18mm，流苏长约 4.5cm',
        value: `主体约 ${sizeMm}mm`,
      },
      {
        key: 'chainLength',
        labelZh: isNecklace ? '链长与佩戴位置' : '适配尺寸 / 规格',
        placeholderZh: isNecklace ? '如：总长约 68cm（毛衣链/可调节）' : '如：手围 14-17cm 可调',
        value: isNecklace ? '总长约 68cm（过锁骨优雅垂坠）' : '常规舒适比例 · 可微调',
      },
      {
        key: 'weight',
        labelZh: '成品克重',
        placeholderZh: '如：约 26g（久戴不累颈）',
        value: '轻盈克重 · 久戴无压感',
      },
      {
        key: 'material',
        labelZh: '材质与工艺背书',
        placeholderZh: '如：天然犀皮大漆 + 古法厚金保色工艺',
        value: brief.metalLabel || '甄选材质与手工精制',
      },
      {
        key: 'painPoint',
        labelZh: '核心穿搭 / 送礼卖点',
        placeholderZh: '如：新中式素衣通勤显贵气 · 礼盒直发',
        value: '日常素衣通勤显贵气 · 新中式礼赠体面',
      },
    ];
    extraAssets = [
      { slotKey: 'SIZE_CHART', labelZh: '实测尺寸 / 参照对比图', hintZh: '可选：未传则用平拍图+工程双箭头标尺自动绘出' },
      { slotKey: 'DETAIL_CERT', labelZh: '微距细节 / 材质证书图', hintZh: '可选：有权威检测证或实拍细节可直接嵌入' },
      { slotKey: 'GIFT_BOX', labelZh: '真实礼盒包装图', hintZh: '可选：未传则由影棚按品牌 DNA 自动拍摄礼盒图' },
    ];
    summaryZh = `为了做出真正对标**淘宝/天猫/抖音品牌大店**的详情页（不再是干巴巴的文档），我先向你反向采集 **${brief.productName}** 的关键决策信息：你可以把真实**尺寸、链长、克重**填准，手头有现成的**尺寸图/证书图/礼盒图**也可以直接补传——确认后我会在左侧一屏一屏实时动效搭建出来！`;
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

  return [
    {
      slotKey: 'PHOTO_HERO',
      labelZh: '首屏 KV 商业大片',
      descZh: '用于 01 首屏满幅海报，立体侧逆光 + 下方自然压暗留白区',
      aspectRatio: '3:4',
      status: 'pending',
      promptEn: `High-fashion luxury commercial e-commerce campaign cover photograph of the EXACT product (${identity}) staged artfully on ${theme.sceneDir}. ${theme.lightingSig}. Leave graceful breathing space in the lower 24% and top corners for magazine typography. Avoid: ${theme.prohibited}. ${noText}`,
    },
    {
      slotKey: 'PHOTO_MACRO',
      labelZh: '120mm 工艺解剖微距',
      descZh: '用于 03 材质工艺引线标注屏，极致清晰展现肌理与光泽',
      aspectRatio: '1:1',
      status: 'pending',
      promptEn: `Extreme 120mm commercial macro close-up photograph centered cleanly on the signature craftsmanship, fine material texture, luster, and structural artistry of the EXACT product (${identity}) resting on ${theme.sceneDir}. Razor-sharp micro-contrast, pinpoint specular highlights, tactile depth. Avoid: ${theme.prohibited}. ${noText}`,
    },
    {
      slotKey: 'PHOTO_WEARING',
      labelZh: '杂志上身 / 场景大片',
      descZh: '用于 04 不对称穿搭场景拼版，严格锁定实拍物理比例',
      aspectRatio: '3:4',
      status: 'pending',
      promptEn: `${wearingScaleNote} Magazine-grade editorial wearing or real-world lifestyle in-use photograph featuring the EXACT product (${identity}) styled cleanly to harmonize with ${theme.sceneDir} (${theme.lightingSig}). Quiet minimalist studio atmosphere, authentic lived-in luxury. Avoid: ${theme.prohibited}. ${noText}`,
    },
    {
      slotKey: 'PHOTO_SPEC',
      labelZh: '正视平拍 · 尺寸标尺底图',
      descZh: '用于 05 工程双箭头尺寸标尺图，居中端正无透视变形',
      aspectRatio: '4:3',
      status: 'pending',
      promptEn: `Clean orthographic commercial studio catalog photograph displaying the COMPLETE exact product (${identity}) laid straight, symmetrical, and crystal-clear centered with generous even margins on a smooth neutral matte surface (${theme.sceneDir}), soft physically grounded contact shadow, ideal for overlaying dimension measurement arrows. Avoid: ${theme.prohibited}. ${noText}`,
    },
    {
      slotKey: 'PHOTO_GIFT',
      labelZh: '礼盒仪式感大片',
      descZh: '用于 06 满幅开箱体验与印章背书屏',
      aspectRatio: '4:3',
      status: 'pending',
      promptEn: `Elevated luxury gift unboxing campaign photograph: the EXACT product (${identity}) artfully presented beside a refined minimalist rigid gift box and tactile ribbon/paper accents on ${theme.sceneDir} (${theme.lightingSig}). Warm gallery campaign mood with clean lower 28% for brand assurance stamps. Avoid: ${theme.prohibited}. ${noText}`,
    },
  ];
}

function compactPhrase(text: string, maxLen: number): string {
  const clean = String(text ?? '')
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .trim();
  if (clean.length <= maxLen) return clean;
  // Split cleanly on natural Chinese/punctuation clause separators instead of slicing mid-word
  const parts = clean
    .split(/[·、，,+/；;|]/)
    .map((p) => p.trim())
    .filter(Boolean);
  let out = '';
  for (const part of parts) {
    const candidate = out ? `${out} · ${part}` : part;
    if (candidate.length <= maxLen) {
      out = candidate;
    } else if (!out) {
      out = part.length <= maxLen ? part : `${part.slice(0, maxLen - 1)}…`;
      break;
    } else {
      break;
    }
  }
  return out || `${clean.slice(0, maxLen - 1)}…`;
}

function compactRulerLabel(text: string, maxLen = 14): string {
  const clean = String(text ?? '')
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .trim();
  return compactPhrase(clean, maxLen);
}

function buildFallbackPosterCopy(
  brief: ProductAnalysisBrief,
  intakeFields: DetailIntakeField[],
  channel: DetailChannelStyle,
): StructuredPosterCopy {
  const theme = resolveBrandPosterTheme(brief);
  const byKey = (k: string) => intakeFields.find((f) => f.key === k)?.value?.trim();
  const dimVal = byKey('dimensions') || `主体约 ${brief.estimatedSizeMm || 18}mm`;
  const sideVal = byKey('chainLength') || byKey('strap') || byKey('weight') || '黄金舒适比例';
  const weightVal = byKey('weight') || byKey('capacity') || '';
  const matVal = byKey('material') || byKey('ingredients') || brief.metalLabel || '精选材质';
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
    { label: '官方参考价', value: brief.suggestedPrice || '¥368' },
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
 * strictly inheriting the locked Brand DNA palette, dark/light pacing & typography!
 */
export function buildDetailPosterGlobalCss(theme: BrandPosterTheme): string {
  return `
  :root {
    --paper-bg: ${theme.paperBg};
    --dark-bg: ${theme.darkBlockBg};
    --dark-ink: ${theme.darkBlockInk};
    --tint-bg: ${theme.softTintBg};
    --ink: ${theme.primaryInk};
    --muted: ${theme.mutedInk};
    --accent: ${theme.accent};
    --accent-ink: ${theme.accentInk};
    --seal: ${theme.sealColor};
    --hairline: ${theme.isDarkBrand ? 'rgba(255,255,255,0.14)' : 'rgba(28,25,23,0.14)'};
    --hairline-dark: rgba(245,239,228,0.18);
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 750px;
    margin: 0 auto;
    background: var(--paper-bg);
    color: var(--ink);
    font-family: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", -apple-system, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .serif { font-family: "Songti SC", "STSong", "Noto Serif SC", Georgia, serif; }
  .v-rl { writing-mode: vertical-rl; text-orientation: upright; letter-spacing: 8px; }
  section.dp-sec { width: 750px; position: relative; overflow: hidden; display: block; }
  img.dp-img { display: block; width: 100%; height: 100%; object-fit: cover; }

  /* 01 FULL-BLEED MAGAZINE COVER HERO */
  .dp-hero { height: 1020px; background: var(--dark-bg); }
  .dp-hero-top {
    position: absolute; top: 0; left: 0; right: 0; padding: 40px 44px 100px;
    display: flex; justify-content: space-between; align-items: flex-start;
    background: linear-gradient(180deg, rgba(16,14,12,0.52) 0%, rgba(16,14,12,0) 100%);
    color: #FAF6EE;
  }
  .dp-masthead { font-size: 16px; letter-spacing: 5px; font-weight: 600; opacity: 0.92; text-transform: uppercase; }
  .dp-hero-vert {
    font-size: 20px; color: rgba(250,246,238,0.92); padding-right: 12px;
    border-right: 1px solid rgba(250,246,238,0.45); line-height: 1.4;
  }
  .dp-hero-bottom {
    position: absolute; bottom: 0; left: 0; right: 0; padding: 140px 48px 54px;
    background: linear-gradient(0deg, rgba(18,15,12,0.88) 0%, rgba(18,15,12,0.52) 56%, rgba(18,15,12,0) 100%);
    color: #FAF6EE;
  }
  .dp-hero-tags { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 18px; }
  .dp-hero-tag {
    font-size: 16px; letter-spacing: 1.5px; padding: 6px 16px;
    border: 1px solid rgba(250,246,238,0.38); background: rgba(255,255,255,0.1);
    backdrop-filter: blur(8px); color: #FAF6EE;
  }
  .dp-hero-title { font-size: 58px; font-weight: 700; letter-spacing: 6px; line-height: 1.15; }
  .dp-hero-rule { width: 56px; height: 2px; background: var(--accent); margin: 20px 0 18px; }
  .dp-hero-foot { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; }
  .dp-hero-sub { font-size: 21px; line-height: 1.6; color: rgba(250,246,238,0.86); max-width: 470px; }
  .dp-price-stamp {
    flex-shrink: 0; border: 1px solid var(--accent); background: rgba(182,141,82,0.18);
    padding: 12px 24px; text-align: right;
  }
  .dp-price-stamp small { display: block; font-size: 13px; letter-spacing: 3px; color: var(--accent); }
  .dp-price-stamp strong { font-size: 34px; font-weight: 700; color: #FAF6EE; letter-spacing: 1px; }

  /* 02 HIGH-CONTRAST DARK EDITORIAL MANIFESTO & 3 VALUE PILLARS */
  .dp-manifesto { background: var(--dark-bg); color: var(--dark-ink); padding: 76px 48px 80px; }
  .dp-watermark {
    position: absolute; top: 24px; right: -20px; font-size: 112px; font-weight: 700;
    letter-spacing: 8px; color: rgba(245,239,228,0.045); white-space: nowrap; pointer-events: none;
  }
  .dp-man-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 32px; margin-bottom: 52px; }
  .dp-man-title { font-size: 42px; font-weight: 700; letter-spacing: 4px; line-height: 1.28; }
  .dp-man-quote { margin-top: 16px; font-size: 20px; line-height: 1.75; color: rgba(245,239,228,0.74); max-width: 530px; }
  .dp-seal-box {
    flex-shrink: 0; width: 46px; padding: 10px 0; border: 1.5px solid var(--seal);
    color: var(--seal); font-size: 22px; font-weight: 700; text-align: center; line-height: 1.3;
  }
  .dp-val-list { border-top: 1px solid var(--hairline-dark); }
  .dp-val-row {
    display: grid; grid-template-columns: 88px 1fr; gap: 20px;
    padding: 30px 0; border-bottom: 1px solid var(--hairline-dark); align-items: start;
  }
  .dp-val-num { font-size: 42px; font-weight: 700; color: var(--accent); line-height: 1; }
  .dp-val-meta { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; }
  .dp-val-meta h3 { font-size: 26px; font-weight: 600; letter-spacing: 1px; color: var(--dark-ink); }
  .dp-val-badge {
    font-size: 13px; letter-spacing: 2px; color: var(--accent);
    border: 1px solid rgba(196,154,90,0.45); padding: 2px 10px;
  }
  .dp-val-row p { font-size: 19px; line-height: 1.65; color: rgba(245,239,228,0.72); }

  /* 03 MACRO ANATOMY POSTER WITH FLOATING LEADER-LINE CALLOUT PINS */
  .dp-craft { background: var(--paper-bg); }
  .dp-craft-head { padding: 66px 48px 34px; display: flex; justify-content: space-between; align-items: flex-end; }
  .dp-kicker { font-size: 14px; letter-spacing: 4px; color: var(--accent); font-weight: 600; text-transform: uppercase; }
  .dp-h2 { font-size: 40px; font-weight: 700; letter-spacing: 3px; margin-top: 10px; line-height: 1.2; }
  .dp-lead { font-size: 19px; color: var(--muted); margin-top: 10px; line-height: 1.6; }
  .dp-macro-stage { position: relative; width: 750px; height: 750px; background: var(--tint-bg); }
  .dp-pin {
    position: absolute; display: flex; align-items: center; gap: 10px;
    transform: translateY(-50%); z-index: 3;
  }
  .dp-pin-dot {
    width: 18px; height: 18px; border-radius: 999px; background: #FAF6EE;
    border: 4px solid var(--accent); box-shadow: 0 0 0 6px rgba(196,154,90,0.28);
    flex-shrink: 0;
  }
  .dp-pin-line { width: 34px; height: 1.5px; background: rgba(250,246,238,0.9); flex-shrink: 0; }
  .dp-pin-card {
    background: rgba(22,19,16,0.82); backdrop-filter: blur(8px);
    border-left: 2.5px solid var(--accent); padding: 10px 16px; color: #FAF6EE;
    max-width: 240px;
  }
  .dp-pin-card strong { display: block; font-size: 19px; font-weight: 600; letter-spacing: 1px; }
  .dp-pin-card span { display: block; font-size: 15px; color: rgba(250,246,238,0.78); margin-top: 3px; }
  .dp-craft-strip {
    display: grid; grid-template-columns: 1fr 1fr;
    background: var(--tint-bg); border-top: 1px solid var(--hairline); border-bottom: 1px solid var(--hairline);
  }
  .dp-craft-cell { padding: 28px 40px; }
  .dp-craft-cell:first-child { border-right: 1px solid var(--hairline); }
  .dp-craft-cell small { display: block; font-size: 14px; letter-spacing: 3px; color: var(--muted); margin-bottom: 6px; }
  .dp-craft-cell strong { font-size: 21px; line-height: 1.45; color: var(--ink); }

  /* 04 ASYMMETRIC MAGAZINE LOOKBOOK SPREAD */
  .dp-lookbook { background: var(--paper-bg); padding-top: 64px; }
  .dp-look-grid { display: grid; grid-template-columns: 510px 240px; min-height: 680px; }
  .dp-look-photo { position: relative; height: 680px; overflow: hidden; }
  .dp-look-aside {
    background: var(--tint-bg); padding: 42px 28px;
    display: flex; flex-direction: column; justify-content: space-between; align-items: center;
    border-left: 1px solid var(--hairline);
  }
  .dp-look-vert { font-size: 24px; color: var(--ink); font-weight: 600; line-height: 1.5; }
  .dp-look-note { font-size: 17px; color: var(--muted); line-height: 1.75; text-align: left; }
  .dp-occ-bar {
    display: grid; grid-template-columns: repeat(3, 1fr);
    background: var(--dark-bg); color: var(--dark-ink);
  }
  .dp-occ-item { padding: 28px 24px; border-right: 1px solid var(--hairline-dark); }
  .dp-occ-item:last-child { border-right: none; }
  .dp-occ-item strong { display: block; font-size: 19px; color: var(--accent); letter-spacing: 1px; margin-bottom: 6px; }
  .dp-occ-item span { font-size: 16px; color: rgba(245,239,228,0.8); line-height: 1.5; }

  /* 05 VISUAL DIMENSION RULER BLUEPRINT + SWISS SPEC WALL */
  .dp-dim { background: var(--paper-bg); padding: 68px 0 64px; }
  .dp-dim-head { padding: 0 48px 30px; display: flex; justify-content: space-between; align-items: baseline; }
  .dp-ruler-stage {
    position: relative; width: 750px; height: 560px; background: var(--tint-bg);
    border-top: 1px solid var(--hairline); border-bottom: 1px solid var(--hairline);
  }
  .dp-ruler-top {
    position: absolute; top: 34px; left: 170px; right: 170px;
    display: flex; align-items: center; gap: 10px; z-index: 3;
  }
  .dp-ruler-line-h { flex: 1; height: 1.5px; background: #18181B; position: relative; }
  .dp-ruler-line-h::before, .dp-ruler-line-h::after {
    content: ""; position: absolute; top: -5px; width: 1.5px; height: 11px; background: #18181B;
  }
  .dp-ruler-line-h::before { left: 0; }
  .dp-ruler-line-h::after { right: 0; }
  .dp-ruler-pill {
    background: rgba(24,24,27,0.88); color: #FAF6EE; padding: 6px 16px;
    font-size: 16px; font-weight: 600; letter-spacing: 1px; white-space: nowrap;
  }
  .dp-ruler-side {
    position: absolute; top: 96px; bottom: 84px; right: 16px;
    display: flex; flex-direction: column; align-items: center; gap: 8px; z-index: 3;
  }
  .dp-ruler-side .dp-ruler-pill {
    max-width: 144px; white-space: normal; text-align: center;
    font-size: 15px; line-height: 1.35; padding: 6px 12px;
  }
  .dp-ruler-line-v { flex: 1; width: 1.5px; background: #18181B; position: relative; }
  .dp-ruler-line-v::before, .dp-ruler-line-v::after {
    content: ""; position: absolute; left: -5px; height: 1.5px; width: 11px; background: #18181B;
  }
  .dp-ruler-line-v::before { top: 0; }
  .dp-ruler-line-v::after { bottom: 0; }
  .dp-ruler-note { padding: 14px 48px 0; font-size: 15px; color: var(--muted); }
  .dp-spec-grid {
    margin: 34px 48px 0; border-top: 1.5px solid var(--ink);
    display: grid; grid-template-columns: 1fr 1fr;
  }
  .dp-spec-cell {
    padding: 20px 18px 20px 0; border-bottom: 1px solid var(--hairline);
  }
  .dp-spec-cell:nth-child(2n) { padding-left: 24px; padding-right: 0; border-left: 1px solid var(--hairline); }
  .dp-spec-cell small { display: block; font-size: 14px; letter-spacing: 2px; color: var(--muted); margin-bottom: 6px; }
  .dp-spec-cell strong { font-size: 20px; font-weight: 600; color: var(--ink); line-height: 1.45; }
  .dp-care-strip {
    margin: 28px 48px 0; padding: 18px 22px; background: var(--tint-bg);
    border-left: 3px solid var(--accent); font-size: 16px; color: var(--muted); line-height: 1.65;
  }

  /* 06 FULL-BLEED GIFT RITUAL + UNOBSTRUCTED PHOTO + BRAND SEAL ASSURANCE */
  .dp-gift { background: var(--dark-bg); color: #FAF6EE; }
  .dp-gift-photo { position: relative; width: 750px; height: 540px; overflow: hidden; }
  .dp-gift-photo::after {
    content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 110px;
    background: linear-gradient(180deg, rgba(28,25,23,0) 0%, var(--dark-bg) 100%);
    pointer-events: none;
  }
  .dp-gift-body { padding: 28px 48px 56px; background: var(--dark-bg); position: relative; z-index: 2; }
  .dp-gift-title { font-size: 40px; font-weight: 700; letter-spacing: 4px; margin-top: 8px; }
  .dp-gift-sub { font-size: 19px; color: rgba(250,246,238,0.82); margin-top: 10px; line-height: 1.6; max-width: 620px; }
  .dp-trust-row {
    margin-top: 32px; display: grid; grid-template-columns: repeat(3, 1fr);
    border-top: 1px solid rgba(250,246,238,0.28); border-bottom: 1px solid rgba(250,246,238,0.28);
  }
  .dp-trust-cell { padding: 22px 14px; text-align: center; border-right: 1px solid rgba(250,246,238,0.2); }
  .dp-trust-cell:last-child { border-right: none; }
  .dp-trust-cell strong { display: block; font-size: 21px; color: var(--accent); letter-spacing: 2px; margin-bottom: 6px; }
  .dp-trust-cell span { font-size: 15px; color: rgba(250,246,238,0.8); }
  .dp-colophon {
    margin-top: 28px; display: flex; justify-content: space-between; align-items: center;
    font-size: 15px; letter-spacing: 4px; color: rgba(250,246,238,0.68);
  }
  .dp-seal-mini {
    border: 1.5px solid var(--seal); color: var(--seal); background: rgba(158,62,47,0.12);
    padding: 4px 10px; font-size: 16px; font-weight: 700; letter-spacing: 3px;
  }
`;
}

export function renderDetailSectionBlocks(
  brief: ProductAnalysisBrief,
  copy: StructuredPosterCopy,
  theme: BrandPosterTheme,
): DetailPageSectionBlock[] {
  const sections: DetailPageSectionBlock[] = [
    {
      id: 'kv_banner',
      order: 1,
      titleZh: '01 首屏视觉封面',
      subtitleZh: '满幅 KV 大片 · 3 秒定调品牌溢价',
      slotKey: 'PHOTO_HERO',
      status: 'done',
      html: `<section class="dp-sec dp-hero" data-module="kv_banner" data-title="01 首屏视觉封面">
  <img class="dp-img" src="{{PHOTO_HERO}}" alt="${escHtml(brief.productName)}" />
  <div class="dp-hero-top">
    <div class="dp-masthead">${escHtml(copy.heroEyebrow)}</div>
    <div class="serif v-rl dp-hero-vert">${escHtml(copy.heroVerticalPoetry)}</div>
  </div>
  <div class="dp-hero-bottom">
    <div class="dp-hero-tags">
      ${copy.heroTags.slice(0, 3).map((t) => `<span class="dp-hero-tag">${escHtml(t)}</span>`).join('')}
    </div>
    <h1 class="serif dp-hero-title">${escHtml(copy.heroHeadline)}</h1>
    <div class="dp-hero-rule"></div>
    <div class="dp-hero-foot">
      <p class="dp-hero-sub">${escHtml(copy.heroSubhead)}</p>
      <div class="dp-price-stamp">
        <small>OFFICIAL PRICE</small>
        <strong class="serif">${escHtml(copy.priceDisplay)}</strong>
      </div>
    </div>
  </div>
</section>`,
    },
    {
      id: 'brand_manifesto',
      order: 2,
      titleZh: '02 撞色卖点主张',
      subtitleZh: '深色情绪撞色 · 三大核心下单理由',
      status: 'done',
      html: `<section class="dp-sec dp-manifesto" data-module="brand_manifesto" data-title="02 撞色卖点主张">
  <div class="serif dp-watermark">${escHtml(copy.manifestoWatermarkEn)}</div>
  <div class="dp-man-top">
    <div>
      <div class="dp-kicker">WHY THIS PIECE / 核心主张</div>
      <h2 class="serif dp-man-title">${escHtml(copy.manifestoTitle)}</h2>
      <p class="dp-man-quote">${escHtml(copy.manifestoQuote)}</p>
    </div>
    <div class="serif dp-seal-box">${escHtml(copy.sealChars)}</div>
  </div>
  <div class="dp-val-list">
    ${copy.sellingPoints
      .slice(0, 3)
      .map(
        (sp, i) => `<div class="dp-val-row">
      <div class="serif dp-val-num">0${i + 1}</div>
      <div>
        <div class="dp-val-meta">
          <h3>${escHtml(sp.title)}</h3>
          <span class="dp-val-badge">${escHtml(sp.metric)}</span>
        </div>
        <p>${escHtml(sp.desc)}</p>
      </div>
    </div>`,
      )
      .join('\n    ')}
  </div>
</section>`,
    },
    {
      id: 'craft_callout',
      order: 3,
      titleZh: '03 工艺解剖标注',
      subtitleZh: '120mm 微距 + 引线圆点实景标注',
      slotKey: 'PHOTO_MACRO',
      status: 'done',
      html: `<section class="dp-sec dp-craft" data-module="craft_callout" data-title="03 工艺解剖标注">
  <div class="dp-craft-head">
    <div>
      <div class="dp-kicker">${escHtml(copy.craftEyebrow)}</div>
      <h2 class="serif dp-h2">${escHtml(copy.craftTitle)}</h2>
      <p class="dp-lead">${escHtml(copy.craftLead)}</p>
    </div>
  </div>
  <div class="dp-macro-stage">
    <img class="dp-img" src="{{PHOTO_MACRO}}" alt="${escHtml(brief.productName)} 工艺微距" />
    ${copy.calloutPins
      .slice(0, 3)
      .map((pin) => {
        const isRight = pin.align === 'right';
        const posStyle = isRight
          ? `top:${Math.min(82, Math.max(18, pin.yPct))}%;right:28px;flex-direction:row-reverse;`
          : `top:${Math.min(82, Math.max(18, pin.yPct))}%;left:28px;`;
        return `<div class="dp-pin" style="${posStyle}">
      <div class="dp-pin-card">
        <strong>${escHtml(pin.label)}</strong>
        <span>${escHtml(pin.sub)}</span>
      </div>
      <div class="dp-pin-line"></div>
      <div class="dp-pin-dot"></div>
    </div>`;
      })
      .join('\n    ')}
  </div>
  <div class="dp-craft-strip">
    ${copy.craftMetrics
      .slice(0, 2)
      .map(
        (m) => `<div class="dp-craft-cell">
      <small>${escHtml(m.label)}</small>
      <strong>${escHtml(m.value)}</strong>
    </div>`,
      )
      .join('\n    ')}
  </div>
</section>`,
    },
    {
      id: 'lookbook_scene',
      order: 4,
      titleZh: '04 杂志穿搭场景',
      subtitleZh: '锁实拍比例 · 不对称场景氛围拼版',
      slotKey: 'PHOTO_WEARING',
      status: 'done',
      html: `<section class="dp-sec dp-lookbook" data-module="lookbook_scene" data-title="04 杂志穿搭场景">
  <div class="dp-dim-head">
    <div>
      <div class="dp-kicker">LOOKBOOK / 实拍佩戴氛围</div>
      <h2 class="serif dp-h2">${escHtml(copy.lookbookTitle)}</h2>
    </div>
  </div>
  <div class="dp-look-grid">
    <div class="dp-look-photo">
      <img class="dp-img" src="{{PHOTO_WEARING}}" alt="${escHtml(brief.productName)} 上身场景" />
    </div>
    <div class="dp-look-aside">
      <div class="serif v-rl dp-look-vert">${escHtml(copy.lookbookVerticalLine)}</div>
      <p class="dp-look-note">${escHtml(copy.lookbookStory)}</p>
    </div>
  </div>
  <div class="dp-occ-bar">
    ${copy.occasions
      .slice(0, 3)
      .map(
        (o) => `<div class="dp-occ-item">
      <strong>${escHtml(o.tag)}</strong>
      <span>${escHtml(o.tip)}</span>
    </div>`,
      )
      .join('\n    ')}
  </div>
</section>`,
    },
    {
      id: 'dimension_spec',
      order: 5,
      titleZh: '05 尺寸标尺规格',
      subtitleZh: '工程双箭头实测标尺 + 极简参数墙',
      slotKey: 'PHOTO_SPEC',
      status: 'done',
      html: `<section class="dp-sec dp-dim" data-module="dimension_spec" data-title="05 尺寸标尺规格">
  <div class="dp-dim-head">
    <div>
      <div class="dp-kicker">DIMENSIONS &amp; SPECS / 实测尺寸参数</div>
      <h2 class="serif dp-h2">${escHtml(copy.dimensionTitle)}</h2>
    </div>
  </div>
  <div class="dp-ruler-stage">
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
  <p class="dp-ruler-note">※ ${escHtml(copy.rulerNote)}</p>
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
      titleZh: '06 礼盒印章保障',
      subtitleZh: '满幅开箱仪式感 · 三重售后背书',
      slotKey: 'PHOTO_GIFT',
      status: 'done',
      html: `<section class="dp-sec dp-gift" data-module="gift_assurance" data-title="06 礼盒印章保障">
  <div class="dp-gift-photo">
    <img class="dp-img" src="{{PHOTO_GIFT}}" alt="${escHtml(brief.productName)} 礼盒包装" />
  </div>
  <div class="dp-gift-body">
    <div class="dp-kicker" style="color:var(--accent);">UNBOXING &amp; GUARANTEE / 开箱礼遇</div>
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
      <span class="serif">${escHtml(theme.brandName)} · ${escHtml(theme.tagline)}</span>
      <span class="serif dp-seal-mini">${escHtml(copy.sealChars)}</span>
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
): string {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=750, initial-scale=1.0" />
<title>${escHtml(title)} · 品牌详情页</title>
<style>${globalCss}</style>
</head>
<body>
${sections.map((s) => s.html).join('\n')}
</body>
</html>`;
}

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
  const agentModel = params.agentModel || 'gem-4-neon';
  const theme = resolveBrandPosterTheme(brief);
  const lightingSpec =
    STUDIO_LIGHTING_PRESETS[lightingPreset] ?? STUDIO_LIGHTING_PRESETS.natural_raking;
  const globalCss = buildDetailPosterGlobalCss(theme);

  const log = (text: string) =>
    emitter.send('log', { time: new Date().toLocaleTimeString('zh-CN', { hour12: false }), text });

  emitter.send('stage', {
    stage: 'plan',
    label: `① 正在按「${theme.brandName}」品牌 DNA 企划 6 屏满幅海报结构...`,
    progress: 12,
  });
  log(
    `渠道模式：${channel === 'douyin_xhs' ? '抖音/小红书前三屏视觉暴击' : '淘宝/天猫深度品牌叙事'} · 光影「${lightingSpec.labelZh}」`,
  );

  const photos = buildDetailPhotoSlots(brief);
  const modules = DEFAULT_MODULES;
  const skeletonSections: DetailPageSectionBlock[] = modules.map((m, idx) => ({
    id: m.id,
    order: idx + 1,
    titleZh: m.titleZh,
    subtitleZh: m.subtitleZh,
    slotKey:
      m.id === 'kv_banner'
        ? 'PHOTO_HERO'
        : m.id === 'craft_callout'
          ? 'PHOTO_MACRO'
          : m.id === 'lookbook_scene'
            ? 'PHOTO_WEARING'
            : m.id === 'dimension_spec'
              ? 'PHOTO_SPEC'
              : m.id === 'gift_assurance'
                ? 'PHOTO_GIFT'
                : undefined,
    html: '',
    status: 'pending',
  }));

  emitter.send('plan_ready', {
    modules,
    photos,
    sections: skeletonSections,
    globalCss,
    lightingPreset,
    channel,
  });

  // Check if merchant supplied real extra assets (SIZE_CHART -> PHOTO_SPEC, DETAIL_CERT -> PHOTO_MACRO, GIFT_BOX -> PHOTO_GIFT)
  const assetBySlot: Partial<Record<DetailPagePhotoSlot['slotKey'], string>> = {};
  for (const a of extraAssets) {
    if (!a.imageUrl) continue;
    if (a.slotKey === 'SIZE_CHART') assetBySlot.PHOTO_SPEC = a.imageUrl;
    if (a.slotKey === 'DETAIL_CERT') assetBySlot.PHOTO_MACRO = a.imageUrl;
    if (a.slotKey === 'GIFT_BOX') assetBySlot.PHOTO_GIFT = a.imageUrl;
  }

  let totalCostCny = 0;

  // STAGE 2A: Run structured 4A e-commerce copy & callout JSON planner IN PARALLEL with photo preparation (~10-15s!)
  const copyPromise = (async (): Promise<StructuredPosterCopy> => {
    const fallback = buildFallbackPosterCopy(brief, intakeFields, channel);
    if (!kabudaClient.isConfigured()) return fallback;
    try {
      log(`Agent (${agentModel}) 正在撰写真实转化文案、微距引线标注点与尺寸标尺数据...`);
      const intakeSummary = intakeFields.map((f) => `- ${f.labelZh}: ${f.value}`).join('\n');
      const messages = [
        {
          role: 'system' as const,
          content: `You are a Chief E-Commerce Creative Director for luxury Chinese Taobao/Tmall/Douyin storefronts (观夏 To Summer / Songmont / HEFANG aesthetic).
Given the product brief, locked Brand DNA, and merchant's REAL reverse-collected measurements, output ONLY valid JSON matching this exact structure (concise, punchy, commercial poster copy — NEVER verbose blog/article paragraphs!):
{
  "heroEyebrow": "品牌英文或短前缀 · 品类（16字内）",
  "heroVerticalPoetry": "6-10字竖排杂志诗意短句，如 器物有灵 · 颈间宋韵",
  "heroHeadline": "6-10字极具视觉张力的封面大标题",
  "heroSubhead": "18-28字精准核心利益点副标题",
  "heroTags": ["4-7字卖点签1", "卖点签2", "卖点签3"],
  "priceDisplay": "如 ¥368",
  "manifestoWatermarkEn": "2-3个大写英文装饰词，如 ORIENTAL LACQUER",
  "manifestoTitle": "8-14字撞色屏主主张标题",
  "manifestoQuote": "26-44字高溢价情绪价值金句",
  "sellingPoints": [
    { "title": "6-10字卖点标题", "metric": "英文或数字短签如 CRAFT 01", "desc": "18-32字直击下单理由的短句" },
    { "title": "...", "metric": "...", "desc": "..." },
    { "title": "...", "metric": "...", "desc": "..." }
  ],
  "craftEyebrow": "MACRO ANATOMY / 工艺解剖",
  "craftTitle": "8-14字工艺大标题",
  "craftLead": "16-28字工艺导语",
  "calloutPins": [
    { "label": "5-9字图上标注点1", "sub": "6-12字质感短注", "xPct": 30, "yPct": 32, "align": "left" },
    { "label": "5-9字图上标注点2", "sub": "6-12字质感短注", "xPct": 70, "yPct": 52, "align": "right" },
    { "label": "5-9字图上标注点3", "sub": "6-12字质感短注", "xPct": 32, "yPct": 74, "align": "left" }
  ],
  "craftMetrics": [
    { "label": "材质工艺", "value": "12-22字精炼材质总结" },
    { "label": "规格参考", "value": "12-22字精炼尺寸重量总结" }
  ],
  "lookbookTitle": "8-12字场景穿搭主标题",
  "lookbookVerticalLine": "6-10字竖排氛围短句",
  "lookbookStory": "28-46字真实穿搭/使用体验描述，消除尺码与搭配顾虑",
  "occasions": [
    { "tag": "01 日常通勤", "tip": "10-16字搭配建议" },
    { "tag": "02 雅集/约会", "tip": "10-16字搭配建议" },
    { "tag": "03 礼宴/送礼", "tip": "10-16字搭配建议" }
  ],
  "dimensionTitle": "实测尺寸与商品参数",
  "rulerTopLabel": "来自商家实测的主尺寸短标，如 主珠约 18mm",
  "rulerSideLabel": "来自商家实测的长度/重量短标，如 链长约 68cm",
  "rulerNote": "手工测量细微误差说明（24字内）",
  "specRows": [
    { "label": "参数名", "value": "参数值" }
  ],
  "careNote": "30-46字专业保养或使用贴士",
  "giftHeadline": "8-12字礼盒开箱标题",
  "giftSubhead": "20-34字送礼与开箱体验副标",
  "trustStamps": [
    { "title": "4字保障1", "sub": "8-12字说明" },
    { "title": "4字保障2", "sub": "8-12字说明" },
    { "title": "4字保障3", "sub": "8-12字说明" }
  ],
  "sealChars": "2字东方印章落款，如 雅韵 / 甄选"
}`,
        },
        {
          role: 'user' as const,
          content: `品牌 DNA：「${theme.brandName}」（调性：${theme.copyTone}）
目标渠道：${channel === 'douyin_xhs' ? '抖音/小红书（前三屏直击卖点、短平快、高情绪冲击）' : '淘宝/天猫（深度美学叙事 + 工艺信任 + 实测转化）'}
商品名称：${brief.productName}（行业：${brief.industryLabel || brief.category}）
核心材质：${brief.metalLabel}
细节特征：${brief.gemstoneSummary}
建议价：${brief.suggestedPrice || '¥368'}
商家反向提供的真实参数（必须如实写入 specRows 与尺寸标尺！）：
${intakeSummary}
${params.userInstruction?.trim() ? `商家额外要求：${params.userInstruction.trim()}` : ''}

只输出纯 JSON。`,
        },
      ];

      let res;
      try {
        res = await kabudaClient.chatCompletion({
          model: agentModel,
          maxTokens: 5200,
          temperature: 0.35,
          timeoutMs: 42_000,
          messages,
        });
      } catch (primaryErr) {
        if (agentModel !== 'gem-3.8-flash') {
          log(`主模型响应偏慢，自动切高速线路 (gem-3.8-flash) 继续企划文案...`);
          res = await kabudaClient.chatCompletion({
            model: 'gem-3.8-flash',
            maxTokens: 4200,
            temperature: 0.35,
            timeoutMs: 25_000,
            messages,
          });
        } else {
          throw primaryErr;
        }
      }
      totalCostCny += res.costCny;
      const parsed = JSON.parse(stripJsonFences(res.text)) as Partial<StructuredPosterCopy>;
      log(`转化文案与标注坐标企划完成（${res.latencySec}s）`);
      return {
        ...fallback,
        ...parsed,
        heroTags: Array.isArray(parsed.heroTags) && parsed.heroTags.length ? parsed.heroTags : fallback.heroTags,
        sellingPoints:
          Array.isArray(parsed.sellingPoints) && parsed.sellingPoints.length
            ? parsed.sellingPoints
            : fallback.sellingPoints,
        calloutPins:
          Array.isArray(parsed.calloutPins) && parsed.calloutPins.length
            ? parsed.calloutPins
            : fallback.calloutPins,
        craftMetrics:
          Array.isArray(parsed.craftMetrics) && parsed.craftMetrics.length
            ? parsed.craftMetrics
            : fallback.craftMetrics,
        occasions:
          Array.isArray(parsed.occasions) && parsed.occasions.length ? parsed.occasions : fallback.occasions,
        specRows:
          Array.isArray(parsed.specRows) && parsed.specRows.length ? parsed.specRows : fallback.specRows,
        trustStamps:
          Array.isArray(parsed.trustStamps) && parsed.trustStamps.length
            ? parsed.trustStamps
            : fallback.trustStamps,
      };
    } catch (err) {
      log(`文案企划快速切入内置品牌模板：${err instanceof Error ? err.message : String(err)}`);
      return fallback;
    }
  })();

  // STAGE 2B: Shoot or reuse the 5 commercial studio photos concurrently
  emitter.send('stage', {
    stage: 'photos',
    label: `② 正在按「${lightingSpec.labelZh}」筹备 5 张影棚商业底图并同步搭建海报...`,
    progress: 26,
  });

  const rawProductRefs = (
    brief.referenceImageUrls && brief.referenceImageUrls.length > 0
      ? brief.referenceImageUrls
      : [brief.sourceImageUrl || brief.productCutoutUrl]
  )
    .filter((u): u is string => Boolean(u && !u.trim().startsWith('data:image/svg+xml')))
    .slice(0, 5);

  const needAnyShoot = photos.some(
    (s) => !assetBySlot[s.slotKey] && !params.reusedPhotos?.[s.slotKey],
  );
  const uploadedRefs =
    needAnyShoot && rawProductRefs.length > 0 && kabudaClient.isConfigured()
      ? await Promise.all(
          rawProductRefs.map((u, idx) => kabudaClient.uploadMedia(u, `detail_ref_${idx}.jpg`)),
        )
      : [];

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
        let slotRefs = uploadedRefs;
        if (slot.slotKey === 'PHOTO_WEARING' && wearingIdx !== null) {
          slotRefs = [
            uploadedRefs[wearingIdx]!,
            ...uploadedRefs.filter((_, i) => i !== wearingIdx).slice(0, 2),
          ];
        }
        const photoRes = await kabudaClient.generateCommercialPhoto({
          model: imageModel,
          prompt: slot.promptEn,
          resolution: '2K',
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
          progress: 26 + Math.round((completedPhotos / photos.length) * 38),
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

  // STAGE 3: Live Visual Assembly — emit each of the 6 full-bleed poster modules sequentially so the user WATCHES the detail page build itself!
  const posterCopy = await copyPromise;
  const builtSections = renderDetailSectionBlocks(brief, posterCopy, theme);

  emitter.send('stage', {
    stage: 'html',
    label: '③ 正在按品牌 DNA 逐屏精装 6 大满幅商业海报...',
    progress: 70,
  });

  for (let i = 0; i < builtSections.length; i += 1) {
    const sec = builtSections[i]!;
    emitter.send('section_building', {
      sectionId: sec.id,
      titleZh: sec.titleZh,
      order: sec.order,
    });
    log(`正在精装拼接：${sec.titleZh}...`);
    await new Promise((r) => setTimeout(r, 420));
    emitter.send('section_ready', {
      section: sec,
      progress: 72 + Math.round(((i + 1) / builtSections.length) * 26),
    });
  }

  const finalHtml = composeFullDetailHtml(brief.productName, globalCss, builtSections);
  const totalLatencySec = Number(((performance.now() - t0) / 1000).toFixed(2));
  const roundedCost = Number(totalCostCny.toFixed(4));
  console.log(
    `[detailPageEngine] assembled 6 poster sections in ${totalLatencySec}s | channel=${channel} | cost=¥${roundedCost}`,
  );

  emitter.send('stage', {
    stage: 'done',
    label: `全部 6 屏商业详情页搭建完成（${totalLatencySec}s · 点击任意一屏即可让 Agent 定点修改）`,
    progress: 100,
  });
  emitter.send('done', {
    html: finalHtml,
    globalCss,
    sections: builtSections,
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
    const messages = [
      {
        role: 'system' as const,
        content: `You are a Principal 4A E-Commerce Visual Designer editing ONLY ONE single \`<section>\` module of a 750px luxury mobile detail page.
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
        messages,
      });
    } catch (primaryErr) {
      if (agentModel !== 'gem-3.8-flash') {
        completion = await kabudaClient.chatCompletion({
          model: 'gem-3.8-flash',
          maxTokens: 4000,
          temperature: 0.25,
          timeoutMs: 25_000,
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
        nextSectionHtml = stripHtmlFences(parsed.sectionHtml);
      }
      if (parsed.replyZh?.trim()) {
        replyZh = updatedPhoto
          ? `${parsed.replyZh.trim()}，同时已同步重拍该屏影棚底图！`
          : parsed.replyZh.trim();
      }
    } catch {
      const raw = stripHtmlFences(completion.text);
      if (raw.includes('<section')) nextSectionHtml = raw;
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
    messages: [
      {
        role: 'system',
        content: `You are an expert 4A e-commerce HTML/CSS detail page designer.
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
  },
): Promise<{ imageUrl: string; costCny: number; latencySec: number; model: string }> {
  const rawRefs = (
    params.brief.referenceImageUrls && params.brief.referenceImageUrls.length > 0
      ? params.brief.referenceImageUrls
      : [params.brief.sourceImageUrl || params.brief.productCutoutUrl]
  )
    .filter((u): u is string => Boolean(u && !u.trim().startsWith('data:image/svg+xml')))
    .slice(0, 5);

  const wearingIdx =
    params.slot.slotKey === 'PHOTO_WEARING' &&
    typeof params.brief.wearingReferenceIndex === 'number' &&
    params.brief.wearingReferenceIndex >= 0 &&
    params.brief.wearingReferenceIndex < rawRefs.length
      ? params.brief.wearingReferenceIndex
      : null;

  const orderedRefs =
    wearingIdx !== null
      ? [rawRefs[wearingIdx]!, ...rawRefs.filter((_, i) => i !== wearingIdx).slice(0, 2)]
      : rawRefs;

  const prompt = params.userInstruction?.trim()
    ? `${params.slot.promptEn}\nHIGH-PRIORITY USER ADJUSTMENT: ${params.userInstruction.trim()}`
    : `${params.slot.promptEn}\nCreate a fresher, even more refined commercial angle with heightened optical depth and specular realism.`;

  return kabudaClient.generateCommercialPhoto({
    model: params.model || 'banana-3',
    prompt,
    resolution: '2K',
    aspectRatio: params.slot.aspectRatio,
    refImageDataUrls: orderedRefs.length > 0 ? orderedRefs : undefined,
    lightingPreset: params.lightingPreset,
  });
}

export function hydrateDetailHtmlWithPhotos(
  html: string,
  photos: Array<{ slotKey: string; imageUrl?: string }>,
): string {
  let out = html;
  for (const p of photos) {
    if (p.imageUrl) {
      out = out.split(`{{${p.slotKey}}}`).join(p.imageUrl);
    }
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
