import React, { useEffect, useMemo, useState } from 'react';
import {
  Brain,
  Check,
  Clock,
  Copy,
  FileCode2,
  FolderOpen,
  History,
  Pin,
  PinOff,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import {
  ECOMMERCE_PLATFORM_SPECS,
  STUDIO_LIGHTING_PRESETS,
  type AgentSoulSnapshot,
  type EcommercePlatform,
  type StudioLightingPreset,
  type StudioMemoryCategory,
  type StudioMemorySnapshot,
  type StudioStoreProfile,
} from '../types/document';
import { apiClient } from '../services/apiClient';
import { KabudaBrandMark } from './KabudaBrandMark';

interface StudioMemoryModalProps {
  open: boolean;
  initialTab?: 'soul' | 'rules' | 'profile' | 'episodes';
  onClose: () => void;
  memory: StudioMemorySnapshot | null;
  onAddMemory: (req: {
    category: StudioMemoryCategory;
    contentZh: string;
    promptDirectiveEn?: string;
    pinned?: boolean;
  }) => Promise<void>;
  onTogglePinMemory: (id: string, pinned: boolean) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  onSaveStoreProfile: (patch: Partial<StudioStoreProfile>) => Promise<void>;
}

const CATEGORY_META: Record<
  StudioMemoryCategory,
  { label: string; badgeCls: string }
> = {
  preference: {
    label: '审美偏好',
    badgeCls: 'bg-[#eff6ff] text-[#1d4ed8] border-[#bfdbfe]',
  },
  avoid: {
    label: '严格红线',
    badgeCls: 'bg-red-50 text-red-700 border-red-200',
  },
  proportion: {
    label: '比例与一致性',
    badgeCls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  brand_rule: {
    label: '品牌规范',
    badgeCls: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  qa_lesson: {
    label: '质检自动沉淀',
    badgeCls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
};

const SOURCE_LABELS: Record<string, string> = {
  user_explicit: '你教的规则',
  harness_qa_auto: '质检自动学到',
  brand_dna: '品牌 DNA 沉淀',
  system_seed: '内置电商经验',
};

export const StudioMemoryModal: React.FC<StudioMemoryModalProps> = ({
  open,
  initialTab = 'soul',
  onClose,
  memory,
  onAddMemory,
  onTogglePinMemory,
  onDeleteMemory,
  onSaveStoreProfile,
}) => {
  const [tab, setTab] = useState<'soul' | 'rules' | 'profile' | 'episodes'>(initialTab);
  const [soulSnap, setSoulSnap] = useState<AgentSoulSnapshot | null>(null);
  const [soulDraft, setSoulDraft] = useState('');
  const [loadingSoul, setLoadingSoul] = useState(false);
  const [savingSoul, setSavingSoul] = useState(false);
  const [savedSoulOk, setSavedSoulOk] = useState(false);
  const [copiedSoulPath, setCopiedSoulPath] = useState(false);
  const [catFilter, setCatFilter] = useState<'all' | StudioMemoryCategory>('all');
  const [newCategory, setNewCategory] = useState<StudioMemoryCategory>('preference');
  const [newContent, setNewContent] = useState('');
  const [savingRule, setSavingRule] = useState(false);

  const [profileDraft, setProfileDraft] = useState<StudioStoreProfile>({
    shopName: '',
    primaryIndustry: '',
    defaultPlatform: 'xiaohongshu_3_4',
    defaultLighting: 'natural_raking',
    defaultQualityThreshold: 85,
    defaultBudgetCny: 3.5,
    targetAudienceZh: '',
    visualToneZh: '',
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [savedProfileOk, setSavedProfileOk] = useState(false);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      if (memory?.storeProfile) {
        setProfileDraft({ ...memory.storeProfile });
        setSavedProfileOk(false);
      }
      setLoadingSoul(true);
      apiClient
        .getAgentSoul()
        .then((res) => {
          setSoulSnap(res.soul);
          setSoulDraft(res.soul.content);
        })
        .catch(() => {})
        .finally(() => setLoadingSoul(false));
    }
  }, [open, initialTab, memory]);

  const filteredEntries = useMemo(() => {
    const entries = memory?.entries ?? [];
    const list = catFilter === 'all' ? entries : entries.filter((e) => e.category === catFilter);
    return [...list].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
  }, [memory, catFilter]);

  if (!open) return null;

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    setSavingRule(true);
    try {
      await onAddMemory({
        category: newCategory,
        contentZh: newContent.trim(),
        pinned: true,
      });
      setNewContent('');
    } finally {
      setSavingRule(false);
    }
  };

  const handleSaveSoul = async () => {
    if (!soulDraft.trim()) return;
    setSavingSoul(true);
    try {
      const res = await apiClient.updateAgentSoul({ content: soulDraft });
      setSoulSnap(res.soul);
      setSoulDraft(res.soul.content);
      setSavedSoulOk(true);
      window.setTimeout(() => setSavedSoulOk(false), 2200);
    } finally {
      setSavingSoul(false);
    }
  };

  const handleResetSoul = async () => {
    setSavingSoul(true);
    try {
      const res = await apiClient.resetAgentSoul();
      setSoulSnap(res.soul);
      setSoulDraft(res.soul.content);
      setSavedSoulOk(true);
      window.setTimeout(() => setSavedSoulOk(false), 2200);
    } finally {
      setSavingSoul(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await onSaveStoreProfile(profileDraft);
      setSavedProfileOk(true);
      window.setTimeout(() => setSavedProfileOk(false), 2000);
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/50 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-[820px] flex-col overflow-hidden rounded-3xl border border-[#e5e7eb] bg-white shadow-[0_28px_90px_rgba(15,23,42,0.24)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#e5e7eb] bg-[#f8f9fb] px-6 py-5">
          <div className="flex items-center gap-3.5">
            <KabudaBrandMark size={40} />
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-[17px] font-bold tracking-tight text-[#18181b]">
                  AI 美工灵魂（SOUL.md）与长期记忆
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#bfdbfe] bg-[#eff6ff] px-2.5 py-0.5 text-[12px] font-semibold text-[#2563eb]">
                  <Brain className="h-3.5 w-3.5" />
                  <span>{memory?.entries.length ?? 0} 条规则 + SOUL.md</span>
                </span>
              </div>
              <p className="mt-0.5 text-[13px] text-[#52525b]">
                本地持久化 SOUL.md 同时统管 AI 对话、主图套图与详情页排版，保存即全局生效
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#71717a] hover:bg-[#e5e7eb] hover:text-[#18181b]"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e7eb] bg-white px-6 py-3">
          <div className="flex flex-wrap items-center gap-1 rounded-full border border-[#e5e7eb] bg-[#f3f5f8] p-1">
            {(
              [
                ['soul', '美工灵魂 SOUL.md', FileCode2],
                ['rules', `视觉规则 (${memory?.entries.length ?? 0})`, ShieldAlert],
                ['profile', '店铺档案', Store],
                ['episodes', `历史 SKU (${memory?.episodes.length ?? 0})`, History],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-all ${
                  tab === id
                    ? 'bg-[#18181b] text-white shadow-xs'
                    : 'text-[#52525b] hover:text-[#18181b]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="hidden items-center gap-1.5 text-[12px] text-[#71717a] lg:flex">
            <FolderOpen className="h-3.5 w-3.5" />
            <span className="max-w-[230px] truncate font-mono">
              {tab === 'soul'
                ? soulSnap?.filePath || '~/.kabuda-lumina/SOUL.md'
                : memory?.memoryFilePath || '~/.kabuda-lumina/memory/studio-memory.json'}
            </span>
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          {tab === 'soul' && (
            <div className="space-y-4">
              {/* Bound Pipelines Status Banner */}
              <div className="rounded-2xl border border-[#dbeafe] bg-gradient-to-r from-[#eff6ff] via-[#f8fafc] to-[#eef2ff] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-[14px] font-bold text-[#18181b]">
                      <Sparkles className="h-4 w-4 text-[#2563eb]" />
                      <span>{soulSnap?.roleTitleZh || '首席电商视觉总监 & 资深 4A 美工'}</span>
                    </div>
                    <p className="mt-1 text-[12.5px] text-[#475569]">
                      这份 <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[12px] text-[#1d4ed8]">SOUL.md</code> 是智能体的“美工宪法”，已在以下 3 条管线自动实时挂载（也支持用 VS Code / OpenClaw 直接编辑本机文件）：
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (soulSnap?.filePath) {
                        void navigator.clipboard.writeText(soulSnap.filePath);
                        setCopiedSoulPath(true);
                        window.setTimeout(() => setCopiedSoulPath(false), 1800);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#bfdbfe] bg-white px-3 py-1 text-[12px] font-semibold text-[#1d4ed8] hover:bg-[#eff6ff]"
                  >
                    {copiedSoulPath ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    <span>{copiedSoulPath ? '已复制文件路径' : '复制本机 SOUL.md 路径'}</span>
                  </button>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {[
                    '✓ 右侧 AI 对话与审图智能体',
                    '✓ 主图 / 套图影棚拍摄提示词',
                    '✓ 详情页 6 屏排版与指哪改哪',
                    '✓ MCP / OpenClaw 可同步读写',
                  ].map((badge) => (
                    <span
                      key={badge}
                      className="rounded-full border border-[#c7d2fe] bg-white/90 px-2.5 py-1 text-[12px] font-semibold text-[#3730a3]"
                    >
                      {badge}
                    </span>
                  ))}
                </div>
              </div>

              {/* Markdown Editor */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[12.5px] text-[#52525b]">
                  <span className="font-mono">{soulSnap?.filePath || '~/.kabuda-lumina/SOUL.md'}</span>
                  <span>
                    {soulSnap?.isCustomized ? '已自定义修改' : '内置 4A 电商美工默认版'}
                  </span>
                </div>
                <textarea
                  rows={16}
                  value={loadingSoul ? '正在读取本机 SOUL.md...' : soulDraft}
                  onChange={(e) => setSoulDraft(e.target.value)}
                  disabled={loadingSoul}
                  spellCheck={false}
                  className="w-full rounded-2xl border border-[#d1d5db] bg-[#0f172a] p-4 font-mono text-[13px] leading-relaxed text-[#e2e8f0] outline-none focus:border-[#2563eb]"
                />
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => void handleResetSoul()}
                  disabled={savingSoul}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#e5e7eb] bg-white px-4 text-[13px] font-semibold text-[#52525b] hover:border-[#18181b] hover:text-[#18181b] disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>恢复 4A 电商美工默认版</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveSoul()}
                  disabled={savingSoul || loadingSoul || !soulDraft.trim()}
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-[#18181b] px-5 text-[13.5px] font-semibold text-white hover:bg-[#2563eb] disabled:opacity-50"
                >
                  {savedSoulOk ? <Check className="h-4 w-4 text-[#34d399]" /> : <Save className="h-4 w-4" />}
                  <span>{savedSoulOk ? 'SOUL.md 已保存并全局生效 ✓' : '保存 SOUL.md（免重启立即生效）'}</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'rules' && (
            <div className="space-y-5">
              {/* Add New Rule Bar */}
              <form
                onSubmit={(e) => void handleAddRule(e)}
                className="rounded-2xl border border-[#dbeafe] bg-[#eff6ff]/60 p-4"
              >
                <div className="text-[13.5px] font-bold text-[#18181b]">
                  教给 Kabuda Lumina 一条永久店铺规则（也可以直接在对话里说「记住…」自动写入）
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as StudioMemoryCategory)}
                    className="h-10 rounded-xl border border-[#d1d5db] bg-white px-3 text-[13.5px] font-semibold text-[#18181b] outline-none focus:border-[#2563eb]"
                  >
                    <option value="preference">审美偏好</option>
                    <option value="avoid">严格红线</option>
                    <option value="proportion">比例与一致性</option>
                    <option value="brand_rule">品牌规范</option>
                  </select>
                  <input
                    type="text"
                    value={newContent}
                    onChange={(e) => setNewContent(e.target.value)}
                    placeholder="例如：饰品上身图吊坠宁小勿大；背景优先浅米洞石；禁止出现廉价红色大促标签..."
                    className="h-10 min-w-[240px] flex-1 rounded-xl border border-[#d1d5db] bg-white px-3.5 text-[14px] text-[#18181b] outline-none focus:border-[#2563eb]"
                  />
                  <button
                    type="submit"
                    disabled={savingRule || !newContent.trim()}
                    className="flex h-10 items-center gap-1.5 rounded-xl bg-[#18181b] px-4 text-[13.5px] font-semibold text-white hover:bg-[#2563eb] disabled:opacity-45"
                  >
                    <Plus className="h-4 w-4" />
                    <span>永久记住</span>
                  </button>
                </div>
              </form>

              {/* Category Filter */}
              <div className="flex flex-wrap gap-1.5">
                {(['all', 'preference', 'avoid', 'proportion', 'qa_lesson', 'brand_rule'] as const).map(
                  (c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCatFilter(c)}
                      className={`rounded-full px-3.5 py-1 text-[13px] font-semibold transition-colors ${
                        catFilter === c
                          ? 'bg-[#18181b] text-white'
                          : 'border border-[#e5e7eb] bg-[#f8f9fb] text-[#52525b] hover:border-[#2563eb]'
                      }`}
                    >
                      {c === 'all' ? '全部规则' : CATEGORY_META[c].label}
                    </button>
                  ),
                )}
              </div>

              {/* Rules List */}
              <div className="space-y-2.5">
                {filteredEntries.map((entry) => {
                  const meta = CATEGORY_META[entry.category];
                  return (
                    <div
                      key={entry.id}
                      className="flex items-start justify-between gap-3 rounded-2xl border border-[#e5e7eb] bg-white p-4 hover:border-[#2563eb]/40"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[12px] font-semibold ${meta.badgeCls}`}
                          >
                            {meta.label}
                          </span>
                          <span className="rounded-full bg-[#f3f5f8] px-2.5 py-0.5 text-[12px] text-[#52525b]">
                            {SOURCE_LABELS[entry.source] || entry.source}
                          </span>
                          {entry.pinned && (
                            <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#2563eb]">
                              <Pin className="h-3 w-3" />
                              常驻生效
                            </span>
                          )}
                          <span className="text-[12px] text-[#71717a]">
                            已生效 {entry.hitCount} 次
                          </span>
                        </div>
                        <p className="mt-2 text-[14px] leading-relaxed text-[#18181b]">
                          {entry.contentZh}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void onTogglePinMemory(entry.id, !entry.pinned)}
                          title={entry.pinned ? '取消常驻' : '置顶常驻'}
                          className="flex h-8 w-8 items-center justify-center rounded-full text-[#52525b] hover:bg-[#f3f5f8] hover:text-[#2563eb]"
                        >
                          {entry.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteMemory(entry.id)}
                          title="删除记忆"
                          className="flex h-8 w-8 items-center justify-center rounded-full text-[#71717a] hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'profile' && (
            <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-[13.5px] font-semibold text-[#27272a]">
                    店铺 / 品牌名称
                  </label>
                  <input
                    type="text"
                    value={profileDraft.shopName}
                    onChange={(e) => setProfileDraft((p) => ({ ...p, shopName: e.target.value }))}
                    placeholder="如：青禾东方饰品旗舰店"
                    className="h-11 w-full rounded-xl border border-[#d1d5db] bg-[#f8f9fb] px-3.5 text-[14px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-[13.5px] font-semibold text-[#27272a]">
                    主营电商类目
                  </label>
                  <input
                    type="text"
                    value={profileDraft.primaryIndustry}
                    onChange={(e) =>
                      setProfileDraft((p) => ({ ...p, primaryIndustry: e.target.value }))
                    }
                    placeholder="如：新中式饰品 / 轻奢箱包 / 植萃美妆"
                    className="h-11 w-full rounded-xl border border-[#d1d5db] bg-[#f8f9fb] px-3.5 text-[14px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-[13.5px] font-semibold text-[#27272a]">
                    默认主图平台与画幅
                  </label>
                  <select
                    value={profileDraft.defaultPlatform}
                    onChange={(e) =>
                      setProfileDraft((p) => ({
                        ...p,
                        defaultPlatform: e.target.value as EcommercePlatform,
                      }))
                    }
                    className="h-11 w-full rounded-xl border border-[#d1d5db] bg-[#f8f9fb] px-3.5 text-[14px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                  >
                    {(Object.keys(ECOMMERCE_PLATFORM_SPECS) as EcommercePlatform[]).map((k) => (
                      <option key={k} value={k}>
                        {ECOMMERCE_PLATFORM_SPECS[k].shortLabelZh}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-[13.5px] font-semibold text-[#27272a]">
                    默认商业影棚布光
                  </label>
                  <select
                    value={profileDraft.defaultLighting}
                    onChange={(e) =>
                      setProfileDraft((p) => ({
                        ...p,
                        defaultLighting: e.target.value as StudioLightingPreset,
                      }))
                    }
                    className="h-11 w-full rounded-xl border border-[#d1d5db] bg-[#f8f9fb] px-3.5 text-[14px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                  >
                    {(Object.keys(STUDIO_LIGHTING_PRESETS) as StudioLightingPreset[]).map((k) => (
                      <option key={k} value={k}>
                        {STUDIO_LIGHTING_PRESETS[k].labelZh} · {STUDIO_LIGHTING_PRESETS[k].shortDescZh}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-[13.5px] font-semibold text-[#27272a]">
                    默认单次闭环预算上限（人民币 ¥）
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="50"
                    value={profileDraft.defaultBudgetCny}
                    onChange={(e) =>
                      setProfileDraft((p) => ({ ...p, defaultBudgetCny: Number(e.target.value) || 3.5 }))
                    }
                    className="h-11 w-full rounded-xl border border-[#d1d5db] bg-[#f8f9fb] px-3.5 font-mono text-[14px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-[13.5px] font-semibold text-[#27272a]">
                    视觉质检自动重绘及格线（60-98分）
                  </label>
                  <input
                    type="number"
                    min="60"
                    max="98"
                    value={profileDraft.defaultQualityThreshold}
                    onChange={(e) =>
                      setProfileDraft((p) => ({
                        ...p,
                        defaultQualityThreshold: Number(e.target.value) || 85,
                      }))
                    }
                    className="h-11 w-full rounded-xl border border-[#d1d5db] bg-[#f8f9fb] px-3.5 font-mono text-[14px] text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[13.5px] font-semibold text-[#27272a]">
                  店铺长期视觉调性与目标客群
                </label>
                <textarea
                  rows={3}
                  value={profileDraft.visualToneZh}
                  onChange={(e) => setProfileDraft((p) => ({ ...p, visualToneZh: e.target.value }))}
                  placeholder="例如：面向 25-40 岁一二线都市女性，追求松弛东方静谧美学，参考观夏/松下克制构图，强调真实质感与留白..."
                  className="w-full rounded-xl border border-[#d1d5db] bg-[#f8f9fb] p-3.5 text-[14px] leading-relaxed text-[#18181b] outline-none focus:border-[#2563eb] focus:bg-white"
                />
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="flex h-11 items-center gap-2 rounded-full bg-[#18181b] px-6 text-[14px] font-semibold text-white hover:bg-[#2563eb] disabled:opacity-50"
              >
                {savedProfileOk ? <Check className="h-4 w-4 text-[#34d399]" /> : <Save className="h-4 w-4" />}
                <span>{savedProfileOk ? '店铺长期档案已保存 ✓' : '保存店铺长期档案'}</span>
              </button>
            </form>
          )}

          {tab === 'episodes' && (
            <div className="space-y-3">
              {(memory?.episodes ?? []).length === 0 ? (
                <div className="rounded-2xl border border-[#e5e7eb] bg-[#f8f9fb] p-8 text-center text-[14px] text-[#71717a]">
                  完成一次电商出图任务后，系统会自动将商品品类、风格方案与质检经验归档于此，方便下次直接说「按上次那套风格做新品」。
                </div>
              ) : (
                (memory?.episodes ?? []).map((ep) => (
                  <div
                    key={ep.id}
                    className="rounded-2xl border border-[#e5e7eb] bg-white p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-[#2563eb]" />
                        <span className="text-[14.5px] font-bold text-[#18181b]">
                          {ep.productName}
                        </span>
                        {ep.industryLabel && (
                          <span className="rounded-full bg-[#f3f5f8] px-2.5 py-0.5 text-[12px] text-[#52525b]">
                            {ep.industryLabel}
                          </span>
                        )}
                        {typeof ep.avgScore === 'number' && (
                          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 font-mono text-[12px] font-semibold text-emerald-700">
                            验收 {ep.avgScore}分
                          </span>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1 text-[12px] text-[#71717a]">
                        <Clock className="h-3.5 w-3.5" />
                        {new Date(ep.createdAt).toLocaleString('zh-CN')}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[13.5px] text-[#3f3f46]">{ep.styleSummaryZh}</p>
                    {ep.keyLessonZh && (
                      <div className="mt-2 rounded-xl bg-[#eff6ff] px-3 py-1.5 text-[12.5px] text-[#1d4ed8]">
                        沉淀经验：{ep.keyLessonZh}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
