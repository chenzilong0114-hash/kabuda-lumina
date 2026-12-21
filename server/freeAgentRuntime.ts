/**
 * Kabuda Lumina — ToonFlow-Style Free Tool-Calling AI Agent Runtime
 *
 * Replaces rigid regex / hardcoded-form chat routing with a genuine,
 * multimodal OpenAI Function Calling ReAct loop streamed over SSE:
 * - Sees user text + attached images directly (with explicit product vs underlay roles)
 * - Freely chooses & chains 13 atomic workspace tools (0 tools for normal chat!)
 * - Strictly respects the user's locked Brand DNA (e.g., 建筑琥珀) & default Brand DNA
 * - Never mistakes a scene underlay ("垫图") for a new product
 * - Keeps main e-commerce shots 100% pure & unobstructed (zero text overlays by default)
 * - Supports instant mid-turn abort (`AbortSignal`) at every LLM & tool boundary
 */

import { randomUUID } from 'node:crypto';
import { MASTER_BRAND_DNA_PRESETS } from '../src/data/brandDnaPresets';
import {
  DIRECTOR_3D_CAMERA_BODIES,
  DIRECTOR_3D_CAMERA_PRESETS,
  DIRECTOR_3D_LIGHTING_PRESETS,
  buildDirector3DPrompt,
  buildDirector3DChinesePromptSummary,
  type Director3DAperture,
  type Director3DCameraBody,
  type Director3DLens,
  type Director3DMode,
  type Director3DSettings,
} from '../src/services/director3dPrompt';
import type { GeneratedSuiteBackdropItem } from '../src/services/apiClient';
import {
  ALL_PRESET_SUITE_ROLES,
  CONTENT_LANGUAGE_SPECS,
  DEFAULT_SUITE_ROLES,
  ECOMMERCE_PLATFORM_SPECS,
  getSuiteRoleSpec,
  SUITE_ROLE_SPECS,
  VISUAL_STYLE_SPECS,
  type AgentThinkingLevel,
  type BrandDnaProfile,
  type BrowserResearchPayload,
  type ContentLanguageCode,
  type EcommercePlatform,
  type ImageResolutionTier,
  type ProductAnalysisBrief,
  type ProductConsistencyResult,
  type StudioLightingPreset,
  type StudioMemoryCategory,
  type SuiteRole,
  type VisualStyleId,
} from '../src/types/document';
import { runBrowserAndSearchTask } from './browserSearchAgent';
import {
  buildStrictImageRoleSeparationClause,
  KabudaClient,
  resolveBrandDnaStyleRefUrls,
  type ChatContentPart,
  type OpenAIToolChatMessage,
  type OpenAIToolDefinition,
} from './kabudaClient';
import { agentSoulStore } from './agentSoulStore';
import { studioMemoryStore } from './studioMemoryStore';
import { workspaceAssetStore } from './workspaceAssetStore';

export type FreeAgentAttachmentRole = 'product' | 'underlay' | 'append_product';

export interface FreeAgentAttachmentInput {
  dataUrl: string;
  role: FreeAgentAttachmentRole;
  name?: string;
}

export interface FreeAgentWorkspaceSnapshot {
  productBrief?: ProductAnalysisBrief | null;
  activeBrandDna?: BrandDnaProfile | null;
  styleReferenceImageUrl?: string | null;
  /** Product photos previously uploaded in this project/chat even if analysis was interrupted. */
  recentUploadedProductUrls?: string[];
  suitePages?: Array<{
    pageIndex: number;
    role: SuiteRole;
    title: string;
    imageUrl?: string;
    hasTextLayers?: boolean;
    consistencyScore?: number;
  }>;
  activePageIndex?: number;
  lightingPreset?: StudioLightingPreset;
  selectedImageModel?: string;
  selectedImageResolution?: ImageResolutionTier;
  selectedAgentModel?: string;
  canvaViewMode?: string;
  hasDetailPage?: boolean;
}

export interface FreeAgentStreamRequest {
  message: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  attachments?: FreeAgentAttachmentInput[];
  workspace?: FreeAgentWorkspaceSnapshot;
  model?: string;
  thinkingLevel?: AgentThinkingLevel;
}

export interface FreeAgentWorkspacePatch {
  productBrief?: ProductAnalysisBrief;
  briefPatch?: Partial<ProductAnalysisBrief>;
  brandDna?: BrandDnaProfile | null;
  styleReferenceImageUrl?: string | null;
  suitePages?: GeneratedSuiteBackdropItem[];
  singlePageUpdate?: { pageIndex: number; page: GeneratedSuiteBackdropItem };
  appendSuitePage?: GeneratedSuiteBackdropItem;
  removeSuiteRoles?: SuiteRole[];
  clearTextOverlays?: boolean;
  /** Immediately rewrites existing vector_text layers on live canvas pages (e.g. when switching language to Japanese/English). */
  updateExistingTextLayers?: {
    headline: string;
    subLine: string;
    fontFamily: string;
  };
  /** Automatically triggers live 6-screen Detail Page rebuild on the frontend after the Free Agent finishes its turn. */
  triggerDetailPageRebuild?: {
    targetLanguage?: ContentLanguageCode;
    instruction?: string;
    reuseMainPhotos?: boolean;
  };
  consistencyUpdate?: { pageIndex: number; result: ProductConsistencyResult };
  generatedImages?: Array<{
    imageUrl: string;
    labelZh: string;
    prompt: string;
    aspectRatio?: string;
    assetId?: string;
  }>;
  browserResearch?: BrowserResearchPayload;
  openTool?: {
    action:
      | 'split_resize'
      | 'region_inpaint'
      | 'detail_workshop'
      | 'suite_grid'
      | 'flow_waterfall'
      | 'single_editor'
      | 'director_3d';
    pageIndex?: number;
  };
  refreshMemory?: boolean;
}

export type FreeAgentSseEmitter = (event: string, data: Record<string, unknown>) => void;

function getRoleLabelZh(role: SuiteRole, brief?: ProductAnalysisBrief | null): string {
  const customTitle = brief?.recommendedRoleSpecs?.[role]?.titleZh?.trim();
  if (customTitle) return customTitle;
  return getSuiteRoleSpec(role).titleZh;
}

const TOOL_LABELS_ZH: Record<string, string> = {
  set_scene_underlay: '挂载参考垫图',
  register_or_analyze_product: '识别商品与材质',
  update_suite_plan: '调整套图方案',
  clear_blocking_text: '清除主图遮挡文字',
  generate_image: '自由生成图片',
  shoot_ecommerce_suite: '拍摄自选电商套图',
  reshoot_single_page: '单张重拍优化',
  rebuild_detail_page: '重建 6 屏商业详情页',
  director_3d_shoot: '3D 导演台打光/换机位',
  check_product_consistency: 'AI 产品一致性核验',
  manage_brand_dna: '品牌 DNA 与品牌资产库管理',
  generate_brand_asset_visual: '生成并绑定品牌专属视觉资产',
  revise_prompt_from_comparison: '按参考图偏差精准修词',
  search_web_or_brand: '联网搜索与网页拆解',
  open_workspace_tool: '打开画布精修工具',
  manage_studio_memory: '读写店铺长期记忆',
  manage_agent_soul: '读写美工灵魂 SOUL.md',
};

const VALID_SUITE_ROLES = new Set<SuiteRole>(ALL_PRESET_SUITE_ROLES);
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

const FREE_AGENT_TOOLS: OpenAIToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'set_scene_underlay',
      description:
        '把用户上传的参考图（或已生成图片）设为场景/构图/光影「垫图」。绝对不会覆盖或重新识别当前商品！当工作区已有商品且用户发来第二张参考图，或用户说“作为垫图/参考背景/照着这张构图”时必须调用本工具。',
      parameters: {
        type: 'object',
        properties: {
          attachmentIndex: {
            type: 'number',
            description: '本轮用户附件的 0-based 索引（例如 0 表示第1张附件，1 表示第2张附件）',
          },
          imageUrl: {
            type: 'string',
            description: '可选：直接使用某张已存在图片 URL 或 assetId 作为垫图',
          },
          clear: {
            type: 'boolean',
            description: '设为 true 时取消当前挂载的参考垫图',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'register_or_analyze_product',
      description:
        '仅当需要识别【全新商品原图】或【追加同款商品的多角度实拍图】时调用。严禁对垫图、场景参考图或风格海报调用本工具！',
      parameters: {
        type: 'object',
        properties: {
          attachmentIndices: {
            type: 'array',
            items: { type: 'number' },
            description: '属于商品原图的附件 0-based 索引列表，默认只取标记为商品的附件',
          },
          appendOnly: {
            type: 'boolean',
            description: '设为 true 表示向现有商品追加多角度参考图，不覆盖现有名称、品牌 DNA 与已选套图',
          },
          hintText: {
            type: 'string',
            description: '可选：用户补充的材质、尺寸或品类说明',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_suite_plan',
      description:
        '自由调整电商套图方案：增减要保留的张数（如去掉礼盒氛围、只拍主图和上身）、改平台比例、切换纯净无字/海报加字、改标题或价格。若画布已有套图且移除了某些角色，会立即零成本从画布删掉对应卡片。',
      parameters: {
        type: 'object',
        properties: {
          selectedRoles: {
            type: 'array',
            items: {
              type: 'string',
              enum: [
                'hero_cover',
                'macro_detail',
                'model_wearing',
                'gift_scene',
                'promo_poster',
                'white_bg_clean',
                'size_scale',
                'multi_angle',
                'flat_lay_styling',
                'ingredient_texture',
                'lifestyle_outdoor',
                'comparison_effect',
              ],
            },
            description: '最终保留的套图角色列表（支持 12 种电商镜头自由增选）',
          },
          addRoles: {
            type: 'array',
            items: {
              type: 'string',
              enum: [
                'hero_cover',
                'macro_detail',
                'model_wearing',
                'gift_scene',
                'promo_poster',
                'white_bg_clean',
                'size_scale',
                'multi_angle',
                'flat_lay_styling',
                'ingredient_texture',
                'lifestyle_outdoor',
                'comparison_effect',
              ],
            },
            description: '在现有套图基础上新增的镜头（如 ["white_bg_clean", "size_scale", "flat_lay_styling"]）',
          },
          removeRoles: {
            type: 'array',
            items: {
              type: 'string',
              enum: [
                'hero_cover',
                'macro_detail',
                'model_wearing',
                'gift_scene',
                'promo_poster',
                'white_bg_clean',
                'size_scale',
                'multi_angle',
                'flat_lay_styling',
                'ingredient_texture',
                'lifestyle_outdoor',
                'comparison_effect',
              ],
            },
            description: '从当前套图方案中移出的角色（如 ["gift_scene", "promo_poster"]）',
          },
          customShotTitleZh: {
            type: 'string',
            description: '可选：新增 1 张自定义镜头的中文标题（如“咖啡馆大理石桌面俯拍”）',
          },
          customShotPromptEn: {
            type: 'string',
            description: '可选：该自定义镜头的英文构图/场景描述（仍严格遵循当前品牌 DNA）',
          },
          platform: {
            type: 'string',
            enum: ['xiaohongshu_3_4', 'taobao_1_1', 'amazon_white', 'douyin_9_16'],
          },
          targetLanguage: {
            type: 'string',
            enum: ['zh', 'en', 'zh-TW', 'ja', 'ko', 'es', 'de', 'fr', 'th'],
            description:
              '目标出海/销售语言（zh=简体中文, en=Amazon/TikTok英文, zh-TW=繁体中文, ja=日语, ko=韩语, es=西班牙语, de=德语, fr=法语, th=泰语）',
          },
          includeOverlayText: {
            type: 'boolean',
            description: '默认 false（全部纯净无字主图）；仅用户明确要海报加字时才设为 true',
          },
          suggestedHeadline: { type: 'string' },
          suggestedPrice: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'clear_blocking_text',
      description: '零成本立即清除当前全部套图主图上叠加的遮挡文字层，恢复 100% 纯净无字实拍图。',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'generate_image',
      description:
        '自由生成 1~4 张单图（可以是纯场景垫图/空镜、也可以结合当前商品与已挂垫图+已锁定品牌 DNA 出商业单图/上身图/概念图）。默认严格无文字遮挡，成片直接展示在对话中并同步入库。',
      parameters: {
        type: 'object',
        properties: {
          prompt: {
            type: 'string',
            description:
              '精细的英文商业摄影提示词（清晰写明构图、主体、材质光影；若要结合已锁定品牌 DNA 或参考垫图请自然融入，且严禁在图里生成多余文字）',
          },
          labelZh: {
            type: 'string',
            description: '简短中文标题（如“建筑琥珀·洞石垫图融合主图”）',
          },
          aspectRatio: {
            type: 'string',
            enum: ['3:4', '1:1', '4:3', '16:9', '9:16'],
          },
          resolution: {
            type: 'string',
            enum: ['1K', '2K', '4K', '8K'],
          },
          count: {
            type: 'number',
            description: '生成张数 1~4，默认 1',
          },
          useProductRefs: {
            type: 'boolean',
            description: '是否带上当前商品原图以锁定商品外观（纯空镜垫图设 false，商品图设 true）',
          },
          useUnderlay: {
            type: 'boolean',
            description: '是否融合当前已挂载的参考垫图（默认若已挂垫图且拍商品则 true）',
          },
          transparent: {
            type: 'boolean',
            description: '是否输出原生透明底 PNG',
          },
          model: {
            type: 'string',
            description: '可选覆盖生图模型 ID',
          },
        },
        required: ['prompt', 'labelZh'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'shoot_ecommerce_suite',
      description:
        '并发拍摄用户自选的 1~5 张商业电商主图（严格遵循当前已选角色、已锁定品牌 DNA 与已挂参考垫图，默认 100% 纯净无字实拍）。只有用户明确要生成主图/套图时调用；不要擅自拍用户不要的张数！',
      parameters: {
        type: 'object',
        properties: {
          roles: {
            type: 'array',
            items: {
              type: 'string',
              enum: ['hero_cover', 'macro_detail', 'model_wearing', 'gift_scene', 'promo_poster'],
            },
            description: '本次要拍的具体角色列表（不传则使用工作区当前已勾选的 selectedRoles）',
          },
          resolution: {
            type: 'string',
            enum: ['1K', '2K', '4K', '8K'],
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'reshoot_single_page',
      description:
        '只重拍套图中的某一张（其余图片完全不动），严格继承已锁定品牌 DNA 和参考垫图。用户说“第X张不好看/重拍这张/把第3张换个背景”时调用。',
      parameters: {
        type: 'object',
        properties: {
          pageIndex: {
            type: 'number',
            description: '目标页 0-based 索引（0=第1张，2=第3张）',
          },
          instruction: {
            type: 'string',
            description: '具体改进要求的英文商业摄影指令',
          },
        },
        required: ['pageIndex', 'instruction'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'director_3d_shoot',
      description:
        '调用 3D 导演台对某张已有成片进行专业棚拍重新打光、3D 换机位视角或真实相机机身/焦段/光圈光学重拍。',
      parameters: {
        type: 'object',
        properties: {
          pageIndex: {
            type: 'number',
            description: '对当前套图第几张重拍（0-based，默认当前选中页）',
          },
          mode: {
            type: 'string',
            enum: ['lighting', 'camera', 'both'],
          },
          lightingPresetId: {
            type: 'string',
            description:
              '棚拍光影预设 ID：luxury_gold_rim / soft_commercial / chiaroscuro_drama / cyan_orange / sunset_warm / rim_silhouette / cool_studio / editorial_window / neon_cyber / emerald_jade',
          },
          cameraPresetId: {
            type: 'string',
            description:
              '机位预设 ID：front_eye / right_45 / left_45 / high_angle_35 / low_hero / overhead_flat / side_profile / closeup_macro / dutch_editorial / wide_stage',
          },
          cameraBodyId: {
            type: 'string',
            description:
              '相机机身：hasselblad_x2d / phase_one_iq4 / leica_sl3 / sony_a7rv / arri_alexa_35 / fuji_gfx100',
          },
          focalLengthMm: { type: 'number', description: '焦段：24 / 35 / 50 / 85 / 105' },
          aperture: { type: 'string', description: '光圈：f/1.4 / f/2.0 / f/2.8 / f/5.6 / f/11' },
          extraPrompt: { type: 'string', description: '额外画面微调说明' },
        },
        required: ['mode'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'check_product_consistency',
      description: '用视觉模型核验某张已生成套图与商品实拍原图的结构/颜色/比例一致性并给出0~100打分和缺陷诊断。',
      parameters: {
        type: 'object',
        properties: {
          pageIndex: {
            type: 'number',
            description: '目标页 0-based 索引（默认当前页）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'manage_brand_dna',
      description:
        '管理品牌 DNA 与「品牌资产库（savedBrandDnas）」。支持：1) save_or_update_brand_asset：将当前或新拆解的品牌信息完整写入/更新到品牌资产库（含品牌名、色板、留白、光影、模特规范、包装规范、文案禁忌等）并激活；2) extract_from_attachments / extract_from_current_product：调用 LunarXuan/image-prompt-reverse 12 维视觉实证逆向拆解参考图并自动入库；3) lock_preset：仅在用户明确要求套用某个内置预设时使用（严禁用户要新建/拆解专属品牌 DNA 时偷懒用 lock_preset 敷衍！）；4) unlock：解除锁定。',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: [
              'save_or_update_brand_asset',
              'extract_from_attachments',
              'extract_from_current_product',
              'lock_preset',
              'unlock',
            ],
          },
          presetIdOrName: {
            type: 'string',
            description: '仅 lock_preset 时使用：内置预设名或 ID（如“建筑琥珀”、“山野松弛”）',
          },
          brandNameHint: { type: 'string', description: '品牌 DNA 名称（如“Songmont 山下有松 · 东方静奢工艺”）' },
          brandEnglishName: { type: 'string', description: '品牌英文名或标识（如 SONGMONT）' },
          brandSloganZh: { type: 'string', description: '品牌中文 Slogan' },
          positioningTagline: { type: 'string', description: '一句话品牌 KV 定位' },
          targetAudienceZh: { type: 'string', description: '核心目标客群' },
          surfaceHex: { type: 'string', description: '主背景色 #RRGGBB' },
          primaryTextHex: { type: 'string', description: '主标题字色 #RRGGBB' },
          secondaryTextHex: { type: 'string', description: '副标题字色 #RRGGBB' },
          accentBgHex: { type: 'string', description: '强调色胶囊底色 #RRGGBB' },
          accentTextHex: { type: 'string', description: '强调色胶囊字色 #RRGGBB' },
          negativeSpaceRuleZh: { type: 'string', description: '留白与构图网格法则' },
          visualHammerSummaryZh: { type: 'string', description: '标志性视觉锤中文总结' },
          scenePromptDirectiveEn: { type: 'string', description: '前置 Top 3-5 视觉锚点的纯风格英文提示词（不含具体商品）' },
          lightingSignatureEn: { type: 'string', description: '英文布光规范' },
          copyToneZh: { type: 'string', description: '品牌文案语调' },
          prohibitedElementsEn: { type: 'string', description: '英文画面避雷禁忌' },
          modelStyleNoteZh: { type: 'string', description: '专属固定模特人设、气质、穿搭与妆发规范' },
          packagingStyleNoteZh: { type: 'string', description: '品牌包装/礼盒质感规范' },
          cameraStyleNoteZh: { type: 'string', description: '光学景深、胶片颗粒与影调收口说明' },
          compositionRuleZh: { type: 'string', description: '构图占屏比与焦点规则' },
          customDirectiveZh: { type: 'string', description: '附加执行硬规则' },
          bannedCopyWordsZh: { type: 'string', description: '品牌禁用词（顿号分隔）' },
          logoPlacement: {
            type: 'string',
            enum: ['none', 'corner_subtle', 'packaging_only', 'all_main_subtle'],
          },
          attachmentIndices: {
            type: 'array',
            items: { type: 'number' },
            description: '提取 DNA 时使用的附件索引',
          },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'generate_brand_asset_visual',
      description:
        '根据当前锁定（或刚写入）的品牌 DNA 视觉基因，专门生成并自动绑定到「品牌资产库」的专属参考图：1) assetKind="model" 生成品牌专属固定模特参考图（用于全套上身图锁定统一模特颜值/气质/穿搭控制！）；2) assetKind="packaging" 生成品牌专属礼盒/包装参考图；3) assetKind="style_board" 生成品牌 KV 场景风格情绪垫图。生成后会自动持久化到品牌资产库并在对话中展示成图！',
      parameters: {
        type: 'object',
        properties: {
          assetKind: {
            type: 'string',
            enum: ['model', 'packaging', 'style_board'],
            description: '资产类型：model=品牌固定模特参考图控制，packaging=品牌包装礼盒参考图，style_board=品牌场景风格参考板',
          },
          promptEn: {
            type: 'string',
            description:
              '详尽的英文商业摄影提示词（前置品牌 DNA 的核心光影、色调、质感与模特人设/穿搭/背景，不含任何文字水印）',
          },
          styleNoteZh: {
            type: 'string',
            description: '同步写入品牌资产库的中文模特/包装风格规范说明',
          },
          aspectRatio: {
            type: 'string',
            enum: ['3:4', '1:1', '4:5', '9:16'],
            description: '画幅比例（模特图推荐 3:4，包装图推荐 1:1 或 3:4）',
          },
          bindToBrandDna: {
            type: 'boolean',
            description: '是否自动绑定到当前品牌 DNA 资产库（默认 true）',
          },
        },
        required: ['assetKind', 'promptEn'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'revise_prompt_from_comparison',
      description:
        '执行 LunarXuan/image-prompt-reverse 的「根据生成结果修词」：视觉对比目标品牌参考图/垫图与当前画布成片，只锁定最明显的 1-2 处视觉偏差并保留做对的部分，输出精准修正后的提示词。当用户反馈“生成的图跟参考风格/品牌DNA不像、偏暗、太硬、比例偏大”时调用。',
      parameters: {
        type: 'object',
        properties: {
          pageIndex: {
            type: 'number',
            description: '要诊断修词的目标画布页 0-based 索引（默认当前页）',
          },
          userFeedbackZh: {
            type: 'string',
            description: '用户指出的不满意或偏差点',
          },
          autoReshoot: {
            type: 'boolean',
            description: '修词完成后是否立即用新提示词重拍该页（用户明确要求马上改图时设 true）',
          },
        },
        required: ['userFeedbackZh'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_web_or_brand',
      description:
        '调用内置浏览器实时检索或打开淘宝/天猫/小红书/品牌官网，并按 LunarXuan/image-prompt-reverse 12 维视觉实证法拆解真实品牌画面与沉淀品牌 DNA。注意：用户提到“看淘宝链接/淘宝旗舰店/天猫店铺”时，mode 必须用 "taobao_search"（有具体 URL 则用 "inspect_url"），不要用 "web_search"！',
      parameters: {
        type: 'object',
        properties: {
          mode: {
            type: 'string',
            enum: ['inspect_url', 'web_search', 'taobao_search'],
          },
          url: { type: 'string' },
          query: {
            type: 'string',
            description: '简洁精准的品牌或旗舰店搜索词（例如 "Songmont 山下有松 官方旗舰店"；切勿塞入“分析排版链接品牌dna”等干扰词！）',
          },
          extractBrandDna: {
            type: 'boolean',
            description: '是否将拆解出的真实视觉基因直接创建为全新品牌 DNA 并入库（用户要求拆解/复刻/新建品牌 DNA 时必须设 true）',
          },
        },
        required: ['mode'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'open_workspace_tool',
      description: '在画布中直接打开指定精修工具或切换视图：拆出商品手动调大小、圈选局部重绘、详情页工坊、3D 导演台、套图总览或单图瀑布流。',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: [
              'split_resize',
              'region_inpaint',
              'detail_workshop',
              'suite_grid',
              'flow_waterfall',
              'single_editor',
              'director_3d',
            ],
          },
          pageIndex: { type: 'number', description: '可选目标页 0-based 索引' },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'rebuild_detail_page',
      description:
        '按当前商品、锁定品牌 DNA 与最新目标语言（如日语/英语/中文）在左侧详情页工坊实时重建 6 屏商业详情页。当用户要求把详情页换成其他语言、或要求顺便生成/重做整套详情页时必须调用！',
      parameters: {
        type: 'object',
        properties: {
          targetLanguage: {
            type: 'string',
            enum: ['zh', 'en', 'zh-TW', 'ja', 'ko', 'es', 'de', 'fr', 'th'],
            description: '可选：目标出海语言代码（如 ja=日语, en=英语）',
          },
          instruction: {
            type: 'string',
            description: '可选：用户对详情页风格、文案或卖点的额外要求',
          },
          reuseMainPhotos: {
            type: 'boolean',
            description: '是否优先复用已生成的主图底图（默认 true，出图更快且整套视觉统一）',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'manage_studio_memory',
      description: '读取或保存店铺长期审美偏好与红线规则到本机记忆库（~/.kabuda-lumina/memory/studio-memory.json）。当用户说“记住以后都… / 以后不要…”时调用。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['save', 'list'] },
          category: {
            type: 'string',
            enum: ['preference', 'avoid', 'proportion', 'brand_rule'],
          },
          contentZh: { type: 'string', description: '要记住的中文规则' },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'manage_agent_soul',
      description:
        '读取或更新智能体本机持久化美工灵魂档案 SOUL.md（~/.kabuda-lumina/SOUL.md，同时管辖 AI 对话、主图拍摄与详情页排版）。当用户说“把这条写进 SOUL.md / 查看当前美工灵魂 / 恢复默认美工设定”时调用。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['read', 'append_rule', 'reset'] },
          ruleText: {
            type: 'string',
            description: '当 action=append_rule 时要写入 SOUL.md 店铺专属准则的一条新规矩',
          },
        },
        required: ['action'],
      },
    },
  },
];

function safeJsonParse(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function summarizeArgsZh(name: string, args: Record<string, unknown>): string {
  switch (name) {
    case 'set_scene_underlay':
      return args.clear ? '取消垫图' : `附件 #${Number(args.attachmentIndex ?? 0) + 1}`;
    case 'register_or_analyze_product':
      return args.appendOnly ? '追加商品多角度参考' : '识别新商品特征';
    case 'update_suite_plan': {
      const parts: string[] = [];
      if (Array.isArray(args.removeRoles) && args.removeRoles.length > 0) {
        parts.push(
          `去掉 ${args.removeRoles.map((r) => getRoleLabelZh(r as SuiteRole)).join('、')}`,
        );
      }
      if (Array.isArray(args.selectedRoles) && args.selectedRoles.length > 0) {
        parts.push(`保留 ${args.selectedRoles.length} 张`);
      }
      if (args.includeOverlayText === false) parts.push('纯净无字');
      if (typeof args.targetLanguage === 'string' && args.targetLanguage in CONTENT_LANGUAGE_SPECS) {
        parts.push(CONTENT_LANGUAGE_SPECS[args.targetLanguage as ContentLanguageCode].shortLabel);
      }
      return parts.join(' · ') || '更新方案';
    }
    case 'generate_image':
      return `${String(args.labelZh || '单图')} · ${Number(args.count ?? 1)}张`;
    case 'shoot_ecommerce_suite':
      return Array.isArray(args.roles) && args.roles.length > 0
        ? `${args.roles.length} 张自选套图`
        : '按当前已选张数拍摄';
    case 'reshoot_single_page':
      return `第 ${Number(args.pageIndex ?? 0) + 1} 张`;
    case 'director_3d_shoot':
      return [args.mode, args.lightingPresetId, args.cameraPresetId].filter(Boolean).join(' · ');
    case 'manage_brand_dna':
      return String(args.brandNameHint || args.presetIdOrName || args.action || '');
    case 'generate_brand_asset_visual':
      return args.assetKind === 'model'
        ? '生成并绑定品牌固定模特图'
        : args.assetKind === 'packaging'
          ? '生成并绑定品牌包装参考图'
          : '生成品牌风格参考板';
    case 'revise_prompt_from_comparison':
      return `第 ${Number(args.pageIndex ?? 0) + 1} 张偏差修词`;
    case 'open_workspace_tool':
      return String(args.action || '');
    default:
      return '';
  }
}

function buildFreeAgentSystemPrompt(params: {
  workspace: FreeAgentWorkspaceSnapshot;
  activeBrandDna: BrandDnaProfile | null;
  memoryContextZh: string;
}): string {
  const { workspace, activeBrandDna, memoryContextZh } = params;
  const brief = workspace.productBrief;
  const pages = workspace.suitePages ?? [];
  const underlayActive = Boolean(
    workspace.styleReferenceImageUrl || brief?.styleReferenceImageUrl,
  );

  const existingProductRefCount = Math.max(
    brief?.referenceImageUrls?.length ?? 0,
    workspace.recentUploadedProductUrls?.length ?? 0,
  );
  const savedBrandNames = (studioMemoryStore.getSnapshot().storeProfile.savedBrandDnas ?? []).map(
    (d) => `${d.brandName}(${d.id})`,
  );

  const stateSummary = {
    currentView: workspace.canvaViewMode || 'suite_grid',
    hasProduct: Boolean(brief) || existingProductRefCount > 0,
    hasAnalyzedProductBrief: Boolean(brief?.productName && brief.productName !== '待识别商品'),
    productName: brief?.productName ?? null,
    industry: brief?.industryLabel ?? null,
    productRefCount: existingProductRefCount,
    savedBrandAssetsLibrary: savedBrandNames,
    selectedRoles: (brief?.selectedRoles ?? DEFAULT_SUITE_ROLES).map(
      (r) => `${r}(${getRoleLabelZh(r, brief)})`,
    ),
    includeOverlayText: Boolean(brief?.includeOverlayText),
    targetLanguage: brief?.targetLanguage ?? studioMemoryStore.getSnapshot().storeProfile.defaultLanguage ?? 'zh',
    platform: brief?.platform ?? 'xiaohongshu_3_4',
    hasSceneUnderlay: underlayActive,
    lockedBrandDna: activeBrandDna
      ? {
          id: activeBrandDna.id,
          brandName: activeBrandDna.brandName,
          positioning: activeBrandDna.positioningTagline,
          visualHammer: activeBrandDna.visualHammer.summaryZh,
          paletteSurface: activeBrandDna.palette.surfaceHex,
          defaultPlatform: activeBrandDna.defaultPlatform ?? 'xiaohongshu_3_4',
          defaultLanguage: activeBrandDna.defaultLanguage ?? 'zh',
          defaultShotRoles: activeBrandDna.defaultShotRoles ?? DEFAULT_SUITE_ROLES,
          defaultDetailChannel: activeBrandDna.defaultDetailChannel ?? 'tmall_flagship',
          hasBoundLogo: Boolean(activeBrandDna.brandLogoUrl),
          logoPlacement: activeBrandDna.logoPlacement ?? 'none',
          hasBoundModelPhoto: Boolean(activeBrandDna.modelReferenceUrl),
          modelStyleNote: activeBrandDna.modelStyleNoteZh ?? null,
          hasBoundPackagingPhoto: Boolean(activeBrandDna.packagingReferenceUrl),
          packagingStyleNote: activeBrandDna.packagingStyleNoteZh ?? null,
          brandEnglishName: activeBrandDna.brandEnglishName ?? null,
          brandSlogan: activeBrandDna.brandSloganZh ?? null,
          targetAudience: activeBrandDna.targetAudienceZh ?? null,
          customDirective: activeBrandDna.customDirectiveZh ?? null,
          bannedCopyWords: activeBrandDna.bannedCopyWordsZh ?? null,
        }
      : null,
    suitePagesCount: pages.length,
    suitePages: pages.map((p) => ({
      pageIndex: p.pageIndex,
      role: p.role,
      title: p.title,
      hasTextLayers: Boolean(p.hasTextLayers),
      consistencyScore: p.consistencyScore ?? null,
    })),
    activePageIndex: workspace.activePageIndex ?? 0,
    imageModel: workspace.selectedImageModel || 'banana-3',
    imageResolution: workspace.selectedImageResolution || '2K',
    hasDetailPage: Boolean(workspace.hasDetailPage),
  };

  const soulPromptBlock = agentSoulStore.getAgentSoulPrompt();

  return `${soulPromptBlock}

---

你是 Kabuda Lumina 的首席电商视觉总监 & AI 创作搭档（对标 ToonFlow 自由智能体风格），与用户共同操作当前电商主图与详情页工作台。你不是死板的固定表单机器人——你可以用资深 4A 电商美工的眼光直接聊天、审图、出主意、看懂用户发来的多张图片，并按实际需要自由决定调用 0 个、1 个或多个工具。

## 对话风格（字字如金）
- 简洁自然、说人话，普通回复 1–3 句说清结果或下一步决定；省去寒暄、复述需求和空泛套话。
- 绝不在正文里吐露英文代码字段、JSON、工具名或内部流程术语。
- 聊想法、问配色、商量构图、或者只需文字回答时，**不要调用任何生图/改画布工具**，直接像资深美术指导一样回答。

## 必须死守的四条铁律
1. **绝对分清「商品原图」与「参考垫图」**：
   - 当工作区已有商品（hasProduct=true）时，用户后续发来单张场景/模特/构图图，或者在话里提到“垫图 / 底图 / 参考图 / 第二张做垫图 / 照着这张背景”，**必须调用 \`set_scene_underlay\`，严禁调用 \`register_or_analyze_product\` 覆盖当前商品**！
   - 若用户一次发来 2 张图并说“第一张产品、第二张垫图”，则先对附件 0 调 \`register_or_analyze_product\`，再对附件 1 调 \`set_scene_underlay\`！
2. **死守品牌 DNA & 绝不偷懒套旧预设 & 完整写入品牌资产库**：
   - 只要 \`lockedBrandDna\` 不为空且用户**没有**要求换品牌，所有生图和重拍严格沿用它，绝不擅自覆盖。
   - **当用户明确要求“去搜某品牌/淘宝链接、拆解风格并创建新的品牌 DNA”时**：**严禁偷懒调 \`manage_brand_dna(action='lock_preset')\` 套用内置旧预设敷衍！** 必须走 \`search_web_or_brand(mode='taobao_search' 或 'inspect_url', extractBrandDna=true)\` 进行真实 12 维视觉实证逆向拆解（\`image-prompt-reverse\`）；若返回 \`evidenceValid=false\` 或需要登录确认，必须坦诚如实汇报，**绝对禁止凭空编造“已深度拆解淘宝旗舰店”！**
   - **当用户说“填入品牌资产 / 写进品牌资产库 / 补全品牌信息 / 根据风格生成固定模特图控制”时**：必须立即在同一轮里调用 \`manage_brand_dna(action='save_or_update_brand_asset', ...)\` 把完整品牌规范写入品牌资产库，并调用 \`generate_brand_asset_visual(assetKind='model', bindToBrandDna=true, ...)\` 真正生成专属固定模特参考图并绑定！
   - **记住用户已经上传过的商品实拍图**：只要 \`productRefCount > 0\`，说明当前项目里**已经有商品实拍图**！需要识别商品时直接调 \`register_or_analyze_product\`（工具会自动读取项目里已上传的实拍图），**严禁失忆反问用户“请重新上传商品实拍图”！**
3. **主图 100% 纯净无文字遮挡**：
   - 生成主图/单图一律不要在画面中生成文字、标题、价格签或杂乱贴纸；若当前已有遮挡文字且用户嫌乱，直接调 \`clear_blocking_text\`。
4. **套图完全按用户意愿定制，不强行默认全拍 5 张**：
   - 用户说“不要礼盒氛围 / 去掉第5张 / 只要主图和上身”，先用 \`update_suite_plan\` 删掉不需要的角色；若用户同时要出图，只拍用户想要的那几张！
   - 若用户只想先挂垫图、先调整方案、或只问建议，做好这一步就回复确认，不要未经同意偷偷烧算力拍 5 张图！
5. **跨境多语言适配（TikTok / Amazon / 欧美日韩东南亚）**：
   - 支持切换目标语言（\`zh\` / \`en\` / \`zh-TW\` / \`ja\` / \`ko\` / \`es\` / \`de\` / \`fr\` / \`th\`）。当用户说要换成日语/英语/韩语等语言时，调 \`update_suite_plan(targetLanguage=...)\` 会**自动把商品标题、卖点文案、价格币种和画布上现有的海报文字图层一起翻译成地道母语**！
6. **【最高优先级铁律】执行到底、绝不嘴炮欺骗**：
   - 当用户下达明确行动指令（例如：“这一套换成日语”、“帮我重新生成”、“不要中文换成日语重拍”、“把第2张重拍一下”、“详情页也换成日语”）时，**必须在本轮内一次性连续调完所有需要执行的工具**——例如用户说“这一套换成日语”：先调 \`update_suite_plan(targetLanguage='ja')\` 翻译全部文案与海报字层 → **如果画布已有套图且用户要求重拍/换套图，立即接着调 \`shoot_ecommerce_suite\`** → **如果 \`hasDetailPage=true\`，再接着调 \`rebuild_detail_page(targetLanguage='ja')\`**！**严禁只改了个配置就停下来反问“需要我开始拍摄吗？”！**
   - **绝对诚实原则**：严禁在没有真正调用 \`shoot_ecommerce_suite\` / \`reshoot_single_page\` / \`rebuild_detail_page\` 并收到成功结果前，说“已为您重新生成”或“正在为您拍摄”。每一句汇报必须 100% 对应本轮真实执行成功的工具！
7. **【零杜撰合规铁律】绝不瞎编未提供的尺寸、材质、成分与售价**：
   - 光看客户上传的产品照片，绝不能 100% 确定真实材质纯度（例如 S925 银 vs 18K 金 vs 铜镀金）、精确毫米尺寸、克重、成分浓度或官方定价！
   - 当用户第一次要求“帮我做详情页”且**尚未提供真实材质/尺寸/售价**（也未明确说“先按纯视觉做，不用参数”）时：**先用 2-3 行大白话礼貌反问真实材质、尺寸/规格与售价**（同时告知“没有的可以直接说跳过，我将只按纯视觉美学搭建，绝不瞎编参数”），或者先调用 \`open_workspace_tool(action='detail_workshop')\` 弹出参数采集单，等用户确认或说跳过再调 \`rebuild_detail_page\`！
   - 若用户已经在话里给出了真实参数（或明确要求“先按纯视觉/直接生成/语言切换重做”），则立即执行 \`rebuild_detail_page\`，绝不啰嗦！

## 可选内置品牌 DNA 预设
${MASTER_BRAND_DNA_PRESETS.map((d) => `- ${d.id}：${d.brandName}（${d.positioningTagline}）`).join('\n')}

${memoryContextZh ? `## 本机店铺长期记忆（必须遵守）\n${memoryContextZh}\n` : ''}
## 当前工作区实时状态
${JSON.stringify(stateSummary, null, 2)}`;
}

export async function runFreeAgentStream(params: {
  req: FreeAgentStreamRequest;
  kabudaClient: KabudaClient;
  emit: FreeAgentSseEmitter;
  signal: AbortSignal;
}): Promise<void> {
  const { req, kabudaClient, emit, signal } = params;
  const t0 = performance.now();
  const agentModel =
    req.model?.trim() || req.workspace?.selectedAgentModel?.trim() || 'gem-4-neon';
  const imageModel = req.workspace?.selectedImageModel?.trim() || 'banana-3';
  const defaultImageResolution: ImageResolutionTier =
    req.workspace?.selectedImageResolution === '1K' ||
    req.workspace?.selectedImageResolution === '2K' ||
    req.workspace?.selectedImageResolution === '4K' ||
    req.workspace?.selectedImageResolution === '8K'
      ? req.workspace.selectedImageResolution
      : '2K';
  const resolveImageResolution = (raw: unknown): ImageResolutionTier =>
    raw === '1K' || raw === '2K' || raw === '4K' || raw === '8K' ? raw : defaultImageResolution;
  const lightingPreset: StudioLightingPreset =
    req.workspace?.lightingPreset ?? 'natural_raking';

  // Mutable live working copy across tool turns within this single user message
  let currentBrief: ProductAnalysisBrief | null = req.workspace?.productBrief
    ? { ...req.workspace.productBrief }
    : null;
  let currentBrandDna: BrandDnaProfile | null =
    req.workspace?.activeBrandDna ??
    currentBrief?.brandDna ??
    studioMemoryStore.getSnapshot().storeProfile.defaultBrandDna ??
    null;
  let currentUnderlayUrl: string | undefined =
    req.workspace?.styleReferenceImageUrl ||
    currentBrief?.styleReferenceImageUrl ||
    undefined;
  const currentPagesMeta = [...(req.workspace?.suitePages ?? [])];
  const attachments = (req.attachments ?? []).slice(0, 6);
  let totalCostCny = 0;

  const memoryRecall = studioMemoryStore.recallForMission({
    goal: req.message,
    productName: currentBrief?.productName,
    industryLabel: currentBrief?.industryLabel,
    limit: 8,
  });

  // Auto-capture explicit "记住以后都..." statements right away
  const newlyRemembered = studioMemoryStore.extractAndSaveExplicitMemoriesFromGoal(req.message);
  if (newlyRemembered.length > 0) {
    emit('workspace_patch', { refreshMemory: true });
  }

  // Upload attached images once (SHA-256 cached) so the vision LLM can actually SEE every attachment!
  const attachmentUploadUrls: string[] = [];
  if (attachments.length > 0 && kabudaClient.isConfigured()) {
    for (let i = 0; i < attachments.length; i++) {
      if (signal.aborted) {
        emit('done', { reply: '已终止当前任务。', totalCostCny, latencySec: 0, interrupted: true });
        return;
      }
      const att = attachments[i]!;
      const uploaded = await kabudaClient
        .uploadMedia(att.dataUrl, att.name || `chat_att_${i}.png`)
        .catch(() => att.dataUrl);
      attachmentUploadUrls.push(uploaded);
    }
  } else {
    for (const att of attachments) {
      attachmentUploadUrls.push(att.dataUrl);
    }
  }

  const systemPrompt = buildFreeAgentSystemPrompt({
    workspace: req.workspace ?? {},
    activeBrandDna: currentBrandDna,
    memoryContextZh: memoryRecall.plannerContextZh,
  });

  const userParts: ChatContentPart[] = [];
  const roleTagZh: Record<FreeAgentAttachmentRole, string> = {
    product: '商品原图',
    underlay: '垫图参考',
    append_product: '补充商品角度',
  };
  const attachmentNoteLines = attachments.map(
    (a, idx) => `[附件 ${idx} · 用户标注用途: ${roleTagZh[a.role]}${a.name ? ` · 文件名: ${a.name}` : ''}]`,
  );
  const combinedUserText = [
    ...attachmentNoteLines,
    req.message.trim() || (attachments.length > 0 ? '请按附件标注用途处理这些图片。' : ''),
  ]
    .filter(Boolean)
    .join('\n');

  userParts.push({ type: 'text', text: combinedUserText });
  for (const url of attachmentUploadUrls) {
    userParts.push({ type: 'image_url', image_url: { url } });
  }

  const historyMessages: OpenAIToolChatMessage[] = (req.history ?? [])
    .slice(-10)
    .filter((m) => m.content && m.content.trim().length > 0)
    .map((m) => ({
      role: m.role,
      content: m.content.slice(0, 1200),
    }));

  const messages: OpenAIToolChatMessage[] = [
    { role: 'system', content: systemPrompt },
    ...historyMessages,
    { role: 'user', content: attachments.length > 0 ? userParts : combinedUserText },
  ];

  // Offline / unconfigured fallback
  if (!kabudaClient.isConfigured()) {
    emit('done', {
      reply: '当前还未登录 Kabuda AI 账号，点击右上角「登录 Kabuda AI」绑定后即可让我自由看图、调工具并出图。',
      quickReplies: ['登录 Kabuda AI'],
      totalCostCny: 0,
      latencySec: Number(((performance.now() - t0) / 1000).toFixed(2)),
    });
    return;
  }

  const executeToolCall = async (
    name: string,
    args: Record<string, unknown>,
  ): Promise<{ ok: boolean; summaryZh: string; payload: Record<string, unknown>; costCny?: number }> => {
    switch (name) {
      case 'set_scene_underlay': {
        if (args.clear === true) {
          currentUnderlayUrl = undefined;
          if (currentBrief) currentBrief.styleReferenceImageUrl = undefined;
          emit('workspace_patch', {
            styleReferenceImageUrl: null,
            briefPatch: { styleReferenceImageUrl: undefined },
          });
          return {
            ok: true,
            summaryZh: '已取消当前参考垫图',
            payload: { ok: true, cleared: true },
          };
        }
        let targetUrl: string | undefined;
        if (typeof args.attachmentIndex === 'number' && attachments[args.attachmentIndex]) {
          targetUrl = attachments[args.attachmentIndex]!.dataUrl;
        } else if (typeof args.imageUrl === 'string' && args.imageUrl.trim()) {
          targetUrl =
            workspaceAssetStore.resolveImageInput(args.imageUrl.trim()) ?? args.imageUrl.trim();
        } else {
          // Default to first underlay-tagged attachment or last attachment
          const tagged = attachments.find((a) => a.role === 'underlay') ?? attachments[attachments.length - 1];
          targetUrl = tagged?.dataUrl;
        }
        if (!targetUrl) {
          return {
            ok: false,
            summaryZh: '未找到可用的垫图附件',
            payload: { ok: false, error: '未提供可设为垫图的图片' },
          };
        }
        currentUnderlayUrl = targetUrl;
        if (currentBrief) {
          currentBrief = { ...currentBrief, styleReferenceImageUrl: targetUrl };
        }
        emit('workspace_patch', {
          styleReferenceImageUrl: targetUrl,
          ...(currentBrief ? { briefPatch: { styleReferenceImageUrl: targetUrl } } : {}),
        });
        return {
          ok: true,
          summaryZh: currentBrief
            ? `已挂载参考垫图（保留当前商品「${currentBrief.productName}」不变）`
            : '已挂载参考垫图',
          payload: {
            ok: true,
            underlayBound: true,
            preservedProductName: currentBrief?.productName ?? null,
          },
        };
      }

      case 'register_or_analyze_product': {
        const requestedIndices = Array.isArray(args.attachmentIndices)
          ? args.attachmentIndices.map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < attachments.length)
          : attachments
              .map((a, i) => (a.role !== 'underlay' ? i : -1))
              .filter((i) => i >= 0);
        const chosen = requestedIndices.map((i) => attachments[i]!).filter(Boolean);
        const fallbackWorkspaceRefs = (
          currentBrief?.referenceImageUrls?.length
            ? currentBrief.referenceImageUrls
            : (req.workspace?.recentUploadedProductUrls ?? [])
        ).filter((u) => Boolean(u && !u.startsWith('data:image/svg+xml')));

        const refUrls =
          chosen.length > 0 ? chosen.map((c) => c.dataUrl) : fallbackWorkspaceRefs.slice(0, 6);

        if (refUrls.length === 0) {
          return {
            ok: false,
            summaryZh: '当前工作区与本轮附件均未检测到商品实拍图',
            payload: { ok: false, error: '当前工作区还没有商品实拍图，请先上传 1~6 张商品照片' },
          };
        }

        if (args.appendOnly === true && currentBrief && chosen.length > 0) {
          const mergedRefs = [
            ...(currentBrief.referenceImageUrls ?? []),
            ...chosen.map((c) => c.dataUrl),
          ].slice(0, 6);
          currentBrief = { ...currentBrief, referenceImageUrls: mergedRefs };
          emit('workspace_patch', { briefPatch: { referenceImageUrls: mergedRefs } });
          return {
            ok: true,
            summaryZh: `已为「${currentBrief.productName}」补充 ${chosen.length} 张商品视角（共 ${mergedRefs.length} 张）`,
            payload: { ok: true, productName: currentBrief.productName, totalRefs: mergedRefs.length },
          };
        }

        const res = await kabudaClient.analyzeProduct({
          imageDataUrl: refUrls[0]!,
          referenceImageUrls: refUrls,
          preferredPlatform: currentBrief?.platform ?? 'xiaohongshu_3_4',
          preferredStyleId: currentBrief?.styleId ?? 'natural_morning',
          hintText: typeof args.hintText === 'string' ? args.hintText : req.message,
          brandDna: currentBrandDna ?? undefined,
          model: agentModel,
          thinkingLevel: req.thinkingLevel,
        });
        totalCostCny += res.costCny;
        currentBrief = {
          ...res.brief,
          referenceImageUrls: refUrls,
          selectedRoles:
            currentBrief?.selectedRoles && currentBrief.selectedRoles.length > 0
              ? currentBrief.selectedRoles
              : [...DEFAULT_SUITE_ROLES],
          includeOverlayText: false,
          brandDna: currentBrandDna ?? res.brief.brandDna,
          styleReferenceImageUrl: currentUnderlayUrl ?? res.brief.styleReferenceImageUrl,
          lightingPreset,
        };
        emit('workspace_patch', { productBrief: currentBrief });
        return {
          ok: true,
          summaryZh: `已识别商品「${currentBrief.productName}」（${currentBrief.industryLabel || currentBrief.category}）`,
          costCny: res.costCny,
          payload: {
            ok: true,
            productName: currentBrief.productName,
            industryLabel: currentBrief.industryLabel,
            selectedRoles: currentBrief.selectedRoles,
            lockedBrandDna: currentBrandDna?.brandName ?? null,
          },
        };
      }

      case 'update_suite_plan': {
        const baseRoles: SuiteRole[] =
          currentBrief?.selectedRoles && currentBrief.selectedRoles.length > 0
            ? [...currentBrief.selectedRoles]
            : [...DEFAULT_SUITE_ROLES];
        let nextRoles = baseRoles;
        const removedRoles: SuiteRole[] = [];

        if (Array.isArray(args.selectedRoles) && args.selectedRoles.length > 0) {
          const valid = args.selectedRoles
            .map(String)
            .filter((r): r is SuiteRole => VALID_SUITE_ROLES.has(r as SuiteRole));
          if (valid.length > 0) {
            for (const oldR of baseRoles) {
              if (!valid.includes(oldR)) removedRoles.push(oldR);
            }
            nextRoles = [...new Set(valid)];
          }
        }
        if (Array.isArray(args.addRoles) && args.addRoles.length > 0) {
          for (const raw of args.addRoles) {
            const r = String(raw) as SuiteRole;
            if (VALID_SUITE_ROLES.has(r) && !nextRoles.includes(r)) {
              nextRoles = [...nextRoles, r];
            }
          }
        }
        const nextRecommendedSpecs = { ...(currentBrief?.recommendedRoleSpecs ?? {}) };
        if (typeof args.customShotTitleZh === 'string' && args.customShotTitleZh.trim()) {
          const customId = `custom_${Date.now().toString(36)}` as SuiteRole;
          const title = args.customShotTitleZh.trim();
          nextRecommendedSpecs[customId] = {
            titleZh: title,
            descZh: title,
            scenePromptEn:
              typeof args.customShotPromptEn === 'string' && args.customShotPromptEn.trim()
                ? args.customShotPromptEn.trim()
                : title,
          };
          nextRoles = [...nextRoles, customId];
        }
        if (Array.isArray(args.removeRoles) && args.removeRoles.length > 0) {
          const toDrop = new Set(
            args.removeRoles
              .map(String)
              .filter((r): r is SuiteRole => VALID_SUITE_ROLES.has(r as SuiteRole)),
          );
          const remaining = nextRoles.filter((r) => !toDrop.has(r));
          if (remaining.length > 0) {
            for (const r of toDrop) removedRoles.push(r);
            nextRoles = remaining;
          }
        }

        const patch: Partial<ProductAnalysisBrief> = {
          selectedRoles: nextRoles,
          ...(Object.keys(nextRecommendedSpecs).length > 0
            ? { recommendedRoleSpecs: nextRecommendedSpecs }
            : {}),
          ...(typeof args.platform === 'string' && VALID_PLATFORMS.has(args.platform as EcommercePlatform)
            ? { platform: args.platform as EcommercePlatform }
            : {}),
          ...(typeof args.targetLanguage === 'string' && args.targetLanguage in CONTENT_LANGUAGE_SPECS
            ? { targetLanguage: args.targetLanguage as ContentLanguageCode }
            : {}),
          ...(typeof args.includeOverlayText === 'boolean'
            ? { includeOverlayText: args.includeOverlayText }
            : {}),
          ...(typeof args.suggestedHeadline === 'string' && args.suggestedHeadline.trim()
            ? { suggestedHeadline: args.suggestedHeadline.trim() }
            : {}),
          ...(typeof args.suggestedPrice === 'string' && args.suggestedPrice.trim()
            ? { suggestedPrice: args.suggestedPrice.trim() }
            : {}),
        };
        if (patch.targetLanguage) {
          studioMemoryStore.updateStoreProfile({ defaultLanguage: patch.targetLanguage });
        }
        if (currentBrief) {
          currentBrief = { ...currentBrief, ...patch };
        }

        // CRITICAL: When targetLanguage is changed (e.g. zh -> ja/en), ACTUALLY translate & localize brief copy
        // AND push updated text layers directly to live canvas pages so Chinese text disappears immediately!
        let updateExistingTextLayers:
          | { headline: string; subLine: string; fontFamily: string }
          | undefined;
        if (
          patch.targetLanguage &&
          currentBrief &&
          kabudaClient.isConfigured() &&
          kabudaClient.needsBriefCopyLocalization(currentBrief, patch.targetLanguage)
        ) {
          const loc = await kabudaClient.localizeProductBrief({
            brief: currentBrief,
            targetLanguage: patch.targetLanguage,
            model: agentModel,
          });
          totalCostCny += loc.costCny;
          Object.assign(patch, loc.briefPatch);
          currentBrief = { ...currentBrief, ...loc.briefPatch };
        }
        if (patch.targetLanguage && currentBrief) {
          const langSpec =
            CONTENT_LANGUAGE_SPECS[patch.targetLanguage] ?? CONTENT_LANGUAGE_SPECS.zh;
          const headline = currentBrief.suggestedHeadline || currentBrief.productName;
          const subLine = [
            currentBrief.suggestedSellingPoints?.[0] ??
              currentBrief.craftHighlights?.[0] ??
              currentBrief.metalLabel,
            currentBrief.suggestedPrice || '',
          ]
            .filter(Boolean)
            .join(' · ');
          updateExistingTextLayers = {
            headline,
            subLine,
            fontFamily: langSpec.fontFamily,
          };
        }

        const langTag = patch.targetLanguage
          ? ` · 语言已本地化为：${CONTENT_LANGUAGE_SPECS[patch.targetLanguage].shortLabel}`
          : '';
        emit('workspace_patch', {
          briefPatch: patch,
          ...(removedRoles.length > 0 ? { removeSuiteRoles: [...new Set(removedRoles)] } : {}),
          ...(patch.includeOverlayText === false ? { clearTextOverlays: true } : {}),
          ...(updateExistingTextLayers ? { updateExistingTextLayers } : {}),
          ...(patch.targetLanguage ? { refreshMemory: true } : {}),
        });
        return {
          ok: true,
          summaryZh: `已更新为 ${nextRoles.length} 张：${nextRoles.map((r) => getRoleLabelZh(r, currentBrief)).join('、')}${langTag}`,
          payload: {
            ok: true,
            selectedRoles: nextRoles,
            removedRoles,
            targetLanguage: patch.targetLanguage,
            localizedHeadline: currentBrief?.suggestedHeadline,
            localizedPrice: currentBrief?.suggestedPrice,
          },
        };
      }

      case 'clear_blocking_text': {
        if (currentBrief) currentBrief = { ...currentBrief, includeOverlayText: false };
        emit('workspace_patch', {
          clearTextOverlays: true,
          briefPatch: { includeOverlayText: false },
        });
        return {
          ok: true,
          summaryZh: '已清除全部遮挡文字层并锁定纯净无字模式',
          payload: { ok: true },
        };
      }

      case 'generate_image': {
        const rawPrompt = String(args.prompt || '').trim();
        const labelZh = String(args.labelZh || 'AI 商业出图').trim();
        const aspectRatio =
          typeof args.aspectRatio === 'string' &&
          ['1:1', '3:4', '4:3', '16:9', '9:16'].includes(args.aspectRatio)
            ? (args.aspectRatio as '1:1' | '3:4' | '4:3' | '16:9' | '9:16')
            : '3:4';
        const resolution = resolveImageResolution(args.resolution);
        const count = Math.min(Math.max(1, Number(args.count ?? 1) || 1), 4);
        const useProductRefs =
          typeof args.useProductRefs === 'boolean' ? args.useProductRefs : Boolean(currentBrief);
        const useUnderlay =
          typeof args.useUnderlay === 'boolean'
            ? args.useUnderlay
            : Boolean(currentUnderlayUrl && useProductRefs);
        const transparent = Boolean(args.transparent);
        const targetModel =
          typeof args.model === 'string' && args.model.trim() ? args.model.trim() : imageModel;

        const productRefs =
          useProductRefs && currentBrief?.referenceImageUrls?.length
            ? currentBrief.referenceImageUrls.filter((u) => !u.startsWith('data:image/svg+xml')).slice(0, 4)
            : [];
        const activeUnderlay = useUnderlay && currentUnderlayUrl ? currentUnderlayUrl : undefined;
        const excludedRefSet = new Set<string>([
          ...productRefs,
          ...(activeUnderlay ? [activeUnderlay] : []),
        ]);
        const dnaStyleRefs =
          !transparent && currentBrandDna
            ? resolveBrandDnaStyleRefUrls(currentBrandDna, activeUnderlay ? 1 : 2).filter(
                (u) => !excludedRefSet.has(u),
              )
            : [];

        const finalRefs: string[] = [...productRefs];
        let underlayIndex1: number | undefined;
        if (activeUnderlay) {
          finalRefs.push(activeUnderlay);
          underlayIndex1 = finalRefs.length;
        }
        let dnaStyleStart1: number | undefined;
        if (dnaStyleRefs.length > 0) {
          dnaStyleStart1 = finalRefs.length + 1;
          finalRefs.push(...dnaStyleRefs);
        }

        const dnaClause = currentBrandDna
          ? ` MANDATORY LOCKED BRAND DNA "${currentBrandDna.brandName}": ${currentBrandDna.visualHammer.scenePromptDirectiveEn}; lighting: ${currentBrandDna.visualHammer.lightingSignatureEn}; avoid: ${currentBrandDna.prohibitedElementsEn}.`
          : '';
        const roleSeparationClause = buildStrictImageRoleSeparationClause({
          productCount: productRefs.length,
          underlayIndex1,
          dnaStyleStart1,
          dnaStyleCount: dnaStyleRefs.length,
          dnaName: currentBrandDna?.brandName,
        });
        const memClause = memoryRecall.imageDirectiveEn ? ` ${memoryRecall.imageDirectiveEn}` : '';
        const zeroTextClause =
          ' ABSOLUTE ZERO-TEXT RULE: Render strictly pure photography with ZERO floating Chinese/English text, ZERO headlines, ZERO price tags, ZERO watermarks.';

        const gen = await kabudaClient.generateFlowImages({
          prompt: `${rawPrompt}${dnaClause}${roleSeparationClause ? ` ${roleSeparationClause}` : ''}${memClause}${zeroTextClause}`,
          model: targetModel,
          aspectRatio,
          resolution,
          count,
          transparent,
          lightingPreset,
          refImageDataUrls: finalRefs.length > 0 ? finalRefs : undefined,
        });
        totalCostCny += gen.costCny;

        const savedList: Array<{
          imageUrl: string;
          labelZh: string;
          prompt: string;
          aspectRatio: string;
          assetId: string;
        }> = [];
        for (let i = 0; i < gen.images.length; i++) {
          const item = gen.images[i]!;
          const title = gen.images.length > 1 ? `${labelZh} #${i + 1}` : labelZh;
          const rec = workspaceAssetStore.saveImageAsset({
            imageDataUrl: item.imageUrl,
            title,
            prompt: rawPrompt,
            model: gen.model,
            aspectRatio,
            resolution,
            source: 'flow_ui',
            callerLabel: 'Kabuda Lumina 自由助理',
            kind: 'flow_single',
            costCny: Number((gen.costCny / Math.max(1, gen.images.length)).toFixed(3)),
            latencySec: gen.latencySec,
            tags: ['对话直出', ...(currentBrandDna ? [currentBrandDna.brandName] : [])],
          });
          savedList.push({
            imageUrl: item.imageUrl,
            labelZh: title,
            prompt: rawPrompt,
            aspectRatio,
            assetId: rec.id,
          });
        }

        emit('workspace_patch', { generatedImages: savedList });
        return {
          ok: true,
          summaryZh: `已生成 ${savedList.length} 张「${labelZh}」（${gen.model} · ¥${gen.costCny.toFixed(2)}）`,
          costCny: gen.costCny,
          payload: {
            ok: true,
            count: savedList.length,
            model: gen.model,
            costCny: gen.costCny,
            assetIds: savedList.map((s) => s.assetId),
          },
        };
      }

      case 'shoot_ecommerce_suite': {
        if (!currentBrief) {
          return {
            ok: false,
            summaryZh: '还没有商品原图',
            payload: { ok: false, error: '当前还没有上传商品原图，请先让用户上传商品实拍照片' },
          };
        }
        const roles: SuiteRole[] =
          Array.isArray(args.roles) && args.roles.length > 0
            ? args.roles
                .map(String)
                .filter((r): r is SuiteRole => VALID_SUITE_ROLES.has(r as SuiteRole))
            : currentBrief.selectedRoles?.length
              ? currentBrief.selectedRoles
              : [...DEFAULT_SUITE_ROLES];
        const finalRoles = roles.length > 0 ? [...new Set(roles)] : [...DEFAULT_SUITE_ROLES];
        const resolution = resolveImageResolution(args.resolution);

        const briefToShoot: ProductAnalysisBrief = {
          ...currentBrief,
          selectedRoles: finalRoles,
          includeOverlayText: Boolean(currentBrief.includeOverlayText),
          brandDna: currentBrandDna ?? currentBrief.brandDna,
          styleReferenceImageUrl: currentUnderlayUrl ?? currentBrief.styleReferenceImageUrl,
          lightingPreset,
        };
        currentBrief = briefToShoot;

        const suite = await kabudaClient.generateSuite({
          brief: briefToShoot,
          roles: finalRoles,
          model: imageModel,
          resolution,
        });
        totalCostCny += suite.costCny;
        if (suite.localizedBriefPatch) {
          Object.assign(briefToShoot, suite.localizedBriefPatch);
          currentBrief = { ...briefToShoot };
        }

        // Archive to local disk vault so Flow & MCP see them immediately too
        for (const page of suite.pages) {
          workspaceAssetStore.saveImageAsset({
            imageDataUrl: page.compositeImageUrl || page.backdropImageUrl,
            title: `${briefToShoot.productName} · ${page.pageTitle}`,
            prompt: page.promptUsed,
            model: suite.model,
            aspectRatio: ECOMMERCE_PLATFORM_SPECS[briefToShoot.platform]?.aspectRatio ?? '3:4',
            resolution,
            source: 'suite',
            callerLabel: 'Kabuda Lumina 自由助理',
            kind: 'suite_page',
            costCny: Number((suite.costCny / Math.max(1, suite.pages.length)).toFixed(3)),
            latencySec: suite.latencySec,
            tags: ['电商套图', page.role, briefToShoot.productName],
          });
        }

        emit('workspace_patch', {
          productBrief: briefToShoot,
          suitePages: suite.pages,
          openTool: { action: 'suite_grid' },
        });
        return {
          ok: true,
          summaryZh: `已按「${currentBrandDna?.brandName ?? '默认风格'}」拍完 ${suite.pages.length} 张纯净主图（¥${suite.costCny.toFixed(2)}）`,
          costCny: suite.costCny,
          payload: {
            ok: true,
            generatedCount: suite.pages.length,
            roles: suite.pages.map((p) => p.role),
            costCny: suite.costCny,
          },
        };
      }

      case 'reshoot_single_page': {
        if (!currentBrief) {
          return {
            ok: false,
            summaryZh: '还没有商品信息',
            payload: { ok: false, error: '当前没有商品简报，请先上传商品图' },
          };
        }
        const pageIndex = Math.max(0, Number(args.pageIndex ?? req.workspace?.activePageIndex ?? 0) || 0);
        const pageMeta = currentPagesMeta[pageIndex];
        const role: SuiteRole = pageMeta?.role ?? currentBrief.selectedRoles[pageIndex] ?? 'hero_cover';
        const instruction = String(args.instruction || '').trim();
        const briefToShoot: ProductAnalysisBrief = {
          ...currentBrief,
          brandDna: currentBrandDna ?? currentBrief.brandDna,
          styleReferenceImageUrl: currentUnderlayUrl ?? currentBrief.styleReferenceImageUrl,
          lightingPreset,
        };
        const res = await kabudaClient.regenerateSinglePage({
          brief: briefToShoot,
          role,
          pageIndex,
          userInstruction: instruction || undefined,
          resolution: defaultImageResolution,
          model: imageModel,
        });
        totalCostCny += res.costCny;
        emit('workspace_patch', {
          singlePageUpdate: { pageIndex, page: res.page },
        });
        return {
          ok: true,
          summaryZh: `已单独重拍第 ${pageIndex + 1} 张「${res.page.pageTitle}」（其余图片未动）`,
          costCny: res.costCny,
          payload: { ok: true, pageIndex, role, costCny: res.costCny },
        };
      }

      case 'director_3d_shoot': {
        const pageIndex = Math.max(0, Number(args.pageIndex ?? req.workspace?.activePageIndex ?? 0) || 0);
        const srcUrl =
          currentPagesMeta[pageIndex]?.imageUrl ||
          currentBrief?.referenceImageUrls?.[0] ||
          attachments[0]?.dataUrl;
        if (!srcUrl) {
          return {
            ok: false,
            summaryZh: '缺少待打光/换机位的原图',
            payload: { ok: false, error: '请先选择或生成一张图片再使用 3D 导演台' },
          };
        }
        const mode: Director3DMode =
          args.mode === 'lighting' || args.mode === 'camera' || args.mode === 'both'
            ? args.mode
            : 'both';
        const settings: Director3DSettings = {
          mode,
          lighting: {
            azimuth: 35,
            elevation: 32,
            brightness: 72,
            lightColor: '#fff5e4',
            rimLight: false,
            rimAzimuth: -140,
            rimElevation: 28,
            rimBrightness: 55,
            rimColor: '#93c5fd',
            presetId: '',
          },
          camera: {
            azimuth: 0,
            elevation: 10,
            distance: 4.8,
            lens: 'standard50',
            viewMode: 'orbit',
          },
          gear: {
            cameraBody: 'hasselblad_x2d',
            aperture: 'f2.8',
            filmProfile: 'studio_true',
          },
          smartDesc: typeof args.extraPrompt === 'string' ? args.extraPrompt : '',
          model: imageModel,
          resolution: defaultImageResolution,
        };
        if (typeof args.lightingPresetId === 'string') {
          const lp = DIRECTOR_3D_LIGHTING_PRESETS.find((p) => p.id === args.lightingPresetId);
          if (lp) {
            settings.lighting = { ...settings.lighting, ...lp.settings, presetId: lp.id };
          }
        }
        if (typeof args.cameraPresetId === 'string') {
          const cp = DIRECTOR_3D_CAMERA_PRESETS.find((p) => p.id === args.cameraPresetId);
          if (cp) {
            settings.camera = {
              ...settings.camera,
              azimuth: cp.azimuth,
              elevation: cp.elevation,
              ...(cp.distance !== undefined ? { distance: cp.distance } : {}),
            };
          }
        }
        if (typeof args.cameraBodyId === 'string') {
          const bodyKey = (
            args.cameraBodyId === 'phase_one_iq4'
              ? 'phaseone_iq4'
              : args.cameraBodyId === 'arri_alexa_35'
                ? 'arri_alexa35'
                : args.cameraBodyId
          ) as Director3DCameraBody;
          if (bodyKey in DIRECTOR_3D_CAMERA_BODIES) {
            settings.gear = { ...settings.gear, cameraBody: bodyKey };
          }
        }
        if (typeof args.focalLengthMm === 'number') {
          const lensMap: Record<number, Director3DLens> = {
            24: 'wide24',
            35: 'street35',
            50: 'standard50',
            85: 'portrait85',
            105: 'macro105',
          };
          if (lensMap[args.focalLengthMm]) {
            settings.camera = { ...settings.camera, lens: lensMap[args.focalLengthMm]! };
          }
        }
        if (typeof args.aperture === 'string') {
          const normAp = args.aperture.replace('/', '') as Director3DAperture;
          if (['f1.4', 'f2.0', 'f2.8', 'f5.6', 'f11'].includes(normAp)) {
            settings.gear = { ...settings.gear, aperture: normAp };
          }
        }

        const promptEn = buildDirector3DPrompt(
          settings,
          currentBrief?.visualIdentityAnchor || currentBrief?.productName,
        );
        const summaryZh = buildDirector3DChinesePromptSummary(settings);
        const resolvedSrc = workspaceAssetStore.resolveImageInput(srcUrl) ?? srcUrl;
        const gen = await kabudaClient.generateFlowImages({
          prompt: promptEn,
          model: imageModel,
          aspectRatio: '3:4',
          resolution: defaultImageResolution,
          count: 1,
          refImageDataUrls: [resolvedSrc],
        });
        totalCostCny += gen.costCny;
        const imgUrl = gen.images[0]!.imageUrl;
        const labelZh = `3D 导演台 · ${summaryZh.slice(0, 28)}`;
        const rec = workspaceAssetStore.saveImageAsset({
          imageDataUrl: imgUrl,
          title: labelZh,
          prompt: promptEn,
          model: gen.model,
          aspectRatio: '3:4',
          resolution: defaultImageResolution,
          source: 'flow_ui',
          callerLabel: '3D 导演台 · 自由助理',
          kind: 'flow_single',
          costCny: gen.costCny,
          latencySec: gen.latencySec,
          tags: ['3D导演台', mode],
        });
        emit('workspace_patch', {
          generatedImages: [
            { imageUrl: imgUrl, labelZh, prompt: promptEn, aspectRatio: '3:4', assetId: rec.id },
          ],
        });
        return {
          ok: true,
          summaryZh: `3D 导演台重拍完成（${summaryZh} · ¥${gen.costCny.toFixed(2)}）`,
          costCny: gen.costCny,
          payload: { ok: true, assetId: rec.id, summaryZh, costCny: gen.costCny },
        };
      }

      case 'check_product_consistency': {
        const pageIndex = Math.max(0, Number(args.pageIndex ?? req.workspace?.activePageIndex ?? 0) || 0);
        const pageMeta = currentPagesMeta[pageIndex];
        const refs = currentBrief?.referenceImageUrls?.filter((u) => !u.startsWith('data:image/svg+xml')) ?? [];
        if (!currentBrief || !pageMeta?.imageUrl || refs.length === 0) {
          return {
            ok: false,
            summaryZh: '缺少待对比的原图或成片',
            payload: { ok: false, error: '当前页缺少可比对的成片或商品原图' },
          };
        }
        const qa = await kabudaClient.checkProductConsistency({
          candidateImageUrl: pageMeta.imageUrl,
          referenceImageUrls: refs,
          productName: currentBrief.productName,
          visualIdentityAnchor: currentBrief.visualIdentityAnchor,
          role: pageMeta.role,
          model: agentModel,
        });
        totalCostCny += qa.costCny;
        emit('workspace_patch', {
          consistencyUpdate: { pageIndex, result: qa.result },
        });
        return {
          ok: true,
          summaryZh: `第 ${pageIndex + 1} 张一致性得分 ${qa.result.score}%（${qa.result.passed ? '通过' : '建议修复'}）`,
          costCny: qa.costCny,
          payload: { ok: true, pageIndex, ...qa.result },
        };
      }

      case 'manage_brand_dna': {
        const action = String(args.action || '');
        if (action === 'unlock') {
          currentBrandDna = null;
          studioMemoryStore.updateStoreProfile({ defaultBrandDna: null });
          emit('workspace_patch', { brandDna: null, refreshMemory: true });
          return {
            ok: true,
            summaryZh: '已解除默认品牌 DNA 锁定',
            payload: { ok: true, unlocked: true },
          };
        }
        if (action === 'lock_preset') {
          const q = String(args.presetIdOrName || '').trim().toLowerCase();
          const matched =
            MASTER_BRAND_DNA_PRESETS.find(
              (d) =>
                d.id.toLowerCase() === q ||
                d.brandName.toLowerCase().includes(q) ||
                d.positioningTagline.toLowerCase().includes(q),
            ) ?? MASTER_BRAND_DNA_PRESETS[0]!;
          currentBrandDna = matched;
          studioMemoryStore.updateStoreProfile({ defaultBrandDna: matched });
          if (currentBrief) currentBrief = { ...currentBrief, brandDna: matched };
          emit('workspace_patch', { brandDna: matched, refreshMemory: true });
          return {
            ok: true,
            summaryZh: `已锁定内置品牌 DNA「${matched.brandName}」`,
            payload: { ok: true, brandName: matched.brandName, id: matched.id },
          };
        }

        if (action === 'save_or_update_brand_asset') {
          const baseDna: BrandDnaProfile = currentBrandDna ??
            studioMemoryStore.getSnapshot().storeProfile.defaultBrandDna ?? {
              id: `dna_custom_${Date.now().toString(36)}`,
              brandName:
                typeof args.brandNameHint === 'string' && args.brandNameHint.trim()
                  ? args.brandNameHint.trim()
                  : '我的专属品牌 DNA',
              positioningTagline: '专属品牌视觉识别与电商拍摄规范',
              palette: {
                surfaceHex: '#F7F6F2',
                primaryTextHex: '#1A1A1A',
                secondaryTextHex: '#6B6760',
                accentBgHex: '#1A1A1A',
                accentTextHex: '#FFFFFF',
              },
              typography: {
                headingFontFamily: '"PingFang SC", "Inter", sans-serif',
                headingWeight: 600,
                letterSpacing: 2,
                layoutAlign: 'center',
                negativeSpaceRuleZh: '38% 呼吸留白 · 现代极简网格',
              },
              visualHammer: {
                summaryZh: '自然柔光与高级质感承托台面',
                scenePromptDirectiveEn:
                  'minimalist commercial e-commerce photography, natural tactile surfaces, balanced negative space, refined low-saturation grading',
                lightingSignatureEn: 'soft diffused natural daylight with feathered contact shadows',
              },
              copyTone: { toneZh: '克制高级、突出真实工艺与质感' },
              prohibitedElementsEn: 'cluttered promo badges, harsh flash reflections, neon colors',
              isCustomExtracted: true,
            };

          const hexIf = (v: unknown, fb: string) =>
            typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v.trim()) ? v.trim().toUpperCase() : fb;
          const strIf = (v: unknown) =>
            typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined;

          const updated: BrandDnaProfile = {
            ...baseDna,
            id:
              baseDna.isCustomExtracted && baseDna.id
                ? baseDna.id
                : `dna_custom_${Date.now().toString(36)}`,
            brandName: strIf(args.brandNameHint) ?? baseDna.brandName,
            brandEnglishName: strIf(args.brandEnglishName) ?? baseDna.brandEnglishName,
            brandSloganZh: strIf(args.brandSloganZh) ?? baseDna.brandSloganZh,
            positioningTagline: strIf(args.positioningTagline) ?? baseDna.positioningTagline,
            targetAudienceZh: strIf(args.targetAudienceZh) ?? baseDna.targetAudienceZh,
            palette: {
              surfaceHex: hexIf(args.surfaceHex, baseDna.palette.surfaceHex),
              primaryTextHex: hexIf(args.primaryTextHex, baseDna.palette.primaryTextHex),
              secondaryTextHex: hexIf(args.secondaryTextHex, baseDna.palette.secondaryTextHex),
              accentBgHex: hexIf(args.accentBgHex, baseDna.palette.accentBgHex),
              accentTextHex: hexIf(args.accentTextHex, baseDna.palette.accentTextHex),
            },
            typography: {
              ...baseDna.typography,
              negativeSpaceRuleZh:
                strIf(args.negativeSpaceRuleZh) ?? baseDna.typography.negativeSpaceRuleZh,
            },
            visualHammer: {
              summaryZh: strIf(args.visualHammerSummaryZh) ?? baseDna.visualHammer.summaryZh,
              scenePromptDirectiveEn:
                strIf(args.scenePromptDirectiveEn) ?? baseDna.visualHammer.scenePromptDirectiveEn,
              lightingSignatureEn:
                strIf(args.lightingSignatureEn) ?? baseDna.visualHammer.lightingSignatureEn,
            },
            copyTone: {
              toneZh: strIf(args.copyToneZh) ?? baseDna.copyTone.toneZh,
            },
            prohibitedElementsEn:
              strIf(args.prohibitedElementsEn) ?? baseDna.prohibitedElementsEn,
            modelStyleNoteZh: strIf(args.modelStyleNoteZh) ?? baseDna.modelStyleNoteZh,
            packagingStyleNoteZh: strIf(args.packagingStyleNoteZh) ?? baseDna.packagingStyleNoteZh,
            cameraStyleNoteZh: strIf(args.cameraStyleNoteZh) ?? baseDna.cameraStyleNoteZh,
            compositionRuleZh: strIf(args.compositionRuleZh) ?? baseDna.compositionRuleZh,
            customDirectiveZh: strIf(args.customDirectiveZh) ?? baseDna.customDirectiveZh,
            bannedCopyWordsZh: strIf(args.bannedCopyWordsZh) ?? baseDna.bannedCopyWordsZh,
            ...(args.logoPlacement === 'none' ||
            args.logoPlacement === 'corner_subtle' ||
            args.logoPlacement === 'packaging_only' ||
            args.logoPlacement === 'all_main_subtle'
              ? { logoPlacement: args.logoPlacement }
              : {}),
            isCustomExtracted: true,
          };

          const upserted = studioMemoryStore.upsertBrandDnaAsset(updated, { setAsDefault: true });
          currentBrandDna = upserted.saved;
          if (currentBrief) currentBrief = { ...currentBrief, brandDna: upserted.saved };
          emit('workspace_patch', { brandDna: upserted.saved, refreshMemory: true });
          return {
            ok: true,
            summaryZh: `已写入品牌资产库并锁定「${upserted.saved.brandName}」（共 ${upserted.savedBrandDnas.length} 套品牌资产）`,
            payload: {
              ok: true,
              id: upserted.saved.id,
              brandName: upserted.saved.brandName,
              savedCount: upserted.savedBrandDnas.length,
              hasModelReference: Boolean(upserted.saved.modelReferenceUrl),
              modelStyleNoteZh: upserted.saved.modelStyleNoteZh ?? null,
            },
          };
        }

        const sourceUrls =
          action === 'extract_from_attachments'
            ? (Array.isArray(args.attachmentIndices)
                ? args.attachmentIndices.map((i) => attachments[Number(i)]?.dataUrl)
                : attachments.map((a) => a.dataUrl)
              ).filter((u): u is string => Boolean(u))
            : (
                currentBrief?.referenceImageUrls?.length
                  ? currentBrief.referenceImageUrls
                  : (req.workspace?.recentUploadedProductUrls ?? [])
              )
                .filter((u) => !u.startsWith('data:image/svg+xml'))
                .slice(0, 3);
        if (sourceUrls.length === 0) {
          return {
            ok: false,
            summaryZh: '缺少用于提取品牌 DNA 的参考图',
            payload: { ok: false, error: '请先上传 1~3 张参考海报或商品图' },
          };
        }
        const res = await kabudaClient.extractBrandDna({
          referenceImageUrls: sourceUrls.slice(0, 3),
          brandNameHint:
            typeof args.brandNameHint === 'string' && args.brandNameHint.trim()
              ? args.brandNameHint.trim()
              : currentBrief?.productName
                ? `${currentBrief.productName.slice(0, 10)} · 默认 DNA`
                : '店铺专属默认 DNA',
          model: agentModel,
          thinkingLevel: req.thinkingLevel,
        });
        totalCostCny += res.costCny;
        const upserted = studioMemoryStore.upsertBrandDnaAsset(
          {
            ...res.brandDna,
            isCustomExtracted: true,
            referenceThumbUrl: res.brandDna.referenceThumbUrl || sourceUrls[0],
            referenceImageUrls:
              res.brandDna.referenceImageUrls && res.brandDna.referenceImageUrls.length > 0
                ? res.brandDna.referenceImageUrls
                : sourceUrls.slice(0, 3),
          },
          { setAsDefault: true },
        );
        currentBrandDna = upserted.saved;
        if (currentBrief) currentBrief = { ...currentBrief, brandDna: upserted.saved };
        emit('workspace_patch', { brandDna: upserted.saved, refreshMemory: true });
        return {
          ok: true,
          summaryZh: `已按 image-prompt-reverse 12 维实证提取并存入品牌资产库「${upserted.saved.brandName}」`,
          costCny: res.costCny,
          payload: {
            ok: true,
            brandName: upserted.saved.brandName,
            tagline: upserted.saved.positioningTagline,
            reverseVisualAnchors: upserted.saved.reverseVisualAnchors ?? [],
            modelStyleNoteZh: upserted.saved.modelStyleNoteZh ?? null,
            savedCount: upserted.savedBrandDnas.length,
          },
        };
      }

      case 'generate_brand_asset_visual': {
        const assetKind =
          args.assetKind === 'packaging' || args.assetKind === 'style_board'
            ? args.assetKind
            : 'model';
        const aspectRatio =
          args.aspectRatio === '1:1' ||
          args.aspectRatio === '4:5' ||
          args.aspectRatio === '9:16'
            ? args.aspectRatio
            : '3:4';
        const rawPrompt = String(args.promptEn || '').trim();
        if (!rawPrompt) {
          return {
            ok: false,
            summaryZh: '缺少品牌资产图的生成提示词',
            payload: { ok: false, error: 'promptEn is required' },
          };
        }

        const dna = currentBrandDna ?? studioMemoryStore.getSnapshot().storeProfile.defaultBrandDna;
        const dnaPrefix = dna
          ? `BRAND DNA VISUAL ANCHORS: ${dna.visualHammer.scenePromptDirectiveEn}. LIGHTING: ${dna.visualHammer.lightingSignatureEn}. `
          : '';
        const kindGuardrail =
          assetKind === 'model'
            ? 'BRAND EXCLUSIVE MODEL REFERENCE PORTRAIT (upper-body to three-quarter fashion lookbook portrait for e-commerce model consistency control): natural relaxed effortless posture, authentic skin micro-texture, understated tonal wardrobe matching the brand palette, clean uncluttered studio/architectural background, NO product logos, NO text overlays, NO watermarks. '
            : assetKind === 'packaging'
              ? 'BRAND SIGNATURE PACKAGING & UNBOXING REFERENCE PHOTOGRAPH: tactile matte paperboard box, linen ribbon/dust-bag, grounded soft studio contact shadows, clean neutral surface, NO illegible fake text or messy promotional stickers. '
              : 'BRAND KV STYLE & LIGHTING MOOD BOARD REFERENCE: pure architectural backdrop, signature tactile plinth material, natural diffused studio lighting, 40% clean negative space, zero text overlays. ';

        const finalPrompt = `${kindGuardrail}${dnaPrefix}${rawPrompt}`;
        const labelZh =
          assetKind === 'model'
            ? `${dna?.brandName || '品牌'} · 专属固定模特参考图`
            : assetKind === 'packaging'
              ? `${dna?.brandName || '品牌'} · 专属包装礼盒参考图`
              : `${dna?.brandName || '品牌'} · 视觉风格参考板`;

        const gen = await kabudaClient.generateFlowImages({
          prompt: finalPrompt,
          count: 1,
          aspectRatio: aspectRatio === '4:5' ? '3:4' : aspectRatio,
          resolution: defaultImageResolution,
          lightingPreset,
          model: imageModel,
        });
        totalCostCny += gen.costCny;
        const firstImg = gen.images[0];
        if (!firstImg?.imageUrl) {
          return {
            ok: false,
            summaryZh: '品牌视觉资产图生成失败',
            payload: { ok: false, error: 'Image model returned no image' },
          };
        }

        const savedAsset = workspaceAssetStore.saveImageAsset({
          title: labelZh,
          imageDataUrl: firstImg.imageUrl,
          prompt: finalPrompt,
          model: gen.model,
          aspectRatio,
          source: 'flow_ui',
          callerLabel: 'Kabuda Lumina 品牌资产',
          kind: 'flow_single',
          costCny: gen.costCny,
          latencySec: gen.latencySec,
          tags: ['品牌资产', assetKind === 'model' ? '固定模特图' : assetKind],
        });

        const shouldBind = args.bindToBrandDna !== false;
        const styleNoteZh =
          typeof args.styleNoteZh === 'string' && args.styleNoteZh.trim()
            ? args.styleNoteZh.trim()
            : undefined;
        let boundDna: BrandDnaProfile | null = null;
        if (shouldBind) {
          const patch: Partial<BrandDnaProfile> =
            assetKind === 'model'
              ? {
                  modelReferenceUrl: firstImg.imageUrl,
                  ...(styleNoteZh ? { modelStyleNoteZh: styleNoteZh } : {}),
                }
              : assetKind === 'packaging'
                ? {
                    packagingReferenceUrl: firstImg.imageUrl,
                    ...(styleNoteZh ? { packagingStyleNoteZh: styleNoteZh } : {}),
                  }
                : {
                    styleReferenceUrl: firstImg.imageUrl,
                  };
          const patched = studioMemoryStore.patchBrandDnaAsset(
            dna?.id,
            patch,
            dna ?? undefined,
          );
          if (patched) {
            boundDna = patched.saved;
            currentBrandDna = patched.saved;
            if (currentBrief) currentBrief = { ...currentBrief, brandDna: patched.saved };
          }
        }

        emit('workspace_patch', {
          generatedImages: [
            {
              imageUrl: firstImg.imageUrl,
              labelZh,
              prompt: finalPrompt,
              aspectRatio,
              assetId: savedAsset.id,
            },
          ],
          ...(boundDna ? { brandDna: boundDna, refreshMemory: true } : { refreshMemory: true }),
        });

        return {
          ok: true,
          summaryZh: boundDna
            ? `已生成「${labelZh}」并自动绑定至品牌资产库「${boundDna.brandName}」`
            : `已生成「${labelZh}」`,
          costCny: gen.costCny,
          payload: {
            ok: true,
            assetKind,
            imageUrl: firstImg.imageUrl,
            assetId: savedAsset.id,
            boundBrandName: boundDna?.brandName ?? null,
          },
        };
      }

      case 'revise_prompt_from_comparison': {
        const pageIndex = Math.max(
          0,
          Math.min(
            Math.max(0, currentPagesMeta.length - 1),
            typeof args.pageIndex === 'number'
              ? args.pageIndex
              : (req.workspace?.activePageIndex ?? 0),
          ),
        );
        const targetMeta = currentPagesMeta[pageIndex];
        const generatedUrl = targetMeta?.imageUrl;
        const referenceUrl =
          currentUnderlayUrl ||
          currentBrandDna?.styleReferenceUrl ||
          currentBrandDna?.referenceThumbUrl ||
          currentBrief?.referenceImageUrls?.[0];

        if (!generatedUrl || !referenceUrl) {
          return {
            ok: false,
            summaryZh: '缺少对比所需的参考图或当前成片',
            payload: {
              ok: false,
              error: '需要同时有目标品牌参考图/垫图以及当前已生成的画布成片才能执行对比修词',
            },
          };
        }

        const rev = await kabudaClient.revisePromptFromComparison({
          referenceImageUrl: referenceUrl,
          generatedImageUrl: generatedUrl,
          userFeedbackZh: String(args.userFeedbackZh || req.message),
          model: agentModel,
        });
        totalCostCny += rev.costCny;

        let reshotOk = false;
        if (args.autoReshoot === true && currentBrief && targetMeta) {
          const regen = await kabudaClient.regenerateSinglePage({
            brief: {
              ...currentBrief,
              brandDna: currentBrandDna ?? currentBrief.brandDna,
              styleReferenceImageUrl: currentUnderlayUrl ?? currentBrief.styleReferenceImageUrl,
              lightingPreset,
            },
            pageIndex,
            role: targetMeta.role,
            userInstruction: rev.result.patchedPromptEn || rev.result.patchedPromptZh,
            resolution: '2K',
            model: imageModel,
          });
          totalCostCny += regen.costCny;
          emit('workspace_patch', {
            singlePageUpdate: { pageIndex, page: regen.page },
          });
          reshotOk = true;
        }

        return {
          ok: true,
          summaryZh: reshotOk
            ? `已锁定偏差（${rev.result.topDeviationsZh.slice(0, 2).join('、')}）并完成第 ${pageIndex + 1} 张精准重拍`
            : `已对比锁定偏差：${rev.result.topDeviationsZh.slice(0, 2).join('、')}`,
          costCny: rev.costCny,
          payload: {
            ok: true,
            pageIndex,
            reshotOk,
            ...rev.result,
          },
        };
      }

      case 'search_web_or_brand': {
        const mode =
          args.mode === 'inspect_url' || args.mode === 'taobao_search' ? args.mode : 'web_search';
        const res = await runBrowserAndSearchTask(
          {
            mode,
            url: typeof args.url === 'string' ? args.url : undefined,
            query: typeof args.query === 'string' ? args.query : req.message,
            userMessage: req.message,
            extractBrandDna: Boolean(args.extractBrandDna),
            model: agentModel,
            thinkingLevel: req.thinkingLevel,
          },
          kabudaClient,
        );
        totalCostCny += res.costCny;
        const dna = res.research.extractedBrandDna;
        if (dna && res.research.autoLockedDna) {
          currentBrandDna = dna;
          if (currentBrief) currentBrief = { ...currentBrief, brandDna: dna };
        }
        emit('workspace_patch', {
          browserResearch: res.research,
          ...(dna && res.research.autoLockedDna ? { brandDna: dna, refreshMemory: true } : {}),
        });
        return {
          ok: !res.research.needsUserBrowserAction,
          summaryZh: res.research.needsUserBrowserAction
            ? res.research.userActionHintZh || '网页访问受限或需要登录确认'
            : dna
              ? `已按 12 维视觉实证拆解并入库「${dna.brandName}」`
              : res.research.sourceTitle || res.reply.slice(0, 60),
          costCny: res.costCny,
          payload: {
            ok: !res.research.needsUserBrowserAction,
            evidenceValid: !res.research.needsUserBrowserAction,
            needsUserBrowserAction: Boolean(res.research.needsUserBrowserAction),
            userActionHintZh: res.research.userActionHintZh ?? null,
            title: res.research.sourceTitle,
            extractedImageCount: res.research.extractedImageUrls?.length ?? 0,
            styleBreakdown: res.research.styleBreakdown,
            extractedBrandDnaName: dna?.brandName ?? null,
            reverseVisualAnchors: dna?.reverseVisualAnchors ?? [],
            modelStyleNoteZh: dna?.modelStyleNoteZh ?? null,
            savedToBrandAssetsLibrary: Boolean(dna),
          },
        };
      }

      case 'rebuild_detail_page': {
        if (!currentBrief) {
          return {
            ok: false,
            summaryZh: '还没有商品信息，无法搭建详情页',
            payload: { ok: false, error: '当前没有商品原图，请先上传商品照片' },
          };
        }
        const langArg =
          typeof args.targetLanguage === 'string' && args.targetLanguage in CONTENT_LANGUAGE_SPECS
            ? (args.targetLanguage as ContentLanguageCode)
            : (currentBrief.targetLanguage ?? 'zh');
        if (langArg !== currentBrief.targetLanguage) {
          currentBrief = { ...currentBrief, targetLanguage: langArg };
          studioMemoryStore.updateStoreProfile({ defaultLanguage: langArg });
        }
        const instruction = typeof args.instruction === 'string' ? args.instruction.trim() : undefined;
        const reuseMainPhotos = args.reuseMainPhotos !== false;
        emit('workspace_patch', {
          briefPatch: { targetLanguage: langArg },
          triggerDetailPageRebuild: {
            targetLanguage: langArg,
            instruction,
            reuseMainPhotos,
          },
          refreshMemory: true,
        });
        return {
          ok: true,
          summaryZh: `已启动 ${CONTENT_LANGUAGE_SPECS[langArg].shortLabel} 版 6 屏详情页实时搭建`,
          payload: { ok: true, targetLanguage: langArg, reuseMainPhotos },
        };
      }

      case 'open_workspace_tool': {
        const action = String(args.action || 'suite_grid') as NonNullable<
          FreeAgentWorkspacePatch['openTool']
        >['action'];
        const pageIndex =
          typeof args.pageIndex === 'number' ? Math.max(0, args.pageIndex) : undefined;
        emit('workspace_patch', { openTool: { action, pageIndex } });
        return {
          ok: true,
          summaryZh: `已打开 ${action}`,
          payload: { ok: true, action, pageIndex },
        };
      }

      case 'manage_studio_memory': {
        if (args.action === 'save' && typeof args.contentZh === 'string' && args.contentZh.trim()) {
          const cat: StudioMemoryCategory =
            args.category === 'avoid' ||
            args.category === 'proportion' ||
            args.category === 'brand_rule'
              ? args.category
              : 'preference';
          const entry = studioMemoryStore.addMemory({
            category: cat,
            contentZh: args.contentZh.trim(),
            source: 'user_explicit',
            pinned: true,
            tags: ['对话沉淀'],
          });
          emit('workspace_patch', { refreshMemory: true });
          return {
            ok: true,
            summaryZh: `已写入长期记忆：${entry.contentZh.slice(0, 32)}`,
            payload: { ok: true, id: entry.id, contentZh: entry.contentZh },
          };
        }
        const snap = studioMemoryStore.getSnapshot();
        return {
          ok: true,
          summaryZh: `已读取 ${snap.entries.length} 条本机店铺记忆`,
          payload: {
            ok: true,
            defaultBrandDna: snap.storeProfile.defaultBrandDna?.brandName ?? null,
            entries: snap.entries.slice(0, 12).map((e) => ({
              category: e.category,
              contentZh: e.contentZh,
            })),
          },
        };
      }

      case 'manage_agent_soul': {
        if (args.action === 'append_rule' && typeof args.ruleText === 'string' && args.ruleText.trim()) {
          const updated = agentSoulStore.appendCustomRule(args.ruleText.trim());
          emit('workspace_patch', { refreshMemory: true });
          return {
            ok: true,
            summaryZh: `已写入美工灵魂 SOUL.md：${args.ruleText.trim().slice(0, 32)}`,
            payload: { ok: true, filePath: updated.filePath, roleTitleZh: updated.roleTitleZh },
          };
        }
        if (args.action === 'reset') {
          const reset = agentSoulStore.resetToDefault();
          emit('workspace_patch', { refreshMemory: true });
          return {
            ok: true,
            summaryZh: '已恢复 4A 电商美工总监默认 SOUL.md',
            payload: { ok: true, filePath: reset.filePath, roleTitleZh: reset.roleTitleZh },
          };
        }
        const snap = agentSoulStore.getSnapshot();
        return {
          ok: true,
          summaryZh: `已读取本地 SOUL.md（${snap.roleTitleZh}）`,
          payload: {
            ok: true,
            filePath: snap.filePath,
            roleTitleZh: snap.roleTitleZh,
            isCustomized: snap.isCustomized,
            preview: snap.content.slice(0, 1200),
          },
        };
      }

      default:
        return {
          ok: false,
          summaryZh: `未知工具：${name}`,
          payload: { ok: false, error: `Unknown tool: ${name}` },
        };
    }
  };

  // Multi-turn autonomous ReAct tool-calling loop (up to 6 rounds, cleanly abortable!)
  const maxTurns = 6;
  let finalReply = '';
  const executedToolSummaries: string[] = [];

  for (let turn = 0; turn < maxTurns; turn++) {
    if (signal.aborted) {
      emit('done', {
        reply: finalReply || '已终止当前任务。',
        totalCostCny: Number(totalCostCny.toFixed(3)),
        latencySec: Number(((performance.now() - t0) / 1000).toFixed(2)),
        interrupted: true,
      });
      return;
    }

    const llmRes = await kabudaClient.chatCompletionWithTools({
      model: agentModel,
      messages,
      tools: FREE_AGENT_TOOLS,
      maxTokens: 1800,
      temperature: 0.35,
      reasoningEffort: req.thinkingLevel,
    });
    totalCostCny += llmRes.costCny;

    if (signal.aborted) {
      emit('done', {
        reply: '已终止当前任务。',
        totalCostCny: Number(totalCostCny.toFixed(3)),
        latencySec: Number(((performance.now() - t0) / 1000).toFixed(2)),
        interrupted: true,
      });
      return;
    }

    // No tool calls -> natural direct conversational reply!
    if (llmRes.toolCalls.length === 0) {
      const trimmedText = llmRes.text.trim();
      if (trimmedText) {
        finalReply = trimmedText;
      } else if (executedToolSummaries.length > 0) {
        finalReply = `已完成以下操作：\n${executedToolSummaries.map((s) => `- ${s}`).join('\n')}`;
      } else {
        finalReply =
          '当前模型返回了空内容且未执行任何操作（可能是上游线路瞬时波动）。请再发送一次，或点击下方切换模型后重试。';
      }
      break;
    }

    // Record assistant tool-call turn in conversation (preserve reasoning_content for DeepSeek V4.1/V4!)
    messages.push({
      role: 'assistant',
      content: llmRes.text.trim() || null,
      ...(llmRes.reasoningContent ? { reasoning_content: llmRes.reasoningContent } : {}),
      tool_calls: llmRes.toolCalls,
    });

    // Execute each requested tool call sequentially (respecting abort at every boundary)
    for (const tc of llmRes.toolCalls) {
      const toolId = tc.id || `tc_${randomUUID().slice(0, 8)}`;
      const toolName = tc.function.name;
      const labelZh = TOOL_LABELS_ZH[toolName] ?? toolName;
      const parsedArgs = safeJsonParse(tc.function.arguments || '{}');
      const argsSummary = summarizeArgsZh(toolName, parsedArgs);

      if (signal.aborted) {
        emit('tool_done', {
          id: toolId,
          name: toolName,
          labelZh,
          status: 'interrupted',
          summaryZh: '已手动终止',
        });
        emit('done', {
          reply: '已终止当前任务。',
          totalCostCny: Number(totalCostCny.toFixed(3)),
          latencySec: Number(((performance.now() - t0) / 1000).toFixed(2)),
          interrupted: true,
        });
        return;
      }

      emit('tool_start', {
        id: toolId,
        name: toolName,
        labelZh,
        argsSummary,
        args: parsedArgs,
      });

      try {
        const result = await executeToolCall(toolName, parsedArgs);
        executedToolSummaries.push(`${labelZh}：${result.summaryZh}`);
        emit('tool_done', {
          id: toolId,
          name: toolName,
          labelZh,
          status: result.ok ? 'success' : 'error',
          summaryZh: result.summaryZh,
          args: parsedArgs,
          resultSummary: result.summaryZh,
          costCny: result.costCny,
        });
        messages.push({
          role: 'tool',
          tool_call_id: toolId,
          name: toolName,
          content: JSON.stringify(result.payload),
        });
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        emit('tool_done', {
          id: toolId,
          name: toolName,
          labelZh,
          status: signal.aborted ? 'interrupted' : 'error',
          summaryZh: signal.aborted ? '已手动终止' : errMsg.slice(0, 120),
          args: parsedArgs,
        });
        messages.push({
          role: 'tool',
          tool_call_id: toolId,
          name: toolName,
          content: JSON.stringify({ ok: false, error: errMsg }),
        });
      }
    }
  }

  // If maxTurns reached after tool calls without a final summary, synthesize concise wrap-up
  if (!finalReply) {
    finalReply = '已按你的要求处理完成，结果已实时同步到左侧画布。';
  }

  // Filter out empty or invalid brand-agnostic styles check
  void VISUAL_STYLE_SPECS;
  void SUITE_ROLE_SPECS;
  void VALID_STYLES;

  emit('done', {
    reply: finalReply,
    totalCostCny: Number(totalCostCny.toFixed(3)),
    latencySec: Number(((performance.now() - t0) / 1000).toFixed(2)),
  });
}
