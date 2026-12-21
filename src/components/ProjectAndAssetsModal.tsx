import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckSquare,
  Clock,
  Copy,
  Download,
  FileUp,
  FolderOpen,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  Pencil,
  Pin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import type {
  MediaAssetKind,
  SavedMediaAsset,
  SavedStudioProject,
} from '../services/projectVaultDb';

interface ProjectAndAssetsModalProps {
  open: boolean;
  initialTab?: 'projects' | 'assets';
  onClose: () => void;
  activeProjectId: string;
  projects: SavedStudioProject[];
  assets: SavedMediaAsset[];
  onSwitchProject: (projectId: string) => void;
  onCreateNewProject: () => void;
  onDeleteProject: (projectId: string) => void;
  onRenameProject: (projectId: string, nextTitle: string) => Promise<void>;
  onDuplicateProject: (projectId: string) => Promise<void>;
  onImportProjectJson: (file: File) => Promise<void>;
  onImportLocalAssets: (files: File[], kind?: MediaAssetKind) => Promise<void>;
  onUseAssetAsUnderlay: (imageUrl: string) => void;
  onSendAssetToCanvas: (imageUrl: string, title: string) => void;
  onDeleteAsset: (assetId: string) => void;
  onBatchDeleteAssets: (assetIds: string[]) => Promise<void>;
}

const ASSET_KIND_LABELS: Record<MediaAssetKind, string> = {
  flow_single: '灵感单图',
  mcp_remote: 'MCP 远程',
  generated_suite: '主图成片',
  detail_slice: '详情页成片',
  uploaded_product: '商品原图',
  chat_underlay: '对话垫图',
  brand_kv: '品牌海报',
};

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return '刚刚自动保存';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  return new Date(ts).toLocaleDateString('zh-CN');
}

function downloadUrl(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function exportProjectBackupJson(proj: SavedStudioProject) {
  const blob = new Blob([JSON.stringify(proj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  downloadUrl(url, `${proj.title.replace(/[^\w\u4e00-\u9fa5-]+/g, '_')}_项目备份.json`);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const ProjectAndAssetsModal: React.FC<ProjectAndAssetsModalProps> = ({
  open,
  initialTab = 'projects',
  onClose,
  activeProjectId,
  projects,
  assets,
  onSwitchProject,
  onCreateNewProject,
  onDeleteProject,
  onRenameProject,
  onDuplicateProject,
  onImportProjectJson,
  onImportLocalAssets,
  onUseAssetAsUnderlay,
  onSendAssetToCanvas,
  onDeleteAsset,
  onBatchDeleteAssets,
}) => {
  const [tab, setTab] = useState<'projects' | 'assets'>(initialTab);
  const [assetFilter, setAssetFilter] = useState<'all' | MediaAssetKind>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [renamingProjectId, setRenamingProjectId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [batchMode, setBatchMode] = useState(false);
  const [selectedAssetIds, setSelectedAssetIds] = useState<Set<string>>(new Set());
  const [previewAsset, setPreviewAsset] = useState<SavedMediaAsset | null>(null);
  const [assetDragOver, setAssetDragOver] = useState(false);

  const assetUploadRef = useRef<HTMLInputElement>(null);
  const projectImportRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (open) {
      setTab(initialTab);
      setSearchQuery('');
      setRenamingProjectId(null);
      setBatchMode(false);
      setSelectedAssetIds(new Set());
      setPreviewAsset(null);
    }
  }, [open, initialTab]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        (p.industryLabel ?? '').toLowerCase().includes(q) ||
        (p.productBrief?.brandDna?.brandName ?? '').toLowerCase().includes(q),
    );
  }, [projects, searchQuery]);

  const filteredAssets = useMemo(() => {
    const base =
      assetFilter === 'all' ? assets : assets.filter((a) => a.kind === assetFilter);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        (a.projectTitle ?? '').toLowerCase().includes(q),
    );
  }, [assets, assetFilter, searchQuery]);

  if (!open) return null;

  const toggleAssetSelection = (id: string) => {
    setSelectedAssetIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBatchDownload = async () => {
    const list = filteredAssets.filter((a) => selectedAssetIds.has(a.id));
    for (let i = 0; i < list.length; i += 1) {
      const a = list[i]!;
      downloadUrl(a.imageUrl, `${a.title.replace(/\s+/g, '_')}.png`);
      await new Promise((r) => window.setTimeout(r, 160));
    }
  };

  const handleBatchDelete = async () => {
    if (selectedAssetIds.size === 0) return;
    await onBatchDeleteAssets(Array.from(selectedAssetIds));
    setSelectedAssetIds(new Set());
    setBatchMode(false);
  };

  const commitRename = async (projectId: string) => {
    const clean = renameDraft.trim();
    setRenamingProjectId(null);
    if (!clean) return;
    await onRenameProject(projectId, clean);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => {
          if (tab === 'assets') {
            e.preventDefault();
            e.stopPropagation();
            setAssetDragOver(true);
          }
        }}
        onDragLeave={() => setAssetDragOver(false)}
        onDrop={(e) => {
          if (tab !== 'assets') return;
          e.preventDefault();
          e.stopPropagation();
          setAssetDragOver(false);
          const files = Array.from(e.dataTransfer.files).filter(
            (f) => f.type.startsWith('image/') || /\.(heic|heif|jpg|jpeg|png|webp)$/i.test(f.name),
          );
          if (files.length > 0) {
            void onImportLocalAssets(files, assetFilter === 'all' ? 'uploaded_product' : assetFilter);
          }
        }}
        className="relative flex h-[86vh] w-full max-w-[1040px] flex-col overflow-hidden rounded-3xl border border-[#e5e7eb] bg-white shadow-[0_28px_90px_rgba(0,0,0,0.2)]"
      >
        <input
          ref={assetUploadRef}
          type="file"
          multiple
          accept="image/*,.heic,.heif"
          className="hidden"
          onChange={(e) => {
            const files = e.target.files ? Array.from(e.target.files) : [];
            if (files.length > 0) {
              void onImportLocalAssets(
                files,
                assetFilter === 'all' ? 'uploaded_product' : assetFilter,
              );
            }
            e.target.value = '';
          }}
        />
        <input
          ref={projectImportRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void onImportProjectJson(file);
            e.target.value = '';
          }}
        />

        {/* Header with Tab Switch + Search + Primary Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5e7eb] px-6 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] p-1">
              <button
                type="button"
                onClick={() => {
                  setTab('projects');
                  setBatchMode(false);
                }}
                className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[14px] font-semibold transition-all ${
                  tab === 'projects'
                    ? 'bg-[#18181b] text-white shadow-xs'
                    : 'text-[#52525b] hover:text-[#18181b]'
                }`}
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span>项目管理 ({projects.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('assets')}
                className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-[14px] font-semibold transition-all ${
                  tab === 'assets'
                    ? 'bg-[#18181b] text-white shadow-xs'
                    : 'text-[#52525b] hover:text-[#18181b]'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>图片资产库 ({assets.length})</span>
              </button>
            </div>

            {/* Search Input */}
            <div className="flex h-8.5 w-[210px] items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3 focus-within:border-[#18181b] focus-within:bg-white">
              <Search className="h-3.5 w-3.5 text-[#64748b]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={tab === 'projects' ? '搜索项目名称/品牌...' : '搜索素材名称/项目...'}
                className="min-w-0 flex-1 bg-transparent text-[13.5px] text-[#18181b] outline-none placeholder:text-[#a1a1aa]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-[#a1a1aa] hover:text-[#18181b]"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {tab === 'projects' ? (
              <>
                <button
                  type="button"
                  onClick={() => projectImportRef.current?.click()}
                  className="flex h-8.5 items-center gap-1 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3.5 text-[13.5px] font-medium text-[#27272a] hover:border-[#18181b]"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  <span>导入备份</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onCreateNewProject();
                    onClose();
                  }}
                  className="flex h-8.5 items-center gap-1.5 rounded-full bg-[#18181b] px-4 text-[13.5px] font-semibold text-white hover:bg-[#27272a]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>新建商品项目</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setBatchMode((v) => !v);
                    setSelectedAssetIds(new Set());
                  }}
                  className={`flex h-8.5 items-center gap-1 rounded-full border px-3.5 text-[13.5px] font-medium transition-colors ${
                    batchMode
                      ? 'border-[#18181b] bg-[#18181b] text-white'
                      : 'border-[#e5e7eb] bg-[#f8f9fb] text-[#27272a] hover:border-[#18181b]'
                  }`}
                >
                  <CheckSquare className="h-3.5 w-3.5" />
                  <span>{batchMode ? '退出批量' : '批量管理'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => assetUploadRef.current?.click()}
                  className="flex h-8.5 items-center gap-1.5 rounded-full bg-[#18181b] px-4 text-[13.5px] font-semibold text-white hover:bg-[#27272a]"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-[#60a5fa]" />
                  <span>导入本地素材</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[#64748b] hover:bg-[#f4f3ef] hover:text-[#18181b]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto bg-[#f8f9fb] p-6">
          {tab === 'projects' ? (
            filteredProjects.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-[#64748b]">
                <FolderOpen className="h-10 w-10 stroke-[1.4] opacity-50" />
                <p className="mt-3 text-[13px]">
                  {searchQuery
                    ? '未找到匹配的商品项目'
                    : '上传任意商品或生图后，主图套图与 6 屏详情页将自动实时保存至此，刷新永不丢失'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredProjects.map((proj) => {
                  const isCur = proj.id === activeProjectId;
                  const hasDetail = Boolean(proj.detailPage?.sections?.length || proj.detailPage?.html);
                  const isRenaming = renamingProjectId === proj.id;

                  return (
                    <div
                      key={proj.id}
                      onClick={() => {
                        if (isRenaming) return;
                        onSwitchProject(proj.id);
                        onClose();
                      }}
                      className={`group flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white transition-all ${
                        isCur
                          ? 'border-[#18181b] ring-1 ring-[#18181b] shadow-md'
                          : 'border-[#e5e7eb] hover:border-[#b8b4a6] shadow-xs'
                      }`}
                    >
                      <div className="relative aspect-[16/10] overflow-hidden bg-[#eef2f6]">
                        {proj.coverThumbUrl ? (
                          <img
                            src={proj.coverThumbUrl}
                            alt={proj.title}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-103"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-[13.5px] text-[#a1a1aa]">
                            空白草稿
                          </div>
                        )}
                        {isCur && (
                          <span className="absolute left-2.5 top-2.5 rounded-full bg-[#18181b] px-2.5 py-0.5 text-[13.5px] font-semibold text-[#60a5fa]">
                            当前打开
                          </span>
                        )}
                        <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1">
                          <span className="rounded-full bg-white/94 px-2 py-0.5 text-[13.5px] font-semibold text-[#18181b] shadow-2xs backdrop-blur-xs">
                            {proj.suitePages.length} 张主图
                          </span>
                          {hasDetail && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-[#18181b]/90 px-2 py-0.5 text-[13.5px] font-semibold text-[#60a5fa] shadow-2xs">
                              <Sparkles className="h-2.5 w-2.5" />
                              <span>详情页</span>
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-start justify-between gap-2 p-3.5">
                        <div className="min-w-0 flex-1">
                          {isRenaming ? (
                            <form
                              onClick={(e) => e.stopPropagation()}
                              onSubmit={(e) => {
                                e.preventDefault();
                                void commitRename(proj.id);
                              }}
                              className="flex items-center gap-1"
                            >
                              <input
                                autoFocus
                                type="text"
                                value={renameDraft}
                                onChange={(e) => setRenameDraft(e.target.value)}
                                onBlur={() => void commitRename(proj.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') setRenamingProjectId(null);
                                }}
                                className="h-7 min-w-0 flex-1 rounded-lg border border-[#18181b] bg-white px-2 text-[14px] font-semibold text-[#18181b] outline-none"
                              />
                            </form>
                          ) : (
                            <div className="truncate text-[13px] font-semibold text-[#18181b]">
                              {proj.title}
                            </div>
                          )}
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[14px] text-[#64748b]">
                            <Clock className="h-3 w-3" />
                            <span>{formatRelativeTime(proj.updatedAt)}</span>
                            {proj.industryLabel && <span>· {proj.industryLabel}</span>}
                          </div>
                        </div>

                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="flex shrink-0 items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingProjectId(proj.id);
                              setRenameDraft(proj.title);
                            }}
                            title="重命名项目"
                            className="rounded-full p-1.5 text-[#71717a] hover:bg-[#f4f3ef] hover:text-[#18181b]"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDuplicateProject(proj.id)}
                            title="复制副本"
                            className="rounded-full p-1.5 text-[#71717a] hover:bg-[#f4f3ef] hover:text-[#18181b]"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => exportProjectBackupJson(proj)}
                            title="导出项目备份 JSON"
                            className="rounded-full p-1.5 text-[#71717a] hover:bg-[#f4f3ef] hover:text-[#18181b]"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteProject(proj.id)}
                            title="删除项目"
                            className="rounded-full p-1.5 text-[#64748b] hover:bg-[#fef2f2] hover:text-[#dc2626]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <div className="space-y-4">
              {/* Filter Bar + Batch Action Ribbon */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['all', `全部 (${assets.length})`],
                      ['flow_single', '灵感单图'],
                      ['mcp_remote', 'MCP 远程'],
                      ['generated_suite', '主图成片'],
                      ['detail_slice', '详情页成片'],
                      ['uploaded_product', '商品原图'],
                      ['chat_underlay', '对话垫图'],
                      ['brand_kv', '品牌海报'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setAssetFilter(key)}
                      className={`rounded-full border px-3 py-1 text-[13px] font-medium transition-all ${
                        assetFilter === key
                          ? 'border-[#18181b] bg-[#18181b] text-white'
                          : 'border-[#e5e7eb] bg-white text-[#52525b] hover:border-[#18181b]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {batchMode && (
                  <div className="flex items-center gap-2 rounded-full border border-[#e5e7eb] bg-white px-3 py-1 text-[13px]">
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedAssetIds.size === filteredAssets.length) {
                          setSelectedAssetIds(new Set());
                        } else {
                          setSelectedAssetIds(new Set(filteredAssets.map((a) => a.id)));
                        }
                      }}
                      className="font-medium text-[#18181b] hover:underline"
                    >
                      {selectedAssetIds.size === filteredAssets.length ? '取消全选' : '全选当前'}
                    </button>
                    <span className="text-[#a1a1aa]">已选 {selectedAssetIds.size} 张</span>
                    <button
                      type="button"
                      disabled={selectedAssetIds.size === 0}
                      onClick={() => void handleBatchDownload()}
                      className="inline-flex items-center gap-1 rounded-full bg-[#18181b] px-2.5 py-0.5 text-[14px] font-semibold text-white disabled:opacity-35"
                    >
                      <Download className="h-3 w-3" />
                      <span>批量下载</span>
                    </button>
                    <button
                      type="button"
                      disabled={selectedAssetIds.size === 0}
                      onClick={() => void handleBatchDelete()}
                      className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-[14px] font-semibold text-red-600 hover:bg-red-100 disabled:opacity-35"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>批量删除</span>
                    </button>
                  </div>
                )}
              </div>

              {filteredAssets.length === 0 ? (
                <div className="flex h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-[#dcd8ce] bg-white/70 text-center text-[#64748b]">
                  <ImageIcon className="h-10 w-10 stroke-[1.4] opacity-50" />
                  <p className="mt-3 text-[13px]">
                    {searchQuery ? '未找到匹配的图片素材' : '暂无归档图片资产，可直接拖入本地素材或生成套图自动归档'}
                  </p>
                  <button
                    type="button"
                    onClick={() => assetUploadRef.current?.click()}
                    className="mt-3 rounded-full border border-[#d6d3c9] bg-white px-4 py-1.5 text-[13.5px] font-medium text-[#18181b] hover:border-[#18181b]"
                  >
                    + 导入本地素材（Logo / 实拍图 / 礼盒图）
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                  {filteredAssets.map((asset) => {
                    const isChecked = selectedAssetIds.has(asset.id);
                    return (
                      <div
                        key={asset.id}
                        onClick={() => {
                          if (batchMode) toggleAssetSelection(asset.id);
                        }}
                        className={`group flex flex-col overflow-hidden rounded-2xl border bg-white shadow-2xs transition-all ${
                          batchMode ? 'cursor-pointer' : ''
                        } ${
                          isChecked
                            ? 'border-[#18181b] ring-2 ring-[#18181b]'
                            : 'border-[#e5e7eb] hover:border-[#b8b4a6]'
                        }`}
                      >
                        <div className="relative aspect-[3/4] overflow-hidden bg-[#eef2f6]">
                          <img
                            src={asset.imageUrl}
                            alt={asset.title}
                            onClick={(e) => {
                              if (!batchMode) {
                                e.stopPropagation();
                                setPreviewAsset(asset);
                              }
                            }}
                            className="h-full w-full cursor-zoom-in object-cover transition-transform duration-300 group-hover:scale-103"
                          />
                          <span className="absolute left-2 top-2 rounded-full bg-white/92 px-2 py-0.5 text-[13.5px] font-semibold text-[#18181b] shadow-2xs backdrop-blur-xs">
                            {ASSET_KIND_LABELS[asset.kind] ?? '图片'}
                          </span>

                          {batchMode ? (
                            <span
                              className={`absolute right-2 top-2 flex h-5.5 w-5.5 items-center justify-center rounded-full border shadow-sm ${
                                isChecked
                                  ? 'border-[#18181b] bg-[#18181b] text-white'
                                  : 'border-white/90 bg-black/30 text-transparent'
                              }`}
                            >
                              <Check className="h-3.5 w-3.5" />
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPreviewAsset(asset);
                              }}
                              title="大图预览"
                              className="absolute right-2 top-2 flex h-6.5 w-6.5 items-center justify-center rounded-full bg-black/55 text-white opacity-0 backdrop-blur-xs transition-opacity group-hover:opacity-100"
                            >
                              <ZoomIn className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        <div className="space-y-2 p-2.5">
                          <div className="truncate text-[13px] font-medium text-[#18181b]">
                            {asset.title}
                          </div>
                          {!batchMode && (
                            <div className="flex items-center justify-between gap-1">
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onUseAssetAsUnderlay(asset.imageUrl);
                                    onClose();
                                  }}
                                  title="设为参考垫图"
                                  className="flex h-6.5 items-center gap-1 rounded-full bg-[#18181b] px-2 text-[13.5px] font-medium text-white hover:bg-[#27272a]"
                                >
                                  <Pin className="h-2.5 w-2.5 text-[#60a5fa]" />
                                  <span>垫图</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onSendAssetToCanvas(asset.imageUrl, asset.title);
                                    onClose();
                                  }}
                                  title="放入左侧画布"
                                  className="flex h-6.5 items-center gap-1 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-2 text-[13.5px] font-medium text-[#3f3f46] hover:border-[#18181b]"
                                >
                                  <Layers className="h-2.5 w-2.5" />
                                  <span>画布</span>
                                </button>
                              </div>
                              <div className="flex items-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    downloadUrl(
                                      asset.imageUrl,
                                      `${asset.title.replace(/\s+/g, '_')}.png`,
                                    )
                                  }
                                  title="下载原图"
                                  className="flex h-6.5 w-6.5 items-center justify-center rounded-full text-[#71717a] hover:bg-[#f4f3ef] hover:text-[#18181b]"
                                >
                                  <Download className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteAsset(asset.id)}
                                  title="删除资产"
                                  className="flex h-6.5 w-6.5 items-center justify-center rounded-full text-[#64748b] hover:bg-[#fef2f2] hover:text-[#dc2626]"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Drag-and-Drop Overlay Inside Asset Tab */}
        {assetDragOver && (
          <div className="pointer-events-none absolute inset-3 z-40 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#18181b] bg-white/92 backdrop-blur-xs">
            <ImagePlus className="h-9 w-9 text-[#18181b]" />
            <div className="mt-2 text-[14px] font-semibold text-[#18181b]">
              松手即可批量导入到本地图片资产库
            </div>
          </div>
        )}

        {/* Full-Screen Asset Lightbox Preview */}
        {previewAsset && (
          <div
            onClick={() => setPreviewAsset(null)}
            className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black/82 p-6 backdrop-blur-sm"
          >
            <button
              type="button"
              onClick={() => setPreviewAsset(null)}
              className="absolute right-5 top-5 flex h-9 w-9 items-center justify-center rounded-full bg-white/12 text-white hover:bg-white/25"
            >
              <X className="h-4.5 w-4.5" />
            </button>
            <img
              src={previewAsset.imageUrl}
              alt={previewAsset.title}
              onClick={(e) => e.stopPropagation()}
              className="max-h-[72vh] max-w-[85%] rounded-2xl object-contain shadow-2xl"
            />
            <div
              onClick={(e) => e.stopPropagation()}
              className="mt-4 flex flex-wrap items-center justify-center gap-2 rounded-full border border-white/15 bg-[#18181b]/95 px-4 py-2 text-white shadow-xl"
            >
              <span className="max-w-[240px] truncate text-[13.5px] font-medium text-white/85">
                {previewAsset.title}
              </span>
              <button
                type="button"
                onClick={() => {
                  onUseAssetAsUnderlay(previewAsset.imageUrl);
                  onClose();
                }}
                className="flex h-7 items-center gap-1 rounded-full bg-[#c49a5a] px-3 text-[14px] font-semibold text-[#18181b] hover:bg-[#d8b174]"
              >
                <Pin className="h-3 w-3" />
                <span>设为参考垫图</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onSendAssetToCanvas(previewAsset.imageUrl, previewAsset.title);
                  onClose();
                }}
                className="flex h-7 items-center gap-1 rounded-full bg-white/14 px-3 text-[14px] font-medium text-white hover:bg-white/25"
              >
                <Layers className="h-3 w-3" />
                <span>放入画布</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadUrl(
                    previewAsset.imageUrl,
                    `${previewAsset.title.replace(/\s+/g, '_')}.png`,
                  )
                }
                className="flex h-7 items-center gap-1 rounded-full bg-white/14 px-3 text-[14px] font-medium text-white hover:bg-white/25"
              >
                <Download className="h-3 w-3" />
                <span>下载原图</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
