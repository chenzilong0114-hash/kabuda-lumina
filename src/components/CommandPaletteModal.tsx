import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Cloud,
  Cpu,
  History,
  Play,
  Sparkles,
  Terminal,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { apiClient, type AgentPlanResponse } from '../services/apiClient';
import { useStudioStore } from '../store/studioStore';
import {
  summarizeStudioCommand,
  type CommandLogEntry,
  type StudioCommand,
} from '../types/commands';
import type { ToastTone } from './ToastHost';

interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
  onToast: (tone: ToastTone, title: string, detail?: string) => void;
}

const EXAMPLE_INSTRUCTIONS = [
  '切换到蒂芙尼冷调黑白卡打光，调高黑卡压暗至 75%，并开启 400% 微距放大镜',
  '把当前饰品锁切换为 18K 玫瑰金 6px 金属吸光模式，并在左上角添加「LUMINA HAUTE JOAILLERIE」标题',
  '生成黑曜石丝绒高奢微距棚拍大片并自动执行三区高低频与色度锁',
];

function isCloudAiCommand(cmd: StudioCommand): boolean {
  return cmd.type === 'TRIGGER_AI_SCENE' || cmd.type === 'TRIGGER_AI_ROI_WEARING';
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(
    d.getSeconds(),
  ).padStart(2, '0')}`;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  open,
  onClose,
  onToast,
}) => {
  const selectedAgentModel = useStudioStore((s) => s.selectedAgentModel);
  const getAgentDocumentSnapshot = useStudioStore((s) => s.getAgentDocumentSnapshot);
  const dispatchCommandBatch = useStudioStore((s) => s.dispatchCommandBatch);
  const recordSpend = useStudioStore((s) => s.recordSpend);
  const commandLog = useStudioStore((s) => s.commandLog);
  const clearCommandLog = useStudioStore((s) => s.clearCommandLog);

  const [instruction, setInstruction] = useState('');
  const [planning, setPlanning] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [plan, setPlan] = useState<AgentPlanResponse | null>(null);
  const [enabledIndices, setEnabledIndices] = useState<number[]>([]);

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  if (!open) return null;

  const handlePlan = async (customText?: string) => {
    const query = (customText ?? instruction).trim();
    if (!query || planning) return;
    if (customText) setInstruction(customText);

    setPlanning(true);
    setPlanError(null);
    try {
      const snapshot = getAgentDocumentSnapshot();
      const res = await apiClient.planAgentCommands({
        instruction: query,
        documentSnapshot: snapshot,
        model: selectedAgentModel,
      });
      setPlan(res);
      setEnabledIndices(res.commands.map((_, idx) => idx));
      recordSpend(res.costCny);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setPlanError(msg);
      onToast('error', 'Agent 指令规划失败', msg);
    } finally {
      setPlanning(false);
    }
  };

  const toggleIndex = (idx: number) => {
    setEnabledIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx].sort((a, b) => a - b),
    );
  };

  const handleExecuteQueue = () => {
    if (!plan) return;
    const cmdsToRun = plan.commands.filter((_, idx) => enabledIndices.includes(idx));
    if (cmdsToRun.length === 0) return;

    dispatchCommandBatch(cmdsToRun, 'agent');
    const localCount = cmdsToRun.filter((c) => !isCloudAiCommand(c)).length;
    const cloudCount = cmdsToRun.length - localCount;
    onToast(
      'success',
      `已派发 ${cmdsToRun.length} 条 Agent 画布指令`,
      `本地 0 成本 ${localCount} 条${cloudCount > 0 ? ` · 云端 AI ${cloudCount} 条` : ''}`,
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/72 px-4 pt-[8vh] backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="自然语言画布 Agent (Cmd+K)"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[82vh] w-full max-w-[680px] flex-col overflow-hidden rounded-lg border border-[#373c4f] bg-[#15171e] shadow-[0_30px_90px_rgba(0,0,0,0.88)]"
      >
        {/* Header & Natural Language Input */}
        <div className="border-b border-[#292d3b] bg-[#0e0f13] p-3">
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#e6c27a]" />
              <span className="text-[12px] font-semibold tracking-wide text-[#f4d89b]">
                Lumina 自然语言画布 Agent
              </span>
              <span className="rounded border border-[#292d3b] bg-[#15171e] px-1.5 py-0.5 font-mono text-[9px] text-[#a1a7b8]">
                {selectedAgentModel}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <kbd className="rounded border border-[#292d3b] bg-[#15171e] px-1.5 py-0.5 font-mono text-[9px] text-[#6c7285]">
                ESC
              </kbd>
              <button
                type="button"
                onClick={onClose}
                className="rounded p-0.5 text-[#6c7285] hover:bg-[#1c1f29] hover:text-[#eef0f6]"
                aria-label="关闭 Agent 面板"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Terminal className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6c7285]" />
              <input
                ref={inputRef}
                type="text"
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handlePlan();
                  }
                }}
                placeholder="输入自然语言精修指令，例如：「切蒂芙尼冷调打光、微调对比度 +15 并锁定 18K 金色度」..."
                className="h-9 w-full rounded border border-[#373c4f] bg-[#15171e] pl-8 pr-3 text-[12px] text-[#eef0f6] placeholder:text-[#6c7285] outline-none focus:border-[#e6c27a]"
              />
            </div>
            <button
              type="button"
              disabled={planning || !instruction.trim()}
              onClick={() => void handlePlan()}
              className="flex h-9 shrink-0 items-center gap-1.5 rounded bg-[#e6c27a] px-3.5 text-[11px] font-semibold text-[#0e0f13] hover:bg-[#f4d89b] disabled:opacity-45"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{planning ? '规划中...' : '规划指令'}</span>
            </button>
          </div>

          {/* Example Recipe Chips */}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {EXAMPLE_INSTRUCTIONS.map((ex, i) => (
              <button
                key={i}
                type="button"
                onClick={() => void handlePlan(ex)}
                className="max-w-full truncate rounded border border-[#292d3b] bg-[#15171e] px-2 py-0.5 text-[10px] text-[#a1a7b8] transition-colors hover:border-[#e6c27a]/45 hover:text-[#f4d89b]"
              >
                {ex}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Body: Planned Steps + Audit Log */}
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {planError && (
            <div className="mb-3 rounded border border-[#f87171]/40 bg-[#1c1315] px-3 py-2 text-[11px] text-[#f87171]">
              {planError}
            </div>
          )}

          {/* Planned Command Bus Steps */}
          {plan && (
            <div className="mb-4 rounded-md border border-[#e6c27a]/35 bg-[#0e0f13] p-3">
              <div className="flex items-start justify-between gap-2 border-b border-[#292d3b] pb-2">
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-medium text-[#eef0f6]">
                    {plan.assistantReply}
                  </div>
                  {plan.rationale && (
                    <div className="mt-0.5 text-[10px] text-[#a1a7b8]">{plan.rationale}</div>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1.5 font-mono text-[9px] tabular-nums text-[#a1a7b8]">
                  <span className="rounded border border-[#292d3b] bg-[#15171e] px-1.5 py-0.5 uppercase">
                    {plan.mode}
                  </span>
                  <span>¥{plan.costCny.toFixed(3)}</span>
                  <span>{plan.latencySec.toFixed(1)}s</span>
                </div>
              </div>

              {/* Command Queue Steps */}
              <div className="mt-2.5 flex flex-col gap-1.5">
                {plan.commands.length === 0 ? (
                  <div className="py-2 text-center text-[11px] text-[#6c7285]">
                    本次回复未生成画布操作指令。
                  </div>
                ) : (
                  plan.commands.map((cmd, idx) => {
                    const isCloud = isCloudAiCommand(cmd);
                    const checked = enabledIndices.includes(idx);
                    return (
                      <label
                        key={idx}
                        className={`flex cursor-pointer items-center justify-between gap-2 rounded border px-2.5 py-1.5 transition-colors ${
                          checked
                            ? 'border-[#373c4f] bg-[#15171e]'
                            : 'border-[#292d3b]/50 bg-[#0e0f13] opacity-50'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleIndex(idx)}
                            className="accent-[#e6c27a]"
                          />
                          <span className="font-mono text-[10px] tabular-nums text-[#6c7285]">
                            #{idx + 1}
                          </span>
                          <span className="truncate text-[11px] text-[#eef0f6]">
                            {summarizeStudioCommand(cmd)}
                          </span>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="hidden rounded bg-[#0e0f13] px-1.5 py-0.5 font-mono text-[9px] text-[#6c7285] sm:inline">
                            {cmd.type}
                          </span>
                          {isCloud ? (
                            <span className="flex items-center gap-1 rounded border border-[#e6c27a]/40 bg-[#e6c27a]/12 px-1.5 py-0.5 text-[9px] font-medium text-[#f4d89b]">
                              <Cloud className="h-2.5 w-2.5" />
                              云端 AI
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 rounded border border-[#34d399]/35 bg-[#34d399]/10 px-1.5 py-0.5 text-[9px] font-medium text-[#34d399]">
                              <Cpu className="h-2.5 w-2.5" />
                              本地 0 成本
                            </span>
                          )}
                        </div>
                      </label>
                    );
                  })
                )}
              </div>

              {/* Warnings */}
              {plan.warnings && plan.warnings.length > 0 && (
                <div className="mt-2 rounded border border-[#fbbf24]/30 bg-[#1a1711] px-2.5 py-1.5 text-[10px] text-[#fbbf24]">
                  {plan.warnings.join(' · ')}
                </div>
              )}

              {/* Execute Action Row */}
              {plan.commands.length > 0 && (
                <div className="mt-3 flex items-center justify-between border-t border-[#292d3b] pt-2.5">
                  <span className="text-[10px] text-[#a1a7b8]">
                    已勾选{' '}
                    <strong className="font-mono text-[#f4d89b]">{enabledIndices.length}</strong> /{' '}
                    {plan.commands.length} 步，将统一经 Command Bus 写入可撤销历史栈
                  </span>
                  <button
                    type="button"
                    disabled={enabledIndices.length === 0}
                    onClick={handleExecuteQueue}
                    className="flex items-center gap-1.5 rounded bg-gradient-to-r from-[#e6c27a] to-[#d6ab5a] px-3.5 py-1.5 text-[11px] font-semibold text-[#0e0f13] hover:from-[#f4d89b] hover:to-[#e6c27a] disabled:opacity-40"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    执行指令队列
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Recent Command Bus Audit Log */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#a1a7b8]">
                <History className="h-3.5 w-3.5 text-[#e6c27a]" />
                <span>统一指令总线审计日志 (Command Bus)</span>
                <span className="font-mono text-[10px] tabular-nums text-[#6c7285]">
                  ({commandLog.length})
                </span>
              </div>
              {commandLog.length > 0 && (
                <button
                  type="button"
                  onClick={clearCommandLog}
                  className="flex items-center gap-1 text-[10px] text-[#6c7285] hover:text-[#f87171]"
                >
                  <Trash2 className="h-3 w-3" />
                  清空日志
                </button>
              )}
            </div>

            {commandLog.length === 0 ? (
              <div className="rounded border border-dashed border-[#292d3b] py-6 text-center text-[11px] text-[#6c7285]">
                尚无指令记录。所有 UI 滑块操作、快捷键与 Agent 规划都会在此留下透明审计轨迹。
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                {commandLog.slice(0, 18).map((entry: CommandLogEntry) => {
                  const isCloud = isCloudAiCommand(entry.command);
                  return (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-2 rounded border border-[#292d3b]/80 bg-[#0e0f13]/85 px-2.5 py-1.5 text-[10px]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {entry.status === 'failed' ? (
                          <XCircle className="h-3.5 w-3.5 shrink-0 text-[#f87171]" />
                        ) : entry.status === 'queued_async' ? (
                          <Clock className="h-3.5 w-3.5 shrink-0 animate-pulse text-[#fbbf24]" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#34d399]" />
                        )}
                        <span
                          className={`shrink-0 rounded px-1 py-[1px] font-mono text-[9px] uppercase ${
                            entry.source === 'agent'
                              ? 'bg-[#e6c27a]/15 text-[#f4d89b]'
                              : 'bg-[#1c1f29] text-[#a1a7b8]'
                          }`}
                        >
                          {entry.source}
                        </span>
                        <span className="truncate text-[#eef0f6]">{entry.summary}</span>
                        {entry.error && (
                          <span className="truncate text-[#f87171]">({entry.error})</span>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5 font-mono text-[9px] tabular-nums text-[#6c7285]">
                        <span className={isCloud ? 'text-[#e6c27a]' : 'text-[#34d399]'}>
                          {isCloud ? '云端' : '0成本'}
                        </span>
                        <span>{formatTime(entry.timestamp)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
