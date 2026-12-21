import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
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
  Square,
  Undo2,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { AgentHarnessCard } from './AgentHarnessCard';
import {
  BuiltinBrowserMiniPreview,
  type LiveBrowserState,
} from './BuiltinBrowserDock';
import { KabudaBrandMark } from './KabudaBrandMark';
import { studioHistory, useStudioStore } from '../store/studioStore';
import {
  AGENT_THINKING_LEVEL_ORDER,
  AGENT_THINKING_LEVELS,
  ALL_PRESET_SUITE_ROLES,
  clampImageResolutionForModel,
  DEFAULT_SUITE_ROLES,
  estimateImageUnitPriceCny,
  formatCnyUnitPrice,
  getSuiteRoleSpec,
  getSupportedImageResolutions,
  IMAGE_MODEL_RESOLUTION_SPECS,
  type AgentChatMessage,
  type AgentThinkingLevel,
  type AgentToolCallTrace,
  type BrandDnaProfile,
  type DetailIntakeExtraAssetSlot,
  type DetailIntakePayload,
  type DetailPinpointTarget,
  type EcommercePlatform,
  type ImageResolutionTier,
  type SuiteRole,
  type VisualStyleId,
} from '../types/document';

export type ChatStagedImageRole = 'product' | 'underlay' | 'append_product';

interface AgentChatSidebarProps {
  activeBrandDnaId?: string;
  onApplyExtractedBrandDna?: (dna: BrandDnaProfile) => void;
  liveBrowserState?: LiveBrowserState;
  miniBrowserVisible?: boolean;
  onExpandBuiltinBrowser?: () => void;
  onCloseMiniBrowser?: () => void;
  onUploadProductFile: (fileOrFiles: File | File[]) => void;
  onUploadStyleReferenceFile: (file: File) => void;
  onClearStyleReference?: () => void;
  onSubmitChatAttachments?: (
    items: Array<{ file: File; role: ChatStagedImageRole }>,
    text: string,
  ) => void;
  onAbortActiveTask?: () => void;
  onUseGeneratedAsUnderlay: (imageUrl: string) => void;
  onSendGeneratedToCanvas: (imageUrl: string, title?: string) => void;
  onOpenSoulModal?: () => void;
  onGenerateFullSuite: () => void;
  onGenerateFullSuiteAndDetail?: () => void;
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

const DEFAULT_ROLE_LABELS: Partial<Record<SuiteRole, string>> = {
  hero_cover: '主图封面',
  macro_detail: '细节质地特写',
  model_wearing: '上身/使用场景',
  gift_scene: '礼盒氛围陈列',
  promo_poster: '核心卖点海报',
  white_bg_clean: '纯白底标准图',
  size_scale: '尺寸大小参照',
  multi_angle: '多角度三视图',
  flat_lay_styling: '穿搭桌面平拍',
  ingredient_texture: '材质成分解构',
  lifestyle_outdoor: '户外自然光实拍',
  comparison_effect: '工艺质感亮点',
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
  { id: 'deepseek-v4.1-flash-1214', label: 'DeepSeek V4.1 (1214)', desc: '1214新版多模态 · 并发调工具极快', tag: '1214·5折' },
  { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro', desc: '深度推理 · 复杂策划与英文文案', tag: '5折' },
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
  if (modelId === 'deepseek-v4.1-flash-1214') return 'DS-1214';
  if (modelId === 'deepseek-v4.1-flash') return 'DS-4.1';
  if (modelId === 'deepseek-v4-pro') return 'DS-V4 Pro';
  if (modelId === 'gpt-image-2.6-sunburst-特价') return 'gpt-2.6-特价';
  if (modelId === 'gpt-image-2.6-flare-特价') return 'flare-2.6';
  if (modelId === 'doubao-seedream-5-5-261028') return 'seedream-5.5';
  return modelId;
}

const ToolCallStepPill: React.FC<{ tool: AgentToolCallTrace }> = ({ tool }) => {
  const [expanded, setExpanded] = useState(false);
  const statusLabel =
    tool.status === 'running'
      ? '调用中…'
      : tool.status === 'success'
        ? '已完成'
        : tool.status === 'interrupted'
          ? '已中断'
          : '失败';

  return (
    <div className="overflow-hidden rounded-xl border border-[#e5e7eb] bg-[#f8f9fb] text-[12px]">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left hover:bg-[#f1f5f9]"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#64748b]" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#64748b]" />
          )}
          {tool.status === 'running' ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#2563eb]" />
          ) : tool.status === 'success' ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#10b981]" />
          ) : tool.status === 'interrupted' ? (
            <Square className="h-3 w-3 shrink-0 text-[#d97706]" />
          ) : (
            <Wrench className="h-3.5 w-3.5 shrink-0 text-[#dc2626]" />
          )}
          <span className="truncate font-semibold text-[#18181b]">{tool.labelZh}</span>
          {tool.argsSummary && (
            <span className="truncate text-[#64748b]">· {tool.argsSummary}</span>
          )}
        </div>
        <span
          className={`shrink-0 text-[11px] font-medium ${
            tool.status === 'error'
              ? 'text-[#dc2626]'
              : tool.status === 'running'
                ? 'text-[#2563eb]'
                : tool.status === 'interrupted'
                  ? 'text-[#d97706]'
                  : 'text-[#059669]'
          }`}
        >
          {statusLabel}
        </span>
      </button>

      {expanded && (
        <div className="space-y-1.5 border-t border-[#e5e7eb] bg-white px-3 py-2 text-[11.5px] text-[#52525b]">
          {tool.resultSummary && (
            <div>
              <span className="font-semibold text-[#18181b]">结果：</span>
              <span>{tool.resultSummary}</span>
              {typeof tool.costCny === 'number' && tool.costCny > 0 && (
                <span className="ml-1.5 font-mono text-[#64748b]">
                  （¥{tool.costCny.toFixed(2)}）
                </span>
              )}
            </div>
          )}
          {tool.args && Object.keys(tool.args).length > 0 && (
            <pre className="max-h-32 overflow-auto rounded-lg bg-[#f8f9fb] p-2 font-mono text-[11px] text-[#52525b]">
              {JSON.stringify(tool.args, null, 2)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
};

export const AgentChatSidebar: React.FC<AgentChatSidebarProps> = ({
  activeBrandDnaId,
  onApplyExtractedBrandDna,
  liveBrowserState,
  miniBrowserVisible,
  onExpandBuiltinBrowser,
  onCloseMiniBrowser,
  onUploadProductFile,
  onUploadStyleReferenceFile,
  onClearStyleReference,
  onSubmitChatAttachments,
  onAbortActiveTask,
  onUseGeneratedAsUnderlay,
  onSendGeneratedToCanvas,
  onOpenSoulModal,
  onGenerateFullSuite,
  onGenerateFullSuiteAndDetail,
  onSendChatMessage,
  selectedDetailTarget,
  detailComposerFocusSeq,
  onClearSelectedDetailTarget,
  onUpdateDetailIntakeMessage,
  onUploadDetailIntakeAsset,
  onSubmitDetailIntake,
  detailGenerating,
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
  const selectedImageResolution = useStudioStore((s) => s.selectedImageResolution);
  const selectedThinkingLevel = useStudioStore((s) => s.selectedThinkingLevel);
  const setSelectedAgentModel = useStudioStore((s) => s.setSelectedAgentModel);
  const setSelectedImageModel = useStudioStore((s) => s.setSelectedImageModel);
  const setSelectedImageResolution = useStudioStore((s) => s.setSelectedImageResolution);
  const setSelectedThinkingLevel = useStudioStore((s) => s.setSelectedThinkingLevel);

  const [inputText, setInputText] = useState('');
  const [stagedFiles, setStagedFiles] = useState<
    Array<{ file: File; previewUrl: string; role: ChatStagedImageRole }>
  >([]);
  const [chatDragOver, setChatDragOver] = useState(false);

  const hasActiveHarnessRun = chatMessages.some(
    (m) =>
      m.kind === 'harness_run' &&
      m.harnessRun &&
      ['planning', 'running', 'verifying', 'repairing'].includes(m.harnessRun.status),
  );
  const isBusy = isProcessing || suiteGenerating || Boolean(detailGenerating) || hasActiveHarnessRun;
  const [elapsedSec, setElapsedSec] = useState(0);
  const [modelPickerOpen, setModelPickerOpen] = useState(false);
  const [modelPickerTab, setModelPickerTab] = useState<'agent' | 'image'>('agent');
  const [customModelDraft, setCustomModelDraft] = useState('');
  const modelPickerRef = useRef<HTMLFormElement>(null);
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

  const stageIncomingFiles = (files: File[], forcedRole?: ChatStagedImageRole) => {
    const valid = files
      .filter(
        (f) =>
          f.type.startsWith('image/') ||
          /\.(heic|heif|jpg|jpeg|png|webp)$/i.test(f.name),
      )
      .slice(0, 6);
    if (valid.length === 0) return;

    // Smart default role:
    // - If a product ALREADY exists in workspace, new images dropped into chat default to 'underlay' (垫图参考) so we NEVER accidentally overwrite/re-analyze your product!
    // - If no product exists yet, default to 'product' (商品原图); user can still 1-click toggle any chip to '垫图参考'.
    const defaultRole: ChatStagedImageRole =
      forcedRole ?? (productBrief ? 'underlay' : 'product');

    const next = valid.map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
      role: defaultRole,
    }));
    setStagedFiles((prev) => [...prev, ...next].slice(0, 6));
    window.requestAnimationFrame(() => composerInputRef.current?.focus());
  };

  const cycleStagedRole = (idx: number) => {
    setStagedFiles((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const order: ChatStagedImageRole[] = productBrief
          ? ['underlay', 'append_product', 'product']
          : ['product', 'underlay'];
        const curPos = order.indexOf(item.role);
        const nextRole = order[(curPos + 1) % order.length] ?? 'underlay';
        return { ...item, role: nextRole };
      }),
    );
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = inputText.trim();
    if (stagedFiles.length > 0) {
      const batch = stagedFiles.map((s) => ({ file: s.file, role: s.role }));
      stagedFiles.forEach((s) => URL.revokeObjectURL(s.previewUrl));
      setStagedFiles([]);
      setInputText('');
      if (onSubmitChatAttachments) {
        onSubmitChatAttachments(batch, trimmed);
      } else {
        const underlays = batch.filter((b) => b.role === 'underlay');
        const products = batch.filter((b) => b.role !== 'underlay');
        if (underlays.length > 0) onUploadStyleReferenceFile(underlays[0]!.file);
        if (products.length > 0) onUploadProductFile(products.map((p) => p.file));
        if (trimmed) window.setTimeout(() => onSendChatMessage(trimmed), 200);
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
      const presetOrdered = ALL_PRESET_SUITE_ROLES.filter(
        (r) => productBrief.selectedRoles.includes(r) || r === role,
      );
      const customs = productBrief.selectedRoles.filter(
        (r) => !ALL_PRESET_SUITE_ROLES.includes(r as (typeof ALL_PRESET_SUITE_ROLES)[number]),
      );
      next = [...presetOrdered, ...customs];
      if (!next.includes(role)) next.push(role);
    }
    patchProductBrief({ selectedRoles: next });
  };

  const [expandedBriefCardIds, setExpandedBriefCardIds] = useState<Record<string, boolean>>({});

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
          if (file) stageIncomingFiles([file], 'underlay');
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
          {onOpenSoulModal && (
            <button
              type="button"
              onClick={onOpenSoulModal}
              title="查看或编辑本机 4A 电商美工灵魂档案 SOUL.md"
              className="inline-flex items-center gap-1 rounded-full border border-[#dbeafe] bg-[#eff6ff] px-2 py-0.5 text-[11.5px] font-semibold text-[#1d4ed8] transition-colors hover:border-[#2563eb] hover:bg-[#dbeafe]"
            >
              <Sparkles className="h-3 w-3" />
              <span>SOUL.md</span>
            </button>
          )}
          {productBrief?.styleReferenceImageUrl && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#eff6ff] pl-2 pr-1 py-0.5 text-[12.5px] font-medium text-[#1d4ed8] ring-1 ring-[#bfdbfe]">
              <Pin className="h-2.5 w-2.5" />
              <span>已挂垫图</span>
              {onClearStyleReference && (
                <button
                  type="button"
                  onClick={onClearStyleReference}
                  title="取消当前垫图"
                  className="ml-0.5 flex h-4 w-4 items-center justify-center rounded-full hover:bg-[#dbeafe]"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              )}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {(chatMessages.length > 0 || productBrief) && (
            <button
              type="button"
              onClick={() => {
                setProductBrief(null);
                clearChatMessages();
                useStudioStore.getState().replaceSuitePages([], 0);
              }}
              title="开启新会话"
              className="flex h-7.5 items-center gap-1 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-2.5 text-[12.5px] font-medium text-[#52525b] transition-colors hover:border-[#18181b] hover:text-[#18181b]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>清空</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setAgentChatOpen(false)}
            title="收起助理栏"
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#64748b] hover:bg-[#f3f5f8] hover:text-[#18181b]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Pure, Zero-Onboarding Chat Stream */}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-5">
        {chatMessages.length === 0 && !isProcessing && (
          <div className="flex h-full flex-col items-center justify-center px-3 text-center">
            <p className="text-[14.5px] font-semibold text-[#18181b]">
              发一句需求，AI 自动完成出图与质检
            </p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#64748b]">
              支持直接拖入商品原图、粘贴淘宝/品牌链接，或说出「记住…」沉淀店铺长期偏好
            </p>
            <div className="mt-5 w-full space-y-2 text-left">
              {[
                '帮我生成 2 张高定香水 3:4 商业主图，自动验收挑最佳',
                '拆解观夏视觉风格并锁定品牌 DNA，用于后续商品套图',
                '记住以后主图偏爱浅米洞石与自然侧逆光，不要红色促销贴纸',
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setInputText(sample)}
                  className="block w-full rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] px-3.5 py-2.5 text-[13px] leading-snug text-[#27272a] transition-colors hover:border-[#2563eb] hover:bg-white"
                >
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
                          ['taobao_tmall', '淘宝 / 天猫', 'AI 原创深度品牌策展'],
                          ['douyin_xhs', '抖音 / 小红书', 'AI 原创快节奏种草'],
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
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[13.5px] font-semibold text-[#18181b]">
                        真实参数核对（防 AI 编造尺寸/材质）
                      </div>
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">
                        留空项绝不杜撰
                      </span>
                    </div>
                    <p className="text-[12px] leading-relaxed text-[#64748b]">
                      只填你手头确认的真实数据；没填的留空，AI 会自动跳过假数字，改用纯视觉美学排版。
                    </p>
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
                        onClick={() => void onSubmitDetailIntake?.(msg.id, true)}
                        className="flex h-9 w-full items-center justify-center gap-1.5 rounded-full bg-[#18181b] text-[13px] font-semibold text-white transition-colors hover:bg-[#27272a] disabled:opacity-45"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-[#60a5fa]" />
                        <span>
                          {detailGenerating
                            ? 'AI 美工正在原创策展搭建...'
                            : '确认参数 · 复用主图 AI 原创搭建详情页'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => void onSubmitDetailIntake?.(msg.id, false)}
                        className="flex h-8 w-full items-center justify-center gap-1 rounded-full border border-[#dfdace] bg-white text-[12.5px] font-semibold text-[#18181b] transition-colors hover:border-[#18181b] disabled:opacity-45"
                      >
                        <span>确认参数 · 影棚新拍底图并原创搭建</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          }

          /* ---------------- COMPACT TOONFLOW-STYLE PRODUCT SUMMARY CARD (COLLAPSIBLE) ---------------- */
          if (msg.kind === 'analysis_form' && productBrief) {
            const expanded = Boolean(expandedBriefCardIds[msg.id]);
            const hasLockedDna = Boolean(productBrief.brandDna);
            return (
              <div key={msg.id} className="space-y-2">
                <div className="text-[13.5px] leading-relaxed text-[#27272a]">
                  {renderFormattedText(msg.content)}
                </div>

                <div className="overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white shadow-[0_4px_16px_rgba(15,23,42,0.04)]">
                  <div className="flex items-center gap-3 p-3">
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[#e5e7eb] bg-[#f8f9fb]">
                      <img
                        src={productBrief.sourceImageUrl ?? productBrief.productCutoutUrl}
                        alt={productBrief.productName}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[13.5px] font-semibold text-[#18181b]">
                          {productBrief.productName}
                        </span>
                        {productBrief.industryLabel && (
                          <span className="shrink-0 rounded-full bg-[#eff6ff] px-2 py-0.5 text-[11px] font-semibold text-[#1d4ed8]">
                            {productBrief.industryLabel.split('·')[0]?.trim()}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11.5px] text-[#64748b]">
                        <span>{productBrief.selectedRoles.length} 张主图</span>
                        <span>·</span>
                        <span>{PLATFORM_PILLS.find((p) => p.id === productBrief.platform)?.ratio ?? '3:4'}</span>
                        {hasLockedDna && (
                          <>
                            <span>·</span>
                            <span className="truncate font-medium text-[#1d4ed8]">
                              {productBrief.brandDna?.brandName}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Action Row + Optional Expand Params */}
                  <div className="flex items-center gap-1.5 border-t border-[#f1f5f9] bg-[#f8f9fb] px-3 py-2">
                    <button
                      type="button"
                      disabled={suiteGenerating || isProcessing}
                      onClick={() =>
                        onGenerateFullSuiteAndDetail
                          ? onGenerateFullSuiteAndDetail()
                          : onGenerateFullSuite()
                      }
                      className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#18181b] px-2.5 text-[12px] font-semibold text-white transition-all hover:bg-[#27272a] disabled:opacity-45"
                    >
                      {suiteGenerating ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#60a5fa]" />
                          <span>生成中...</span>
                        </>
                      ) : (
                        <span>一键全套（{productBrief.selectedRoles.length}主图+详情页）</span>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={suiteGenerating || isProcessing}
                      onClick={onGenerateFullSuite}
                      className="h-8 shrink-0 rounded-xl border border-[#e5e7eb] bg-white px-2.5 text-[12px] font-medium text-[#18181b] hover:border-[#18181b] disabled:opacity-45"
                    >
                      仅主图
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedBriefCardIds((prev) => ({
                          ...prev,
                          [msg.id]: !prev[msg.id],
                        }))
                      }
                      className="flex h-8 shrink-0 items-center gap-0.5 rounded-xl border border-[#e5e7eb] bg-white px-2 text-[11.5px] font-medium text-[#52525b] hover:text-[#18181b]"
                    >
                      <span>{expanded ? '收起' : '微调'}</span>
                      <ChevronDown
                        className={`h-3 w-3 transition-transform ${expanded ? 'rotate-180' : ''}`}
                      />
                    </button>
                  </div>

                  {expanded && (
                    <div className="space-y-3 border-t border-[#e5e7eb] bg-[#f8f9fb]/70 p-3">
                      <div className="space-y-1.5">
                        <input
                          type="text"
                          value={productBrief.productName}
                          onChange={(e) => patchProductBrief({ productName: e.target.value })}
                          placeholder="商品名称"
                          className="h-8 w-full rounded-lg border border-[#e5e7eb] bg-white px-2.5 text-[12.5px] font-semibold text-[#18181b] outline-none focus:border-[#18181b]"
                        />
                        <input
                          type="text"
                          value={productBrief.metalLabel}
                          onChange={(e) => patchProductBrief({ metalLabel: e.target.value })}
                          placeholder="核心材质与结构锚点"
                          className="h-8 w-full rounded-lg border border-[#e5e7eb] bg-white px-2.5 text-[12px] text-[#52525b] outline-none focus:border-[#18181b]"
                        />
                      </div>

                      <div>
                        <div className="mb-1 text-[12px] font-semibold text-[#52525b]">平台比例</div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {PLATFORM_PILLS.map((p) => {
                            const active = productBrief.platform === p.id;
                            return (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => patchProductBrief({ platform: p.id })}
                                className={`flex items-center justify-between rounded-lg border px-2 py-1 text-[12px] transition-all ${
                                  active
                                    ? 'border-[#18181b] bg-[#18181b] font-medium text-white'
                                    : 'border-[#e5e7eb] bg-white text-[#52525b] hover:border-[#b8b4a8]'
                                }`}
                              >
                                <span className="truncate">{p.label}</span>
                                <span className="font-mono text-[11px] opacity-75">{p.ratio}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {!hasLockedDna && (
                        <div>
                          <div className="mb-1 flex items-center justify-between text-[12px]">
                            <span className="font-semibold text-[#52525b]">基础影棚风格</span>
                            <button
                              type="button"
                              onClick={() => styleRefInputRef.current?.click()}
                              className="font-medium text-[#2563eb] hover:underline"
                            >
                              {productBrief.styleReferenceImageUrl ? '换垫图' : '+ 传垫图'}
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-1.5">
                            {PHOTO_STYLE_CARDS.map((s) => {
                              const active = productBrief.styleId === s.id;
                              return (
                                <button
                                  key={s.id}
                                  type="button"
                                  onClick={() => patchProductBrief({ styleId: s.id })}
                                  className={`flex items-center gap-1.5 rounded-lg border p-1.5 text-left transition-all ${
                                    active
                                      ? 'border-[#18181b] bg-white ring-1 ring-[#18181b]'
                                      : 'border-[#e5e7eb] bg-white hover:border-[#bfbba8]'
                                  }`}
                                >
                                  <img
                                    src={s.thumb}
                                    alt={s.label}
                                    className="h-7 w-7 shrink-0 rounded-md object-cover"
                                  />
                                  <span className="truncate text-[12px] font-medium text-[#18181b]">
                                    {s.label}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <div>
                        <div className="mb-1 text-[12px] font-semibold text-[#52525b]">
                          已选镜头（{productBrief.selectedRoles.length} 张 · 左侧画布可选全部 12 种）
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {[
                            ...DEFAULT_SUITE_ROLES,
                            ...productBrief.selectedRoles.filter(
                              (r) =>
                                !DEFAULT_SUITE_ROLES.includes(
                                  r as (typeof DEFAULT_SUITE_ROLES)[number],
                                ),
                            ),
                          ].map((role) => {
                            const checked = productBrief.selectedRoles.includes(role);
                            const customTitle =
                              productBrief.recommendedRoleSpecs?.[role]?.titleZh?.replace(
                                /^\d+\s*/,
                                '',
                              ) ??
                              DEFAULT_ROLE_LABELS[role] ??
                              getSuiteRoleSpec(role).shortTitleZh;
                            return (
                              <button
                                key={role}
                                type="button"
                                onClick={() => toggleBriefRole(role)}
                                className={`flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11.5px] transition-all ${
                                  checked
                                    ? 'border-[#18181b] bg-[#18181b] font-medium text-white'
                                    : 'border-[#e5e7eb] bg-white text-[#71717a] hover:text-[#18181b]'
                                }`}
                              >
                                {checked ? (
                                  <Check className="h-2.5 w-2.5 text-[#60a5fa]" />
                                ) : (
                                  <Plus className="h-2.5 w-2.5" />
                                )}
                                <span>{customTitle}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          }

          /* ---------------- SUITE GENERATION TIMELINE ---------------- */
          if (msg.kind === 'suite_progress') {
            const items = msg.progressItems ?? [];
            const allDone = items.length > 0 && items.every((item) => item.status === 'done');
            const anyFailed = items.some((item) => item.status === 'failed');
            return (
              <div
                key={msg.id}
                className="overflow-hidden rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] p-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[13.5px] font-semibold text-[#18181b]">
                    {allDone
                      ? `已生成已选 ${items.length} 张套图`
                      : anyFailed
                        ? '套图生成已中断'
                        : `正在并发显影 ${items.length} 张套图...`}
                  </span>
                  {allDone ? (
                    <button
                      type="button"
                      onClick={() => setCanvaViewMode('suite_grid')}
                      className="flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[13px] font-medium text-[#18181b] ring-1 ring-black/8 hover:bg-[#18181b] hover:text-white"
                    >
                      <LayoutGrid className="h-3 w-3" />
                      <span>总览</span>
                    </button>
                  ) : anyFailed ? (
                    <button
                      type="button"
                      disabled={suiteGenerating || isProcessing}
                      onClick={onGenerateFullSuite}
                      className="flex items-center gap-1 rounded-full bg-[#18181b] px-2.5 py-0.5 text-[12.5px] font-medium text-white hover:bg-[#27272a] disabled:opacity-45"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>重试</span>
                    </button>
                  ) : null}
                </div>

                {anyFailed && msg.content && (
                  <p className="mt-1.5 text-[12px] leading-relaxed text-[#b91c1c]">
                    {msg.content}
                  </p>
                )}

                <div className="mt-2 space-y-1">
                  {items.map((item) => (
                    <div
                      key={`${item.role}_${item.pageIndex}`}
                      className="flex items-center justify-between rounded-xl bg-white px-2.5 py-1.5 text-[13px] ring-1 ring-black/4"
                    >
                      <div className="flex items-center gap-2">
                        {item.status === 'done' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#10b981]" />
                        ) : item.status === 'failed' ? (
                          <X className="h-3.5 w-3.5 text-[#dc2626]" />
                        ) : item.status === 'running' ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2563eb]" />
                        ) : (
                          <span className="h-3 w-3 rounded-full border border-[#d1d5db]" />
                        )}
                        <span className="text-[#18181b]">{item.title}</span>
                      </div>

                      {item.status === 'done' ? (
                        <button
                          type="button"
                          onClick={() => {
                            switchSuitePage(item.pageIndex);
                            setCanvaViewMode('single');
                          }}
                          className="text-[13px] font-medium text-[#2563eb] hover:underline"
                        >
                          查看
                        </button>
                      ) : item.status === 'failed' ? (
                        <span className="text-[12px] text-[#dc2626]">未完成</span>
                      ) : null}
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

          /* ---------------- PLAIN / FREE TOOL-CALLING ASSISTANT REPLY ---------------- */
          if (msg.kind === 'welcome') return null;
          const hasToolCalls = Boolean(msg.toolCalls && msg.toolCalls.length > 0);
          const hasGenImages = Boolean(msg.generatedImages && msg.generatedImages.length > 0);

          return (
            <div key={msg.id} className="space-y-2">
              {hasToolCalls && (
                <div className="space-y-1.5">
                  {msg.toolCalls!.map((tc) => (
                    <ToolCallStepPill key={tc.id} tool={tc} />
                  ))}
                </div>
              )}

              {hasGenImages && (
                <div className="grid grid-cols-1 gap-2">
                  {msg.generatedImages!.map((img, idx) => (
                    <div
                      key={`${img.assetId ?? idx}`}
                      className="overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white shadow-2xs"
                    >
                      <img
                        src={img.imageUrl}
                        alt={img.labelZh}
                        className="max-h-72 w-full bg-[#f8f9fb] object-contain"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-[#eef2f6] px-2.5 py-2">
                        <span className="truncate text-[12.5px] font-semibold text-[#18181b]">
                          {img.labelZh}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onUseGeneratedAsUnderlay(img.imageUrl)}
                            className="inline-flex items-center gap-1 rounded-full border border-[#e5e7eb] bg-[#f8f9fb] px-2 py-0.5 text-[11.5px] font-medium text-[#18181b] hover:border-[#2563eb] hover:text-[#2563eb]"
                          >
                            <Pin className="h-3 w-3" />
                            <span>设为垫图</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onSendGeneratedToCanvas(img.imageUrl, img.labelZh)}
                            className="inline-flex items-center gap-1 rounded-full bg-[#18181b] px-2.5 py-0.5 text-[11.5px] font-medium text-white hover:bg-[#2563eb]"
                          >
                            <Layers className="h-3 w-3" />
                            <span>送入画布</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {msg.content && (
                <div className="text-[13.5px] leading-relaxed text-[#27272a] whitespace-pre-line">
                  {renderFormattedText(msg.content)}
                </div>
              )}

              {!msg.content && !hasToolCalls && !hasGenImages && isBusy && (
                <div className="flex items-center gap-1.5 text-[12.5px] text-[#64748b]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2563eb]" />
                  <span>正在思考…</span>
                </div>
              )}
            </div>
          );
        })}

        {/* Live Animated Status Pill While Generating (with 1-Click Stop!) */}
        {isBusy && (
          <div className="overflow-hidden rounded-2xl border border-[#bfdbfe] bg-[#eff6ff] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <span className="atelier-agent-orb flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#18181b] text-[13.5px] text-[#60a5fa]">
                  ✦
                </span>
                <span className="truncate text-[13px] font-medium text-[#1e3a8a]">
                  {processingLabel ?? (hasActiveHarnessRun ? 'AI 正在后台执行任务...' : '生成中...')}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="font-mono text-[13px] text-[#2563eb]">
                  {elapsedSec.toFixed(1)}s
                </span>
                {onAbortActiveTask && (
                  <button
                    type="button"
                    onClick={onAbortActiveTask}
                    className="inline-flex items-center gap-1 rounded-full bg-[#dc2626] px-2.5 py-0.5 text-[12px] font-semibold text-white shadow-2xs transition-colors hover:bg-[#b91c1c]"
                  >
                    <Square className="h-2.5 w-2.5 fill-current" />
                    <span>终止</span>
                  </button>
                )}
              </div>
            </div>
            <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[#dbeafe]">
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
          ref={modelPickerRef}
          onSubmit={handleSubmit}
          className="relative rounded-2xl border border-[#d1d5db] bg-[#f8f9fb] p-2.5 transition-all focus-within:border-[#18181b] focus-within:bg-white focus-within:shadow-[0_4px_20px_rgba(0,0,0,0.06)]"
        >
          {/* Full-Width Unclipped Model Picker Popover Anchored Cleanly Above Composer */}
          {modelPickerOpen && (
            <div className="absolute bottom-full left-0 right-0 z-50 mb-2 overflow-hidden rounded-2xl border border-[#e2e8f0] bg-white shadow-[0_20px_50px_rgba(15,23,42,0.16)]">
              {/* Top Header + Clean 2-Tab Segmented Switcher */}
              <div className="border-b border-[#eef2f6] bg-[#f8fafc] px-3 py-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[12.5px] font-semibold text-[#18181b]">
                    模型选择 · Kabuda AI
                  </span>
                  <button
                    type="button"
                    onClick={() => setModelPickerOpen(false)}
                    aria-label="关闭模型选择"
                    className="flex h-6 w-6 items-center justify-center rounded-full text-[#64748b] hover:bg-black/5 hover:text-[#18181b]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="mt-2 grid grid-cols-2 gap-1 rounded-xl bg-[#e9eef5] p-0.5">
                  <button
                    type="button"
                    onClick={() => setModelPickerTab('agent')}
                    className={`rounded-lg py-1.5 text-[12px] font-semibold transition-all ${
                      modelPickerTab === 'agent'
                        ? 'bg-white text-[#18181b] shadow-2xs'
                        : 'text-[#64748b] hover:text-[#18181b]'
                    }`}
                  >
                    对话与识图 · {shortModelName(selectedAgentModel)}
                  </button>
                  <button
                    type="button"
                    onClick={() => setModelPickerTab('image')}
                    className={`rounded-lg py-1.5 text-[12px] font-semibold transition-all ${
                      modelPickerTab === 'image'
                        ? 'bg-white text-[#18181b] shadow-2xs'
                        : 'text-[#64748b] hover:text-[#18181b]'
                    }`}
                  >
                    出图引擎 · {shortModelName(selectedImageModel)} · {selectedImageResolution}
                  </button>
                </div>
              </div>

              {/* Clean Single-Column Model List with Clear Hierarchy */}
              <div className="max-h-[250px] space-y-1.5 overflow-y-auto p-2.5">
                {(modelPickerTab === 'agent' ? liveAgentModels : liveImageModels).map((m) => {
                  const active =
                    modelPickerTab === 'agent'
                      ? selectedAgentModel === m.id
                      : selectedImageModel === m.id;
                  const imagePriceLabel =
                    modelPickerTab === 'image'
                      ? `${formatCnyUnitPrice(
                          estimateImageUnitPriceCny(
                            m.id,
                            clampImageResolutionForModel(m.id, selectedImageResolution),
                          ),
                        )}/张`
                      : null;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        if (modelPickerTab === 'agent') {
                          setSelectedAgentModel(m.id);
                        } else {
                          setSelectedImageModel(m.id);
                        }
                      }}
                      className={`flex w-full items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-left transition-all ${
                        active
                          ? 'border-[#2563eb] bg-[#eff6ff]'
                          : 'border-transparent bg-[#f8fafc] hover:border-[#cbd5e1] hover:bg-white'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`truncate text-[13px] font-semibold ${
                              active ? 'text-[#1d4ed8]' : 'text-[#18181b]'
                            }`}
                          >
                            {m.label}
                          </span>
                          <span
                            className={`shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10.5px] font-medium ${
                              active
                                ? 'bg-[#2563eb] text-white'
                                : 'bg-white text-[#475569] ring-1 ring-black/6'
                            }`}
                          >
                            {imagePriceLabel ?? m.tag}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[11.5px] text-[#64748b]">
                          {m.desc || m.id}
                        </div>
                      </div>
                      {active && <Check className="h-4 w-4 shrink-0 text-[#2563eb]" />}
                    </button>
                  );
                })}
              </div>

              {/* Thinking Level Selector (`reasoning_effort`: 极速关闭 / 轻量 / 均衡 / 深度) */}
              {modelPickerTab === 'agent' && (
                <div className="border-t border-[#eef2f6] bg-white px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#18181b]">
                      <Brain className="h-3.5 w-3.5 text-[#2563eb]" />
                      <span>思考等级</span>
                    </span>
                    <span className="truncate text-[11px] text-[#64748b]">
                      {AGENT_THINKING_LEVELS[selectedThinkingLevel].descZh}
                    </span>
                  </div>
                  <div className="mt-1.5 grid grid-cols-4 gap-1 rounded-xl bg-[#f1f5f9] p-0.5">
                    {AGENT_THINKING_LEVEL_ORDER.map((lvl: AgentThinkingLevel) => {
                      const spec = AGENT_THINKING_LEVELS[lvl];
                      const active = selectedThinkingLevel === lvl;
                      return (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setSelectedThinkingLevel(lvl)}
                          title={spec.descZh}
                          className={`rounded-lg py-1 text-[11.5px] font-semibold transition-all ${
                            active
                              ? 'bg-[#18181b] text-white shadow-2xs'
                              : 'text-[#52525b] hover:bg-white/70 hover:text-[#18181b]'
                          }`}
                        >
                          {lvl === 'none' ? '关闭' : spec.shortLabelZh}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Image Resolution & Per-Tier Pricing Selector (1K / 2K / 4K / 8K) */}
              {modelPickerTab === 'image' && (() => {
                const supportedRes = getSupportedImageResolutions(selectedImageModel);
                const activeRes = clampImageResolutionForModel(
                  selectedImageModel,
                  selectedImageResolution,
                );
                const spec = IMAGE_MODEL_RESOLUTION_SPECS[selectedImageModel];
                const gridColsClass =
                  supportedRes.length >= 4
                    ? 'grid-cols-4'
                    : supportedRes.length === 3
                      ? 'grid-cols-3'
                      : supportedRes.length === 2
                        ? 'grid-cols-2'
                        : 'grid-cols-1';
                return (
                  <div className="border-t border-[#eef2f6] bg-white px-3 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#18181b]">
                        <Sparkles className="h-3.5 w-3.5 text-[#2563eb]" />
                        <span>出图分辨率</span>
                      </span>
                      <span className="truncate font-mono text-[11px] font-medium text-[#2563eb]">
                        约 {formatCnyUnitPrice(estimateImageUnitPriceCny(selectedImageModel, activeRes))}/张
                      </span>
                    </div>
                    <div className={`mt-1.5 grid gap-1 rounded-xl bg-[#f1f5f9] p-0.5 ${gridColsClass}`}>
                      {supportedRes.map((resTier: ImageResolutionTier) => {
                        const active = activeRes === resTier;
                        const tierPrice = formatCnyUnitPrice(
                          estimateImageUnitPriceCny(selectedImageModel, resTier),
                        );
                        return (
                          <button
                            key={resTier}
                            type="button"
                            onClick={() => setSelectedImageResolution(resTier)}
                            title={`${resTier} 分辨率 · 预估 ${tierPrice}/张`}
                            className={`flex flex-col items-center justify-center rounded-lg py-1 transition-all ${
                              active
                                ? 'bg-[#18181b] text-white shadow-2xs'
                                : 'text-[#52525b] hover:bg-white/80 hover:text-[#18181b]'
                            }`}
                          >
                            <span className="font-mono text-[12px] font-bold leading-tight">
                              {resTier}
                            </span>
                            <span
                              className={`mt-0.5 font-mono text-[10px] leading-tight ${
                                active ? 'text-[#93c5fd]' : 'text-[#64748b]'
                              }`}
                            >
                              {tierPrice}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {spec?.priceNoteZh && (
                      <div className="mt-1.5 truncate text-[10.5px] text-[#64748b]">
                        {spec.priceNoteZh}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Clean Custom Model ID Bar */}
              <div className="border-t border-[#eef2f6] bg-[#f8fafc] px-2.5 py-2">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={customModelDraft}
                    onChange={(e) => setCustomModelDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && customModelDraft.trim()) {
                        e.preventDefault();
                        if (modelPickerTab === 'agent') {
                          setSelectedAgentModel(customModelDraft.trim());
                        } else {
                          setSelectedImageModel(customModelDraft.trim());
                        }
                        setCustomModelDraft('');
                      }
                    }}
                    placeholder={
                      modelPickerTab === 'agent'
                        ? '输入自定义对话模型 ID（如 gem-4-neon）'
                        : '输入自定义生图模型 ID（如 banana-3）'
                    }
                    className="h-8 min-w-0 flex-1 rounded-lg border border-[#dbe2ea] bg-white px-2.5 font-mono text-[12px] text-[#18181b] outline-none focus:border-[#2563eb]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!customModelDraft.trim()) return;
                      if (modelPickerTab === 'agent') {
                        setSelectedAgentModel(customModelDraft.trim());
                      } else {
                        setSelectedImageModel(customModelDraft.trim());
                      }
                      setCustomModelDraft('');
                    }}
                    className="h-8 shrink-0 rounded-lg bg-[#18181b] px-3 text-[12px] font-semibold text-white hover:bg-[#2563eb]"
                  >
                    应用
                  </button>
                </div>
              </div>
            </div>
          )}
          {stagedFiles.length > 0 && (
            <div className="mb-2 space-y-1.5 px-1">
              <div className="flex flex-wrap gap-2">
                {stagedFiles.map((item, idx) => {
                  const roleMeta =
                    item.role === 'underlay'
                      ? { label: '垫图参考', cls: 'bg-[#2563eb] text-white' }
                      : item.role === 'append_product'
                        ? { label: '补充角度', cls: 'bg-[#059669] text-white' }
                        : { label: '商品原图', cls: 'bg-[#18181b] text-white' };
                  return (
                    <div key={idx} className="relative flex flex-col items-center gap-1">
                      <div className="relative h-14 w-14">
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          className="h-full w-full rounded-xl border border-[#e5e7eb] object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            URL.revokeObjectURL(item.previewUrl);
                            setStagedFiles((prev) => prev.filter((_, i) => i !== idx));
                          }}
                          title="移除这张图"
                          className="absolute -right-1.5 -top-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full bg-[#18181b] text-[12px] text-white shadow-xs"
                        >
                          ×
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => cycleStagedRole(idx)}
                        title="点击切换图片用途（垫图参考 / 补充角度 / 商品原图）"
                        className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold transition-opacity hover:opacity-85 ${roleMeta.cls}`}
                      >
                        {roleMeta.label}
                      </button>
                    </div>
                  );
                })}
              </div>
              <div className="text-[11px] text-[#64748b]">
                点图片下方标签可随时切换「垫图参考 / 商品原图」，直接回车发送即可
              </div>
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
                  ? `告诉助理怎么改这个「${selectedDetailTarget.elementRoleZh || '元素'}」...`
                  : selectedDetailTarget.mode === 'region'
                    ? `告诉助理怎么改「${selectedDetailTarget.sectionTitleZh}」的框选区域...`
                    : `告诉助理怎么改「${selectedDetailTarget.sectionTitleZh}」...`
                : '输入需求、贴品牌链接，或直接拖入商品照片...'
            }
            className="w-full resize-none bg-transparent px-1 py-0.5 text-[14px] leading-relaxed text-[#18181b] placeholder-[#94a3b8] outline-none"
          />

          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title={
                  productBrief
                    ? '添加参考垫图或追加商品图（已有商品时默认标记为垫图，可一键切换）'
                    : '上传商品原图或参考垫图（支持多图与苹果 HEIC）'
                }
                className="flex h-8 items-center gap-1 rounded-full border border-[#e5e7eb] bg-white px-3 text-[12.5px] font-medium text-[#27272a] transition-colors hover:border-[#2563eb] hover:text-[#18181b]"
              >
                <Plus className="h-3.5 w-3.5 text-[#2563eb]" />
                <span>{productBrief ? '加图/垫图' : '传图'}</span>
              </button>
              <button
                type="button"
                onClick={() => styleRefInputRef.current?.click()}
                title="直接挂载一张场景/构图垫图（不会重新识别商品）"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[#e5e7eb] bg-white text-[#52525b] transition-colors hover:border-[#2563eb] hover:text-[#2563eb]"
              >
                <ImagePlus className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onExpandBuiltinBrowser?.()}
                title="打开内置浏览器（访问淘宝/品牌页拆解 DNA）"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[#e5e7eb] bg-white text-[#2563eb] transition-colors hover:border-[#2563eb] hover:bg-[#eff6ff]"
              >
                <Globe className="h-3.5 w-3.5" />
              </button>

              {/* Clean Compact Model + Thinking Level Trigger Pill */}
              <button
                type="button"
                onClick={() => setModelPickerOpen((v) => !v)}
                aria-label="选择模型与思考等级"
                title={`对话：${selectedAgentModel} · 思考等级：${AGENT_THINKING_LEVELS[selectedThinkingLevel].labelZh} · 出图：${selectedImageModel} (${selectedImageResolution})`}
                className={`flex h-8 max-w-[172px] items-center gap-1 rounded-full border px-2.5 text-[12px] font-medium transition-colors ${
                  modelPickerOpen
                    ? 'border-[#2563eb] bg-[#eff6ff] text-[#1d4ed8]'
                    : 'border-[#e5e7eb] bg-white text-[#3f3f46] hover:border-[#2563eb] hover:text-[#18181b]'
                }`}
              >
                <Cpu className="h-3.5 w-3.5 shrink-0 text-[#2563eb]" />
                <span className="truncate">
                  {shortModelName(selectedAgentModel)} ·{' '}
                  {AGENT_THINKING_LEVELS[selectedThinkingLevel].shortLabelZh}
                </span>
                <ChevronDown
                  className={`h-3 w-3 shrink-0 transition-transform ${
                    modelPickerOpen ? 'rotate-180 text-[#2563eb]' : 'opacity-65'
                  }`}
                />
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {isBusy && onAbortActiveTask && (
                <button
                  type="button"
                  onClick={onAbortActiveTask}
                  title="立即终止当前正在执行的任务"
                  aria-label="终止任务"
                  className="flex h-8 items-center gap-1 rounded-full bg-[#dc2626] px-3 text-[12px] font-semibold text-white transition-all hover:bg-[#b91c1c]"
                >
                  <Square className="h-2.5 w-2.5 fill-current" />
                  <span>终止</span>
                </button>
              )}
              {(!isBusy || inputText.trim() || stagedFiles.length > 0) && (
                <button
                  type="submit"
                  disabled={!inputText.trim() && stagedFiles.length === 0}
                  title={isBusy ? '打断当前任务并执行这条新指令' : '发送'}
                  aria-label="发送"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#18181b] text-white transition-all hover:bg-[#2563eb] disabled:bg-[#d6d3c9]"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
              )}
            </div>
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
