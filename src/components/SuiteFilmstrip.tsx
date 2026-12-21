import React, { useMemo } from 'react';
import { Copy, LayoutGrid, Plus, Trash2 } from 'lucide-react';
import { useStudioStore } from '../store/studioStore';
import { getSuiteRoleSpec, type SuiteRole } from '../types/document';
import { SuiteDocumentPreview } from './SuiteDocumentPreview';

interface SuiteFilmstripProps {
  onFitToScreen: () => void;
}

const SHORT_TAB_NAMES: Partial<Record<SuiteRole, string>> = {
  hero_cover: '主图',
  macro_detail: '细节',
  model_wearing: '场景',
  gift_scene: '礼盒',
  promo_poster: '海报',
  white_bg_clean: '白底',
  size_scale: '尺寸',
  multi_angle: '多角度',
  flat_lay_styling: '平拍',
  ingredient_texture: '材质',
  lifestyle_outdoor: '户外',
  comparison_effect: '亮点',
  custom: '自定义',
};

export const SuiteFilmstrip: React.FC<SuiteFilmstripProps> = () => {
  const doc = useStudioStore((s) => s.document);
  const suitePages = useStudioStore((s) => s.suitePages);
  const activePageIndex = useStudioStore((s) => s.activePageIndex);
  const switchSuitePage = useStudioStore((s) => s.switchSuitePage);
  const addBlankOrClonedSuitePage = useStudioStore((s) => s.addBlankOrClonedSuitePage);
  const deleteSuitePage = useStudioStore((s) => s.deleteSuitePage);
  const setCanvaViewMode = useStudioStore((s) => s.setCanvaViewMode);

  const syncedPages = useMemo(() => {
    if (suitePages.length === 0) return [doc];
    return suitePages.map((p, idx) => (idx === activePageIndex ? doc : p));
  }, [suitePages, activePageIndex, doc]);

  return (
    <div
      className="flex h-15 shrink-0 select-none items-center justify-between gap-3 border-t border-[#e5e7eb] bg-white px-4"
      aria-label="页面切换栏"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-1">
        {syncedPages.map((page, idx) => {
          const isActive = idx === activePageIndex;
          const role: SuiteRole = page.suiteRole ?? 'custom';
          const shortName =
            SHORT_TAB_NAMES[role] ?? getSuiteRoleSpec(role).shortTitleZh ?? '页面';

          return (
            <div
              key={page.id}
              onClick={() => switchSuitePage(idx)}
              className={`group relative flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-xl border px-2 transition-all ${
                isActive
                  ? 'border-[#18181b] bg-[#f8f9fb] ring-1 ring-[#18181b]'
                  : 'border-[#e5e7eb] bg-white hover:border-[#b8b4a6]'
              }`}
            >
              <div className="w-7 shrink-0 overflow-hidden rounded border border-black/8">
                <SuiteDocumentPreview doc={page} />
              </div>

              <div className="flex flex-col pr-1">
                <div className="flex items-center gap-1">
                  <span className="font-mono text-[13.5px] font-bold text-[#64748b]">
                    {idx + 1}
                  </span>
                  <span className="text-[13px] font-semibold text-[#18181b]">
                    {shortName}
                  </span>
                </div>
              </div>

              <div
                className="hidden items-center gap-0.5 pl-0.5 group-hover:flex"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => {
                    switchSuitePage(idx);
                    addBlankOrClonedSuitePage({ cloneCurrent: true });
                  }}
                  title="复制此页"
                  className="rounded p-1 text-[#71717a] hover:bg-[#f4f3ef] hover:text-[#18181b]"
                >
                  <Copy className="h-3 w-3" />
                </button>
                {syncedPages.length > 1 && (
                  <button
                    type="button"
                    onClick={() => deleteSuitePage(idx)}
                    title="删除此页"
                    className="rounded p-1 text-[#71717a] hover:bg-[#fef2f2] hover:text-[#dc2626]"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          );
        })}

        <button
          type="button"
          onClick={() => addBlankOrClonedSuitePage({ cloneCurrent: true })}
          className="flex h-11 shrink-0 items-center gap-1 rounded-xl border border-dashed border-[#d1d5db] bg-[#f8f9fb] px-3 text-[13px] font-medium text-[#52525b] hover:border-[#18181b] hover:text-[#18181b]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>加一页</span>
        </button>
      </div>

      <button
        type="button"
        onClick={() => setCanvaViewMode('suite_grid')}
        className="flex h-8.5 shrink-0 items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-3.5 text-[13px] font-semibold text-[#18181b] hover:border-[#18181b]"
      >
        <LayoutGrid className="h-3.5 w-3.5" />
        <span>返回总览 ({syncedPages.length})</span>
      </button>
    </div>
  );
};
