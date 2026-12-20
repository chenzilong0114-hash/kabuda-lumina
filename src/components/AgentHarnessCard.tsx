import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Brain,
  CheckCircle2,
  Circle,
  Crown,
  LayoutGrid,
  Loader2,
  PauseCircle,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Square,
  Upload,
  Wallet,
  XCircle,
  Code2,
} from 'lucide-react';
import type { HarnessRunView } from '../types/document';

interface AgentHarnessCardProps {
  run: HarnessRunView;
  onCancel: (runId: string) => void;
  onResume: (
    runId: string,
    payload: { userReply?: string; uploadedFiles?: File[]; addBudgetCny?: number },
  ) => Promise<void>;
  onOpenViewMode: (mode: 'flow_waterfall' | 'suite_grid' | 'detail_html') => void;
  onOpenMemoryModal: () => void;
  onSendPreviewToCanvas?: (url: string, title: string) => void;
}

const STATUS_BADGE: Record<
  HarnessRunView['status'],
  { label: string; cls: string; spinning?: boolean }
> = {
  planning: {
    label: '规划闭环中',
    cls: 'bg-[#eff6ff] text-[#1d4ed8] border-[#bfdbfe]',
    spinning: true,
  },
  running: {
    label: '自主执行中',
    cls: 'bg-[#eff6ff] text-[#1d4ed8] border-[#bfdbfe]',
    spinning: true,
  },
  verifying: {
    label: '视觉质检验收中',
    cls: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    spinning: true,
  },
  repairing: {
    label: '不达标·自动重绘修复',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
    spinning: true,
  },
  paused_for_user: {
    label: '等待你的确认',
    cls: 'bg-amber-50 text-amber-800 border-amber-300',
  },
  completed: {
    label: '已验收交付',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  failed: {
    label: '执行异常',
    cls: 'bg-red-50 text-red-700 border-red-200',
  },
  cancelled: {
    label: '已手动停止',
    cls: 'bg-[#f3f5f8] text-[#52525b] border-[#e5e7eb]',
  },
};

export const AgentHarnessCard: React.FC<AgentHarnessCardProps> = ({
  run,
  onCancel,
  onResume,
  onOpenViewMode,
  onOpenMemoryModal,
  onSendPreviewToCanvas,
}) => {
  const [elapsedSec, setElapsedSec] = useState(0);
  const [replyText, setReplyText] = useState('');
  const [resuming, setResuming] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isActive =
    run.status === 'planning' ||
    run.status === 'running' ||
    run.status === 'verifying' ||
    run.status === 'repairing';

  useEffect(() => {
    if (!isActive) {
      const end = run.finishedAt ?? run.updatedAt;
      setElapsedSec(Math.max(0, Number(((end - run.createdAt) / 1000).toFixed(1))));
      return;
    }
    const tick = () => {
      setElapsedSec(Math.max(0, Number(((Date.now() - run.createdAt) / 1000).toFixed(1))));
    };
    tick();
    const timer = window.setInterval(tick, 300);
    return () => window.clearInterval(timer);
  }, [isActive, run.createdAt, run.finishedAt, run.updatedAt]);

  const badge = STATUS_BADGE[run.status];
  const budgetPct = Math.min(100, Math.round((run.spentCny / Math.max(0.01, run.maxBudgetCny)) * 100));

  const handleResumeWith = async (payload: {
    userReply?: string;
    uploadedFiles?: File[];
    addBudgetCny?: number;
  }) => {
    setResuming(true);
    try {
      await onResume(run.id, payload);
      setReplyText('');
    } finally {
      setResuming(false);
    }
  };

  return (
    <div className="w-full overflow-hidden rounded-2xl border border-[#dbeafe] bg-white shadow-[0_8px_28px_-12px_rgba(37,99,235,0.16)]">
      {/* Header */}
      <div className="border-b border-[#e5e7eb] bg-[#f8f9fb] px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] font-semibold ${badge.cls}`}
            >
              {badge.spinning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : run.status === 'completed' ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : run.status === 'paused_for_user' ? (
                <PauseCircle className="h-3.5 w-3.5" />
              ) : run.status === 'failed' ? (
                <XCircle className="h-3.5 w-3.5" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>{badge.label}</span>
            </span>
            <span className="font-mono text-[12px] text-[#64748b]">{elapsedSec.toFixed(1)}s</span>
          </div>

          {isActive && (
            <button
              type="button"
              onClick={() => onCancel(run.id)}
              className="inline-flex h-7 items-center gap-1 rounded-full border border-red-200 bg-white px-2.5 text-[12px] font-semibold text-red-600 hover:bg-red-50"
            >
              <Square className="h-3 w-3 fill-current" />
              <span>停止</span>
            </button>
          )}
        </div>

        <div className="mt-2 text-[13.5px] font-semibold text-[#18181b]">
          {run.activeLabelZh || run.goal}
        </div>

        {/* Memory & Budget Telemetry Bar */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenMemoryModal}
              className="inline-flex items-center gap-1 rounded-full border border-[#e5e7eb] bg-white px-2.5 py-0.5 font-medium text-[#27272a] hover:border-[#2563eb]"
            >
              <Brain className="h-3.5 w-3.5 text-[#2563eb]" />
              <span>已载入 {run.recalledMemoryCount ?? 0} 条店铺记忆</span>
            </button>
            {(run.newlyLearnedMemories?.length ?? 0) > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700">
                +{run.newlyLearnedMemories!.length} 新沉淀
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 font-mono text-[#52525b]">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-[#10b981]" />
              ≥{run.qualityThreshold}分
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-[#18181b]">
              <Wallet className="h-3.5 w-3.5 text-[#2563eb]" />
              ¥{run.spentCny.toFixed(2)} / ¥{run.maxBudgetCny.toFixed(2)}
            </span>
          </div>
        </div>

        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#e5e7eb]">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              budgetPct >= 90 ? 'bg-amber-500' : 'bg-[#2563eb]'
            }`}
            style={{ width: `${Math.max(4, budgetPct)}%` }}
          />
        </div>
      </div>

      {/* Step-by-Step Autonomous Execution Timeline */}
      <div className="space-y-2.5 p-3.5">
        {run.steps.length === 0 ? (
          <div className="flex items-center gap-2 rounded-xl bg-[#f8f9fb] px-3 py-2.5 text-[13px] text-[#52525b]">
            <Loader2 className="h-4 w-4 animate-spin text-[#2563eb]" />
            <span>正在结合本机电商记忆拆解多步执行计划...</span>
          </div>
        ) : (
          run.steps.map((step) => {
            const isStepBusy =
              step.status === 'running' || step.status === 'verifying' || step.status === 'retrying';
            return (
              <div
                key={step.id}
                className={`rounded-xl border px-3 py-2.5 transition-colors ${
                  isStepBusy
                    ? 'border-[#93c5fd] bg-[#eff6ff]/65'
                    : step.status === 'waiting_user'
                      ? 'border-amber-300 bg-amber-50/60'
                      : step.status === 'failed'
                        ? 'border-red-200 bg-red-50/50'
                        : step.status === 'done'
                          ? 'border-[#e5e7eb] bg-[#f8f9fb]/70'
                          : 'border-[#f1f5f9] bg-white opacity-70'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2">
                    <div className="mt-0.5 shrink-0">
                      {step.status === 'done' ? (
                        <CheckCircle2 className="h-4 w-4 text-[#10b981]" />
                      ) : step.status === 'retrying' ? (
                        <RefreshCw className="h-4 w-4 animate-spin text-amber-600" />
                      ) : isStepBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin text-[#2563eb]" />
                      ) : step.status === 'waiting_user' ? (
                        <PauseCircle className="h-4 w-4 text-amber-600" />
                      ) : step.status === 'failed' ? (
                        <AlertCircle className="h-4 w-4 text-red-600" />
                      ) : (
                        <Circle className="h-4 w-4 text-[#cbd5e1]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[13.5px] font-semibold text-[#18181b]">
                          {step.index + 1}. {step.titleZh}
                        </span>
                        {step.attempt > 1 && (
                          <span className="rounded-full bg-amber-100 px-2 py-0 text-[11.5px] font-semibold text-amber-800">
                            第 {step.attempt} 轮自动修复
                          </span>
                        )}
                        {typeof step.score === 'number' && (
                          <span
                            className={`rounded-full px-2 py-0 font-mono text-[11.5px] font-bold ${
                              step.score >= run.qualityThreshold
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {step.score}分
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[12.5px] leading-snug text-[#52525b]">
                        {step.observationZh || step.rationaleZh}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 text-right font-mono text-[11.5px] text-[#71717a]">
                    {step.latencySec !== undefined && <div>{step.latencySec}s</div>}
                    {step.costCny > 0 && <div className="text-[#2563eb]">¥{step.costCny.toFixed(2)}</div>}
                  </div>
                </div>

                {/* Inline Artifact Thumbnails */}
                {step.previews && step.previews.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-2 pl-6">
                    {step.previews.map((p, i) => (
                      <button
                        key={`${p.assetId ?? i}`}
                        type="button"
                        onClick={() => onSendPreviewToCanvas?.(p.url, p.label)}
                        title={`${p.label}${p.score ? ` · ${p.score}分` : ''}（点击送入精修画布）`}
                        className={`group relative h-16 w-16 overflow-hidden rounded-xl border bg-[#f1f5f9] ${
                          p.isWinner ? 'border-2 border-[#2563eb] ring-2 ring-[#2563eb]/20' : 'border-[#e5e7eb]'
                        }`}
                      >
                        <img
                          src={p.url}
                          alt={p.label}
                          className="h-full w-full object-cover transition-transform group-hover:scale-105"
                        />
                        {p.isWinner && (
                          <span className="absolute left-1 top-1 flex items-center gap-0.5 rounded-full bg-[#2563eb] px-1.5 py-0.5 text-[10px] font-bold text-white shadow-xs">
                            <Crown className="h-2.5 w-2.5" />
                            优选
                          </span>
                        )}
                        {typeof p.score === 'number' && !p.isWinner && (
                          <span className="absolute bottom-1 right-1 rounded bg-black/65 px-1 text-[10px] font-mono font-semibold text-white">
                            {p.score}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}

        {/* Human-in-the-Loop Pause & Resume Controls */}
        {run.status === 'paused_for_user' && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50/80 p-3.5">
            <div className="text-[13.5px] font-bold text-amber-900">
              断点暂停 · 需要你的配合即可自动跑完剩余步骤
            </div>
            <p className="mt-1 text-[13px] leading-relaxed text-amber-800">
              {run.pauseReasonZh}
            </p>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,.heic,.heif"
              className="hidden"
              onChange={(e) => {
                const files = e.target.files ? Array.from(e.target.files) : [];
                if (files.length > 0) {
                  void handleResumeWith({ uploadedFiles: files });
                }
                e.target.value = '';
              }}
            />

            <div className="mt-3 space-y-2">
              {run.pauseActionKind === 'upload_product' && (
                <button
                  type="button"
                  disabled={resuming}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-full bg-[#18181b] text-[13.5px] font-semibold text-white hover:bg-[#2563eb] disabled:opacity-50"
                >
                  {resuming ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4 text-[#60a5fa]" />
                  )}
                  <span>上传 1~6 张商品实拍图并从断点续跑</span>
                </button>
              )}

              {run.pauseActionKind === 'approve_budget' && (
                <div className="flex flex-wrap gap-2">
                  {[3, 8].map((extra) => (
                    <button
                      key={extra}
                      type="button"
                      disabled={resuming}
                      onClick={() => void handleResumeWith({ addBudgetCny: extra })}
                      className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full bg-[#18181b] px-4 text-[13px] font-semibold text-white hover:bg-[#2563eb] disabled:opacity-50"
                    >
                      <Play className="h-3.5 w-3.5 text-[#60a5fa]" />
                      <span>追加 +¥{extra} 预算并继续</span>
                    </button>
                  ))}
                </div>
              )}

              {run.pauseActionKind !== 'approve_budget' && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="或输入补充要求（如尺寸/风格偏好）..."
                    className="h-9 min-w-0 flex-1 rounded-full border border-amber-300 bg-white px-3.5 text-[13px] text-[#18181b] outline-none focus:border-[#2563eb]"
                  />
                  <button
                    type="button"
                    disabled={resuming || !replyText.trim()}
                    onClick={() => void handleResumeWith({ userReply: replyText.trim() })}
                    className="h-9 shrink-0 rounded-full bg-[#2563eb] px-4 text-[13px] font-semibold text-white hover:bg-[#1d4ed8] disabled:opacity-45"
                  >
                    继续跑完
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Final Completed Delivery Summary */}
        {run.status === 'completed' && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
            <p className="text-[13px] font-medium leading-relaxed text-emerald-900">
              {run.finalSummaryZh}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {(run.flowAssetIds?.length ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => onOpenViewMode('flow_waterfall')}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[12.5px] font-semibold text-[#18181b] ring-1 ring-emerald-200 hover:ring-[#2563eb]"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#2563eb]" />
                  <span>查看瀑布流</span>
                </button>
              )}
              {(run.suiteCount ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => onOpenViewMode('suite_grid')}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[12.5px] font-semibold text-[#18181b] ring-1 ring-emerald-200 hover:ring-[#2563eb]"
                >
                  <LayoutGrid className="h-3.5 w-3.5 text-[#2563eb]" />
                  <span>查看主图套图 ({run.suiteCount})</span>
                </button>
              )}
              {run.hasDetailPage && (
                <button
                  type="button"
                  onClick={() => onOpenViewMode('detail_html')}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#18181b] px-3 text-[12.5px] font-semibold text-white hover:bg-[#2563eb]"
                >
                  <Code2 className="h-3.5 w-3.5 text-[#60a5fa]" />
                  <span>查看 6 屏详情页</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
