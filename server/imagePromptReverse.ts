/**
 * Lumina Brand DNA Visual Reverse-Engineering Engine
 *
 * Powered by the `LunarXuan/image-prompt-reverse` methodology:
 * 1. 12-Dimension Visual-Evidence Audit (`analysis-framework.md`):
 *    Purpose -> Medium/Category -> Subject Decoupling -> Composition & Negative Space ->
 *    Optical Perspective/DOF -> Lighting Architecture -> Color Palette & Tonal Hierarchy ->
 *    Materiality & Surface Grain -> Spatial Background Layering -> Atmosphere Cues ->
 *    Post-Processing Finish -> Top 3-5 Front-Loaded Visual Anchors.
 * 2. Category-Specific Observation Guides (`category-guides.md`):
 *    Commercial Product Photography / Editorial Fashion Portrait / Graphic KV Poster /
 *    Typography & Logo / Packaging & Unboxing.
 * 3. Style-vs-Subject Decoupling ("借画风或摄影风格"):
 *    Explicitly strips the reference image's original product/subject so applying a
 *    leather-bag brand's DNA to jewelry, skincare, or tea NEVER leaks handbags into new shots.
 * 4. Strict Visual-Evidence Honesty Gate:
 *    - NEVER fabricate unseen camera bodies, lens mm, artist names, or unverified specs.
 *    - NEVER hallucinate Brand DNA from search-engine UI chrome (Bing/Google/login pages/irrelevant pages).
 *    - Translate abstract buzzwords ("高级感", "松弛感", "复古", "电影感") into observable
 *      lighting direction, surface texture, shadow falloff, color temperature, and spacing ratios.
 *    - Express guardrails as concrete POSITIVE visual constraints (first 35 words weighted highest).
 * 5. Iterative Deviation Repair ("根据生成结果修词"):
 *    Compare a generated output against the Brand DNA / reference image, pinpoint top 1-2
 *    visible visual drifts, preserve what worked, and output a surgical prompt patch.
 */

import type {
  BrandDnaProfile,
  DetailChannelStyle,
  EcommercePlatform,
  StudioLightingPreset,
  SuiteRole,
} from '../src/types/document';
import { localMediaCache } from './localMediaCache';

export interface ReverseBrandDnaResult {
  evidenceValid: boolean;
  evidenceWarningZh?: string;
  brandDna: BrandDnaProfile;
  styleBreakdown: {
    brandOrShopName: string;
    visualPositioning: string;
    colorSystemZh: string;
    compositionAndGridZh: string;
    lightingAndPropsZh: string;
    copywritingToneZh: string;
  };
  replyZh: string;
}

export interface ReversePromptRevisionResult {
  topDeviationsZh: string[];
  preservedStrengthsZh: string[];
  patchedPromptEn: string;
  patchedPromptZh: string;
  adviceZh: string;
}

/**
 * Builds the `LunarXuan/image-prompt-reverse` 12-dimension visual-evidence system prompt
 * specialized for Brand DNA extraction & Brand Asset SOP synthesis.
 */
export function buildImagePromptReverseBrandDnaSystemPrompt(opts: {
  sourceMode: 'uploaded_images' | 'browser_research';
  hasUrlContext?: boolean;
}): string {
  const browserGateClause =
    opts.sourceMode === 'browser_research'
      ? `
【零幻觉实证铁律 · 浏览器画面有效性核验】
- 你正在审阅浏览器抓取到的截图/商品图。**先做真伪核验**：
  1) 如果截图主要是搜索引擎白底结果页 UI（如 Bing/Baidu 搜索框、招聘网/知乎文字列表）、登录弹窗/滑块页、或与目标品牌毫不相干的内容，**严禁把搜索页白底灰字编造成品牌 DNA！** 必须把 \`"evidenceValid": false\` 并在 \`"evidenceWarningZh"\` 如实写明“抓取到的页面不是目标品牌的真实视觉图（例如被登录拦截或检索页无关）”，严禁胡编乱造！
  2) 只有当你肉眼真正看到了目标品牌的商品实拍图、主图 KV、海报、门店/旗舰店视觉或详情页画面时，才把 \`"evidenceValid": true\`，且所有颜色、光影、材质、构图、模特风格判断都必须 100% 来自画面中肉眼可见的像素证据（严禁把浏览器地址栏、淘宝红底导航条、搜索框颜色错当成品牌色！）。`
      : `
【零幻觉实证铁律】
- 严格遵循 \`image-prompt-reverse\` 视觉实证原则：只描述你在参考图里**亲眼可见**的构图、光影、色相明度、表面肌理、空间层次与后期质感。
- 严禁脑补未出现的相机型号（如 Hasselblad / Leica）、焦段数字或艺术家名字——改为描述肉眼可见的光学效果（如“浅景深柔和虚化、极微弱空间透视压缩、自然胶片微粒”）。`;

  return `你是结合 **\`LunarXuan/image-prompt-reverse\`（12 维视觉实证提示词逆向拆解方法论）** 与 **4A 品牌全案视觉总监** 的首席品牌 DNA 逆向架构师。

你的核心任务不是写空泛的形容词（如“极简高级感、温柔氛围、精致光影”），而是像法医一样逐层逆向拆解参考图的**可迁移视觉基因（Style-Only Transfer / 借画风、借布光、借构图）**，输出可直接驱动生图模型（banana-3 / FLUX.2）和品牌资产库的完整 Brand DNA 2.0 规范！
${browserGateClause}

## 核心逆向拆解方法论（\`LunarXuan/image-prompt-reverse\` 12 维实证流程）
请先在脑中完成以下 12 维逐项核验，再输出严格 JSON：
1. **用途定位（Purpose）**：电商主图 KV / 详情页视觉 / 品牌 Lookbook / 包装开箱。
2. **品类与媒介判定（Category Guide）**：判定属于「商业产品摄影 / 时尚人像大片 / 平面海报 KV / 包装质感」并重点提取对应维度的可见特征。
3. **【最关键】风格与原主体彻底剥离（Subject Decoupling）**：
   - 识别参考图里原本拍的是什么商品/人物（记录在 \`decoupledSubjectNoteZh\`），然后将其**彻底剔除**！
   - \`scenePromptDirectiveEn\` 和 \`reverseStylePromptZh\` 中**绝对禁止写死原图的具体商品**（例如原图是托特包，不要把 "leather tote bag" 写进通用品牌风格提示词；必须写成面向任意新品的通用摄影棚/场景/光影/色调/质感语法，确保这套品牌 DNA 拿去拍珠宝、护肤品、服装或包袋都能精准复用！）。
4. **构图与留白法则（Composition & Negative Space）**：主体占屏比例（如 38%-48%）、重心位置（居中/三分线偏右）、呼吸留白区方向与比例、机位视角（平视/微俯 15°/俯拍平铺）。
5. **透视与景深光学证据（Optical Depth）**：可见的景深虚化程度、焦平面锐度与背景层次衰减（不瞎编镜头型号）。
6. **布光架构拆解（Lighting Signature）**：主光方向（如左侧 45° 窗光 / 顶部大面积柔光箱）、软硬程度、阴影边缘羽化度、暗部补光比例、色温冷暖倾向、高光滚落特征（哑光柔化 vs 锐利镜面高光）。
7. **色彩体系与明度层级（Color Hierarchy）**：从主体背景、台面、阴影与点缀物中提取真实十六进制色值（\`surfaceHex\` / \`primaryTextHex\` / \`secondaryTextHex\` / \`accentBgHex\` / \`accentTextHex\`），说明饱和度区间与色调冷暖关系；确保文字与背景具备 >= 4.5:1 的高对比可读性。
8. **材质与触感表面（Materiality & Props）**：肉眼可见的标志性承托材质与表面肌理（如粗孔天然洞石、哑光暖灰微水泥、深色原木纹、未漂白细亚麻、拉丝哑光金属、深红漆面石材等）。
9. **空间层次与背景纵深（Background Layering）**：前景 / 主体台面 / 背景墙的层次关系与简洁度。
10. **可见氛围线索（Atmosphere Cues）**：只写可见物理光源/投影效果（如窗格斜影、柔和植物投影、空气微雾），不堆玄学词。
11. **后期调色与画质收口（Post-Processing Finish）**：哑光胶片微粒、高光压暗克制感、暗部暖灰抬升、商业级去杂修图风格。
12. **Top 3–5 视觉锚点前置（Front-Loaded Visual Anchors）**：
    - 现代生图模型对前 35 个英文词权重最高！\`scenePromptDirectiveEn\` 必须把**最决定辨识度的 3–5 个视觉锚点放在最开头**（例如主体台面材质 + 主光方向/质地 + 标志色温色调 + 构图留白），用具体可见的正面描述替代抽象空词（例如把“松弛高级感”翻译成 "warm matte travertine stone surface, soft 45-degree diffused afternoon window light with long feathered shadows, 40% uncluttered ivory negative space, muted low-saturation earthy beige-and-walnut color grading, subtle analog film grain"）。

## 输出要求
只输出纯 JSON（不要任何 markdown 代码块包裹，不要额外解释）：
{
  "evidenceValid": true,
  "evidenceWarningZh": "",
  "replyZh": "2-3句简洁自然的大白话：用具体可见的画面证据（配色/光线/台面材质/构图留白）讲清拆解出的品牌视觉核心，并明确说明已按 image-prompt-reverse 剥离原商品、沉淀为可直接复用的品牌 DNA 资产。",
  "styleBreakdown": {
    "brandOrShopName": "品牌或店铺风格名",
    "visualPositioning": "一句话精准概括该品牌视觉定位（18-30字）",
    "colorSystemZh": "具体可见配色拆解（主背景色值、饱和度明度层级、对比关系）",
    "compositionAndGridZh": "具体可见构图、机位视角、主体占屏比与留白规则",
    "lightingAndPropsZh": "具体可见布光方向/阴影软硬、标志台面材质与克制道具",
    "copywritingToneZh": "品牌文案语调与卖点叙事风格"
  },
  "brandDna": {
    "brandName": "品牌 DNA 名称（如用户指定或品牌名 + 核心风格短语）",
    "brandEnglishName": "英文品牌名或视觉系列英文标识（若无则拟定契合的克制英文名）",
    "brandSloganZh": "一句符合该品牌调性的中文主视觉 Slogan（8-18字）",
    "positioningTagline": "一句话 KV 视觉定位标签（18-28字）",
    "targetAudienceZh": "核心目标客群画像（12-25字）",
    "palette": {
      "surfaceHex": "#RRGGBB",
      "primaryTextHex": "#RRGGBB",
      "secondaryTextHex": "#RRGGBB",
      "accentBgHex": "#RRGGBB",
      "accentTextHex": "#RRGGBB"
    },
    "typography": {
      "style": "serif" | "sans",
      "headingWeight": 500 | 600 | 700,
      "letterSpacing": 2,
      "layoutAlign": "left" | "center",
      "negativeSpaceRuleZh": "具体留白与网格规范，如『40% 暖米白呼吸留白 · 主体居中占屏 42%』"
    },
    "visualHammer": {
      "summaryZh": "3-5 个核心视觉锚点的中文精炼总结（具体到材质/光影/色调）",
      "scenePromptDirectiveEn": "Front-loaded English style-transfer prompt (60-110 words) starting with the top 3-5 visual anchors, strictly stripped of the original reference product so it works for ANY new product, using concrete visible lighting, surface materiality, composition negative-space ratio, color grading, and finish — NO buzzwords, NO invented camera brands.",
      "lightingSignatureEn": "Concrete English lighting breakdown (key light direction, diffuser softness, fill ratio, shadow falloff, color temperature, specular control)"
    },
    "reverseVisualAnchors": [
      "视觉锚点1（如：暖米白哑光无影台面 + 粗孔天然洞石肌理）",
      "视觉锚点2（如：左侧 45° 漫射自然窗光 + 轻盈羽化接触阴影）",
      "视觉锚点3（如：低饱和大地灰棕与暖白主色调 + 40% 顶部呼吸留白）",
      "视觉锚点4（如：克制哑光胶片颗粒感 + 零杂乱贴片纯净画面）"
    ],
    "reverseAnalysisZh": {
      "categoryZh": "判定参考图视觉品类（如：商业产品静物摄影 + 品牌生活流 KV）",
      "lightingEvidenceZh": "肉眼可见的主光方向、软硬程度、阴影边缘与高光特征",
      "colorHierarchyZh": "肉眼可见的主色/辅助色/点缀色分布与明度饱和度层级",
      "materialityEvidenceZh": "肉眼可见的背景/台面/织物/石材/金属表面肌理特征",
      "compositionEvidenceZh": "肉眼可见的视角、景深层次、主体占屏比与留白位置",
      "postProcessingEvidenceZh": "肉眼可见的影调倾向、对比度控制、颗粒质感与精修收口",
      "decoupledSubjectNoteZh": "明确说明已从参考图中剥离的原商品/原模特内容，确保本 DNA 可迁移至任何新品"
    },
    "reverseStylePromptZh": "可直接复用的中文【纯风格/布光/场景】提示词模板（用「{{商品主体}}」代替具体产品）",
    "modelStyleNoteZh": "与该品牌视觉高度一致的专属模特人设、气质、年龄段、妆发穿搭与松弛姿态规范（用于一键生成/锁定品牌固定模特图控制！）",
    "packagingStyleNoteZh": "与该品牌调性一致的礼盒/包装/开箱道具材质与配色规范",
    "cameraStyleNoteZh": "镜头景深、胶片颗粒、影调曲线与画面克制感控制说明（描述可见光学效果）",
    "compositionRuleZh": "主图与详情页通用构图比例、留白边界与焦点锁定规范",
    "customDirectiveZh": "面向主图与详情页的附加执行硬规则（如杜绝促销贴纸、细节真实不塑料）",
    "bannedCopyWordsZh": "该品牌绝对禁用的叫卖/低质词汇（用顿号分隔，如：爆款、疯抢、全网最低、9.9包邮、清仓大甩卖）",
    "defaultPlatform": "xiaohongshu_3_4" | "taobao_1_1" | "douyin_9_16" | "amazon_white",
    "defaultLightingPreset": "luxury_softbox" | "natural_raking" | "sunlit_dappled" | "crisp_editorial",
    "defaultDetailChannel": "taobao_tmall" | "douyin_xhs",
    "shotStyleNotes": {
      "hero_cover": "主图封面具体布光/台面/留白执行指引",
      "macro_craft": "微距工艺特写具体焦点/光影/肌理执行指引",
      "wearing_scene": "真人上身/生活场景具体模特穿搭/自然光/比例执行指引",
      "packaging_mood": "礼盒氛围/开箱质感具体包装材质与构图指引"
    },
    "copyTone": {
      "toneZh": "品牌文案语调特征"
    },
    "prohibitedElementsEn": "Positive & negative visual guardrails in English preventing style drift (no cluttered promo badges, no harsh flash glare, no oversaturated neon, etc.)"
  }
}`;
}

/**
 * Normalizes a raw LLM JSON response from `image-prompt-reverse` into a complete,
 * locally-cached, disk-clean `ReverseBrandDnaResult`.
 */
export function normalizeReverseBrandDnaPayload(params: {
  parsed: Record<string, unknown>;
  fallbackProfile: BrandDnaProfile;
  brandNameHint?: string;
  referenceThumbUrl?: string;
  referenceImageUrls?: string[];
  idPrefix?: 'dna_custom' | 'dna_link';
}): ReverseBrandDnaResult {
  const {
    parsed,
    fallbackProfile,
    brandNameHint,
    referenceThumbUrl,
    referenceImageUrls,
    idPrefix = 'dna_custom',
  } = params;

  const evidenceValid = parsed.evidenceValid !== false;
  const evidenceWarningZh =
    typeof parsed.evidenceWarningZh === 'string' && parsed.evidenceWarningZh.trim()
      ? parsed.evidenceWarningZh.trim()
      : undefined;

  const bd = (
    parsed.brandDna && typeof parsed.brandDna === 'object' ? parsed.brandDna : parsed
  ) as Record<string, unknown>;
  const pal = (bd.palette ?? {}) as Record<string, unknown>;
  const typo = (bd.typography ?? {}) as Record<string, unknown>;
  const vh = (bd.visualHammer ?? {}) as Record<string, unknown>;
  const ct = (bd.copyTone ?? {}) as Record<string, unknown>;
  const ra = (bd.reverseAnalysisZh ?? {}) as Record<string, unknown>;
  const sb = (parsed.styleBreakdown ?? {}) as Record<string, unknown>;

  const hexOr = (val: unknown, fb: string) =>
    typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim()) ? val.trim().toUpperCase() : fb;
  const strOr = (val: unknown, fb?: string) =>
    typeof val === 'string' && val.trim() ? val.trim() : fb;

  const isSerif = typo.style === 'serif';

  // Persist ALL Brand DNA reference photos (1–3) to local disk cache so they stay lightweight
  // in JSON AND can be passed straight into banana-3 as STRICT STYLE-ONLY visual references!
  const persistCleanRef = (raw?: string): string | undefined => {
    if (!raw || typeof raw !== 'string') return undefined;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith('data:image/svg+xml')) return undefined;
    if (trimmed.startsWith('data:image/')) {
      const persisted = localMediaCache.persistDataUrl(trimmed);
      return persisted?.localUrl ?? trimmed;
    }
    return trimmed;
  };
  const cleanRefList = Array.from(
    new Set(
      [...(referenceImageUrls ?? []), referenceThumbUrl]
        .map((u) => persistCleanRef(u))
        .filter((u): u is string => Boolean(u)),
    ),
  ).slice(0, 3);
  const cleanThumbUrl = cleanRefList[0] ?? persistCleanRef(referenceThumbUrl);

  const validPlatforms: EcommercePlatform[] = [
    'xiaohongshu_3_4',
    'taobao_1_1',
    'douyin_9_16',
    'amazon_white',
  ];
  const validLightings: StudioLightingPreset[] = [
    'luxury_softbox',
    'natural_raking',
    'sunlit_dappled',
    'crisp_editorial',
  ];
  const validChannels: DetailChannelStyle[] = ['taobao_tmall', 'douyin_xhs'];

  const defaultPlatform = validPlatforms.includes(bd.defaultPlatform as EcommercePlatform)
    ? (bd.defaultPlatform as EcommercePlatform)
    : (fallbackProfile.defaultPlatform ?? 'xiaohongshu_3_4');
  const defaultLightingPreset = validLightings.includes(
    bd.defaultLightingPreset as StudioLightingPreset,
  )
    ? (bd.defaultLightingPreset as StudioLightingPreset)
    : (fallbackProfile.defaultLightingPreset ?? 'natural_raking');
  const defaultDetailChannel = validChannels.includes(
    bd.defaultDetailChannel as DetailChannelStyle,
  )
    ? (bd.defaultDetailChannel as DetailChannelStyle)
    : (fallbackProfile.defaultDetailChannel ?? 'taobao_tmall');

  const rawShotNotes =
    bd.shotStyleNotes && typeof bd.shotStyleNotes === 'object'
      ? (bd.shotStyleNotes as Record<string, unknown>)
      : {};
  const shotStyleNotes: Partial<Record<SuiteRole, string>> = {};
  for (const role of [
    'hero_cover',
    'macro_craft',
    'wearing_scene',
    'packaging_mood',
    'selling_poster',
    'white_bg',
    'spec_scale',
  ] as SuiteRole[]) {
    if (typeof rawShotNotes[role] === 'string' && rawShotNotes[role].trim()) {
      shotStyleNotes[role] = rawShotNotes[role].trim();
    }
  }

  const reverseVisualAnchors = Array.isArray(bd.reverseVisualAnchors)
    ? bd.reverseVisualAnchors
        .map((x) => String(x ?? '').trim())
        .filter(Boolean)
        .slice(0, 6)
    : undefined;

  const reverseAnalysisZh =
    ra && Object.keys(ra).length > 0
      ? {
          categoryZh: strOr(ra.categoryZh, '商业视觉摄影')!,
          lightingEvidenceZh: strOr(ra.lightingEvidenceZh, strOr(sb.lightingAndPropsZh, '自然柔和影棚布光')!)!,
          colorHierarchyZh: strOr(ra.colorHierarchyZh, strOr(sb.colorSystemZh, '克制低饱和品牌色板')!)!,
          materialityEvidenceZh: strOr(ra.materialityEvidenceZh, strOr(vh.summaryZh, '天然质感承托台面')!)!,
          compositionEvidenceZh: strOr(ra.compositionEvidenceZh, strOr(sb.compositionAndGridZh, '主体聚焦并保留呼吸留白')!)!,
          postProcessingEvidenceZh: strOr(ra.postProcessingEvidenceZh, '商业级自然影调与细微胶片收口')!,
          decoupledSubjectNoteZh: strOr(ra.decoupledSubjectNoteZh, '已剥离参考图原商品主体，仅保留可迁移的品牌光影、色板、材质与构图规范')!,
        }
      : undefined;

  const brandName =
    brandNameHint?.trim() ||
    strOr(bd.brandName) ||
    strOr(sb.brandOrShopName) ||
    fallbackProfile.brandName;

  const brandDna: BrandDnaProfile = {
    id: `${idPrefix}_${Date.now().toString(36)}`,
    brandName,
    brandEnglishName: strOr(bd.brandEnglishName),
    brandSloganZh: strOr(bd.brandSloganZh),
    positioningTagline:
      strOr(bd.positioningTagline) ||
      strOr(sb.visualPositioning) ||
      fallbackProfile.positioningTagline,
    targetAudienceZh: strOr(bd.targetAudienceZh),
    palette: {
      surfaceHex: hexOr(pal.surfaceHex, fallbackProfile.palette.surfaceHex),
      primaryTextHex: hexOr(pal.primaryTextHex, fallbackProfile.palette.primaryTextHex),
      secondaryTextHex: hexOr(pal.secondaryTextHex, fallbackProfile.palette.secondaryTextHex),
      accentBgHex: hexOr(pal.accentBgHex, fallbackProfile.palette.accentBgHex),
      accentTextHex: hexOr(pal.accentTextHex, fallbackProfile.palette.accentTextHex),
    },
    typography: {
      headingFontFamily: isSerif
        ? '"Songti SC", "STSong", "Noto Serif SC", Georgia, serif'
        : '"PingFang SC", "Inter", sans-serif',
      headingWeight: Number(typo.headingWeight) || 600,
      letterSpacing: Math.max(0.5, Math.min(8, Number(typo.letterSpacing) || 2)),
      layoutAlign: typo.layoutAlign === 'center' ? 'center' : 'left',
      negativeSpaceRuleZh:
        strOr(typo.negativeSpaceRuleZh) || fallbackProfile.typography.negativeSpaceRuleZh,
    },
    visualHammer: {
      summaryZh: strOr(vh.summaryZh) || fallbackProfile.visualHammer.summaryZh,
      scenePromptDirectiveEn:
        strOr(vh.scenePromptDirectiveEn) || fallbackProfile.visualHammer.scenePromptDirectiveEn,
      lightingSignatureEn:
        strOr(vh.lightingSignatureEn) || fallbackProfile.visualHammer.lightingSignatureEn,
    },
    copyTone: {
      toneZh: strOr(ct.toneZh) || strOr(sb.copywritingToneZh) || fallbackProfile.copyTone.toneZh,
    },
    prohibitedElementsEn:
      strOr(bd.prohibitedElementsEn) || fallbackProfile.prohibitedElementsEn,
    modelStyleNoteZh: strOr(bd.modelStyleNoteZh),
    packagingStyleNoteZh: strOr(bd.packagingStyleNoteZh),
    cameraStyleNoteZh: strOr(bd.cameraStyleNoteZh),
    compositionRuleZh: strOr(bd.compositionRuleZh) || strOr(sb.compositionAndGridZh),
    customDirectiveZh: strOr(bd.customDirectiveZh),
    bannedCopyWordsZh: strOr(bd.bannedCopyWordsZh),
    defaultPlatform,
    defaultLightingPreset,
    defaultDetailChannel,
    defaultIncludeOverlayText: false,
    ...(Object.keys(shotStyleNotes).length > 0 ? { shotStyleNotes } : {}),
    ...(reverseVisualAnchors && reverseVisualAnchors.length > 0 ? { reverseVisualAnchors } : {}),
    ...(reverseAnalysisZh ? { reverseAnalysisZh } : {}),
    ...(strOr(bd.reverseStylePromptZh) ? { reverseStylePromptZh: strOr(bd.reverseStylePromptZh) } : {}),
    isCustomExtracted: true,
    referenceThumbUrl: cleanThumbUrl,
    ...(cleanRefList.length > 0 ? { referenceImageUrls: cleanRefList } : {}),
  };

  const styleBreakdown = {
    brandOrShopName: strOr(sb.brandOrShopName, brandDna.brandName)!,
    visualPositioning: strOr(sb.visualPositioning, brandDna.positioningTagline)!,
    colorSystemZh: strOr(
      sb.colorSystemZh,
      reverseAnalysisZh?.colorHierarchyZh ??
        `主背景 ${brandDna.palette.surfaceHex} · 主标题 ${brandDna.palette.primaryTextHex} · 强调色 ${brandDna.palette.accentBgHex}`,
    )!,
    compositionAndGridZh: strOr(
      sb.compositionAndGridZh,
      reverseAnalysisZh?.compositionEvidenceZh ?? brandDna.typography.negativeSpaceRuleZh,
    )!,
    lightingAndPropsZh: strOr(
      sb.lightingAndPropsZh,
      reverseAnalysisZh?.lightingEvidenceZh ?? brandDna.visualHammer.summaryZh,
    )!,
    copywritingToneZh: strOr(sb.copywritingToneZh, brandDna.copyTone.toneZh)!,
  };

  const replyZh =
    strOr(parsed.replyZh) ||
    strOr(parsed.reply) ||
    `已按 12 维视觉实证逆向拆解（image-prompt-reverse）剥离原商品主体，沉淀专属品牌 DNA「${brandDna.brandName}」并同步写入品牌资产库。`;

  return {
    evidenceValid,
    evidenceWarningZh,
    brandDna,
    styleBreakdown,
    replyZh,
  };
}

/**
 * Builds the `LunarXuan/image-prompt-reverse` iterative refinement prompt
 * ("根据生成结果修词"): compares Reference/Brand DNA vs. Generated Output and patches only the drift.
 */
export function buildIterativePromptRevisionSystemPrompt(): string {
  return `你是精通 \`LunarXuan/image-prompt-reverse\` 迭代修词法（"根据生成结果修词"）的商业视觉提示词修正专家。

你将对比两张图：
- **图 1（目标参考图 / 品牌 DNA 标杆）**
- **图 2（当前 AI 生成结果）**
以及用户对偏差的反馈。

## 修词铁律
1. **只挑最明显的 1–2 个视觉偏差**（如光影方向偏硬、色温过黄/偏暗、台面材质塑料感、主体比例过大、背景留白不足），绝不推倒重写！
2. **明确保留已经做对的稳定项**（如商品结构准确、主体居中干净）。
3. **正面视觉表达优先**：把要改的偏差写成具体、肉眼可见的英文正面画面约束，并置于提示词前 35 词之内。
4. 只输出纯 JSON：
{
  "topDeviationsZh": ["最核心偏差1", "最核心偏差2"],
  "preservedStrengthsZh": ["保留的优点1", "保留的优点2"],
  "patchedPromptEn": "Surgically revised English prompt placing the 1-2 concrete visual fixes front-loaded while preserving working anchors",
  "patchedPromptZh": "修正后的中文可读版拍摄指令",
  "adviceZh": "1-2句大白话告诉用户改了哪一处、为什么这样改会更接近目标品牌质感"
}`;
}
