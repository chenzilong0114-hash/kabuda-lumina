import React, { useRef, useState, useSyncExternalStore } from 'react';
import {
  ChevronDown,
  Code2,
  Dna,
  Download,
  FileImage,
  FolderArchive,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  LayoutGrid,
  LogIn,
  MessageSquareText,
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

interface TopBarProps {
  onUploadNewProductFiles: (files: File[]) => void;
  onCreateNewProject: () => void;
  onOpenProjectsModal: (tab: 'projects' | 'assets') => void;
  projectsCount: number;
  assetsCount: number;
  activeBrandDna: BrandDnaProfile | null;
  onOpenBrandDnaModal: () => void;
  onOpenBuiltinBrowser: () => void;
  builtinBrowserBusy?: boolean;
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
  activeBrandDna,
  onOpenBrandDnaModal,
  onOpenBuiltinBrowser,
  builtinBrowserBusy,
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
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isLiveGateway = kabudaBalance.configured && kabudaBalance.mode === 'live';

  return (
    <header className="relative z-30 flex h-13 shrink-0 select-none items-center justify-between border-b border-[#e6e4dd] bg-white px-4">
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

      {/* Left: Brand + Projects Vault + Media Assets + Brand DNA */}
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={() => setCanvaViewMode('suite_grid')}
          title="返回工作台首页"
          className="flex items-center gap-2 rounded-xl pr-1 text-left transition-opacity hover:opacity-85"
        >
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#18181b] text-white shadow-2xs">
            <Sparkles className="h-3.5 w-3.5 text-[#e6c998]" />
          </div>
          <div className="flex items-baseline gap-1">
            <span className="hidden text-[10.5px] font-semibold tracking-[0.14em] text-[#8c8c96] sm:inline">
              KABUDA
            </span>
            <span className="text-[13.5px] font-bold tracking-[0.12em] text-[#18181b]">
              LUMINA
            </span>
          </div>
        </button>

        <div className="hidden h-4 w-px bg-[#e6e4dd] sm:block" />

        <button
          type="button"
          onClick={() => onOpenProjectsModal('projects')}
          className="flex h-8 items-center gap-1.5 rounded-full border border-[#e3e0d8] bg-[#faf9f6] px-3 text-[11.5px] font-medium text-[#27272a] transition-colors hover:border-[#18181b]"
        >
          <FolderOpen className="h-3.5 w-3.5 text-[#52525b]" />
          <span>项目 ({projectsCount})</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenProjectsModal('assets')}
          className="flex h-8 items-center gap-1.5 rounded-full border border-[#e3e0d8] bg-[#faf9f6] px-3 text-[11.5px] font-medium text-[#27272a] transition-colors hover:border-[#18181b]"
        >
          <ImageIcon className="h-3.5 w-3.5 text-[#52525b]" />
          <span>图片资产 ({assetsCount})</span>
        </button>

        <button
          type="button"
          onClick={onOpenBrandDnaModal}
          className={`flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11.5px] font-medium transition-colors ${
            activeBrandDna
              ? 'border-[#18181b] bg-[#18181b] text-white'
              : 'border-[#e3e0d8] bg-[#faf9f6] text-[#27272a] hover:border-[#18181b]'
          }`}
        >
          <Dna className={`h-3.5 w-3.5 ${activeBrandDna ? 'text-[#e6c998]' : 'text-[#9a7748]'}`} />
          <span className="max-w-[140px] truncate">
            {activeBrandDna ? activeBrandDna.brandName : '品牌 DNA'}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenBuiltinBrowser}
          title="打开内置跨平台浏览器（Windows / macOS 通用，支持直接逛淘宝/品牌页拆解 DNA）"
          className="flex h-8 items-center gap-1.5 rounded-full border border-[#e3e0d8] bg-[#faf9f6] px-3 text-[11.5px] font-medium text-[#27272a] transition-colors hover:border-[#18181b]"
        >
          <span className="relative flex h-3.5 w-3.5 items-center justify-center">
            <Globe className="h-3.5 w-3.5 text-[#9a7748]" />
            {builtinBrowserBusy && (
              <span className="absolute -right-0.5 -top-0.5 h-2 w-2 animate-ping rounded-full bg-emerald-500" />
            )}
          </span>
          <span>内置浏览器</span>
        </button>

        <button
          type="button"
          disabled={isProcessing}
          onClick={onCreateNewProject}
          title="新建空白商品项目（当前项目已自动保存）"
          className="hidden h-8 items-center gap-1 rounded-full border border-dashed border-[#cfcbc0] px-2.5 text-[11.5px] font-medium text-[#52525b] hover:border-[#18181b] hover:text-[#18181b] disabled:opacity-40 xl:flex"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>新项目</span>
        </button>
      </div>

      {/* Center: View Switcher + Undo/Redo */}
      <div className="flex items-center gap-2">
        {(suitePages.length > 0 || Boolean(useStudioStore.getState().productBrief)) && (
          <div
            className="flex items-center rounded-full border border-[#e5e2da] bg-[#f5f4f0] p-0.5"
            role="tablist"
          >
            <button
              type="button"
              role="tab"
              aria-selected={canvaViewMode === 'suite_grid'}
              onClick={() => setCanvaViewMode('suite_grid')}
              className={`flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[11.5px] font-semibold transition-all ${
                canvaViewMode === 'suite_grid'
                  ? 'bg-white text-[#18181b] shadow-2xs'
                  : 'text-[#71717a] hover:text-[#18181b]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>主图总览 ({suitePages.length})</span>
            </button>
            {suitePages.length > 0 && (
              <button
                type="button"
                role="tab"
                aria-selected={canvaViewMode === 'single'}
                onClick={() => setCanvaViewMode('single')}
                className={`flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[11.5px] font-semibold transition-all ${
                  canvaViewMode === 'single'
                    ? 'bg-white text-[#18181b] shadow-2xs'
                    : 'text-[#71717a] hover:text-[#18181b]'
                }`}
              >
                <span>单张编辑</span>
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
              className={`flex items-center gap-1.5 rounded-full px-3.5 py-1 text-[11.5px] font-semibold transition-all ${
                canvaViewMode === 'detail_html'
                  ? 'bg-[#18181b] text-white shadow-2xs'
                  : 'text-[#52525b] hover:text-[#18181b]'
              }`}
            >
              <Code2 className={`h-3.5 w-3.5 ${canvaViewMode === 'detail_html' ? 'text-[#e6c998]' : 'text-[#9a7748]'}`} />
              <span>详情页</span>
              {detailStreaming ? (
                <span className="h-1.5 w-1.5 animate-ping rounded-full bg-emerald-400" />
              ) : hasDetailPage ? (
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              ) : null}
            </button>
          </div>
        )}

        <div className="flex items-center rounded-full border border-[#e5e2da] bg-white">
          <button
            type="button"
            disabled={undoCount === 0}
            onClick={() => studioHistory.undo()}
            title="撤销 (⌘Z)"
            className="flex h-7.5 w-7.5 items-center justify-center text-[#52525b] hover:text-[#18181b] disabled:opacity-30"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <div className="h-3.5 w-px bg-[#eceae4]" />
          <button
            type="button"
            disabled={redoCount === 0}
            onClick={() => studioHistory.redo()}
            title="重做 (⇧⌘Z)"
            className="flex h-7.5 w-7.5 items-center justify-center text-[#52525b] hover:text-[#18181b] disabled:opacity-30"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Right: Consistency Check + Balance + Export + Agent */}
      <div className="flex items-center gap-2">
        {suitePages.length > 0 && (
          <button
            type="button"
            disabled={isProcessing}
            onClick={onRunAllConsistencyChecks}
            className="hidden h-8 items-center gap-1.5 rounded-full border border-[#e3e0d8] bg-[#faf9f6] px-3 text-[11.5px] font-medium text-[#27272a] hover:border-[#059669] hover:text-[#059669] disabled:opacity-40 lg:flex"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" />
            <span>一致性核验</span>
          </button>
        )}

        {isLiveGateway || authSession?.loggedIn ? (
          <div className="flex items-center rounded-full border border-[#e5e2da] bg-[#faf9f6]">
            <button
              type="button"
              onClick={onOpenAccountModal}
              title="打开 Kabuda AI 账号与算力中心（余额 / 充值 / 切换账号）"
              className="flex h-8 items-center gap-1.5 rounded-l-full px-3 text-[11.5px] text-[#18181b] hover:bg-white"
            >
              <span className="h-2 w-2 rounded-full bg-[#10b981]" />
              <UserCheck className="hidden h-3.5 w-3.5 text-[#71717a] sm:block" />
              <span className="hidden max-w-[84px] truncate font-medium md:inline">
                {authSession?.userName || 'Kabuda'}
              </span>
              <span className="font-mono font-semibold text-[#18181b]">
                ¥{(authSession?.balanceCny ?? kabudaBalance.balance ?? 0).toFixed(2)}
              </span>
            </button>
            <div className="h-3.5 w-px bg-[#e5e2da]" />
            <button
              type="button"
              onClick={onRefreshGateway}
              title="刷新实时余额"
              className="flex h-8 w-7.5 items-center justify-center rounded-r-full text-[#8c8c96] hover:bg-white hover:text-[#18181b]"
            >
              <RefreshCw
                className={`h-3 w-3 ${kabudaBalance.loading ? 'animate-spin' : ''}`}
              />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={onOpenAccountModal}
            className="flex h-8 items-center gap-1.5 rounded-full bg-[#18181b] px-3.5 text-[11.5px] font-semibold text-white shadow-xs transition-all hover:bg-[#27272a]"
          >
            <LogIn className="h-3.5 w-3.5 text-[#e6c998]" />
            <span>登录 Kabuda AI</span>
          </button>
        )}

        {suitePages.length > 0 && (
          <div className="relative">
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => setExportMenuOpen((v) => !v)}
              className="flex h-8 items-center gap-1.5 rounded-full bg-[#18181b] px-3.5 text-[11.5px] font-semibold text-white transition-all hover:bg-[#27272a] disabled:opacity-45"
            >
              <Download className="h-3.5 w-3.5" />
              <span>导出</span>
              <ChevronDown className="h-3.5 w-3.5 opacity-70" />
            </button>

            {exportMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setExportMenuOpen(false)}
                />
                <div className="absolute right-0 top-10 z-50 w-58 overflow-hidden rounded-2xl border border-[#e5e2da] bg-white p-1.5 shadow-[0_14px_40px_rgba(0,0,0,0.1)]">
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      onExportAllSuitePngs(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12px] text-[#18181b] hover:bg-[#f5f4f0]"
                  >
                    <FolderArchive className="h-4 w-4 text-[#18181b]" />
                    <div>
                      <div className="font-semibold">下载全部 {suitePages.length} 张（含字）</div>
                      <div className="text-[10px] text-[#8c8c96]">主图与详情卖点海报</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      onExportAllSuitePngs(true);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12px] text-[#18181b] hover:bg-[#f5f4f0]"
                  >
                    <FileImage className="h-4 w-4 text-[#059669]" />
                    <div>
                      <div className="font-semibold">下载纯净无字原片</div>
                      <div className="text-[10px] text-[#8c8c96]">投流与白底无字主图</div>
                    </div>
                  </button>
                  <div className="my-1 h-px bg-[#efede7]" />
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen(false);
                      onExportCurrentPng();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[12px] text-[#52525b] hover:bg-[#f5f4f0]"
                  >
                    <Download className="h-4 w-4 text-[#8c8c96]" />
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
          className={`flex h-8 items-center gap-1.5 rounded-full border px-3 text-[11.5px] font-semibold transition-colors ${
            agentChatOpen
              ? 'border-[#18181b] bg-[#18181b] text-white'
              : 'border-[#e5e2da] bg-white text-[#52525b] hover:border-[#18181b] hover:text-[#18181b]'
          }`}
        >
          <MessageSquareText className="h-3.5 w-3.5" />
          <span>对话</span>
        </button>
      </div>
    </header>
  );
};
