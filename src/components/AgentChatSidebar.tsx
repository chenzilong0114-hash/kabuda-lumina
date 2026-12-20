import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  Compass,
  Cpu,
  Dna,
  Download,
  ExternalLink,
  Globe,
  ImagePlus,
  Layers,
  LayoutGrid,
  Loader2,
  Pin,
  Plus,
  RotateCcw,
  Sparkles,
  Undo2,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { AgentHarnessCard } from './AgentHarnessCard';
import {
  BuiltinBrowserMiniPreview,
  type LiveBrowserState,
} from './BuiltinBrowserDock';
import { KabudaBrandMark } from './KabudaBrandMark';
import { studioHistory, useStudioStore } from '../store/studioStore';
import {
  DEFAULT_SUITE_ROLES,
  type AgentChatMessage,
  type BrandDnaProfile,
  type DetailIntakeExtraAssetSlot,
  type DetailIntakePayload,
  type DetailPinpointTarget,
  type EcommercePlatform,
  type SuiteRole,
  type VisualStyleId,
} from '../types/document';

interface AgentChatSidebarProps {
  activeBrandDnaId?: string;
  onApplyExtractedBrandDna?: (dna: BrandDnaProfile) => void;
  liveBrowserState?: LiveBrowserState;
  miniBrowserVisible?: boolean;
  onExpandBuiltinBrowser?: () => void;
  onCloseMiniBrowser?: () => void;
  onUploadProductFile: (fileOrFiles: File | File[]) => void;
  onUploadStyleReferenceFile: (file: File) => void;
  onUseGeneratedAsUnderlay: (imageUrl: string) => void;
  onSendGeneratedToCanvas: (imageUrl: string, title?: string) => void;
  onGenerateFullSuite: () => void;
  onSendChatMessage: (text: string) => void;
  selectedDetailTarget?: DetailPinpointTarget | null;
  detailComposerFocusSeq?: number;
  onClearSelectedDetailTarget?: () => void;
  onUpdateDetailIntakeMessage?: (
    msgId: string,
    updater: (cur: DetailIntakePayload) => DetailIntakePayload,
  ) => void;
  onUploadDetailIntakeAsset?: (
    msgId: string,
    slotKey: DetailIntakeExtraAssetSlot['slotKey'],
    file: File,
  ) => Promise<void>;
  onSubmitDetailIntake?: (msgId: string, reuseMainPhotos: boolean) => Promise<void>;
  detailGenerating?: boolean;
  harnessModeEnabled?: boolean;
  onToggleHarnessMode?: (enabled: boolean) => void;
  harnessBudgetCny?: number;
  onChangeHarnessBudget?: (budget: number) => void;
  memoryCount?: number;
  onOpenMemoryModal?: () => void;
  onCancelHarnessRun?: (runId: string) => void;
  onResumeHarnessRun?: (
    runId: string,
    payload: { userReply?: string; uploadedFiles?: File[]; addBudgetCny?: number },
  ) => Promise<void>;
}

const PLATFORM_PILLS: Array<{ id: EcommercePlatform; label: string; ratio: string }> = [
  { id: 'xiaohongshu_3_4', label: '小红书 / 抖店', ratio: '3:4' },
  { id: 'taobao_1_1', label: '淘宝 / 天猫', ratio: '1:1' },
  { id: 'amazon_white', label: '纯白底主图', ratio: '1:1' },
  { id: 'douyin_9_16', label: '抖音竖屏', ratio: '9:16' },
];

const PHOTO_STYLE_CARDS: Array<{
  id: VisualStyleId;
  label: string;
  desc: string;
  thumb: string;
}> = [
  {
    id: 'natural_morning',
    label: '自然晨光洞石',
    desc: '通透松弛感',
    thumb: '/guides/showcase_skincare.jpg',
  },
  {
    id: 'oriental_jade',
    label: '东方雅韵宣纸',
    desc: '温润新中式',
    thumb: '/guides/showcase_tea.jpg',
  },
  {
    id: 'cartier_warm',
    label: '香槟暖金礼赞',
    desc: '节日礼盒感',
    thumb: '/guides/style_warm.jpg',
  },
  {
    id: 'obsidian_luxury',
    label: '暗调黑曜影棚',
    desc: '高反差质感',
    thumb: '/guides/style_obsidian.jpg',
  },
];

const DEFAULT_ROLE_LABELS: Record<SuiteRole, string> = {
  hero_cover: '主图封面',
  macro_detail: '细节质地特写',
  model_wearing: '上身/使用场景',
  gift_scene: '礼盒氛围陈列',
  promo_poster: '核心卖点海报',
  custom: '自定义页',
};

function renderFormattedText(content: string): React.ReactNode {
  const parts = content.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-[#18181b]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function downloadDataUrl(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

const FALLBACK_AGENT_MODELS = [
  { id: 'gem-4-neon', label: 'Gem 4 Neon (VIP)', desc: '识品 / KV拆解 / 一致性首选', tag: 'DE-vip' },
  { id: 'gem-4-hydrogen', label: 'Gem 4 Hydrogen', desc: '高速多模态看图质检', tag: '极速' },
  { id: 'gem-3.8-flash', label: 'Gem 3.8 Flash', desc: '零思考超低价初筛', tag: '省钱' },
  { id: 'claude-sonnet-5', label: 'Claude Sonnet 5', desc: '自然语言规划与改图', tag: '对话' },
];

const FALLBACK_IMAGE_MODELS = [
  { id: 'banana-3', label: 'Banana 3', desc: '旗舰 2K/4K · 多图锁型', tag: '¥0.27' },
  { id: 'gpt-image-2.6-sunburst-特价', label: 'GPT 2.6 Sunburst', desc: '特价高速 4K 变体', tag: '¥0.09' },
  { id: 'doubao-seedream-5-5-261028', label: 'Seedream 5.5', desc: '新中式 / 玉石 / 东方美学', tag: '¥0.33' },
  { id: 'banana-pro', label: 'Banana Pro', desc: '高定影棚人像佩戴', tag: '¥0.23' },
  { id: 'tt-image-2.6', label: 'TT Image 2.6', desc: '透明底道具 / 排版素材', tag: '¥0.065' },
];

function shortModelName(modelId: string): string {
  if (modelId === 'gpt-image-2.6-sunburst-特价') return 'gpt-2.6-特价';
  if (modelId === 'gpt-image-2.6-flare-特价') return 'flare-2.6';
  if (modelId === 'doubao-seedream-5-5-261028') return 'seedream-5.5';
  return modelId;
}

export const AgentChatSidebar: React.FC<AgentChatSidebarProps> = ({
  activeBrandDnaId,
  onApplyExtractedBrandDna,
  liveBrowserState,
  miniBrowserVisible,
  onExpandBuiltinBrowser,
  onCloseMiniBrowser,
  onUploadProductFile,
  onUploadStyleReferenceFile,
  onUseGeneratedAsUnderlay,
  onSendGeneratedToCanvas,
  onGenerateFullSuite,
  onSendChatMessage,
  selectedDetailTarget,
  detailComposerFocusSeq,
  onClearSelectedDetailTarget,
  onUpdateDetailIntakeMessage,
  onUploadDetailIntakeAsset,
  onSubmitDetailIntake,
  detailGenerating,
  harnessModeEnabled = true,
  onToggleHarnessMode,
  harnessBudgetCny = 3.5,
  onChangeHarnessBudget,
  memoryCount = 0,
  onOpenMemoryModal,
  onCancelHarnessRun,
  onResumeHarnessRun,
}) => {
  const chatMessages = useStudioStore((s) => s.chatMessages);
  const clearChatMessages = useStudioStore((s) => s.clearChatMessages);
  const productBrief = useStudioStore((s) => s.productBrief);
  const patchProductBrief = useStudioStore((s) => s.patchProductBrief);
  const setProductBrief = useStudioStore((s) => s.setProductBrief);
  const suiteGenerating = useStudioStore((s) => s.suiteGenerating);
  const isProcessing = useStudioStore((s) => s.isProcessing);
  const processingLabel = useStudioStore((s) => s.processingLabel);
  const switchSuitePage = useStudioStore((s) => s.switchSuitePage);
  const setCanvaViewMode = useStudioStore((s) => s.setCanvaViewMode);
  const setAgentChatOpen = useStudioStore((s) => s.setAgentChatOpen);
  const availableModels = useStudioStore((s) => s.availableModels);
  const selectedAgentModel = useStudioStore((s) => s.selectedAgentModel);
  const selectedImageModel = useStudioStore((s) => s.selectedImageModel);
  const setSelectedAgentModel = useStudioStore((s) => s.setSelectedAgentModel);
  const setSelectedImageModel = useStudioStore((s) => s.setSelectedImageModel);

  const [inputText, setInputText] = useState('');
  const [stagedFiles, setStagedFiles] = useState<Array<{ file: File; previewUrl: string }>>([]);
  const [chatDragOver, setChatDragOver] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [customModelDraft, setCustomModelDraft] = useState('');
  const modelPickerRef = useRef<HTMLDivElement>(null);
  const composerInputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (detailComposerFocusSeq && detailComposerFocusSeq > 0) {
      window.requestAnimationFrame(() => composerInputRef.current?.focus());
    }
  }, [detailComposerFocusSeq]);

  useEffect(() => {
    if (!modelPickerOpen) return;
    const onOutside = (ev: MouseEvent) => {
      if (
        modelPickerRef.current &&
        !modelPickerRef.current.contains(ev.target as Node)
      ) {
        setModelPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [modelPickerOpen]);

  const liveAgentModels =
    availableModels.filter(
      (m) => m.category === 'vision_qa' || m.category === 'agent_llm',
    ).length > 0
      ? availableModels
          .filter((m) => m.category === 'vision_qa' || m.category === 'agent_llm')
          .map((m) => ({
            id: m.id,
            label: m.label.split('·')[0]?.trim() || m.id,
            desc: m.label.split('·')[1]?.trim() || m.provider || 'Kabuda 路由',
            tag: m.recommended ? '推荐' : m.estimatedCostCny ? `¥${m.estimatedCostCny}` : 'Kabuda',
          }))
      : FALLBACK_AGENT_MODELS;

  const liveImageModels =
    availableModels.filter(
      (m) => m.category === 'image_gen' || m.category === 'image_edit',
    ).length > 0
      ? availableModels
          .filter((m) => m.category === 'image_gen' || m.category === 'image_edit')
          .slice(0, 6)
          .map((m) => ({
            id: m.id,
            label: m.label.split('·')[0]?.trim() || m.id,
            desc: m.label.split('·')[1]?.trim() || m.provider || 'Kabuda 路由',
            tag: m.estimatedCostCny ? `¥${m.estimatedCostCny}` : 'Kabuda',
          }))
      : FALLBACK_IMAGE_MODELS;

  const scrollEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const styleRefInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [chatMessages, suiteGenerating, isProcessing]);

  useEffect(() => {
    if (!isProcessing && !suiteGenerating) {
      setElapsedSec(0);
      return;
    }
    const t0 = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSec(Number(((Date.now() - t0) / 1000).toFixed(1)));
    }, 200);
    return () => window.clearInterval(timer);
  }, [isProcessing, suiteGenerating]);

  const stageIncomingFiles = (files: File[]) => {
    const valid = files
      .filter(
        (f) =>
          f.type.startsWith('image/') ||
          /\.(heic|heif|jpg|jpeg|png|webp)$/i.test(f.name),
      )
      .slice(0, 6);
    if (valid.length === 0) return;

    // If user hasn't typed draft text, send directly for zero-friction upload; otherwise stage in tray
    if (!inputText.trim() && stagedFiles.length === 0) {
      onUploadProductFile(valid);
      return;
    }
    const next = valid.map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setStagedFiles((prev) => [...prev, ...next].slice(0, 6));
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isProcessing) return;
    const trimmed = inputText.trim();
    if (stagedFiles.length > 0) {
      const filesToSend = stagedFiles.map((s) => s.file);
      stagedFiles.forEach((s) => URL.revokeObjectURL(s.previewUrl));
      setStagedFiles([]);
      setInputText('');
      onUploadProductFile(filesToSend);
      if (trimmed) {
        window.setTimeout(() => onSendChatMessage(trimmed), 200);
      }
      return;
    }
    if (!trimmed) return;
    setInputText('');
    onSendChatMessage(trimmed);
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imageFiles = items
      .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
      .map((item) => item.getAsFile())
      .filter((f): f is File => Boolean(f));
    if (imageFiles.length > 0) {
      e.preventDefault();
      stageIncomingFiles(imageFiles);
    }
  };

  const toggleBriefRole = (role: SuiteRole) => {
    if (!productBrief) return;
    const exists = productBrief.selectedRoles.includes(role);
    let next: SuiteRole[];
    if (exists) {
      if (productBrief.selectedRoles.length <= 1) return;
      next = productBrief.selectedRoles.filter((r) => r !== role);
    } else {
      next = DEFAULT_SUITE_ROLES.filter(
        (r) => productBrief.selectedRoles.includes(r) || r === role,
      );
    }
    patchProductBrief({ selectedRoles: next });
  };

  return (
    <aside
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setChatDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setChatDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setChatDragOver(false);
        const files = Array.from(e.dataTransfer.files);
        if (files.length > 0) stageIncomingFiles(files);
      }}
      className="relative flex h-full w-[396px] shrink-0 flex-col overflow-hidden border-l border-[#e5e7eb] bg-white"
      aria-label="Agent 对话框"
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,.heic,.heif"
        className="hidden"
        onChange={(e) => {
          const files = e.target.files ? Array.from(e.target.files) : [];
          if (files.length > 0) stageIncomingFiles(files);
          e.target.value = '';
        }}
      />
      <input
        ref={styleRefInputRef}
        type="file"
        accept="image/*,.heic,.heif"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onUploadStyleReferenceFile(file);
          e.target.value = '';
        }}
      />

      {/* Minimalist Clean Header */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#e5e7eb] px-4">
        <div className="flex items-center gap-2.5">
          <div className={isProcessing || suiteGenerating ? 'atelier-agent-orb rounded-lg' : ''}>
            <KabudaBrandMark size={26} />
          </div>
          <span className="text-[14.5px] font-bold tracking-tight text-[#18181b]">
            Kabuda AI 助理
          </span>
          {productBrief?.styleReferenceImageUrl && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#eff6ff] px-2 py-0.5 text-[13.5px] font-medium text-[#1d4ed8] ring-1 ring-[#bfdbfe]">
              <Pin className="h-2.5 w-2.5" />
              已挂垫图
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {onOpenMemoryModal && (
            <button
              type="button"
              onClick={onOpenMemoryModal}
              title="打开本机电商长期记忆库（审美偏好 / 视觉红线 / 质检沉淀）"
              className="flex items-center gap-1 rounded-full border border-[#dbeafe] bg-[#eff6ff] px-2.5 py-1 text-[12.5px] font-semibold text-[#1d4ed8] transition-colors hover:border-[#2563eb]"
            >
              <Brain className="h-3.5 w-3.5" />
              <span>记忆 {memoryCount}</span>
            </button>
          )}
          {(chatMessages.length > 0 || productBrief) && (
            <button
              type="button"
              onClick={() => {
                setProductBrief(null);
                clearChatMessages();
                useStudioStore.getState().replaceSuitePages([], 0);
              }}
              title="开启新会话"
              className="flex items-center gap-1 rounded-full border border-[#e5e3dc] bg-[#f8f9fb] px-2.5 py-1 text-[14px] font-medium text-[#52525b] transition-colors hover:border-[#18181b] hover:text-[#18181b]"
            >
              <RotateCcw className="h-3 w-3" />
              <span>清空</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setAgentChatOpen(false)}
            title="收起对话栏"
            className="flex h-7 w-7 items-center justify-center rounded-full text-[#64748b] hover:bg-[#f4f3ef] hover:text-[#18181b]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Pure, Zero-Onboarding Chat Stream */}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-5">
        {chatMessages.length === 0 && !isProcessing && (
          <div className="flex h-full flex-col items-center justify-center px-2 text-center">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#dbeafe] bg-[#eff6ff] px-3 py-1 text-[12px] font-semibold text-[#2563eb]">
              <Zap className="h-3.5 w-3.5" />
              <span>Visual Agent Harness 闭环引擎 · 本机记忆 {memoryCount} 条</span>
            </div>
            <p className="mt-2.5 text-[14px] leading-relaxed text-[#52525b]">
              发一句完整目标，我会自动拆解步骤、调工具、视觉打分验收、不达标自动重绘直到交付，不会半路停下。
            </p>
            <div className="mt-4 w-full space-y-2 text-left">
              {[
                '记住以后背景偏爱浅米洞石与自然侧逆光，不要廉价红标签；帮我生成 2 张高定香水商业主图并自动验收挑最佳',
                '帮我拆解观夏风格并锁定品牌 DNA，再做一套电商主图并自动质检修复',
                '拖入商品图后一键完成：识品 → 5 张主图 → 自动一致性质检修复 → 6 屏详情页',
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setInputText(sample)}
                  className="block w-full rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] px-3.5 py-2.5 text-[13px] leading-snug text-[#27272a] transition-colors hover:border-[#2563eb] hover:bg-white"
                >
                  <span className="font-semibold text-[#2563eb]">⚡ </span>
                  {sample}
                </button>
              ))}
            </div>
          </div>
        )}

        {chatMessages.map((msg: AgentChatMessage) => {
          /* ---------------- AUTONOMOUS HARNESS LIVE MISSION CARD ---------------- */
          if (msg.kind === 'harness_run' && msg.harnessRun) {
            return (
              <AgentHarnessCard
                key={msg.id}
                run={msg.harnessRun}
                onCancel={(runId) => onCancelHarnessRun?.(runId)}
                onResume={async (runId, payload) => {
                  if (onResumeHarnessRun) await onResumeHarnessRun(runId, payload);
                }}
                onOpenViewMode={(mode) => useStudioStore.getState().setCanvaViewMode(mode)}
                onOpenMemoryModal={() => onOpenMemoryModal?.()}
                onSendPreviewToCanvas={(url, title) => onSendGeneratedToCanvas(url, title)}
              />
            );
          }

          /* ---------------- USER MESSAGE + OPTIONAL ATTACHMENT THUMBS ---------------- */
          if (msg.role === 'user') {
            return (
              <div key={msg.id} className="flex flex-col items-end gap-1.5">
                {msg.attachmentThumbs && msg.attachmentThumbs.length > 0 && (
                  <div className="flex flex-wrap justify-end gap-1.5">
                    {msg.attachmentThumbs.map((thumb, idx) => (
                      <img
                        key={idx}
                        src={thumb}
                        alt={`附件 ${idx + 1}`}
                        className="h-14 w-14 rounded-xl border border-[#e5e7eb] object-cover shadow-2xs"
                      />
                    ))}
                  </div>
                )}
                <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-[#18181b] px-3.5 py-2.5 text-[14px] leading-relaxed text-white">
                  {msg.content}
                </div>
              </div>
            );
          }

          /* ---------------- IN-CHAT GENERATED IMAGE / UNDERLAY ("垫图") CARD ---------------- */
          if (msg.kind === 'generated_image' && msg.generatedImage) {
            const gi = msg.generatedImage;
            return (
              <div key={msg.id} className="space-y-2.5">
                {msg.content && (
                  <div className="text-[13px] leading-relaxed text-[#27272a]">
                    {renderFormattedText(msg.content)}
                  </div>
                )}
                <div className="overflow-hidden rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] shadow-[0_6px_24px_rgba(0,0,0,0.05)]">
                  <div className="relative overflow-hidden bg-[#eef2f6]">
                    <img
                      src={gi.imageUrl}
                      alt={gi.labelZh ?? 'AI 生成图片'}
                      className="atelier-photo-reveal max-h-[360px] w-full object-contain"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[#ece9e1] bg-white px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUseGeneratedAsUnderlay(gi.imageUrl)}
                        className="flex items-center gap-1 rounded-full bg-[#18181b] px-2.5 py-1 text-[14px] font-medium text-white hover:bg-[#27272a]"
                      >
                        <Pin className="h-3 w-3 text-[#60a5fa]" />
                        <span>设为参考垫图</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSendGeneratedToCanvas(gi.imageUrl, gi.labelZh ?? '对话生成图')
                        }
                        className="flex items-center gap-1 rounded-full border border-[#e2dfd7] bg-[#f8f9fb] px-2.5 py-1 text-[14px] font-medium text-[#3f3f46] hover:border-[#18181b] hover:text-[#18181b]"
                      >
                        <Layers className="h-3 w-3" />
                        <span>放入左侧画布</span>
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        downloadDataUrl(
                          gi.imageUrl,
                          `${(gi.labelZh ?? 'Lumina_垫图').replace(/\s+/g, '_')}.png`,
                        )
                      }
                      title="下载原图"
                      className="flex h-7 w-7 items-center justify-center rounded-full text-[#71717a] hover:bg-[#f4f3ef] hover:text-[#18181b]"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          }

          /* ---------------- REVERSE DETAIL-PAGE INTAKE CARD (AGENT COLLECTS SPECS & ASSETS) ---------------- */
          if (msg.kind === 'detail_intake' && msg.detailIntake) {
            const intake = msg.detailIntake;
            const disabled = Boolean(detailGenerating) || isProcessing;
            return (
              <div key={msg.id} className="space-y-2.5">
                <div className="text-[14px] leading-relaxed text-[#27272a]">
                  {renderFormattedText(msg.content)}
                </div>

                <div className="overflow-hidden rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] shadow-[0_6px_24px_rgba(0,0,0,0.04)]">
                  {/* Channel Rhythm Selector */}
                  <div className="border-b border-[#ece9e1] bg-white p-3">
                    <div className="mb-1.5 text-[14px] font-semibold text-[#52525b]">
                      详情页渠道风格与节奏
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          ['taobao_tmall', '淘宝 / 天猫', '6 屏深度品牌叙事'],
                          ['douyin_xhs', '抖音 / 小红书', '前三屏视觉暴击'],
                        ] as const
                      ).map(([id, title, sub]) => {
                        const active = intake.channel === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            disabled={disabled}
                            onClick={() =>
                              onUpdateDetailIntakeMessage?.(msg.id, (cur) => ({
                                ...cur,
                                channel: id,
                              }))
                            }
                            className={`rounded-xl border px-2.5 py-2 text-left transition-all ${
                              active
                                ? 'border-[#18181b] bg-[#18181b] text-white'
                                : 'border-[#e5e7eb] bg-[#f8f9fb] text-[#18181b] hover:border-[#b8b4a8]'
                            }`}
                          >
                            <div className="text-[13px] font-semibold">{title}</div>
                            <div
                              className={`text-[13.5px] ${
                                active ? 'text-white/70' : 'text-[#64748b]'
                              }`}
                            >
                              {sub}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Category-Specific Real Measurements / Conversion Facts */}
                  <div className="space-y-2 p-3">
                    <div className="text-[14px] font-semibold text-[#52525b]">
                      真实核心参数（将直接写入尺寸标尺图与规格墙）
                    </div>
                    <div className="space-y-1.5">
                      {intake.fields.map((field) => (
                        <div key={field.key} className="flex items-center gap-2">
                          <span className="w-[88px] shrink-0 text-[14px] font-medium text-[#52525b]">
                            {field.labelZh}
                          </span>
                          <input
                            type="text"
                            disabled={disabled}
                            value={field.value}
                            placeholder={field.placeholderZh}
                            onChange={(e) => {
                              const val = e.target.value;
                              onUpdateDetailIntakeMessage?.(msg.id, (cur) => ({
                                ...cur,
                                fields: cur.fields.map((f) =>
                                  f.key === field.key ? { ...f, value: val } : f,
                                ),
                              }));
                            }}
                            className="h-7.5 min-w-0 flex-1 rounded-lg border border-[#e5e7eb] bg-white px-2.5 text-[13px] text-[#18181b] outline-none placeholder:text-[#a1a1aa] focus:border-[#18181b]"
                          />
                        </div>
                      ))}
                    </div>

                    {/* Optional Real-Asset Reverse Upload Slots */}
                    <div className="pt-2">
                      <div className="mb-1.5 text-[14px] font-semibold text-[#52525b]">
                        可选补充实拍素材（未传的由影棚自动拍摄）
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {intake.extraAssets.map((slot) => (
                          <label
                            key={slot.slotKey}
                            title={slot.hintZh}
                            className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed p-2 text-center transition-colors ${
                              slot.imageUrl
                                ? 'border-emerald-300 bg-emerald-50/70'
                                : 'border-[#d8d4c8] bg-white hover:border-[#18181b]'
                            }`}
                          >
                            <input
                              type="file"
                              accept="image/*,.heic,.heif"
                              disabled={disabled}
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (file) {
                                  void onUploadDetailIntakeAsset?.(msg.id, slot.slotKey, file);
                                }
                                e.currentTarget.value = '';
                              }}
                            />
                            {slot.imageUrl ? (
                              <img
                                src={slot.imageUrl}
                                alt={slot.labelZh}
                                className="mb-1 h-10 w-10 rounded-lg object-cover ring-1 ring-black/10"
                              />
                            ) : (
                              <ImagePlus className="mb-1 h-4 w-4 text-[#2563eb]" />
                            )}
                            <span className="line-clamp-1 text-[13.5px] font-semibold text-[#18181b]">
                              {slot.labelZh}
                            </span>
                            <span className="text-[9px] text-[#64748b]">
                              {slot.imageUrl ? '已补充 ✓' : '点击补传'}
                            </span>
                          </label>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5 pt-2">
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => void onSubmitDetailIntake?.(msg.id, false)}
                        className="flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-[#18181b] text-[13.5px] font-semibold text-white transition-colors hover:bg-[#27272a] disabled:opacity-45"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-[#60a5fa]" />
                        <span>
                          {detailGenerating
                            ? '正在实时动效搭建 6 屏详情页...'
                            : '确认信息 · 影棚实拍并实时搭建 6 屏详情页'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => void onSubmitDetailIntake?.(msg.id, true)}
                        className="flex h-8 w-full items-center justify-center gap-1 rounded-full border border-[#dfdace] bg-white text-[13px] font-semibold text-[#18181b] transition-colors hover:border-[#18181b] disabled:opacity-45"
                      >
                        <span>复用现有主图底图 · 极速搭建 6 屏详情页</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          }

          /* ---------------- STRUCTURED REQUIREMENT CONFIRMATION CARD ---------------- */
          if (msg.kind === 'analysis_form' && productBrief) {
            return (
              <div key={msg.id} className="space-y-2.5">
                <div className="text-[14px] leading-relaxed text-[#27272a]">
                  {renderFormattedText(msg.content)}
                </div>

                <div className="overflow-hidden rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] shadow-[0_6px_24px_rgba(0,0,0,0.04)]">
                  <div className="flex items-start gap-3 border-b border-[#ece9e1] bg-white p-3">
                    <div className="h-13 w-13 shrink-0 overflow-hidden rounded-xl border border-[#eae7df] bg-[#f8f9fb]">
                      <img
                        src={productBrief.sourceImageUrl ?? productBrief.productCutoutUrl}
                        alt={productBrief.productName}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      {productBrief.industryLabel && (
                        <span className="inline-block rounded-full bg-[#eff6ff] px-2 py-0.5 text-[13.5px] font-semibold text-[#1d4ed8]">
                          {productBrief.industryLabel}
                        </span>
                      )}
                      <input
                        type="text"
                        value={productBrief.productName}
                        onChange={(e) => patchProductBrief({ productName: e.target.value })}
                        className="w-full truncate rounded-md border border-transparent bg-transparent px-1 py-0.5 text-[14px] font-semibold text-[#18181b] outline-none hover:bg-[#f8f9fb] focus:border-[#18181b] focus:bg-white"
                      />
                      <input
                        type="text"
                        value={productBrief.metalLabel}
                        onChange={(e) => patchProductBrief({ metalLabel: e.target.value })}
                        placeholder="核心材质与结构锚点"
                        className="w-full truncate rounded-md border border-[#ebe8e0] bg-[#f8f9fb] px-2 py-0.5 text-[14px] text-[#52525b] outline-none focus:border-[#18181b] focus:bg-white"
                      />
                    </div>
                  </div>

                  <div className="space-y-3 p-3">
                    <div>
                      <div className="mb-1.5 text-[14px] font-semibold text-[#52525b]">
                        平台比例
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {PLATFORM_PILLS.map((p) => {
                          const active = productBrief.platform === p.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => patchProductBrief({ platform: p.id })}
                              className={`flex items-center justify-between rounded-xl border px-2.5 py-1.5 text-[13px] transition-all ${
                                active
                                  ? 'border-[#18181b] bg-[#18181b] font-medium text-white'
                                  : 'border-[#e5e7eb] bg-white text-[#52525b] hover:border-[#b8b4a8]'
                              }`}
                            >
                              <span className="truncate">{p.label}</span>
                              <span className="font-mono text-[13.5px] opacity-70">{p.ratio}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <span className="text-[14px] font-semibold text-[#52525b]">
                          视觉调性 / 参考垫图
                        </span>
                        <button
                          type="button"
                          onClick={() => styleRefInputRef.current?.click()}
                          className="flex items-center gap-1 text-[14px] font-medium text-[#2563eb] hover:underline"
                        >
                          <ImagePlus className="h-3 w-3" />
                          <span>{productBrief.styleReferenceImageUrl ? '换垫图' : '传垫图'}</span>
                        </button>
                      </div>

                      {productBrief.styleReferenceImageUrl && (
                        <div className="mb-2 flex items-center justify-between rounded-xl border border-[#e3d5be] bg-[#eff6ff] p-2 text-[14px] text-[#7c5c34]">
                          <div className="flex items-center gap-2">
                            <img
                              src={productBrief.styleReferenceImageUrl}
                              alt="参考垫图"
                              className="h-8 w-8 rounded-lg object-cover ring-1 ring-black/10"
                            />
                            <span>已锁定该垫图的场景氛围与构图</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => patchProductBrief({ styleReferenceImageUrl: undefined })}
                            className="text-[#64748b] hover:text-[#18181b]"
                          >
                            移除
                          </button>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-1.5">
                        {PHOTO_STYLE_CARDS.map((s) => {
                          const active = productBrief.styleId === s.id;
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => patchProductBrief({ styleId: s.id })}
                              className={`flex items-center gap-2 rounded-xl border p-1.5 text-left transition-all ${
                                active
                                  ? 'border-[#18181b] bg-white ring-1 ring-[#18181b]'
                                  : 'border-[#e5e7eb] bg-white hover:border-[#bfbba8]'
                              }`}
                            >
                              <img
                                src={s.thumb}
                                alt={s.label}
                                className="h-9 w-9 shrink-0 rounded-lg object-cover"
                              />
                              <div className="min-w-0">
                                <div className="truncate text-[14px] font-semibold text-[#18181b]">
                                  {s.label}
                                </div>
                                <div className="truncate text-[13.5px] text-[#64748b]">{s.desc}</div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="mb-1.5 text-[14px] font-semibold text-[#52525b]">
                        推荐套图（{productBrief.selectedRoles.length} 张）
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {DEFAULT_SUITE_ROLES.map((role) => {
                          const checked = productBrief.selectedRoles.includes(role);
                          const customTitle =
                            productBrief.recommendedRoleSpecs?.[role]?.titleZh?.replace(
                              /^\d+\s*/,
                              '',
                            ) ?? DEFAULT_ROLE_LABELS[role];
                          return (
                            <button
                              key={role}
                              type="button"
                              onClick={() => toggleBriefRole(role)}
                              className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[14px] transition-all ${
                                checked
                                  ? 'border-[#18181b] bg-[#18181b] font-medium text-white'
                                  : 'border-[#e5e7eb] bg-white text-[#71717a] hover:text-[#18181b]'
                              }`}
                            >
                              {checked && <Check className="h-2.5 w-2.5" />}
                              <span>{customTitle}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={productBrief.suggestedHeadline}
                        onChange={(e) =>
                          patchProductBrief({ suggestedHeadline: e.target.value })
                        }
                        placeholder="主标题文案"
                        className="h-8.5 min-w-0 flex-1 rounded-xl border border-[#e5e7eb] bg-white px-2.5 text-[13px] text-[#18181b] outline-none focus:border-[#18181b]"
                      />
                      <input
                        type="text"
                        value={productBrief.suggestedPrice}
                        onChange={(e) =>
                          patchProductBrief({ suggestedPrice: e.target.value })
                        }
                        placeholder="¥299"
                        className="h-8.5 w-20 shrink-0 rounded-xl border border-[#e5e7eb] bg-white px-2 text-center font-mono text-[13px] font-semibold text-[#18181b] outline-none focus:border-[#18181b]"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={suiteGenerating || isProcessing}
                      onClick={onGenerateFullSuite}
                      className="flex h-9.5 w-full items-center justify-center gap-2 rounded-xl bg-[#18181b] text-[13.5px] font-semibold text-white transition-all hover:bg-[#27272a] disabled:opacity-45"
                    >
                      {suiteGenerating ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#60a5fa]" />
                          <span>正在生成套图...</span>
                        </>
                      ) : (
                        <span>生成整套 {productBrief.selectedRoles.length} 张电商图</span>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          }

          /* ---------------- SUITE GENERATION TIMELINE ---------------- */
          if (msg.kind === 'suite_progress') {
            const allDone =
              msg.progressItems?.every((item) => item.status === 'done') ?? false;
            return (
              <div
                key={msg.id}
                className="overflow-hidden rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] p-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[13.5px] font-semibold text-[#18181b]">
                    {allDone ? '已生成全部套图' : '正在显影套图...'}
                  </span>
                  {allDone && (
                    <button
                      type="button"
                      onClick={() => setCanvaViewMode('suite_grid')}
                      className="flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[13.5px] font-medium text-[#18181b] ring-1 ring-black/8 hover:bg-[#18181b] hover:text-white"
                    >
                      <LayoutGrid className="h-3 w-3" />
                      <span>总览</span>
                    </button>
                  )}
                </div>

                <div className="mt-2 space-y-1">
                  {(msg.progressItems ?? []).map((item) => (
                    <div
                      key={`${item.role}_${item.pageIndex}`}
                      className="flex items-center justify-between rounded-xl bg-white px-2.5 py-1.5 text-[13px] ring-1 ring-black/4"
                    >
                      <div className="flex items-center gap-2">
                        {item.status === 'done' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#10b981]" />
                        ) : item.status === 'running' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2563eb]" />
                        ) : (
                          <span className="h-3 w-3 rounded-full border border-[#d1d5db]" />
                        )}
                        <span className="text-[#18181b]">{item.title}</span>
                      </div>

                      {item.status === 'done' && (
                        <button
                          type="button"
                          onClick={() => {
                            switchSuitePage(item.pageIndex);
                            setCanvaViewMode('single');
                          }}
                          className="text-[14px] font-medium text-[#2563eb] hover:underline"
                        >
                          查看
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          }

          /* ---------------- LIVE BROWSER & REAL-TIME SEARCH DNA BREAKDOWN ---------------- */
          if (msg.kind === 'browser_research' && msg.browserResearch) {
            const br = msg.browserResearch;
            const dna = br.extractedBrandDna;
            const isDnaLocked = Boolean(dna && activeBrandDnaId === dna.id);
            const shots = [br.heroScreenshotUrl, br.detailScreenshotUrl].filter(
              (u): u is string => Boolean(u),
            );

            return (
              <div key={msg.id} className="space-y-2.5">
                <div className="overflow-hidden rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] p-3">
                  {/* Top Browser Badge Row */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#18181b] px-2.5 py-0.5 text-[13.5px] font-semibold text-white">
                        <Globe className="h-3 w-3 text-[#60a5fa]" />
                        <span>
                          {br.engineUsed === 'builtin-chromium'
                            ? '内置浏览器实时巡航'
                            : br.engineUsed === 'ego-browser' ||
                                br.engineUsed === 'agent-browser'
                              ? '浏览器实时巡航'
                              : '全网实时检索'}
                        </span>
                      </span>
                      {br.platformLabel && (
                        <span className="rounded-full border border-[#e5e7eb] bg-white px-2 py-0.5 text-[13.5px] font-medium text-[#52525b]">
                          {br.platformLabel}
                        </span>
                      )}
                    </div>
                    {br.sourceUrl && (
                      <a
                        href={br.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[14px] font-medium text-[#2563eb] hover:underline"
                      >
                        <span>打开原页</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>

                  {/* Summary Reply */}
                  <div className="mt-2 text-[14px] leading-relaxed text-[#27272a]">
                    {renderFormattedText(msg.content)}
                  </div>

                  {/* Live Browser Viewport Screenshots */}
                  {shots.length > 0 && (
                    <div
                      className={`mt-2.5 grid gap-1.5 ${
                        shots.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
                      }`}
                    >
                      {shots.map((shotUrl, sIdx) => (
                        <div
                          key={sIdx}
                          className="group relative overflow-hidden rounded-xl border border-[#e5e7eb] bg-white"
                        >
                          <img
                            src={shotUrl}
                            alt={`浏览器实时快照 ${sIdx + 1}`}
                            className="h-28 w-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
                          />
                          <span className="absolute bottom-1.5 left-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[13px] font-medium text-white backdrop-blur-xs">
                            {sIdx === 0 ? '实时画面快照 01' : '详情视觉快照 02'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Hand-off Prompt When User Login/Confirmation Is Needed in Browser */}
                  {br.needsUserBrowserAction && (
                    <div className="mt-2.5 rounded-xl border border-[#ead6b3] bg-[#fdf8ef] p-2.5">
                      <div className="text-[13px] leading-relaxed text-[#6b4e24]">
                        {br.userActionHintZh ??
                          '已在内置浏览器打开该页面，请展开浏览器登录后继续拆解：'}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {onExpandBuiltinBrowser && (
                          <button
                            type="button"
                            onClick={onExpandBuiltinBrowser}
                            className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#18181b] bg-white px-2.5 text-[13px] font-semibold text-[#18181b] hover:bg-[#f8f9fb]"
                          >
                            <Globe className="h-3.5 w-3.5 text-[#2563eb]" />
                            <span>展开内置浏览器扫码/操作</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isProcessing}
                          onClick={() =>
                            onSendChatMessage('我弄好了，继续拆解当前浏览器页面并生成 DNA')
                          }
                          className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#18181b] px-2.5 text-[13px] font-semibold text-white hover:bg-[#27272a]"
                        >
                          <Compass className="h-3.5 w-3.5 text-[#60a5fa]" />
                          <span>继续拆解生成 DNA</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* 4-Dimension Visual Style Breakdown */}
                  {br.styleBreakdown && (
                    <div className="mt-2.5 space-y-1.5 rounded-xl border border-[#e8e5dd] bg-white p-2.5 text-[13px]">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#18181b]">
                          {br.styleBreakdown.brandOrShopName}
                        </span>
                        <span className="text-[13.5px] text-[#2563eb]">视觉拆解报告</span>
                      </div>
                      <div className="text-[14px] font-medium text-[#52525b]">
                        定位：{br.styleBreakdown.visualPositioning}
                      </div>
                      <div className="grid grid-cols-1 gap-1 border-t border-[#f1efe9] pt-1.5 text-[14px] text-[#52525b]">
                        <div>
                          <span className="font-semibold text-[#18181b]">色彩：</span>
                          {br.styleBreakdown.colorSystemZh}
                        </div>
                        <div>
                          <span className="font-semibold text-[#18181b]">版式：</span>
                          {br.styleBreakdown.compositionAndGridZh}
                        </div>
                        <div>
                          <span className="font-semibold text-[#18181b]">光影道具：</span>
                          {br.styleBreakdown.lightingAndPropsZh}
                        </div>
                        <div>
                          <span className="font-semibold text-[#18181b]">文案语调：</span>
                          {br.styleBreakdown.copywritingToneZh}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Real-Time Search Citations */}
                  {br.citations && br.citations.length > 0 && (
                    <div className="mt-2 space-y-1 rounded-xl border border-[#ece9e1] bg-white p-2">
                      <div className="text-[13.5px] font-semibold tracking-wide text-[#71717a] uppercase">
                        实时检索来源 ({br.citations.length})
                      </div>
                      {br.citations.slice(0, 3).map((cit, cIdx) => (
                        <a
                          key={cIdx}
                          href={cit.url}
                          target="_blank"
                          rel="noreferrer"
                          className="block truncate text-[14px] text-[#3f3f46] hover:text-[#2563eb] hover:underline"
                        >
                          {cIdx + 1}. {cit.title}
                        </a>
                      ))}
                    </div>
                  )}

                  {/* Extracted Brand DNA Lock Card */}
                  {dna && (
                    <div className="mt-2.5 rounded-xl border border-[#dfd9cc] bg-white p-2.5 shadow-2xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <Dna className="h-3.5 w-3.5 shrink-0 text-[#2563eb]" />
                          <span className="truncate text-[13.5px] font-semibold text-[#18181b]">
                            {dna.brandName}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {[
                            dna.palette.surfaceHex,
                            dna.palette.primaryTextHex,
                            dna.palette.secondaryTextHex,
                            dna.palette.accentBgHex,
                            dna.palette.accentTextHex,
                          ].map((hex, hIdx) => (
                            <span
                              key={hIdx}
                              title={hex}
                              className="h-3.5 w-3.5 rounded-full border border-black/15"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      </div>
                      <div className="mt-1 text-[14px] text-[#71717a]">
                        {dna.positioningTagline}
                      </div>

                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => onApplyExtractedBrandDna?.(dna)}
                          className={`flex h-7.5 flex-1 items-center justify-center gap-1 rounded-lg px-2.5 text-[14px] font-semibold transition-all ${
                            isDnaLocked
                              ? 'bg-[#18181b] text-[#60a5fa]'
                              : 'border border-[#18181b] bg-white text-[#18181b] hover:bg-[#18181b] hover:text-white'
                          }`}
                        >
                          {isDnaLocked ? (
                            <>
                              <Check className="h-3 w-3" />
                              <span>已锁定该品牌 DNA</span>
                            </>
                          ) : (
                            <>
                              <Dna className="h-3 w-3" />
                              <span>锁定为当前品牌 DNA</span>
                            </>
                          )}
                        </button>

                        {shots[0] && (
                          <button
                            type="button"
                            onClick={() => onUseGeneratedAsUnderlay(shots[0]!)}
                            className="flex h-7.5 items-center gap-1 rounded-lg border border-[#e5e7eb] bg-[#f8f9fb] px-2.5 text-[14px] font-medium text-[#18181b] hover:border-[#18181b]"
                          >
                            <Pin className="h-3 w-3" />
                            <span>设为垫图</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Quick Follow-Up Actions */}
                {msg.quickReplies && msg.quickReplies.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {msg.quickReplies.map((qr, qIdx) => (
                      <button
                        key={qIdx}
                        type="button"
                        disabled={isProcessing}
                        onClick={() => onSendChatMessage(qr)}
                        className="rounded-full border border-[#e4e1d8] bg-white px-2.5 py-1 text-[14px] font-medium text-[#3f3f46] transition-colors hover:border-[#18181b] hover:text-[#18181b]"
                      >
                        {qr}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          }

          /* ---------------- EDIT RECEIPT ---------------- */
          if (msg.kind === 'edit_receipt') {
            return (
              <div
                key={msg.id}
                className="rounded-2xl border border-[#d1fae5] bg-[#f6fef9] p-3"
              >
                <div className="mb-1 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 text-[14px] font-semibold text-[#059669]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    已完成
                  </span>
                  <button
                    type="button"
                    onClick={() => studioHistory.undo()}
                    className="flex items-center gap-1 text-[14px] text-[#71717a] hover:text-[#18181b]"
                  >
                    <Undo2 className="h-3 w-3" />
                    <span>撤销</span>
                  </button>
                </div>
                <div className="text-[14px] leading-relaxed text-[#27272a]">
                  {renderFormattedText(msg.content)}
                </div>
              </div>
            );
          }

          /* ---------------- PLAIN ASSISTANT REPLY ---------------- */
          if (msg.kind === 'welcome') return null;

          return (
            <div
              key={msg.id}
              className="text-[13px] leading-relaxed text-[#27272a] whitespace-pre-line"
            >
              {renderFormattedText(msg.content)}
            </div>
          );
        })}

        {/* Live Animated Status Pill While Generating */}
        {(isProcessing || suiteGenerating) && (
          <div className="overflow-hidden rounded-2xl border border-[#bfdbfe] bg-[#eff6ff] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="atelier-agent-orb flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#18181b] text-[13.5px] text-[#60a5fa]">
                  ✦
                </span>
                <span className="truncate text-[13.5px] font-medium text-[#5c4528]">
                  {processingLabel ?? '生成中...'}
                </span>
              </div>
              <span className="shrink-0 font-mono text-[14px] text-[#2563eb]">
                {elapsedSec.toFixed(1)}s
              </span>
            </div>
            <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[#ede2d0]">
              <div className="atelier-progress-bar h-full w-1/3 rounded-full bg-[#2563eb]" />
            </div>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Bottom Real-Time Built-In Browser Working Preview + Minimalist Chat Composer */}
      <div className="shrink-0 border-t border-[#eef2f6] bg-white p-3">
        {liveBrowserState && (
          <BuiltinBrowserMiniPreview
            liveState={liveBrowserState}
            visible={Boolean(miniBrowserVisible)}
            onExpandInteractive={() => onExpandBuiltinBrowser?.()}
            onClose={() => onCloseMiniBrowser?.()}
          />
        )}

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-[#d1d5db] bg-[#f8f9fb] p-2.5 transition-all focus-within:border-[#18181b] focus-within:bg-white focus-within:shadow-[0_4px_20px_rgba(0,0,0,0.06)]"
        >
          {stagedFiles.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5 px-1">
              {stagedFiles.map((item, idx) => (
                <div key={idx} className="relative h-12 w-12">
                  <img
                    src={item.previewUrl}
                    alt={item.file.name}
                    className="h-full w-full rounded-lg border border-[#e5e7eb] object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      URL.revokeObjectURL(item.previewUrl);
                      setStagedFiles((prev) => prev.filter((_, i) => i !== idx));
                    }}
                    className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#18181b] text-[13.5px] text-white"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Pinned Pinpoint Element / Marquee Region / Section Target Pill */}
          {selectedDetailTarget && (
            <div className="mb-1.5 flex items-start justify-between gap-2 rounded-xl border border-[#2563eb]/45 bg-[#f9f4ea] px-2.5 py-1.5 text-[14px]">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 font-semibold text-[#18181b]">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#2563eb]" />
                  <span className="truncate">
                    {selectedDetailTarget.mode === 'element'
                      ? `已点选：${selectedDetailTarget.sectionTitleZh} → ${selectedDetailTarget.elementRoleZh || '元素'}`
                      : selectedDetailTarget.mode === 'region'
                        ? `已框选区域：${selectedDetailTarget.sectionTitleZh}${
                            selectedDetailTarget.regionElements?.length
                              ? `（含 ${selectedDetailTarget.regionElements.length} 个元素）`
                              : ''
                          }`
                        : `已锁定整屏：${selectedDetailTarget.sectionTitleZh}`}
                  </span>
                </div>
                {selectedDetailTarget.mode === 'element' && selectedDetailTarget.elementText && (
                  <div className="mt-0.5 truncate pl-3.5 text-[13.5px] text-[#78613b]">
                    「{selectedDetailTarget.elementText}」
                  </div>
                )}
                {selectedDetailTarget.mode === 'region' &&
                  selectedDetailTarget.regionElements &&
                  selectedDetailTarget.regionElements.length > 0 && (
                    <div className="mt-0.5 truncate pl-3.5 text-[13.5px] text-[#78613b]">
                      命中：
                      {selectedDetailTarget.regionElements
                        .slice(0, 3)
                        .map((e) => `${e.roleZh}「${e.text.slice(0, 10)}」`)
                        .join('、')}
                    </div>
                  )}
              </div>
              <button
                type="button"
                onClick={() => onClearSelectedDetailTarget?.()}
                className="shrink-0 rounded-full px-1.5 text-[13.5px] text-[#71717a] hover:bg-black/5 hover:text-[#18181b]"
              >
                取消 ×
              </button>
            </div>
          )}

          {/* Autonomous Harness Engine Mode + Budget Guardrail Bar */}
          <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5 border-b border-[#f1f5f9] pb-2">
            <div className="flex items-center gap-1 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] p-0.5">
              <button
                type="button"
                onClick={() => onToggleHarnessMode?.(true)}
                className={`flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold transition-colors ${
                  harnessModeEnabled
                    ? 'bg-[#18181b] text-white'
                    : 'text-[#64748b] hover:text-[#18181b]'
                }`}
              >
                <Zap className={`h-3 w-3 ${harnessModeEnabled ? 'text-[#60a5fa]' : ''}`} />
                <span>闭环 Harness</span>
              </button>
              <button
                type="button"
                onClick={() => onToggleHarnessMode?.(false)}
                className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold transition-colors ${
                  !harnessModeEnabled
                    ? 'bg-white text-[#18181b] shadow-2xs'
                    : 'text-[#64748b] hover:text-[#18181b]'
                }`}
              >
                单步对话
              </button>
            </div>

            {harnessModeEnabled && (
              <div className="flex items-center gap-1.5 text-[12px] text-[#52525b]">
                <span>预算上限</span>
                <select
                  value={harnessBudgetCny}
                  onChange={(e) => onChangeHarnessBudget?.(Number(e.target.value) || 3.5)}
                  aria-label="闭环预算上限"
                  className="h-6.5 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-2 font-mono text-[12px] font-semibold text-[#18181b] outline-none hover:border-[#2563eb]"
                >
                  <option value={1}>¥1</option>
                  <option value={3.5}>¥3.5</option>
                  <option value={8}>¥8</option>
                  <option value={15}>¥15</option>
                </select>
              </div>
            )}
          </div>

          <textarea
            ref={composerInputRef}
            rows={2}
            value={inputText}
            onPaste={handlePaste}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder={
              selectedDetailTarget
                ? selectedDetailTarget.mode === 'element'
                  ? `告诉 Agent 怎么改这个「${selectedDetailTarget.elementRoleZh || '元素'}」（如：改文案、字号改大换金色、删掉）...`
                  : selectedDetailTarget.mode === 'region'
                    ? `告诉 Agent 怎么改「${selectedDetailTarget.sectionTitleZh}」的框选区域（如：这里加个限量徽章、改这几行文字）...`
                    : `告诉 Agent 怎么改「${selectedDetailTarget.sectionTitleZh}」（如：换深色背景、改尺寸参数、重拍更通透光影）...`
                : '贴淘宝/品牌链接拆解 DNA、实时搜风格、发话生垫图，或直接拖入商品图...'
            }
            className="w-full resize-none bg-transparent px-1 py-0.5 text-[13px] leading-relaxed text-[#18181b] placeholder-[#9c9ca6] outline-none"
          />

          <div className="mt-1.5 flex items-center justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => fileInputRef.current?.click()}
                title="上传商品图片"
                className="flex h-7 items-center gap-1 rounded-full border border-[#e4e1d8] bg-white px-2.5 text-[14px] font-medium text-[#52525b] hover:border-[#18181b] hover:text-[#18181b]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>传商品图</span>
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => styleRefInputRef.current?.click()}
                title="上传参考垫图"
                className="flex h-7 items-center gap-1 rounded-full border border-[#e4e1d8] bg-white px-2.5 text-[14px] font-medium text-[#71717a] hover:border-[#18181b] hover:text-[#18181b]"
              >
                <ImagePlus className="h-3 w-3" />
                <span>传垫图</span>
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => onExpandBuiltinBrowser?.()}
                title="打开内置跨平台浏览器（Windows / macOS 通用，可自由访问淘宝/品牌链接并一键拆解 DNA）"
                className="flex h-7 items-center gap-1 rounded-full border border-[#e4e1d8] bg-white px-2.5 text-[14px] font-medium text-[#71717a] hover:border-[#18181b] hover:text-[#18181b]"
              >
                <Globe className="h-3 w-3 text-[#2563eb]" />
                <span>浏览器</span>
              </button>

              {/* Kabuda AI Live Model Selector Popover */}
              <div ref={modelPickerRef} className="relative">
                <button
                  type="button"
                  onClick={() => setModelPickerOpen((v) => !v)}
                  title="切换 Kabuda AI 识图/对话模型与生图模型"
                  className={`flex h-7 items-center gap-1 rounded-full border px-2.5 text-[14px] font-medium transition-colors ${
                    modelPickerOpen
                      ? 'border-[#18181b] bg-[#18181b] text-white'
                      : 'border-[#e4e1d8] bg-white text-[#3f3f46] hover:border-[#18181b] hover:text-[#18181b]'
                  }`}
                >
                  <Cpu
                    className={`h-3 w-3 ${
                      modelPickerOpen ? 'text-[#60a5fa]' : 'text-[#2563eb]'
                    }`}
                  />
                  <span className="max-w-[96px] truncate font-mono text-[13.5px]">
                    {shortModelName(selectedAgentModel)}
                  </span>
                  <ChevronDown className="h-2.5 w-2.5 opacity-70" />
                </button>

                {modelPickerOpen && (
                  <div className="absolute bottom-9 right-0 z-50 w-[300px] overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white shadow-[0_18px_50px_rgba(24,24,27,0.16)]">
                    <div className="flex items-center justify-between border-b border-[#eef2f6] bg-[#f8f9fb] px-3 py-2">
                      <span className="text-[14px] font-semibold text-[#18181b]">
                        Kabuda AI 模型路由
                      </span>
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[13px] font-semibold text-emerald-700 ring-1 ring-emerald-500/20">
                        实盘直连
                      </span>
                    </div>

                    <div className="max-h-[340px] space-y-2.5 overflow-y-auto p-2.5">
                      {/* Vision / Chat / DNA Model */}
                      <div>
                        <div className="mb-1 px-1 text-[13.5px] font-semibold tracking-wide text-[#71717a]">
                          识图 · 拆解 DNA · 对话模型
                        </div>
                        <div className="space-y-1">
                          {liveAgentModels.map((m) => {
                            const active = selectedAgentModel === m.id;
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => setSelectedAgentModel(m.id)}
                                className={`flex w-full items-center justify-between rounded-xl border px-2.5 py-1.5 text-left transition-all ${
                                  active
                                    ? 'border-[#18181b] bg-[#18181b] text-white'
                                    : 'border-transparent bg-[#f8f9fb] text-[#18181b] hover:border-[#d6d3c9]'
                                }`}
                              >
                                <div className="min-w-0 pr-2">
                                  <div className="flex items-center gap-1.5">
                                    <span className="truncate text-[13px] font-semibold">
                                      {m.label}
                                    </span>
                                    <span
                                      className={`shrink-0 rounded-full px-1.5 py-0 text-[9px] font-medium ${
                                        active
                                          ? 'bg-white/15 text-[#60a5fa]'
                                          : 'bg-white text-[#71717a] ring-1 ring-black/6'
                                      }`}
                                    >
                                      {m.tag}
                                    </span>
                                  </div>
                                  <div
                                    className={`truncate font-mono text-[13px] ${
                                      active ? 'text-white/70' : 'text-[#71717a]'
                                    }`}
                                  >
                                    {m.id}
                                  </div>
                                </div>
                                {active && (
                                  <Check className="h-3.5 w-3.5 shrink-0 text-[#60a5fa]" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Image Generation Model */}
                      <div className="border-t border-[#e5e7eb] pt-2">
                        <div className="mb-1 px-1 text-[13.5px] font-semibold tracking-wide text-[#71717a]">
                          出图 · 重拍 · 垫图模型
                        </div>
                        <div className="space-y-1">
                          {liveImageModels.map((m) => {
                            const active = selectedImageModel === m.id;
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => setSelectedImageModel(m.id)}
                                className={`flex w-full items-center justify-between rounded-xl border px-2.5 py-1.5 text-left transition-all ${
                                  active
                                    ? 'border-[#18181b] bg-[#18181b] text-white'
                                    : 'border-transparent bg-[#f8f9fb] text-[#18181b] hover:border-[#d6d3c9]'
                                }`}
                              >
                                <div className="min-w-0 pr-2">
                                  <div className="flex items-center gap-1.5">
                                    <span className="truncate text-[13px] font-semibold">
                                      {m.label}
                                    </span>
                                    <span
                                      className={`shrink-0 rounded-full px-1.5 py-0 text-[9px] font-medium ${
                                        active
                                          ? 'bg-white/15 text-[#60a5fa]'
                                          : 'bg-white text-[#71717a] ring-1 ring-black/6'
                                      }`}
                                    >
                                      {m.tag}
                                    </span>
                                  </div>
                                  <div
                                    className={`truncate font-mono text-[13px] ${
                                      active ? 'text-white/70' : 'text-[#71717a]'
                                    }`}
                                  >
                                    {m.id}
                                  </div>
                                </div>
                                {active && (
                                  <Check className="h-3.5 w-3.5 shrink-0 text-[#60a5fa]" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Custom Kabuda Model ID Passthrough */}
                      <div className="border-t border-[#e5e7eb] pt-2">
                        <div className="mb-1 px-1 text-[13.5px] font-semibold text-[#71717a]">
                          手动输入 Kabuda 识图/对话模型 ID
                        </div>
                        <div className="flex gap-1">
                          <input
                            type="text"
                            value={customModelDraft}
                            onChange={(e) => setCustomModelDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && customModelDraft.trim()) {
                                e.preventDefault();
                                setSelectedAgentModel(customModelDraft.trim());
                                setCustomModelDraft('');
                              }
                            }}
                            placeholder="如 gem-4-neon"
                            className="h-7 min-w-0 flex-1 rounded-lg border border-[#dcd8ce] bg-[#f8f9fb] px-2 font-mono text-[13.5px] text-[#18181b] outline-none focus:border-[#18181b] focus:bg-white"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (!customModelDraft.trim()) return;
                              setSelectedAgentModel(customModelDraft.trim());
                              setCustomModelDraft('');
                            }}
                            className="h-7 shrink-0 rounded-lg bg-[#18181b] px-2.5 text-[13.5px] font-medium text-white hover:bg-[#27272a]"
                          >
                            切换
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={(!inputText.trim() && stagedFiles.length === 0) || isProcessing}
              aria-label="发送"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-[#18181b] text-white transition-all hover:bg-[#27272a] disabled:bg-[#d6d3c9]"
            >
              {isProcessing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ArrowUp className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </form>
      </div>

      {chatDragOver && (
        <div className="pointer-events-none absolute inset-2 z-50 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#18181b] bg-white/92 backdrop-blur-xs">
          <Upload className="h-7 w-7 text-[#18181b]" />
          <div className="mt-2 text-[13px] font-semibold text-[#18181b]">
            松手添加图片到对话
          </div>
        </div>
      )}
    </aside>
  );
};
