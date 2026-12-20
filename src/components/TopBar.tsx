import React, { useRef, useState, useSyncExternalStore } from 'react';
import {
  Brain,
  ChevronDown,
  Code2,
  Dna,
  Download,
  FileImage,
  FolderArchive,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  LogIn,
  MessageSquareText,
  Plug,
  Plus,
  Redo2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Undo2,
  UserCheck,
} from 'lucide-react';
import type { KabudaAuthSessionView } from '../services/apiClient';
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
  onOpenBuiltinBrowser,
  builtinBrowserBusy,
  mcpOnline = true,
  onOpenMcpModal,
  memoryCount = 0,
  onOpenMemoryModal,
  hasDetailPage,
  detailStreaming,
  onOpenDetailTab,
  onExportCurrentPng,
  onExportAllSuitePngs,
  onRunAllConsistencyChecks,
  onRefreshGateway,
  authSession,
  onOpenAccountModal,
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

  return (
    <header className="relative z-30 flex h-16 shrink-0 select-none items-center justify-between gap-3 border-b border-[#e5e7eb] bg-white/92 px-5 backdrop-blur-md">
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

      {/* Left: Unified Kabuda AI Brand Mark + Workspace Shortcuts */}
      <div className="flex min-w-0 shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => setCanvaViewMode('flow_waterfall')}
          title="Kabuda AI · Lumina 视觉工坊"
          className="group flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl pr-1 text-left transition-opacity hover:opacity-90"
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

        <div className="hidden h-5 w-px shrink-0 bg-[#e5e7eb] md:block" />

        <button
          type="button"
          onClick={() => onOpenProjectsModal('projects')}
          className="hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[13px] font-medium text-[#27272a] transition-colors hover:border-[#2563eb]/45 hover:bg-white hover:text-[#18181b] md:flex"
        >
          <FolderOpen className="h-4 w-4 text-[#52525b]" />
          <span>项目</span>
          <span className="font-mono text-[12px] text-[#71717a]">{projectsCount}</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenProjectsModal('assets')}
          className="hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[13px] font-medium text-[#27272a] transition-colors hover:border-[#2563eb]/45 hover:bg-white hover:text-[#18181b] lg:flex"
        >
          <ImageIcon className="h-4 w-4 text-[#52525b]" />
          <span>资产库</span>
          <span className="font-mono text-[12px] text-[#71717a]">{assetsCount + flowAssetsCount}</span>
        </button>

        <button
          type="button"
          onClick={onOpenBrandDnaModal}
          className={`hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[13px] font-medium transition-colors 2xl:flex ${
            activeBrandDna
              ? 'border-[#2563eb] bg-[#eff6ff] text-[#1d4ed8]'
              : 'border-[#e5e7eb] bg-[#f8f9fb] text-[#27272a] hover:border-[#2563eb]/45 hover:bg-white'
          }`}
        >
          <Dna className={`h-4 w-4 ${activeBrandDna ? 'text-[#2563eb]' : 'text-[#52525b]'}`} />
          <span className="max-w-[110px] truncate">
            {activeBrandDna ? activeBrandDna.brandName : '品牌 DNA'}
          </span>
        </button>

        {/* Compact Studio Tools Dropdown (Built-in Browser, Brand DNA on smaller screens, New Project) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setToolsMenuOpen((v) => !v)}
            className="flex h-9 items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[13px] font-medium text-[#27272a] transition-colors hover:border-[#2563eb]/45 hover:bg-white"
          >
            <span className="relative flex h-4 w-4 items-center justify-center">
              <Globe className="h-4 w-4 text-[#2563eb]" />
              {builtinBrowserBusy && (
                <span className="absolute -right-0.5 -top-0.5 h-2 w-2 animate-ping rounded-full bg-[#10b981]" />
              )}
            </span>
            <span className="hidden 2xl:inline">工具箱</span>
            <ChevronDown className="h-3.5 w-3.5 text-[#71717a]" />
          </button>

          {toolsMenuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setToolsMenuOpen(false)} />
              <div className="absolute left-0 top-11 z-50 w-64 overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white p-1.5 shadow-[0_18px_48px_rgba(15,23,42,0.12)]">
                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    onOpenBuiltinBrowser();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[13.5px] text-[#18181b] hover:bg-[#f3f5f8]"
                >
                  <Globe className="h-4 w-4 text-[#2563eb]" />
                  <div>
                    <div className="font-semibold">内置跨平台浏览器</div>
                    <div className="text-[12px] text-[#71717a]">打开淘宝/品牌页自动拆解 DNA</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    onOpenMemoryModal();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[13.5px] text-[#18181b] hover:bg-[#f3f5f8]"
                >
                  <Brain className="h-4 w-4 text-[#2563eb]" />
                  <div>
                    <div className="font-semibold">本机电商长期记忆 ({memoryCount})</div>
                    <div className="text-[12px] text-[#71717a]">审美偏好、视觉红线与质检避坑经验</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    onOpenBrandDnaModal();
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[13.5px] text-[#18181b] hover:bg-[#f3f5f8]"
                >
                  <Dna className="h-4 w-4 text-[#2563eb]" />
                  <div>
                    <div className="font-semibold">品牌 DNA 视觉基因</div>
                    <div className="text-[12px] text-[#71717a]">
                      {activeBrandDna ? `已锁定：${activeBrandDna.brandName}` : '抽取或切换品牌 KV 规范'}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    onOpenProjectsModal('assets');
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[13.5px] text-[#18181b] hover:bg-[#f3f5f8] lg:hidden"
                >
                  <ImageIcon className="h-4 w-4 text-[#52525b]" />
                  <span>图片资产库 ({assetsCount + flowAssetsCount})</span>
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
                  <Plus className="h-4 w-4 text-[#52525b]" />
                  <span>新建空白电商项目</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Center: Unified 4-Mode Segmented Switcher (Flow Waterfall + E-Commerce Suite + Retouch + Detail Page) */}
      <div className="flex shrink-0 items-center gap-2">
        <div
          className="flex items-center whitespace-nowrap rounded-full border border-[#e5e7eb] bg-[#f3f5f8] p-1"
          role="tablist"
        >
          <button
            type="button"
            role="tab"
            aria-selected={canvaViewMode === 'flow_waterfall'}
            onClick={() => setCanvaViewMode('flow_waterfall')}
            className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13.5px] font-semibold transition-all ${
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

          <button
            type="button"
            role="tab"
            aria-selected={canvaViewMode === 'suite_grid'}
            onClick={() => setCanvaViewMode('suite_grid')}
            className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13.5px] font-semibold transition-all ${
              canvaViewMode === 'suite_grid'
                ? 'bg-white text-[#18181b] shadow-xs'
                : 'text-[#52525b] hover:text-[#18181b]'
            }`}
          >
            <LayoutGrid
              className={`h-4 w-4 shrink-0 ${
                canvaViewMode === 'suite_grid' ? 'text-[#2563eb]' : 'text-[#71717a]'
              }`}
            />
            <span>电商主图{suitePages.length > 0 ? ` (${suitePages.length})` : ''}</span>
          </button>

          {suitePages.length > 0 && (
            <button
              type="button"
              role="tab"
              aria-selected={canvaViewMode === 'single'}
              onClick={() => setCanvaViewMode('single')}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13.5px] font-semibold transition-all ${
                canvaViewMode === 'single'
                  ? 'bg-white text-[#18181b] shadow-xs'
                  : 'text-[#52525b] hover:text-[#18181b]'
              }`}
            >
              <Layers className="h-4 w-4 shrink-0 text-[#2563eb]" />
              <span>单张精修</span>
            </button>
          )}

          <button
            type="button"
            role="tab"
            aria-selected={canvaViewMode === 'detail_html'}
            onClick={() => {
              if (onOpenDetailTab) onOpenDetailTab();
              else setCanvaViewMode('detail_html');
            }}
            className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13.5px] font-semibold transition-all ${
              canvaViewMode === 'detail_html'
                ? 'bg-[#18181b] text-white shadow-xs'
                : 'text-[#52525b] hover:text-[#18181b]'
            }`}
          >
            <Code2
              className={`h-4 w-4 shrink-0 ${
                canvaViewMode === 'detail_html' ? 'text-[#60a5fa]' : 'text-[#2563eb]'
              }`}
            />
            <span>详情页</span>
            {detailStreaming ? (
              <span className="h-2 w-2 animate-ping rounded-full bg-[#34d399]" />
            ) : hasDetailPage ? (
              <span className="h-2 w-2 rounded-full bg-[#10b981]" />
            ) : null}
          </button>
        </div>

        {(canvaViewMode === 'single' || canvaViewMode === 'suite_grid') && suitePages.length > 0 && (
          <div className="hidden items-center rounded-full border border-[#e5e7eb] bg-white 2xl:flex">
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

      {/* Right: Memory + MCP Bridge Pill + Kabuda Account/Balance + Export + Agent */}
      <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
        {suitePages.length > 0 && canvaViewMode === 'suite_grid' && (
          <button
            type="button"
            disabled={isProcessing}
            onClick={onRunAllConsistencyChecks}
            className="hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[13px] font-medium text-[#27272a] hover:border-[#10b981] hover:text-[#059669] disabled:opacity-40 2xl:flex"
          >
            <ShieldCheck className="h-4 w-4 text-[#10b981]" />
            <span>一致性核验</span>
          </button>
        )}

        {/* Local E-Commerce Studio Memory Pill */}
        <button
          type="button"
          onClick={onOpenMemoryModal}
          title="打开本机电商长期记忆库（审美偏好 / 视觉红线 / 质检自动沉淀 / 店铺档案）"
          className="hidden h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[13px] font-semibold text-[#18181b] transition-colors hover:border-[#2563eb] hover:bg-white xl:flex"
        >
          <Brain className="h-4 w-4 shrink-0 text-[#2563eb]" />
          <span>记忆</span>
          <span className="font-mono text-[12px] text-[#2563eb]">{memoryCount}</span>
        </button>

        {/* MCP Connect Center Pill (Feishu / OpenClaw / DSH / Codex / Antigravity) */}
        <button
          type="button"
          onClick={onOpenMcpModal}
          title="打开 MCP 接入中心（支持飞书 / OpenClaw / DSH / Codex / Antigravity 远程生图与资产回填）"
          className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#dbeafe] bg-[#eff6ff] px-3 text-[13px] font-semibold text-[#1d4ed8] transition-all hover:border-[#2563eb] hover:bg-[#dbeafe]/70"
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

        {/* Kabuda AI Account & Real-Time RMB Balance Pill */}
        {isLiveGateway || authSession?.loggedIn ? (
          <div className="flex shrink-0 items-center whitespace-nowrap rounded-full border border-[#e5e7eb] bg-[#f8f9fb]">
            <button
              type="button"
              onClick={onOpenAccountModal}
              title="打开 Kabuda AI 账号与算力中心（余额 / 充值 / 切换账号）"
              className="flex h-9 items-center gap-1.5 whitespace-nowrap rounded-l-full px-3 text-[13.5px] text-[#18181b] transition-colors hover:bg-white"
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#10b981]" />
              <UserCheck className="hidden h-4 w-4 shrink-0 text-[#52525b] 2xl:block" />
              <span className="hidden max-w-[82px] truncate font-medium xl:inline">
                {authSession?.userName || 'Kabuda'}
              </span>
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
            className="flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#18181b] px-4 text-[13.5px] font-semibold text-white shadow-xs transition-all hover:bg-[#27272a]"
          >
            <LogIn className="h-4 w-4 text-[#60a5fa]" />
            <span>登录 Kabuda AI</span>
          </button>
        )}

        {suitePages.length > 0 && canvaViewMode !== 'flow_waterfall' && (
          <div className="relative">
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => setExportMenuOpen((v) => !v)}
              className="flex h-9 items-center gap-1.5 rounded-full bg-[#18181b] px-4 text-[13px] font-semibold text-white transition-all hover:bg-[#27272a] disabled:opacity-45"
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
          className={`flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[13.5px] font-semibold transition-colors ${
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
