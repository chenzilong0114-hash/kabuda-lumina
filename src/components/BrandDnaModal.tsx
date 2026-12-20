import React, { useRef, useState } from 'react';
import { Check, Dna, Loader2, Sparkles, Trash2, Upload, X } from 'lucide-react';
import { MASTER_BRAND_DNA_PRESETS } from '../data/brandDnaPresets';
import type { BrandDnaProfile } from '../types/document';

interface BrandDnaModalProps {
  open: boolean;
  onClose: () => void;
  activeBrandDna: BrandDnaProfile | null;
  customBrandDnas: BrandDnaProfile[];
  extracting: boolean;
  onSelectBrandDna: (dna: BrandDnaProfile | null) => void;
  onExtractBrandDnaFromFiles: (files: File[], brandNameHint?: string) => Promise<void>;
  onDeleteCustomBrandDna: (id: string) => void;
}

export const BrandDnaModal: React.FC<BrandDnaModalProps> = ({
  open,
  onClose,
  activeBrandDna,
  customBrandDnas,
  extracting,
  onSelectBrandDna,
  onExtractBrandDnaFromFiles,
  onDeleteCustomBrandDna,
}) => {
  const [brandNameHint, setBrandNameHint] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const allProfiles = [...customBrandDnas, ...MASTER_BRAND_DNA_PRESETS];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-xs">
      <div className="flex max-h-[88vh] w-full max-w-[780px] flex-col overflow-hidden rounded-3xl border border-[#e5e7eb] bg-white shadow-[0_24px_80px_rgba(0,0,0,0.16)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#e5e7eb] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#18181b] text-white">
              <Dna className="h-4 w-4 text-[#60a5fa]" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-[#18181b]">
                店铺品牌 DNA · KV 视觉基因锁
              </h2>
              <p className="text-[13px] text-[#71717a]">
                锁定色彩系统、专属材质光影视觉锤、留白网格与文案语调，让全店上新套图保持高度统一的品牌辨识度
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#64748b] hover:bg-[#f4f3ef] hover:text-[#18181b]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-6">
          {/* 1) Upload 1-3 Brand KV Posters to Auto-Extract Store DNA */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const files = Array.from(e.dataTransfer.files);
              if (files.length > 0) {
                void onExtractBrandDnaFromFiles(files, brandNameHint);
              }
            }}
            className={`rounded-2xl border-2 border-dashed p-5 transition-all ${
              dragOver
                ? 'border-[#18181b] bg-[#f8f9fb]'
                : 'border-[#dcd8ce] bg-[#f8f9fb]/80 hover:border-[#b5b0a2]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,.heic,.heif"
              className="hidden"
              onChange={(e) => {
                const files = e.target.files ? Array.from(e.target.files) : [];
                if (files.length > 0) {
                  void onExtractBrandDnaFromFiles(files, brandNameHint);
                }
                e.target.value = '';
              }}
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#18181b]">
                  <Sparkles className="h-3.5 w-3.5 text-[#2563eb]" />
                  <span>从参考海报自动提取自家品牌 DNA</span>
                </div>
                <p className="mt-0.5 text-[13px] text-[#71717a]">
                  拖入 1~3 张您店铺过往的 KV 主图或心仪对标品牌的视觉海报，AI 自动逆向提取色板、光影材质锤与排版规范并永久保存
                </p>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={brandNameHint}
                  onChange={(e) => setBrandNameHint(e.target.value)}
                  placeholder="输入品牌名（可选）"
                  className="h-9 w-36 rounded-full border border-[#dfdCD3] bg-white px-3.5 text-[13.5px] text-[#18181b] outline-none focus:border-[#18181b]"
                />
                <button
                  type="button"
                  disabled={extracting}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex h-9 items-center gap-1.5 rounded-full bg-[#18181b] px-4 text-[13.5px] font-semibold text-white hover:bg-[#27272a] disabled:opacity-50"
                >
                  {extracting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#60a5fa]" />
                      <span>正在提取基因...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="h-3.5 w-3.5" />
                      <span>上传海报提取</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* 2) Select from Extracted Store DNAs + Master Benchmark KV Archetypes */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[13.5px] font-semibold text-[#52525b]">
                选择要锁定的品牌 KV 基因（当前：{activeBrandDna ? activeBrandDna.brandName : '未锁定，自由匹配'}）
              </span>
              {activeBrandDna && (
                <button
                  type="button"
                  onClick={() => onSelectBrandDna(null)}
                  className="text-[13px] font-medium text-[#64748b] hover:text-[#18181b]"
                >
                  解除锁定（恢复自由风格）
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {allProfiles.map((dna) => {
                const isSelected = activeBrandDna?.id === dna.id;
                return (
                  <div
                    key={dna.id}
                    onClick={() => onSelectBrandDna(dna)}
                    className={`group relative flex cursor-pointer flex-col justify-between rounded-2xl border p-4 transition-all ${
                      isSelected
                        ? 'border-[#18181b] bg-[#f8f9fb] ring-1 ring-[#18181b]'
                        : 'border-[#e5e7eb] bg-white hover:border-[#b8b4a6]'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {dna.referenceThumbUrl && (
                            <img
                              src={dna.referenceThumbUrl}
                              alt={dna.brandName}
                              className="h-10 w-10 shrink-0 rounded-xl object-cover ring-1 ring-black/8"
                            />
                          )}
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-[13.5px] font-semibold text-[#18181b]">
                                {dna.brandName}
                              </span>
                              {dna.isCustomExtracted && (
                                <span className="rounded-full bg-[#eff6ff] px-2 py-0.5 text-[13.5px] font-semibold text-[#1d4ed8]">
                                  专属提取
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-[14px] text-[#71717a]">
                              {dna.positioningTagline}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          {dna.isCustomExtracted && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteCustomBrandDna(dna.id);
                              }}
                              title="删除该自定义品牌基因"
                              className="rounded-full p-1 text-[#64748b] hover:bg-[#fef2f2] hover:text-[#dc2626]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {isSelected && (
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#18181b] text-white">
                              <Check className="h-3 w-3" />
                            </span>
                          )}
                        </div>
                      </div>

                      {/* 5-Dimension KV Token Summary */}
                      <div className="mt-3 space-y-1.5 rounded-xl bg-[#f8f9fb]/80 p-2.5 text-[14px] text-[#52525b]">
                        <div>
                          <strong className="text-[#18181b]">视觉锤：</strong>
                          {dna.visualHammer.summaryZh}
                        </div>
                        <div>
                          <strong className="text-[#18181b]">版式留白：</strong>
                          {dna.typography.negativeSpaceRuleZh}
                        </div>
                        <div>
                          <strong className="text-[#18181b]">语调基因：</strong>
                          {dna.copyTone.toneZh}
                        </div>
                      </div>
                    </div>

                    {/* 5 Brand Color Swatch Tokens */}
                    <div className="mt-3 flex items-center justify-between border-t border-[#eef2f6] pt-2.5">
                      <span className="text-[13.5px] font-medium text-[#64748b]">KV 色彩规范</span>
                      <div className="flex items-center gap-1.5">
                        {[
                          { hex: dna.palette.surfaceHex, label: '背景主调' },
                          { hex: dna.palette.primaryTextHex, label: '主标题色' },
                          { hex: dna.palette.secondaryTextHex, label: '副文色' },
                          { hex: dna.palette.accentBgHex, label: '角标底色' },
                          { hex: dna.palette.accentTextHex, label: '角标字色' },
                        ].map((sw, i) => (
                          <span
                            key={i}
                            title={`${sw.label}: ${sw.hex}`}
                            className="h-4 w-4 rounded-full ring-1 ring-black/15"
                            style={{ backgroundColor: sw.hex }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end border-t border-[#e5e7eb] bg-[#f8f9fb] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-full bg-[#18181b] px-6 text-[14px] font-semibold text-white hover:bg-[#27272a]"
          >
            完成设定
          </button>
        </div>
      </div>
    </div>
  );
};
