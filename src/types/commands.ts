/**
 * Lumina Jewelry Studio (Route B) — Unified Studio Command Bus Contract
 * Both Studio UI controls and `claude-sonnet-5` Agent Planner dispatch commands
 * through this exact discriminated union.
 */

import type {
  AdjustmentData,
  BlendMode,
  RelightConfig,
  RelightPresetName,
  RoiBox,
  TextLayerData,
  TriZoneConfig,
} from './document';

export type CommandSource = 'ui' | 'agent' | 'hotkey' | 'system';

export type StudioCommand =
  | {
      type: 'MOVE_LAYER';
      layerId: string;
      x: number;
      y: number;
      scaleX?: number;
      scaleY?: number;
      rotation?: number;
    }
  | {
      type: 'SET_LAYER_OPACITY';
      layerId: string;
      opacity: number;
    }
  | {
      type: 'SET_LAYER_BLEND';
      layerId: string;
      blendMode: BlendMode;
    }
  | {
      type: 'TOGGLE_LAYER_VISIBLE';
      layerId: string;
      visible?: boolean;
    }
  | {
      type: 'REORDER_LAYER';
      layerId: string;
      toIndex: number;
    }
  | {
      type: 'DELETE_LAYER';
      layerId: string;
    }
  | {
      type: 'ADD_TEXT_LAYER';
      name?: string;
      text: string;
      x?: number;
      y?: number;
      fontSize?: number;
      fontFamily?: string;
      fontWeight?: number | string;
      color?: string;
      letterSpacing?: number;
      lineHeight?: number;
      align?: 'left' | 'center' | 'right';
      backgroundColor?: string;
      padding?: number;
      borderRadius?: number;
    }
  | {
      type: 'UPDATE_TEXT_LAYER';
      layerId: string;
      name?: string;
      patch: Partial<TextLayerData>;
    }
  | {
      type: 'RESIZE_DOCUMENT';
      width: number;
      height: number;
      rescaleLayers?: boolean;
    }
  | {
      type: 'UPDATE_RELIGHT';
      patch: Partial<RelightConfig>;
    }
  | {
      type: 'APPLY_RELIGHT_PRESET';
      presetName: RelightPresetName;
    }
  | {
      type: 'UPDATE_TRIZONE';
      patch: Partial<TriZoneConfig>;
    }
  | {
      type: 'SET_ROI_BOX';
      roiBox: RoiBox | null;
    }
  | {
      type: 'SET_ADJUSTMENTS';
      layerId?: string;
      patch: Partial<AdjustmentData>;
    }
  | {
      type: 'SET_SPLIT_WIPE';
      enabled?: boolean;
      ratio?: number;
    }
  | {
      type: 'TOGGLE_LOUPE';
      enabled?: boolean;
    }
  | {
      type: 'PROMOTE_CANDIDATE';
      candidateId: string;
    }
  | {
      type: 'TRIGGER_AI_SCENE';
      prompt: string;
      model?: string;
      aspectRatio?: string;
      resolution?: '1K' | '2K' | '4K';
      refAssetIds?: string[];
      autoColorLock?: boolean;
    }
  | {
      type: 'TRIGGER_AI_ROI_WEARING';
      prompt: string;
      model?: string;
      jewelryLayerId?: string;
      baseLayerId?: string;
      roiBox?: RoiBox;
      autoColorLock?: boolean;
    }
  | {
      type: 'TRIGGER_LAB_COLOR_LOCK';
      targetLayerId?: string;
      candidateId?: string;
      triZoneOverride?: Partial<TriZoneConfig>;
    };

export type AsyncTriggerCommand = Extract<
  StudioCommand,
  {
    type: 'TRIGGER_AI_SCENE' | 'TRIGGER_AI_ROI_WEARING' | 'TRIGGER_LAB_COLOR_LOCK';
  }
>;

export type CommandStatus = 'applied' | 'queued_async' | 'completed' | 'failed';

export interface CommandLogEntry {
  id: string;
  timestamp: number;
  source: CommandSource;
  command: StudioCommand;
  status: CommandStatus;
  summary: string;
  error?: string;
}

export function isAsyncTriggerCommand(
  cmd: StudioCommand,
): cmd is AsyncTriggerCommand {
  return (
    cmd.type === 'TRIGGER_AI_SCENE' ||
    cmd.type === 'TRIGGER_AI_ROI_WEARING' ||
    cmd.type === 'TRIGGER_LAB_COLOR_LOCK'
  );
}

export function summarizeStudioCommand(cmd: StudioCommand): string {
  switch (cmd.type) {
    case 'MOVE_LAYER':
      return `移动图层 ${cmd.layerId} → (${Math.round(cmd.x)}, ${Math.round(cmd.y)})`;
    case 'SET_LAYER_OPACITY':
      return `设置图层不透明度 ${Math.round(cmd.opacity * 100)}%`;
    case 'SET_LAYER_BLEND':
      return `切换图层混合模式为 ${cmd.blendMode}`;
    case 'TOGGLE_LAYER_VISIBLE':
      return `切换图层可见性 (${cmd.layerId})`;
    case 'REORDER_LAYER':
      return `重排图层 ${cmd.layerId} 至索引 ${cmd.toIndex}`;
    case 'DELETE_LAYER':
      return `删除图层 ${cmd.layerId}`;
    case 'ADD_TEXT_LAYER':
      return `添加文字图层「${cmd.text.slice(0, 18)}」`;
    case 'UPDATE_TEXT_LAYER':
      return cmd.patch.text !== undefined
        ? `更新文字内容为「${cmd.patch.text.slice(0, 18)}」`
        : `调整文字样式 (${Object.keys(cmd.patch).join(', ')})`;
    case 'RESIZE_DOCUMENT':
      return `调整画布尺寸至 ${Math.round(cmd.width)}×${Math.round(cmd.height)}`;
    case 'UPDATE_RELIGHT':
      return `更新 GPU 影棚布光参数 (${Object.keys(cmd.patch).join(', ')})`;
    case 'APPLY_RELIGHT_PRESET':
      return `应用布光预设 ${cmd.presetName}`;
    case 'UPDATE_TRIZONE':
      return `更新三区色彩锁定配置 (${Object.keys(cmd.patch).join(', ')})`;
    case 'SET_ROI_BOX':
      return cmd.roiBox
        ? `设定佩戴 ROI (${Math.round(cmd.roiBox.width)}×${Math.round(cmd.roiBox.height)}px, ${cmd.roiBox.jewelryMm}mm)`
        : '清除佩戴 ROI 选区';
    case 'SET_ADJUSTMENTS':
      return `调节画面色彩参数 (${Object.keys(cmd.patch).join(', ')})`;
    case 'SET_SPLIT_WIPE':
      return `更新 A/B 对比卷帘 (${cmd.ratio !== undefined ? `${Math.round(cmd.ratio * 100)}%` : String(cmd.enabled)})`;
    case 'TOGGLE_LOUPE':
      return '切换微距放大镜';
    case 'PROMOTE_CANDIDATE':
      return `采纳候选方案 ${cmd.candidateId} 到主画布`;
    case 'TRIGGER_AI_SCENE':
      return `触发 AI 场景渲染：${cmd.prompt.slice(0, 32)}`;
    case 'TRIGGER_AI_ROI_WEARING':
      return `触发 ROI 精准佩戴合成：${cmd.prompt.slice(0, 32)}`;
    case 'TRIGGER_LAB_COLOR_LOCK':
      return '执行 CIE Lab 三区保真与 ΔE00 校验';
  }
}
