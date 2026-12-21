import React, { useRef, useState, useSyncExternalStore } from 'react';
import {
  Brain,
  ChevronDown,
  CloudDownload,
  Dna,
  Download,
  FileImage,
  FolderArchive,
  FolderOpen,
  Globe,
  LayoutGrid,
  LogIn,
  MessageSquareText,
  Pencil,
  Plug,
  Plus,
  Redo2,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Undo2,
} from 'lucide-react';
import type { KabudaAuthSessionView, OtaUpdaterStatus } from '../services/apiClient';
import { studioHistory, useStudioStore } from '../store/studioStore';
import type { BrandDnaProfile } from '../types/document';
import { KabudaBrandMark } from './KabudaBrandMark';

interface TopBarProps {
  onUploadNewProductFiles: (files: File[]) => void;
  onCreateNewProject: () => void;
  onOpenProjectsModal: (tab: 'projects' | 'assets') => void;
  projectsCount: number;
  assetsCount: number;
  flowAssetsCount?: number;
  activeBrandDna: BrandDnaProfile | null;
  onOpenBrandDnaModal: () => void;
  onEditActiveBrandDna?: () => void;
  onOpenBuiltinBrowser: () => void;
  builtinBrowserBusy?: boolean;
  mcpOnline?: boolean;
  onOpenMcpModal: () => void;
  memoryCount?: number;
  onOpenMemoryModal: () => void;
  hasDetailPage?: boolean;
  detailStreaming?: boolean;
  onOpenDetailTab?: () => void;
  onExportCurrentPng: () => void;
  onExportAllSuitePngs: (cleanNoText?: boolean) => void;
  onRunAllConsistencyChecks: () => void;
  onRefreshGateway: () => void;
  authSession: KabudaAuthSessionView | null;
  onOpenAccountModal: () => void;
  updaterStatus?: OtaUpdaterStatus | null;
  onOpenUpdateModal?: () => void;
}

function useTemporalCounts(): { undoCount: number; redoCount: number } {
  const undoCount = useSyncExternalStore(
    useStudioStore.temporal.subscribe,
    () => useStudioStore.temporal.getState().pastStates.length,
    () => 0,
  );
  const redoCount = useSyncExternalStore(
    useStudioStore.temporal.subscribe,
    () => useStudioStore.temporal.getState().futureStates.length,
    () => 0,
  );
  return { undoCount, redoCount };
}

export const TopBar: React.FC<TopBarProps> = ({
  onUploadNewProductFiles,
  onCreateNewProject,
  onOpenProjectsModal,
  projectsCount,
  assetsCount,
  flowAssetsCount = 0,
  activeBrandDna,
  onOpenBrandDnaModal,
  onEditActiveBrandDna,
  onOpenBuiltinBrowser,
  builtinBrowserBusy,
  mcpOnline = true,
  onOpenMcpModal,
  memoryCount = 0,
  onOpenMemoryModal,
  hasDetailPage,
  detailStreaming,
  onExportCurrentPng,
  onExportAllSuitePngs,
  onRunAllConsistencyChecks,
  onRefreshGateway,
  authSession,
  onOpenAccountModal,
  updaterStatus,
  onOpenUpdateModal,
}) => {
  const canvaViewMode = useStudioStore((s) => s.canvaViewMode);
  const setCanvaViewMode = useStudioStore((s) => s.setCanvaViewMode);
  const agentChatOpen = useStudioStore((s) => s.agentChatOpen);
  const setAgentChatOpen = useStudioStore((s) => s.setAgentChatOpen);
  const suitePages = useStudioStore((s) => s.suitePages);
  const kabudaBalance = useStudioStore((s) => s.kabudaBalance);
  const isProcessing = useStudioStore((s) => s.isProcessing);

  const { undoCount, redoCount } = useTemporalCounts();
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isLiveGateway = kabudaBalance.configured && kabudaBalance.mode === 'live';
  const totalAssets = assetsCount + flowAssetsCount;

  return (
    <header className="relative z-30 flex h-16 shrink-0 select-none items-center justify-between gap-4 border-b border-[#e5e7eb] bg-white/94 px-5 backdrop-blur-md">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,.heic,.heif"
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length) onUploadNewProductFiles(files);
          e.target.value = '';
        }}
      />

      {/* Left: Unified Brand + Consolidated Assets/Projects + Compact Workspace Menu */}
      <div className="flex shrink-0 items-center gap-2.5 whitespace-nowrap">
        <button
          type="button"
          onClick={() => setCanvaViewMode('flow_waterfall')}
          title="Kabuda AI · Lumina 视觉工坊"
          className="group flex shrink-0 items-center gap-2.5 rounded-xl pr-1 text-left transition-opacity hover:opacity-90"
        >
          <KabudaBrandMark size={34} />
          <div className="flex items-center gap-2">
            <span className="text-[16px] font-bold tracking-tight text-[#18181b]">
              Kabuda AI
            </span>
            <span className="rounded-full border border-[#dbeafe] bg-[#eff6ff] px-2.5 py-0.5 text-[12px] font-semibold text-[#2563eb]">
              Lumina
            </span>
          </div>
        </button>

        <div className="hidden h-5 w-px bg-[#e5e7eb] md:block" />

        {/* Consolidated Studio Menu: Memory, Brand DNA, Built-in Browser, New Project */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setToolsMenuOpen((v) => !v)}
            className={`flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] font-medium transition-colors ${
              activeBrandDna || builtinBrowserBusy
                ? 'border-[#bfdbfe] bg-[#eff6ff] text-[#1d4ed8]'
                : 'border-[#e5e7eb] bg-[#f8f9fb] text-[#27272a] hover:border-[#2563eb]/45 hover:bg-white'
            }`}
          >
            <span className="relative flex h-4 w-4 items-center justify-center">
              <SlidersHorizontal className="h-4 w-4 text-[#2563eb]" />
              {builtinBrowserBusy && (
                <span className="absolute -right-0.5 -top-0.5 h-2 w-2 animate-ping rounded-full bg-[#10b981]" />
              )}
            </span>
            <span className="max-w-[96px] truncate">
              {activeBrandDna ? activeBrandDna.brandName : '工作台'}
            </span>
            <ChevronDown className="h-3.5 w-3.5 opacity-70" />
          </button>

          {toolsMenuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setToolsMenuOpen(false)} />
              <div className="absolute left-0 top-11 z-50 w-72 overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white p-1.5 shadow-[0_18px_48px_rgba(15,23,42,0.14)]">
                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    onOpenMemoryModal();
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-[13.5px] text-[#18181b] hover:bg-[#f3f5f8]"
                >
                  <div className="flex items-center gap-3">
                    <Brain className="h-4 w-4 shrink-0 text-[#2563eb]" />
                    <div>
                      <div className="font-semibold">美工灵魂 SOUL.md 与记忆</div>
                      <div className="text-[12px] text-[#71717a]">4A 电商美工宪法、视觉红线与档案</div>
                    </div>
                  </div>
                  <span className="rounded-full bg-[#eff6ff] px-2 py-0.5 font-mono text-[12px] font-semibold text-[#2563eb]">
                    {memoryCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    onOpenBrandDnaModal();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[13.5px] text-[#18181b] hover:bg-[#f3f5f8]"
                >
                  <Dna className="h-4 w-4 shrink-0 text-[#2563eb]" />
                  <div className="min-w-0">
                    <div className="font-semibold">品牌 DNA 视觉基因库</div>
                    <div className="truncate text-[12px] text-[#71717a]">
                      {activeBrandDna ? `当前锁定：${activeBrandDna.brandName}` : '切换或提取品牌 KV 规范'}
                    </div>
                  </div>
                </button>

                {onEditActiveBrandDna && (
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      onEditActiveBrandDna();
                    }}
                    className="flex w-full items-center gap-3 rounded-xl bg-[#eff6ff]/70 px-3.5 py-2 text-left text-[13px] text-[#1d4ed8] hover:bg-[#dbeafe]"
                  >
                    <Pencil className="h-3.5 w-3.5 shrink-0 text-[#2563eb]" />
                    <div className="min-w-0">
                      <div className="font-semibold">编辑当前品牌 DNA 参数</div>
                      <div className="truncate text-[11.5px] text-[#3b82f6]">
                        上传品牌 Logo · 固定模特 · 包装盒 · 专属规则
                      </div>
                    </div>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    onOpenBuiltinBrowser();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[13.5px] text-[#18181b] hover:bg-[#f3f5f8]"
                >
                  <Globe className="h-4 w-4 shrink-0 text-[#2563eb]" />
                  <div>
                    <div className="font-semibold">内置浏览器</div>
                    <div className="text-[12px] text-[#71717a]">逛淘宝/品牌页一键提取 DNA</div>
                  </div>
                </button>

                <div className="my-1 h-px bg-[#f1f5f9]" />

                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => {
                    setToolsMenuOpen(false);
                    onCreateNewProject();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[13.5px] text-[#18181b] hover:bg-[#f3f5f8] disabled:opacity-45"
                >
                  <Plus className="h-4 w-4 shrink-0 text-[#52525b]" />
                  <span>新建空白电商项目</span>
                </button>

                {onOpenUpdateModal && (
                  <>
                    <div className="my-1 h-px bg-[#f1f5f9]" />
                    <button
                      type="button"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        onOpenUpdateModal();
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-[13.5px] text-[#18181b] hover:bg-[#f3f5f8]"
                    >
                      <div className="flex items-center gap-3">
                        <CloudDownload className="h-4 w-4 shrink-0 text-[#2563eb]" />
                        <div>
                          <div className="font-semibold">检查远程更新</div>
                          <div className="text-[12px] text-[#71717a]">
                            v{updaterStatus?.currentVersion ?? '1.3.0'} ·{' '}
                            {updaterStatus?.readyToRestart
                              ? '新版本已就绪，点此重启'
                              : updaterStatus?.updateAvailable
                                ? `有新版本 v${updaterStatus.remoteManifest?.version}`
                                : updaterStatus?.autoUpdateEnabled !== false
                                  ? '已开启自动热更新'
                                  : '手动检查更新'}
                          </div>
                        </div>
                      </div>
                      {(updaterStatus?.readyToRestart || updaterStatus?.updateAvailable) && (
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#10b981]" />
                      )}
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Center: Clean 3-Page Top Navigation (Flow | E-Commerce Studio | Projects & Assets) */}
      <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
        <div
          className="flex items-center rounded-full border border-[#e5e7eb] bg-[#f3f5f8] p-1"
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={canvaViewMode === 'flow_waterfall'}
            onClick={() => setCanvaViewMode('flow_waterfall')}
            className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[13.5px] font-semibold transition-all ${
              canvaViewMode === 'flow_waterfall'
                ? 'bg-white text-[#18181b] shadow-xs'
                : 'text-[#52525b] hover:text-[#18181b]'
            }`}
          >
            <Sparkles
              className={`h-4 w-4 shrink-0 ${
                canvaViewMode === 'flow_waterfall' ? 'text-[#2563eb]' : 'text-[#71717a]'
              }`}
            />
            <span>灵感瀑布流</span>
          </button>

          {(() => {
            const inEcommerceStudio =
              canvaViewMode === 'suite_grid' ||
              canvaViewMode === 'single' ||
              canvaViewMode === 'detail_html';
            return (
              <button
                type="button"
                role="tab"
                aria-selected={inEcommerceStudio}
                onClick={() => setCanvaViewMode('suite_grid')}
                className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[13.5px] font-semibold transition-all ${
                  inEcommerceStudio
                    ? 'bg-white text-[#18181b] shadow-xs'
                    : 'text-[#52525b] hover:text-[#18181b]'
                }`}
              >
                <LayoutGrid
                  className={`h-4 w-4 shrink-0 ${
                    inEcommerceStudio ? 'text-[#2563eb]' : 'text-[#71717a]'
                  }`}
                />
                <span>电商工坊{suitePages.length > 0 ? ` (${suitePages.length})` : ''}</span>
                {detailStreaming ? (
                  <span className="h-2 w-2 animate-ping rounded-full bg-[#34d399]" />
                ) : hasDetailPage && inEcommerceStudio ? (
                  <span
                    title="当前商品已配套 6 屏详情页"
                    className="h-2 w-2 rounded-full bg-[#10b981]"
                  />
                ) : null}
              </button>
            );
          })()}

          <button
            type="button"
            role="tab"
            aria-selected={canvaViewMode === 'projects_assets'}
            onClick={() => onOpenProjectsModal(projectsCount > 0 ? 'projects' : 'assets')}
            className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[13.5px] font-semibold transition-all ${
              canvaViewMode === 'projects_assets'
                ? 'bg-white text-[#18181b] shadow-xs'
                : 'text-[#52525b] hover:text-[#18181b]'
            }`}
          >
            <FolderOpen
              className={`h-4 w-4 shrink-0 ${
                canvaViewMode === 'projects_assets' ? 'text-[#2563eb]' : 'text-[#71717a]'
              }`}
            />
            <span>项目与资产</span>
            {projectsCount + totalAssets > 0 && (
              <span
                className={`rounded-full px-1.5 py-0 font-mono text-[11.5px] ${
                  canvaViewMode === 'projects_assets'
                    ? 'bg-[#eff6ff] text-[#1d4ed8]'
                    : 'bg-white/80 text-[#64748b]'
                }`}
              >
                {projectsCount > 0 ? projectsCount : totalAssets}
              </span>
            )}
          </button>
        </div>

        {canvaViewMode === 'single' && suitePages.length > 0 && (
          <div className="hidden items-center rounded-full border border-[#e5e7eb] bg-white xl:flex">
            <button
              type="button"
              disabled={undoCount === 0}
              onClick={() => studioHistory.undo()}
              title="撤销 (⌘Z)"
              className="flex h-9 w-9 items-center justify-center text-[#52525b] hover:text-[#18181b] disabled:opacity-30"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <div className="h-4 w-px bg-[#e5e7eb]" />
            <button
              type="button"
              disabled={redoCount === 0}
              onClick={() => studioHistory.redo()}
              title="重做 (⇧⌘Z)"
              className="flex h-9 w-9 items-center justify-center text-[#52525b] hover:text-[#18181b] disabled:opacity-30"
            >
              <Redo2 className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Right: MCP + Clean Balance Pill + Optional Export + Assistant */}
      <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
        {suitePages.length > 0 && canvaViewMode === 'suite_grid' && (
          <button
            type="button"
            disabled={isProcessing}
            onClick={onRunAllConsistencyChecks}
            className="hidden h-9 items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[13px] font-medium text-[#27272a] hover:border-[#10b981] hover:text-[#059669] disabled:opacity-40 2xl:flex"
          >
            <ShieldCheck className="h-4 w-4 text-[#10b981]" />
            <span>核验</span>
          </button>
        )}

        {(updaterStatus?.readyToRestart || updaterStatus?.updateAvailable) && onOpenUpdateModal && (
          <button
            type="button"
            onClick={onOpenUpdateModal}
            title="点击查看远程热更新详情"
            className={`flex h-9 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-semibold transition-all ${
              updaterStatus.readyToRestart
                ? 'border-[#bbf7d0] bg-[#f0fdf4] text-[#15803d] hover:border-[#16a34a]'
                : 'border-[#bfdbfe] bg-[#eff6ff] text-[#1d4ed8] hover:border-[#2563eb]'
            }`}
          >
            <CloudDownload className="h-3.5 w-3.5 shrink-0" />
            <span>
              {updaterStatus.readyToRestart
                ? '更新就绪 · 重启'
                : `新版本 v${updaterStatus.remoteManifest?.version ?? ''}`}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenMcpModal}
          title="MCP 智能体接入（飞书 / OpenClaw / DSH / Codex）"
          className="flex h-9 items-center gap-1.5 rounded-full border border-[#dbeafe] bg-[#eff6ff] px-3.5 text-[13.5px] font-semibold text-[#1d4ed8] transition-all hover:border-[#2563eb] hover:bg-[#dbeafe]/70"
        >
          <span className="relative flex h-2 w-2 shrink-0">
            {mcpOnline && (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#10b981] opacity-75" />
            )}
            <span
              className={`relative inline-flex h-2 w-2 rounded-full ${
                mcpOnline ? 'bg-[#10b981]' : 'bg-[#94a3b8]'
              }`}
            />
          </span>
          <Plug className="h-3.5 w-3.5 shrink-0" />
          <span>MCP</span>
        </button>

        {isLiveGateway || authSession?.loggedIn ? (
          <div className="flex items-center rounded-full border border-[#e5e7eb] bg-[#f8f9fb]">
            <button
              type="button"
              onClick={onOpenAccountModal}
              title={`当前账号：${authSession?.userName || 'Kabuda AI'}（点击打开账号与充值中心）`}
              className="flex h-9 items-center gap-2 rounded-l-full px-3.5 text-[13.5px] text-[#18181b] transition-colors hover:bg-white"
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#10b981]" />
              <span className="font-mono font-bold text-[#18181b]">
                ¥{(authSession?.balanceCny ?? kabudaBalance.balance ?? 0).toFixed(2)}
              </span>
            </button>
            <div className="h-4 w-px bg-[#e5e7eb]" />
            <button
              type="button"
              onClick={onRefreshGateway}
              title="刷新实时余额"
              className="flex h-9 w-8 items-center justify-center rounded-r-full text-[#71717a] hover:bg-white hover:text-[#18181b]"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${kabudaBalance.loading ? 'animate-spin' : ''}`}
              />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenAccountModal}
            className="flex h-9 items-center gap-1.5 rounded-full bg-[#18181b] px-4 text-[13.5px] font-semibold text-white shadow-xs transition-all hover:bg-[#27272a]"
          >
            <LogIn className="h-4 w-4 text-[#60a5fa]" />
            <span>登录</span>
          </button>
        )}

        {suitePages.length > 0 && canvaViewMode !== 'flow_waterfall' && (
          <div className="relative">
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => setExportMenuOpen((v) => !v)}
              className="flex h-9 items-center gap-1.5 rounded-full bg-[#18181b] px-4 text-[13.5px] font-semibold text-white transition-all hover:bg-[#27272a] disabled:opacity-45"
            >
              <Download className="h-4 w-4" />
              <span>导出</span>
              <ChevronDown className="h-3.5 w-3.5 opacity-75" />
            </button>

            {exportMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setExportMenuOpen(false)} />
                <div className="absolute right-0 top-11 z-50 w-64 overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white p-1.5 shadow-[0_18px_48px_rgba(15,23,42,0.12)]">
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      onExportAllSuitePngs(false);
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[13.5px] text-[#18181b] hover:bg-[#f3f5f8]"
                  >
                    <FolderArchive className="h-4 w-4 text-[#2563eb]" />
                    <div>
                      <div className="font-semibold">下载全部 {suitePages.length} 张（含字）</div>
                      <div className="text-[12px] text-[#71717a]">主图与详情卖点海报</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      onExportAllSuitePngs(true);
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[13.5px] text-[#18181b] hover:bg-[#f3f5f8]"
                  >
                    <FileImage className="h-4 w-4 text-[#10b981]" />
                    <div>
                      <div className="font-semibold">下载纯净无字原片</div>
                      <div className="text-[12px] text-[#71717a]">投流与白底无字主图</div>
                    </div>
                  </button>
                  <div className="my-1 h-px bg-[#f1f5f9]" />
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      onExportCurrentPng();
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[13.5px] text-[#52525b] hover:bg-[#f3f5f8]"
                  >
                    <Download className="h-4 w-4 text-[#71717a]" />
                    <span>仅下载当前选中单张</span>
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => setAgentChatOpen(!agentChatOpen)}
          className={`flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] font-semibold transition-colors ${
            agentChatOpen
              ? 'border-[#18181b] bg-[#18181b] text-white'
              : 'border-[#e5e7eb] bg-white text-[#27272a] hover:border-[#2563eb]/50 hover:text-[#18181b]'
          }`}
        >
          <MessageSquareText className="h-4 w-4 shrink-0" />
          <span>助理</span>
        </button>
      </div>
    </header>
  );
};
