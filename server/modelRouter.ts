/**
 * Lumina Jewelry Studio (Route B) — Kabuda AI Studio Model Catalog & Smart Task Router
 * Target Gateway: https://39.96.211.22/v1
 *
 * Maintains verified RMB pricing, reference-image limits, endpoint transport modes
 * (JSON `/v1/images/generations` vs multipart `/v1/images/edits` vs `/v1/chat/completions`),
 * alias normalization, and jewelry-specific task routing.
 */

import type { KabudaModelCategory, KabudaModelInfo } from '../src/services/apiClient';
import {
  estimateImageUnitPriceCny,
  type ImageResolutionTier,
} from '../src/types/document';

export type ModelEndpointMode =
  | 'json_generations'
  | 'multipart_edits'
  | 'chat_completions';

export type RoutingTaskKind =
  | 'hero_scene'
  | 'roi_wear'
  | 'sku_variant'
  | 'fast_draft'
  | 'bg_inpaint'
  | 'transparent_prop'
  | 'jade_luxury'
  | 'ultra_wide_banner'
  | 'brand_model'
  | 'perception'
  | 'qa_judge'
  | 'qa_fast'
  | 'agent_plan'
  | 'svg_promo'
  | 'product_analyze'
  | 'suite_backdrop'
  | 'agent_chat';

export interface KabudaModelSpec extends KabudaModelInfo {
  endpointMode: ModelEndpointMode;
  maxRefs: number;
  supportedResolutions: ReadonlyArray<'1K' | '2K' | '4K' | '8K'>;
  bestFor: string;
  aliases?: ReadonlyArray<string>;
}

/**
 * Verified Kabuda AI Studio model catalog & pricing (RMB per image / per request).
 */
export const KABUDA_MODEL_CATALOG: ReadonlyArray<KabudaModelSpec> = [
  {
    id: 'banana-3',
    label: 'Banana 3 · 高奢主图/佩戴/感知旗舰 (1K-8K · 14参考图)',
    category: 'image_gen',
    recommended: true,
    estimatedCostCny: 0.27,
    supportsRefImages: true,
    supports4K: true,
    provider: 'Kabuda / Banana 3',
    endpointMode: 'json_generations',
    maxRefs: 14,
    supportedResolutions: ['1K', '2K', '4K', '8K'],
    bestFor: '主图锁型场景、ROI 物理佩戴、8K 微距、法线/深度感知图',
    aliases: ['nano-banana-2', 'nano-banana', 'banana3', 'nb3'],
  },
  {
    id: 'gpt-image-2.6-sunburst-特价',
    label: 'GPT Image 2.6 Sunburst 特价 · 极速4K变体与底图重绘',
    category: 'image_edit',
    recommended: true,
    estimatedCostCny: 0.09,
    supportsRefImages: true,
    supports4K: true,
    provider: 'OpenAI / GPT Image 2.6',
    endpointMode: 'multipart_edits',
    maxRefs: 8,
    supportedResolutions: ['1K', '2K', '4K'],
    bestFor: '高速 4K 场景/SKU 批量变体、Layer 0 空景去主体补全',
    aliases: ['gpt-image-2.6-sunburst', 'gpt-image-2.6', 'sunburst'],
  },
  {
    id: 'gpt-image-2.6-flare-特价',
    label: 'GPT Image 2.6 Flare 特价 · 极速草图探索',
    category: 'image_gen',
    recommended: false,
    estimatedCostCny: 0.09,
    supportsRefImages: true,
    supports4K: true,
    provider: 'OpenAI / GPT Image 2.6',
    endpointMode: 'multipart_edits',
    maxRefs: 8,
    supportedResolutions: ['1K', '2K', '4K'],
    bestFor: '低成本快速构图与创意草图验证',
    aliases: ['gpt-image-2.6-flare', 'flare'],
  },
  {
    id: 'tt-image-2.6',
    label: 'TT Image 2.6 · 透明底PNG道具/排版元素 (16参考图)',
    category: 'image_gen',
    recommended: true,
    estimatedCostCny: 0.065,
    supportsRefImages: true,
    supports4K: false,
    provider: 'TT Image 2.6',
    endpointMode: 'json_generations',
    maxRefs: 16,
    supportedResolutions: ['1K', '2K'],
    bestFor: '透明背景道具素材、珠宝主体抠离、中英文海报字效',
    aliases: ['tt-2.6', 'tt-image'],
  },
  {
    id: 'doubao-seedream-5-5-261028',
    label: 'Seedream 5.5 · 东方翡翠玉石与新中式高奢美学',
    category: 'image_gen',
    recommended: false,
    estimatedCostCny: 0.33,
    supportsRefImages: true,
    supports4K: false,
    provider: 'ByteDance / Seedream 5.5',
    endpointMode: 'json_generations',
    maxRefs: 14,
    supportedResolutions: ['1K', '2K'],
    bestFor: '翡翠、和田玉、黄金古法金与东方意境高奢大片',
    aliases: ['seedream-5.5', 'seedream', 'doubao-seedream'],
  },
  {
    id: 'muse-image',
    label: 'Muse Image · 超宽幅 4:1 / 8:1 / 1:8 电商详情横幅',
    category: 'image_gen',
    recommended: false,
    estimatedCostCny: 0.10,
    supportsRefImages: true,
    supports4K: false,
    provider: 'Muse Image',
    endpointMode: 'json_generations',
    maxRefs: 10,
    supportedResolutions: ['1K', '2K'],
    bestFor: '超宽幅品牌 Banner、天猫/京东详情页长图横幅',
    aliases: ['muse'],
  },
  {
    id: 'banana-2.1',
    label: 'Banana 2.1 · 品牌固定模特资产一致性 (14参考图)',
    category: 'image_edit',
    recommended: false,
    estimatedCostCny: 0.22,
    supportsRefImages: true,
    supports4K: true,
    provider: 'Kabuda / Banana 2.1',
    endpointMode: 'json_generations',
    maxRefs: 14,
    supportedResolutions: ['1K', '2K', '4K'],
    bestFor: '品牌专属固定模特连拍与肤质稳定输出',
    aliases: ['banana2.1'],
  },
  {
    id: 'banana-pro',
    label: 'Banana Pro · 高精度影棚人像与固定模特 (10参考图)',
    category: 'image_edit',
    recommended: false,
    estimatedCostCny: 0.23,
    supportsRefImages: true,
    supports4K: true,
    provider: 'Kabuda / Banana Pro',
    endpointMode: 'json_generations',
    maxRefs: 10,
    supportedResolutions: ['1K', '2K', '4K'],
    bestFor: '人像佩戴精细光影控制与品牌视觉一致性',
    aliases: ['bananapro'],
  },
  {
    id: 'gem-4-neon',
    label: 'Gem 4 Neon (VIP) · 高速多模态识品/KV拆解/一致性核验',
    category: 'vision_qa',
    recommended: true,
    estimatedCostCny: 0.045,
    supportsRefImages: true,
    supports4K: false,
    provider: 'Google / Gem 4 (DE-gm-vip-pro)',
    endpointMode: 'chat_completions',
    maxRefs: 8,
    supportedResolutions: ['1K'],
    bestFor: 'DE-gm-vip-pro 线路：跨行业识品、品牌 KV 基因提取、原图 vs 成图一致性严检',
    aliases: ['gem4-neon', 'gemini-4-neon', 'neon'],
  },
  {
    id: 'deepseek-v4.1-flash-1214',
    label: 'DeepSeek V4.1 Flash (1214) · 1214新版多模态推理/并发调工具/5折',
    category: 'vision_qa',
    recommended: true,
    estimatedCostCny: 0.005,
    supportsRefImages: true,
    supports4K: false,
    provider: 'DeepSeek (1214 · 官方5折)',
    endpointMode: 'chat_completions',
    maxRefs: 8,
    supportedResolutions: ['1K'],
    bestFor: 'DeepSeek 1214 最新权重：1M上下文、原生多模态看图、极速并发工具调用与详情页编排（¥1/¥4每百万tokens）',
    aliases: ['deepseek-1214', 'ds-1214', 'deepseek-v4.1-flash', 'deepseek'],
  },
  {
    id: 'deepseek-v4-pro',
    label: 'DeepSeek V4 Pro · 深度逻辑推理/复杂策划/官方5折',
    category: 'agent_llm',
    recommended: false,
    estimatedCostCny: 0.02,
    supportsRefImages: true,
    supports4K: false,
    provider: 'DeepSeek (官方5折)',
    endpointMode: 'chat_completions',
    maxRefs: 4,
    supportedResolutions: ['1K'],
    bestFor: '复杂品牌定位推演、高转化英文/多语详情页文案与长链路策划（¥4.5/¥13.5每百万tokens）',
    aliases: ['deepseek-pro', 'ds-pro'],
  },
  {
    id: 'gem-4-hydrogen',
    label: 'Gem 4 Hydrogen · 珠宝多图并排一致性 QA 质检裁判',
    category: 'vision_qa',
    recommended: true,
    estimatedCostCny: 0.015,
    supportsRefImages: true,
    supports4K: false,
    provider: 'Google / Gem 4',
    endpointMode: 'chat_completions',
    maxRefs: 8,
    supportedResolutions: ['1K'],
    bestFor: '原图 vs 成图爪镶结构、贵金属色准、阴影贴合严苛打分',
    aliases: ['gem-4', 'gemini-4'],
  },
  {
    id: 'gem-3.8-flash',
    label: 'Gem 3.8 Flash · 毫秒级视觉初筛与材质识别',
    category: 'vision_qa',
    recommended: false,
    estimatedCostCny: 0.004,
    supportsRefImages: true,
    supports4K: false,
    provider: 'Google / Gem 3.8',
    endpointMode: 'chat_completions',
    maxRefs: 8,
    supportedResolutions: ['1K'],
    bestFor: '低成本批量初筛、主光源方向估计与材质标签识别',
    aliases: ['gem-3.8', 'gemini-flash'],
  },
  {
    id: 'claude-sonnet-5',
    label: 'Claude Sonnet 5 · 画布指令总线 Agent & 可编辑 SVG 排版',
    category: 'agent_llm',
    recommended: true,
    estimatedCostCny: 0.02,
    supportsRefImages: true,
    supports4K: false,
    provider: 'Anthropic / Claude 5',
    endpointMode: 'chat_completions',
    maxRefs: 4,
    supportedResolutions: ['1K'],
    bestFor: '自然语言规划 ¥0 本地 GPU/画布指令、生成可编辑奢品 SVG 促销贴片',
    aliases: ['claude-5', 'claude-sonnet', 'sonnet-5'],
  },
];

/** Exact Kabuda RMB unit cost table */
export const KABUDA_MODEL_PRICE_CNY: Readonly<Record<string, number>> = Object.fromEntries(
  KABUDA_MODEL_CATALOG.map((m) => [m.id, m.estimatedCostCny ?? 0.27]),
);

/**
 * Pixel size map for GPT Image 2.6 Sunburst / Flare (`POST /v1/images/edits` & `/generations`).
 */
export const GPT26_SIZE_MAP: Readonly<Record<string, string>> = {
  '1K|1:1': '1536x1536',
  '1K|16:9': '1536x864',
  '1K|9:16': '864x1536',
  '1K|4:3': '1536x1152',
  '1K|3:4': '1152x1536',
  '1K|4:5': '1224x1536',
  '2K|1:1': '2048x2048',
  '2K|16:9': '2048x1152',
  '2K|9:16': '1152x2048',
  '2K|4:3': '2048x1536',
  '2K|3:4': '1536x2048',
  '2K|4:5': '1638x2048',
  '4K|1:1': '3840x3840',
  '4K|16:9': '3840x2160',
  '4K|9:16': '2160x3840',
  '4K|4:3': '3840x2880',
  '4K|3:4': '2880x3840',
  '4K|4:5': '3072x3840',
};

const SPEC_BY_ID = new Map<string, KabudaModelSpec>();
const ALIAS_TO_ID = new Map<string, string>();

for (const spec of KABUDA_MODEL_CATALOG) {
  SPEC_BY_ID.set(spec.id, spec);
  ALIAS_TO_ID.set(spec.id.toLowerCase(), spec.id);
  for (const alias of spec.aliases ?? []) {
    ALIAS_TO_ID.set(alias.toLowerCase(), spec.id);
  }
}

const DEFAULT_TASK_MODEL: Record<RoutingTaskKind, string> = {
  hero_scene: 'banana-3',
  roi_wear: 'banana-3',
  sku_variant: 'gpt-image-2.6-sunburst-特价',
  fast_draft: 'gpt-image-2.6-flare-特价',
  bg_inpaint: 'gpt-image-2.6-sunburst-特价',
  transparent_prop: 'tt-image-2.6',
  jade_luxury: 'doubao-seedream-5-5-261028',
  ultra_wide_banner: 'muse-image',
  brand_model: 'banana-pro',
  perception: 'banana-3',
  qa_judge: 'gem-4-neon',
  qa_fast: 'gem-4-hydrogen',
  agent_plan: 'claude-sonnet-5',
  svg_promo: 'claude-sonnet-5',
  product_analyze: 'gem-4-neon',
  suite_backdrop: 'banana-3',
  agent_chat: 'claude-sonnet-5',
};

export interface RouteHints {
  prompt?: string;
  stylePreset?: string;
  aspectRatio?: string;
  resolution?: '1K' | '2K' | '4K' | '8K';
  hasRefImages?: boolean;
}

export interface RoutedModelDecision {
  modelId: string;
  spec: KabudaModelSpec;
  endpointMode: ModelEndpointMode;
  reason: string;
  aliasedFrom?: string;
}

export function normalizeModelId(rawModel?: string): {
  modelId: string | null;
  aliasedFrom?: string;
} {
  if (!rawModel) return { modelId: null };
  const trimmed = rawModel.trim();
  if (!trimmed) return { modelId: null };

  const direct = SPEC_BY_ID.get(trimmed);
  if (direct) return { modelId: direct.id };

  const mapped = ALIAS_TO_ID.get(trimmed.toLowerCase());
  if (mapped) {
    return {
      modelId: mapped,
      aliasedFrom: mapped !== trimmed ? trimmed : undefined,
    };
  }
  // Allow unknown custom gateway model IDs to pass through untouched
  return { modelId: trimmed };
}

export function getModelSpec(modelId: string): KabudaModelSpec | undefined {
  const { modelId: normalized } = normalizeModelId(modelId);
  return normalized ? SPEC_BY_ID.get(normalized) : undefined;
}

export function isGptImage26Model(modelId: string): boolean {
  return modelId.startsWith('gpt-image-2.6');
}

export function resolveGpt26PixelSize(
  resolution: '1K' | '2K' | '4K' | '8K' = '2K',
  aspectRatio = '1:1',
): { pixelSize: string; outputResolution: '1K' | '2K' | '4K' } {
  const outputResolution: '1K' | '2K' | '4K' = resolution === '8K' ? '4K' : resolution;
  const key = `${outputResolution}|${aspectRatio}`;
  const pixelSize =
    GPT26_SIZE_MAP[key] ?? GPT26_SIZE_MAP[`${outputResolution}|1:1`] ?? '2048x2048';
  return { pixelSize, outputResolution };
}

export function getMaxRefImages(modelId: string): number {
  return getModelSpec(modelId)?.maxRefs ?? 14;
}

export function estimateModelCostCny(
  modelId: string,
  count = 1,
  resolution?: ImageResolutionTier,
): number {
  const { modelId: normalized } = normalizeModelId(modelId);
  const id = normalized ?? modelId;
  const spec = SPEC_BY_ID.get(id);
  const unit =
    resolution && spec && (spec.category === 'image_gen' || spec.category === 'image_edit')
      ? estimateImageUnitPriceCny(id, resolution)
      : ((normalized ? KABUDA_MODEL_PRICE_CNY[normalized] : undefined) ?? 0.27);
  return Number((unit * Math.max(1, count)).toFixed(4));
}

/**
 * Intelligent task-to-model routing matrix for Lumina Jewelry Studio.
 */
export function routeModelForTask(
  task: RoutingTaskKind,
  requestedModel?: string,
  hints?: RouteHints,
): RoutedModelDecision {
  const { modelId: normalizedRequested, aliasedFrom } = normalizeModelId(requestedModel);

  // If caller explicitly selected a recognized model (and didn't just inherit default alias for a specialized task)
  if (normalizedRequested) {
    const spec = SPEC_BY_ID.get(normalizedRequested);
    if (spec) {
      const effectiveMode: ModelEndpointMode =
        isGptImage26Model(spec.id) && hints?.hasRefImages
          ? 'multipart_edits'
          : spec.endpointMode === 'multipart_edits' && !hints?.hasRefImages
            ? 'json_generations'
            : spec.endpointMode;
      return {
        modelId: spec.id,
        spec,
        endpointMode: effectiveMode,
        reason: aliasedFrom
          ? `模型别名 ${aliasedFrom} 自动映射至 Kabuda 认证模型 ${spec.id}`
          : `使用指定模型 ${spec.id}`,
        aliasedFrom,
      };
    }

    // Pass-through for unlisted live gateway model IDs
    const fallbackSpec = SPEC_BY_ID.get(DEFAULT_TASK_MODEL[task])!;
    return {
      modelId: normalizedRequested,
      spec: {
        ...fallbackSpec,
        id: normalizedRequested,
        label: normalizedRequested,
      },
      endpointMode: isGptImage26Model(normalizedRequested) && hints?.hasRefImages
        ? 'multipart_edits'
        : fallbackSpec.endpointMode,
      reason: `透传自定义网关模型 ${normalizedRequested}`,
    };
  }

  // Content-aware automatic routing for `hero_scene`
  let selectedTask: RoutingTaskKind = task;
  if (task === 'hero_scene' && hints) {
    const combined = `${hints.stylePreset ?? ''} ${hints.prompt ?? ''}`.toLowerCase();
    if (hints.aspectRatio && ['4:1', '8:1', '1:8', '21:9'].includes(hints.aspectRatio)) {
      selectedTask = 'ultra_wide_banner';
    } else if (/翡翠|和田玉|玉石|国风|古法金|东方|jade|chinese luxury/.test(combined)) {
      selectedTask = 'jade_luxury';
    } else if (/透明底|抠图|贴纸|道具|transparent|png prop/.test(combined)) {
      selectedTask = 'transparent_prop';
    } else if (/极速|批量|变体|sku|fast|variant|sunburst/.test(combined)) {
      selectedTask = 'sku_variant';
    } else if (/草图|快出|draft|flare/.test(combined)) {
      selectedTask = 'fast_draft';
    }
  }

  const targetId = DEFAULT_TASK_MODEL[selectedTask];
  const spec = SPEC_BY_ID.get(targetId)!;
  const effectiveMode: ModelEndpointMode =
    isGptImage26Model(spec.id) && hints?.hasRefImages
      ? 'multipart_edits'
      : spec.endpointMode === 'multipart_edits' && !hints?.hasRefImages
        ? 'json_generations'
        : spec.endpointMode;

  return {
    modelId: spec.id,
    spec,
    endpointMode: effectiveMode,
    reason: `任务路由 (${selectedTask}) → ${spec.id} (${spec.bestFor})`,
  };
}

/**
 * Returns the frontend-facing `KabudaModelInfo[]` contract for `GET /api/kabuda/models`.
 */
export function getPublicModelCatalog(category?: KabudaModelCategory): KabudaModelInfo[] {
  const list = category
    ? KABUDA_MODEL_CATALOG.filter((m) => m.category === category)
    : KABUDA_MODEL_CATALOG;

  return list.map((m) => ({
    id: m.id,
    label: m.label,
    category: m.category,
    recommended: m.recommended,
    estimatedCostCny: m.estimatedCostCny,
    supportsRefImages: m.supportsRefImages,
    supports4K: m.supports4K,
    provider: m.provider,
  }));
}
