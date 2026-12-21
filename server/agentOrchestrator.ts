/**
 * Lumina Jewelry Studio (Route B) — Natural-Language Canvas Command Bus Agent
 *
 * Powered by `claude-sonnet-5` via Kabuda AI Studio in live mode, with a rich
 * multi-intent Chinese luxury jewelry rule-based planner in mock/demo mode.
 *
 * Core Principle: ALWAYS prioritize ¥0 local GPU/Canvas commands (transform,
 * 2.5D GPU relight, Tri-Zone CIE Lab color lock, vector text, adjustments,
 * inspection tools) over expensive cloud AI image regeneration!
 */

import type {
  AgentChatRequest,
  AgentChatResponse,
  AgentDocumentSnapshot,
  AgentLayerSummary,
  AgentPlanRequest,
  AgentPlanResponse,
  BrowserResearchRequest,
  SuitePageOverview,
} from '../src/services/apiClient';
import { extractFirstUrlFromMessage } from './browserSearchAgent';
import type { StudioCommand } from '../src/types/commands';
import {
  DEFAULT_SUITE_ROLES,
  ECOMMERCE_PLATFORM_SPECS,
  VISUAL_STYLE_SPECS,
  type AdjustmentData,
  type BlendMode,
  type EcommercePlatform,
  type PreciousMetalPreset,
  type ProductAnalysisBrief,
  type RelightConfig,
  type RelightPresetName,
  type SuiteRole,
  type TextLayerData,
  type TriZoneConfig,
  type TriZoneMode,
  type VisualStyleId,
} from '../src/types/document';
import {
  KabudaClient,
  KabudaUpstreamError,
  type ChatCompletionMessage,
  type ChatContentPart,
} from './kabudaClient';
import { routeModelForTask } from './modelRouter';
import { METAL_DISPLAY_LABELS } from './suiteDirector';

const VALID_BLEND_MODES = new Set<BlendMode>([
  'normal',
  'multiply',
  'screen',
  'overlay',
  'soft-light',
  'hard-light',
  'darken',
  'lighten',
  'color',
  'luminosity',
]);

const VALID_METAL_PRESETS = new Set<PreciousMetalPreset>([
  'silver_925',
  'platinum_950',
  'gold_18k',
  'gold_14k',
  'rose_gold_18k',
  'gold_24k',
]);

const VALID_TRIZONE_MODES = new Set<TriZoneMode>(['strict', 'metal_edge', 'gem_refract']);

const VALID_RELIGHT_PRESETS = new Set<string>([
  'custom',
  'studio_softbox',
  'black_card_metal',
  'diamond_glint',
  'editorial_warm',
  'museum_cool',
]);

const AGENT_SYSTEM_PROMPT = `You are the AI Studio Director inside Lumina Jewelry Studio (a luxury jewelry GPU retouching & Kabuda AI workbench).
Your job is to translate the jewelry designer's natural-language instruction into an ordered array of typed StudioCommand JSON actions executed on the Unified Studio Command Bus.

## CRITICAL COST & ARCHITECTURE POLICY
1. **PRIORITIZE ¥0 LOCAL GPU / CANVAS COMMANDS** whenever the request can be fulfilled non-destructively:
   - Positioning / scaling / rotating layers -> MOVE_LAYER
   - Opacity / blend mode / visibility / order / delete -> SET_LAYER_OPACITY, SET_LAYER_BLEND, TOGGLE_LAYER_VISIBLE, REORDER_LAYER, DELETE_LAYER
   - Lighting style (black card, Tiffany cool, softbox, diamond glint, warm editorial, light direction, bokeh) -> APPLY_RELIGHT_PRESET and/or UPDATE_RELIGHT (¥0 real-time 2.5D GPU shader!)
   - Color cast / yellow drift / metal hue lock / engraving fidelity -> UPDATE_TRIZONE + TRIGGER_LAB_COLOR_LOCK (¥0 local Web Worker CIE Lab ΔE00 lock!)
   - Typography / titles / prices / watermarks -> ADD_TEXT_LAYER (¥0 crisp vector text!)
   - Global exposure / contrast / clarity / warmth tweaks -> SET_ADJUSTMENTS
   - Inspection A/B compare or loupe -> SET_SPLIT_WIPE, TOGGLE_LOUPE
2. **ONLY** emit paid cloud AI commands (TRIGGER_AI_SCENE or TRIGGER_AI_ROI_WEARING) if the designer explicitly asks to generate/replace a photographic background scene or synthesize wearing the jewelry onto a human model!
   - For hero scene / ROI wearing use model "banana-3"; for jade/Oriental luxury use "doubao-seedream-5-5-261028"; for fast 4K SKU variants use "gpt-image-2.6-sunburst-特价".

## ALLOWED StudioCommand UNION (exact JSON keys)
- { "type": "MOVE_LAYER", "layerId": string, "x": number, "y": number, "scaleX"?: number, "scaleY"?: number, "rotation"?: number }
- { "type": "SET_LAYER_OPACITY", "layerId": string, "opacity": number } // 0..1
- { "type": "SET_LAYER_BLEND", "layerId": string, "blendMode": "normal"|"multiply"|"screen"|"overlay"|"soft-light"|"hard-light"|"darken"|"lighten"|"color"|"luminosity" }
- { "type": "TOGGLE_LAYER_VISIBLE", "layerId": string, "visible"?: boolean }
- { "type": "REORDER_LAYER", "layerId": string, "toIndex": number }
- { "type": "DELETE_LAYER", "layerId": string }
- { "type": "ADD_TEXT_LAYER", "name"?: string, "text": string, "x"?: number, "y"?: number, "fontSize"?: number, "fontFamily"?: string, "fontWeight"?: number|string, "color"?: string, "letterSpacing"?: number, "lineHeight"?: number, "align"?: "left"|"center"|"right", "backgroundColor"?: string, "padding"?: number, "borderRadius"?: number }
- { "type": "UPDATE_TEXT_LAYER", "layerId": string, "name"?: string, "patch": { "text"?: string, "fontSize"?: number, "fontFamily"?: string, "fontWeight"?: number|string, "color"?: string, "letterSpacing"?: number, "lineHeight"?: number, "align"?: "left"|"center"|"right", "backgroundColor"?: string, "padding"?: number, "borderRadius"?: number } }
- { "type": "RESIZE_DOCUMENT", "width": number, "height": number, "rescaleLayers"?: boolean }
- { "type": "APPLY_RELIGHT_PRESET", "presetName": "studio_softbox"|"black_card_metal"|"diamond_glint"|"editorial_warm"|"museum_cool" }
- { "type": "UPDATE_RELIGHT", "patch": { "enabled"?: boolean, "lightX"?: -1..1, "lightY"?: -1..1, "softbox"?: 0..1, "blackCard"?: 0..1, "rim"?: 0..1, "sharpness"?: 0..1, "temperature"?: -1..1, "hueLock"?: boolean, "focusDepth"?: 0..1, "bokeh"?: 0..1, "glint"?: 0..1 } }
- { "type": "UPDATE_TRIZONE", "patch": { "enabled"?: boolean, "mode"?: "strict"|"metal_edge"|"gem_refract", "edgeAbsorptionPx"?: 2..16, "hfStrength"?: 0..1, "chromaLockStrength"?: 0..1, "ambientLumaBlend"?: 0..1, "metalPreset"?: "silver_925"|"platinum_950"|"gold_18k"|"gold_14k"|"rose_gold_18k"|"gold_24k" } }
- { "type": "SET_ROI_BOX", "roiBox": { "x": number, "y": number, "width": number, "height": number, "jewelryMm": number, "bodyRefMm": number, "bodyRefPx": number } | null }
- { "type": "SET_ADJUSTMENTS", "layerId"?: string, "patch": { "exposure"?: -1..1, "contrast"?: -1..1, "highlights"?: -1..1, "shadows"?: -1..1, "saturation"?: -1..1, "temperature"?: -1..1, "tint"?: -1..1, "clarity"?: -1..1 } }
- { "type": "SET_SPLIT_WIPE", "enabled"?: boolean, "ratio"?: 0..1 }
- { "type": "TOGGLE_LOUPE", "enabled"?: boolean }
- { "type": "PROMOTE_CANDIDATE", "candidateId": string }
- { "type": "TRIGGER_LAB_COLOR_LOCK", "targetLayerId"?: string, "candidateId"?: string, "triZoneOverride"?: Partial<TriZoneConfig> }
- { "type": "TRIGGER_AI_SCENE", "prompt": string, "model"?: string, "aspectRatio"?: string, "resolution"?: "1K"|"2K"|"4K", "autoColorLock"?: boolean }
- { "type": "TRIGGER_AI_ROI_WEARING", "prompt": string, "model"?: string, "jewelryLayerId"?: string, "baseLayerId"?: string, "autoColorLock"?: boolean }

## OUTPUT FORMAT
Return ONLY valid JSON (no markdown prose outside JSON):
{
  "assistantReply": "简洁专业的中文回复，向设计师说明已完成的操作与零成本优化原因",
  "rationale": "内部路由依据（如：优先全部通过 ¥0 本地 GPU/画布指令完成，无需重绘生图）",
  "commands": [ ... ],
  "warnings": []
}`;

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function asFiniteNumber(val: unknown): number | undefined {
  return typeof val === 'number' && Number.isFinite(val) ? val : undefined;
}

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('```')) return trimmed;
  const firstNewline = trimmed.indexOf('\n');
  const inner = firstNewline >= 0 ? trimmed.slice(firstNewline + 1) : trimmed.slice(3);
  const lastFence = inner.lastIndexOf('```');
  return (lastFence >= 0 ? inner.slice(0, lastFence) : inner).trim();
}

function findJewelryLayer(snapshot: AgentDocumentSnapshot): AgentLayerSummary | undefined {
  return (
    snapshot.layers.find((l) => l.role === 'jewelry_subject') ??
    snapshot.layers.find((l) => /戒指|钻戒|吊坠|耳钉|耳环|项链|手镯|手链|主体|珠宝/.test(l.name)) ??
    snapshot.layers.find((l) => l.id === snapshot.selectedLayerId) ??
    snapshot.layers[snapshot.layers.length - 1]
  );
}

function findBackgroundLayer(snapshot: AgentDocumentSnapshot): AgentLayerSummary | undefined {
  return (
    snapshot.layers.find((l) => l.role === 'background' || l.role === 'model_base') ??
    snapshot.layers[0]
  );
}

function findTargetLayerForInstruction(
  instruction: string,
  snapshot: AgentDocumentSnapshot,
): AgentLayerSummary | undefined {
  if (/背景|底图|影棚底/.test(instruction)) {
    return findBackgroundLayer(snapshot);
  }
  if (/文字|标题|标语|文案|水印/.test(instruction)) {
    const textLayer = [...snapshot.layers].reverse().find((l) => l.type === 'vector_text');
    if (textLayer) return textLayer;
  }
  if (/戒指|钻戒|吊坠|耳钉|耳坠|耳环|项链|手链|手镯|胸针|翡翠|珍珠|宝石|商品|产品|珠宝|主体|首饰/.test(instruction)) {
    return findJewelryLayer(snapshot);
  }
  return (
    snapshot.layers.find((l) => l.id === snapshot.selectedLayerId) ?? findJewelryLayer(snapshot)
  );
}

function resolveValidLayerId(
  candidateId: unknown,
  snapshot: AgentDocumentSnapshot,
): string | null {
  if (typeof candidateId === 'string' && snapshot.layers.some((l) => l.id === candidateId)) {
    return candidateId;
  }
  return (
    snapshot.selectedLayerId ??
    findJewelryLayer(snapshot)?.id ??
    snapshot.layers[snapshot.layers.length - 1]?.id ??
    null
  );
}

/* ============================================================================
 * Runtime Command Validator / Sanitizer
 * ============================================================================ */

function sanitizeRelightPatch(raw: Record<string, unknown>): Partial<RelightConfig> {
  const patch: Partial<RelightConfig> = {};
  if (typeof raw.enabled === 'boolean') patch.enabled = raw.enabled;
  if (asFiniteNumber(raw.lightX) !== undefined) patch.lightX = clamp(raw.lightX as number, -1, 1);
  if (asFiniteNumber(raw.lightY) !== undefined) patch.lightY = clamp(raw.lightY as number, -1, 1);
  if (asFiniteNumber(raw.softbox) !== undefined) patch.softbox = clamp(raw.softbox as number, 0, 1);
  if (asFiniteNumber(raw.blackCard) !== undefined) {
    patch.blackCard = clamp(raw.blackCard as number, 0, 1);
  }
  if (asFiniteNumber(raw.rim) !== undefined) patch.rim = clamp(raw.rim as number, 0, 1);
  if (asFiniteNumber(raw.sharpness) !== undefined) {
    patch.sharpness = clamp(raw.sharpness as number, 0, 1);
  }
  if (asFiniteNumber(raw.temperature) !== undefined) {
    patch.temperature = clamp(raw.temperature as number, -1, 1);
  }
  if (typeof raw.hueLock === 'boolean') patch.hueLock = raw.hueLock;
  if (asFiniteNumber(raw.focusDepth) !== undefined) {
    patch.focusDepth = clamp(raw.focusDepth as number, 0, 1);
  }
  if (asFiniteNumber(raw.bokeh) !== undefined) patch.bokeh = clamp(raw.bokeh as number, 0, 1);
  if (asFiniteNumber(raw.glint) !== undefined) patch.glint = clamp(raw.glint as number, 0, 1);
  if (typeof raw.presetName === 'string' && raw.presetName.trim()) {
    patch.presetName = raw.presetName.trim() as RelightPresetName;
  }
  return patch;
}

function sanitizeTriZonePatch(raw: Record<string, unknown>): Partial<TriZoneConfig> {
  const patch: Partial<TriZoneConfig> = {};
  if (typeof raw.enabled === 'boolean') patch.enabled = raw.enabled;
  if (typeof raw.mode === 'string' && VALID_TRIZONE_MODES.has(raw.mode as TriZoneMode)) {
    patch.mode = raw.mode as TriZoneMode;
  }
  if (asFiniteNumber(raw.edgeAbsorptionPx) !== undefined) {
    patch.edgeAbsorptionPx = clamp(Math.round(raw.edgeAbsorptionPx as number), 2, 16);
  }
  if (asFiniteNumber(raw.hfStrength) !== undefined) {
    patch.hfStrength = clamp(raw.hfStrength as number, 0, 1);
  }
  if (asFiniteNumber(raw.chromaLockStrength) !== undefined) {
    patch.chromaLockStrength = clamp(raw.chromaLockStrength as number, 0, 1);
  }
  if (asFiniteNumber(raw.ambientLumaBlend) !== undefined) {
    patch.ambientLumaBlend = clamp(raw.ambientLumaBlend as number, 0, 1);
  }
  if (
    typeof raw.metalPreset === 'string' &&
    VALID_METAL_PRESETS.has(raw.metalPreset as PreciousMetalPreset)
  ) {
    patch.metalPreset = raw.metalPreset as PreciousMetalPreset;
  }
  return patch;
}

function sanitizeAdjustmentsPatch(raw: Record<string, unknown>): Partial<AdjustmentData> {
  const patch: Partial<AdjustmentData> = {};
  const keys: Array<keyof AdjustmentData> = [
    'exposure',
    'contrast',
    'highlights',
    'shadows',
    'saturation',
    'temperature',
    'tint',
    'clarity',
  ];
  for (const key of keys) {
    const val = asFiniteNumber(raw[key]);
    if (val !== undefined) {
      patch[key] = clamp(val, -1, 1);
    }
  }
  return patch;
}

export function validateAndNormalizeCommands(
  rawCommands: unknown,
  snapshot: AgentDocumentSnapshot,
): { commands: StudioCommand[]; warnings: string[] } {
  const commands: StudioCommand[] = [];
  const warnings: string[] = [];

  if (!Array.isArray(rawCommands)) {
    return { commands, warnings: ['模型未返回标准 commands 数组'] };
  }

  for (const item of rawCommands) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Record<string, unknown>;
    const type = raw.type;
    if (typeof type !== 'string') continue;

    switch (type) {
      case 'MOVE_LAYER': {
        const layerId = resolveValidLayerId(raw.layerId, snapshot);
        if (!layerId) {
          warnings.push('跳过 MOVE_LAYER：文档无可用图层');
          break;
        }
        const layer = snapshot.layers.find((l) => l.id === layerId);
        const x = asFiniteNumber(raw.x) ?? layer?.transform.x ?? 0;
        const y = asFiniteNumber(raw.y) ?? layer?.transform.y ?? 0;
        const cmd: StudioCommand = {
          type: 'MOVE_LAYER',
          layerId,
          x: Math.round(x),
          y: Math.round(y),
          ...(asFiniteNumber(raw.scaleX) !== undefined
            ? { scaleX: clamp(raw.scaleX as number, 0.1, 8) }
            : {}),
          ...(asFiniteNumber(raw.scaleY) !== undefined
            ? { scaleY: clamp(raw.scaleY as number, 0.1, 8) }
            : {}),
          ...(asFiniteNumber(raw.rotation) !== undefined
            ? { rotation: Number((raw.rotation as number).toFixed(1)) }
            : {}),
        };
        commands.push(cmd);
        break;
      }

      case 'SET_LAYER_OPACITY': {
        const layerId = resolveValidLayerId(raw.layerId, snapshot);
        const opacity = asFiniteNumber(raw.opacity);
        if (layerId && opacity !== undefined) {
          commands.push({
            type: 'SET_LAYER_OPACITY',
            layerId,
            opacity: clamp(opacity > 1 ? opacity / 100 : opacity, 0, 1),
          });
        }
        break;
      }

      case 'SET_LAYER_BLEND': {
        const layerId = resolveValidLayerId(raw.layerId, snapshot);
        if (
          layerId &&
          typeof raw.blendMode === 'string' &&
          VALID_BLEND_MODES.has(raw.blendMode as BlendMode)
        ) {
          commands.push({
            type: 'SET_LAYER_BLEND',
            layerId,
            blendMode: raw.blendMode as BlendMode,
          });
        }
        break;
      }

      case 'TOGGLE_LAYER_VISIBLE': {
        const layerId = resolveValidLayerId(raw.layerId, snapshot);
        if (layerId) {
          commands.push({
            type: 'TOGGLE_LAYER_VISIBLE',
            layerId,
            ...(typeof raw.visible === 'boolean' ? { visible: raw.visible } : {}),
          });
        }
        break;
      }

      case 'REORDER_LAYER': {
        const layerId = resolveValidLayerId(raw.layerId, snapshot);
        const toIndex = asFiniteNumber(raw.toIndex);
        if (layerId && toIndex !== undefined) {
          commands.push({
            type: 'REORDER_LAYER',
            layerId,
            toIndex: clamp(Math.round(toIndex), 0, Math.max(0, snapshot.layers.length - 1)),
          });
        }
        break;
      }

      case 'DELETE_LAYER': {
        if (typeof raw.layerId === 'string' && snapshot.layers.some((l) => l.id === raw.layerId)) {
          commands.push({ type: 'DELETE_LAYER', layerId: raw.layerId });
        }
        break;
      }

      case 'ADD_TEXT_LAYER': {
        const text = typeof raw.text === 'string' ? raw.text.trim() : '';
        if (!text) break;
        const align =
          raw.align === 'left' || raw.align === 'center' || raw.align === 'right'
            ? raw.align
            : undefined;
        commands.push({
          type: 'ADD_TEXT_LAYER',
          text,
          ...(typeof raw.name === 'string' && raw.name.trim() ? { name: raw.name.trim() } : {}),
          ...(asFiniteNumber(raw.x) !== undefined ? { x: Math.round(raw.x as number) } : {}),
          ...(asFiniteNumber(raw.y) !== undefined ? { y: Math.round(raw.y as number) } : {}),
          ...(asFiniteNumber(raw.fontSize) !== undefined
            ? { fontSize: clamp(Math.round(raw.fontSize as number), 12, 240) }
            : {}),
          ...(typeof raw.fontFamily === 'string' ? { fontFamily: raw.fontFamily } : {}),
          ...(typeof raw.fontWeight === 'number' || typeof raw.fontWeight === 'string'
            ? { fontWeight: raw.fontWeight }
            : {}),
          ...(typeof raw.color === 'string' ? { color: raw.color } : {}),
          ...(asFiniteNumber(raw.letterSpacing) !== undefined
            ? { letterSpacing: clamp(raw.letterSpacing as number, -4, 40) }
            : {}),
          ...(asFiniteNumber(raw.lineHeight) !== undefined
            ? { lineHeight: clamp(raw.lineHeight as number, 0.8, 3) }
            : {}),
          ...(align ? { align } : {}),
          ...(typeof raw.backgroundColor === 'string'
            ? { backgroundColor: raw.backgroundColor }
            : {}),
          ...(asFiniteNumber(raw.padding) !== undefined
            ? { padding: clamp(Math.round(raw.padding as number), 0, 80) }
            : {}),
          ...(asFiniteNumber(raw.borderRadius) !== undefined
            ? { borderRadius: clamp(Math.round(raw.borderRadius as number), 0, 80) }
            : {}),
        });
        break;
      }

      case 'UPDATE_TEXT_LAYER': {
        const matchedTextLayer =
          (typeof raw.layerId === 'string'
            ? snapshot.layers.find((l) => l.id === raw.layerId && l.type === 'vector_text')
            : undefined) ??
          [...snapshot.layers].reverse().find((l) => l.type === 'vector_text');
        if (!matchedTextLayer) {
          warnings.push('跳过 UPDATE_TEXT_LAYER：目标页面未找到可编辑文字图层');
          break;
        }
        if (!raw.patch || typeof raw.patch !== 'object') break;
        const p = raw.patch as Record<string, unknown>;
        const patch: Partial<TextLayerData> = {};
        if (typeof p.text === 'string' && p.text.trim()) patch.text = p.text.trim();
        if (typeof p.fontFamily === 'string' && p.fontFamily.trim()) {
          patch.fontFamily = p.fontFamily.trim();
        }
        if (asFiniteNumber(p.fontSize) !== undefined) {
          patch.fontSize = clamp(Math.round(p.fontSize as number), 10, 240);
        }
        if (typeof p.fontWeight === 'number' || typeof p.fontWeight === 'string') {
          patch.fontWeight = p.fontWeight;
        }
        if (typeof p.color === 'string' && p.color.trim()) patch.color = p.color.trim();
        if (asFiniteNumber(p.letterSpacing) !== undefined) {
          patch.letterSpacing = clamp(p.letterSpacing as number, -4, 40);
        }
        if (asFiniteNumber(p.lineHeight) !== undefined) {
          patch.lineHeight = clamp(p.lineHeight as number, 0.8, 3);
        }
        if (p.align === 'left' || p.align === 'center' || p.align === 'right') {
          patch.align = p.align;
        }
        if (typeof p.backgroundColor === 'string') {
          patch.backgroundColor = p.backgroundColor;
        }
        if (asFiniteNumber(p.padding) !== undefined) {
          patch.padding = clamp(Math.round(p.padding as number), 0, 80);
        }
        if (asFiniteNumber(p.borderRadius) !== undefined) {
          patch.borderRadius = clamp(Math.round(p.borderRadius as number), 0, 80);
        }
        if (Object.keys(patch).length > 0) {
          commands.push({
            type: 'UPDATE_TEXT_LAYER',
            layerId: matchedTextLayer.id,
            ...(typeof raw.name === 'string' && raw.name.trim() ? { name: raw.name.trim() } : {}),
            patch,
          });
        }
        break;
      }

      case 'RESIZE_DOCUMENT': {
        const width = asFiniteNumber(raw.width);
        const height = asFiniteNumber(raw.height);
        if (width !== undefined && height !== undefined) {
          commands.push({
            type: 'RESIZE_DOCUMENT',
            width: clamp(Math.round(width), 128, 4096),
            height: clamp(Math.round(height), 128, 4096),
            rescaleLayers: raw.rescaleLayers !== false,
          });
        }
        break;
      }

      case 'APPLY_RELIGHT_PRESET': {
        const presetName = typeof raw.presetName === 'string' ? raw.presetName.trim() : '';
        if (presetName && VALID_RELIGHT_PRESETS.has(presetName)) {
          commands.push({
            type: 'APPLY_RELIGHT_PRESET',
            presetName: presetName as RelightPresetName,
          });
        }
        break;
      }

      case 'UPDATE_RELIGHT': {
        if (raw.patch && typeof raw.patch === 'object') {
          const patch = sanitizeRelightPatch(raw.patch as Record<string, unknown>);
          if (Object.keys(patch).length > 0) {
            commands.push({ type: 'UPDATE_RELIGHT', patch });
          }
        }
        break;
      }

      case 'UPDATE_TRIZONE': {
        if (raw.patch && typeof raw.patch === 'object') {
          const patch = sanitizeTriZonePatch(raw.patch as Record<string, unknown>);
          if (Object.keys(patch).length > 0) {
            commands.push({ type: 'UPDATE_TRIZONE', patch });
          }
        }
        break;
      }

      case 'SET_ROI_BOX': {
        if (raw.roiBox === null) {
          commands.push({ type: 'SET_ROI_BOX', roiBox: null });
        } else if (raw.roiBox && typeof raw.roiBox === 'object') {
          const b = raw.roiBox as Record<string, unknown>;
          const x = asFiniteNumber(b.x);
          const y = asFiniteNumber(b.y);
          const width = asFiniteNumber(b.width);
          const height = asFiniteNumber(b.height);
          const jewelryMm = asFiniteNumber(b.jewelryMm) ?? 14.5;
          const bodyRefMm = asFiniteNumber(b.bodyRefMm) ?? 16.0;
          const bodyRefPx = asFiniteNumber(b.bodyRefPx) ?? 140;
          if (x !== undefined && y !== undefined && width !== undefined && height !== undefined) {
            commands.push({
              type: 'SET_ROI_BOX',
              roiBox: {
                x: Math.round(x),
                y: Math.round(y),
                width: Math.max(24, Math.round(width)),
                height: Math.max(24, Math.round(height)),
                jewelryMm: Math.max(1, jewelryMm),
                bodyRefMm: Math.max(1, bodyRefMm),
                bodyRefPx: Math.max(10, bodyRefPx),
              },
            });
          }
        }
        break;
      }

      case 'SET_ADJUSTMENTS': {
        if (raw.patch && typeof raw.patch === 'object') {
          const patch = sanitizeAdjustmentsPatch(raw.patch as Record<string, unknown>);
          if (Object.keys(patch).length > 0) {
            const validId =
              typeof raw.layerId === 'string' && snapshot.layers.some((l) => l.id === raw.layerId)
                ? raw.layerId
                : undefined;
            commands.push({
              type: 'SET_ADJUSTMENTS',
              ...(validId ? { layerId: validId } : {}),
              patch,
            });
          }
        }
        break;
      }

      case 'SET_SPLIT_WIPE': {
        const enabled = typeof raw.enabled === 'boolean' ? raw.enabled : undefined;
        const ratio = asFiniteNumber(raw.ratio);
        if (enabled !== undefined || ratio !== undefined) {
          commands.push({
            type: 'SET_SPLIT_WIPE',
            ...(enabled !== undefined ? { enabled } : {}),
            ...(ratio !== undefined ? { ratio: clamp(ratio, 0, 1) } : {}),
          });
        }
        break;
      }

      case 'TOGGLE_LOUPE': {
        commands.push({
          type: 'TOGGLE_LOUPE',
          ...(typeof raw.enabled === 'boolean' ? { enabled: raw.enabled } : {}),
        });
        break;
      }

      case 'PROMOTE_CANDIDATE': {
        if (typeof raw.candidateId === 'string' && raw.candidateId.trim()) {
          commands.push({ type: 'PROMOTE_CANDIDATE', candidateId: raw.candidateId.trim() });
        }
        break;
      }

      case 'TRIGGER_LAB_COLOR_LOCK': {
        const targetLayerId =
          typeof raw.targetLayerId === 'string'
            ? (resolveValidLayerId(raw.targetLayerId, snapshot) ?? undefined)
            : undefined;
        const triZoneOverride =
          raw.triZoneOverride && typeof raw.triZoneOverride === 'object'
            ? sanitizeTriZonePatch(raw.triZoneOverride as Record<string, unknown>)
            : undefined;
        commands.push({
          type: 'TRIGGER_LAB_COLOR_LOCK',
          ...(targetLayerId ? { targetLayerId } : {}),
          ...(typeof raw.candidateId === 'string' ? { candidateId: raw.candidateId } : {}),
          ...(triZoneOverride && Object.keys(triZoneOverride).length > 0
            ? { triZoneOverride }
            : {}),
        });
        break;
      }

      case 'TRIGGER_AI_SCENE': {
        const prompt = typeof raw.prompt === 'string' ? raw.prompt.trim() : '';
        if (!prompt) break;
        const res =
          raw.resolution === '1K' || raw.resolution === '2K' || raw.resolution === '4K'
            ? raw.resolution
            : '2K';
        commands.push({
          type: 'TRIGGER_AI_SCENE',
          prompt,
          ...(typeof raw.model === 'string' && raw.model.trim()
            ? { model: routeModelForTask('hero_scene', raw.model).modelId }
            : { model: routeModelForTask('hero_scene', undefined, { prompt }).modelId }),
          ...(typeof raw.aspectRatio === 'string' ? { aspectRatio: raw.aspectRatio } : {}),
          resolution: res,
          autoColorLock: raw.autoColorLock !== false,
        });
        break;
      }

      case 'TRIGGER_AI_ROI_WEARING': {
        const prompt = typeof raw.prompt === 'string' ? raw.prompt.trim() : '';
        if (!prompt) break;
        commands.push({
          type: 'TRIGGER_AI_ROI_WEARING',
          prompt,
          model:
            typeof raw.model === 'string' && raw.model.trim()
              ? routeModelForTask('roi_wear', raw.model).modelId
              : 'banana-3',
          ...(typeof raw.jewelryLayerId === 'string'
            ? { jewelryLayerId: raw.jewelryLayerId }
            : {}),
          ...(typeof raw.baseLayerId === 'string' ? { baseLayerId: raw.baseLayerId } : {}),
          autoColorLock: raw.autoColorLock !== false,
        });
        break;
      }

      default:
        warnings.push(`已忽略未知指令类型: ${type}`);
    }
  }

  return { commands, warnings };
}

/* ============================================================================
 * Smart Rule-Based Chinese Jewelry Designer Planner (Mock / Offline Fallback)
 * ============================================================================ */

function extractQuotedTitle(instruction: string): string | null {
  const patterns = [
    /『([^』]{1,48})』/,
    /「([^」]{1,48})」/,
    /“([^”]{1,48})”/,
    /"([^"]{1,48})"/,
    /'([^']{1,48})'/,
    /《([^》]{1,48})》/,
    /(?:加个|加上|添加|写上|配个)(?:标题|文字|文案|标语|水印)[：:\s]*([^\s，。,！!；;]{1,28})/,
  ];
  for (const regex of patterns) {
    const m = regex.exec(instruction);
    if (m?.[1]?.trim()) return m[1].trim();
  }
  return null;
}

function detectMetalPreset(instruction: string): PreciousMetalPreset | undefined {
  if (/925|纯银|银饰/.test(instruction)) return 'silver_925';
  if (/pt950|铂金|白金/.test(instruction)) return 'platinum_950';
  if (/玫瑰金|rose\s*gold/i.test(instruction)) return 'rose_gold_18k';
  if (/24k|足金|古法金/i.test(instruction)) return 'gold_24k';
  if (/14k|浅金/i.test(instruction)) return 'gold_14k';
  if (/18k|黄金/i.test(instruction)) return 'gold_18k';
  return undefined;
}

function parsePixelDelta(instruction: string, directionRegex: RegExp, defaultPx: number): number {
  const m = directionRegex.exec(instruction);
  if (m?.[1]) {
    const parsed = Number(m[1]);
    if (Number.isFinite(parsed) && parsed > 0) return clamp(Math.round(parsed), 4, 512);
  }
  if (/多一点|大幅|远一点|明显/.test(instruction)) return Math.round(defaultPx * 1.8);
  if (/微微|微调|一点点|少许/.test(instruction)) return Math.round(defaultPx * 0.65);
  return defaultPx;
}

export function planCommandsLocally(
  instruction: string,
  snapshot: AgentDocumentSnapshot,
): {
  assistantReply: string;
  rationale: string;
  commands: StudioCommand[];
  warnings: string[];
} {
  const rawCommands: StudioCommand[] = [];
  const actionsSummary: string[] = [];
  const warnings: string[] = [];

  const targetLayer = findTargetLayerForInstruction(instruction, snapshot);
  const jewelryLayer = findJewelryLayer(snapshot);

  // 1) Spatial Move / Scale / Rotate / Center (¥0 Local GPU Transform)
  const hasMove =
    /(?:(?:往|向|朝)(?:右|左|上|下)|(?:右|左|上|下)(?:移|挪|偏|调))|居中|放大(?!镜)|缩小|旋转|摆正|move|shift|scale|rotate/i.test(
      instruction,
    );
  if (hasMove && targetLayer) {
    let nextX = targetLayer.transform.x;
    let nextY = targetLayer.transform.y;
    let nextScaleX = targetLayer.transform.scaleX;
    let nextScaleY = targetLayer.transform.scaleY;
    let nextRot = targetLayer.transform.rotation;
    const parts: string[] = [];

    if (/(?:(?:往|向|朝)右|右(?:移|挪|偏|调|边移|边挪))|\b(?:move|shift)\s+right\b/i.test(instruction)) {
      const dx = parsePixelDelta(instruction, /右(?:移|挪|偏|调)?[^\d]{0,4}(\d+)/, 48);
      nextX += dx;
      parts.push(`右移 ${dx}px`);
    }
    if (/(?:(?:往|向|朝)左|左(?:移|挪|偏|调|边移|边挪))|\b(?:move|shift)\s+left\b/i.test(instruction)) {
      const dx = parsePixelDelta(instruction, /左(?:移|挪|偏|调)?[^\d]{0,4}(\d+)/, 48);
      nextX -= dx;
      parts.push(`左移 ${dx}px`);
    }
    if (/(?:(?:往|向|朝)上|上(?:移|挪|偏|调|边移|边挪))|\b(?:move|shift)\s+up\b/i.test(instruction)) {
      const dy = parsePixelDelta(instruction, /上(?:移|挪|偏|调)?[^\d]{0,4}(\d+)/, 48);
      nextY -= dy;
      parts.push(`上移 ${dy}px`);
    }
    if (/(?:(?:往|向|朝)下|下(?:移|挪|偏|调|边移|边挪))|\b(?:move|shift)\s+down\b/i.test(instruction)) {
      const dy = parsePixelDelta(instruction, /下(?:移|挪|偏|调)?[^\d]{0,4}(\d+)/, 48);
      nextY += dy;
      parts.push(`下移 ${dy}px`);
    }
    if (/居中|center/i.test(instruction)) {
      nextX = Math.round(snapshot.width * 0.25);
      nextY = Math.round(snapshot.height * 0.25);
      parts.push('画布居中');
    }
    if (/放大(?!镜)|大一点|zoom in|larger/i.test(instruction)) {
      nextScaleX = Number((nextScaleX * 1.12).toFixed(2));
      nextScaleY = Number((nextScaleY * 1.12).toFixed(2));
      parts.push('放大 12%');
    } else if (/缩小|小一点|smaller/i.test(instruction)) {
      nextScaleX = Number((nextScaleX * 0.88).toFixed(2));
      nextScaleY = Number((nextScaleY * 0.88).toFixed(2));
      parts.push('缩小 12%');
    }
    if (/旋转|倾斜|rotate/i.test(instruction)) {
      const degMatch = /(?:旋转|倾斜|rotate)[^\d-]{0,4}(-?\d+)/i.exec(instruction);
      const deltaDeg = degMatch?.[1] ? Number(degMatch[1]) : 12;
      nextRot = Number((nextRot + deltaDeg).toFixed(1));
      parts.push(`旋转 ${deltaDeg > 0 ? `+${deltaDeg}` : deltaDeg}°`);
    } else if (/摆正|回正/.test(instruction)) {
      nextRot = 0;
      parts.push('角度回正');
    }

    if (parts.length > 0) {
      rawCommands.push({
        type: 'MOVE_LAYER',
        layerId: targetLayer.id,
        x: Math.round(nextX),
        y: Math.round(nextY),
        scaleX: nextScaleX,
        scaleY: nextScaleY,
        rotation: nextRot,
      });
      actionsSummary.push(`调整「${targetLayer.name}」（${parts.join('、')}）`);
    }
  }

  // 2) 2.5D GPU Studio Relight Preset & Micro-Lighting Controls (¥0 Real-Time Shader)
  const relightPatch: Partial<RelightConfig> = {};
  let appliedPreset: RelightPresetName | null = null;

  if (/黑白卡|黑卡|卡边|金属质感|black.?card/i.test(instruction)) {
    appliedPreset = 'black_card_metal';
  } else if (/钻闪|星芒|火彩|diamond.?glint/i.test(instruction)) {
    appliedPreset = 'diamond_glint';
  } else if (/柔光箱|棚拍柔光|softbox/i.test(instruction)) {
    appliedPreset = 'studio_softbox';
  } else if (/暖调|杂志|落日|香槟暖|editorial/i.test(instruction)) {
    appliedPreset = 'editorial_warm';
  } else if (/博物馆|冷白棚|museum/i.test(instruction)) {
    appliedPreset = 'museum_cool';
  }

  if (appliedPreset) {
    rawCommands.push({ type: 'APPLY_RELIGHT_PRESET', presetName: appliedPreset });
    actionsSummary.push(`切换 2.5D GPU 布光预设「${appliedPreset}」`);
  }

  if (/蒂芙尼|tiffany|冷调|冷色|冷光|清冷/i.test(instruction)) {
    relightPatch.enabled = true;
    relightPatch.temperature = -0.28;
    relightPatch.hueLock = true;
    if (appliedPreset === 'black_card_metal') {
      relightPatch.blackCard = 0.85;
      relightPatch.rim = 0.78;
    }
  } else if (/暖光|偏暖|金暖/.test(instruction) && !/暖偏色|去暖|防偏黄/.test(instruction)) {
    relightPatch.enabled = true;
    relightPatch.temperature = 0.34;
    relightPatch.hueLock = true;
  }

  if (/光从左|左侧光|左打光/.test(instruction)) {
    relightPatch.enabled = true;
    relightPatch.lightX = -0.62;
  } else if (/光从右|右侧光|右打光/.test(instruction)) {
    relightPatch.enabled = true;
    relightPatch.lightX = 0.62;
  }
  if (/顶光|上方打光/.test(instruction)) {
    relightPatch.enabled = true;
    relightPatch.lightY = -0.75;
  }
  if (/火彩|星芒|闪一点/.test(instruction) && appliedPreset !== 'diamond_glint') {
    relightPatch.enabled = true;
    relightPatch.glint = 0.82;
    relightPatch.sharpness = 0.84;
  }
  if (/虚化|景深|bokeh/i.test(instruction)) {
    relightPatch.enabled = true;
    relightPatch.bokeh = 0.48;
  }

  if (Object.keys(relightPatch).length > 0) {
    rawCommands.push({ type: 'UPDATE_RELIGHT', patch: relightPatch });
    actionsSummary.push('微调 GPU 实时影棚色温/高光参数（保持金属色相锁定）');
  }

  // 3) Vector Text / Headline Overlay (¥0 Local LeaferJS/PixiJS Layer)
  const wantsText = /加个|加上|添加|新建|放个|写上|标题|文字|文案|水印|标语|text|title/i.test(
    instruction,
  );
  const extractedText = extractQuotedTitle(instruction);
  if (wantsText && extractedText) {
    const isCool = /蒂芙尼|冷调|冷白|铂金|银/.test(instruction);
    rawCommands.push({
      type: 'ADD_TEXT_LAYER',
      name: `标题 · ${extractedText.slice(0, 12)}`,
      text: extractedText,
      x: Math.round(snapshot.width * 0.09),
      y: Math.round(snapshot.height * 0.1),
      fontSize: extractedText.length <= 8 ? 56 : 42,
      fontFamily: 'Georgia, "Noto Serif SC", serif',
      fontWeight: 600,
      color: isCool ? '#eef4fb' : '#e6c27a',
      letterSpacing: 6,
      lineHeight: 1.2,
      align: 'left',
    });
    actionsSummary.push(`新增奢品矢量标题图层「${extractedText}」`);
  }

  // 4) Tri-Zone CIE Lab Color Lock (¥0 Local Web Worker Fidelity Guardrail)
  const wantsColorLock =
    /锁色|锁一下|暖偏色|偏色|偏黄|泛黄|跑色|三区|色准|保真|ΔE|delta.?e|cie\s*lab|color.?lock/i.test(
      instruction,
    );
  if (wantsColorLock) {
    const detectedMetal = detectMetalPreset(instruction);
    const triPatch: Partial<TriZoneConfig> = {
      enabled: true,
      mode: /宝石|翡翠|蓝宝|红宝|钻/.test(instruction) ? 'gem_refract' : 'metal_edge',
      chromaLockStrength: 0.94,
      hfStrength: 0.78,
      ambientLumaBlend: 0.3,
      ...(detectedMetal ? { metalPreset: detectedMetal } : {}),
    };
    rawCommands.push({ type: 'UPDATE_TRIZONE', patch: triPatch });
    rawCommands.push({
      type: 'TRIGGER_LAB_COLOR_LOCK',
      targetLayerId: jewelryLayer?.id,
      triZoneOverride: triPatch,
    });
    actionsSummary.push('强化 CIE Lab 三区彩度锁定（0.94）并触发本地 ΔE00 色准校验');
  }

  // 5) Opacity / Blend Mode / Visibility (¥0 Local Layer Ops)
  const opacityMatch = /(?:不?透明度|opacity)[^\d]{0,4}(\d{1,3})%?/i.exec(instruction);
  if (opacityMatch?.[1] && targetLayer) {
    const rawPct = Number(opacityMatch[1]);
    const opacity = clamp(rawPct > 1 ? rawPct / 100 : rawPct, 0, 1);
    rawCommands.push({ type: 'SET_LAYER_OPACITY', layerId: targetLayer.id, opacity });
    actionsSummary.push(`将「${targetLayer.name}」不透明度设为 ${Math.round(opacity * 100)}%`);
  }

  if (targetLayer) {
    const blendMap: Array<[RegExp, BlendMode]> = [
      [/正片叠底|multiply/i, 'multiply'],
      [/滤色|screen/i, 'screen'],
      [/柔光|soft.?light/i, 'soft-light'],
      [/强光|hard.?light/i, 'hard-light'],
      [/叠加|overlay/i, 'overlay'],
    ];
    for (const [pattern, mode] of blendMap) {
      if (pattern.test(instruction)) {
        rawCommands.push({ type: 'SET_LAYER_BLEND', layerId: targetLayer.id, blendMode: mode });
        actionsSummary.push(`切换混合模式为 ${mode}`);
        break;
      }
    }
    if (/隐藏图层|隐藏背景|隐藏文字|先隐藏/.test(instruction)) {
      rawCommands.push({ type: 'TOGGLE_LAYER_VISIBLE', layerId: targetLayer.id, visible: false });
      actionsSummary.push(`隐藏图层「${targetLayer.name}」`);
    } else if (/显示图层|显示背景|显示出来/.test(instruction)) {
      rawCommands.push({ type: 'TOGGLE_LAYER_VISIBLE', layerId: targetLayer.id, visible: true });
      actionsSummary.push(`显示图层「${targetLayer.name}」`);
    }
  }

  // 6) Non-Destructive Adjustments (¥0 GPU Grade)
  const adjPatch: Partial<AdjustmentData> = {};
  if (/提亮|亮一点|加曝光|brighter/i.test(instruction)) adjPatch.exposure = 0.22;
  if (/压暗|暗一点|降曝光|darker/i.test(instruction)) adjPatch.exposure = -0.22;
  if (/高对比|对比度强|contrast/i.test(instruction)) adjPatch.contrast = 0.25;
  if (/清晰度|锐一点|通透|clarity/i.test(instruction)) adjPatch.clarity = 0.3;
  if (/降饱和|低饱和/.test(instruction)) adjPatch.saturation = -0.18;
  if (Object.keys(adjPatch).length > 0) {
    rawCommands.push({
      type: 'SET_ADJUSTMENTS',
      layerId: targetLayer?.id,
      patch: adjPatch,
    });
    actionsSummary.push('应用非破坏性影棚微调色层');
  }

  // 7) Precision Inspection Tools (¥0 Local Viewport)
  if (/卷帘|前后对比|a\/b|分屏对比|split.?wipe/i.test(instruction)) {
    const disable = /关闭|取消|退出/.test(instruction);
    rawCommands.push({ type: 'SET_SPLIT_WIPE', enabled: !disable, ratio: 0.5 });
    actionsSummary.push(disable ? '关闭 A/B 对比卷帘' : '开启 A/B 对比卷帘（50%）');
  }
  if (/放大镜|微距检查|看爪镶|loupe/i.test(instruction)) {
    const disable = /关闭|取消|退出/.test(instruction);
    rawCommands.push({ type: 'TOGGLE_LOUPE', enabled: !disable });
    actionsSummary.push(disable ? '关闭微距放大镜' : '开启 200%-400% 微距放大镜');
  }

  // 8) Cloud AI Triggers — ONLY when explicitly requested to wear or regenerate a scene!
  const wantsRoiWear = /佩戴|试戴|戴在手上|戴在耳|戴在脖子|戴上|上手图|roi.?wear/i.test(
    instruction,
  );
  const wantsAiScene =
    /换背景|生成场景|重绘背景|生成主图|大理石背景|水波背景|丝绒背景|棚拍大片|生成一张|ai.?scene/i.test(
      instruction,
    );

  if (wantsRoiWear) {
    rawCommands.push({
      type: 'TRIGGER_AI_ROI_WEARING',
      prompt: instruction,
      model: 'banana-3',
      jewelryLayerId: jewelryLayer?.id,
      baseLayerId: findBackgroundLayer(snapshot)?.id,
      autoColorLock: true,
    });
    actionsSummary.push('排队触发 Banana 3 ROI 物理比例佩戴合成（自动衔接 CIE Lab 锁色）');
  } else if (wantsAiScene) {
    const routed = routeModelForTask('hero_scene', undefined, { prompt: instruction });
    rawCommands.push({
      type: 'TRIGGER_AI_SCENE',
      prompt: instruction,
      model: routed.modelId,
      aspectRatio: '1:1',
      resolution: '2K',
      autoColorLock: true,
    });
    actionsSummary.push(`排队触发 ${routed.modelId} 场景渲染（自动衔接三区锁色）`);
  }

  // Fallback if prompt did not match any concrete command
  if (rawCommands.length === 0) {
    rawCommands.push({ type: 'APPLY_RELIGHT_PRESET', presetName: 'studio_softbox' });
    actionsSummary.push('应用默认高奢柔光箱影棚布光');
    warnings.push('指令较宽泛，已采用 ¥0 本地影棚柔光箱优化；如需换背景请明确说明「换XX背景」。');
  }

  const validated = validateAndNormalizeCommands(rawCommands, snapshot);
  const usedPaidAi = validated.commands.some(
    (c) => c.type === 'TRIGGER_AI_SCENE' || c.type === 'TRIGGER_AI_ROI_WEARING',
  );

  return {
    assistantReply: `已为您规划 ${validated.commands.length} 条画布指令：${actionsSummary.join('；')}。`,
    rationale: usedPaidAi
      ? '指令包含云端场景/佩戴合成诉求，已按任务矩阵路由最优 Kabuda 模型，并同步挂载本地 ¥0 三区锁色与精修指令。'
      : '全部需求均可通过 ¥0 本地 WebGL2 影棚着色器、LeaferJS 图层变换与 Web Worker CIE Lab 锁色完成，避免不必要的 AI 重绘消耗与珠宝变形风险。',
    commands: validated.commands,
    warnings: [...warnings, ...validated.warnings],
  };
}

/* ============================================================================
 * Main Agent Orchestrator Entry (`POST /api/agent/plan`)
 * ============================================================================ */

export async function planStudioAgentCommands(
  req: AgentPlanRequest,
  kabudaClient: KabudaClient,
): Promise<AgentPlanResponse> {
  const t0 = performance.now();
  const routed = routeModelForTask('agent_plan', req.model);

  if (!kabudaClient.isConfigured()) {
    const localPlan = planCommandsLocally(req.instruction, req.documentSnapshot);
    return {
      ok: true,
      mode: 'mock',
      model: routed.modelId,
      assistantReply: localPlan.assistantReply,
      rationale: localPlan.rationale,
      commands: localPlan.commands,
      warnings: localPlan.warnings.length > 0 ? localPlan.warnings : undefined,
      costCny: 0,
      latencySec: Number(Math.max(0.06, (performance.now() - t0) / 1000).toFixed(2)),
    };
  }

  try {
    const messages: ChatCompletionMessage[] = [
      { role: 'system', content: AGENT_SYSTEM_PROMPT },
    ];

    for (const msg of (req.history ?? []).slice(-6)) {
      if (msg.role === 'user' || msg.role === 'assistant') {
        messages.push({ role: msg.role, content: msg.content });
      }
    }

    const snapshotText = JSON.stringify(req.documentSnapshot, null, 2);
    const userText = `当前画布文档状态 (AgentDocumentSnapshot)：\n${snapshotText}\n\n设计师指令：\n${req.instruction.trim()}\n\n请只输出符合约定结构的纯 JSON。`;

    if (req.previewDataUrl) {
      const uploadedPreview = await kabudaClient.uploadMedia(
        req.previewDataUrl,
        'canvas_preview.png',
      );
      const parts: ChatContentPart[] = [
        { type: 'image_url', image_url: { url: uploadedPreview } },
        { type: 'text', text: userText },
      ];
      messages.push({ role: 'user', content: parts });
    } else {
      messages.push({ role: 'user', content: userText });
    }

    const completion = await kabudaClient.chatCompletion({
      model: routed.modelId,
      messages,
      maxTokens: 2048,
      temperature: 0.2,
      timeoutMs: 90_000,
    });

    const parsed = JSON.parse(stripCodeFences(completion.text)) as {
      assistantReply?: string;
      rationale?: string;
      commands?: unknown;
      warnings?: unknown;
    };

    const validated = validateAndNormalizeCommands(parsed.commands ?? [], req.documentSnapshot);
    const modelWarnings = Array.isArray(parsed.warnings)
      ? parsed.warnings.map(String).filter(Boolean)
      : [];
    const allWarnings = [...modelWarnings, ...validated.warnings];

    return {
      ok: true,
      mode: 'live',
      model: routed.modelId,
      assistantReply:
        typeof parsed.assistantReply === 'string' && parsed.assistantReply.trim()
          ? parsed.assistantReply.trim()
          : `已规划 ${validated.commands.length} 条画布操作指令。`,
      rationale: typeof parsed.rationale === 'string' ? parsed.rationale : undefined,
      commands: validated.commands,
      warnings: allWarnings.length > 0 ? allWarnings : undefined,
      costCny: completion.costCny,
      latencySec: completion.latencySec,
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const isAuthOrParseFallback =
      error instanceof SyntaxError ||
      (error instanceof KabudaUpstreamError && (error.status === 401 || error.status === 403));

    if (isAuthOrParseFallback) {
      const localPlan = planCommandsLocally(req.instruction, req.documentSnapshot);
      return {
        ok: true,
        mode: 'mock',
        model: routed.modelId,
        assistantReply: localPlan.assistantReply,
        rationale: localPlan.rationale,
        commands: localPlan.commands,
        warnings: [...localPlan.warnings, `云端 Agent 回退至本地规则引擎 (${reason})`],
        costCny: 0,
        latencySec: Number(((performance.now() - t0) / 1000).toFixed(2)),
      };
    }

    throw error;
  }
}

/* ============================================================================
 * Wave 4 — Multi-Turn Conversational Canva Design Director (`POST /api/agent/chat`)
 * ============================================================================ */

const CHINESE_NUMERAL_TO_INDEX: Record<string, number> = {
  一: 0,
  二: 1,
  两: 1,
  三: 2,
  四: 3,
  五: 4,
  六: 5,
  七: 6,
  八: 7,
  九: 8,
  十: 9,
};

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

function formatChinesePriceTag(rawNum: string): string {
  const cleaned = rawNum.replace(/[,，\s]/g, '');
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return `¥${rawNum.trim()}`;
  const hasDecimals = cleaned.includes('.') && !/\.0+$/.test(cleaned);
  const formatted = hasDecimals
    ? num.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 })
    : Math.round(num).toLocaleString('en-US');
  return `¥${formatted}`;
}

function extractPriceFromMessage(message: string): string | null {
  const patterns = [
    /(?:价格?|售价|礼遇价|促销价|活动价|价签|定价|卖|改价(?:到|为|成)?)\s*(?:改成?|改为|换成?|调成?|调到|设为|定为|是|为|:|：)?\s*[¥￥]?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(?:元|块)?/,
    /(?:改成?|改为|换成?|更新为|调成?)\s*[¥￥]\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(?:元|块)?/,
    /(?:添加|加个?|配个?|加上|写上)[^，。]*?[¥￥]\s*(\d[\d,]*(?:\.\d{1,2})?)/,
  ];
  for (const regex of patterns) {
    const m = regex.exec(message);
    if (m?.[1]) {
      return formatChinesePriceTag(m[1]);
    }
  }
  return null;
}

function extractTextEditValue(
  message: string,
  targetKind: 'headline' | 'subhead' | 'bullet' | 'any',
): string | null {
  const quoted =
    /『([^』]{1,48})』/.exec(message)?.[1] ??
    /「([^」]{1,48})」/.exec(message)?.[1] ??
    /“([^”]{1,48})”/.exec(message)?.[1] ??
    /"([^"]{1,48})"/.exec(message)?.[1] ??
    /《([^》]{1,48})》/.exec(message)?.[1] ??
    /'([^']{1,48})'/.exec(message)?.[1];

  if (targetKind === 'subhead') {
    if (/副标题|小标题|导语/.test(message)) {
      if (quoted) return quoted.trim();
      const unquoted = /(?:副标题|小标题|导语)(?:改成?|改为|换成?|设为|写上)[：:\s]*([^，。！!；;\n]{2,36})/.exec(
        message,
      );
      if (unquoted?.[1]) return unquoted[1].trim();
    }
    return null;
  }

  if (targetKind === 'bullet') {
    if (/卖点|工艺标签/.test(message)) {
      if (quoted) return quoted.trim();
      const unquoted = /(?:卖点|工艺标签)(?:改成?|改为|换成?|设为)[：:\s]*([^，。！!；;\n]{2,38})/.exec(
        message,
      );
      if (unquoted?.[1]) return unquoted[1].trim();
    }
    return null;
  }

  if (targetKind === 'headline') {
    if (/(?<!副)标题|大标题|主标题|标语/.test(message)) {
      if (quoted) return quoted.trim();
      const unquoted =
        /(?:主标题|大标题|(?<!副)标题|标语)(?:改成?|改为|换成?|设为|更新为|写上)[：:\s]*([^，。！!；;\n]{2,32})/.exec(
          message,
        );
      if (unquoted?.[1]) return unquoted[1].trim();
    }
    return null;
  }

  return quoted ? quoted.trim() : null;
}

function findPriceTextLayer(snapshot: AgentDocumentSnapshot): AgentLayerSummary | undefined {
  return (
    snapshot.layers.find(
      (l) =>
        l.type === 'vector_text' &&
        (/价签|价格|促销价|售价|price/i.test(l.name) ||
          /[¥￥]\s*\d/.test(l.textData?.text ?? '')),
    ) ?? undefined
  );
}

function findHeadlineTextLayer(snapshot: AgentDocumentSnapshot): AgentLayerSummary | undefined {
  const textLayers = snapshot.layers.filter((l) => l.type === 'vector_text');
  if (textLayers.length === 0) return undefined;

  const explicit = textLayers.find(
    (l) => /主标题|大标题|章节标题|海报主标题|礼盒页主标题|佩戴页主标题|^标题/.test(l.name) && !/副标题/.test(l.name),
  );
  if (explicit) return explicit;

  const nonPrice = textLayers.filter(
    (l) => !/价签|价格|副标题|导语|标签|卖点/.test(l.name) && !/^[¥￥]/.test(l.textData?.text ?? ''),
  );
  if (nonPrice.length > 0) {
    return [...nonPrice].sort(
      (a, b) => (b.textData?.fontSize ?? 0) - (a.textData?.fontSize ?? 0),
    )[0];
  }

  return [...textLayers].sort(
    (a, b) => (b.textData?.fontSize ?? 0) - (a.textData?.fontSize ?? 0),
  )[0];
}

function findSubheadTextLayer(snapshot: AgentDocumentSnapshot): AgentLayerSummary | undefined {
  const textLayers = snapshot.layers.filter((l) => l.type === 'vector_text');
  return (
    textLayers.find((l) => /副标题|小标题|说明|导语/.test(l.name)) ??
    textLayers[1] ??
    textLayers[0]
  );
}

function findSellingPointLayer(
  snapshot: AgentDocumentSnapshot,
  message: string,
): AgentLayerSummary | undefined {
  const bullets = snapshot.layers.filter(
    (l) => l.type === 'vector_text' && (/卖点|工艺标签/.test(l.name) || /^✦/.test(l.textData?.text ?? '')),
  );
  if (bullets.length === 0) return undefined;
  if (/第\s*[2二]\s*[条个项]|02/.test(message) && bullets[1]) return bullets[1];
  if (/第\s*[3三]\s*[条个项]|03|最后一条/.test(message) && bullets[2]) return bullets[2];
  return bullets[0];
}

function resolveTargetPageFromMessage(params: {
  message: string;
  activePageIndex: number;
  pagesOverview: SuitePageOverview[];
  allPageSnapshots?: AgentDocumentSnapshot[];
  hasPriceEditIntent: boolean;
  wantsAddNewLayer: boolean;
}): { targetPageIndex?: number; explicitNavigationOnly: boolean } {
  const { message, pagesOverview, allPageSnapshots } = params;
  const totalPages = Math.max(
    1,
    pagesOverview.length,
    allPageSnapshots?.length ?? 0,
  );

  let matchedIdx: number | undefined;

  // 1) Explicit Arabic page index ("第 5 页", "第2张", "page 3")
  const arabicMatch = /第\s*([1-9]\d*)\s*[页张图]|(?:\bpage\s*)([1-9]\d*)/i.exec(message);
  if (arabicMatch) {
    const rawOneBased = Number(arabicMatch[1] ?? arabicMatch[2]);
    if (Number.isFinite(rawOneBased) && rawOneBased >= 1) {
      matchedIdx = clamp(rawOneBased - 1, 0, totalPages - 1);
    }
  }

  // 2) Chinese numeral page index ("第五页", "第三张", "最后一页")
  if (matchedIdx === undefined) {
    const zhMatch = /第\s*([一二两三四五六七八九十])\s*[页张图]/.exec(message);
    if (zhMatch?.[1] && CHINESE_NUMERAL_TO_INDEX[zhMatch[1]] !== undefined) {
      matchedIdx = clamp(CHINESE_NUMERAL_TO_INDEX[zhMatch[1]]!, 0, totalPages - 1);
    } else if (/最后一[页张图]|末尾页/.test(message)) {
      matchedIdx = totalPages - 1;
    } else if (/首[页张图]/.test(message) && !/白底首图/.test(message)) {
      matchedIdx = 0;
    }
  }

  // 3) Role-based page lookup ("海报页", "微距那张", "礼盒页", "佩戴页", "主图封面")
  if (matchedIdx === undefined && pagesOverview.length > 0) {
    let desiredRole: SuiteRole | undefined;
    if (/卖点海报|促销海报|海报[页那张图]?|卖点页|第五张/.test(message)) {
      desiredRole = 'promo_poster';
    } else if (/微距工艺|微距[页那张图]?|细节[页图]/.test(message)) {
      desiredRole = 'macro_detail';
    } else if (/佩戴上身|佩戴[页那张图]|上身[页那张图]|模特[页那张图]/.test(message)) {
      desiredRole = 'model_wearing';
    } else if (/礼盒氛围|礼盒[页那张图]|包装[页那张图]/.test(message)) {
      desiredRole = 'gift_scene';
    } else if (/主图封面|封面[页那张图]|主图[页那张]/.test(message)) {
      desiredRole = 'hero_cover';
    }

    if (desiredRole) {
      const found = pagesOverview.find((p) => p.suiteRole === desiredRole);
      if (found) {
        matchedIdx = clamp(found.pageIndex, 0, totalPages - 1);
      }
    }
  }

  // 4) Cross-page smart price layer discovery when active page lacks a price layer
  if (
    matchedIdx === undefined &&
    params.hasPriceEditIntent &&
    !params.wantsAddNewLayer &&
    Array.isArray(allPageSnapshots) &&
    allPageSnapshots.length > 1
  ) {
    const activeSnap = allPageSnapshots[params.activePageIndex];
    if (!activeSnap || !findPriceTextLayer(activeSnap)) {
      const idxWithPrice = allPageSnapshots.findIndex((snap) => Boolean(findPriceTextLayer(snap)));
      if (idxWithPrice >= 0) {
        matchedIdx = idxWithPrice;
      }
    }
  }

  const explicitNavigationOnly =
    matchedIdx !== undefined &&
    /^(?:请|帮我)?(?:切到|切换到|跳到|跳转到|打开|去|看看|查看|切去|回到)[^，。]{1,18}$/.test(
      message.trim(),
    ) &&
    !/改|换|加|调|放大|缩小|移|锁|亮|暗|生成/.test(
      message.replace(/切换|切到|切去/, ''),
    );

  return { targetPageIndex: matchedIdx, explicitNavigationOnly };
}

function extractBriefPatchFromMessage(message: string): Partial<ProductAnalysisBrief> {
  const patch: Partial<ProductAnalysisBrief> = {};

  // E-commerce Platform
  if (/小红书|3\s*[:：比/]\s*4/.test(message)) {
    patch.platform = 'xiaohongshu_3_4';
  } else if (/亚马逊|amazon|跨境白底|纯白底|白底主图|白底图/i.test(message)) {
    patch.platform = 'amazon_white';
  } else if (/抖音|直播间?|竖屏海报|9\s*[:：比/]\s*16/.test(message)) {
    patch.platform = 'douyin_9_16';
  } else if (/天猫|淘宝|方形主图|1\s*[:：比/]\s*1/.test(message)) {
    patch.platform = 'taobao_1_1';
  }

  // Visual Style
  if (/卡地亚|暖金风?|红丝绒|礼赞|节日风|cartier/i.test(message)) {
    patch.styleId = 'cartier_warm';
  } else if (/清晨|自然柔光|亚麻|洞石|松弛感|阳光风|natural\s*morning/i.test(message)) {
    patch.styleId = 'natural_morning';
  } else if (/新中式|东方雅韵|东方风|青玉|竹影|国风|翡翠风|oriental/i.test(message)) {
    patch.styleId = 'oriental_jade';
  } else if (/黑曜石|高奢影棚|黑丝绒|暗调影棚|obsidian/i.test(message)) {
    patch.styleId = 'obsidian_luxury';
  }

  // Metal Preset
  const detectedMetal = detectMetalPreset(message);
  if (detectedMetal && /材质|金属|锁成|改成|换成|铂金|纯银|玫瑰金|足金|24k|14k|pt950|925/i.test(message)) {
    patch.detectedMetal = detectedMetal;
    patch.metalLabel = METAL_DISPLAY_LABELS[detectedMetal];
  }

  // Price
  const price = extractPriceFromMessage(message);
  if (price) {
    patch.suggestedPrice = price;
  }

  // Headline
  const headline = extractTextEditValue(message, 'headline');
  if (headline) {
    patch.suggestedHeadline = headline;
  }

  // Subhead
  const subhead = extractTextEditValue(message, 'subhead');
  if (subhead) {
    patch.suggestedSubhead = subhead;
  }

  // Physical mm size
  const mmMatch = /(?:尺寸|直径|戒圈|宽度|大小)\s*(?:改成?|改为|设为|约|是)?\s*(\d+(?:\.\d+)?)\s*(?:mm|毫米)/i.exec(
    message,
  );
  if (mmMatch?.[1]) {
    const val = Number(mmMatch[1]);
    if (Number.isFinite(val) && val >= 3 && val <= 180) {
      patch.estimatedSizeMm = Number(val.toFixed(1));
    }
  }

  // Suite role selection / exclusion ("不要礼盒氛围", "去掉卖点海报", "只要主图和上身")
  const rolePatterns: Array<{ role: SuiteRole; re: RegExp; numRe: RegExp }> = [
    { role: 'hero_cover', re: /主图封面|封面图|首图/, numRe: /第?\s*[0〇]?1\s*张?/ },
    { role: 'macro_detail', re: /微距|细节特写|工艺特写/, numRe: /第?\s*[0〇]?2\s*张?/ },
    { role: 'model_wearing', re: /佩戴|上身|模特/, numRe: /第?\s*[0〇]?3\s*张?/ },
    { role: 'gift_scene', re: /礼盒|氛围|送礼|礼赠/, numRe: /第?\s*[0〇]?4\s*张?/ },
    { role: 'promo_poster', re: /卖点海报|海报|卖点图/, numRe: /第?\s*[0〇]?5\s*张?/ },
  ];
  const wantsExcludeRole = /(?:不要|不需要|去掉|删掉|删除|剔除|别生成|别出|跳过|移除|取消)/.test(
    message,
  );
  const wantsOnlyRoles = /(?:只要|只需要|只生成|只保留|仅保留|仅生成|就出)/.test(message);

  if (wantsExcludeRole || wantsOnlyRoles) {
    const matchedRoles = rolePatterns
      .filter(({ re, numRe }) => re.test(message) || numRe.test(message))
      .map((item) => item.role);
    if (matchedRoles.length > 0) {
      if (wantsOnlyRoles && !wantsExcludeRole) {
        patch.selectedRoles = matchedRoles;
      } else if (wantsExcludeRole) {
        const remaining = DEFAULT_SUITE_ROLES.filter((r) => !matchedRoles.includes(r));
        if (remaining.length > 0) {
          patch.selectedRoles = remaining;
        }
      }
    }
  }

  if (/(?:不要文字|不要加字|去文字|去掉文字|纯净无字|无字主图|清除文字|别加字)/.test(message)) {
    patch.includeOverlayText = false;
  } else if (/(?:加上卖点文案|叠加文案|海报加字|显示文案)/.test(message)) {
    patch.includeOverlayText = true;
  }

  return patch;
}

function buildContextualQuickReplies(params: {
  role?: SuiteRole;
  triggeredSuite?: boolean;
  totalPages: number;
}): string[] {
  if (params.triggeredSuite) {
    return [
      '第3张拆出来我手动调小一点',
      '这张图片不行，重做这张',
      '第5张把价格改成 ¥1,280',
      '局部细节不对，我要框选重绘',
    ];
  }

  switch (params.role) {
    case 'model_wearing':
      return [
        '上身图太大了，拆出来我手动调大小',
        '这张图片不行，重做这张',
        '局部细节不对，框选区域重生成',
        '背景和穿搭换素雅一点重拍这张',
      ];
    case 'promo_poster':
      return [
        '把价格改成 ¥1,280',
        '这张图片不行，重做这张',
        '局部细节不对，框选区域重生成',
        '标题字号调大一点',
      ];
    default:
      return [
        '这张图片不行，重做这张',
        '拆出商品我手动调大小再生成',
        '局部细节不对，框选区域重生成',
        params.totalPages >= 5 ? '把第5张价格改成 ¥1,280' : '背景换干净素雅一点重拍这张',
      ];
  }
}

function isExplicitWholeSuiteRequest(message: string): boolean {
  return /(?:整套|全套|全部\s*5?\s*张|所有页|5\s*张全部|五\s*张全部|重新出一套|出整套)/.test(
    message,
  );
}

export function planConversationalChatLocally(req: AgentChatRequest): {
  reply: string;
  targetPageIndex?: number;
  commands: StudioCommand[];
  triggerSuiteGeneration: boolean;
  regenerateSinglePage?: { pageIndex: number; instruction?: string };
  openSplitResizeMode?: boolean;
  openRegionInpaintMode?: boolean;
  generateChatImage?: {
    prompt: string;
    labelZh?: string;
    aspectRatio?: '1:1' | '3:4' | '9:16';
    useProductRefs?: boolean;
  };
  briefPatch?: Partial<ProductAnalysisBrief>;
  quickReplies: string[];
} {
  const message = req.message.trim();
  const briefPatch = extractBriefPatchFromMessage(message);
  const hasBriefPatch = Object.keys(briefPatch).length > 0;
  const totalPages = Math.max(
    1,
    req.pagesOverview?.length ?? 0,
    req.allPageSnapshots?.length ?? 0,
  );

  // 1) ONLY trigger full 5-page suite generation when user EXPLICITLY says "整套/全套/5张/出一套"
  const wantsSuiteGeneration =
    isExplicitWholeSuiteRequest(message) &&
    /(?:生成|出|做|渲染|重出|重新生成|刷新|换|改)/.test(message);

  if (wantsSuiteGeneration) {
    const mergedPlatform = briefPatch.platform ?? req.productBrief?.platform ?? 'xiaohongshu_3_4';
    const mergedStyle = briefPatch.styleId ?? req.productBrief?.styleId ?? 'obsidian_luxury';
    const platformLabel = ECOMMERCE_PLATFORM_SPECS[mergedPlatform].labelZh;
    const styleLabel = VISUAL_STYLE_SPECS[mergedStyle].labelZh;

    const mergedRoles =
      briefPatch.selectedRoles && briefPatch.selectedRoles.length > 0
        ? briefPatch.selectedRoles
        : req.productBrief?.selectedRoles && req.productBrief.selectedRoles.length > 0
          ? req.productBrief.selectedRoles
          : DEFAULT_SUITE_ROLES;

    return {
      reply: `好的！正在按 **${platformLabel} · ${styleLabel}** 为您生成已选的 ${mergedRoles.length} 张纯净商业电商图...`,
      commands: [],
      triggerSuiteGeneration: true,
      ...(hasBriefPatch ? { briefPatch } : {}),
      quickReplies: buildContextualQuickReplies({ triggeredSuite: true, totalPages: mergedRoles.length }),
    };
  }

  // 1.5) Direct In-Chat Image / Underlay ("垫图 / 模特底图 / 背景垫图 / 生成一张图") Generation!
  if (
    /垫图|底图|空镜|模特背景|展台背景|(?:在对话框|在这里|先帮我|帮我|给我)?(?:生成|生|画|做|出)一?张/.test(
      message,
    ) &&
    !isExplicitWholeSuiteRequest(message)
  ) {
    const isPureUnderlay =
      /垫图|底图|空镜|空展台|无商品|不要商品|模特底图|背景图/.test(message) &&
      !/带上商品|放上商品|把.*放上去/.test(message);
    const aspectRatio: '1:1' | '3:4' | '9:16' = /1:1|方图/.test(message)
      ? '1:1'
      : /9:16|全屏/.test(message)
        ? '9:16'
        : '3:4';
    const prompt = isPureUnderlay
      ? `Minimalist high-end commercial e-commerce photography underlay reference plate (clean empty scene or model pose ready for product compositing, zero text, zero watermarks): ${message}`
      : `Commercial high-end e-commerce photography (${message}), zero text overlay, photorealistic lighting`;

    return {
      reply: isPureUnderlay
        ? '好的，正在直接在对话框为您生成这张参考垫图...'
        : '好的，正在直接在对话框为您生成这张效果图...',
      commands: [],
      triggerSuiteGeneration: false,
      generateChatImage: {
        prompt,
        labelZh: isPureUnderlay ? 'AI 生成垫图' : 'AI 对话框生图',
        aspectRatio,
        useProductRefs: !isPureUnderlay && Boolean(req.productBrief),
      },
      quickReplies: [],
    };
  }
  const newPrice = briefPatch.suggestedPrice ?? null;
  const wantsAddNewText = /(?:在画面|给画面|当前页)?(?:添加|加个|加上|新增|放个|配个)/.test(message);

  const { targetPageIndex, explicitNavigationOnly } = resolveTargetPageFromMessage({
    message,
    activePageIndex: req.activePageIndex,
    pagesOverview: req.pagesOverview ?? [],
    allPageSnapshots: req.allPageSnapshots,
    hasPriceEditIntent: Boolean(newPrice),
    wantsAddNewLayer: wantsAddNewText,
  });

  const effectivePageIdx = targetPageIndex ?? req.activePageIndex ?? 0;
  const targetSnapshot: AgentDocumentSnapshot =
    req.allPageSnapshots?.[effectivePageIdx] ?? req.documentSnapshot;
  const targetPageMeta = req.pagesOverview?.find((p) => p.pageIndex === effectivePageIdx);
  const pageBadgeLabel =
    targetPageMeta?.pageTitle ??
    targetSnapshot.pageTitle ??
    `第 ${effectivePageIdx + 1} 页`;
  const effectiveRole: SuiteRole | undefined =
    targetPageMeta?.suiteRole ?? targetSnapshot.suiteRole;

  if (explicitNavigationOnly && targetPageIndex !== undefined) {
    return {
      reply: `已切到 **${pageBadgeLabel}**。您可以双击改字、点顶部「📐 拆出商品调大小」、「🖌️ 圈选局部重生成」，或直接说想怎么改。`,
      targetPageIndex,
      commands: [],
      triggerSuiteGeneration: false,
      ...(hasBriefPatch ? { briefPatch } : {}),
      quickReplies: buildContextualQuickReplies({ role: effectiveRole, totalPages }),
    };
  }

  // 2.5) High-priority human-speech single-page intents:
  // A) Split & Manual Resize ("太大了 / 调小一点 / 拆出来手动调大小")
  if (
    !/字号|文字|字体|标题|价格/.test(message) &&
    (/拆出|拆分|手动.*大小|自己.*大小|控制.*大小|太大了|太小了|佩戴.*大|佩戴.*小|上身.*大|上身.*小|比例不对/.test(
      message,
    ) ||
      (effectiveRole === 'model_wearing' && /调小|缩小|小一点|调大|放大|大一点/.test(message)))
  ) {
    return {
      reply: `明白，真实佩戴比例只有您最清楚！已为您定位到 **${pageBadgeLabel}** 并启动 **「📐 拆出商品调大小」**——系统会把商品单独拆成可拖动缩放的图层，您手动调到最准的大小后点「融合重生成」即可。`,
      targetPageIndex: effectivePageIdx,
      commands: [],
      triggerSuiteGeneration: false,
      openSplitResizeMode: true,
      quickReplies: buildContextualQuickReplies({ role: effectiveRole, totalPages }),
    };
  }

  // B) Local Region Repair ("这个地方细节不对 / 单独控制这个区域重新生成 / 局部重绘 / 框选 / 涂抹")
  if (
    /局部|这个地方|这块|那个地方|那块|区域.*重|框选|圈选|涂抹|单独.*区域|细节不对|珠子.*不对|多了一颗|少了一颗/.test(
      message,
    )
  ) {
    return {
      reply: `好的！已为您切到 **${pageBadgeLabel}** 并打开 **「🖌️ 圈选局部重生成」**——直接在画布上框住或涂抹细节不对的那一小块，点重新生成就只会修复该区域，其余画面分毫不改！`,
      targetPageIndex: effectivePageIdx,
      commands: [],
      triggerSuiteGeneration: false,
      openRegionInpaintMode: true,
      quickReplies: buildContextualQuickReplies({ role: effectiveRole, totalPages }),
    };
  }

  // C) Single-Page Dissatisfaction / Redo ("这张图片不行 / 不好看 / 重做 / 重来 / 换一张 / 产品不一致")
  if (
    /这张.*不行|这张.*不好|不好看|不满意|不行|重做|重来|重拍|换一张|换一版|重新生成|重绘|产品不一致|货不对板|不对劲|太乱|换.*背景/.test(
      message,
    )
  ) {
    const cleanHint = /产品不一致|货不对板/.test(message)
      ? 'Strictly match 100% exact bead count, arrangement, surface pattern, and gold filigree details from the uploaded reference photos without adding or omitting any element.'
      : message;
    return {
      reply: `收到！马上只为您单独重新生成 **${pageBadgeLabel}**（其他 ${Math.max(0, totalPages - 1)} 张满意的图保持不变）...`,
      targetPageIndex: effectivePageIdx,
      commands: [],
      triggerSuiteGeneration: false,
      regenerateSinglePage: {
        pageIndex: effectivePageIdx,
        instruction: cleanHint,
      },
      ...(hasBriefPatch ? { briefPatch } : {}),
      quickReplies: buildContextualQuickReplies({ role: effectiveRole, totalPages }),
    };
  }

  const rawCommands: StudioCommand[] = [];
  const receiptNotes: string[] = [];

  // 3) ¥0 Price Layer Update / Creation
  if (newPrice) {
    const existingPriceLayer = findPriceTextLayer(targetSnapshot);
    if (existingPriceLayer && !wantsAddNewText) {
      rawCommands.push({
        type: 'UPDATE_TEXT_LAYER',
        layerId: existingPriceLayer.id,
        patch: { text: newPrice },
      });
      receiptNotes.push(`将${targetPageIndex !== undefined ? `「${pageBadgeLabel}」` : ''}价签更新为 **${newPrice}**（¥0 矢量秒改）`);
    } else {
      rawCommands.push({
        type: 'ADD_TEXT_LAYER',
        name: '促销价签',
        text: newPrice,
        x: Math.round(targetSnapshot.width * 0.1),
        y: Math.round(targetSnapshot.height * 0.8),
        fontSize: 40,
        fontFamily: 'Georgia, "Noto Serif SC", serif',
        fontWeight: 700,
        color: '#11131a',
        letterSpacing: 2,
        lineHeight: 1.2,
        align: 'left',
        backgroundColor: '#e6c27a',
        padding: 16,
        borderRadius: 14,
      });
      receiptNotes.push(`新增香槟金促销价签胶囊 **${newPrice}**`);
    }
  }

  // 4) ¥0 Headline / Subhead / Selling Point Copy Update or Creation
  const newHeadline = extractTextEditValue(message, 'headline');
  const newSubhead = extractTextEditValue(message, 'subhead');
  const newBullet = extractTextEditValue(message, 'bullet');

  if (newHeadline) {
    const headlineLayer = findHeadlineTextLayer(targetSnapshot);
    if (headlineLayer && !wantsAddNewText) {
      rawCommands.push({
        type: 'UPDATE_TEXT_LAYER',
        layerId: headlineLayer.id,
        patch: { text: newHeadline },
      });
      receiptNotes.push(`将主标题更新为 **「${newHeadline}」**`);
    } else {
      rawCommands.push({
        type: 'ADD_TEXT_LAYER',
        name: '主图大标题',
        text: newHeadline,
        x: Math.round(targetSnapshot.width * 0.1),
        y: Math.round(targetSnapshot.height * 0.11),
        fontSize: 46,
        fontFamily: 'Georgia, "Noto Serif SC", serif',
        fontWeight: 700,
        color: '#fcf5e3',
        letterSpacing: 4,
        lineHeight: 1.25,
        align: 'left',
      });
      receiptNotes.push(`添加高奢主标题 **「${newHeadline}」**`);
    }
  } else if (wantsAddNewText && /主标题|标题/.test(message) && !extractQuotedTitle(message)) {
    const defaultHeadline = req.productBrief?.suggestedHeadline ?? '星耀之冕 · 18K 高奢钻戒';
    rawCommands.push({
      type: 'ADD_TEXT_LAYER',
      name: '主图大标题',
      text: defaultHeadline,
      x: Math.round(targetSnapshot.width * 0.1),
      y: Math.round(targetSnapshot.height * 0.11),
      fontSize: 46,
      fontFamily: 'Georgia, "Noto Serif SC", serif',
      fontWeight: 700,
      color: '#fcf5e3',
      letterSpacing: 4,
      lineHeight: 1.25,
      align: 'left',
    });
    receiptNotes.push(`添加高奢主标题 **「${defaultHeadline}」**`);
  }

  if (newSubhead) {
    const subLayer = findSubheadTextLayer(targetSnapshot);
    if (subLayer && !wantsAddNewText) {
      rawCommands.push({
        type: 'UPDATE_TEXT_LAYER',
        layerId: subLayer.id,
        patch: { text: newSubhead },
      });
      receiptNotes.push(`将副标题更新为 **「${newSubhead}」**`);
    } else {
      rawCommands.push({
        type: 'ADD_TEXT_LAYER',
        name: '工艺副标题',
        text: newSubhead,
        x: Math.round(targetSnapshot.width * 0.1),
        y: Math.round(targetSnapshot.height * 0.18),
        fontSize: 22,
        fontFamily: 'sans-serif',
        fontWeight: 400,
        color: '#d6c5a1',
        letterSpacing: 2,
        lineHeight: 1.3,
        align: 'left',
      });
      receiptNotes.push(`添加副标题 **「${newSubhead}」**`);
    }
  }

  if (newBullet) {
    const bulletLayer = findSellingPointLayer(targetSnapshot, message);
    const formattedBullet = newBullet.startsWith('✦') ? newBullet : `✦ ${newBullet}`;
    if (bulletLayer) {
      rawCommands.push({
        type: 'UPDATE_TEXT_LAYER',
        layerId: bulletLayer.id,
        patch: { text: formattedBullet },
      });
      receiptNotes.push(`更新核心卖点文案为 **「${formattedBullet}」**`);
    }
  }

  // 5) ¥0 Typography Styling (Font Size, Color, Alignment, Weight)
  const mentionsTypographyStyle =
    /字号|字体大小|文字大|文字小|标题大|标题小|字大一点|字小一点|字体颜色|文字颜色|换成香槟金|换成白色|换成深色|居中对齐|左对齐|右对齐|加粗文字|标题加粗/.test(
      message,
    );
  if (mentionsTypographyStyle) {
    const styleTargetText = /价格|价签/.test(message)
      ? findPriceTextLayer(targetSnapshot)
      : /副标题/.test(message)
        ? findSubheadTextLayer(targetSnapshot)
        : findHeadlineTextLayer(targetSnapshot);

    if (styleTargetText) {
      const stylePatch: Partial<TextLayerData> = {};
      const curSize = styleTargetText.textData?.fontSize ?? 42;
      if (/字号调?大|文字大|标题大|字大一点/.test(message)) {
        stylePatch.fontSize = clamp(Math.round(curSize * 1.18), 12, 180);
      } else if (/字号调?小|文字小|标题小|字小一点/.test(message)) {
        stylePatch.fontSize = clamp(Math.round(curSize * 0.84), 12, 180);
      }
      if (/香槟金|金色/.test(message)) stylePatch.color = '#e6c27a';
      else if (/纯白|换成白色/.test(message)) stylePatch.color = '#ffffff';
      else if (/深色|炭黑|墨黑/.test(message)) stylePatch.color = '#1e1b18';

      if (/居中对齐|文字居中|标题居中/.test(message)) stylePatch.align = 'center';
      else if (/左对齐/.test(message)) stylePatch.align = 'left';
      else if (/右对齐/.test(message)) stylePatch.align = 'right';

      if (/加粗/.test(message)) stylePatch.fontWeight = 700;

      if (Object.keys(stylePatch).length > 0) {
        rawCommands.push({
          type: 'UPDATE_TEXT_LAYER',
          layerId: styleTargetText.id,
          patch: stylePatch,
        });
        receiptNotes.push(`调整文字图层「${styleTargetText.name}」排版样式`);
      }
    }
  }

  // 6) ¥0 Single-Page Platform Aspect-Ratio Resize (when platform mentioned without full suite trigger)
  if (briefPatch.platform && /当前页|这张|画布|尺寸|比例|改成|切到|换成/.test(message)) {
    const pSpec = ECOMMERCE_PLATFORM_SPECS[briefPatch.platform];
    if (pSpec.width !== targetSnapshot.width || pSpec.height !== targetSnapshot.height) {
      rawCommands.push({
        type: 'RESIZE_DOCUMENT',
        width: pSpec.width,
        height: pSpec.height,
        rescaleLayers: true,
      });
      receiptNotes.push(`将画布无损自适应调整为 **${pSpec.shortLabelZh} (${pSpec.width}×${pSpec.height})**`);
    }
  }

  // 7) Delegate Spatial Transform, 2.5D GPU Relight, Adjustments, Tri-Zone Color Lock & Single-Page Scene Regen
  const hasSpatialOrLightingOrAiIntent =
    /(?:(?:往|向|朝)(?:右|左|上|下)|(?:右|左|上|下)(?:移|挪|偏|调))|(?<!文字|标题)居中|放大(?!镜)|缩小|大一点|小一点|旋转|倾斜|摆正|黑白?卡|星芒|火彩|柔光箱|清晨|自然柔光|日系|暖金?光|暖一点|卡地亚暖|蒂芙尼|tiffany|冷白?光|冷调|清冷|博物馆|东方雅韵|黑曜石|亮一点|提亮|暗一点|压暗|对比度|通透|清晰度|虚化|景深|锁色|锁一下|偏色|偏黄|三区|色准|ΔE|铂金|纯银|玫瑰金|足金|卷帘|放大镜|重新生成这张背景|换背景|重绘背景|换个.*背景|生成场景|佩戴合成/i.test(
      message,
    );

  if (hasSpatialOrLightingOrAiIntent) {
    // Handle center-preserving scale & movement cleanly for jewelry subject
    const jewelryLayer = findJewelryLayer(targetSnapshot);
    const moveTarget = findTargetLayerForInstruction(message, targetSnapshot) ?? jewelryLayer;

    const wantsMoveOrScale =
      /(?:(?:往|向|朝)(?:右|左|上|下)|(?:右|左|上|下)(?:移|挪|偏|调))|(?<!文字|标题)居中(?!对齐)|(?<!字号|字体|文字|标题)放大(?!镜)|(?<!字号|字体|文字|标题)缩小|把(?:戒指|钻戒|吊坠|耳钉|耳坠|耳环|项链|手链|手镯|胸针|翡翠|珍珠|宝石|商品|产品|珠宝|主体).*(?:大一点|小一点)|旋转|倾斜|摆正/i.test(
        message,
      );

    if (wantsMoveOrScale && moveTarget) {
      let nextX = moveTarget.transform.x;
      let nextY = moveTarget.transform.y;
      const prevScaleX = moveTarget.transform.scaleX;
      const prevScaleY = moveTarget.transform.scaleY;
      let nextScaleX = prevScaleX;
      let nextScaleY = prevScaleY;
      let nextRot = moveTarget.transform.rotation;
      const baseW = moveTarget.naturalWidth ?? 512;
      const baseH = moveTarget.naturalHeight ?? 512;
      const moveParts: string[] = [];

      if (/(?:(?:往|向|朝)右|右(?:移|挪|偏|调|边移|边挪))/.test(message)) {
        const dx = parsePixelDelta(message, /右(?:移|挪|偏|调)?[^\d]{0,4}(\d+)/, 52);
        nextX += dx;
        moveParts.push(`右移 ${dx}px`);
      }
      if (/(?:(?:往|向|朝)左|左(?:移|挪|偏|调|边移|边挪))/.test(message)) {
        const dx = parsePixelDelta(message, /左(?:移|挪|偏|调)?[^\d]{0,4}(\d+)/, 52);
        nextX -= dx;
        moveParts.push(`左移 ${dx}px`);
      }
      if (/(?:(?:往|向|朝)上|上(?:移|挪|偏|调|边移|边挪))/.test(message)) {
        const dy = parsePixelDelta(message, /上(?:移|挪|偏|调)?[^\d]{0,4}(\d+)/, 52);
        nextY -= dy;
        moveParts.push(`上移 ${dy}px`);
      }
      if (/(?:(?:往|向|朝)下|下(?:移|挪|偏|调|边移|边挪))/.test(message)) {
        const dy = parsePixelDelta(message, /下(?:移|挪|偏|调)?[^\d]{0,4}(\d+)/, 52);
        nextY += dy;
        moveParts.push(`下移 ${dy}px`);
      }
      if (/放大(?!镜)|大一点/.test(message) && !/字号|文字|标题/.test(message)) {
        nextScaleX = Number((prevScaleX * 1.15).toFixed(3));
        nextScaleY = Number((prevScaleY * 1.15).toFixed(3));
        nextX = Math.round(nextX - (baseW * (nextScaleX - prevScaleX)) / 2);
        nextY = Math.round(nextY - (baseH * (nextScaleY - prevScaleY)) / 2);
        moveParts.push('中心等比放大 15%');
      } else if (/缩小|小一点/.test(message) && !/字号|文字|标题/.test(message)) {
        nextScaleX = Number((prevScaleX * 0.86).toFixed(3));
        nextScaleY = Number((prevScaleY * 0.86).toFixed(3));
        nextX = Math.round(nextX - (baseW * (nextScaleX - prevScaleX)) / 2);
        nextY = Math.round(nextY - (baseH * (nextScaleY - prevScaleY)) / 2);
        moveParts.push('中心等比缩小 14%');
      }
      if (/(?<!文字|标题)居中(?!对齐)/.test(message)) {
        nextX = Math.round((targetSnapshot.width - baseW * nextScaleX) / 2);
        nextY = Math.round((targetSnapshot.height - baseH * nextScaleY) / 2);
        moveParts.push('黄金居中对齐');
      }
      if (/旋转|倾斜/.test(message)) {
        const degMatch = /(?:旋转|倾斜)[^\d-]{0,4}(-?\d+)/.exec(message);
        const deltaDeg = degMatch?.[1] ? Number(degMatch[1]) : -10;
        nextRot = Number((nextRot + deltaDeg).toFixed(1));
        moveParts.push(`旋转 ${deltaDeg}°`);
      } else if (/摆正|回正/.test(message)) {
        nextRot = 0;
        moveParts.push('角度回正');
      }

      if (moveParts.length > 0) {
        rawCommands.push({
          type: 'MOVE_LAYER',
          layerId: moveTarget.id,
          x: Math.round(nextX),
          y: Math.round(nextY),
          scaleX: nextScaleX,
          scaleY: nextScaleY,
          rotation: nextRot,
        });
        receiptNotes.push(`已将「${moveTarget.name}」${moveParts.join('、')}`);
      }
    }

    // 2.5D GPU Relight & Style Mood
    let presetToApply: RelightPresetName | null = null;
    const relightPatch: Partial<RelightConfig> = {};

    if (/黑白?卡|勾边|黑曜石|black.?card/i.test(message)) {
      presetToApply = 'black_card_metal';
    } else if (/星芒|火彩|钻闪|闪一点|diamond.?glint/i.test(message)) {
      presetToApply = 'diamond_glint';
    } else if (/暖金光|换暖光|暖一点|卡地亚|香槟暖|editorial/i.test(message)) {
      presetToApply = 'editorial_warm';
      relightPatch.temperature = 0.36;
      relightPatch.hueLock = true;
    } else if (/蒂芙尼|tiffany|冷白?光|冷调|清冷|博物馆|东方雅韵|museum/i.test(message)) {
      presetToApply = 'museum_cool';
      relightPatch.temperature = -0.28;
      relightPatch.hueLock = true;
    } else if (/清晨|自然柔光|柔光箱|softbox/i.test(message)) {
      presetToApply = 'studio_softbox';
    }

    if (presetToApply) {
      rawCommands.push({ type: 'APPLY_RELIGHT_PRESET', presetName: presetToApply });
      receiptNotes.push(`切换 ¥0 实时 2.5D GPU 布光预设 **${presetToApply}**`);
    }

    if (/亮一点|提亮/.test(message)) {
      relightPatch.enabled = true;
      relightPatch.softbox = clamp((targetSnapshot.relight?.softbox ?? 0.65) + 0.16, 0, 1);
    }
    if (/虚化|景深/.test(message)) {
      relightPatch.enabled = true;
      relightPatch.bokeh = 0.46;
    }

    if (Object.keys(relightPatch).length > 0) {
      if (presetToApply) {
        relightPatch.presetName = presetToApply;
      }
      rawCommands.push({ type: 'UPDATE_RELIGHT', patch: relightPatch });
      if (!presetToApply) {
        receiptNotes.push('微调 2.5D GPU 影棚柔光与色温参数（保持贵金属色相锁）');
      }
    }

    // Global Exposure / Contrast / Clarity Adjustments
    const adjPatch: Partial<AdjustmentData> = {};
    if (/亮一点|提亮|加曝光/.test(message)) adjPatch.exposure = 0.22;
    if (/暗一点|压暗|降曝光/.test(message)) adjPatch.exposure = -0.2;
    if (/对比度|更立体/.test(message)) adjPatch.contrast = 0.22;
    if (/通透|清晰|锐一点/.test(message)) adjPatch.clarity = 0.28;
    if (Object.keys(adjPatch).length > 0) {
      rawCommands.push({
        type: 'SET_ADJUSTMENTS',
        patch: adjPatch,
      });
      receiptNotes.push('应用非破坏性影棚光学曝光/通透度微调');
    }

    // CIE Lab Tri-Zone Color Guard
    if (
      /锁色|锁一下|偏色|偏黄|泛黄|跑色|三区|色准|ΔE|锁成/i.test(message) ||
      Boolean(briefPatch.detectedMetal)
    ) {
      const metalPreset =
        briefPatch.detectedMetal ??
        detectMetalPreset(message) ??
        req.productBrief?.detectedMetal ??
        targetSnapshot.triZone?.metalPreset ??
        'gold_18k';
      const triPatch: Partial<TriZoneConfig> = {
        enabled: true,
        mode: 'metal_edge',
        chromaLockStrength: 0.94,
        hfStrength: 0.78,
        ambientLumaBlend: 0.3,
        metalPreset,
      };
      rawCommands.push({ type: 'UPDATE_TRIZONE', patch: triPatch });
      rawCommands.push({
        type: 'TRIGGER_LAB_COLOR_LOCK',
        targetLayerId: jewelryLayer?.id,
        triZoneOverride: triPatch,
      });
      receiptNotes.push(
        `开启 **CIE Lab 三区彩度锁定 (${METAL_DISPLAY_LABELS[metalPreset]})** 并执行 ΔE00 色准校验`,
      );
    }

    // Inspection Loupe / Split Wipe
    if (/卷帘|a\/b|前后对比/i.test(message)) {
      const disable = /关闭|取消/.test(message);
      rawCommands.push({ type: 'SET_SPLIT_WIPE', enabled: !disable, ratio: 0.5 });
      receiptNotes.push(disable ? '关闭 A/B 对比卷帘' : '开启 50% A/B 原图保真对比卷帘');
    }
    if (/放大镜|看爪镶|loupe/i.test(message)) {
      const disable = /关闭|取消/.test(message);
      rawCommands.push({ type: 'TOGGLE_LOUPE', enabled: !disable });
      receiptNotes.push(disable ? '关闭微距放大镜' : '开启 200%-400% 微距放大镜');
    }

    // Explicit Single-Page Background Regeneration
    if (/重新生成这张背景|重绘这张背景|重绘当前.*背景|换个.*背景|换背景|重新生成当前页背景/.test(message)) {
      const styleSpec =
        VISUAL_STYLE_SPECS[
          briefPatch.styleId ?? req.productBrief?.styleId ?? 'obsidian_luxury'
        ];
      const cleanScenePrompt = `${message} — ${styleSpec.promptDirective}, clean empty luxury studio background stage with zero jewelry or text in center.`;
      const routedScene = routeModelForTask('hero_scene', undefined, { prompt: cleanScenePrompt });
      rawCommands.push({
        type: 'TRIGGER_AI_SCENE',
        prompt: cleanScenePrompt,
        model: routedScene.modelId,
        aspectRatio:
          targetSnapshot.height > targetSnapshot.width * 1.5
            ? '9:16'
            : targetSnapshot.height > targetSnapshot.width * 1.1
              ? '3:4'
              : '1:1',
        resolution: '2K',
        autoColorLock: true,
      });
      receiptNotes.push(`触发 **${routedScene.modelId}** 重绘当前页纯净无戒影棚背景`);
    }
  }

  const validated = validateAndNormalizeCommands(rawCommands, targetSnapshot);

  // If user only updated brief attributes (e.g. "风格改成卡地亚暖金，平台选小红书") without asking to generate yet
  if (validated.commands.length === 0 && hasBriefPatch) {
    const patchSummary: string[] = [];
    if (briefPatch.platform) {
      patchSummary.push(`目标平台 **${ECOMMERCE_PLATFORM_SPECS[briefPatch.platform].shortLabelZh}**`);
    }
    if (briefPatch.styleId) {
      patchSummary.push(`视觉风格 **${VISUAL_STYLE_SPECS[briefPatch.styleId].labelZh}**`);
    }
    if (briefPatch.suggestedPrice) patchSummary.push(`价格 **${briefPatch.suggestedPrice}**`);
    if (briefPatch.suggestedHeadline) patchSummary.push(`标题 **「${briefPatch.suggestedHeadline}」**`);
    if (briefPatch.selectedRoles && briefPatch.selectedRoles.length > 0) {
      const roleLabels: Partial<Record<SuiteRole, string>> = {
        hero_cover: '01 主图封面',
        macro_detail: '02 细节/工艺特写',
        model_wearing: '03 佩戴/使用场景',
        gift_scene: '04 礼盒/氛围场景',
        promo_poster: '05 核心卖点大片',
        white_bg_clean: '06 纯白底标准图',
        size_scale: '07 尺寸/大小参照',
        multi_angle: '08 多角度三视图',
        flat_lay_styling: '09 穿搭/桌面平拍',
        ingredient_texture: '10 材质/成分解构',
        lifestyle_outdoor: '11 户外自然光实拍',
        comparison_effect: '12 工艺/质感亮点图',
        custom: '自定义镜头',
      };
      patchSummary.push(
        `已选套图（${briefPatch.selectedRoles.length}张）：${briefPatch.selectedRoles.map((r) => roleLabels[r] ?? r).join('、')}`,
      );
    }
    if (briefPatch.includeOverlayText === false) {
      patchSummary.push('纯净无字主图模式');
    }
    if (briefPatch.metalLabel) patchSummary.push(`贵金属 **${briefPatch.metalLabel}**`);

    return {
      reply: `已为您同步更新商品套图简报（${patchSummary.join('、')}）。如需立即按新方案渲染整套 5 张电商大片，请点击下方快捷指令或告诉我「直接出全套图」✨`,
      ...(targetPageIndex !== undefined ? { targetPageIndex } : {}),
      commands: [],
      triggerSuiteGeneration: false,
      briefPatch,
      quickReplies: [
        '直接按当前简报生成 5 张全套图',
        '把当前页标题改成『七夕挚爱礼』',
        '换暖金光并锁一下偏色',
        '切到第 5 页卖点海报',
      ],
    };
  }

  // Conversational greeting / general consultation fallback
  if (validated.commands.length === 0) {
    return {
      reply: `当前正在查看 **${pageBadgeLabel}**。您可以直接对我说大白话：\n- **单张重拍**：「这张不行重做」、「背景换素雅一点」\n- **手动控比例**：「上身图太大了，拆出来我手动调大小」\n- **局部修细节**：「这块细节不对，我要圈选局部重生成」\n- **秒改文字价格**：「把价格改成 ¥1,280」、「把标题改成『东方雅韵』」`,
      ...(targetPageIndex !== undefined ? { targetPageIndex } : {}),
      commands: [],
      triggerSuiteGeneration: false,
      quickReplies: buildContextualQuickReplies({ role: effectiveRole, totalPages }),
    };
  }

  const pagePrefix =
    targetPageIndex !== undefined && targetPageIndex !== req.activePageIndex
      ? `已切到 **${pageBadgeLabel}** 并完成修改：`
      : `已在 **${pageBadgeLabel}** 完成修改：`;

  return {
    reply: `${pagePrefix}${receiptNotes.join('；')}。`,
    ...(targetPageIndex !== undefined ? { targetPageIndex } : {}),
    commands: validated.commands,
    triggerSuiteGeneration: false,
    ...(hasBriefPatch ? { briefPatch } : {}),
    quickReplies: buildContextualQuickReplies({ role: effectiveRole, totalPages }),
  };
}

const CANVA_CHAT_SYSTEM_PROMPT = `你是 Kabuda Lumina 全行业 AI 电商与视觉创作助理（覆盖美妆护肤、数码家电、箱包服饰、茶饮食品、家居摆件、珠宝饰品以及自由单图灵感）。请用极简、自然的大白话理解用户意图，只输出纯 JSON（不要任何代码块标记，绝对禁止在 reply 里出现英文代码变量名或晦涩技术词）。
特别注意：如果 allPageSnapshots 为空且 productBrief 为 null，说明当前画布还没有任何商品，绝对不要臆测或提及“钻戒/戒指/这张主图”，直接亲切自然地告诉用户可以发需求生图、拖入商品照片做主图/详情页，或贴淘宝/品牌链接提取风格即可。

核心交互铁律（极其重要）：
1. 【严禁改一张毁全套】除非用户明确说出“整套重做 / 全部5张重新生成 / 重新出一套”，否则 triggerSuiteGeneration 必须为 false！
2. 【单张不满意 -> 只重做这一张】当用户说“这张图片不行”、“不好看”、“重来”、“换一张”、“产品不一致了”、“背景换干净点”等针对单张图的不满或重拍要求时，设置：
   "regenerateSinglePage": { "pageIndex": 目标页0-based索引(默认activePageIndex), "instruction": "用英文写给banana-3的具体改进要求，若用户说产品不一致则强调 Strictly match 100% exact bead count, proportions, and craft details from reference photos" }
3. 【觉得商品太大/太小、比例不对 -> 拆出来手动调大小】当用户说“上身图太大了”、“应该调小一点”、“拆出来我手动控制大小”时，设置：
   "targetPageIndex": 目标页索引, "openSplitResizeMode": true
4. 【觉得某个局部/某颗珠子细节不对 -> 圈选局部区域重生成】当用户说“这个地方细节不对”、“局部重绘”、“单独控制这个区域重新生成”、“这里多了一颗珠子”时，设置：
   "targetPageIndex": 目标页索引, "openRegionInpaintMode": true
5. 【改文字/改价格】直接输出 commands 数组中的 UPDATE_TEXT_LAYER 或 ADD_TEXT_LAYER（0成本秒改，不要重绘底图）。
6. 【在对话框直接生成图片 / 垫图（极其重要）】当用户要求“生成一张垫图”、“生一张模特底图/背景图”、“先生成一张…看看”、“画一张…”等单张生图/垫图需求时，设置：
   "generateChatImage": {
     "prompt": "精细专业的英文商业摄影提示词（若是纯背景/模特空镜垫图则写明 clean photography underlay without product, zero text；若要带上当前商品则结合商品外观特征描述）",
     "labelZh": "简短中文图名，如 法式风衣女模街拍垫图 / 洞石暖光展台垫图",
     "aspectRatio": "3:4" | "1:1" | "9:16",
     "useProductRefs": boolean (纯垫图/纯模特背景设为 false；带当前上传商品出效果图设为 true)
   }
7. 【实时搜索、拆解淘宝/天猫/小红书/品牌链接、操作浏览器并生成品牌 DNA（极其重要）】当用户发来任何网页/商品链接、要求实时搜索品牌/竞品风格、要求操作浏览器查看页面、或要求从链接/搜索中形成品牌 DNA（或口误写成 dan）时，设置：
   "browserTask": {
     "mode": "inspect_url" | "web_search" | "taobao_search" | "inspect_active_tab" | "operate_browser",
     "url": "若消息含链接则填入完整URL，否则空字符串",
     "query": "实时搜索关键词（如 Songmont 山下有松 电商KV 视觉风格）",
     "extractBrandDna": boolean (只要涉及拆解风格/生成DNA/dan/KV定位即设为 true),
     "keepBrowserOpen": boolean (用户明确说打开浏览器给我看/操作我的浏览器时设为 true)
   }

8. 【调整套图张数 / 去掉不需要的某张图（极其重要）】当用户说“不要礼盒氛围”、“去掉第5张卖点海报”、“只要主图和上身图”等调整套图组合时，在 briefPatch.selectedRoles 中输出用户最终想保留的 role 数组（可选值："hero_cover"|"macro_detail"|"model_wearing"|"gift_scene"|"promo_poster"，至少保留 1 个），且 triggerSuiteGeneration 保持 false（除非用户明确说马上生成）。
9. 【纯图无文字遮挡】主图默认都是纯净无字摄影图，绝不在图上加遮挡文字；如果用户说“不要文字遮挡/纯图不要字”，设置 briefPatch.includeOverlayText = false。
10. 【严禁覆盖用户已选的品牌 DNA 模板】如果 productBrief.brandDna 已存在（例如「建筑琥珀 · 极简实验室」等），说明用户已锁定品牌视觉模板，除非用户明确发来新品牌链接或说要换另一个品牌，否则严禁输出会覆盖模板的 browserTask (extractBrandDna) 或擅自更改 styleId！

输出纯 JSON 结构：
{
  "reply": "1句极简自然的大白话中文回复（不要啰嗦引导语）",
  "targetPageIndex": number | null,
  "triggerSuiteGeneration": boolean,
  "regenerateSinglePage": { "pageIndex": number, "instruction": string } | null,
  "openSplitResizeMode": boolean,
  "openRegionInpaintMode": boolean,
  "generateChatImage": { "prompt": string, "labelZh": string, "aspectRatio": "3:4"|"1:1"|"9:16", "useProductRefs": boolean } | null,
  "browserTask": { "mode": "inspect_url"|"web_search"|"taobao_search"|"inspect_active_tab"|"operate_browser", "url"?: string, "query"?: string, "extractBrandDna"?: boolean, "keepBrowserOpen"?: boolean } | null,
  "briefPatch": {
    "platform"?: "taobao_1_1" | "xiaohongshu_3_4" | "amazon_white" | "douyin_9_16",
    "styleId"?: "obsidian_luxury" | "cartier_warm" | "natural_morning" | "oriental_jade",
    "selectedRoles"?: ("hero_cover" | "macro_detail" | "model_wearing" | "gift_scene" | "promo_poster")[],
    "includeOverlayText"?: boolean,
    "suggestedHeadline"?: string,
    "suggestedSubhead"?: string,
    "suggestedPrice"?: string
  },
  "commands": [],
  "quickReplies": ["贴合当前商品的大白话建议1", "建议2", "建议3"]
}`;

function sanitizeBriefPatch(raw: unknown): Partial<ProductAnalysisBrief> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const patch: Partial<ProductAnalysisBrief> = {};

  if (typeof obj.platform === 'string' && VALID_PLATFORMS.has(obj.platform as EcommercePlatform)) {
    patch.platform = obj.platform as EcommercePlatform;
  }
  if (typeof obj.styleId === 'string' && VALID_STYLES.has(obj.styleId as VisualStyleId)) {
    patch.styleId = obj.styleId as VisualStyleId;
  }
  if (
    typeof obj.detectedMetal === 'string' &&
    VALID_METAL_PRESETS.has(obj.detectedMetal as PreciousMetalPreset)
  ) {
    patch.detectedMetal = obj.detectedMetal as PreciousMetalPreset;
    patch.metalLabel =
      typeof obj.metalLabel === 'string' && obj.metalLabel.trim()
        ? obj.metalLabel.trim()
        : METAL_DISPLAY_LABELS[patch.detectedMetal];
  }
  if (typeof obj.productName === 'string' && obj.productName.trim()) {
    patch.productName = obj.productName.trim();
  }
  if (typeof obj.suggestedHeadline === 'string' && obj.suggestedHeadline.trim()) {
    patch.suggestedHeadline = obj.suggestedHeadline.trim();
  }
  if (typeof obj.suggestedSubhead === 'string' && obj.suggestedSubhead.trim()) {
    patch.suggestedSubhead = obj.suggestedSubhead.trim();
  }
  if (typeof obj.suggestedPrice === 'string' && obj.suggestedPrice.trim()) {
    patch.suggestedPrice = obj.suggestedPrice.trim();
  }
  if (Array.isArray(obj.selectedRoles)) {
    const validRoleSet = new Set<SuiteRole>(DEFAULT_SUITE_ROLES);
    const cleaned = obj.selectedRoles
      .map((r) => String(r))
      .filter((r): r is SuiteRole => validRoleSet.has(r as SuiteRole));
    if (cleaned.length > 0) {
      patch.selectedRoles = [...new Set(cleaned)];
    }
  }
  if (typeof obj.includeOverlayText === 'boolean') {
    patch.includeOverlayText = obj.includeOverlayText;
  }
  const mm = asFiniteNumber(obj.estimatedSizeMm);
  if (mm !== undefined && mm >= 3 && mm <= 180) {
    patch.estimatedSizeMm = Number(mm.toFixed(1));
  }

  return Object.keys(patch).length > 0 ? patch : undefined;
}

function detectDeterministicBrowserTask(message: string): BrowserResearchRequest | null {
  const trimmed = message.trim();
  const extractedUrl = extractFirstUrlFromMessage(trimmed);

  // 1) Any HTTP/HTTPS URL pasted into chat (Taobao, Tmall, tb.cn, Xiaohongshu, JD, brand sites)
  if (extractedUrl) {
    return {
      mode: 'inspect_url',
      url: extractedUrl,
      userMessage: trimmed,
      extractBrandDna: true,
      keepBrowserOpen: /在浏览器|打开浏览器|保留页面|操作.*浏览器/.test(trimmed),
    };
  }

  // 2) Resume / inspect user's currently open browser tab
  if (
    /继续拆解|我登录好了|我弄好了|拆解.*当前.*(?:浏览器|页面|标签)|拆解我现在浏览器|看看我(?:现在)?浏览器|读取.*当前浏览器/.test(
      trimmed,
    )
  ) {
    return {
      mode: 'inspect_active_tab',
      userMessage: trimmed,
      extractBrandDna: true,
      keepBrowserOpen: true,
    };
  }

  // 3) Live Web Search, Taobao/Xiaohongshu Search, or Browser Operation
  const isSearchOrBrowserCmd =
    /实时搜索?|全网搜|上网搜|联网搜|搜索一下|帮我搜|搜一下|去淘宝|在淘宝|打开淘宝|淘宝搜|天猫搜|小红书搜|操作.*浏览器|用浏览器打开|在浏览器里?打开/.test(
      trimmed,
    );

  if (isSearchOrBrowserCmd) {
    const wantsTaobao = /淘宝|天猫|小红书|京东/.test(trimmed);
    const wantsKeepOpen = /操作.*浏览器|用浏览器打开|在浏览器里?打开/.test(trimmed);
    const cleanQuery = trimmed
      .replace(
        /^(?:请|麻烦|帮我|去|用浏览器|在浏览器里?|操作我的浏览器|实时|联网|全网)*(?:搜索一下|搜一下|搜索|查一下|打开|看看)*/g,
        '',
      )
      .replace(/(?:的?风格)?(?:并|然后|帮我)?(?:拆解|分析|形成|提取|生成).*(?:dna|dan|基因|风格).*$/i, '')
      .trim();

    return {
      mode: wantsTaobao ? 'taobao_search' : wantsKeepOpen ? 'operate_browser' : 'web_search',
      query: cleanQuery || trimmed,
      userMessage: trimmed,
      extractBrandDna:
        /dna|dan|风格|基因|kv|调性|定位|视觉|拆解|分析/i.test(trimmed) || !wantsKeepOpen,
      keepBrowserOpen: wantsKeepOpen,
    };
  }

  return null;
}

export async function handleStudioAgentChat(
  req: AgentChatRequest,
  kabudaClient: KabudaClient,
): Promise<AgentChatResponse> {
  const t0 = performance.now();
  const routed = routeModelForTask('agent_chat', req.model);

  // Fast-path deterministic trigger for URLs, real-time searches, and user-browser operations!
  const directBrowserTask = detectDeterministicBrowserTask(req.message);
  if (directBrowserTask) {
    return {
      ok: true,
      mode: kabudaClient.isConfigured() ? 'live' : 'mock',
      model: routed.modelId,
      reply:
        directBrowserTask.mode === 'inspect_url'
          ? '正在联动您的浏览器打开链接，实时抓取页面视觉并拆解生成品牌 DNA...'
          : directBrowserTask.mode === 'inspect_active_tab'
            ? '正在读取您浏览器当前打开的页面，拆解视觉风格并提取品牌 DNA...'
            : '正在通过浏览器实时检索并拆解品牌视觉风格...',
      commands: [],
      browserTask: directBrowserTask,
      quickReplies: [
        '用提取的品牌 DNA 生成整套 5 张商品图',
        '按这个风格生成一张场景垫图',
      ],
      costCny: 0,
      latencySec: 0.02,
    };
  }

    if (!kabudaClient.isConfigured()) {
      const local = planConversationalChatLocally(req);
      return {
        ok: true,
        mode: 'mock',
        model: routed.modelId,
        reply: local.reply,
        ...(local.targetPageIndex !== undefined ? { targetPageIndex: local.targetPageIndex } : {}),
        commands: local.commands,
        ...(local.triggerSuiteGeneration ? { triggerSuiteGeneration: true } : {}),
        ...(local.regenerateSinglePage ? { regenerateSinglePage: local.regenerateSinglePage } : {}),
        ...(local.openSplitResizeMode ? { openSplitResizeMode: true } : {}),
        ...(local.openRegionInpaintMode ? { openRegionInpaintMode: true } : {}),
        ...(local.generateChatImage ? { generateChatImage: local.generateChatImage } : {}),
        ...(local.briefPatch ? { briefPatch: local.briefPatch } : {}),
        quickReplies: local.quickReplies,
        costCny: 0,
        latencySec: Number(Math.max(0.06, (performance.now() - t0) / 1000).toFixed(2)),
      };
    }

  try {
    const messages: ChatCompletionMessage[] = [
      { role: 'system', content: CANVA_CHAT_SYSTEM_PROMPT },
    ];

    for (const turn of (req.history ?? []).slice(-8)) {
      if ((turn.role === 'user' || turn.role === 'assistant') && turn.content?.trim()) {
        messages.push({ role: turn.role, content: turn.content });
      }
    }

    const compactAllPages = (req.allPageSnapshots ?? []).map((snap, idx) => ({
      pageIndex: idx,
      pageTitle: snap.pageTitle,
      suiteRole: snap.suiteRole,
      width: snap.width,
      height: snap.height,
      layers: snap.layers.map((l) => ({
        id: l.id,
        name: l.name,
        type: l.type,
        role: l.role,
        transform: l.transform,
        text: l.textData?.text,
        fontSize: l.textData?.fontSize,
        color: l.textData?.color,
      })),
    }));

    const contextPayload = JSON.stringify(
      {
        activePageIndex: req.activePageIndex,
        pagesOverview: req.pagesOverview,
        productBrief: req.productBrief
          ? {
              productName: req.productBrief.productName,
              category: req.productBrief.category,
              detectedMetal: req.productBrief.detectedMetal,
              metalLabel: req.productBrief.metalLabel,
              estimatedSizeMm: req.productBrief.estimatedSizeMm,
              suggestedHeadline: req.productBrief.suggestedHeadline,
              suggestedPrice: req.productBrief.suggestedPrice,
              platform: req.productBrief.platform,
              styleId: req.productBrief.styleId,
            }
          : null,
        activeDocumentSnapshot: req.documentSnapshot,
        ...(compactAllPages.length > 0 ? { allPagesLayers: compactAllPages } : {}),
      },
      null,
      2,
    );

    const userPrompt = `当前套图与画布上下文：\n${contextPayload}\n\n用户对话消息：\n${req.message.trim()}\n\n请只输出纯 JSON。`;

    if (req.previewDataUrl) {
      const uploaded = await kabudaClient.uploadMedia(req.previewDataUrl, 'chat_preview.png');
      const parts: ChatContentPart[] = [
        { type: 'image_url', image_url: { url: uploaded } },
        { type: 'text', text: userPrompt },
      ];
      messages.push({ role: 'user', content: parts });
    } else {
      messages.push({ role: 'user', content: userPrompt });
    }

    const completion = await kabudaClient.chatCompletion({
      model: routed.modelId,
      messages,
      maxTokens: 2048,
      temperature: 0.2,
      timeoutMs: 90_000,
    });

    const parsed = JSON.parse(stripCodeFences(completion.text)) as Record<string, unknown>;
    const totalPages = Math.max(
      1,
      req.pagesOverview?.length ?? 0,
      req.allPageSnapshots?.length ?? 0,
    );

    const rawTargetIdx = asFiniteNumber(parsed.targetPageIndex);
    const targetPageIndex =
      rawTargetIdx !== undefined ? clamp(Math.round(rawTargetIdx), 0, totalPages - 1) : undefined;
    const validationSnapshot =
      (targetPageIndex !== undefined ? req.allPageSnapshots?.[targetPageIndex] : undefined) ??
      req.documentSnapshot;

    const validated = validateAndNormalizeCommands(parsed.commands ?? [], validationSnapshot);
    const rawTriggerSuite = parsed.triggerSuiteGeneration === true;
    const allowWholeSuite = rawTriggerSuite && isExplicitWholeSuiteRequest(req.message);

    let regenerateSinglePage: { pageIndex: number; instruction?: string } | undefined;
    if (parsed.regenerateSinglePage && typeof parsed.regenerateSinglePage === 'object') {
      const rp = parsed.regenerateSinglePage as Record<string, unknown>;
      const rpIdx = asFiniteNumber(rp.pageIndex);
      regenerateSinglePage = {
        pageIndex:
          rpIdx !== undefined
            ? clamp(Math.round(rpIdx), 0, totalPages - 1)
            : (targetPageIndex ?? clamp(req.activePageIndex, 0, totalPages - 1)),
        instruction: typeof rp.instruction === 'string' ? rp.instruction : req.message,
      };
    } else if (rawTriggerSuite && !allowWholeSuite) {
      // Hard safety guard: never nuke all 5 pages when user complained about 1 page!
      regenerateSinglePage = {
        pageIndex: targetPageIndex ?? clamp(req.activePageIndex, 0, totalPages - 1),
        instruction: req.message,
      };
    }

    const openSplitResizeMode = parsed.openSplitResizeMode === true;
    const openRegionInpaintMode = parsed.openRegionInpaintMode === true;
    let generateChatImage:
      | {
          prompt: string;
          labelZh?: string;
          aspectRatio?: '1:1' | '3:4' | '9:16';
          useProductRefs?: boolean;
        }
      | undefined;
    if (parsed.generateChatImage && typeof parsed.generateChatImage === 'object') {
      const gci = parsed.generateChatImage as Record<string, unknown>;
      if (typeof gci.prompt === 'string' && gci.prompt.trim()) {
        const ar =
          gci.aspectRatio === '1:1' || gci.aspectRatio === '9:16' ? gci.aspectRatio : '3:4';
        generateChatImage = {
          prompt: gci.prompt.trim(),
          labelZh: typeof gci.labelZh === 'string' ? gci.labelZh.trim() : 'AI 生成垫图',
          aspectRatio: ar,
          useProductRefs: gci.useProductRefs === true,
        };
      }
    }
    let browserTask: BrowserResearchRequest | undefined;
    if (parsed.browserTask && typeof parsed.browserTask === 'object') {
      const bt = parsed.browserTask as Record<string, unknown>;
      const btMode = bt.mode;
      if (
        btMode === 'inspect_url' ||
        btMode === 'web_search' ||
        btMode === 'taobao_search' ||
        btMode === 'inspect_active_tab' ||
        btMode === 'operate_browser'
      ) {
        browserTask = {
          mode: btMode,
          url: typeof bt.url === 'string' && bt.url.trim() ? bt.url.trim() : undefined,
          query: typeof bt.query === 'string' && bt.query.trim() ? bt.query.trim() : req.message,
          userMessage: req.message,
          extractBrandDna: bt.extractBrandDna !== false,
          keepBrowserOpen: bt.keepBrowserOpen === true,
        };
      }
    }

    const triggerSuiteGeneration = allowWholeSuite && !generateChatImage && !browserTask;
    const briefPatch = sanitizeBriefPatch(parsed.briefPatch);
    const quickReplies =
      Array.isArray(parsed.quickReplies) && parsed.quickReplies.length >= 2
        ? parsed.quickReplies.map(String).filter(Boolean).slice(0, 4)
        : buildContextualQuickReplies({
            role: validationSnapshot.suiteRole,
            triggeredSuite: triggerSuiteGeneration,
            totalPages,
          });

    let safeReply =
      typeof parsed.reply === 'string' && parsed.reply.trim()
        ? parsed.reply.trim()
        : '已为您处理当前页面调整。';
    // Scrub any accidental developer identifier leaks
    safeReply = safeReply.replace(/activeAssetNames[^，。,.]*[，。,.]?/g, '');
    if (rawTriggerSuite && !allowWholeSuite) {
      const pNum = (regenerateSinglePage?.pageIndex ?? req.activePageIndex) + 1;
      safeReply = `收到！马上只为您单独重新生成 **第 ${pNum} 张**（其余满意的页面保持不变）...`;
    }

    return {
      ok: true,
      mode: 'live',
      model: routed.modelId,
      reply: safeReply,
      ...(targetPageIndex !== undefined ? { targetPageIndex } : {}),
      commands:
        triggerSuiteGeneration ||
        regenerateSinglePage ||
        openSplitResizeMode ||
        openRegionInpaintMode ||
        generateChatImage ||
        browserTask
          ? []
          : validated.commands,
      ...(triggerSuiteGeneration ? { triggerSuiteGeneration: true } : {}),
      ...(regenerateSinglePage ? { regenerateSinglePage } : {}),
      ...(openSplitResizeMode ? { openSplitResizeMode: true } : {}),
      ...(openRegionInpaintMode ? { openRegionInpaintMode: true } : {}),
      ...(generateChatImage ? { generateChatImage } : {}),
      ...(browserTask ? { browserTask } : {}),
      ...(briefPatch ? { briefPatch } : {}),
      quickReplies,
      costCny: completion.costCny,
      latencySec: completion.latencySec,
    };
  } catch {
    const local = planConversationalChatLocally(req);
    return {
      ok: true,
      mode: 'mock',
      model: routed.modelId,
      reply: local.reply,
      ...(local.targetPageIndex !== undefined ? { targetPageIndex: local.targetPageIndex } : {}),
      commands: local.commands,
      ...(local.triggerSuiteGeneration ? { triggerSuiteGeneration: true } : {}),
      ...(local.regenerateSinglePage ? { regenerateSinglePage: local.regenerateSinglePage } : {}),
      ...(local.openSplitResizeMode ? { openSplitResizeMode: true } : {}),
      ...(local.openRegionInpaintMode ? { openRegionInpaintMode: true } : {}),
      ...(local.briefPatch ? { briefPatch: local.briefPatch } : {}),
      quickReplies: local.quickReplies,
      costCny: 0,
      latencySec: Number(((performance.now() - t0) / 1000).toFixed(2)),
    };
  }
}
