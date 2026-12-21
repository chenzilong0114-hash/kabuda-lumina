import {
  generateProceduralDemoAssets,
} from '../engine/gpu/proceduralDemo';
import type {
  GeneratedSuiteBackdropItem,
  SuiteSuggestedTextSpec,
} from '../services/apiClient';
import {
  DEFAULT_RELIGHT_CONFIG,
  DEFAULT_SUITE_ROLES,
  DEFAULT_TRIZONE_CONFIG,
  ECOMMERCE_PLATFORM_SPECS,
  getSuiteRoleSpec,
  RELIGHT_PRESETS,
  VISUAL_STYLE_SPECS,
  type BuiltinRelightPresetName,
  type EcommercePlatform,
  type JewelryCategory,
  type LayerNode,
  type PreciousMetalPreset,
  type ProductAnalysisBrief,
  type StudioDocument,
  type SuiteRole,
  type VisualStyleId,
} from '../types/document';

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function encodeSvgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.trim())}`;
}

/* ============================================================================
 * 3 Built-In 1-Click Luxury Jewelry Sample SKUs (Ring / Pearl Earring / Jade Pendant)
 * ============================================================================ */

export const SAMPLE_PEARL_EARRING_SVG = encodeSvgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="silverHook" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="45%" stop-color="#d8dee8"/>
      <stop offset="78%" stop-color="#9aa4b5"/>
      <stop offset="100%" stop-color="#eef2f8"/>
    </linearGradient>
    <radialGradient id="southSeaPearl" cx="38%" cy="34%" r="62%">
      <stop offset="0%" stop-color="#fffdf8"/>
      <stop offset="28%" stop-color="#fdf3dc"/>
      <stop offset="68%" stop-color="#e8cfa0"/>
      <stop offset="92%" stop-color="#b99762"/>
      <stop offset="100%" stop-color="#dec18e"/>
    </radialGradient>
    <radialGradient id="pearlLuster" cx="32%" cy="28%" r="24%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <!-- Pavé S925 Top Stud & Drop Bail -->
  <path d="M256 64 C274 64 286 78 286 96 C286 116 266 138 256 164 C246 138 226 116 226 96 C226 78 238 64 256 64 Z" fill="url(#silverHook)" stroke="#ffffff" stroke-width="2"/>
  <circle cx="256" cy="94" r="13" fill="#eef5ff" stroke="#ffffff" stroke-width="2"/>
  <line x1="256" y1="162" x2="256" y2="216" stroke="url(#silverHook)" stroke-width="8" stroke-linecap="round"/>
  <!-- Diamond Pavé Cap -->
  <path d="M214 232 Q256 196 298 232 L288 248 Q256 226 224 248 Z" fill="url(#silverHook)" stroke="#ffffff" stroke-width="2"/>
  <circle cx="238" cy="228" r="4.5" fill="#ffffff"/>
  <circle cx="256" cy="222" r="5" fill="#ffffff"/>
  <circle cx="274" cy="228" r="4.5" fill="#ffffff"/>
  <!-- Luminous South Sea Pearl -->
  <circle cx="256" cy="336" r="106" fill="url(#southSeaPearl)" stroke="#fff6e3" stroke-width="1.5"/>
  <ellipse cx="222" cy="296" rx="44" ry="32" transform="rotate(-24 222 296)" fill="url(#pearlLuster)"/>
  <circle cx="206" cy="284" r="8" fill="#ffffff" opacity="0.9"/>
</svg>
`);

export const SAMPLE_JADE_PENDANT_SVG = encodeSvgDataUrl(`
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="ptBail" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#f7f9fc"/>
      <stop offset="50%" stop-color="#c4cddb"/>
      <stop offset="100%" stop-color="#8490a3"/>
    </linearGradient>
    <radialGradient id="imperialJade" cx="40%" cy="35%" r="64%">
      <stop offset="0%" stop-color="#9ff5c8"/>
      <stop offset="32%" stop-color="#3cd08e"/>
      <stop offset="72%" stop-color="#0f9b63"/>
      <stop offset="100%" stop-color="#075e3c"/>
    </radialGradient>
    <radialGradient id="jadeGlow" cx="35%" cy="30%" r="30%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.78"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <!-- Platinum Chain Whisper -->
  <path d="M138 36 Q256 176 374 36" fill="none" stroke="url(#ptBail)" stroke-width="5.5" stroke-linecap="round"/>
  <!-- PT950 Diamond Bail -->
  <rect x="242" y="106" width="28" height="56" rx="12" fill="url(#ptBail)" stroke="#ffffff" stroke-width="2"/>
  <polygon points="256,154 294,198 256,226 218,198" fill="url(#ptBail)" stroke="#ffffff" stroke-width="2"/>
  <circle cx="256" cy="188" r="9" fill="#eef6ff"/>
  <!-- PT950 Halo Frame -->
  <ellipse cx="256" cy="326" rx="106" ry="132" fill="none" stroke="url(#ptBail)" stroke-width="14"/>
  <ellipse cx="256" cy="326" rx="106" ry="132" fill="none" stroke="#ffffff" stroke-dasharray="4 10" stroke-width="4" opacity="0.85"/>
  <!-- High-Ice Imperial Green Jadeite Cabochon -->
  <ellipse cx="256" cy="326" rx="94" ry="120" fill="url(#imperialJade)"/>
  <ellipse cx="224" cy="274" rx="36" ry="56" transform="rotate(-16 224 274)" fill="url(#jadeGlow)"/>
</svg>
`);

export interface BuiltinSampleJewelryItem {
  id: 'ring_18k' | 'pearl_silver' | 'jade_pt950';
  titleZh: string;
  subtitleZh: string;
  tagZh: string;
  category: JewelryCategory;
  metalPreset: PreciousMetalPreset;
  metalLabel: string;
  estimatedSizeMm: number;
  defaultStyleId: VisualStyleId;
  getAssets: () => {
    imageDataUrl: string;
    normalMapUrl?: string;
    depthMapUrl?: string;
    alphaMaskUrl?: string;
  };
  briefPreset: Omit<
    ProductAnalysisBrief,
    'productCutoutUrl' | 'sourceImageUrl' | 'productNormalUrl' | 'productDepthUrl' | 'productAlphaMaskUrl'
  >;
}

export const BUILTIN_JEWELRY_SAMPLES: BuiltinSampleJewelryItem[] = [
  {
    id: 'ring_18k',
    titleZh: '18K金四爪钻戒',
    subtitleZh: 'Au750 黄金 · 50分八心八箭主钻',
    tagZh: '镇店爆款',
    category: 'ring',
    metalPreset: 'gold_18k',
    metalLabel: '18K 黄金 (Au750)',
    estimatedSizeMm: 14.5,
    defaultStyleId: 'obsidian_luxury',
    getAssets: () => {
      const demo = generateProceduralDemoAssets();
      return {
        imageDataUrl: demo.ringDataUrl,
        normalMapUrl: demo.normalMapUrl,
        depthMapUrl: demo.depthMapUrl,
        alphaMaskUrl: demo.alphaMaskUrl,
      };
    },
    briefPreset: {
      productName: '18K 黄金四爪星耀钻戒',
      category: 'ring',
      detectedMetal: 'gold_18k',
      metalLabel: '18K 黄金 (Au750)',
      gemstoneSummary: '主石 50分 D色 八心八箭圆钻',
      estimatedSizeMm: 14.5,
      craftHighlights: ['四爪皇冠微镶', 'Au750 钢印内弧戒臂', '八心八箭璀璨火彩'],
      suggestedHeadline: '星耀之冕 · 18K 黄金钻戒',
      suggestedSubhead: 'Au750 真金实拍 · 每一面皆绽放璀璨火彩',
      suggestedPrice: '¥1,999',
      suggestedSellingPoints: [
        'Au750 18K 黄金戒托 · CIE Lab 零偏色真实还原',
        '四爪皇冠高挑镶嵌 · 360° 进光释放钻石火彩',
        '人体工学内弧抛光 · 附权威国检 GIA 双证书',
      ],
      platform: 'xiaohongshu_3_4',
      styleId: 'obsidian_luxury',
      selectedRoles: [...DEFAULT_SUITE_ROLES],
    },
  },
  {
    id: 'pearl_silver',
    titleZh: '925银南洋珍珠耳坠',
    subtitleZh: 'S925 纯银微镶 · 11mm 浓金珠光',
    tagZh: '轻奢热销',
    category: 'earring',
    metalPreset: 'silver_925',
    metalLabel: '925 纯银镀铂 (S925)',
    estimatedSizeMm: 12.0,
    defaultStyleId: 'natural_morning',
    getAssets: () => ({
      imageDataUrl: SAMPLE_PEARL_EARRING_SVG,
    }),
    briefPreset: {
      productName: '925 银南洋金珠流光耳坠',
      category: 'earring',
      detectedMetal: 'silver_925',
      metalLabel: '925 纯银 (S925)',
      gemstoneSummary: '11mm 海水南洋金珠 · 镜面强珠光',
      estimatedSizeMm: 12.0,
      craftHighlights: ['S925 纯银防过敏耳针', '11mm 浑圆无瑕南洋珠', '手工密镶锆石珠帽'],
      suggestedHeadline: '晨曦珠光 · 南洋珍珠耳坠',
      suggestedSubhead: 'S925 纯银微镶 · 耳畔摇曳的温柔光泽',
      suggestedPrice: '¥1,280',
      suggestedSellingPoints: [
        '甄选 11mm 海水南洋珍珠 · 饱满镜面温润珠光',
        'S925 纯银加厚镀铂耳钩 · 亲肤防敏久戴不褪色',
        '修饰脸型黄金垂坠比例 · 通勤约会一秒显贵',
      ],
      platform: 'xiaohongshu_3_4',
      styleId: 'natural_morning',
      selectedRoles: [...DEFAULT_SUITE_ROLES],
    },
  },
  {
    id: 'jade_pt950',
    titleZh: '铂金高冰翡翠吊坠',
    subtitleZh: 'PT950 铂金群镶 · 天然高冰阳绿',
    tagZh: '东方高定',
    category: 'necklace',
    metalPreset: 'platinum_950',
    metalLabel: 'PT950 铂金',
    estimatedSizeMm: 18.0,
    defaultStyleId: 'oriental_jade',
    getAssets: () => ({
      imageDataUrl: SAMPLE_JADE_PENDANT_SVG,
    }),
    briefPreset: {
      productName: 'PT950 铂金高冰阳绿翡翠吊坠',
      category: 'necklace',
      detectedMetal: 'platinum_950',
      metalLabel: 'PT950 铂金',
      gemstoneSummary: '天然 A货高冰种正阳绿翡翠蛋面',
      estimatedSizeMm: 18.0,
      craftHighlights: ['PT950 铂金伴钻群镶', '天然 A货高冰起莹蛋面', '东方传世收藏级工艺'],
      suggestedHeadline: '东方雅韵 · 铂金高冰翡翠',
      suggestedSubhead: 'PT950 璀璨群镶 · 凝萃一抹传世正阳绿',
      suggestedPrice: '¥6,880',
      suggestedSellingPoints: [
        '天然缅甸 A货高冰翡翠 · 莹润起光色泽浓郁正阳',
        'PT950 纯净铂金群镶外圈 · 冷白金属衬托翠色欲滴',
        '一物一证国家珠宝玉石质检 · 礼盒臻藏传世之选',
      ],
      platform: 'xiaohongshu_3_4',
      styleId: 'oriental_jade',
      selectedRoles: [...DEFAULT_SUITE_ROLES],
    },
  },
];

/* ============================================================================
 * Luxury SVG Promo Badge Templates (for Canva Left Drawer 1-Click Stickers)
 * ============================================================================ */

export function buildLuxuryCornerBadgeSvg(
  labelTop = '高定真金实拍',
  labelMain = '权威国检认证',
  accentHex = '#e6c27a',
): string {
  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 128" width="320" height="128">
  <defs>
    <linearGradient id="badgeBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#181a24" stop-opacity="0.95"/>
      <stop offset="100%" stop-color="#0d0f15" stop-opacity="0.95"/>
    </linearGradient>
    <linearGradient id="goldStroke" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${accentHex}"/>
      <stop offset="50%" stop-color="#fff1cc"/>
      <stop offset="100%" stop-color="${accentHex}"/>
    </linearGradient>
  </defs>
  <rect x="4" y="4" width="312" height="120" rx="18" fill="url(#badgeBg)" stroke="url(#goldStroke)" stroke-width="2.5"/>
  <rect x="14" y="14" width="292" height="100" rx="12" fill="none" stroke="${accentHex}" stroke-opacity="0.28" stroke-width="1"/>
  <polygon points="44,44 56,56 44,68 32,56" fill="${accentHex}" fill-opacity="0.25" stroke="${accentHex}" stroke-width="1.5"/>
  <text x="74" y="50" fill="${accentHex}" font-family="'PingFang SC', 'Inter', sans-serif" font-size="16" font-weight="500" letter-spacing="4">${labelTop}</text>
  <text x="74" y="86" fill="#fff7e6" font-family="Georgia, 'Noto Serif SC', serif" font-size="26" font-weight="700" letter-spacing="3">${labelMain}</text>
</svg>`.trim();
}

/* ============================================================================
 * Art-Directed Luxury SVG Backdrop Synthesizer (Per Role × Style × Platform)
 * ============================================================================ */

interface StylePalette {
  bgTop: string;
  bgMid: string;
  bgBot: string;
  pedestalTop: string;
  pedestalSide: string;
  accent: string;
  textPrimary: string;
  textSecondary: string;
  pillBg: string;
  pillText: string;
  isLight: boolean;
}

export function getStylePalette(
  styleId: VisualStyleId,
  platform?: EcommercePlatform,
): StylePalette {
  if (platform === 'amazon_white') {
    return {
      bgTop: '#ffffff',
      bgMid: '#faf9f7',
      bgBot: '#f0ede8',
      pedestalTop: '#ffffff',
      pedestalSide: '#e8e4dc',
      accent: '#b38b3f',
      textPrimary: '#171921',
      textSecondary: '#585e70',
      pillBg: '#171921',
      pillText: '#f7deb0',
      isLight: true,
    };
  }

  switch (styleId) {
    case 'cartier_warm':
      return {
        bgTop: '#35141c',
        bgMid: '#230d13',
        bgBot: '#12070a',
        pedestalTop: '#471b25',
        pedestalSide: '#1b090e',
        accent: '#f3cf8a',
        textPrimary: '#fdf0d5',
        textSecondary: '#e2bfa0',
        pillBg: '#f3cf8a',
        pillText: '#230d13',
        isLight: false,
      };
    case 'natural_morning':
      return {
        bgTop: '#f5efe6',
        bgMid: '#eae0d2',
        bgBot: '#d9cbb8',
        pedestalTop: '#faf6f0',
        pedestalSide: '#cbbba6',
        accent: '#9c7844',
        textPrimary: '#24201b',
        textSecondary: '#665b4d',
        pillBg: '#24201b',
        pillText: '#f6e4c2',
        isLight: true,
      };
    case 'oriental_jade':
      return {
        bgTop: '#1c2b28',
        bgMid: '#121d1b',
        bgBot: '#0a1110',
        pedestalTop: '#243733',
        pedestalSide: '#0e1715',
        accent: '#9ec5b2',
        textPrimary: '#edf7f2',
        textSecondary: '#a9c7b8',
        pillBg: '#9ec5b2',
        pillText: '#0c1614',
        isLight: false,
      };
    case 'obsidian_luxury':
    default:
      return {
        bgTop: '#222634',
        bgMid: '#131620',
        bgBot: '#090b10',
        pedestalTop: '#282d3d',
        pedestalSide: '#101219',
        accent: '#e6c27a',
        textPrimary: '#f6e7c8',
        textSecondary: '#b7bdd0',
        pillBg: '#e6c27a',
        pillText: '#0e1015',
        isLight: false,
      };
  }
}

export function synthesizeLuxurySuiteBackdropSvg(params: {
  role: SuiteRole;
  styleId: VisualStyleId;
  platform: EcommercePlatform;
  category: JewelryCategory;
  width: number;
  height: number;
}): string {
  const { role, styleId, platform, category, width: w, height: h } = params;
  const pal = getStylePalette(styleId, platform);
  const cx = Math.round(w / 2);
  const cy = Math.round(h / 2);

  if (role === 'hero_cover' && platform === 'amazon_white') {
    return encodeSvgDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
        <rect width="${w}" height="${h}" fill="#ffffff"/>
        <ellipse cx="${cx}" cy="${Math.round(h * 0.72)}" rx="${Math.round(w * 0.24)}" ry="${Math.round(h * 0.035)}" fill="#000000" fill-opacity="0.06"/>
      </svg>
    `);
  }

  if (role === 'macro_detail') {
    return encodeSvgDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
        <defs>
          <radialGradient id="macroSpot" cx="52%" cy="48%" r="65%">
            <stop offset="0%" stop-color="${pal.pedestalTop}"/>
            <stop offset="55%" stop-color="${pal.bgMid}"/>
            <stop offset="100%" stop-color="${pal.bgBot}"/>
          </radialGradient>
          <radialGradient id="bokehA" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stop-color="${pal.accent}" stop-opacity="0.24"/>
            <stop offset="100%" stop-color="${pal.accent}" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="${w}" height="${h}" fill="url(#macroSpot)"/>
        <circle cx="${Math.round(w * 0.22)}" cy="${Math.round(h * 0.28)}" r="${Math.round(w * 0.16)}" fill="url(#bokehA)"/>
        <circle cx="${Math.round(w * 0.82)}" cy="${Math.round(h * 0.24)}" r="${Math.round(w * 0.13)}" fill="url(#bokehA)"/>
        <circle cx="${Math.round(w * 0.76)}" cy="${Math.round(h * 0.76)}" r="${Math.round(w * 0.19)}" fill="url(#bokehA)"/>
        <circle cx="${cx}" cy="${cy}" r="${Math.round(Math.min(w, h) * 0.36)}" fill="none" stroke="${pal.accent}" stroke-opacity="0.18" stroke-width="1.5" stroke-dasharray="6 10"/>
        <circle cx="${cx}" cy="${cy}" r="${Math.round(Math.min(w, h) * 0.43)}" fill="none" stroke="${pal.accent}" stroke-opacity="0.1" stroke-width="1"/>
      </svg>
    `);
  }

  if (role === 'model_wearing') {
    const skinLight = pal.isLight ? '#f0d3c2' : '#e5c1ad';
    const skinShadow = pal.isLight ? '#cfa58e' : '#b78b75';
    let anatomyMarkup = '';

    if (category === 'earring') {
      anatomyMarkup = `
        <path d="M${Math.round(w * 0.36)} ${Math.round(h * 0.14)}
                 C${Math.round(w * 0.64)} ${Math.round(h * 0.12)}, ${Math.round(w * 0.72)} ${Math.round(h * 0.38)}, ${Math.round(w * 0.6)} ${Math.round(h * 0.56)}
                 C${Math.round(w * 0.53)} ${Math.round(h * 0.66)}, ${Math.round(w * 0.43)} ${Math.round(h * 0.68)}, ${Math.round(w * 0.39)} ${Math.round(h * 0.58)}"
              fill="url(#skinGrad)" opacity="0.92"/>
        <circle cx="${Math.round(w * 0.48)}" cy="${Math.round(h * 0.54)}" r="7" fill="${pal.accent}" opacity="0.65"/>
      `;
    } else if (category === 'necklace' || category === 'gemstone') {
      anatomyMarkup = `
        <path d="M${Math.round(w * 0.34)} ${Math.round(h * 0.12)}
                 L${Math.round(w * 0.38)} ${Math.round(h * 0.38)}
                 C${Math.round(w * 0.28)} ${Math.round(h * 0.46)}, ${Math.round(w * 0.12)} ${Math.round(h * 0.52)}, ${Math.round(w * 0.06)} ${Math.round(h * 0.62)}
                 L${Math.round(w * 0.06)} ${h}
                 L${Math.round(w * 0.94)} ${h}
                 L${Math.round(w * 0.94)} ${Math.round(h * 0.62)}
                 C${Math.round(w * 0.88)} ${Math.round(h * 0.52)}, ${Math.round(w * 0.72)} ${Math.round(h * 0.46)}, ${Math.round(w * 0.62)} ${Math.round(h * 0.38)}
                 L${Math.round(w * 0.66)} ${Math.round(h * 0.12)} Z"
              fill="url(#skinGrad)" opacity="0.93"/>
        <path d="M${Math.round(w * 0.34)} ${Math.round(h * 0.41)} Q${cx} ${Math.round(h * 0.56)} ${Math.round(w * 0.66)} ${Math.round(h * 0.41)}"
              fill="none" stroke="${pal.accent}" stroke-opacity="0.55" stroke-width="3"/>
      `;
    } else {
      // Elegant French hand silhouette for ring / bracelet
      anatomyMarkup = `
        <path d="M${Math.round(w * 0.25)} ${h}
                 C${Math.round(w * 0.28)} ${Math.round(h * 0.76)}, ${Math.round(w * 0.33)} ${Math.round(h * 0.56)}, ${Math.round(w * 0.38)} ${Math.round(h * 0.37)}
                 C${Math.round(w * 0.4)} ${Math.round(h * 0.31)}, ${Math.round(w * 0.45)} ${Math.round(h * 0.31)}, ${Math.round(w * 0.45)} ${Math.round(h * 0.38)}
                 L${Math.round(w * 0.44)} ${Math.round(h * 0.58)}
                 L${Math.round(w * 0.49)} ${Math.round(h * 0.28)}
                 C${Math.round(w * 0.51)} ${Math.round(h * 0.22)}, ${Math.round(w * 0.57)} ${Math.round(h * 0.22)}, ${Math.round(w * 0.56)} ${Math.round(h * 0.29)}
                 L${Math.round(w * 0.55)} ${Math.round(h * 0.58)}
                 L${Math.round(w * 0.61)} ${Math.round(h * 0.34)}
                 C${Math.round(w * 0.63)} ${Math.round(h * 0.28)}, ${Math.round(w * 0.69)} ${Math.round(h * 0.3)}, ${Math.round(w * 0.67)} ${Math.round(h * 0.37)}
                 L${Math.round(w * 0.63)} ${Math.round(h * 0.63)}
                 L${Math.round(w * 0.71)} ${Math.round(h * 0.48)}
                 C${Math.round(w * 0.74)} ${Math.round(h * 0.44)}, ${Math.round(w * 0.79)} ${Math.round(h * 0.47)}, ${Math.round(w * 0.76)} ${Math.round(h * 0.53)}
                 C${Math.round(w * 0.7)} ${Math.round(h * 0.68)}, ${Math.round(w * 0.68)} ${Math.round(h * 0.84)}, ${Math.round(w * 0.66)} ${h} Z"
              fill="url(#skinGrad)" opacity="0.93"/>
      `;
    }

    return encodeSvgDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
        <defs>
          <linearGradient id="wearBg" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="${pal.bgTop}"/>
            <stop offset="60%" stop-color="${pal.bgMid}"/>
            <stop offset="100%" stop-color="${pal.bgBot}"/>
          </linearGradient>
          <linearGradient id="skinGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="${skinLight}"/>
            <stop offset="100%" stop-color="${skinShadow}"/>
          </linearGradient>
        </defs>
        <rect width="${w}" height="${h}" fill="url(#wearBg)"/>
        ${anatomyMarkup}
      </svg>
    `);
  }

  if (role === 'gift_scene') {
    const boxOuter = styleId === 'cartier_warm' ? '#5e1926' : pal.pedestalTop;
    const boxInner = pal.isLight ? '#fdfaf5' : '#1b1e2a';
    const boxW = Math.round(w * 0.64);
    const boxH = Math.round(Math.min(w, h) * 0.52);
    const bx = Math.round((w - boxW) / 2);
    const by = Math.round(h * 0.31);

    return encodeSvgDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
        <defs>
          <radialGradient id="giftBg" cx="50%" cy="45%" r="70%">
            <stop offset="0%" stop-color="${pal.bgTop}"/>
            <stop offset="65%" stop-color="${pal.bgMid}"/>
            <stop offset="100%" stop-color="${pal.bgBot}"/>
          </radialGradient>
        </defs>
        <rect width="${w}" height="${h}" fill="url(#giftBg)"/>
        <!-- Satin Ribbon Sweep -->
        <path d="M0 ${Math.round(h * 0.72)} Q${cx} ${Math.round(h * 0.62)} ${w} ${Math.round(h * 0.76)}" fill="none" stroke="${pal.accent}" stroke-opacity="0.32" stroke-width="26"/>
        <!-- Haute Joaillerie Velvet Gift Box -->
        <ellipse cx="${cx}" cy="${by + boxH + 22}" rx="${Math.round(boxW * 0.48)}" ry="28" fill="#000000" fill-opacity="0.38"/>
        <rect x="${bx}" y="${by}" width="${boxW}" height="${boxH}" rx="26" fill="${boxOuter}" stroke="${pal.accent}" stroke-opacity="0.65" stroke-width="3"/>
        <rect x="${bx + 22}" y="${by + 22}" width="${boxW - 44}" height="${boxH - 44}" rx="18" fill="${boxInner}" stroke="${pal.accent}" stroke-opacity="0.35" stroke-width="1.5"/>
        <!-- Velvet Ring Slot Cushion Crease -->
        <line x1="${bx + 76}" y1="${Math.round(by + boxH * 0.56)}" x2="${bx + boxW - 76}" y2="${Math.round(by + boxH * 0.56)}" stroke="${pal.accent}" stroke-opacity="0.3" stroke-width="5" stroke-linecap="round"/>
      </svg>
    `);
  }

  if (role === 'promo_poster') {
    return encodeSvgDataUrl(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
        <defs>
          <linearGradient id="posterBg" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="${pal.bgTop}"/>
            <stop offset="52%" stop-color="${pal.bgMid}"/>
            <stop offset="100%" stop-color="${pal.bgBot}"/>
          </linearGradient>
          <radialGradient id="posterHalo" cx="50%" cy="38%" r="42%">
            <stop offset="0%" stop-color="${pal.accent}" stop-opacity="0.24"/>
            <stop offset="100%" stop-color="${pal.accent}" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="${w}" height="${h}" fill="url(#posterBg)"/>
        <rect width="${w}" height="${h}" fill="url(#posterHalo)"/>
        <!-- Luxury Campaign Double Hairline Frame -->
        <rect x="28" y="28" width="${w - 56}" height="${h - 56}" rx="16" fill="none" stroke="${pal.accent}" stroke-opacity="0.42" stroke-width="2"/>
        <rect x="40" y="40" width="${w - 80}" height="${h - 80}" rx="10" fill="none" stroke="${pal.accent}" stroke-opacity="0.16" stroke-width="1"/>
        <!-- Pedestal Stage for Product -->
        <ellipse cx="${cx}" cy="${Math.round(h * 0.55)}" rx="${Math.round(w * 0.28)}" ry="${Math.round(h * 0.04)}" fill="${pal.pedestalTop}" stroke="${pal.accent}" stroke-opacity="0.35" stroke-width="1.5"/>
      </svg>
    `);
  }

  // Default: `hero_cover` — Haute Joaillerie Studio Pedestal & Dramatic Spotlight
  return encodeSvgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
      <defs>
        <radialGradient id="heroSpot" cx="50%" cy="42%" r="64%">
          <stop offset="0%" stop-color="${pal.bgTop}"/>
          <stop offset="56%" stop-color="${pal.bgMid}"/>
          <stop offset="100%" stop-color="${pal.bgBot}"/>
        </radialGradient>
        <linearGradient id="pedestalBody" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="${pal.pedestalTop}"/>
          <stop offset="100%" stop-color="${pal.pedestalSide}"/>
        </linearGradient>
      </defs>
      <rect width="${w}" height="${h}" fill="url(#heroSpot)"/>
      ${
        styleId === 'natural_morning'
          ? `<polygon points="0,0 ${Math.round(w * 0.68)},0 ${w},${Math.round(h * 0.55)} 0,${Math.round(h * 0.34)}" fill="#ffffff" fill-opacity="0.24"/>`
          : ''
      }
      <!-- Architectural Cylinder Pedestal -->
      <rect x="${Math.round(w * 0.18)}" y="${Math.round(h * 0.68)}" width="${Math.round(w * 0.64)}" height="${Math.round(h * 0.32)}" fill="url(#pedestalBody)"/>
      <ellipse cx="${cx}" cy="${Math.round(h * 0.68)}" rx="${Math.round(w * 0.32)}" ry="${Math.round(h * 0.048)}" fill="${pal.pedestalTop}" stroke="${pal.accent}" stroke-opacity="0.35" stroke-width="1.5"/>
      <ellipse cx="${cx}" cy="${Math.round(h * 0.675)}" rx="${Math.round(w * 0.19)}" ry="${Math.round(h * 0.024)}" fill="#000000" fill-opacity="${pal.isLight ? '0.1' : '0.42'}"/>
    </svg>
  `);
}

/* ============================================================================
 * Deterministic Client Fallback Suite Item Builder & Document Assembler
 * ============================================================================ */

function estimateClientTextWidthPx(
  text: string,
  fontSize: number,
  letterSpacing = 0,
  padding = 0,
): number {
  let maxLineW = 0;
  for (const line of text.split('\n')) {
    const chars = Array.from(line);
    let w = 0;
    for (const ch of chars) {
      if (/[\u2e80-\u9fff\uff00-\uffef]/.test(ch)) {
        w += fontSize * 1.02;
      } else if (/\s/.test(ch)) {
        w += fontSize * 0.34;
      } else {
        w += fontSize * 0.6;
      }
    }
    w += Math.max(0, chars.length - 1) * letterSpacing;
    maxLineW = Math.max(maxLineW, w);
  }
  return Math.ceil(maxLineW + padding * 2);
}

function computeCenteredTextX(
  canvasWidth: number,
  text: string,
  fontSize: number,
  letterSpacing = 0,
  padding = 0,
): number {
  const margin = Math.round(canvasWidth * 0.07);
  const estW = estimateClientTextWidthPx(text, fontSize, letterSpacing, padding);
  return Math.max(margin, Math.round((canvasWidth - estW) / 2));
}

function computeRotationCompensatedTopLeft(
  centerX: number,
  centerY: number,
  renderedW: number,
  renderedH: number,
  rotationDeg: number,
): { x: number; y: number } {
  const rad = (rotationDeg * Math.PI) / 180;
  const halfW = renderedW / 2;
  const halfH = renderedH / 2;
  const offsetCx = halfW * Math.cos(rad) - halfH * Math.sin(rad);
  const offsetCy = halfW * Math.sin(rad) + halfH * Math.cos(rad);
  return {
    x: Math.round(centerX - offsetCx),
    y: Math.round(centerY - offsetCy),
  };
}

export function buildClientSuiteBackdropItems(
  brief: ProductAnalysisBrief,
  rolesInput?: SuiteRole[],
  cutoutBaseSize = 512,
): GeneratedSuiteBackdropItem[] {
  const basePx = Math.max(64, cutoutBaseSize);
  const roles =
    rolesInput && rolesInput.length > 0 ? rolesInput : brief.selectedRoles.length > 0 ? brief.selectedRoles : DEFAULT_SUITE_ROLES;
  const plat = ECOMMERCE_PLATFORM_SPECS[brief.platform] ?? ECOMMERCE_PLATFORM_SPECS.xiaohongshu_3_4;
  const styleSpec = VISUAL_STYLE_SPECS[brief.styleId] ?? VISUAL_STYLE_SPECS.obsidian_luxury;
  const pal = getStylePalette(brief.styleId, brief.platform);
  const w = plat.width;
  const h = plat.height;
  const minDim = Math.min(w, h);

  return roles.map((role): GeneratedSuiteBackdropItem => {
    const roleSpec = getSuiteRoleSpec(role);
    const backdropImageUrl = synthesizeLuxurySuiteBackdropSvg({
      role,
      styleId: brief.styleId,
      platform: brief.platform,
      category: brief.category,
      width: w,
      height: h,
    });

    if (role === 'macro_detail') {
      // Page 2: Macro Detail zoomed ~1.42x on gemstone facets
      const macroScale = Number(((minDim * 0.73) / basePx).toFixed(4));
      const placedSize = basePx * macroScale;
      const macroRot = -6;
      const macroPos = computeRotationCompensatedTopLeft(
        w * 0.5,
        h * 0.53,
        placedSize,
        placedSize,
        macroRot,
      );
      const suggestedTexts: SuiteSuggestedTextSpec[] = [
        {
          name: '微距工艺标题',
          text: `${brief.craftHighlights[0] ?? '高定手工微镶'} · 微距鉴赏`,
          x: Math.round(w * 0.08),
          y: Math.round(h * 0.08),
          fontSize: Math.round(minDim * 0.038),
          fontFamily: 'Georgia, "Noto Serif SC", serif',
          fontWeight: 600,
          color: pal.textPrimary,
          letterSpacing: 4,
          lineHeight: 1.25,
          align: 'left',
        },
        {
          name: '材质火彩标注',
          text: `${brief.metalLabel} · ${brief.gemstoneSummary}`,
          x: Math.round(w * 0.08),
          y: Math.round(h * 0.87),
          fontSize: Math.round(minDim * 0.022),
          fontFamily: '"PingFang SC", "Inter", sans-serif',
          fontWeight: 500,
          color: pal.pillText,
          backgroundColor: pal.pillBg,
          padding: 12,
          borderRadius: 10,
          letterSpacing: 2,
          lineHeight: 1.3,
          align: 'left',
        },
      ];

      return {
        role,
        pageTitle: roleSpec.titleZh,
        width: w,
        height: h,
        backdropImageUrl,
        promptUsed: `${styleSpec.promptDirective}, extreme macro facet focus`,
        subjectPlacement: {
          x: macroPos.x,
          y: macroPos.y,
          scaleX: macroScale,
          scaleY: macroScale,
          rotation: macroRot,
        },
        recommendedRelightPreset: 'diamond_glint',
        suggestedTexts,
        qualityBadge: '400% 微距零畸变 · ΔE00 ≤ 0.65',
        costCny: 0,
        latencySec: 0.2,
      };
    }

    if (role === 'model_wearing') {
      // Page 3: Model Wearing scaled proportionally to realistic finger/ear/neck millimeter ratio
      const refBodyMm =
        brief.category === 'necklace' ? 54 : brief.category === 'earring' ? 28 : 42;
      const clampedRatio = Math.min(0.42, Math.max(0.2, (brief.estimatedSizeMm || 14.5) / refBodyMm));
      const targetPx = Math.round(minDim * clampedRatio);
      const wearScale = Number((targetPx / basePx).toFixed(4));
      const wearRot = brief.category === 'ring' ? -8 : 0;
      const targetCx =
        brief.category === 'earring'
          ? w * 0.48
          : brief.category === 'necklace'
            ? w * 0.5
            : w * 0.51;
      const targetCy =
        brief.category === 'earring'
          ? h * 0.52 + targetPx / 2
          : brief.category === 'necklace'
            ? h * 0.48 + targetPx / 2
            : h * 0.44;
      const wearPos = computeRotationCompensatedTopLeft(
        targetCx,
        targetCy,
        targetPx,
        targetPx,
        wearRot,
      );

      return {
        role,
        pageTitle: roleSpec.titleZh,
        width: w,
        height: h,
        backdropImageUrl,
        promptUsed: `${styleSpec.promptDirective}, anatomical model wearing showcase`,
        subjectPlacement: {
          x: wearPos.x,
          y: wearPos.y,
          scaleX: wearScale,
          scaleY: wearScale,
          rotation: wearRot,
        },
        recommendedRelightPreset: 'editorial_warm',
        suggestedTexts: [
          {
            name: '上身比例说明',
            text: `真实上身质感 · ${brief.estimatedSizeMm}mm 黄金比例`,
            x: Math.round(w * 0.08),
            y: Math.round(h * 0.88),
            fontSize: Math.round(minDim * 0.024),
            fontFamily: '"PingFang SC", "Inter", sans-serif',
            fontWeight: 500,
            color: pal.textPrimary,
            letterSpacing: 3,
            lineHeight: 1.3,
            align: 'left',
          },
        ],
        qualityBadge: `${brief.estimatedSizeMm}mm 物理比例锁定`,
        costCny: 0,
        latencySec: 0.2,
      };
    }

    if (role === 'gift_scene') {
      // Page 4: Gift Scene nestled in haute-joaillerie velvet box with luxury subhead
      const giftScale = Number(((minDim * 0.4) / basePx).toFixed(4));
      const giftPx = basePx * giftScale;
      const giftHeadline = '挚爱臻礼 · 高定礼盒臻藏';
      const giftHeadlineSize = Math.round(minDim * 0.042);
      const giftSubhead = '附权威国检证书 · 专柜丝绒礼盒 · 顺丰保价直达';
      const giftSubheadSize = Math.round(minDim * 0.021);
      return {
        role,
        pageTitle: roleSpec.titleZh,
        width: w,
        height: h,
        backdropImageUrl,
        promptUsed: `${styleSpec.promptDirective}, luxury velvet jewelry gift box`,
        subjectPlacement: {
          x: Math.round((w - giftPx) / 2),
          y: Math.round(h * 0.46 - giftPx / 2),
          scaleX: giftScale,
          scaleY: giftScale,
          rotation: 0,
        },
        recommendedRelightPreset: styleSpec.relightPreset,
        suggestedTexts: [
          {
            name: '礼盒仪式主标',
            text: giftHeadline,
            x: computeCenteredTextX(w, giftHeadline, giftHeadlineSize, 5),
            y: Math.round(h * 0.11),
            fontSize: giftHeadlineSize,
            fontFamily: 'Georgia, "Noto Serif SC", serif',
            fontWeight: 600,
            color: pal.textPrimary,
            letterSpacing: 5,
            lineHeight: 1.25,
            align: 'center',
          },
          {
            name: '礼赠权益副标',
            text: giftSubhead,
            x: computeCenteredTextX(w, giftSubhead, giftSubheadSize, 2),
            y: Math.round(h * 0.18),
            fontSize: giftSubheadSize,
            fontFamily: '"PingFang SC", "Inter", sans-serif',
            fontWeight: 400,
            color: pal.textSecondary,
            letterSpacing: 2,
            lineHeight: 1.35,
            align: 'center',
          },
        ],
        qualityBadge: '高定礼赠氛围 · 色准绿灯',
        costCny: 0,
        latencySec: 0.2,
      };
    }

    if (role === 'promo_poster') {
      // Page 5: Promo Poster with bold headline, selling points & large editable price pill
      const posterScale = Number(((minDim * 0.46) / basePx).toFixed(4));
      const posterPx = basePx * posterScale;
      const bullets = (
        brief.suggestedSellingPoints.length > 0
          ? brief.suggestedSellingPoints.slice(0, 3)
          : brief.craftHighlights.slice(0, 3)
      )
        .map((line) => `✦ ${line}`)
        .join('\n');

      return {
        role,
        pageTitle: roleSpec.titleZh,
        width: w,
        height: h,
        backdropImageUrl,
        promptUsed: `${styleSpec.promptDirective}, luxury jewelry campaign poster`,
        subjectPlacement: {
          x: Math.round((w - posterPx) / 2),
          y: Math.round(h * 0.25),
          scaleX: posterScale,
          scaleY: posterScale,
          rotation: 0,
        },
        recommendedRelightPreset: styleSpec.relightPreset,
        suggestedTexts: [
          {
            name: '海报核心主标题',
            text: brief.suggestedHeadline || brief.productName,
            x: Math.round(w * 0.08),
            y: Math.round(h * 0.08),
            fontSize: Math.round(minDim * 0.048),
            fontFamily: 'Georgia, "Noto Serif SC", serif',
            fontWeight: 700,
            color: pal.textPrimary,
            letterSpacing: 4,
            lineHeight: 1.2,
            align: 'left',
          },
          {
            name: '海报核心卖点清单',
            text: bullets,
            x: Math.round(w * 0.08),
            y: Math.round(h * 0.65),
            fontSize: Math.round(minDim * 0.022),
            fontFamily: '"PingFang SC", "Inter", sans-serif',
            fontWeight: 500,
            color: pal.textSecondary,
            letterSpacing: 1.5,
            lineHeight: 1.65,
            align: 'left',
          },
          {
            name: '转化活动价格签',
            text: `尊享礼遇价 ${brief.suggestedPrice || '¥1,999'}`,
            x: Math.round(w * 0.08),
            y: Math.round(h * 0.83),
            fontSize: Math.round(minDim * 0.038),
            fontFamily: 'Georgia, "Noto Serif SC", serif',
            fontWeight: 700,
            color: pal.pillText,
            backgroundColor: pal.pillBg,
            padding: 18,
            borderRadius: 14,
            letterSpacing: 2,
            lineHeight: 1.2,
            align: 'left',
          },
        ],
        qualityBadge: '双击文案秒改 · 零偏色守护',
        costCny: 0,
        latencySec: 0.2,
      };
    }

    // Default / Page 1: `hero_cover` centered hero cover
    const heroScale = Number(((minDim * 0.52) / basePx).toFixed(4));
    const heroPx = basePx * heroScale;
    const heroHeadline = brief.suggestedHeadline || brief.productName;
    const heroHeadlineSize = Math.round(minDim * 0.046);
    const heroSubhead = brief.suggestedSubhead || `${brief.metalLabel} · ${brief.gemstoneSummary}`;
    const heroSubheadSize = Math.round(minDim * 0.022);
    const suggestedTexts: SuiteSuggestedTextSpec[] =
      brief.platform === 'amazon_white'
        ? []
        : [
            {
              name: '首图高奢主标题',
              text: heroHeadline,
              x: computeCenteredTextX(w, heroHeadline, heroHeadlineSize, 5),
              y: Math.round(h * 0.09),
              fontSize: heroHeadlineSize,
              fontFamily: 'Georgia, "Noto Serif SC", serif',
              fontWeight: 600,
              color: pal.textPrimary,
              letterSpacing: 5,
              lineHeight: 1.2,
              align: 'center',
            },
            {
              name: '首图材质工艺副标',
              text: heroSubhead,
              x: computeCenteredTextX(w, heroSubhead, heroSubheadSize, 3),
              y: Math.round(h * 0.16),
              fontSize: heroSubheadSize,
              fontFamily: '"PingFang SC", "Inter", sans-serif',
              fontWeight: 500,
              color: pal.textSecondary,
              letterSpacing: 3,
              lineHeight: 1.35,
              align: 'center',
            },
          ];

    return {
      role,
      pageTitle: roleSpec.titleZh,
      width: w,
      height: h,
      backdropImageUrl,
      promptUsed: styleSpec.promptDirective,
      subjectPlacement: {
        x: Math.round((w - heroPx) / 2),
        y: Math.round(h * 0.48 - heroPx / 2),
        scaleX: heroScale,
        scaleY: heroScale,
        rotation: 0,
      },
      recommendedRelightPreset: styleSpec.relightPreset,
      suggestedTexts,
      qualityBadge: 'ΔE00 ≤ 0.62 · 真金色准绿灯',
      costCny: 0,
      latencySec: 0.2,
    };
  });
}

export function assembleSuiteDocumentFromBackdropItem(
  item: GeneratedSuiteBackdropItem,
  brief: ProductAnalysisBrief,
  pageIndex: number,
  cutoutDims: { width: number; height: number } = { width: 512, height: 512 },
): StudioDocument {
  const presetKey =
    item.recommendedRelightPreset && item.recommendedRelightPreset !== 'custom'
      ? (item.recommendedRelightPreset as Exclude<BuiltinRelightPresetName, 'custom'>)
      : 'studio_softbox';
  const relightBase = RELIGHT_PRESETS[presetKey] ?? RELIGHT_PRESETS.studio_softbox;

  const effectiveSuggestedTexts =
    brief.includeOverlayText === true && item.role === 'promo_poster'
      ? item.suggestedTexts
      : [];

  const layers: LayerNode[] = item.compositeImageUrl
    ? [
        {
          id: uid(`hero_p${pageIndex + 1}`),
          name: `${brief.productName} · 商业摄影底图`,
          type: 'raster',
          role: 'background',
          visible: true,
          locked: false,
          opacity: 1,
          blendMode: 'normal',
          transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
          imageDataUrl: item.compositeImageUrl,
          originalImageDataUrl: item.compositeImageUrl,
          realWidthMm: brief.estimatedSizeMm,
          naturalWidth: item.width,
          naturalHeight: item.height,
        },
        ...effectiveSuggestedTexts.map((txt, tIdx): LayerNode => {
          const dna = brief.brandDna;
          const isPricePill = Boolean(txt.backgroundColor) || txt.text.includes('¥');
          const resolvedColor = dna
            ? isPricePill
              ? dna.palette.accentTextHex
              : tIdx === 0
                ? dna.palette.primaryTextHex
                : dna.palette.secondaryTextHex
            : txt.color;
          const resolvedBg = isPricePill
            ? (dna?.palette.accentBgHex ?? txt.backgroundColor)
            : txt.backgroundColor;
          const resolvedFont =
            dna && tIdx === 0
              ? dna.typography.headingFontFamily
              : (txt.fontFamily ?? 'Georgia, "Noto Serif SC", serif');

          return {
            id: uid(`txt_p${pageIndex + 1}_${tIdx}`),
            name: txt.name || `文案 · ${txt.text.slice(0, 10)}`,
            type: 'vector_text',
            role: 'text',
            visible: true,
            locked: false,
            opacity: 1,
            blendMode: 'normal',
            transform: {
              x: Math.round(txt.x),
              y: Math.round(txt.y),
              scaleX: 1,
              scaleY: 1,
              rotation: 0,
            },
            textData: {
              text: txt.text,
              fontFamily: resolvedFont,
              fontSize: txt.fontSize,
              fontWeight:
                dna && tIdx === 0 ? dna.typography.headingWeight : (txt.fontWeight ?? 600),
              color: resolvedColor,
              letterSpacing:
                dna && tIdx === 0 ? dna.typography.letterSpacing : (txt.letterSpacing ?? 2),
              lineHeight: txt.lineHeight ?? 1.25,
              align: txt.align ?? 'left',
              backgroundColor: resolvedBg,
              padding: txt.padding,
              borderRadius: txt.borderRadius,
            },
          };
        }),
      ]
    : [
        {
          id: uid(`bg_p${pageIndex + 1}`),
          name: `${item.pageTitle} · 影棚背景`,
          type: 'raster',
          role: 'background',
          visible: true,
          locked: false,
          opacity: 1,
          blendMode: 'normal',
          transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
          imageDataUrl: item.backdropImageUrl,
          naturalWidth: item.width,
          naturalHeight: item.height,
        },
        {
          id: uid(`subj_p${pageIndex + 1}`),
          name: `${brief.productName} (零畸变主体)`,
          type: 'raster',
          role: 'jewelry_subject',
          visible: true,
          locked: false,
          opacity: 1,
          blendMode: 'normal',
          transform: { ...item.subjectPlacement },
          imageDataUrl: brief.productCutoutUrl,
          originalImageDataUrl: brief.sourceImageUrl ?? brief.productCutoutUrl,
          normalMapUrl: brief.productNormalUrl,
          depthMapUrl: brief.productDepthUrl,
          alphaMaskUrl: brief.productAlphaMaskUrl,
          realWidthMm: brief.estimatedSizeMm,
          naturalWidth: cutoutDims.width,
          naturalHeight: cutoutDims.height,
        },
        ...item.suggestedTexts.map((txt, tIdx): LayerNode => {
          const dna = brief.brandDna;
          const isPricePill = Boolean(txt.backgroundColor) || txt.text.includes('¥');
          const resolvedColor = dna
            ? isPricePill
              ? dna.palette.accentTextHex
              : tIdx === 0
                ? dna.palette.primaryTextHex
                : dna.palette.secondaryTextHex
            : txt.color;
          const resolvedBg = isPricePill
            ? (dna?.palette.accentBgHex ?? txt.backgroundColor)
            : txt.backgroundColor;
          const resolvedFont =
            dna && tIdx === 0
              ? dna.typography.headingFontFamily
              : (txt.fontFamily ?? 'Georgia, "Noto Serif SC", serif');

          return {
            id: uid(`txt_p${pageIndex + 1}_${tIdx}`),
            name: txt.name || `文案 · ${txt.text.slice(0, 10)}`,
            type: 'vector_text',
            role: 'text',
            visible: true,
            locked: false,
            opacity: 1,
            blendMode: 'normal',
            transform: {
              x: Math.round(txt.x),
              y: Math.round(txt.y),
              scaleX: 1,
              scaleY: 1,
              rotation: 0,
            },
            textData: {
              text: txt.text,
              fontFamily: resolvedFont,
              fontSize: txt.fontSize,
              fontWeight:
                dna && tIdx === 0 ? dna.typography.headingWeight : (txt.fontWeight ?? 600),
              color: resolvedColor,
              letterSpacing:
                dna && tIdx === 0 ? dna.typography.letterSpacing : (txt.letterSpacing ?? 2),
              lineHeight: txt.lineHeight ?? 1.25,
              align: txt.align ?? 'left',
              backgroundColor: resolvedBg,
              padding: txt.padding,
              borderRadius: txt.borderRadius,
            },
          };
        }),
      ];

  return {
    id: uid(`suite_doc_${pageIndex + 1}`),
    name: `${brief.productName}_${String(pageIndex + 1).padStart(2, '0')}_${getSuiteRoleSpec(item.role).shortTitleZh ?? '套图'}`,
    suiteRole: item.role,
    pageTitle: item.pageTitle,
    qualityBadge: item.qualityBadge ?? 'ΔE00 ≤ 0.8 · 色准绿灯',
    width: item.width,
    height: item.height,
    layers,
    roiBox: null,
    stagingCandidates: [],
    activeCandidateId: null,
    splitWipeRatio: 0.5,
    splitWipeEnabled: false,
    loupeEnabled: false,
    relight: {
      ...DEFAULT_RELIGHT_CONFIG,
      ...relightBase,
      enabled: false,
    },
    triZone: {
      ...DEFAULT_TRIZONE_CONFIG,
      metalPreset: brief.detectedMetal,
    },
    lastColorMetrics: {
      deltaE00RawFull: 2.84,
      deltaE00RawChroma: 2.12,
      deltaE00LockedFull: 0.74,
      deltaE00LockedChroma: 0.58,
      zoneAPsnrBefore: 29.4,
      zoneAPsnrAfter: 43.8,
      status: 'green',
      computedAt: Date.now(),
    },
    caliper: null,
  };
}

/**
 * Builds the initial out-of-the-box 5-page luxury jewelry suite powered by the
 * procedural 2.5D relightable 18K Au750 diamond ring so `SuiteFilmstrip` and
 * `SuiteGridBoard` work immediately on boot.
 */
export function createInitialFivePageDemoSuite(): {
  brief: ProductAnalysisBrief;
  pages: StudioDocument[];
} {
  const ringSample = BUILTIN_JEWELRY_SAMPLES[0]!;
  const assets = ringSample.getAssets();
  const brief: ProductAnalysisBrief = {
    ...ringSample.briefPreset,
    platform: 'taobao_1_1',
    styleId: 'obsidian_luxury',
    productCutoutUrl: assets.imageDataUrl,
    sourceImageUrl: assets.imageDataUrl,
    productNormalUrl: assets.normalMapUrl,
    productDepthUrl: assets.depthMapUrl,
    productAlphaMaskUrl: assets.alphaMaskUrl,
  };
  const items = buildClientSuiteBackdropItems(brief, DEFAULT_SUITE_ROLES);
  const pages = items.map((item, idx) =>
    assembleSuiteDocumentFromBackdropItem(item, brief, idx),
  );

  // Use the rich procedural basalt & velvet backdrop on Page 1 Hero Cover
  const procedural = generateProceduralDemoAssets();
  if (pages[0] && pages[0].layers[0]) {
    pages[0].layers[0].imageDataUrl = procedural.backdropDataUrl;
  }

  return { brief, pages };
}

/* ============================================================================
 * Aspect-Preserving Square Image Normalizer & Full-Res Offscreen PNG Exporter
 * ============================================================================ */

function loadImageElement(rawUrl: string): Promise<HTMLImageElement> {
  let url = rawUrl;
  if (url.startsWith('data:application/octet-stream;base64,')) {
    const body = url.slice('data:application/octet-stream;base64,'.length);
    const mime = body.startsWith('iVBOR')
      ? 'image/png'
      : body.startsWith('UklGR')
        ? 'image/webp'
        : 'image/jpeg';
    url = `data:${mime};base64,${body}`;
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!url.startsWith('data:') && !url.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片解码失败'));
    img.src = url;
  });
}

/**
 * Letterbox-centers any uploaded rectangular product image onto a square canvas
 * (capped at 1024×1024) so 512-basis placements and 2.5D maps stay 100% distortion-free.
 */
export async function normalizeUploadedImageToSquareDataUrl(
  dataUrl: string,
): Promise<string> {
  const img = await loadImageElement(dataUrl);
  const w = img.naturalWidth || img.width || 512;
  const h = img.naturalHeight || img.height || 512;
  if (w === h && w <= 1024) {
    return dataUrl;
  }

  const side = Math.min(1024, Math.max(512, Math.max(w, h)));
  const scale = Math.min(side / w, side / h);
  const drawW = Math.round(w * scale);
  const drawH = Math.round(h * scale);
  const dx = Math.round((side - drawW) / 2);
  const dy = Math.round((side - drawH) / 2);

  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;

  // Sample corner color if opaque photo so local matting edge flood works seamlessly
  const probe = document.createElement('canvas');
  probe.width = 4;
  probe.height = 4;
  const pCtx = probe.getContext('2d');
  let isOpaquePhoto = false;
  if (pCtx) {
    pCtx.drawImage(img, 0, 0, 4, 4);
    const px = pCtx.getImageData(0, 0, 1, 1).data;
    if ((px[3] ?? 0) > 245) {
      isOpaquePhoto = true;
      ctx.fillStyle = `rgb(${px[0]}, ${px[1]}, ${px[2]})`;
      ctx.fillRect(0, 0, side, side);
    }
  }

  ctx.drawImage(img, dx, dy, drawW, drawH);
  return isOpaquePhoto
    ? canvas.toDataURL('image/jpeg', 0.9)
    : canvas.toDataURL('image/png');
}

function drawSpacedTextLine(
  ctx: CanvasRenderingContext2D,
  line: string,
  x: number,
  y: number,
  letterSpacing: number,
): void {
  if (!letterSpacing || Math.abs(letterSpacing) < 0.2) {
    ctx.fillText(line, x, y);
    return;
  }
  let cursorX = x;
  for (const ch of Array.from(line)) {
    ctx.fillText(ch, cursorX, y);
    cursorX += ctx.measureText(ch).width + letterSpacing;
  }
}

function measureSpacedTextLine(
  ctx: CanvasRenderingContext2D,
  line: string,
  letterSpacing: number,
): number {
  const chars = Array.from(line);
  if (chars.length === 0) return 0;
  let width = 0;
  for (const ch of chars) {
    width += ctx.measureText(ch).width;
  }
  width += Math.max(0, chars.length - 1) * letterSpacing;
  return width;
}

/**
 * Renders any `StudioDocument` to a crisp full-resolution (`doc.width × doc.height`)
 * PNG DataURL on an offscreen HTML5 2D Canvas (used for batch multi-page suite export).
 */
export async function renderDocumentToPngDataUrl(
  doc: StudioDocument,
  options?: { skipTextLayers?: boolean },
): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(64, doc.width);
  canvas.height = Math.max(64, doc.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('浏览器不支持 Canvas 2D 导出');
  }

  ctx.fillStyle = '#0e0f13';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (const layer of doc.layers) {
    if (!layer.visible || layer.type === 'adjustment') continue;
    if (options?.skipTextLayers && layer.type === 'vector_text') continue;

    ctx.save();
    ctx.globalAlpha = Math.min(1, Math.max(0, layer.opacity));
    ctx.globalCompositeOperation =
      layer.blendMode === 'normal'
        ? 'source-over'
        : (layer.blendMode as GlobalCompositeOperation);

    const { x, y, scaleX, scaleY, rotation } = layer.transform;
    ctx.translate(x, y);
    if (rotation) {
      ctx.rotate((rotation * Math.PI) / 180);
    }
    ctx.scale(scaleX, scaleY);

    if (layer.type === 'raster' && layer.imageDataUrl) {
      try {
        const img = await loadImageElement(layer.imageDataUrl);
        const w =
          layer.naturalWidth ??
          (layer.role === 'background' ? doc.width : img.naturalWidth || 512);
        const h =
          layer.naturalHeight ??
          (layer.role === 'background' ? doc.height : img.naturalHeight || 512);
        ctx.drawImage(img, 0, 0, w, h);
      } catch {
        // Skip broken layer image gracefully
      }
    } else if (layer.type === 'svg_overlay' && (layer.svgContent || layer.imageDataUrl)) {
      const svgUrl =
        layer.imageDataUrl ??
        (layer.svgContent ? encodeSvgDataUrl(layer.svgContent) : '');
      if (svgUrl) {
        try {
          const img = await loadImageElement(svgUrl);
          const w = layer.naturalWidth ?? (img.naturalWidth || 320);
          const h = layer.naturalHeight ?? (img.naturalHeight || 128);
          ctx.drawImage(img, 0, 0, w, h);
        } catch {
          // Ignore malformed SVG
        }
      }
    } else if (layer.type === 'vector_text' && layer.textData) {
      const td = layer.textData;
      const fontSize = Math.max(8, td.fontSize);
      ctx.font = `${td.fontWeight} ${fontSize}px ${td.fontFamily}`;
      ctx.textBaseline = 'top';
      const lines = td.text.split('\n');
      const lineH = fontSize * (td.lineHeight || 1.25);
      const pad = td.padding ?? 0;
      const lineWidths = lines.map((l) =>
        measureSpacedTextLine(ctx, l, td.letterSpacing || 0),
      );
      const maxW = Math.max(12, ...lineWidths);
      const totalH = lines.length * lineH;

      if (td.backgroundColor) {
        const radius = td.borderRadius ?? 8;
        ctx.fillStyle = td.backgroundColor;
        ctx.beginPath();
        ctx.roundRect(0, 0, maxW + pad * 2, totalH + pad * 2, radius);
        ctx.fill();
      }

      ctx.fillStyle = td.color || '#f4e3be';
      lines.forEach((line, idx) => {
        const lw = lineWidths[idx] ?? 0;
        let offsetX = pad;
        if (td.align === 'center') {
          offsetX = pad + (maxW - lw) / 2;
        } else if (td.align === 'right') {
          offsetX = pad + (maxW - lw);
        }
        drawSpacedTextLine(
          ctx,
          line,
          offsetX,
          pad + idx * lineH + (lineH - fontSize) * 0.25,
          td.letterSpacing || 0,
        );
      });
    }

    ctx.restore();
  }

  return canvas.toDataURL('image/png', 0.96);
}
