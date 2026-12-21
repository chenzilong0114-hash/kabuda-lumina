import type { BrandDnaProfile } from '../types/document';

export const DEFAULT_BRAND_DNA_ID = 'dna_lumina_default_clean';

export const MASTER_BRAND_DNA_PRESETS: BrandDnaProfile[] = [
  {
    id: DEFAULT_BRAND_DNA_ID,
    brandName: '默认品牌 DNA · 极简商业质感',
    positioningTagline: '全品类通用默认 KV 基因：暖米洞石柔光 · 克制干净留白 · 纯净无字遮挡',
    palette: {
      surfaceHex: '#F3F0EA',
      primaryTextHex: '#18181B',
      secondaryTextHex: '#52525B',
      accentBgHex: '#18181B',
      accentTextHex: '#FFFFFF',
    },
    typography: {
      headingFontFamily: '"PingFang SC", "Inter", sans-serif',
      headingWeight: 600,
      letterSpacing: 2,
      layoutAlign: 'left',
      negativeSpaceRuleZh: '纯净无文字遮挡构图 · 商业画册级呼吸留白',
    },
    visualHammer: {
      summaryZh: '温润米白洞石与柔雾微水泥台面 · 自然侧逆光真实接触阴影 · 还原商品真实比例与材质',
      scenePromptDirectiveEn:
        'Clean modern flagship e-commerce commercial photography aesthetic: refined warm-ivory travertine and matte alabaster plaster surfaces, calm understated luxury composition, generous uncluttered breathing space, faithful real-world product scale and authentic material texture',
      lightingSignatureEn:
        'soft natural directional studio raking light with crisp realistic contact shadows and zero plastic artificial glare',
    },
    copyTone: {
      toneZh: '干净克制、突出真实材质与设计细节，拒绝浮夸促销叫卖感',
    },
    prohibitedElementsEn:
      'STRICTLY NO floating text, NO Chinese/English typography overlays, NO price badges, NO neon colors, NO cluttered props, NO cheap red promotional stickers',
    defaultShotRoles: ['hero_cover', 'macro_detail', 'model_wearing', 'gift_scene', 'promo_poster'],
    defaultPlatform: 'xiaohongshu_3_4',
    defaultLightingPreset: 'natural_raking',
    defaultLanguage: 'zh',
    defaultIncludeOverlayText: false,
    autoIncludeDetailPage: true,
    defaultDetailChannel: 'taobao_tmall',
    logoPlacement: 'none',
    modelStyleNoteZh: '自然优雅的现代质感模特，服装低饱和纯色不抢商品风头，严格保持商品真实物理大小',
    packagingStyleNoteZh: '浅米色哑光肌理礼盒搭配克制丝带与柔和接触影，避免花哨廉价装饰',
    cameraStyleNoteZh: '哈苏中画幅 80mm 商业静物 + 100mm 工艺微距，真实接触影，拒绝塑料平光',
    compositionRuleZh: '主体居中占画面 58%~65%，四周保留 35% 干净呼吸留白',
    bannedCopyWordsZh: '最、第一、国家级、顶级、绝对、根治、全网最低',
    referenceThumbUrl: '/guides/showcase_jewelry.jpg',
  },
  {
    id: 'dna_marble_silk_jewelry',
    brandName: '云石真丝 · 高奢珠宝',
    positioningTagline: '对标高定珠宝画册：冰裂白玉石台面 + 柔褶香槟真丝 · 120mm 柔润珠光微距',
    palette: {
      surfaceHex: '#F5F0E8',
      primaryTextHex: '#231F1B',
      secondaryTextHex: '#6B6258',
      accentBgHex: '#231F1B',
      accentTextHex: '#F9F5EE',
    },
    typography: {
      headingFontFamily: '"Songti SC", "Didot", "Noto Serif SC", Georgia, serif',
      headingWeight: 600,
      letterSpacing: 3,
      layoutAlign: 'center',
      negativeSpaceRuleZh: '柔光丝绸与云石呼吸留白 · 高奢珠宝纯净无字构图',
    },
    visualHammer: {
      summaryZh: '冰裂纹白玉石底座与柔褶香槟色真丝绸缎 · 120mm 浅景深奶油虚化 · 温润珠光与贵金属火彩',
      scenePromptDirectiveEn:
        'Haute joaillerie editorial KV aesthetic: sculpted translucent white jade & veined Calacatta marble stone plinth draped with luminous champagne-ivory silk satin folds (#F5F0E8, #E7DAC7), refined luxury gallery composition, dreamy 120mm shallow depth-of-field bokeh, radiant pearl & precious metal sheen',
      lightingSignatureEn:
        'soft luminous diffused studio silk-box key light with gentle specular rim highlights and delicate organic silk shadows, zero harsh plastic glare',
    },
    copyTone: {
      toneZh: '优雅隽永、强调天然材质光华与贴肤佩戴气质，克制如高奢珠宝年鉴',
    },
    prohibitedElementsEn:
      'STRICTLY NO floating text, NO price tags, NO neon colors, NO dark cluttered backgrounds, NO cheap promotional stickers',
    defaultShotRoles: ['hero_cover', 'macro_detail', 'model_wearing', 'gift_scene', 'promo_poster'],
    defaultPlatform: 'xiaohongshu_3_4',
    defaultLightingPreset: 'luxury_softbox',
    defaultLanguage: 'zh',
    defaultIncludeOverlayText: false,
    autoIncludeDetailPage: true,
    defaultDetailChannel: 'douyin_xhs',
    logoPlacement: 'packaging_only',
    modelStyleNoteZh: '优雅清冷气质女性，身穿极简米白真丝或亚麻无领上衣，锁骨与修长手指特写，绝不夸大饰品尺寸',
    packagingStyleNoteZh: '象牙白细腻皮纹翻盖珠宝礼盒 + 绒面内托 + 柔和香槟真丝绸带',
    cameraStyleNoteZh: '120mm 高奢珠宝微距浅景深，突出珍珠虹彩与贵金属细腻光泽',
    compositionRuleZh: '主体精巧占画面 52%~60%，留出柔美丝绸褶皱与玉石留白',
    bannedCopyWordsZh: '最、第一、国家级、顶级、绝对、全网最低',
    referenceThumbUrl: '/guides/showcase_jewelry.jpg',
  },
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
    defaultShotRoles: ['hero_cover', 'macro_detail', 'multi_angle', 'size_scale', 'promo_poster'],
    defaultPlatform: 'taobao_1_1',
    defaultLightingPreset: 'crisp_editorial',
    defaultLanguage: 'zh',
    defaultIncludeOverlayText: false,
    autoIncludeDetailPage: true,
    defaultDetailChannel: 'taobao_tmall',
    logoPlacement: 'none',
    cameraStyleNoteZh: '工业设计棚拍 85mm 锐利景深，精准勾勒金属倒角与表面微磨砂肌理',
    compositionRuleZh: '中心对称工业旗舰构图，主体占 62% 左右，背景干净无杂物',
    referenceThumbUrl: '/guides/showcase_audio.jpg',
  },
  {
    id: 'dna_amazon_global_clean',
    brandName: '跨境欧美 · Amazon & TikTok 标准',
    positioningTagline: '对标欧美 DTC 爆款：合规纯白底首图 + 尺寸手握参照 + 欧美阳光自然生活流（默认英文）',
    palette: {
      surfaceHex: '#F7F7F8',
      primaryTextHex: '#111827',
      secondaryTextHex: '#4B5563',
      accentBgHex: '#111827',
      accentTextHex: '#FFFFFF',
    },
    typography: {
      headingFontFamily: '"Inter", "SF Pro Display", -apple-system, sans-serif',
      headingWeight: 700,
      letterSpacing: 0.5,
      layoutAlign: 'left',
      negativeSpaceRuleZh: 'Amazon 合规 85% 主体白底 + 欧美干净信息留白网格',
    },
    visualHammer: {
      summaryZh: '纯白合规棚拍 + 欧美明亮现代家居与自然阳光实拍，真实高转化不浮夸',
      scenePromptDirectiveEn:
        'Clean modern US/EU DTC brand e-commerce photography aesthetic: sunlit Scandinavian-Californian interior neutral limestone and warm oak surfaces, crisp high-trust product clarity, authentic tactile realism built for Amazon US & TikTok Shop conversion',
      lightingSignatureEn:
        'bright airy natural California daylight with clean realistic contact shadows and true-to-life color accuracy',
    },
    copyTone: {
      toneZh: '直接有力、突出核心材质与使用场景痛点，地道欧美英文表达（绝不夹杂中文）',
    },
    prohibitedElementsEn:
      'STRICTLY NO Chinese characters anywhere, NO cluttered promo stickers, NO artificial neon glow, NO fake ruler text overlays',
    defaultShotRoles: [
      'white_bg_clean',
      'hero_cover',
      'macro_detail',
      'size_scale',
      'lifestyle_outdoor',
    ],
    defaultPlatform: 'amazon_white',
    defaultLightingPreset: 'crisp_editorial',
    defaultLanguage: 'en',
    defaultIncludeOverlayText: false,
    autoIncludeDetailPage: true,
    defaultDetailChannel: 'taobao_tmall',
    logoPlacement: 'packaging_only',
    modelStyleNoteZh: '自然亲和的欧美现代生活风格模特，休闲极简穿搭，真实日光肌理',
    packagingStyleNoteZh: '环保极简牛皮/哑白外盒与精致内衬，符合欧美 DTC 开箱审美',
    cameraStyleNoteZh: '50mm/85mm 真实自然光商业实拍，清晰锐利、高信任感',
    compositionRuleZh: '白底主图主体居中占 82%~85%，生活场景主体突出清晰不杂乱',
    bannedCopyWordsZh: 'cure, guaranteed 100%, #1 best in world, FDA approved (unless certified)',
    referenceThumbUrl: '/guides/showcase_skincare.jpg',
  },
];

const STORAGE_KEY = 'lumina_custom_brand_dnas_v1';
const ACTIVE_ID_KEY = 'lumina_active_brand_dna_id_v1';
export const UNLOCKED_BRAND_DNA_SENTINEL = '__unlocked__';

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
    else window.localStorage.setItem(ACTIVE_ID_KEY, UNLOCKED_BRAND_DNA_SENTINEL);
  } catch {
    // Ignore
  }
}

export function resolveInitialDefaultBrandDna(
  customList: BrandDnaProfile[],
): BrandDnaProfile | null {
  const savedId = loadActiveBrandDnaId();
  if (savedId === UNLOCKED_BRAND_DNA_SENTINEL) return null;
  const all = [...customList, ...MASTER_BRAND_DNA_PRESETS];
  if (savedId) {
    const exact = all.find((d) => d.id === savedId);
    if (exact) return exact;
  }
  // Automatically form a Default Brand DNA out of the box (prefer latest custom DNA, else universal clean default)
  return customList[0] ?? MASTER_BRAND_DNA_PRESETS[0] ?? null;
}
