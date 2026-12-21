import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckSquare,
  Clock,
  Code2,
  Copy,
  Download,
  FileUp,
  FolderOpen,
  Grid2X2,
  Grid3X3,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  LayoutGrid,
  Pencil,
  Pin,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import type {
  MediaAssetKind,
  SavedMediaAsset,
  SavedStudioProject,
} from '../services/projectVaultDb';
import { toFullLocalMediaUrl, toLocalThumbUrl } from '../services/localMediaUrl';
import { CONTENT_LANGUAGE_SPECS } from '../types/document';

export interface ProjectsAssetsPageProps {
  initialSection?: 'projects' | 'assets';
  activeProjectId: string;
  projects: SavedStudioProject[];
  assets: SavedMediaAsset[];
  onSwitchProject: (projectId: string) => void;
  onOpenProjectDetail: (projectId: string) => void;
  onCreateNewProject: () => void;
  onDeleteProject: (projectId: string) => void;
  onRenameProject: (projectId: string, nextTitle: string) => Promise<void>;
  onDuplicateProject: (projectId: string) => Promise<void>;
  onImportProjectJson: (file: File) => Promise<void>;
  onImportLocalAssets: (files: File[], kind?: MediaAssetKind) => Promise<void>;
  onUseAssetAsUnderlay: (imageUrl: string) => void;
  onSendAssetToCanvas: (imageUrl: string, title: string) => void;
  onOpenDirector3D?: (imageUrl: string, title: string) => void;
  onDeleteAsset: (assetId: string) => void;
  onBatchDeleteAssets: (assetIds: string[]) => Promise<void>;
}

const ASSET_KIND_META: Array<{ id: MediaAssetKind; label: string; badgeBg: string; badgeText: string }> = [
  { id: 'generated_suite', label: '主图成片', badgeBg: 'bg-[#eff6ff]', badgeText: 'text-[#1d4ed8]' },
  { id: 'detail_slice', label: '详情页成片', badgeBg: 'bg-[#ecfdf5]', badgeText: 'text-[#047857]' },
  { id: 'flow_single', label: '灵感单图', badgeBg: 'bg-[#f5f3ff]', badgeText: 'text-[#6d28d9]' },
  { id: 'uploaded_product', label: '商品原图', badgeBg: 'bg-[#f3f5f8]', badgeText: 'text-[#3f3f46]' },
  { id: 'brand_kv', label: '品牌海报 / DNA', badgeBg: 'bg-[#fef3c7]', badgeText: 'text-[#b45309]' },
  { id: 'chat_underlay', label: '场景垫图', badgeBg: 'bg-[#fff1f2]', badgeText: 'text-[#be123c]' },
  { id: 'mcp_remote', label: 'MCP 远程', badgeBg: 'bg-[#ecfeff]', badgeText: 'text-[#0e7490]' },
];

const ASSET_KIND_MAP = Object.fromEntries(ASSET_KIND_META.map((m) => [m.id, m])) as Record<
  MediaAssetKind,
  (typeof ASSET_KIND_META)[number]
>;

function formatRelativeTime(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return '刚刚保存';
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

function extractProjectCollageThumbs(proj: SavedStudioProject): string[] {
  const out: string[] = [];
  const pushUnique = (u?: string) => {
    if (!u || u.startsWith('data:image/svg+xml') || out.includes(u)) return;
    out.push(u);
  };
  for (const page of proj.suitePages ?? []) {
    const raster = page.layers.find((l) => l.type === 'raster' && l.imageDataUrl)?.imageDataUrl;
    pushUnique(raster);
    if (out.length >= 3) break;
  }
  if (out.length < 3) {
    pushUnique(proj.coverThumbUrl);
  }
  if (out.length < 3) {
    for (const ref of proj.productBrief?.referenceImageUrls ?? []) {
      pushUnique(ref);
      if (out.length >= 3) break;
    }
  }
  return out.slice(0, 3);
}

export const ProjectsAssetsPage: React.FC<ProjectsAssetsPageProps> = ({
  initialSection = 'projects',
  activeProjectId,
  projects,
  assets,
  onSwitchProject,
  onOpenProjectDetail,
  onCreateNewProject,
  onDeleteProject,
  onRenameProject,
  onDuplicateProject,
  onImportProjectJson,
  onImportLocalAssets,
  onUseAssetAsUnderlay,
  onSendAssetToCanvas,
  onOpenDirector3D,
  onDeleteAsset,
  onBatchDeleteAssets,
}) => {
  const [section, setSection] = useState<'projects' | 'assets'>(initialSection);
  const [projectFilter, setProjectFilter] = useState<'all' | 'with_detail' | 'main_only'>('all');
  const [assetKindFilter, setAssetKindFilter] = useState<'all' | MediaAssetKind>('all');
  const [assetProjectScope, setAssetProjectScope] = useState<string>('all');
  const [density, setDensity] = useState<'comfortable' | 'compact'>('comfortable');
  const [searchQuery, setSearchQuery] = useState('');
  const [renamingProjectId, setRenamingProjectId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [batchMode, setBatchMode] = useState(false);
  const [selectedAssetIds, setSelectedAssetIds] = useState<Set<string>>(new Set());
  const [previewAsset, setPreviewAsset] = useState<SavedMediaAsset | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const assetUploadRef = useRef<HTMLInputElement>(null);
  const projectImportRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const assetCountsByKind = useMemo(() => {
    const counts: Record<string, number> = { all: assets.length };
    for (const m of ASSET_KIND_META) counts[m.id] = 0;
    for (const a of assets) {
      counts[a.kind] = (counts[a.kind] ?? 0) + 1;
    }
    return counts;
  }, [assets]);

  const projectsWithDetailCount = useMemo(
    () =>
      projects.filter((p) => Boolean(p.detailPage?.sections?.length || p.detailPage?.html)).length,
    [projects],
  );

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects.filter((p) => {
      const hasDetail = Boolean(p.detailPage?.sections?.length || p.detailPage?.html);
      if (projectFilter === 'with_detail' && !hasDetail) return false;
      if (projectFilter === 'main_only' && hasDetail) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        (p.industryLabel ?? '').toLowerCase().includes(q) ||
        (p.productBrief?.brandDna?.brandName ?? '').toLowerCase().includes(q) ||
        (p.productBrief?.productName ?? '').toLowerCase().includes(q)
      );
    });
  }, [projects, projectFilter, searchQuery]);

  const filteredAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return assets.filter((a) => {
      if (assetKindFilter !== 'all' && a.kind !== assetKindFilter) return false;
      if (assetProjectScope !== 'all' && a.projectId !== assetProjectScope) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        (a.projectTitle ?? '').toLowerCase().includes(q)
      );
    });
  }, [assets, assetKindFilter, assetProjectScope, searchQuery]);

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
    for (const a of list) {
      downloadUrl(a.imageUrl, `${a.title.replace(/\s+/g, '_')}.png`);
      await new Promise((r) => window.setTimeout(r, 150));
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
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          e.stopPropagation();
          setDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget || e.currentTarget === e.target) {
          setDragOver(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragOver(false);
        const files = Array.from(e.dataTransfer.files).filter(
          (f) => f.type.startsWith('image/') || /\.(heic|heif|jpg|jpeg|png|webp)$/i.test(f.name),
        );
        if (files.length > 0) {
          setSection('assets');
          void onImportLocalAssets(
            files,
            assetKindFilter === 'all' ? 'uploaded_product' : assetKindFilter,
          );
        }
      }}
      className="relative flex min-h-0 flex-1 overflow-hidden bg-[#f8f9fb]"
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
            setSection('assets');
            void onImportLocalAssets(
              files,
              assetKindFilter === 'all' ? 'uploaded_product' : assetKindFilter,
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

      {/* ==================== LEFT NAVIGATION RAIL (CANVA + EAGLE STYLE) ==================== */}
      <aside className="flex w-64 shrink-0 flex-col border-r border-[#e5e7eb] bg-white">
        {/* Primary Creation CTA */}
        <div className="space-y-2 border-b border-[#eef2f6] p-4">
          <button
            type="button"
            onClick={onCreateNewProject}
            className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-[#18181b] text-[13.5px] font-semibold text-white shadow-xs transition-colors hover:bg-[#27272a]"
          >
            <Plus className="h-4 w-4 text-[#60a5fa]" />
            <span>新建商品项目</span>
          </button>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => assetUploadRef.current?.click()}
              className="flex h-8.5 items-center justify-center gap-1 rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] text-[12px] font-medium text-[#27272a] hover:border-[#18181b] hover:bg-white"
            >
              <ImagePlus className="h-3.5 w-3.5 text-[#2563eb]" />
              <span>导入图片</span>
            </button>
            <button
              type="button"
              onClick={() => projectImportRef.current?.click()}
              className="flex h-8.5 items-center justify-center gap-1 rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] text-[12px] font-medium text-[#27272a] hover:border-[#18181b] hover:bg-white"
            >
              <FileUp className="h-3.5 w-3.5 text-[#52525b]" />
              <span>导入备份</span>
            </button>
          </div>
        </div>

        {/* Scrollable Space Switcher & Smart Filters */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-4">
          {/* Core Spaces */}
          <div className="space-y-1">
            <div className="px-2.5 pb-1 text-[11.5px] font-semibold tracking-wider text-[#94a3b8]">
              工作空间
            </div>
            <button
              type="button"
              onClick={() => {
                setSection('projects');
                setBatchMode(false);
              }}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-[13.5px] font-semibold transition-all ${
                section === 'projects'
                  ? 'bg-[#18181b] text-white shadow-xs'
                  : 'text-[#3f3f46] hover:bg-[#f3f5f8] hover:text-[#18181b]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <FolderOpen
                  className={`h-4 w-4 ${section === 'projects' ? 'text-[#60a5fa]' : 'text-[#52525b]'}`}
                />
                <span>商品项目库</span>
              </span>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[11.5px] ${
                  section === 'projects'
                    ? 'bg-white/15 text-white'
                    : 'bg-[#f3f5f8] text-[#52525b]'
                }`}
              >
                {projects.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSection('assets');
                setAssetKindFilter('all');
                setAssetProjectScope('all');
              }}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-[13.5px] font-semibold transition-all ${
                section === 'assets' && assetKindFilter === 'all' && assetProjectScope === 'all'
                  ? 'bg-[#18181b] text-white shadow-xs'
                  : 'text-[#3f3f46] hover:bg-[#f3f5f8] hover:text-[#18181b]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <ImageIcon
                  className={`h-4 w-4 ${
                    section === 'assets' && assetKindFilter === 'all' && assetProjectScope === 'all'
                      ? 'text-[#60a5fa]'
                      : 'text-[#52525b]'
                  }`}
                />
                <span>全部图片资产</span>
              </span>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[11.5px] ${
                  section === 'assets' && assetKindFilter === 'all' && assetProjectScope === 'all'
                    ? 'bg-white/15 text-white'
                    : 'bg-[#f3f5f8] text-[#52525b]'
                }`}
              >
                {assets.length}
              </span>
            </button>
          </div>

          {/* Smart Asset Category Tree */}
          <div className="space-y-0.5">
            <div className="px-2.5 pb-1 text-[11.5px] font-semibold tracking-wider text-[#94a3b8]">
              资产智能分类
            </div>
            {ASSET_KIND_META.map((cat) => {
              const count = assetCountsByKind[cat.id] ?? 0;
              const active = section === 'assets' && assetKindFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setSection('assets');
                    setAssetKindFilter(cat.id);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-[13px] transition-colors ${
                    active
                      ? 'bg-[#eff6ff] font-semibold text-[#1d4ed8]'
                      : 'text-[#52525b] hover:bg-[#f3f5f8] hover:text-[#18181b]'
                  }`}
                >
                  <span className="truncate">{cat.label}</span>
                  <span
                    className={`font-mono text-[11.5px] ${
                      active ? 'text-[#2563eb]' : 'text-[#94a3b8]'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Filter Assets by Specific SKU Project */}
          {projects.length > 0 && (
            <div className="space-y-0.5">
              <div className="px-2.5 pb-1 text-[11.5px] font-semibold tracking-wider text-[#94a3b8]">
                按商品项目看素材
              </div>
              {projects.slice(0, 8).map((proj) => {
                const active = section === 'assets' && assetProjectScope === proj.id;
                const projAssetsCount = assets.filter((a) => a.projectId === proj.id).length;
                return (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => {
                      setSection('assets');
                      setAssetKindFilter('all');
                      setAssetProjectScope(active ? 'all' : proj.id);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-1.5 text-left text-[12.5px] transition-colors ${
                      active
                        ? 'bg-[#eff6ff] font-semibold text-[#1d4ed8]'
                        : 'text-[#52525b] hover:bg-[#f3f5f8] hover:text-[#18181b]'
                    }`}
                  >
                    <span className="truncate">{proj.title}</span>
                    {projAssetsCount > 0 && (
                      <span className="shrink-0 font-mono text-[11px] text-[#94a3b8]">
                        {projAssetsCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Bottom Local Storage Assurance Card */}
        <div className="border-t border-[#eef2f6] bg-[#f8f9fb]/70 p-3.5">
          <div className="flex items-start gap-2 text-[11.5px] text-[#64748b]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#10b981]" />
            <div>
              <div className="font-semibold text-[#18181b]">本机隐私仓库 · 实时保存</div>
              <div className="mt-0.5 leading-snug">
                {projects.length} 个商品套图（{projectsWithDetailCount} 套含详情页）· {assets.length} 张素材
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* ==================== RIGHT AIRY GALLERY WORKSPACE ==================== */}
      <main className="atelier-canvas-dotgrid flex min-h-0 flex-1 flex-col overflow-hidden">
        {/* Sticky Top Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5e7eb] bg-white/94 px-6 py-3.5 backdrop-blur-md">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-[17px] font-bold tracking-tight text-[#18181b]">
                {section === 'projects'
                  ? '商品项目库（主图 + 详情页成套归档）'
                  : assetKindFilter === 'all'
                    ? '全部图片资产库'
                    : `图片资产 · ${ASSET_KIND_MAP[assetKindFilter]?.label ?? ''}`}
              </h1>
              {section === 'assets' && assetProjectScope !== 'all' && (
                <button
                  type="button"
                  onClick={() => setAssetProjectScope('all')}
                  className="inline-flex items-center gap-1 rounded-full bg-[#eff6ff] px-2.5 py-0.5 text-[12px] font-semibold text-[#1d4ed8] hover:bg-[#dbeafe]"
                >
                  <span>
                    项目：{projects.find((p) => p.id === assetProjectScope)?.title ?? '已筛选'}
                  </span>
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
            <p className="mt-0.5 text-[12.5px] text-[#71717a]">
              {section === 'projects'
                ? '每个商品自动打包保存全部主图、6 屏详情页、品牌 DNA 与原图，点击即可接续创作'
                : '支持直接把本地照片拖入此页面归档，任意素材可一键进画布精修、设为垫图或进 3D 导演台'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Search Input */}
            <div className="flex h-9 w-56 items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3.5 focus-within:border-[#2563eb] focus-within:bg-white">
              <Search className="h-3.5 w-3.5 text-[#64748b]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={section === 'projects' ? '搜索商品名/行业/品牌...' : '搜索图片名称/来源...'}
                className="min-w-0 flex-1 bg-transparent text-[13px] text-[#18181b] outline-none placeholder:text-[#94a3b8]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-[#94a3b8] hover:text-[#18181b]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {section === 'projects' ? (
              <div className="flex items-center rounded-full border border-[#e5e7eb] bg-[#f8f9fb] p-0.5 text-[12.5px]">
                {(
                  [
                    ['all', `全部 (${projects.length})`],
                    ['with_detail', `含详情页 (${projectsWithDetailCount})`],
                    ['main_only', '仅主图'],
                  ] as const
                ).map(([fid, label]) => (
                  <button
                    key={fid}
                    type="button"
                    onClick={() => setProjectFilter(fid)}
                    className={`rounded-full px-3 py-1 font-medium transition-all ${
                      projectFilter === fid
                        ? 'bg-white font-semibold text-[#18181b] shadow-2xs'
                        : 'text-[#64748b] hover:text-[#18181b]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            ) : (
              <>
                <div className="flex items-center rounded-full border border-[#e5e7eb] bg-[#f8f9fb] p-0.5">
                  <button
                    type="button"
                    title="大图舒适视图"
                    onClick={() => setDensity('comfortable')}
                    className={`flex h-7 w-7 items-center justify-center rounded-full ${
                      density === 'comfortable'
                        ? 'bg-white text-[#18181b] shadow-2xs'
                        : 'text-[#71717a] hover:text-[#18181b]'
                    }`}
                  >
                    <Grid2X2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="紧凑高密度视图"
                    onClick={() => setDensity('compact')}
                    className={`flex h-7 w-7 items-center justify-center rounded-full ${
                      density === 'compact'
                        ? 'bg-white text-[#18181b] shadow-2xs'
                        : 'text-[#71717a] hover:text-[#18181b]'
                    }`}
                  >
                    <Grid3X3 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setBatchMode((v) => !v);
                    setSelectedAssetIds(new Set());
                  }}
                  className={`flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors ${
                    batchMode
                      ? 'border-[#18181b] bg-[#18181b] text-white'
                      : 'border-[#e5e7eb] bg-white text-[#27272a] hover:border-[#18181b]'
                  }`}
                >
                  <CheckSquare className="h-3.5 w-3.5" />
                  <span>{batchMode ? '退出批量' : '批量管理'}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Batch Action Bar (Visible in Asset Batch Mode) */}
        {section === 'assets' && batchMode && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#dbeafe] bg-[#eff6ff] px-6 py-2.5 text-[13px]">
            <div className="flex items-center gap-3">
              <span className="font-semibold text-[#1d4ed8]">
                已勾选 {selectedAssetIds.size} / {filteredAssets.length} 张图片
              </span>
              <button
                type="button"
                onClick={() => setSelectedAssetIds(new Set(filteredAssets.map((a) => a.id)))}
                className="font-medium text-[#2563eb] hover:underline"
              >
                全选当前列表
              </button>
              {selectedAssetIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedAssetIds(new Set())}
                  className="text-[#64748b] hover:text-[#18181b]"
                >
                  清空勾选
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={selectedAssetIds.size === 0}
                onClick={() => void handleBatchDownload()}
                className="flex h-8 items-center gap-1.5 rounded-full bg-[#18181b] px-4 text-[12.5px] font-semibold text-white hover:bg-[#27272a] disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                <span>批量下载</span>
              </button>
              <button
                type="button"
                disabled={selectedAssetIds.size === 0}
                onClick={() => void handleBatchDelete()}
                className="flex h-8 items-center gap-1.5 rounded-full bg-[#dc2626] px-4 text-[12.5px] font-semibold text-white hover:bg-[#b91c1c] disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>批量删除</span>
              </button>
            </div>
          </div>
        )}

        {/* ==================== SCROLLABLE CONTENT STAGE ==================== */}
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          {section === 'projects' ? (
            filteredProjects.length === 0 ? (
              <div className="mx-auto mt-14 flex max-w-md flex-col items-center rounded-3xl border border-dashed border-[#cbd5e1] bg-white p-10 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f3f5f8] text-[#64748b]">
                  <FolderOpen className="h-6 w-6" />
                </div>
                <h2 className="mt-4 text-[16px] font-semibold text-[#18181b]">
                  {searchQuery ? '没有找到匹配的商品项目' : '还没有已归档的商品项目'}
                </h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-[#71717a]">
                  在「电商工坊」拖入商品照片并生成主图或详情页，系统会自动为你打包存档在这里。
                </p>
                <button
                  type="button"
                  onClick={onCreateNewProject}
                  className="mt-5 flex h-9.5 items-center gap-1.5 rounded-full bg-[#18181b] px-5 text-[13px] font-semibold text-white hover:bg-[#27272a]"
                >
                  <Plus className="h-4 w-4 text-[#60a5fa]" />
                  <span>立即新建商品项目</span>
                </button>
              </div>
            ) : (
              <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {filteredProjects.map((proj) => {
                  const isActive = proj.id === activeProjectId;
                  const hasDetail = Boolean(
                    proj.detailPage?.sections?.length || proj.detailPage?.html,
                  );
                  const thumbs = extractProjectCollageThumbs(proj);
                  const dnaName = proj.productBrief?.brandDna?.brandName;
                  const langShort =
                    CONTENT_LANGUAGE_SPECS[proj.productBrief?.targetLanguage ?? 'zh']?.shortLabel;
                  const isRenaming = renamingProjectId === proj.id;

                  return (
                    <article
                      key={proj.id}
                      className={`group flex flex-col overflow-hidden rounded-2xl border bg-white transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_36px_rgba(15,23,42,0.08)] ${
                        isActive
                          ? 'border-[#2563eb] ring-2 ring-[#2563eb]/15 shadow-[0_10px_28px_rgba(37,99,235,0.08)]'
                          : 'border-[#e5e7eb] shadow-[0_4px_16px_rgba(15,23,42,0.03)]'
                      }`}
                    >
                      {/* Top Bento Collage Storyboard Cover */}
                      <div
                        onClick={() => onSwitchProject(proj.id)}
                        className="relative aspect-[16/10] cursor-pointer overflow-hidden border-b border-[#eef2f6] bg-[#eef2f6]"
                      >
                        {thumbs.length >= 3 ? (
                          <div className="grid h-full w-full grid-cols-3 gap-0.5 bg-white">
                            <div className="col-span-2 h-full overflow-hidden bg-[#eef2f6]">
                              <img
                                src={toLocalThumbUrl(thumbs[0], 480)}
                                alt={proj.title}
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-104"
                              />
                            </div>
                            <div className="grid h-full grid-rows-2 gap-0.5">
                              <img
                                src={toLocalThumbUrl(thumbs[1], 360)}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover"
                              />
                              <img
                                src={toLocalThumbUrl(thumbs[2], 360)}
                                alt=""
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover"
                              />
                            </div>
                          </div>
                        ) : thumbs.length === 2 ? (
                          <div className="grid h-full w-full grid-cols-2 gap-0.5 bg-white">
                            <img src={toLocalThumbUrl(thumbs[0], 480)} alt={proj.title} loading="lazy" decoding="async" className="h-full w-full object-cover" />
                            <img src={toLocalThumbUrl(thumbs[1], 480)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                          </div>
                        ) : thumbs.length === 1 ? (
                          <img
                            src={toLocalThumbUrl(thumbs[0], 480)}
                            alt={proj.title}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-104"
                          />
                        ) : (
                          <div className="flex h-full flex-col items-center justify-center text-[#94a3b8]">
                            <LayoutGrid className="h-7 w-7 opacity-40" />
                            <span className="mt-1.5 text-[12px]">空白项目草稿</span>
                          </div>
                        )}

                        {/* Top-Left Status Pills */}
                        <div className="pointer-events-none absolute left-2.5 top-2.5 flex flex-wrap items-center gap-1.5">
                          {isActive && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#2563eb] px-2.5 py-0.5 text-[11.5px] font-semibold text-white shadow-sm">
                              <Check className="h-3 w-3" />
                              <span>当前项目</span>
                            </span>
                          )}
                          {hasDetail && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#18181b]/88 px-2.5 py-0.5 text-[11.5px] font-semibold text-[#34d399] shadow-sm backdrop-blur-xs">
                              <Code2 className="h-3 w-3" />
                              <span>含 6 屏详情页</span>
                            </span>
                          )}
                        </div>

                        {/* Top-Right Hover Utility Icons */}
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute right-2.5 top-2.5 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100"
                        >
                          <button
                            type="button"
                            title="重命名项目"
                            onClick={() => {
                              setRenamingProjectId(proj.id);
                              setRenameDraft(proj.title);
                            }}
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-white/94 text-[#3f3f46] shadow-xs hover:bg-[#18181b] hover:text-white"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="复制为新项目副本"
                            onClick={() => void onDuplicateProject(proj.id)}
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-white/94 text-[#3f3f46] shadow-xs hover:bg-[#18181b] hover:text-white"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="导出项目 .json 备份"
                            onClick={() => exportProjectBackupJson(proj)}
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-white/94 text-[#3f3f46] shadow-xs hover:bg-[#18181b] hover:text-white"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="删除项目"
                            onClick={() => onDeleteProject(proj.id)}
                            className="flex h-7 w-7 items-center justify-center rounded-full bg-white/94 text-[#dc2626] shadow-xs hover:bg-[#dc2626] hover:text-white"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Card Body */}
                      <div className="flex flex-1 flex-col justify-between p-4">
                        <div>
                          {isRenaming ? (
                            <input
                              type="text"
                              autoFocus
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              onBlur={() => void commitRename(proj.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void commitRename(proj.id);
                                if (e.key === 'Escape') setRenamingProjectId(null);
                              }}
                              className="h-8 w-full rounded-lg border border-[#2563eb] bg-[#f8f9fb] px-2.5 text-[14px] font-semibold text-[#18181b] outline-none"
                            />
                          ) : (
                            <h3 className="truncate text-[14.5px] font-bold text-[#18181b]">
                              {proj.title}
                            </h3>
                          )}

                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11.5px]">
                            <span className="rounded-full bg-[#f3f5f8] px-2 py-0.5 font-medium text-[#3f3f46]">
                              {proj.suitePages.length} 张主图
                            </span>
                            {proj.industryLabel && (
                              <span className="max-w-[140px] truncate rounded-full bg-[#eff6ff] px-2 py-0.5 font-medium text-[#1d4ed8]">
                                {proj.industryLabel}
                              </span>
                            )}
                            {dnaName && (
                              <span className="max-w-[130px] truncate rounded-full bg-[#fef3c7]/80 px-2 py-0.5 font-medium text-[#92400e]">
                                {dnaName.replace(/^默认品牌 DNA · /, '')}
                              </span>
                            )}
                            {langShort && proj.productBrief?.targetLanguage && proj.productBrief.targetLanguage !== 'zh' && (
                              <span className="rounded-full bg-[#f5f3ff] px-2 py-0.5 font-semibold text-[#6d28d9]">
                                {langShort}
                              </span>
                            )}
                          </div>

                          <div className="mt-2 flex items-center gap-1 text-[12px] text-[#94a3b8]">
                            <Clock className="h-3 w-3" />
                            <span>{formatRelativeTime(proj.updatedAt)}</span>
                          </div>
                        </div>

                        {/* Quick Launch Footer */}
                        <div className="mt-3.5 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSwitchProject(proj.id)}
                            className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#18181b] text-[13px] font-semibold text-white transition-colors hover:bg-[#27272a]"
                          >
                            <Layers className="h-3.5 w-3.5 text-[#60a5fa]" />
                            <span>{isActive ? '回到本品套图' : '打开继续编辑'}</span>
                          </button>
                          {hasDetail && (
                            <button
                              type="button"
                              onClick={() => onOpenProjectDetail(proj.id)}
                              className="flex h-9 items-center justify-center gap-1 rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[12.5px] font-semibold text-[#18181b] hover:border-[#2563eb] hover:bg-[#eff6ff] hover:text-[#1d4ed8]"
                            >
                              <Code2 className="h-3.5 w-3.5 text-[#2563eb]" />
                              <span>详情页</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )
          ) : filteredAssets.length === 0 ? (
            <div className="mx-auto mt-14 flex max-w-md flex-col items-center rounded-3xl border border-dashed border-[#cbd5e1] bg-white p-10 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#eff6ff] text-[#2563eb]">
                <Upload className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-[16px] font-semibold text-[#18181b]">
                {searchQuery ? '没有找到匹配的图片素材' : '当前分类还没有图片资产'}
              </h2>
              <p className="mt-1.5 text-[13px] leading-relaxed text-[#71717a]">
                可以直接把本地图片拖到这个页面批量归档，所有生成的主图、单图和原图也会自动沉淀在这里。
              </p>
              <button
                type="button"
                onClick={() => assetUploadRef.current?.click()}
                className="mt-5 flex h-9.5 items-center gap-1.5 rounded-full bg-[#18181b] px-5 text-[13px] font-semibold text-white hover:bg-[#27272a]"
              >
                <ImagePlus className="h-4 w-4 text-[#60a5fa]" />
                <span>导入本地图片素材</span>
              </button>
            </div>
          ) : (
            <div
              className={`mx-auto grid max-w-[1520px] gap-4 ${
                density === 'compact'
                  ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6'
                  : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5'
              }`}
            >
              {filteredAssets.map((asset) => {
                const selected = selectedAssetIds.has(asset.id);
                const meta = ASSET_KIND_MAP[asset.kind] ?? {
                  label: '图片素材',
                  badgeBg: 'bg-[#f3f5f8]',
                  badgeText: 'text-[#3f3f46]',
                };
                return (
                  <article
                    key={asset.id}
                    onClick={() => {
                      if (batchMode) toggleAssetSelection(asset.id);
                      else setPreviewAsset(asset);
                    }}
                    className={`group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl border bg-white transition-all hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(15,23,42,0.08)] ${
                      selected
                        ? 'border-[#2563eb] ring-2 ring-[#2563eb]/25'
                        : 'border-[#e5e7eb] shadow-[0_3px_12px_rgba(15,23,42,0.03)]'
                    }`}
                  >
                    <div className="relative aspect-[3/4] overflow-hidden bg-[#eef2f6]">
                      <img
                        src={toLocalThumbUrl(asset.imageUrl, 480)}
                        alt={asset.title}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-104"
                      />

                      {/* Top-Left Category Badge or Checkbox */}
                      <div className="absolute left-2 top-2 flex items-center gap-1.5">
                        {batchMode ? (
                          <span
                            className={`flex h-6 w-6 items-center justify-center rounded-full border shadow-sm ${
                              selected
                                ? 'border-[#2563eb] bg-[#2563eb] text-white'
                                : 'border-white/80 bg-black/35 text-transparent'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        ) : (
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold shadow-xs backdrop-blur-md ${meta.badgeBg} ${meta.badgeText}`}
                          >
                            {meta.label}
                          </span>
                        )}
                      </div>

                      {/* Hover Quick Action Bar */}
                      {!batchMode && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute inset-x-2 bottom-2 flex flex-wrap items-center justify-center gap-1 rounded-xl bg-[#18181b]/88 p-1.5 opacity-0 backdrop-blur-md transition-opacity group-hover:opacity-100"
                        >
                          <button
                            type="button"
                            onClick={() => onSendAssetToCanvas(asset.imageUrl, asset.title)}
                            className="rounded-lg bg-white px-2 py-1 text-[11.5px] font-semibold text-[#18181b] hover:bg-[#eff6ff] hover:text-[#1d4ed8]"
                          >
                            精修
                          </button>
                          <button
                            type="button"
                            onClick={() => onUseAssetAsUnderlay(asset.imageUrl)}
                            className="rounded-lg bg-white/15 px-2 py-1 text-[11.5px] font-medium text-white hover:bg-white/25"
                          >
                            设为垫图
                          </button>
                          {onOpenDirector3D && (
                            <button
                              type="button"
                              onClick={() => onOpenDirector3D(asset.imageUrl, asset.title)}
                              className="rounded-lg bg-white/15 px-2 py-1 text-[11.5px] font-medium text-[#93c5fd] hover:bg-white/25"
                            >
                              3D打光
                            </button>
                          )}
                          <button
                            type="button"
                            title="放大查看"
                            onClick={() => setPreviewAsset(asset)}
                            className="flex h-6.5 w-6.5 items-center justify-center rounded-lg bg-white/15 text-white hover:bg-white/25"
                          >
                            <ZoomIn className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="下载"
                            onClick={() =>
                              downloadUrl(asset.imageUrl, `${asset.title.replace(/\s+/g, '_')}.png`)
                            }
                            className="flex h-6.5 w-6.5 items-center justify-center rounded-lg bg-white/15 text-white hover:bg-white/25"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="删除"
                            onClick={() => onDeleteAsset(asset.id)}
                            className="flex h-6.5 w-6.5 items-center justify-center rounded-lg bg-white/15 text-[#fca5a5] hover:bg-[#dc2626] hover:text-white"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="px-3 py-2.5">
                      <div className="truncate text-[12.5px] font-semibold text-[#18181b]">
                        {asset.title}
                      </div>
                      <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-[#94a3b8]">
                        <span className="truncate">{asset.projectTitle || '独立素材'}</span>
                        <span className="shrink-0">{formatRelativeTime(asset.createdAt)}</span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* Drag-and-Drop Full-Page Import Overlay */}
      {dragOver && (
        <div className="pointer-events-none absolute inset-4 z-40 flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-[#2563eb] bg-white/92 backdrop-blur-md">
          <Upload className="h-9 w-9 text-[#2563eb]" />
          <p className="mt-2.5 text-[15px] font-semibold text-[#18181b]">
            松手即可批量导入图片到资产库
          </p>
          <p className="mt-1 text-[12.5px] text-[#64748b]">支持 PNG / JPG / WebP / HEIC 多图拖入</p>
        </div>
      )}

      {/* Pro Split-Pane Asset Lightbox Inspector */}
      {previewAsset && (
        <div
          onClick={() => setPreviewAsset(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-[980px] flex-col overflow-hidden rounded-3xl border border-[#e5e7eb] bg-white shadow-2xl md:flex-row"
          >
            <div className="flex min-h-[340px] flex-1 items-center justify-center bg-[#0f1115] p-6">
              <img
                src={toFullLocalMediaUrl(previewAsset.imageUrl)}
                alt={previewAsset.title}
                className="max-h-[76vh] max-w-full rounded-xl object-contain shadow-lg"
              />
            </div>

            <div className="flex w-full shrink-0 flex-col justify-between border-t border-[#e5e7eb] bg-white p-5 md:w-76 md:border-l md:border-t-0">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${
                      ASSET_KIND_MAP[previewAsset.kind]?.badgeBg ?? 'bg-[#f3f5f8]'
                    } ${ASSET_KIND_MAP[previewAsset.kind]?.badgeText ?? 'text-[#3f3f46]'}`}
                  >
                    {ASSET_KIND_MAP[previewAsset.kind]?.label ?? '图片资产'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewAsset(null)}
                    className="flex h-7 w-7 items-center justify-center rounded-full text-[#64748b] hover:bg-[#f3f5f8] hover:text-[#18181b]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <h3 className="mt-3 text-[15px] font-bold leading-snug text-[#18181b]">
                  {previewAsset.title}
                </h3>

                <div className="mt-3 space-y-1.5 rounded-2xl bg-[#f8f9fb] p-3 text-[12px] text-[#52525b]">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#94a3b8]">归属项目</span>
                    <span className="truncate font-medium text-[#18181b]">
                      {previewAsset.projectTitle || '独立图片资产'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#94a3b8]">保存时间</span>
                    <span className="font-medium text-[#18181b]">
                      {new Date(previewAsset.createdAt).toLocaleString('zh-CN')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-5 space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    onSendAssetToCanvas(previewAsset.imageUrl, previewAsset.title);
                    setPreviewAsset(null);
                  }}
                  className="flex h-9.5 w-full items-center justify-center gap-1.5 rounded-xl bg-[#18181b] text-[13px] font-semibold text-white hover:bg-[#27272a]"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#60a5fa]" />
                  <span>发送到画布精修 / 局部重绘</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUseAssetAsUnderlay(previewAsset.imageUrl);
                    setPreviewAsset(null);
                  }}
                  className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-[#bfdbfe] bg-[#eff6ff] text-[13px] font-semibold text-[#1d4ed8] hover:bg-[#dbeafe]"
                >
                  <Pin className="h-3.5 w-3.5" />
                  <span>设为场景参考垫图</span>
                </button>
                {onOpenDirector3D && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenDirector3D(previewAsset.imageUrl, previewAsset.title);
                      setPreviewAsset(null);
                    }}
                    className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-[#e5e7eb] bg-white text-[13px] font-medium text-[#18181b] hover:border-[#18181b]"
                  >
                    <Sun className="h-3.5 w-3.5 text-[#2563eb]" />
                    <span>打开 3D 导演台打光/换机位</span>
                  </button>
                )}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      downloadUrl(
                        previewAsset.imageUrl,
                        `${previewAsset.title.replace(/\s+/g, '_')}.png`,
                      )
                    }
                    className="flex h-8.5 items-center justify-center gap-1 rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] text-[12.5px] font-medium text-[#27272a] hover:border-[#18181b]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>下载原图</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteAsset(previewAsset.id);
                      setPreviewAsset(null);
                    }}
                    className="flex h-8.5 items-center justify-center gap-1 rounded-xl border border-[#fecaca] bg-[#fef2f2] text-[12.5px] font-medium text-[#dc2626] hover:bg-[#fee2e2]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>删除素材</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
