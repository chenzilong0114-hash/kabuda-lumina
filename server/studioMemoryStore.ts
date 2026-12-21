/**
 * Kabuda Lumina — Persistent Local E-Commerce Studio Memory Store (v1.2.0)
 *
 * Gives Kabuda Lumina's Visual Agent Harness true long-term local memory on disk
 * (`~/.kabuda-lumina/memory/studio-memory.json`) — zero cloud lock-in, 100% private:
 *
 * 1) Store Profile (`storeProfile`): brand/shop positioning, primary industry,
 *    default platform/aspect ratio, lighting signature, default quality threshold & budget.
 * 2) Structured Visual Rules & Lessons (`entries`):
 *    - `preference`  (审美偏好：喜欢的构图、光影、材质、文案风格)
 *    - `avoid`       (视觉红线：绝对禁止的元素/廉价贴纸/塑料光/构图雷区)
 *    - `proportion`  (比例与一致性规则：例如饰品上身宁小勿大、严格锁原图珠子数量)
 *    - `qa_lesson`   (自动沉淀的质检防踩坑经验：Harness 每次修复低分缺陷自动总结)
 *    - `brand_rule`  (品牌 DNA 长期规则)
 * 3) Recent SKU Episodes (`episodes`): remembers past products, styles, consistency scores,
 *    and winning takeaways so users can say "按上次那条项链的调性来做这个新品".
 */

import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { getLuminaDataRoot } from './kabudaAuth';
import { localMediaCache } from './localMediaCache';
import type {
  BrandDnaProfile,
  EcommercePlatform,
  StudioLightingPreset,
  StudioMemoryCategory,
  StudioMemoryEntry,
  StudioMemorySnapshot,
  StudioSkuEpisode,
  StudioStoreProfile,
} from '../src/types/document';

function persistDnaMediaField(url?: string): string | undefined {
  if (!url || typeof url !== 'string') return url;
  const trimmed = url.trim();
  if (!trimmed.startsWith('data:image/')) return trimmed;
  try {
    const saved = localMediaCache.persistDataUrl(trimmed);
    return saved?.localUrl ?? trimmed;
  } catch {
    return trimmed;
  }
}

function sanitizeBrandDnaForDisk(dna: BrandDnaProfile): BrandDnaProfile {
  const cleanRefUrls = Array.isArray(dna.referenceImageUrls)
    ? dna.referenceImageUrls
        .map((u) => persistDnaMediaField(u))
        .filter((u): u is string => Boolean(u))
        .slice(0, 3)
    : undefined;
  return {
    ...dna,
    ...(dna.referenceThumbUrl ? { referenceThumbUrl: persistDnaMediaField(dna.referenceThumbUrl) } : {}),
    ...(cleanRefUrls && cleanRefUrls.length > 0 ? { referenceImageUrls: cleanRefUrls } : {}),
    ...(dna.modelReferenceUrl ? { modelReferenceUrl: persistDnaMediaField(dna.modelReferenceUrl) } : {}),
    ...(dna.packagingReferenceUrl
      ? { packagingReferenceUrl: persistDnaMediaField(dna.packagingReferenceUrl) }
      : {}),
    ...(dna.styleReferenceUrl ? { styleReferenceUrl: persistDnaMediaField(dna.styleReferenceUrl) } : {}),
    ...(dna.brandLogoUrl ? { brandLogoUrl: persistDnaMediaField(dna.brandLogoUrl) } : {}),
  };
}

const MAX_MEMORY_ENTRIES = 120;
const MAX_SKU_EPISODES = 50;

const DEFAULT_STORE_PROFILE: StudioStoreProfile = {
  shopName: '',
  primaryIndustry: '',
  defaultPlatform: 'xiaohongshu_3_4',
  defaultLighting: 'natural_raking',
  defaultQualityThreshold: 85,
  defaultBudgetCny: 3.5,
  targetAudienceZh: '',
  visualToneZh: '',
};

const SEED_ECOMMERCE_MEMORIES: Array<
  Omit<StudioMemoryEntry, 'id' | 'createdAt' | 'updatedAt' | 'hitCount'>
> = [
  {
    category: 'proportion',
    contentZh: '穿戴/上身场景图严格遵循商品真实物理比例，饰品/包袋宁可精致克制也不要夸张放大失真。',
    promptDirectiveEn:
      'Strictly preserve authentic real-world physical scale and anatomical proportion; never oversize jewelry, bags, or accessories on the model.',
    source: 'system_seed',
    pinned: true,
    tags: ['比例锁死', '上身图'],
  },
  {
    category: 'avoid',
    contentZh: '禁止廉价塑料感平光与杂乱促销红底贴纸，保持商业中画幅影棚的真实接触阴影与高级留白。',
    promptDirectiveEn:
      'Avoid flat plastic AI lighting, cluttered cheap promotional stickers, and synthetic glow; maintain grounded two-stage contact shadows and restrained editorial negative space.',
    source: 'system_seed',
    pinned: true,
    tags: ['光影质感', '去AI味'],
  },
];

function getMemoryFilePath(): string {
  const dir = path.join(getLuminaDataRoot(), 'memory');
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  return path.join(dir, 'studio-memory.json');
}

function normalizeTextKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\s，。！？、,.!?;；:"'“”‘’()（）\[\]【】-]+/g, '')
    .trim();
}

class StudioMemoryStore {
  private loaded = false;
  private storeProfile: StudioStoreProfile = { ...DEFAULT_STORE_PROFILE };
  private entries: StudioMemoryEntry[] = [];
  private episodes: StudioSkuEpisode[] = [];

  private ensureLoaded(): void {
    if (this.loaded) return;
    this.loaded = true;
    const filePath = getMemoryFilePath();
    if (!existsSync(filePath)) {
      const now = Date.now();
      this.entries = SEED_ECOMMERCE_MEMORIES.map((seed, idx) => ({
        ...seed,
        id: `mem_seed_${idx + 1}`,
        hitCount: 0,
        createdAt: now,
        updatedAt: now,
      }));
      this.persist();
      return;
    }
    try {
      const raw = JSON.parse(readFileSync(filePath, 'utf8')) as Partial<StudioMemorySnapshot>;
      const rawProfile: Partial<StudioStoreProfile> =
        raw.storeProfile && typeof raw.storeProfile === 'object' ? raw.storeProfile : {};
      let migratedBase64 = false;
      const cleanDefault = rawProfile.defaultBrandDna
        ? sanitizeBrandDnaForDisk(rawProfile.defaultBrandDna)
        : rawProfile.defaultBrandDna;
      if (
        rawProfile.defaultBrandDna &&
        JSON.stringify(cleanDefault) !== JSON.stringify(rawProfile.defaultBrandDna)
      ) {
        migratedBase64 = true;
      }
      const cleanSaved = Array.isArray(rawProfile.savedBrandDnas)
        ? rawProfile.savedBrandDnas.map((d: BrandDnaProfile) => sanitizeBrandDnaForDisk(d))
        : rawProfile.savedBrandDnas;
      if (
        Array.isArray(rawProfile.savedBrandDnas) &&
        JSON.stringify(cleanSaved) !== JSON.stringify(rawProfile.savedBrandDnas)
      ) {
        migratedBase64 = true;
      }

      this.storeProfile = {
        ...DEFAULT_STORE_PROFILE,
        ...rawProfile,
        ...(cleanDefault !== undefined ? { defaultBrandDna: cleanDefault } : {}),
        ...(cleanSaved !== undefined ? { savedBrandDnas: cleanSaved } : {}),
      };
      this.entries = Array.isArray(raw.entries) ? raw.entries : [];
      this.episodes = Array.isArray(raw.episodes) ? raw.episodes : [];
      if (migratedBase64) {
        this.persist();
      }
    } catch {
      this.entries = [];
      this.episodes = [];
    }
  }

  private persist(): void {
    const filePath = getMemoryFilePath();
    const payload: StudioMemorySnapshot = {
      version: 1,
      memoryFilePath: filePath,
      updatedAt: Date.now(),
      storeProfile: this.storeProfile,
      entries: this.entries,
      episodes: this.episodes,
    };
    writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  }

  public getSnapshot(): StudioMemorySnapshot {
    this.ensureLoaded();
    return {
      version: 1,
      memoryFilePath: getMemoryFilePath(),
      updatedAt: Date.now(),
      storeProfile: { ...this.storeProfile },
      entries: this.entries.map((e) => ({ ...e })),
      episodes: this.episodes.map((ep) => ({ ...ep })),
    };
  }

  public updateStoreProfile(patch: Partial<StudioStoreProfile>): StudioStoreProfile {
    this.ensureLoaded();
    this.storeProfile = {
      ...this.storeProfile,
      ...(typeof patch.shopName === 'string' ? { shopName: patch.shopName.trim() } : {}),
      ...(typeof patch.primaryIndustry === 'string'
        ? { primaryIndustry: patch.primaryIndustry.trim() }
        : {}),
      ...(patch.defaultPlatform
        ? { defaultPlatform: patch.defaultPlatform as EcommercePlatform }
        : {}),
      ...(patch.defaultLighting
        ? { defaultLighting: patch.defaultLighting as StudioLightingPreset }
        : {}),
      ...(typeof patch.defaultQualityThreshold === 'number' &&
      Number.isFinite(patch.defaultQualityThreshold)
        ? {
            defaultQualityThreshold: Math.min(
              98,
              Math.max(60, Math.round(patch.defaultQualityThreshold)),
            ),
          }
        : {}),
      ...(typeof patch.defaultBudgetCny === 'number' && Number.isFinite(patch.defaultBudgetCny)
        ? { defaultBudgetCny: Math.min(50, Math.max(0.5, Number(patch.defaultBudgetCny))) }
        : {}),
      ...(typeof patch.targetAudienceZh === 'string'
        ? { targetAudienceZh: patch.targetAudienceZh.trim() }
        : {}),
      ...(typeof patch.visualToneZh === 'string'
        ? { visualToneZh: patch.visualToneZh.trim() }
        : {}),
      ...(patch.defaultBrandDna !== undefined
        ? {
            defaultBrandDna: patch.defaultBrandDna
              ? sanitizeBrandDnaForDisk(patch.defaultBrandDna)
              : null,
          }
        : {}),
      ...(Array.isArray(patch.savedBrandDnas)
        ? { savedBrandDnas: patch.savedBrandDnas.slice(0, 24).map((d) => sanitizeBrandDnaForDisk(d)) }
        : {}),
      ...(patch.defaultLanguage !== undefined
        ? { defaultLanguage: patch.defaultLanguage }
        : {}),
    };
    this.persist();
    return { ...this.storeProfile };
  }

  /**
   * Upserts a Brand DNA into `storeProfile.savedBrandDnas` (品牌资产库) and optionally locks it
   * as `storeProfile.defaultBrandDna`, ensuring all embedded images are stored cleanly on local disk.
   */
  public upsertBrandDnaAsset(
    dna: BrandDnaProfile,
    opts?: { setAsDefault?: boolean },
  ): { saved: BrandDnaProfile; savedBrandDnas: BrandDnaProfile[] } {
    this.ensureLoaded();
    const cleaned = sanitizeBrandDnaForDisk({ ...dna, isCustomExtracted: true });
    const existingList = Array.isArray(this.storeProfile.savedBrandDnas)
      ? this.storeProfile.savedBrandDnas
      : [];
    const normName = normalizeTextKey(cleaned.brandName);
    const filtered = existingList.filter(
      (item) => item.id !== cleaned.id && normalizeTextKey(item.brandName) !== normName,
    );
    const nextList = [cleaned, ...filtered].slice(0, 24);
    this.storeProfile = {
      ...this.storeProfile,
      savedBrandDnas: nextList,
      ...(opts?.setAsDefault !== false ? { defaultBrandDna: cleaned } : {}),
    };
    this.persist();
    return { saved: cleaned, savedBrandDnas: nextList };
  }

  /**
   * Patches an existing Brand DNA asset in `savedBrandDnas` (or active `defaultBrandDna`),
   * ensuring the updated Brand Asset is always saved in `savedBrandDnas` and persisted to disk.
   */
  public patchBrandDnaAsset(
    targetIdOrName: string | undefined,
    patch: Partial<BrandDnaProfile>,
    fallbackBase?: BrandDnaProfile | null,
  ): { saved: BrandDnaProfile; savedBrandDnas: BrandDnaProfile[] } | null {
    this.ensureLoaded();
    const existingList = Array.isArray(this.storeProfile.savedBrandDnas)
      ? this.storeProfile.savedBrandDnas
      : [];
    const q = targetIdOrName ? normalizeTextKey(targetIdOrName) : '';
    const found =
      (q
        ? existingList.find(
            (d) =>
              d.id.toLowerCase() === targetIdOrName?.trim().toLowerCase() ||
              normalizeTextKey(d.brandName).includes(q) ||
              (d.brandEnglishName && normalizeTextKey(d.brandEnglishName).includes(q)),
          )
        : undefined) ??
      (this.storeProfile.defaultBrandDna &&
      (!q ||
        this.storeProfile.defaultBrandDna.id.toLowerCase() ===
          targetIdOrName?.trim().toLowerCase() ||
        normalizeTextKey(this.storeProfile.defaultBrandDna.brandName).includes(q))
        ? this.storeProfile.defaultBrandDna
        : undefined) ??
      fallbackBase ??
      this.storeProfile.defaultBrandDna ??
      existingList[0] ??
      null;

    if (!found) return null;

    const merged: BrandDnaProfile = {
      ...found,
      ...patch,
      palette: {
        ...found.palette,
        ...(patch.palette ?? {}),
      },
      typography: {
        ...found.typography,
        ...(patch.typography ?? {}),
      },
      visualHammer: {
        ...found.visualHammer,
        ...(patch.visualHammer ?? {}),
      },
      copyTone: {
        ...found.copyTone,
        ...(patch.copyTone ?? {}),
      },
      shotStyleNotes: {
        ...(found.shotStyleNotes ?? {}),
        ...(patch.shotStyleNotes ?? {}),
      },
      isCustomExtracted: true,
    };
    return this.upsertBrandDnaAsset(merged, { setAsDefault: true });
  }

  public addMemory(input: {
    category: StudioMemoryCategory;
    contentZh: string;
    promptDirectiveEn?: string;
    source?: StudioMemoryEntry['source'];
    pinned?: boolean;
    tags?: string[];
  }): StudioMemoryEntry {
    this.ensureLoaded();
    const contentZh = input.contentZh.trim();
    if (!contentZh) {
      throw new Error('记忆内容不能为空');
    }
    const key = normalizeTextKey(contentZh);
    const existing = this.entries.find((e) => normalizeTextKey(e.contentZh) === key);
    if (existing) {
      existing.updatedAt = Date.now();
      if (input.promptDirectiveEn?.trim()) {
        existing.promptDirectiveEn = input.promptDirectiveEn.trim();
      }
      if (input.pinned !== undefined) existing.pinned = input.pinned;
      if (input.tags?.length) {
        existing.tags = [...new Set([...existing.tags, ...input.tags])].slice(0, 8);
      }
      this.persist();
      return { ...existing };
    }

    const now = Date.now();
    const rec: StudioMemoryEntry = {
      id: `mem_${Date.now().toString(36)}_${randomUUID().slice(0, 6)}`,
      category: input.category,
      contentZh,
      promptDirectiveEn: input.promptDirectiveEn?.trim() || undefined,
      source: input.source ?? 'user_explicit',
      pinned: Boolean(input.pinned),
      tags: Array.isArray(input.tags)
        ? input.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 8)
        : [],
      hitCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    this.entries = [rec, ...this.entries].slice(0, MAX_MEMORY_ENTRIES);
    this.persist();
    return { ...rec };
  }

  public updateMemory(
    id: string,
    patch: Partial<Pick<StudioMemoryEntry, 'category' | 'contentZh' | 'promptDirectiveEn' | 'pinned' | 'tags'>>,
  ): StudioMemoryEntry | null {
    this.ensureLoaded();
    const target = this.entries.find((e) => e.id === id);
    if (!target) return null;
    if (patch.category) target.category = patch.category;
    if (typeof patch.contentZh === 'string' && patch.contentZh.trim()) {
      target.contentZh = patch.contentZh.trim();
    }
    if (typeof patch.promptDirectiveEn === 'string') {
      target.promptDirectiveEn = patch.promptDirectiveEn.trim() || undefined;
    }
    if (typeof patch.pinned === 'boolean') target.pinned = patch.pinned;
    if (Array.isArray(patch.tags)) {
      target.tags = patch.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 8);
    }
    target.updatedAt = Date.now();
    this.persist();
    return { ...target };
  }

  public deleteMemory(id: string): boolean {
    this.ensureLoaded();
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => e.id !== id);
    if (this.entries.length !== before) {
      this.persist();
      return true;
    }
    return false;
  }

  public recordSkuEpisode(input: {
    productName: string;
    industryLabel?: string;
    styleSummaryZh: string;
    brandDnaName?: string;
    avgScore?: number;
    keyLessonZh?: string;
    assetIds?: string[];
  }): StudioSkuEpisode {
    this.ensureLoaded();
    const ep: StudioSkuEpisode = {
      id: `ep_${Date.now().toString(36)}_${randomUUID().slice(0, 6)}`,
      productName: input.productName.trim() || '商品项目',
      industryLabel: input.industryLabel?.trim() || undefined,
      styleSummaryZh: input.styleSummaryZh.trim(),
      brandDnaName: input.brandDnaName?.trim() || undefined,
      avgScore: input.avgScore,
      keyLessonZh: input.keyLessonZh?.trim() || undefined,
      assetIds: (input.assetIds ?? []).slice(0, 8),
      createdAt: Date.now(),
    };
    this.episodes = [ep, ...this.episodes].slice(0, MAX_SKU_EPISODES);
    this.persist();
    return { ...ep };
  }

  /**
   * Detects explicit long-term memory statements inside a user's natural-language request,
   * e.g. "记住以后都用暖米洞石背景", "以后不要出现廉价红标签", "默认按小红书3:4出图".
   */
  public extractAndSaveExplicitMemoriesFromGoal(goal: string): StudioMemoryEntry[] {
    this.ensureLoaded();
    const saved: StudioMemoryEntry[] = [];
    const clauses = goal
      .split(/[。！？;\n；]+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 4);

    for (const clause of clauses) {
      const explicitRemember =
        /(?:记住|请记住|帮我记一下|记下来|以后都|以后一律|下次也|每次都|长期偏好|固定风格|以后不要|禁止出现|千万别|绝不要)/.test(
          clause,
        );
      if (!explicitRemember) continue;

      const isAvoid = /(?:不要|禁止|别用|千万别|绝不要|避免|忌讳|讨厌)/.test(clause);
      const isProportion = /(?:大小|比例|尺寸|上身|佩戴|放大|缩小|珠子|克重)/.test(clause);
      const category: StudioMemoryCategory = isAvoid
        ? 'avoid'
        : isProportion
          ? 'proportion'
          : 'preference';

      const cleaned = clause
        .replace(/^(?:请|帮我)?(?:记住|记一下|记下来)[：:，,\s]*/i, '')
        .trim();
      if (cleaned.length < 4) continue;

      const entry = this.addMemory({
        category,
        contentZh: cleaned,
        source: 'user_explicit',
        pinned: true,
        tags: [isAvoid ? '用户红线' : '长期偏好'],
      });
      saved.push(entry);
    }

    return saved;
  }

  /**
   * Retrieves the most relevant local memories for a given Harness goal & product context,
   * increments their hitCount, and formats BOTH:
   * - `plannerContextZh` (for LLM planning & VLM verification)
   * - `imageDirectiveEn` (concise English guardrails injected directly into image generation!)
   */
  public recallForMission(params: {
    goal: string;
    productName?: string;
    industryLabel?: string;
    limit?: number;
  }): {
    matchedEntries: StudioMemoryEntry[];
    recentEpisodes: StudioSkuEpisode[];
    plannerContextZh: string;
    imageDirectiveEn: string;
  } {
    this.ensureLoaded();
    const queryText = `${params.goal} ${params.productName ?? ''} ${params.industryLabel ?? ''}`.toLowerCase();
    const tokens = queryText
      .split(/[\s，。！？、,.!?;；:/\\-]+/)
      .filter((t) => t.length >= 2);

    const scored = this.entries.map((entry) => {
      let weight = entry.pinned ? 10 : 2;
      if (entry.source === 'user_explicit') weight += 5;
      if (entry.category === 'avoid' || entry.category === 'proportion') weight += 3;
      const hay = `${entry.contentZh} ${entry.tags.join(' ')}`.toLowerCase();
      for (const tok of tokens) {
        if (hay.includes(tok)) weight += 4;
      }
      return { entry, weight };
    });

    scored.sort((a, b) => b.weight - a.weight || b.entry.updatedAt - a.entry.updatedAt);
    const limit = Math.min(Math.max(1, params.limit ?? 8), 16);
    const matched = scored.slice(0, limit).map((s) => s.entry);

    if (matched.length > 0) {
      for (const m of matched) {
        m.hitCount += 1;
      }
      this.persist();
    }

    const recentEpisodes = this.episodes.slice(0, 4);

    const profileLines: string[] = [];
    if (this.storeProfile.shopName) profileLines.push(`店铺/品牌：${this.storeProfile.shopName}`);
    if (this.storeProfile.primaryIndustry) {
      profileLines.push(`主营类目：${this.storeProfile.primaryIndustry}`);
    }
    if (this.storeProfile.visualToneZh) {
      profileLines.push(`店铺长期调性：${this.storeProfile.visualToneZh}`);
    }
    if (this.storeProfile.targetAudienceZh) {
      profileLines.push(`目标客群：${this.storeProfile.targetAudienceZh}`);
    }
    if (this.storeProfile.defaultBrandDna) {
      const dna = this.storeProfile.defaultBrandDna;
      profileLines.push(
        `默认品牌 DNA：「${dna.brandName}」(${dna.positioningTagline}；视觉锤：${dna.visualHammer.summaryZh})`,
      );
    }

    const categoryLabel: Record<StudioMemoryCategory, string> = {
      preference: '审美偏好',
      avoid: '严格红线',
      proportion: '比例与一致性',
      brand_rule: '品牌规范',
      qa_lesson: '历史质检防踩坑',
    };

    const memoryLines = matched.map(
      (e) => `- [${categoryLabel[e.category]}] ${e.contentZh}`,
    );

    const episodeLines = recentEpisodes.map(
      (ep) =>
        `- 历史SKU「${ep.productName}」(${ep.industryLabel || '通用'})：${ep.styleSummaryZh}${ep.avgScore ? `（验收${ep.avgScore}分）` : ''}${ep.keyLessonZh ? `；经验：${ep.keyLessonZh}` : ''}`,
    );

    const plannerContextZh = [
      profileLines.length > 0 ? `【本机店铺档案】\n${profileLines.join(' | ')}` : '',
      memoryLines.length > 0 ? `【本机长期电商记忆（必须遵守）】\n${memoryLines.join('\n')}` : '',
      episodeLines.length > 0 ? `【近期已交付 SKU 经验参考】\n${episodeLines.join('\n')}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');

    const enDirectives = [
      ...(this.storeProfile.defaultBrandDna
        ? [
            `Default Store Brand DNA (${this.storeProfile.defaultBrandDna.brandName}): ${this.storeProfile.defaultBrandDna.visualHammer.scenePromptDirectiveEn}; lighting: ${this.storeProfile.defaultBrandDna.visualHammer.lightingSignatureEn}; avoid: ${this.storeProfile.defaultBrandDna.prohibitedElementsEn}`,
          ]
        : []),
      ...matched.map((e) => e.promptDirectiveEn || e.contentZh).filter(Boolean),
    ].slice(0, 7);
    const imageDirectiveEn =
      enDirectives.length > 0
        ? `Persistent Studio E-Commerce Memory Rules (STRICTLY OBEY): ${enDirectives.join(' | ')}`
        : '';

    return {
      matchedEntries: matched.map((e) => ({ ...e })),
      recentEpisodes: recentEpisodes.map((ep) => ({ ...ep })),
      plannerContextZh,
      imageDirectiveEn,
    };
  }
}

export const studioMemoryStore = new StudioMemoryStore();
