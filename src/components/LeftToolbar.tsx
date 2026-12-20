import React from 'react';
import {
  Brush,
  Columns2,
  Hand,
  Maximize2,
  MousePointer2,
  Ruler,
  Search,
  SquareDashed,
  Sun,
  Type,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useStudioStore } from '../store/studioStore';
import type { ToolId } from '../types/document';

interface LeftToolbarProps {
  onFitToScreen: () => void;
}

interface ToolDefinition {
  id: ToolId;
  label: string;
  hint: string;
  shortcut: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const TOOL_DEFINITIONS: ToolDefinition[] = [
  {
    id: 'select',
    label: '选择移动',
    hint: '拖拽、缩放与旋转画布图层',
    shortcut: 'V',
    Icon: MousePointer2,
  },
  {
    id: 'roi',
    label: 'ROI 局部生成框',
    hint: '框选模特佩戴区域并锁定物理毫米比例',
    shortcut: 'M',
    Icon: SquareDashed,
  },
  {
    id: 'mask_brush',
    label: '三区蒙版画笔',
    hint: '精修 Zone A 锁死区 / Zone B 过渡区蒙版',
    shortcut: 'B',
    Icon: Brush,
  },
  {
    id: 'caliper',
    label: '毫米物理尺标',
    hint: '两点标定指宽/耳垂像素与毫米换算比例',
    shortcut: 'R',
    Icon: Ruler,
  },
  {
    id: 'relight',
    label: '2.5D 黑白卡打光球',
    hint: '实时拖拽 2.5D 虚拟主光源方向与高光',
    shortcut: 'L',
    Icon: Sun,
  },
  {
    id: 'text',
    label: '矢量文字排版',
    hint: '点击画布创建奢品衬线/无衬线可编辑文字',
    shortcut: 'T',
    Icon: Type,
  },
  {
    id: 'hand',
    label: '抓手平移',
    hint: '拖拽平移画布（按住 Space 临时切换）',
    shortcut: 'H / Space',
    Icon: Hand,
  },
];

export const LeftToolbar: React.FC<LeftToolbarProps> = ({ onFitToScreen }) => {
  const activeTool = useStudioStore((s) => s.activeTool);
  const setActiveTool = useStudioStore((s) => s.setActiveTool);
  const viewport = useStudioStore((s) => s.viewport);
  const resetViewport = useStudioStore((s) => s.resetViewport);
  const zoomBy = useStudioStore((s) => s.zoomBy);
  const splitWipeEnabled = useStudioStore((s) => s.document.splitWipeEnabled);
  const loupeEnabled = useStudioStore((s) => s.document.loupeEnabled);
  const dispatchCommand = useStudioStore((s) => s.dispatchCommand);

  const zoomPercent = Math.round(viewport.zoom * 100);

  return (
    <aside
      className="relative z-20 flex w-[50px] shrink-0 select-none flex-col items-center justify-between border-r border-[#292d3b] bg-[#15171e] py-2"
      aria-label="精修工具栏"
    >
      {/* Top: Primary PS Tool Stack */}
      <div className="flex w-full flex-col items-center gap-1 px-1">
        {TOOL_DEFINITIONS.map((tool) => {
          const isActive = activeTool === tool.id;
          const Icon = tool.Icon;
          return (
            <div key={tool.id} className="group relative flex w-full justify-center">
              <button
                type="button"
                onClick={() => setActiveTool(tool.id)}
                aria-label={`${tool.label} (${tool.shortcut})`}
                aria-pressed={isActive}
                className={`relative flex h-9 w-9 items-center justify-center rounded-[5px] transition-all ${
                  isActive
                    ? 'bg-[#1c1f29] text-[#f4d89b] shadow-[inset_0_0_0_1px_rgba(230,194,122,0.42)]'
                    : 'text-[#a1a7b8] hover:bg-[#1c1f29]/70 hover:text-[#eef0f6]'
                }`}
              >
                {isActive && (
                  <span className="absolute -left-1 top-1.5 bottom-1.5 w-[2px] rounded-r bg-[#e6c27a]" />
                )}
                <Icon className="h-[16px] w-[16px]" />
                <span
                  className={`pointer-events-none absolute right-0.5 bottom-0.5 font-mono text-[8px] leading-none ${
                    isActive ? 'text-[#e6c27a]' : 'text-[#6c7285]'
                  }`}
                >
                  {tool.shortcut.split(' ')[0]}
                </span>
              </button>

              {/* Precision Floating Tooltip */}
              <div className="pointer-events-none absolute left-[52px] top-1/2 z-50 hidden -translate-y-1/2 whitespace-nowrap rounded border border-[#373c4f] bg-[#0e0f13]/95 px-2.5 py-1.5 shadow-2xl backdrop-blur-md group-hover:block">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-medium text-[#eef0f6]">{tool.label}</span>
                  <kbd className="rounded border border-[#292d3b] bg-[#15171e] px-1 py-[1px] font-mono text-[9px] text-[#e6c27a]">
                    {tool.shortcut}
                  </kbd>
                </div>
                <div className="mt-0.5 text-[10px] text-[#a1a7b8]">{tool.hint}</div>
              </div>
            </div>
          );
        })}

        {/* Divider */}
        <div className="my-1.5 h-px w-6 bg-[#292d3b]" />

        {/* Inspection Toggles: Split-Wipe & 400% Magnifier Loupe */}
        <div className="group relative flex w-full justify-center">
          <button
            type="button"
            onClick={() =>
              dispatchCommand(
                { type: 'SET_SPLIT_WIPE', enabled: !splitWipeEnabled },
                'ui',
              )
            }
            aria-label="卷帘对比 (\)"
            aria-pressed={splitWipeEnabled}
            className={`relative flex h-9 w-9 items-center justify-center rounded-[5px] transition-all ${
              splitWipeEnabled
                ? 'bg-[#e6c27a]/15 text-[#f4d89b] shadow-[inset_0_0_0_1px_rgba(230,194,122,0.55)]'
                : 'text-[#a1a7b8] hover:bg-[#1c1f29]/70 hover:text-[#eef0f6]'
            }`}
          >
            <Columns2 className="h-[16px] w-[16px]" />
            {splitWipeEnabled && (
              <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[#e6c27a]" />
            )}
          </button>
          <div className="pointer-events-none absolute left-[52px] top-1/2 z-50 hidden -translate-y-1/2 whitespace-nowrap rounded border border-[#373c4f] bg-[#0e0f13]/95 px-2.5 py-1.5 shadow-2xl group-hover:block">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-[#eef0f6]">A/B 卷帘对比</span>
              <kbd className="rounded border border-[#292d3b] bg-[#15171e] px-1 font-mono text-[9px] text-[#e6c27a]">
                \
              </kbd>
            </div>
            <div className="mt-0.5 text-[10px] text-[#a1a7b8]">
              左原图 vs 右锁色成品实时推拉检验
            </div>
          </div>
        </div>

        <div className="group relative flex w-full justify-center">
          <button
            type="button"
            onClick={() => dispatchCommand({ type: 'TOGGLE_LOUPE' }, 'ui')}
            aria-label="400% 微距放大镜 (Z)"
            aria-pressed={loupeEnabled}
            className={`relative flex h-9 w-9 items-center justify-center rounded-[5px] transition-all ${
              loupeEnabled
                ? 'bg-[#e6c27a]/15 text-[#f4d89b] shadow-[inset_0_0_0_1px_rgba(230,194,122,0.55)]'
                : 'text-[#a1a7b8] hover:bg-[#1c1f29]/70 hover:text-[#eef0f6]'
            }`}
          >
            <Search className="h-[16px] w-[16px]" />
            <span className="pointer-events-none absolute right-0.5 bottom-0.5 font-mono text-[7px] leading-none text-[#e6c27a]">
              4×
            </span>
          </button>
          <div className="pointer-events-none absolute left-[52px] top-1/2 z-50 hidden -translate-y-1/2 whitespace-nowrap rounded border border-[#373c4f] bg-[#0e0f13]/95 px-2.5 py-1.5 shadow-2xl group-hover:block">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-[#eef0f6]">400% 微距放大镜</span>
              <kbd className="rounded border border-[#292d3b] bg-[#15171e] px-1 font-mono text-[9px] text-[#e6c27a]">
                Z
              </kbd>
            </div>
            <div className="mt-0.5 text-[10px] text-[#a1a7b8]">
              悬停检查镶爪、刻字、切面火彩细节
            </div>
          </div>
        </div>
      </div>

      {/* Bottom: Precision Zoom Controls */}
      <div className="flex w-full flex-col items-center gap-1 border-t border-[#292d3b] px-1 pt-2">
        <button
          type="button"
          onClick={() => zoomBy(1.2)}
          title="放大画布 (+)"
          className="flex h-6 w-9 items-center justify-center rounded text-[#a1a7b8] transition-colors hover:bg-[#1c1f29] hover:text-[#eef0f6]"
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => resetViewport()}
          title="重置 100% 原始像素视图 (⌘1)"
          className="w-full rounded py-0.5 text-center font-mono text-[10px] font-medium tabular-nums text-[#e6c27a] transition-colors hover:bg-[#1c1f29]"
        >
          {zoomPercent}%
        </button>

        <button
          type="button"
          onClick={() => zoomBy(1 / 1.2)}
          title="缩小画布 (-)"
          className="flex h-6 w-9 items-center justify-center rounded text-[#a1a7b8] transition-colors hover:bg-[#1c1f29] hover:text-[#eef0f6]"
        >
          <ZoomOut className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onFitToScreen}
          title="适应画布窗口 (⌘0)"
          className="mt-0.5 flex h-7 w-9 flex-col items-center justify-center rounded border border-[#292d3b] bg-[#0e0f13] text-[#a1a7b8] transition-colors hover:border-[#373c4f] hover:text-[#eef0f6]"
        >
          <Maximize2 className="h-3 w-3" />
          <span className="mt-0.5 text-[8px] leading-none">适应</span>
        </button>
      </div>
    </aside>
  );
};
