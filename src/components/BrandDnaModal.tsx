import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  Dna,
  Globe,
  ImagePlus,
  Layers,
  Loader2,
  Package,
  Pencil,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { MASTER_BRAND_DNA_PRESETS } from '../data/brandDnaPresets';
import { apiClient } from '../services/apiClient';
import {
  ALL_PRESET_SUITE_ROLES,
  CONTENT_LANGUAGE_SPECS,
  DEFAULT_SUITE_ROLES,
  ECOMMERCE_PLATFORM_SPECS,
  getSuiteRoleSpec,
  STUDIO_LIGHTING_PRESETS,
  type BrandDnaProfile,
  type ContentLanguageCode,
  type DetailChannelStyle,
  type EcommercePlatform,
  type StudioLightingPreset,
  type SuiteRole,
} from '../types/document';

interface BrandDnaModalProps {
  open: boolean;
  /** When true, jump straight into editing `activeBrandDna` (or a new custom DNA) instead of landing on the gallery list first. */
  initialEditActive?: boolean;
  onClose: () => void;
  activeBrandDna: BrandDnaProfile | null;
  customBrandDnas: BrandDnaProfile[];
  extracting: boolean;
  hasProductImages?: boolean;
  onSelectBrandDna: (dna: BrandDnaProfile | null) => void;
  onSaveBrandDnaProfile?: (dna: BrandDnaProfile) => void;
  onExtractBrandDnaFromFiles: (files: File[], brandNameHint?: string) => Promise<void>;
  onCreateDefaultFromCurrentProduct?: (brandNameHint?: string) => Promise<void>;
  onDeleteCustomBrandDna: (id: string) => void;
}

const DETAIL_CHANNEL_OPTIONS: Array<{ id: DetailChannelStyle; label: string }> = [
  { id: 'taobao_tmall', label: '天猫 / 淘宝 / Amazon 旗舰长图风' },
  { id: 'douyin_xhs', label: '抖音 / 小红书 / TikTok 爆款种草风' },
];

const LOGO_PLACEMENT_OPTIONS: Array<{
  id: NonNullable<BrandDnaProfile['logoPlacement']>;
  label: string;
}> = [
  { id: 'none', label: '主图不放 Logo（零遮挡，纯净棚拍）' },
  { id: 'packaging_only', label: '仅烫印在礼盒/包装上 + 详情页底栏' },
  { id: 'corner_subtle', label: '卖点海报 & 详情页顶部/底栏优雅落款' },
  { id: 'all_main_subtle', label: '全部非白底主图顶部/角落轻落款（仿高定官图）' },
];

function fileToCompressedDataUrl(file: File, maxDim = 1280): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => {
      const raw = String(reader.result ?? '');
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(raw);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const isPng = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png');
        resolve(canvas.toDataURL(isPng ? 'image/png' : 'image/jpeg', 0.9));
      };
      img.onerror = () => resolve(raw);
      img.src = raw;
    };
    reader.readAsDataURL(file);
  });
}

function createBlankBrandDnaDraft(base?: BrandDnaProfile | null): BrandDnaProfile {
  const isForkOfPreset = Boolean(base && !base.isCustomExtracted);
  const id =
    base && base.isCustomExtracted
      ? base.id
      : `dna_custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    brandName: base
      ? isForkOfPreset
        ? `${base.brandName.replace(/^默认品牌 DNA · /, '')}（我的定制版）`
        : base.brandName
      : '我的专属品牌 DNA',
    positioningTagline:
      base?.positioningTagline ?? '锁定专属模特、包装礼盒、风格光影、主图组合与出海语言',
    palette: {
      surfaceHex: base?.palette.surfaceHex ?? '#F3F0EA',
      primaryTextHex: base?.palette.primaryTextHex ?? '#18181B',
      secondaryTextHex: base?.palette.secondaryTextHex ?? '#52525B',
      accentBgHex: base?.palette.accentBgHex ?? '#18181B',
      accentTextHex: base?.palette.accentTextHex ?? '#FFFFFF',
    },
    typography: {
      headingFontFamily: base?.typography.headingFontFamily ?? '"PingFang SC", "Inter", sans-serif',
      headingWeight: base?.typography.headingWeight ?? 600,
      letterSpacing: base?.typography.letterSpacing ?? 2,
      layoutAlign: base?.typography.layoutAlign ?? 'left',
      negativeSpaceRuleZh: base?.typography.negativeSpaceRuleZh ?? '纯净无文字遮挡构图 · 商业画册留白',
    },
    visualHammer: {
      summaryZh:
        base?.visualHammer.summaryZh ?? '温润米白洞石与自然柔光影棚，突出真实材质细节与高级质感',
      scenePromptDirectiveEn:
        base?.visualHammer.scenePromptDirectiveEn ??
        'Refined modern luxury commercial studio photography aesthetic, warm travertine & matte neutral surfaces, uncluttered breathing space, authentic product texture',
      lightingSignatureEn:
        base?.visualHammer.lightingSignatureEn ??
        'soft natural directional studio raking light with realistic grounded contact shadows',
    },
    copyTone: {
      toneZh: base?.copyTone.toneZh ?? '克制高级、突出材质与真实使用体验，避免廉价促销叫卖感',
    },
    prohibitedElementsEn:
      base?.prohibitedElementsEn ??
      'STRICTLY NO floating text, NO price tags, NO cheap red promotional stickers, NO plastic glare, NO cluttered props',
    modelReferenceUrl: base?.modelReferenceUrl,
    modelStyleNoteZh:
      base?.modelStyleNoteZh ?? '自然优雅气质模特，穿低饱和纯色简约服饰，严守商品真实物理比例',
    packagingReferenceUrl: base?.packagingReferenceUrl,
    packagingStyleNoteZh: base?.packagingStyleNoteZh ?? '哑光肌理品牌礼盒与克制丝带，质感干净统一',
    styleReferenceUrl: base?.styleReferenceUrl,
    brandLogoUrl: base?.brandLogoUrl,
    logoPlacement: base?.logoPlacement ?? 'none',
    defaultShotRoles:
      base?.defaultShotRoles && base.defaultShotRoles.length > 0
        ? [...base.defaultShotRoles]
        : [...DEFAULT_SUITE_ROLES],
    shotStyleNotes: { ...(base?.shotStyleNotes ?? {}) },
    defaultPlatform: base?.defaultPlatform ?? 'xiaohongshu_3_4',
    defaultLightingPreset: base?.defaultLightingPreset ?? 'natural_raking',
    defaultLanguage: base?.defaultLanguage ?? 'zh',
    defaultIncludeOverlayText: base?.defaultIncludeOverlayText ?? false,
    autoIncludeDetailPage: base?.autoIncludeDetailPage ?? true,
    defaultDetailChannel: base?.defaultDetailChannel ?? 'taobao_tmall',
    cameraStyleNoteZh:
      base?.cameraStyleNoteZh ?? '哈苏中画幅 80mm 商业棚拍 + 100mm 工艺微距，微胶片自然质感',
    compositionRuleZh: base?.compositionRuleZh ?? '主体居中占画面 60%，四周保留 35%~40% 呼吸留白',
    brandEnglishName: base?.brandEnglishName ?? '',
    brandSloganZh: base?.brandSloganZh ?? '',
    targetAudienceZh: base?.targetAudienceZh ?? '',
    customDirectiveZh: base?.customDirectiveZh ?? '',
    bannedCopyWordsZh: base?.bannedCopyWordsZh ?? '最、第一、国家级、顶级、绝对、根治、全网最低',
    isCustomExtracted: true,
    referenceThumbUrl: base?.referenceThumbUrl ?? '/guides/showcase_jewelry.jpg',
  };
}

export const BrandDnaModal: React.FC<BrandDnaModalProps> = ({
  open,
  initialEditActive = false,
  onClose,
  activeBrandDna,
  customBrandDnas,
  extracting,
  hasProductImages = false,
  onSelectBrandDna,
  onSaveBrandDnaProfile,
  onExtractBrandDnaFromFiles,
  onCreateDefaultFromCurrentProduct,
  onDeleteCustomBrandDna,
}) => {
  const [brandNameHint, setBrandNameHint] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [editingDraft, setEditingDraft] = useState<BrandDnaProfile | null>(null);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [showShotNotes, setShowShotNotes] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (justOpened) {
      if (initialEditActive) {
        setEditingDraft(createBlankBrandDnaDraft(activeBrandDna));
      } else {
        setEditingDraft(null);
      }
    } else if (!open) {
      setEditingDraft(null);
    }
  }, [open, initialEditActive, activeBrandDna]);

  if (!open) return null;

  const allProfiles = [...customBrandDnas, ...MASTER_BRAND_DNA_PRESETS];

  const handleUploadBrandAssetSlot = async (
    slot: 'modelReferenceUrl' | 'packagingReferenceUrl' | 'styleReferenceUrl' | 'brandLogoUrl',
    slotLabel: string,
    file: File,
  ) => {
    setUploadingSlot(slot);
    try {
      let dataUrl = await fileToCompressedDataUrl(file, slot === 'brandLogoUrl' ? 768 : 1280);
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.heic') || lower.endsWith('.heif')) {
        const conv = await apiClient.normalizeUploadedFile({ dataUrl, fileName: file.name });
        dataUrl = conv.imageDataUrl;
      }
      // Save to local disk asset vault so localStorage never overflows!
      let persistedUrl = dataUrl;
      try {
        const uploaded = await apiClient.uploadWorkspaceAsset({
          imageDataUrl: dataUrl,
          title: `${editingDraft?.brandName || '品牌DNA'} · ${slotLabel}`,
          tags: ['品牌DNA资产', slotLabel],
        });
        persistedUrl = uploaded.asset.localUrl;
      } catch {
        // Fallback to compressed dataUrl if offline
      }
      setEditingDraft((prev) =>
        prev
          ? {
              ...prev,
              [slot]: persistedUrl,
              ...(slot === 'brandLogoUrl' && (!prev.logoPlacement || prev.logoPlacement === 'none')
                ? { logoPlacement: 'corner_subtle' as const }
                : {}),
              ...(slot === 'styleReferenceUrl' && !prev.referenceThumbUrl
                ? { referenceThumbUrl: persistedUrl }
                : {}),
            }
          : prev,
      );
    } finally {
      setUploadingSlot(null);
    }
  };

  const toggleDraftRole = (role: SuiteRole) => {
    setEditingDraft((prev) => {
      if (!prev) return prev;
      const cur = prev.defaultShotRoles ?? [...DEFAULT_SUITE_ROLES];
      const exists = cur.includes(role);
      if (exists && cur.length <= 1) return prev;
      const next = exists
        ? cur.filter((r) => r !== role)
        : ALL_PRESET_SUITE_ROLES.filter((r) => cur.includes(r) || r === role);
      return { ...prev, defaultShotRoles: next };
    });
  };

  const handleCommitDraft = () => {
    if (!editingDraft) return;
    const cleaned: BrandDnaProfile = {
      ...editingDraft,
      brandName: editingDraft.brandName.trim() || '我的专属品牌 DNA',
      positioningTagline:
        editingDraft.positioningTagline.trim() ||
        `${editingDraft.visualHammer.summaryZh.slice(0, 32)} · 全套主图与详情页标准`,
      isCustomExtracted: true,
    };
    if (onSaveBrandDnaProfile) {
      onSaveBrandDnaProfile(cleaned);
    } else {
      onSelectBrandDna(cleaned);
    }
    setEditingDraft(null);
  };

  /* ==================== BRAND DNA 2.0 FULL SOP EDITOR VIEW ==================== */
  if (editingDraft) {
    const selectedRoles = editingDraft.defaultShotRoles ?? [...DEFAULT_SUITE_ROLES];
    const assetSlots: Array<{
      key: 'modelReferenceUrl' | 'packagingReferenceUrl' | 'styleReferenceUrl' | 'brandLogoUrl';
      title: string;
      hint: string;
      icon: React.ReactNode;
      url?: string;
    }> = [
      {
        key: 'modelReferenceUrl',
        title: '指定品牌模特图',
        hint: '拍佩戴/上身/尺寸/户外图自动锁定该模特形象',
        icon: <UserCheck className="h-4 w-4 text-[#2563eb]" />,
        url: editingDraft.modelReferenceUrl,
      },
      {
        key: 'packagingReferenceUrl',
        title: '指定自家包装/礼盒图',
        hint: '拍礼盒/开箱图自动放入你自己的真实包装盒',
        icon: <Package className="h-4 w-4 text-[#2563eb]" />,
        url: editingDraft.packagingReferenceUrl,
      },
      {
        key: 'styleReferenceUrl',
        title: '指定场景风格参考图',
        hint: '自动作为全套静物/特写/大片的台面与光影垫图',
        icon: <Camera className="h-4 w-4 text-[#2563eb]" />,
        url: editingDraft.styleReferenceUrl,
      },
      {
        key: 'brandLogoUrl',
        title: '品牌 Logo 图',
        hint: '用于包装落款或详情页/海报角落优雅标识',
        icon: <Sparkles className="h-4 w-4 text-[#2563eb]" />,
        url: editingDraft.brandLogoUrl,
      },
    ];

    return (
      <div
        onClick={onClose}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex max-h-[92vh] w-full max-w-[920px] flex-col overflow-hidden rounded-3xl border border-[#e5e7eb] bg-white shadow-[0_28px_90px_rgba(15,23,42,0.22)]"
        >
          {/* Editor Header */}
          <div className="flex items-center justify-between border-b border-[#e5e7eb] px-6 py-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setEditingDraft(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[#e5e7eb] text-[#52525b] hover:border-[#18181b] hover:text-[#18181b]"
                title="返回品牌列表"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div>
                <h2 className="text-[15.5px] font-semibold text-[#18181b]">
                  配置品牌 DNA 全套出图规范 · 2.0
                </h2>
                <p className="text-[12.5px] text-[#71717a]">
                  一次配好模特图、包装盒、图片风格、主图样式与出海语言，以后选定该品牌发图即按此标准全自动生成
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

          {/* Scrollable 5-Module SOP Body */}
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto bg-[#f8f9fb]/60 p-6">
            {/* Module 1: Brand Identity & Visual Style */}
            <div className="space-y-3 rounded-2xl border border-[#e5e7eb] bg-white p-4">
              <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[#18181b]">
                <Dna className="h-4 w-4 text-[#2563eb]" />
                <span>1. 品牌名称、图片风格与光影相机基因</span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#52525b]">品牌 / 风格标准名称</label>
                  <input
                    type="text"
                    value={editingDraft.brandName}
                    onChange={(e) =>
                      setEditingDraft({ ...editingDraft, brandName: e.target.value })
                    }
                    placeholder="如：云石真丝珠宝 / 欧美轻奢护肤"
                    className="h-9 w-full rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[13px] font-semibold text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#52525b]">一句话品牌定位</label>
                  <input
                    type="text"
                    value={editingDraft.positioningTagline}
                    onChange={(e) =>
                      setEditingDraft({ ...editingDraft, positioningTagline: e.target.value })
                    }
                    placeholder="如：对标高定画册 · 冰裂白玉石 + 香槟真丝"
                    className="h-9 w-full rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[13px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[12px] font-medium text-[#52525b]">
                  图片风格与材质场景视觉锤（描述背景台面、色调氛围）
                </label>
                <textarea
                  rows={2}
                  value={editingDraft.visualHammer.summaryZh}
                  onChange={(e) =>
                    setEditingDraft({
                      ...editingDraft,
                      visualHammer: {
                        ...editingDraft.visualHammer,
                        summaryZh: e.target.value,
                        scenePromptDirectiveEn: e.target.value,
                      },
                    })
                  }
                  placeholder="例如：浅米洞石与香槟真丝褶皱台面，干净低饱和莫兰迪暖米色，自然窗光柔和接触影"
                  className="w-full rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] px-3 py-2 text-[12.5px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#52525b]">
                    默认影棚布光预设
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        'natural_raking',
                        'luxury_softbox',
                        'sunlit_dappled',
                        'crisp_editorial',
                      ] as StudioLightingPreset[]
                    ).map((presetId) => {
                      const active = (editingDraft.defaultLightingPreset ?? 'natural_raking') === presetId;
                      return (
                        <button
                          key={presetId}
                          type="button"
                          onClick={() =>
                            setEditingDraft({ ...editingDraft, defaultLightingPreset: presetId })
                          }
                          className={`rounded-xl border px-2.5 py-1.5 text-left text-[12px] transition-all ${
                            active
                              ? 'border-[#18181b] bg-[#18181b] font-semibold text-white'
                              : 'border-[#e5e7eb] bg-[#f8f9fb] text-[#52525b] hover:border-[#18181b]'
                          }`}
                        >
                          {STUDIO_LIGHTING_PRESETS[presetId].labelZh}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <div>
                    <label className="mb-1 block text-[12px] font-medium text-[#52525b]">
                      相机镜头 & 胶片质感
                    </label>
                    <input
                      type="text"
                      value={editingDraft.cameraStyleNoteZh ?? ''}
                      onChange={(e) =>
                        setEditingDraft({ ...editingDraft, cameraStyleNoteZh: e.target.value })
                      }
                      placeholder="如：哈苏中画幅 80mm / 120mm 浅景深微距"
                      className="h-8.5 w-full rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[12.5px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] font-medium text-[#52525b]">
                      主体占比 & 构图留白规则
                    </label>
                    <input
                      type="text"
                      value={editingDraft.compositionRuleZh ?? ''}
                      onChange={(e) =>
                        setEditingDraft({ ...editingDraft, compositionRuleZh: e.target.value })
                      }
                      placeholder="如：主体居中占 60%，四周留 40% 干净呼吸区"
                      className="h-8.5 w-full rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[12.5px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Module 2: Exclusive Visual Reference Assets (Model, Packaging, Style, Logo) */}
            <div className="space-y-3 rounded-2xl border border-[#e5e7eb] bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[#18181b]">
                  <ImagePlus className="h-4 w-4 text-[#2563eb]" />
                  <span>2. 绑定品牌专属参考图（模特图 · 自家包装盒 · 风格垫图 · Logo）</span>
                </div>
                <span className="text-[11.5px] text-[#71717a]">
                  本地磁盘永久存储 · 对应镜头出图自动喂给模型
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {assetSlots.map((slot) => {
                  const busy = uploadingSlot === slot.key;
                  return (
                    <div
                      key={slot.key}
                      className="flex flex-col rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] p-2.5"
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#18181b]">
                          {slot.icon}
                          <span className="truncate">{slot.title}</span>
                        </div>
                        {slot.url && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditingDraft({ ...editingDraft, [slot.key]: undefined })
                            }
                            title="移除该参考图"
                            className="flex h-5 w-5 items-center justify-center rounded-full text-[#71717a] hover:bg-[#fee2e2] hover:text-[#dc2626]"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>

                      <label
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const f = e.dataTransfer.files?.[0];
                          if (f) void handleUploadBrandAssetSlot(slot.key, slot.title, f);
                        }}
                        className="group relative flex aspect-square cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border border-dashed border-[#cbd5e1] bg-white transition-colors hover:border-[#2563eb]"
                      >
                        <input
                          type="file"
                          accept="image/*,.heic,.heif"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleUploadBrandAssetSlot(slot.key, slot.title, f);
                            e.target.value = '';
                          }}
                        />
                        {busy ? (
                          <Loader2 className="h-5 w-5 animate-spin text-[#2563eb]" />
                        ) : slot.url ? (
                          <>
                            <img
                              src={slot.url}
                              alt={slot.title}
                              className="h-full w-full object-cover"
                            />
                            <span className="absolute inset-x-1.5 bottom-1.5 rounded-lg bg-[#18181b]/82 py-1 text-center text-[11px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                              点击替换
                            </span>
                          </>
                        ) : (
                          <div className="flex flex-col items-center px-2 text-center">
                            <Upload className="h-4.5 w-4.5 text-[#94a3b8] group-hover:text-[#2563eb]" />
                            <span className="mt-1 text-[11px] font-medium text-[#52525b]">
                              点击或拖入图片
                            </span>
                          </div>
                        )}
                      </label>
                      <p className="mt-1.5 text-[11px] leading-snug text-[#71717a]">{slot.hint}</p>
                    </div>
                  );
                })}
              </div>

              {/* Model & Packaging Text Specifications + Logo Placement */}
              <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#52525b]">
                    模特气质 & 穿搭说明（无图时也生效）
                  </label>
                  <input
                    type="text"
                    value={editingDraft.modelStyleNoteZh ?? ''}
                    onChange={(e) =>
                      setEditingDraft({ ...editingDraft, modelStyleNoteZh: e.target.value })
                    }
                    placeholder="如：清冷亚洲女模，浅米真丝无领上衣"
                    className="h-8.5 w-full rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[12px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#52525b]">
                    包装 / 礼盒风格说明
                  </label>
                  <input
                    type="text"
                    value={editingDraft.packagingStyleNoteZh ?? ''}
                    onChange={(e) =>
                      setEditingDraft({ ...editingDraft, packagingStyleNoteZh: e.target.value })
                    }
                    placeholder="如：象牙白皮纹礼盒 + 绒面内托 + 丝带"
                    className="h-8.5 w-full rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[12px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#52525b]">
                    品牌 Logo 落款策略
                  </label>
                  <select
                    value={editingDraft.logoPlacement ?? 'none'}
                    onChange={(e) =>
                      setEditingDraft({
                        ...editingDraft,
                        logoPlacement: e.target.value as BrandDnaProfile['logoPlacement'],
                      })
                    }
                    className="h-8.5 w-full rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] px-2.5 text-[12px] font-medium text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                  >
                    {LOGO_PLACEMENT_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Module 3: Standard Main-Photo Shot Combination (12 Styles + Per-Shot Overrides) */}
            <div className="space-y-3 rounded-2xl border border-[#e5e7eb] bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[#18181b]">
                  <Layers className="h-4 w-4 text-[#2563eb]" />
                  <span>3. 默认主图样式组合（已选 {selectedRoles.length} 张 · 选中品牌自动套用）</span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setEditingDraft({ ...editingDraft, defaultShotRoles: [...DEFAULT_SUITE_ROLES] })
                    }
                    className="rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-2.5 py-0.5 text-[11.5px] font-medium text-[#52525b] hover:border-[#18181b] hover:text-[#18181b]"
                  >
                    标准 5 张
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingDraft({
                        ...editingDraft,
                        defaultShotRoles: [
                          'white_bg_clean',
                          'hero_cover',
                          'macro_detail',
                          'size_scale',
                          'lifestyle_outdoor',
                        ],
                      })
                    }
                    className="rounded-full border border-[#bfdbfe] bg-[#eff6ff] px-2.5 py-0.5 text-[11.5px] font-medium text-[#1d4ed8] hover:border-[#2563eb]"
                  >
                    亚马逊白底+尺寸 5 张
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setEditingDraft({
                        ...editingDraft,
                        defaultShotRoles: [
                          'hero_cover',
                          'flat_lay_styling',
                          'model_wearing',
                          'macro_detail',
                          'gift_scene',
                        ],
                      })
                    }
                    className="rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-2.5 py-0.5 text-[11.5px] font-medium text-[#52525b] hover:border-[#18181b] hover:text-[#18181b]"
                  >
                    小红书种草 5 张
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {ALL_PRESET_SUITE_ROLES.map((role) => {
                  const active = selectedRoles.includes(role);
                  const spec = getSuiteRoleSpec(role);
                  return (
                    <button
                      key={role}
                      type="button"
                      title={spec.descriptionZh}
                      onClick={() => toggleDraftRole(role)}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[12px] transition-all ${
                        active
                          ? 'border-[#18181b] bg-[#18181b] font-medium text-white'
                          : 'border-[#e5e7eb] bg-[#f8f9fb] text-[#52525b] hover:border-[#18181b] hover:text-[#18181b]'
                      }`}
                    >
                      {active ? <Check className="h-3 w-3 text-[#60a5fa]" /> : <Plus className="h-3 w-3" />}
                      <span>{spec.titleZh}</span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowShotNotes((v) => !v)}
                  className="text-[12px] font-semibold text-[#2563eb] hover:underline"
                >
                  {showShotNotes
                    ? '收起单镜头专属规范 ▲'
                    : `可选：为已选 ${selectedRoles.length} 张主图分别写一句专属要求（如白底占比、尺寸手托方式）▼`}
                </button>
                {showShotNotes && (
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {selectedRoles.map((role) => {
                      const spec = getSuiteRoleSpec(role);
                      return (
                        <div key={role} className="flex items-center gap-2">
                          <span className="w-28 shrink-0 truncate text-[12px] font-medium text-[#27272a]">
                            {spec.titleZh}
                          </span>
                          <input
                            type="text"
                            value={editingDraft.shotStyleNotes?.[role] ?? ''}
                            onChange={(e) =>
                              setEditingDraft({
                                ...editingDraft,
                                shotStyleNotes: {
                                  ...(editingDraft.shotStyleNotes ?? {}),
                                  [role]: e.target.value,
                                },
                              })
                            }
                            placeholder={`如：${spec.descriptionZh.slice(0, 18)}`}
                            className="h-8 min-w-0 flex-1 rounded-lg border border-[#e5e7eb] bg-[#f8f9fb] px-2.5 text-[12px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Module 4: Platform Ratio, Cross-Border Language & Detail Page Automation */}
            <div className="space-y-3 rounded-2xl border border-[#e5e7eb] bg-white p-4">
              <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[#18181b]">
                <Globe className="h-4 w-4 text-[#2563eb]" />
                <span>4. 目标平台画幅、出海语言与详情页自动联动</span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#52525b]">
                    默认主图平台比例
                  </label>
                  <select
                    value={editingDraft.defaultPlatform ?? 'xiaohongshu_3_4'}
                    onChange={(e) =>
                      setEditingDraft({
                        ...editingDraft,
                        defaultPlatform: e.target.value as EcommercePlatform,
                      })
                    }
                    className="h-9 w-full rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] px-2.5 text-[12.5px] font-medium text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                  >
                    {(Object.keys(ECOMMERCE_PLATFORM_SPECS) as EcommercePlatform[]).map((pid) => (
                      <option key={pid} value={pid}>
                        {ECOMMERCE_PLATFORM_SPECS[pid].labelZh}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#52525b]">
                    品牌默认语言（主图 + 详情页同步）
                  </label>
                  <select
                    value={editingDraft.defaultLanguage ?? 'zh'}
                    onChange={(e) =>
                      setEditingDraft({
                        ...editingDraft,
                        defaultLanguage: e.target.value as ContentLanguageCode,
                      })
                    }
                    className="h-9 w-full rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] px-2.5 text-[12.5px] font-medium text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                  >
                    {(Object.keys(CONTENT_LANGUAGE_SPECS) as ContentLanguageCode[]).map((code) => (
                      <option key={code} value={code}>
                        {CONTENT_LANGUAGE_SPECS[code].labelZh}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#52525b]">
                    默认 6 屏详情页渠道风格
                  </label>
                  <select
                    value={editingDraft.defaultDetailChannel ?? 'taobao_tmall'}
                    onChange={(e) =>
                      setEditingDraft({
                        ...editingDraft,
                        defaultDetailChannel: e.target.value as DetailChannelStyle,
                      })
                    }
                    className="h-9 w-full rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] px-2.5 text-[12.5px] font-medium text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                  >
                    {DETAIL_CHANNEL_OPTIONS.map((ch) => (
                      <option key={ch.id} value={ch.id}>
                        {ch.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1 text-[12.5px]">
                <label className="inline-flex cursor-pointer items-center gap-2 text-[#18181b]">
                  <input
                    type="checkbox"
                    checked={!editingDraft.defaultIncludeOverlayText}
                    onChange={(e) =>
                      setEditingDraft({
                        ...editingDraft,
                        defaultIncludeOverlayText: !e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded accent-[#2563eb]"
                  />
                  <span>主图默认全部纯净无字（零遮挡，推荐）</span>
                </label>

                <label className="inline-flex cursor-pointer items-center gap-2 text-[#18181b]">
                  <input
                    type="checkbox"
                    checked={editingDraft.autoIncludeDetailPage !== false}
                    onChange={(e) =>
                      setEditingDraft({
                        ...editingDraft,
                        autoIncludeDetailPage: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded accent-[#2563eb]"
                  />
                  <span>一键全套时自动顺带生成 6 屏品牌详情页</span>
                </label>
              </div>
            </div>

            {/* Module 5: Palette + Compliance & Guardrails */}
            <div className="space-y-3 rounded-2xl border border-[#e5e7eb] bg-white p-4">
              <div className="flex items-center gap-2 text-[13.5px] font-semibold text-[#18181b]">
                <ShieldAlert className="h-4 w-4 text-[#2563eb]" />
                <span>5. 品牌色板、文案语调与合规禁用红线</span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {(
                  [
                    ['surfaceHex', '画面底色'],
                    ['primaryTextHex', '主标题色'],
                    ['secondaryTextHex', '副文色'],
                    ['accentBgHex', '角标底色'],
                    ['accentTextHex', '角标字色'],
                  ] as const
                ).map(([field, label]) => (
                  <label
                    key={field}
                    className="flex cursor-pointer items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-2.5 py-1 text-[12px] text-[#52525b]"
                  >
                    <input
                      type="color"
                      value={editingDraft.palette[field]}
                      onChange={(e) =>
                        setEditingDraft({
                          ...editingDraft,
                          palette: { ...editingDraft.palette, [field]: e.target.value },
                        })
                      }
                      className="h-4 w-4 cursor-pointer rounded-full border-0 bg-transparent p-0"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#52525b]">
                    品牌英文名 / 官图抬头（可选，用于详情页和海报落款）
                  </label>
                  <input
                    type="text"
                    value={editingDraft.brandEnglishName ?? ''}
                    onChange={(e) =>
                      setEditingDraft({ ...editingDraft, brandEnglishName: e.target.value })
                    }
                    placeholder="如：APM MONACO / LUMINA ATELIER"
                    className="h-8.5 w-full rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[12px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#52525b]">
                    品牌核心标语 Slogan（可选）
                  </label>
                  <input
                    type="text"
                    value={editingDraft.brandSloganZh ?? ''}
                    onChange={(e) =>
                      setEditingDraft({ ...editingDraft, brandSloganZh: e.target.value })
                    }
                    placeholder="如：南法摩登轻奢 · 自信闪耀日常"
                    className="h-8.5 w-full rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[12px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#52525b]">
                    目标客群画像（可选，指导模特气质与卖点文案）
                  </label>
                  <input
                    type="text"
                    value={editingDraft.targetAudienceZh ?? ''}
                    onChange={(e) =>
                      setEditingDraft({ ...editingDraft, targetAudienceZh: e.target.value })
                    }
                    placeholder="如：22-35岁都市轻奢女性 / 欧美极简通勤客群"
                    className="h-8.5 w-full rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[12px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#52525b]">
                    文案语调风格
                  </label>
                  <input
                    type="text"
                    value={editingDraft.copyTone.toneZh}
                    onChange={(e) =>
                      setEditingDraft({
                        ...editingDraft,
                        copyTone: { toneZh: e.target.value },
                      })
                    }
                    placeholder="如：优雅克制、突出材质工艺，避免浮夸叫卖"
                    className="h-8.5 w-full rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[12px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[12px] font-medium text-[#52525b]">
                  其他自定义出图参数 / 专属补充指令（永久生效于全部主图与详情页）
                </label>
                <textarea
                  rows={2}
                  value={editingDraft.customDirectiveZh ?? ''}
                  onChange={(e) =>
                    setEditingDraft({ ...editingDraft, customDirectiveZh: e.target.value })
                  }
                  placeholder="可自由补充任意品牌要求：例如「单图只拍 1 枚主戒不要并排两枚」「背景统一深酒红丝绒或浅灰大理石」「模特统一自然冷白皮+极简纯色衣领」「不要水珠和杂乱道具」"
                  className="w-full rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] px-3 py-2 text-[12px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-[12px] font-medium text-[#52525b]">
                  广告法 / 平台文案禁用词红线（详情页与卖点自动规避）
                </label>
                <input
                  type="text"
                  value={editingDraft.bannedCopyWordsZh ?? ''}
                  onChange={(e) =>
                    setEditingDraft({ ...editingDraft, bannedCopyWordsZh: e.target.value })
                  }
                  placeholder="如：最、第一、国家级、绝对、根治、100%有效"
                  className="h-8.5 w-full rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] px-3 text-[12px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                />
              </div>
            </div>
          </div>

          {/* Sticky Footer */}
          <div className="flex items-center justify-between border-t border-[#e5e7eb] bg-white px-6 py-3.5">
            <button
              type="button"
              onClick={() => setEditingDraft(null)}
              className="h-9 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-5 text-[13px] font-medium text-[#52525b] hover:border-[#18181b] hover:text-[#18181b]"
            >
              返回列表
            </button>
            <button
              type="button"
              onClick={handleCommitDraft}
              className="flex h-9.5 items-center gap-1.5 rounded-full bg-[#18181b] px-6 text-[13.5px] font-semibold text-white hover:bg-[#27272a]"
            >
              <Check className="h-4 w-4 text-[#60a5fa]" />
              <span>保存并设为当前默认品牌 DNA</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ==================== BRAND DNA GALLERY VIEW ==================== */
  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-[860px] flex-col overflow-hidden rounded-3xl border border-[#e5e7eb] bg-white shadow-[0_24px_80px_rgba(0,0,0,0.16)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#e5e7eb] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8.5 w-8.5 items-center justify-center rounded-xl bg-[#18181b] text-white">
              <Dna className="h-4.5 w-4.5 text-[#60a5fa]" />
            </div>
            <div>
              <h2 className="text-[15.5px] font-semibold text-[#18181b]">
                店铺品牌 DNA · 全套出图标准中心
              </h2>
              <p className="text-[12.5px] text-[#71717a]">
                绑定指定模特图、自家包装盒、图片风格、默认主图组合与出海语言——选定品牌后，发图自动按此标准出图
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setEditingDraft(createBlankBrandDnaDraft(null))}
              className="flex h-8.5 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#2563eb] px-3.5 text-[12.5px] font-semibold text-white hover:bg-[#1d4ed8]"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span>新建专属品牌 DNA</span>
            </button>
            <button
              type="button"
              aria-label="关闭"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[#64748b] hover:bg-[#f4f3ef] hover:text-[#18181b]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-6">
          {/* 1) Upload 1-3 Brand KV Posters to Auto-Extract Store DNA */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setDragOver(false);
              const files = Array.from(e.dataTransfer.files);
              if (files.length > 0) {
                void onExtractBrandDnaFromFiles(files, brandNameHint);
              }
            }}
            className={`rounded-2xl border-2 border-dashed p-4 transition-all ${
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
                  <span>从参考海报自动提取品牌风格（提取后可继续补充模特图与包装盒）</span>
                </div>
                <p className="mt-0.5 text-[12.5px] text-[#71717a]">
                  拖入 1~3 张店铺历史 KV 或心仪对标海报，AI 逆向提取色彩、光影材质锤与排版规范
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={brandNameHint}
                  onChange={(e) => setBrandNameHint(e.target.value)}
                  placeholder="品牌名（可选）"
                  className="h-8.5 w-32 rounded-full border border-[#dfdCD3] bg-white px-3 text-[12.5px] text-[#18181b] outline-none focus:border-[#18181b]"
                />
                {hasProductImages && onCreateDefaultFromCurrentProduct && (
                  <button
                    type="button"
                    disabled={extracting}
                    onClick={() => void onCreateDefaultFromCurrentProduct(brandNameHint)}
                    className="flex h-8.5 items-center gap-1 rounded-full border border-[#bfdbfe] bg-[#eff6ff] px-3 text-[12.5px] font-semibold text-[#1d4ed8] hover:border-[#2563eb] disabled:opacity-50"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>从当前商品沉淀</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={extracting}
                  onClick={() => fileInputRef.current?.click()}
                  className="flex h-8.5 items-center gap-1.5 rounded-full bg-[#18181b] px-4 text-[12.5px] font-semibold text-white hover:bg-[#27272a] disabled:opacity-50"
                >
                  {extracting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#60a5fa]" />
                      <span>正在提取...</span>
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

          {/* 2) Select or Configure Brand DNA Profiles */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[13px] font-semibold text-[#52525b]">
                当前锁定品牌 DNA：{activeBrandDna ? activeBrandDna.brandName : '未锁定（自由风格）'}
              </span>
              {activeBrandDna && (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setEditingDraft(createBlankBrandDnaDraft(activeBrandDna))}
                    className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#2563eb] hover:underline"
                  >
                    <Pencil className="h-3 w-3" />
                    <span>配置当前品牌（模特/包装/镜头/语言）</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectBrandDna(null)}
                    className="text-[12.5px] font-medium text-[#64748b] hover:text-[#18181b]"
                  >
                    解除锁定
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {allProfiles.map((dna) => {
                const isSelected = activeBrandDna?.id === dna.id;
                const langLabel =
                  CONTENT_LANGUAGE_SPECS[dna.defaultLanguage ?? 'zh']?.shortLabel ?? '简体中文';
                const shotCount = dna.defaultShotRoles?.length ?? 5;
                const ratioLabel =
                  ECOMMERCE_PLATFORM_SPECS[dna.defaultPlatform ?? 'xiaohongshu_3_4']?.ratioLabel ??
                  '3:4';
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
                        <div className="flex items-center gap-2.5">
                          {(dna.styleReferenceUrl || dna.referenceThumbUrl) && (
                            <img
                              src={dna.styleReferenceUrl || dna.referenceThumbUrl}
                              alt={dna.brandName}
                              className="h-10 w-10 shrink-0 rounded-xl object-cover ring-1 ring-black/8"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[13.5px] font-semibold text-[#18181b]">
                                {dna.brandName}
                              </span>
                              {isSelected && (
                                <span className="rounded-full bg-[#18181b] px-2 py-0.5 text-[11px] font-semibold text-white">
                                  当前默认
                                </span>
                              )}
                              {dna.isCustomExtracted && (
                                <span className="rounded-full bg-[#eff6ff] px-2 py-0.5 text-[11px] font-semibold text-[#1d4ed8]">
                                  专属定制
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 line-clamp-1 text-[12px] text-[#71717a]">
                              {dna.positioningTagline}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingDraft(createBlankBrandDnaDraft(dna));
                            }}
                            title="编辑该品牌的 Logo、固定模特、包装盒、镜头与自定义参数"
                            className="flex h-7 items-center gap-1 rounded-full border border-[#bfdbfe] bg-[#eff6ff] px-2.5 text-[11.5px] font-semibold text-[#1d4ed8] hover:border-[#2563eb] hover:bg-[#dbeafe]"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>编辑参数</span>
                          </button>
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
                        </div>
                      </div>

                      {/* Brand DNA 2.0 Capability Badges */}
                      <div className="mt-2.5 flex flex-wrap gap-1.5 text-[11px]">
                        <span className="rounded-full bg-[#f3f5f8] px-2 py-0.5 font-medium text-[#3f3f46]">
                          默认 {shotCount} 张主图 · {ratioLabel}
                        </span>
                        <span className="rounded-full bg-[#eff6ff] px-2 py-0.5 font-medium text-[#1d4ed8]">
                          语言：{langLabel}
                        </span>
                        {dna.brandLogoUrl && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#f5f3ff] px-2 py-0.5 font-medium text-[#6d28d9]">
                            <Sparkles className="h-3 w-3" />
                            <span>已绑品牌 Logo</span>
                          </span>
                        )}
                        {dna.modelReferenceUrl && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#ecfdf5] px-2 py-0.5 font-medium text-[#047857]">
                            <UserCheck className="h-3 w-3" />
                            <span>已绑专属模特</span>
                          </span>
                        )}
                        {dna.packagingReferenceUrl && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#fef3c7] px-2 py-0.5 font-medium text-[#b45309]">
                            <Package className="h-3 w-3" />
                            <span>已绑自家包装</span>
                          </span>
                        )}
                        {dna.customDirectiveZh?.trim() && (
                          <span className="rounded-full bg-[#f3f5f8] px-2 py-0.5 font-medium text-[#3f3f46]">
                            已设自定义参数
                          </span>
                        )}
                        {dna.autoIncludeDetailPage !== false && (
                          <span className="rounded-full bg-[#f3f5f8] px-2 py-0.5 font-medium text-[#52525b]">
                            含详情页规范
                          </span>
                        )}
                      </div>

                      {/* Visual Hammer + Palette + LunarXuan/image-prompt-reverse Visual Anchors */}
                      <div className="mt-2.5 space-y-1.5 rounded-xl bg-[#f8f9fb]/90 p-2.5 text-[12px] text-[#52525b]">
                        <div className="line-clamp-2">
                          <strong className="text-[#18181b]">风格视觉锤：</strong>
                          {dna.visualHammer.summaryZh}
                        </div>
                        {dna.reverseVisualAnchors && dna.reverseVisualAnchors.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {dna.reverseVisualAnchors.slice(0, 3).map((anchor, idx) => (
                              <span
                                key={idx}
                                className="inline-block max-w-full truncate rounded-md bg-white px-1.5 py-0.5 text-[10.5px] text-[#334155] ring-1 ring-[#e2e8f0]"
                                title={anchor}
                              >
                                ⚓ {anchor}
                              </span>
                            ))}
                          </div>
                        )}
                        {dna.modelStyleNoteZh && (
                          <div className="line-clamp-1">
                            <strong className="text-[#18181b]">模特标准：</strong>
                            {dna.modelStyleNoteZh}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between border-t border-[#eef2f6] pt-2">
                      <span className="text-[11.5px] font-medium text-[#64748b]">
                        {isSelected ? '✓ 已激活，发图自动按此逻辑出图' : '点击激活该品牌标准'}
                      </span>
                      <div className="flex items-center gap-1">
                        {[
                          dna.palette.surfaceHex,
                          dna.palette.primaryTextHex,
                          dna.palette.secondaryTextHex,
                          dna.palette.accentBgHex,
                        ].map((hex, i) => (
                          <span
                            key={i}
                            className="h-3.5 w-3.5 rounded-full ring-1 ring-black/15"
                            style={{ backgroundColor: hex }}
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

        <div className="flex items-center justify-between border-t border-[#e5e7eb] bg-[#f8f9fb] px-6 py-3.5">
          <span className="text-[12px] text-[#71717a]">
            提示：点任意品牌右上角「配置」即可上传自家模特图、包装礼盒、Logo 与默认主图组合
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-full bg-[#18181b] px-6 text-[13.5px] font-semibold text-white hover:bg-[#27272a]"
          >
            完成设定
          </button>
        </div>
      </div>
    </div>
  );
};
