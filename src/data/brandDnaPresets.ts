import type { BrandDnaProfile } from '../types/document';

export const MASTER_BRAND_DNA_PRESETS: BrandDnaProfile[] = [
  {
    id: 'dna_songmont_earth',
    brandName: '山野松弛 · 大地生活流',
    positioningTagline: '对标 Songmont 山下有松：大地洞石原木 · 自然漫射光 · 松弛陪伴感',
    palette: {
      surfaceHex: '#EAE5DC',
      primaryTextHex: '#1F1D1A',
      secondaryTextHex: '#5C564E',
      accentBgHex: '#26231F',
      accentTextHex: '#F7F4EE',
    },
    typography: {
      headingFontFamily: '"PingFang SC", "Inter", sans-serif',
      headingWeight: 600,
      letterSpacing: 2,
      layoutAlign: 'left',
      negativeSpaceRuleZh: '35% 杂志感呼吸留白 · 克制左对齐网格',
    },
    visualHammer: {
      summaryZh: '粗粝洞石与温润胡桃原木 · 自然光微胶片感 · 真实皮质垂坠折痕与生活流穿搭',
      scenePromptDirectiveEn:
        'Songmont editorial KV aesthetic: raw travertine limestone, warm weathered oak wood, earthy neutral stone palette (#EAE5DC, #B8AFA3), effortless lifestyle companionship mood, authentic supple leather grain and natural folds, subtle analog film warmth',
      lightingSignatureEn:
        'soft directional afternoon window daylight with gentle organic shadows, zero harsh studio plastic glare',
    },
    copyTone: {
      toneZh: '温润、松弛、强调日常陪伴与真实触感，拒绝夸张叫卖词',
    },
    prohibitedElementsEn:
      'NO neon colors, NO glossy plastic 3D look, NO loud promotional red/yellow banners, NO cluttered props',
    referenceThumbUrl: '/guides/showcase_skincare.jpg',
  },
  {
    id: 'dna_tosummer_oriental',
    brandName: '东方诗意 · 宣纸器物留白',
    positioningTagline: '对标 观夏 To Summer：手工宣纸青瓷 · 侧逆竹影光 · 当代东方雅宋',
    palette: {
      surfaceHex: '#F2EDE4',
      primaryTextHex: '#2A221B',
      secondaryTextHex: '#63574B',
      accentBgHex: '#2A221B',
      accentTextHex: '#F6F1E7',
    },
    typography: {
      headingFontFamily: '"Songti SC", "STSong", "Noto Serif SC", Georgia, serif',
      headingWeight: 600,
      letterSpacing: 5,
      layoutAlign: 'center',
      negativeSpaceRuleZh: '40% 美术馆级诗意留白 · 居中现代宋体字距',
    },
    visualHammer: {
      summaryZh: '手工浮雕宣纸、青瓷与温润原石 · 静谧窗边侧逆光与疏影',
      scenePromptDirectiveEn:
        'To Summer (Guanxia) contemporary Oriental art-gallery KV aesthetic: handmade textured Xuan paper, celadon ceramic, raw alabaster stone, muted ivory and celadon-gray palette, generous poetic negative space',
      lightingSignatureEn:
        'tranquil side-backlit morning window sunlight casting delicate subtle bamboo or botanical shadow silhouettes',
    },
    copyTone: {
      toneZh: '东方人文器物诗意，凝练克制如独立艺术画册',
    },
    prohibitedElementsEn:
      'NO tacky traditional red-gold clichés, NO oversaturated colors, NO busy decorative borders',
    referenceThumbUrl: '/guides/showcase_tea.jpg',
  },
  {
    id: 'dna_aesop_botanical',
    brandName: '建筑琥珀 · 极简实验室',
    positioningTagline: '对标 Aesop 伊索：石灰泥微水泥台面 · 洁净晨光 · 理性建筑美学',
    palette: {
      surfaceHex: '#EFECE6',
      primaryTextHex: '#18181B',
      secondaryTextHex: '#52525B',
      accentBgHex: '#18181B',
      accentTextHex: '#FFFFFF',
    },
    typography: {
      headingFontFamily: '"Inter", "PingFang SC", sans-serif',
      headingWeight: 500,
      letterSpacing: 1.5,
      layoutAlign: 'left',
      negativeSpaceRuleZh: '瑞士国际主义理性网格 · 秩序感左对齐',
    },
    visualHammer: {
      summaryZh: '哑光石灰泥与水磨石建筑几何台面 · 纯净清透自然光影',
      scenePromptDirectiveEn:
        'Aesop architectural apothecary KV aesthetic: matte lime-plaster and travertine plinths, warm alabaster neutral tones, understated botanical or water-drop tactile minimalism',
      lightingSignatureEn: 'crisp airy morning daylight with soft architectural shadow geometry',
    },
    copyTone: {
      toneZh: '理性、克制、诚实呈现成分材质与工艺细节',
    },
    prohibitedElementsEn:
      'NO artificial sparkles, NO gaudy gold gradients, NO chaotic background clutter',
    referenceThumbUrl: '/guides/showcase_jewelry.jpg',
  },
  {
    id: 'dna_apple_precision',
    brandName: '先锋几何 · 钛金工业光影',
    positioningTagline: '对标 Apple / B&O：纯净几何工业台面 · 精准倒角轮廓光 · 现代科技旗舰',
    palette: {
      surfaceHex: '#F5F5F7',
      primaryTextHex: '#111113',
      secondaryTextHex: '#6E6E73',
      accentBgHex: '#111113',
      accentTextHex: '#FFFFFF',
    },
    typography: {
      headingFontFamily: '"SF Pro Display", "Inter", "PingFang SC", sans-serif',
      headingWeight: 700,
      letterSpacing: 0.5,
      layoutAlign: 'center',
      negativeSpaceRuleZh: '旗舰中心对称构图 · 极简无干扰纯净呼吸区',
    },
    visualHammer: {
      summaryZh: '拉丝铝合金、白橡木与微水泥几何空间 · 锐利高光倒角轮廓',
      scenePromptDirectiveEn:
        'Apple & Bang & Olufsen industrial design flagship KV aesthetic: ultra-clean architectural limestone, white oak, and anodized aluminum surfaces, precision geometric composition',
      lightingSignatureEn:
        'museum-grade softbox overhead gradient lighting carving razor-sharp chamfer and material highlights',
    },
    copyTone: {
      toneZh: '极简有力、直击核心设计突破与体验价值',
    },
    prohibitedElementsEn:
      'NO vintage grunge, NO messy cables or clutter, NO cheap sci-fi neon glow',
    referenceThumbUrl: '/guides/showcase_audio.jpg',
  },
];

const STORAGE_KEY = 'lumina_custom_brand_dnas_v1';
const ACTIVE_ID_KEY = 'lumina_active_brand_dna_id_v1';

export function loadSavedCustomBrandDnas(): BrandDnaProfile[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BrandDnaProfile[]) : [];
  } catch {
    return [];
  }
}

export function saveCustomBrandDnas(list: BrandDnaProfile[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 12)));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadActiveBrandDnaId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(ACTIVE_ID_KEY);
  } catch {
    return null;
  }
}

export function saveActiveBrandDnaId(id: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (id) window.localStorage.setItem(ACTIVE_ID_KEY, id);
    else window.localStorage.removeItem(ACTIVE_ID_KEY);
  } catch {
    // Ignore
  }
}
