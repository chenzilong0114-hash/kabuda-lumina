import React from 'react';
import {
  CheckCircle2,
  CloudDownload,
  ExternalLink,
  Loader2,
  RefreshCw,
  RotateCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { OtaUpdaterStatus } from '../services/apiClient';

interface UpdateModalProps {
  open: boolean;
  onClose: () => void;
  status: OtaUpdaterStatus | null;
  checking: boolean;
  applying: boolean;
  onCheckNow: () => Promise<void>;
  onApplyUpdate: () => Promise<void>;
  onRestartNow: () => Promise<void>;
  onToggleAutoUpdate: (enabled: boolean) => Promise<void>;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  open,
  onClose,
  status,
  checking,
  applying,
  onCheckNow,
  onApplyUpdate,
  onRestartNow,
  onToggleAutoUpdate,
}) => {
  if (!open) return null;

  const remote = status?.remoteManifest ?? null;
  const isBusy = checking || applying || Boolean(status?.checking) || Boolean(status?.downloading);
  const progress = status?.downloadProgress ?? 0;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[520px] overflow-hidden rounded-3xl border border-[#e5e7eb] bg-white shadow-[0_24px_80px_rgba(15,23,42,0.18)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#e5e7eb] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#18181b] text-white">
              <CloudDownload className="h-4.5 w-4.5 text-[#60a5fa]" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-[#18181b]">
                远程热更新与自动更新
              </h2>
              <p className="text-[12.5px] text-[#71717a]">
                修复与新功能直连 Kabuda 云端秒级推送，无需卸载重装
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="关闭"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#64748b] hover:bg-[#f3f5f8] hover:text-[#18181b]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-6">
          {/* Current Version Card */}
          <div className="flex items-center justify-between rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] px-4 py-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[14px] font-semibold text-[#18181b]">
                  当前版本 v{status?.currentVersion ?? '1.3.0'}
                </span>
                <span className="rounded-full bg-white px-2 py-0.5 font-mono text-[11px] text-[#52525b] ring-1 ring-[#e5e7eb]">
                  Build {status?.currentBuild ?? '—'}
                </span>
                {status?.runningFromOta && (
                  <span className="rounded-full bg-[#eff6ff] px-2 py-0.5 text-[11px] font-semibold text-[#1d4ed8]">
                    热更新内核
                  </span>
                )}
              </div>
              <div className="mt-1 text-[12px] text-[#71717a]">
                {status?.lastCheckedAt
                  ? `上次检查：${new Date(status.lastCheckedAt).toLocaleString('zh-CN')}`
                  : '点击下方按钮检查云端最新版本'}
              </div>
            </div>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => void onCheckNow()}
              className="flex h-8.5 items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-white px-3.5 text-[12.5px] font-semibold text-[#18181b] hover:border-[#18181b] disabled:opacity-45"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
              <span>{checking ? '检查中...' : '检查更新'}</span>
            </button>
          </div>

          {/* Live Status Banner */}
          {status?.readyToRestart ? (
            <div className="rounded-2xl border border-[#bbf7d0] bg-[#f0fdf4] p-4">
              <div className="flex items-center gap-2 text-[14px] font-semibold text-[#166534]">
                <CheckCircle2 className="h-4.5 w-4.5 text-[#16a34a]" />
                <span>
                  新版本 v{status.pendingVersion}（Build {status.pendingBuild}）已校验并就绪
                </span>
              </div>
              <p className="mt-1 text-[12.5px] text-[#15803d]">
                已通过 SHA-256 完整性校验，点击下方按钮重启即可无缝切换，失败也会自动安全回滚。
              </p>
              <button
                type="button"
                onClick={() => void onRestartNow()}
                className="mt-3 flex h-9.5 w-full items-center justify-center gap-1.5 rounded-xl bg-[#16a34a] text-[13px] font-semibold text-white hover:bg-[#15803d]"
              >
                <RotateCw className="h-4 w-4" />
                <span>立即重启应用生效</span>
              </button>
            </div>
          ) : status?.updateAvailable && remote ? (
            <div className="rounded-2xl border border-[#bfdbfe] bg-[#eff6ff]/70 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[14px] font-semibold text-[#1d4ed8]">
                  <Sparkles className="h-4 w-4" />
                  <span>发现新版本 v{remote.version}</span>
                </div>
                <span className="font-mono text-[11.5px] text-[#3b82f6]">
                  Build {remote.build} · {formatBytes(remote.bundleSizeBytes)}
                </span>
              </div>

              {remote.notesZh?.length > 0 && (
                <ul className="mt-2.5 space-y-1.5 text-[12.5px] leading-relaxed text-[#27272a]">
                  {remote.notesZh.map((note, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#2563eb]" />
                      <span>{note}</span>
                    </li>
                  ))}
                </ul>
              )}

              {(applying || status.downloading) && (
                <div className="mt-3 space-y-1">
                  <div className="flex items-center justify-between text-[12px] font-medium text-[#1d4ed8]">
                    <span>正在下载并校验热更新包...</span>
                    <span className="font-mono">{progress}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#dbeafe]">
                    <div
                      className="h-full rounded-full bg-[#2563eb] transition-all duration-300"
                      style={{ width: `${Math.max(8, progress)}%` }}
                    />
                  </div>
                </div>
              )}

              {status.needsFullInstaller ? (
                <a
                  href={remote.macDmgUrl || 'https://39.96.211.22'}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 flex h-9.5 w-full items-center justify-center gap-1.5 rounded-xl bg-[#18181b] text-[13px] font-semibold text-white hover:bg-[#27272a]"
                >
                  <ExternalLink className="h-4 w-4" />
                  <span>下载新版客户端安装包（含底层升级）</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void onApplyUpdate()}
                  className="mt-3 flex h-9.5 w-full items-center justify-center gap-1.5 rounded-xl bg-[#2563eb] text-[13px] font-semibold text-white shadow-xs hover:bg-[#1d4ed8] disabled:opacity-50"
                >
                  {applying || status.downloading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>正在热更新 ({progress}%)...</span>
                    </>
                  ) : (
                    <>
                      <CloudDownload className="h-4 w-4" />
                      <span>立即一键热更新（约 2 秒）</span>
                    </>
                  )}
                </button>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-2xl border border-[#e5e7eb] bg-white px-4 py-3.5">
              <ShieldCheck className="h-5 w-5 shrink-0 text-[#10b981]" />
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-semibold text-[#18181b]">
                  {status?.lastError ? '暂时无法连接更新服务器' : '当前已是最新版本'}
                </div>
                <div className="mt-0.5 text-[12px] text-[#71717a]">
                  {status?.lastError
                    ? status.lastError
                    : '所有核心功能与 AI 引擎均为最新状态'}
                </div>
              </div>
            </div>
          )}

          {/* Auto-Update Toggle */}
          <div className="flex items-center justify-between rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] px-4 py-3">
            <div>
              <div className="text-[13.5px] font-semibold text-[#18181b]">
                自动静默更新（推荐开启）
              </div>
              <div className="mt-0.5 text-[12px] text-[#71717a]">
                每次打开软件及后台自动检测 Bug 修复，安全校验后一键重启即可生效
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={status?.autoUpdateEnabled !== false}
              onClick={() => void onToggleAutoUpdate(!(status?.autoUpdateEnabled !== false))}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                status?.autoUpdateEnabled !== false ? 'bg-[#2563eb]' : 'bg-[#d4d4d8]'
              }`}
            >
              <span
                className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow-xs transition-transform ${
                  status?.autoUpdateEnabled !== false ? 'translate-x-5.5' : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
