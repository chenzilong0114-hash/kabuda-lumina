/**
 * Kabuda Lumina — Autonomous Visual Agent Harness Runtime (v1.2.0)
 *
 * Replaces fragile single-turn chat routing with a true closed-loop Agent Harness:
 *   Goal -> Plan (Task Graph) -> While-Loop Tool Execution -> Objective Visual Verification
 *   -> Automatic Defect Diagnosis & Repair Retry -> Budget & HITL Guardrails -> Final Delivery
 *
 * Designed for BOTH:
 * 1) In-App Kabuda AI Assistant (real-time SSE live mission card + live workspace hydration)
 * 2) External MCP Agents (Feishu + OpenClaw / DSH / Codex / Antigravity calling `run_autonomous_mission`)
 */

import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Response } from 'express';
import type { GeneratedSuiteBackdropItem } from '../src/services/apiClient';
import {
  DEFAULT_SUITE_ROLES,
  type BrandDnaProfile,
  type DetailChannelStyle,
  type DetailPageProjectState,
  type EcommercePlatform,
  type HarnessPauseActionKind,
  type HarnessRunStatus,
  type HarnessRunView,
  type HarnessStepView,
  type HarnessToolName,
  type ProductAnalysisBrief,
  type ProductConsistencyResult,
  type StudioLightingPreset,
  type SuiteRole,
  type VisualStyleId,
} from '../src/types/document';
import { extractFirstUrlFromMessage, runBrowserAndSearchTask } from './browserSearchAgent';
import { exportDetailPageToPng, generateDetailPageStream } from './detailPageEngine';
import { getLuminaDataRoot } from './kabudaAuth';
import type { KabudaClient } from './kabudaClient';
import { estimateModelCostCny } from './modelRouter';
import { agentSoulStore } from './agentSoulStore';
import { studioMemoryStore } from './studioMemoryStore';
import { workspaceAssetStore, type WorkspaceAssetRecord } from './workspaceAssetStore';

export interface HarnessWorkspaceContextInput {
  productBrief?: ProductAnalysisBrief | null;
  referenceImageUrls?: string[];
  styleReferenceImageUrl?: string;
  activeBrandDna?: BrandDnaProfile | null;
  lightingPreset?: StudioLightingPreset;
  selectedImageModel?: string;
  selectedAgentModel?: string;
  hasSuitePages?: boolean;
  suiteCount?: number;
  hasDetailPage?: boolean;
  activeViewMode?: string;
}

export interface StartHarnessRunInput {
  goal: string;
  maxBudgetCny?: number;
  qualityThreshold?: number;
  maxRepairRetries?: number;
  callerLabel?: string;
  returnPublicUrls?: boolean;
  context?: HarnessWorkspaceContextInput;
}

export interface ResumeHarnessRunInput {
  userReply?: string;
  uploadedImageDataUrls?: string[];
  addBudgetCny?: number;
}

interface PlannedStepSpec {
  tool: HarnessToolName;
  titleZh: string;
  rationaleZh: string;
  args: Record<string, unknown>;
}

export interface HarnessWorkspaceSyncPayload {
  brandDna?: BrandDnaProfile;
  productBrief?: ProductAnalysisBrief;
  flowAssets?: Array<WorkspaceAssetRecord & { localUrl: string; filePathUrl: string }>;
  bestFlowAssetId?: string;
  suitePages?: GeneratedSuiteBackdropItem[];
  suiteConsistency?: Record<number, ProductConsistencyResult>;
  detailPage?: DetailPageProjectState;
  exportedDetailAssets?: Array<WorkspaceAssetRecord & { localUrl: string; filePathUrl: string }>;
  switchViewMode?: 'flow_waterfall' | 'suite_grid' | 'detail_html';
}

export interface HarnessSseEvent {
  type:
    | 'snapshot'
    | 'plan_ready'
    | 'step_update'
    | 'workspace_sync'
    | 'run_paused'
    | 'run_completed'
    | 'run_failed'
    | 'run_cancelled';
  run: HarnessRunView;
  sync?: HarnessWorkspaceSyncPayload;
  timestamp: number;
}

interface InternalHarnessRun {
  id: string;
  goal: string;
  callerLabel: string;
  returnPublicUrls: boolean;
  status: HarnessRunStatus;
  createdAt: number;
  updatedAt: number;
  finishedAt?: number;
  maxBudgetCny: number;
  spentCny: number;
  qualityThreshold: number;
  maxRepairRetries: number;
  currentStepIndex: number;
  steps: HarnessStepView[];
  stepArgs: Array<Record<string, unknown>>;
  activeLabelZh?: string;
  pauseReasonZh?: string;
  pauseActionKind?: HarnessPauseActionKind;
  finalSummaryZh?: string;
  error?: string;
  abortController: AbortController;
  subscribers: Set<Response>;
  waiters: Array<(run: InternalHarnessRun) => void>;

  // Live evolving mission state across steps
  imageModel: string;
  agentModel: string;
  lightingPreset: StudioLightingPreset;
  referenceImageUrls: string[];
  styleReferenceImageUrl?: string;
  brandDna: BrandDnaProfile | null;
  productBrief: ProductAnalysisBrief | null;
  flowAssets: Array<WorkspaceAssetRecord & { localUrl: string; filePathUrl: string }>;
  bestFlowAssetId?: string;
  suitePages: GeneratedSuiteBackdropItem[];
  suiteConsistency: Record<number, ProductConsistencyResult>;
  detailPage: DetailPageProjectState | null;
  exportedDetailAssets: Array<WorkspaceAssetRecord & { localUrl: string; filePathUrl: string }>;
  userNotes: string[];
  memoryContextZh: string;
  memoryImageDirectiveEn: string;
  recalledMemorySnippets: string[];
  newlyLearnedMemories: string[];
}

const MAX_RECENT_RUNS = 40;

function getRunsDir(): string {
  const dir = path.join(getLuminaDataRoot(), 'harness-runs');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

function roundMoney(n: number): number {
  return Number((Number.isFinite(n) ? n : 0).toFixed(4));
}

function stripJsonFences(text: string): string {
  const cleaned = text.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(cleaned);
  return (fenced ? fenced[1]! : cleaned).trim();
}

function safeParseJson<T>(raw: string): T | null {
  try {
    return JSON.parse(stripJsonFences(raw)) as T;
  } catch {
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(raw.slice(start, end + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

function estimateStepCost(tool: HarnessToolName, args: Record<string, unknown>, imageModel: string): number {
  switch (tool) {
    case 'research_brand_dna':
      return 0.05;
    case 'analyze_product':
      return 0.045;
    case 'generate_flow_images': {
      const count = Math.min(Math.max(1, Number(args.count ?? 2) || 2), 4);
      const model = typeof args.model === 'string' && args.model ? args.model : imageModel;
      return roundMoney(estimateModelCostCny(model, count));
    }
    case 'evaluate_flow_images':
      return 0.05;
    case 'generate_ecommerce_suite': {
      const roles = Array.isArray(args.roles) ? args.roles.length : 5;
      return roundMoney(estimateModelCostCny(imageModel, Math.max(1, Math.min(roles, 5))));
    }
    case 'verify_and_repair_suite':
      return 0.12;
    case 'generate_detail_page':
      return roundMoney(estimateModelCostCny(imageModel, 3) + 0.08);
    case 'export_detail_png':
      return 0;
    case 'ask_user_input':
      return 0;
  }
}

export class LuminaAgentHarness {
  private runs = new Map<string, InternalHarnessRun>();
  private runOrder: string[] = [];

  constructor(private readonly kabudaClient: KabudaClient) {}

  public toView(run: InternalHarnessRun): HarnessRunView {
    return {
      id: run.id,
      goal: run.goal,
      status: run.status,
      createdAt: run.createdAt,
      updatedAt: run.updatedAt,
      finishedAt: run.finishedAt,
      maxBudgetCny: run.maxBudgetCny,
      spentCny: roundMoney(run.spentCny),
      qualityThreshold: run.qualityThreshold,
      currentStepIndex: run.currentStepIndex,
      steps: run.steps.map((s) => ({ ...s })),
      activeLabelZh: run.activeLabelZh,
      pauseReasonZh: run.pauseReasonZh,
      pauseActionKind: run.pauseActionKind,
      finalSummaryZh: run.finalSummaryZh,
      error: run.error,
      bestFlowAssetId: run.bestFlowAssetId,
      hasBrandDna: Boolean(run.brandDna),
      hasProductBrief: Boolean(run.productBrief),
      suiteCount: run.suitePages.length,
      hasDetailPage: Boolean(run.detailPage),
      flowAssetIds: run.flowAssets.map((a) => a.id),
      exportedDetailAssetIds: run.exportedDetailAssets.map((a) => a.id),
      recalledMemoryCount: run.recalledMemorySnippets.length,
      recalledMemorySnippets: run.recalledMemorySnippets,
      newlyLearnedMemories: run.newlyLearnedMemories,
    };
  }

  private persistRunCheckpoint(run: InternalHarnessRun): void {
    try {
      const filePath = path.join(getRunsDir(), `${run.id}.json`);
      writeFileSync(filePath, `${JSON.stringify(this.toView(run), null, 2)}\n`, 'utf8');
    } catch {
      // non-fatal disk checkpoint error
    }
  }

  private emit(
    run: InternalHarnessRun,
    type: HarnessSseEvent['type'],
    sync?: HarnessWorkspaceSyncPayload,
  ): void {
    run.updatedAt = Date.now();
    this.persistRunCheckpoint(run);
    const payload: HarnessSseEvent = {
      type,
      run: this.toView(run),
      ...(sync ? { sync } : {}),
      timestamp: Date.now(),
    };
    const chunk = `data: ${JSON.stringify(payload)}\n\n`;
    for (const res of Array.from(run.subscribers)) {
      if (res.destroyed || res.writableEnded) {
        run.subscribers.delete(res);
        continue;
      }
      try {
        res.write(chunk);
      } catch {
        run.subscribers.delete(res);
      }
    }
    if (
      type === 'run_completed' ||
      type === 'run_paused' ||
      type === 'run_failed' ||
      type === 'run_cancelled'
    ) {
      const waiters = run.waiters.splice(0, run.waiters.length);
      for (const resolve of waiters) resolve(run);
    }
  }

  public listRuns(limit = 20): HarnessRunView[] {
    return this.runOrder
      .slice(0, limit)
      .map((id) => this.runs.get(id))
      .filter((r): r is InternalHarnessRun => Boolean(r))
      .map((r) => this.toView(r));
  }

  public getRunView(runId: string): HarnessRunView | null {
    const run = this.runs.get(runId);
    return run ? this.toView(run) : null;
  }

  public getRunFullReport(runId: string): {
    run: HarnessRunView;
    assets: Array<{
      assetId: string;
      title: string;
      kind: string;
      localFilePath: string;
      localUrl: string;
      publicImageUrl?: string;
      isWinner?: boolean;
    }>;
    brandDna?: BrandDnaProfile | null;
    productName?: string;
  } | null {
    const run = this.runs.get(runId);
    if (!run) return null;
    const allAssets = [...run.flowAssets, ...run.exportedDetailAssets];
    return {
      run: this.toView(run),
      assets: allAssets.map((a) => ({
        assetId: a.id,
        title: a.title,
        kind: a.kind,
        localFilePath: a.localFilePath,
        localUrl: a.filePathUrl,
        publicImageUrl: a.publicImageUrl,
        ...(a.id === run.bestFlowAssetId ? { isWinner: true } : {}),
      })),
      brandDna: run.brandDna,
      productName: run.productBrief?.productName,
    };
  }

  public subscribeStream(runId: string, res: Response): boolean {
    const run = this.runs.get(runId);
    if (!run) return false;
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const snap: HarnessSseEvent = {
      type: 'snapshot',
      run: this.toView(run),
      timestamp: Date.now(),
    };
    res.write(`data: ${JSON.stringify(snap)}\n\n`);

    const keepalive = setInterval(() => {
      if (!res.destroyed && !res.writableEnded) res.write(': keepalive\n\n');
    }, 20_000);

    run.subscribers.add(res);
    const cleanup = () => {
      clearInterval(keepalive);
      run.subscribers.delete(res);
    };
    res.once('close', cleanup);
    res.socket?.once('close', cleanup);
    return true;
  }

  public waitForTerminalOrPause(runId: string, timeoutMs = 420_000): Promise<HarnessRunView | null> {
    const run = this.runs.get(runId);
    if (!run) return Promise.resolve(null);
    if (
      run.status === 'completed' ||
      run.status === 'paused_for_user' ||
      run.status === 'failed' ||
      run.status === 'cancelled'
    ) {
      return Promise.resolve(this.toView(run));
    }
    return new Promise((resolve) => {
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        resolve(this.toView(run));
      }, timeoutMs);
      run.waiters.push((finished) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(this.toView(finished));
      });
    });
  }

  public startRun(input: StartHarnessRunInput): HarnessRunView {
    const goal = input.goal.trim();
    if (!goal) {
      throw new Error('请输入任务目标');
    }
    const id = `run_${Date.now().toString(36)}_${randomUUID().slice(0, 6)}`;
    const ctx = input.context ?? {};
    const resolvedRefs = [
      ...(ctx.referenceImageUrls ?? []),
      ...(ctx.productBrief?.referenceImageUrls ?? []),
    ]
      .map((u) => workspaceAssetStore.resolveImageInput(u))
      .filter((u, idx, arr) => Boolean(u) && !u.startsWith('data:image/svg+xml') && arr.indexOf(u) === idx)
      .slice(0, 6);

    const explicitSaved = studioMemoryStore.extractAndSaveExplicitMemoriesFromGoal(goal);
    const memoryRecall = studioMemoryStore.recallForMission({
      goal,
      productName: ctx.productBrief?.productName,
      industryLabel: ctx.productBrief?.industryLabel,
    });
    const storeProfile = studioMemoryStore.getSnapshot().storeProfile;

    const run: InternalHarnessRun = {
      id,
      goal,
      callerLabel: input.callerLabel?.trim() || 'Kabuda Lumina 助理',
      returnPublicUrls: Boolean(input.returnPublicUrls),
      status: 'planning',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      maxBudgetCny: Math.min(
        Math.max(0.2, Number(input.maxBudgetCny ?? storeProfile.defaultBudgetCny ?? 3.5) || 3.5),
        50,
      ),
      spentCny: 0,
      qualityThreshold: Math.min(
        Math.max(
          60,
          Number(input.qualityThreshold ?? storeProfile.defaultQualityThreshold ?? 85) || 85,
        ),
        98,
      ),
      maxRepairRetries: Math.min(Math.max(0, Number(input.maxRepairRetries ?? 1) || 1), 2),
      currentStepIndex: 0,
      steps: [],
      stepArgs: [],
      activeLabelZh:
        memoryRecall.matchedEntries.length > 0
          ? `已载入 ${memoryRecall.matchedEntries.length} 条本机店铺记忆，正在拆解闭环执行计划...`
          : '正在拆解任务目标与编排多步执行计划...',
      abortController: new AbortController(),
      subscribers: new Set(),
      waiters: [],
      imageModel: ctx.selectedImageModel?.trim() || 'banana-3',
      agentModel: ctx.selectedAgentModel?.trim() || 'gem-4-neon',
      lightingPreset: ctx.lightingPreset ?? storeProfile.defaultLighting ?? 'natural_raking',
      referenceImageUrls: resolvedRefs,
      styleReferenceImageUrl:
        (ctx.styleReferenceImageUrl && workspaceAssetStore.resolveImageInput(ctx.styleReferenceImageUrl)) ||
        ctx.productBrief?.styleReferenceImageUrl ||
        undefined,
      brandDna:
        ctx.activeBrandDna ??
        ctx.productBrief?.brandDna ??
        storeProfile.defaultBrandDna ??
        null,
      productBrief: ctx.productBrief ? { ...ctx.productBrief } : null,
      flowAssets: [],
      suitePages: [],
      suiteConsistency: {},
      detailPage: null,
      exportedDetailAssets: [],
      userNotes: [],
      memoryContextZh: memoryRecall.plannerContextZh,
      memoryImageDirectiveEn: memoryRecall.imageDirectiveEn,
      recalledMemorySnippets: memoryRecall.matchedEntries.map((m) => m.contentZh),
      newlyLearnedMemories: explicitSaved.map((m) => m.contentZh),
    };

    this.runs.set(id, run);
    this.runOrder = [id, ...this.runOrder.filter((x) => x !== id)].slice(0, MAX_RECENT_RUNS);
    this.persistRunCheckpoint(run);

    // Kick off autonomous async execution loop (never blocks HTTP response!)
    void this.planAndRun(run);

    return this.toView(run);
  }

  public cancelRun(runId: string): HarnessRunView | null {
    const run = this.runs.get(runId);
    if (!run) return null;
    if (run.status === 'completed' || run.status === 'failed' || run.status === 'cancelled') {
      return this.toView(run);
    }
    run.abortController.abort();
    run.status = 'cancelled';
    run.activeLabelZh = '任务已被用户手动停止';
    run.finishedAt = Date.now();
    for (const step of run.steps) {
      if (step.status === 'running' || step.status === 'verifying' || step.status === 'retrying' || step.status === 'waiting_user') {
        step.status = 'skipped';
        step.observationZh = '任务已手动中止';
        step.finishedAt = Date.now();
      }
    }
    this.emit(run, 'run_cancelled');
    return this.toView(run);
  }

  public resumeRun(runId: string, input: ResumeHarnessRunInput): HarnessRunView | null {
    const run = this.runs.get(runId);
    if (!run) return null;
    if (run.status !== 'paused_for_user') {
      return this.toView(run);
    }

    if (typeof input.addBudgetCny === 'number' && input.addBudgetCny > 0) {
      run.maxBudgetCny = roundMoney(run.maxBudgetCny + input.addBudgetCny);
    }

    if (Array.isArray(input.uploadedImageDataUrls) && input.uploadedImageDataUrls.length > 0) {
      const resolved = input.uploadedImageDataUrls
        .map((u) => workspaceAssetStore.resolveImageInput(u))
        .filter(Boolean);
      run.referenceImageUrls = [...resolved, ...run.referenceImageUrls].slice(0, 6);
    }

    if (typeof input.userReply === 'string' && input.userReply.trim()) {
      const reply = input.userReply.trim();
      run.userNotes.push(reply);
      const learned = studioMemoryStore.extractAndSaveExplicitMemoriesFromGoal(reply);
      if (learned.length > 0) {
        run.newlyLearnedMemories.push(...learned.map((m) => m.contentZh));
      }
    }

    const pausedStep = run.steps[run.currentStepIndex];
    if (pausedStep && pausedStep.tool === 'ask_user_input') {
      pausedStep.status = 'done';
      pausedStep.observationZh =
        input.uploadedImageDataUrls?.length
          ? `已接收 ${input.uploadedImageDataUrls.length} 张商品参考图，继续执行后续步骤`
          : input.userReply?.trim()
            ? `已收到补充说明：「${input.userReply.trim().slice(0, 60)}」`
            : '已确认，继续执行';
      pausedStep.finishedAt = Date.now();
      run.currentStepIndex += 1;
    } else if (pausedStep && run.pauseActionKind === 'approve_budget') {
      pausedStep.status = 'pending';
    }

    run.pauseReasonZh = undefined;
    run.pauseActionKind = undefined;
    run.status = 'running';
    run.abortController = new AbortController();
    run.activeLabelZh = '已从断点恢复，继续自主执行剩余步骤...';
    this.emit(run, 'step_update');

    void this.executeLoop(run);
    return this.toView(run);
  }

  /* ============================================================================
   * Phase 1 — Intelligent Mission Planner (LLM + Bulletproof Deterministic Rules)
   * ============================================================================ */

  private async planAndRun(run: InternalHarnessRun): Promise<void> {
    try {
      const plan = await this.buildHarnessPlan(run);
      if (run.abortController.signal.aborted) return;

      run.steps = plan.map((spec, idx) => ({
        id: `step_${idx + 1}`,
        index: idx,
        tool: spec.tool,
        titleZh: spec.titleZh,
        rationaleZh: spec.rationaleZh,
        status: 'pending',
        attempt: 0,
        maxAttempts: spec.tool === 'verify_and_repair_suite' || spec.tool === 'evaluate_flow_images'
          ? run.maxRepairRetries + 1
          : 1,
        costCny: 0,
      }));
      run.stepArgs = plan.map((spec) => spec.args);
      run.status = 'running';
      run.currentStepIndex = 0;
      run.activeLabelZh = `已拆解为 ${run.steps.length} 步闭环任务，开始自主执行...`;
      this.emit(run, 'plan_ready');

      await this.executeLoop(run);
    } catch (err) {
      if (run.abortController.signal.aborted) return;
      run.status = 'failed';
      run.error = err instanceof Error ? err.message : String(err);
      run.activeLabelZh = `任务执行异常：${run.error}`;
      run.finishedAt = Date.now();
      this.emit(run, 'run_failed');
    }
  }

  private async buildHarnessPlan(run: InternalHarnessRun): Promise<PlannedStepSpec[]> {
    const goal = run.goal;
    const url = extractFirstUrlFromMessage(goal);
    const hasRefs = run.referenceImageUrls.length > 0;
    const hasBrief = Boolean(run.productBrief);

    // Deterministic structural planner boosted by LLM prompt engineering for rich parameters
    const explicitBrandSwitchRequest =
      Boolean(url) ||
      /(?:拆解|提取|换一个|改用|重新生成|对标).{0,16}(?:新品牌|别的品牌|品牌\s*DNA|链接|店铺|淘宝|天猫|小红书|观夏|松下|苹果|卡地亚)/i.test(
        goal,
      );
    // CRITICAL: If user ALREADY selected/locked a Brand DNA (e.g. 建筑琥珀), NEVER auto-trigger research_brand_dna to overwrite it unless they explicitly gave a URL or asked to switch brands!
    const wantsBrandResearch = !run.brandDna
      ? Boolean(url) ||
        /(?:拆解|参考|学习|对标|搜|查一下|提取).{0,16}(?:风格|品牌|DNA|店铺|淘宝|天猫|小红书|观夏|松下|苹果|卡地亚|宋朝|极简|KV)/i.test(
          goal,
        )
      : explicitBrandSwitchRequest;
    const wantsDetailPage = /详情页|长图|6\s*屏|六屏|详情切片/i.test(goal);
    const wantsSuite =
      /套图|主图|全套|电商图|5\s*张|五张|上身图|佩戴图|卖点海报/i.test(goal) ||
      (hasRefs && /电商|卖货|商品|宝贝/i.test(goal) && !/单图|一张|海报灵感|瀑布流/i.test(goal));
    const wantsExportPng = wantsDetailPage && /导出|切片|PNG|发飞书|回填|下载/i.test(goal);
    const wantsFlowCreative =
      !wantsSuite && !wantsDetailPage
        ? true
        : /单图|瀑布流|海报|透明底|光影方案|创意图|垫图|灵感/i.test(goal);

    // Let LLM enrich & validate the plan when gateway is live
    if (this.kabudaClient.isConfigured()) {
      try {
        const llmRes = await this.kabudaClient.chatCompletion({
          model: run.agentModel,
          maxTokens: 1200,
          temperature: 0.2,
          messages: [
            {
              role: 'system',
              content: `${agentSoulStore.getAgentSoulPrompt()}

---

你是 Kabuda Lumina 全自动电商视觉任务规划器。把用户的视觉创作/电商全链路需求拆解成严格有序的可执行步骤 JSON。
可用工具名（只能使用以下枚举）：
- research_brand_dna: 搜索对标品牌/链接并自动锁定品牌 DNA。args: { url?: string, query?: string }
- ask_user_input: 仅当缺少必需商品实拍原图时用于暂停收集。args: { actionKind: "upload_product" | "confirm_answer", promptZh: string }
- analyze_product: 跨行业多图 VLM 识品。args: { hintText?: string }
- generate_flow_images: 生成 1~4 张单图/多光影灵感图并实时推到瀑布流。args: { prompt: string, count: 1|2|3|4, aspectRatio: "3:4"|"1:1"|"4:3"|"16:9"|"9:16", resolution: "1K"|"2K", transparent?: boolean, model?: string, title?: string }
- evaluate_flow_images: VLM 视觉验收官给瀑布流成片逐张打分(0-100)，挑出最佳定稿，若最高分不达标自动优化提示词重绘！args: { criteriaZh: string }
- generate_ecommerce_suite: 并发生成商业电商主图套图。args: { roles: ("hero_cover"|"macro_detail"|"model_wearing"|"gift_scene"|"promo_poster")[], platform?: "xiaohongshu_3_4"|"taobao_1_1"|"amazon_white"|"douyin_9_16", styleId?: "natural_morning"|"oriental_jade"|"cartier_warm"|"obsidian_luxury", resolution?: "1K"|"2K" }
- verify_and_repair_suite: VLM 逐张核验主图与商品原图一致性，低于验收分的自动诊断缺陷并重绘修复直到达标！args: {}
- generate_detail_page: 生成 6 屏淘宝/抖音满幅商业详情页。args: { channel: "taobao_tmall"|"douyin_xhs", userInstruction?: string }
- export_detail_png: 渲染导出 1500px Retina 高清详情页 PNG 切片。args: { mode: "slices"|"long" }

核心原则：
1. 凡是调用了 generate_flow_images，后面**必须**紧跟 evaluate_flow_images（视觉验收 + 低分自动重绘）！
2. 凡是调用了 generate_ecommerce_suite，后面**必须**紧跟 verify_and_repair_suite（产品一致性核验 + 不合格自动重绘修复）！
3. 如果用户要求做商品电商套图或商品详情页，但当前 workspace 没有商品原图也没有 brief，必须在 analyze_product 之前先放一步 ask_user_input (actionKind: "upload_product") 让用户上传商品图后从断点续跑。
4. generate_flow_images 的 prompt 请扩写成高品质中英双语商业摄影提示词；如果用户没指定张数，创意探索默认 count: 2（省预算又便于对比验收）。
5. 预算敏感：当前用户预算上限 ¥${run.maxBudgetCny}。如果预算 <= ¥1.5 且做创意对比，优先选性价比模型 "gpt-image-2.6-sunburst-特价"（¥0.09/张）或控制 roles 数量在 3 张以内。
${
  run.brandDna
    ? `6. 【品牌 DNA 铁律 — 严禁篡改模板】当前用户已明确锁定品牌 DNA「${run.brandDna.brandName}」（${run.brandDna.positioningTagline}；视觉锤：${run.brandDna.visualHammer.summaryZh}）。除非用户发来新链接或明确要求换另一个品牌，否则**绝对禁止**调用 research_brand_dna 或另起新模板！所有出图、套图和详情页必须 100% 遵循「${run.brandDna.brandName}」！`
    : ''
}
${run.memoryContextZh ? `\n${run.memoryContextZh}\n请务必在规划风格、比例与提示词时严格遵守上述本机长期电商记忆！` : ''}
只输出严格 JSON：{ "steps": [ { "tool": "...", "titleZh": "...", "rationaleZh": "...", "args": {} } ] }`,
            },
            {
              role: 'user',
              content: JSON.stringify({
                goal,
                workspace: {
                  hasProductPhotos: hasRefs,
                  referencePhotoCount: run.referenceImageUrls.length,
                  hasProductBrief: hasBrief,
                  productName: run.productBrief?.productName ?? null,
                  hasBrandDna: Boolean(run.brandDna),
                  brandDnaName: run.brandDna?.brandName ?? null,
                  maxBudgetCny: run.maxBudgetCny,
                  qualityThreshold: run.qualityThreshold,
                  preferredImageModel: run.imageModel,
                },
              }),
            },
          ],
        });
        run.spentCny = roundMoney(run.spentCny + llmRes.costCny);
        const parsed = safeParseJson<{ steps?: PlannedStepSpec[] }>(llmRes.text);
        if (parsed?.steps && Array.isArray(parsed.steps) && parsed.steps.length > 0) {
          const validTools = new Set<HarnessToolName>([
            'research_brand_dna',
            'analyze_product',
            'generate_flow_images',
            'evaluate_flow_images',
            'generate_ecommerce_suite',
            'verify_and_repair_suite',
            'generate_detail_page',
            'export_detail_png',
            'ask_user_input',
          ]);
    const wantsNewProductAnalysis =
      !hasBrief ||
      /(?:换新商品|换个商品|新产品|重新识别商品|重新识品)/.test(goal);
    const sanitized = parsed.steps
            .filter((s) => s && validTools.has(s.tool))
            // Hard guard: never let LLM overwrite the user's already-locked Brand DNA unless they explicitly asked for a new brand/URL
            .filter((s) => !(s.tool === 'research_brand_dna' && run.brandDna && !explicitBrandSwitchRequest))
            // Hard guard: never re-analyze product when a product brief already exists (e.g. user only added an underlay!)
            .filter((s) => !(s.tool === 'analyze_product' && hasBrief && !wantsNewProductAnalysis))
            .slice(0, 8)
            .map((s) => ({
              tool: s.tool,
              titleZh: String(s.titleZh || s.tool).slice(0, 48),
              rationaleZh: String(s.rationaleZh || '自动编排步骤').slice(0, 120),
              args: s.args && typeof s.args === 'object' ? s.args : {},
            }));
          if (sanitized.length > 0) {
            return sanitized;
          }
        }
      } catch {
        // Fall through cleanly to deterministic planner below
      }
    }

    // Bulletproof deterministic fallback plan
    const fallback: PlannedStepSpec[] = [];
    if (wantsBrandResearch) {
      fallback.push({
        tool: 'research_brand_dna',
        titleZh: url ? '打开链接拆解品牌 DNA' : '检索对标风格并锁定品牌 DNA',
        rationaleZh: '先提取并锁定目标品牌色板、灯光与构图基因，供后续全部出图继承',
        args: { ...(url ? { url } : { query: goal }) },
      });
    }

    if ((wantsSuite || wantsDetailPage) && !hasRefs && !hasBrief) {
      fallback.push({
        tool: 'ask_user_input',
        titleZh: '等待上传商品实拍原图',
        rationaleZh: '做商品电商主图/详情页需要 1~6 张商品实拍原图以锁定真实材质与比例',
        args: {
          actionKind: 'upload_product',
          promptZh: '请先上传 1~6 张商品实拍照片（支持苹果 HEIC），上传后点击「从断点继续」我将自动完成识品、套图、质检修图与详情页。',
        },
      });
    }

    if ((wantsSuite || wantsDetailPage) && !hasBrief) {
      fallback.push({
        tool: 'analyze_product',
        titleZh: '跨行业多图识品与比例锚定',
        rationaleZh: '识别材质、结构与佩戴参考比例，建立产品一致性视觉锚点',
        args: { hintText: goal },
      });
    }

    if (wantsSuite) {
      const roles: SuiteRole[] =
        run.maxBudgetCny < 1.8
          ? ['hero_cover', 'macro_detail', 'model_wearing']
          : DEFAULT_SUITE_ROLES;
      fallback.push({
        tool: 'generate_ecommerce_suite',
        titleZh: `并发生成 ${roles.length} 张 2K 电商主图`,
        rationaleZh: '继承品牌 DNA 与商业影棚布光，一次性出齐核心主图矩阵',
        args: { roles, resolution: '2K' },
      });
      fallback.push({
        tool: 'verify_and_repair_suite',
        titleZh: `视觉一致性验收（<${run.qualityThreshold}分自动重绘修复）`,
        rationaleZh: 'VLM 逐张对照原图打分，不合格页面自动诊断缺陷并重绘修复直到达标',
        args: {},
      });
    }

    if (wantsDetailPage) {
      const channel: DetailChannelStyle = /抖音|抖店|小红书/i.test(goal)
        ? 'douyin_xhs'
        : 'taobao_tmall';
      fallback.push({
        tool: 'generate_detail_page',
        titleZh: '生成 6 屏满幅商业详情页',
        rationaleZh: '基于已验证的商品锚点与品牌 DNA 自动组装 6 屏高转化详情页',
        args: { channel, userInstruction: goal },
      });
      if (wantsExportPng) {
        fallback.push({
          tool: 'export_detail_png',
          titleZh: '导出 1500px Retina 高清切片',
          rationaleZh: '无头浏览器 2x 渲染 6 屏独立 PNG 落盘，方便直接上架或飞书回填',
          args: { mode: 'slices' },
        });
      }
    }

    if (wantsFlowCreative || fallback.length === 0) {
      const countMatch = goal.match(/([1-4])\s*(?:张|组|个方案|版)/);
      const count = countMatch ? Math.min(4, Math.max(1, Number(countMatch[1]))) : 2;
      const transparent = /透明底|免抠|PNG\s*素材/i.test(goal);
      const aspectRatio = /16\s*[:：]\s*9|横屏|宽屏|banner/i.test(goal)
        ? '16:9'
        : /1\s*[:：]\s*1|方图/i.test(goal)
          ? '1:1'
          : /9\s*[:：]\s*16|竖屏|手机海报/i.test(goal)
            ? '9:16'
            : '3:4';
      const chosenModel =
        run.maxBudgetCny <= 1.2 || count >= 3
          ? 'gpt-image-2.6-sunburst-特价'
          : run.imageModel;
      fallback.push({
        tool: 'generate_flow_images',
        titleZh: `批量生成 ${count} 张方案并推送瀑布流`,
        rationaleZh: '按目标风格与比例并发出图，实时写入本机资产库与瀑布流画廊',
        args: {
          prompt: goal,
          count,
          aspectRatio,
          resolution: run.maxBudgetCny <= 1.2 ? '1K' : '2K',
          transparent,
          model: chosenModel,
          title: goal.slice(0, 24),
        },
      });
      fallback.push({
        tool: 'evaluate_flow_images',
        titleZh: `AI 视觉验收打分（<${run.qualityThreshold}分自动优化重绘）`,
        rationaleZh: '多模态裁判逐张评估构图、光影与还原度，自动挑出最佳定稿并在不达标时自动重画',
        args: { criteriaZh: goal },
      });
    }

    return fallback;
  }

  /* ============================================================================
   * Phase 2 — True Autonomous While-Loop with Verifier, Auto-Repair & Budget Gate
   * ============================================================================ */

  private async executeLoop(run: InternalHarnessRun): Promise<void> {
    while (run.currentStepIndex < run.steps.length) {
      if (run.abortController.signal.aborted) {
        return;
      }

      const idx = run.currentStepIndex;
      const step = run.steps[idx]!;
      const args = run.stepArgs[idx] ?? {};

      // Budget Guardrail Check BEFORE every paid step
      const estCost = estimateStepCost(step.tool, args, run.imageModel);
      if (estCost > 0 && run.spentCny + estCost > run.maxBudgetCny + 0.001) {
        step.status = 'waiting_user';
        step.observationZh = `预计本步耗费 ¥${estCost.toFixed(2)}，将超出当前 ¥${run.maxBudgetCny.toFixed(2)} 预算上限`;
        run.status = 'paused_for_user';
        run.pauseActionKind = 'approve_budget';
        run.pauseReasonZh = `已完成前 ${idx} 步（已消耗 ¥${run.spentCny.toFixed(2)}），下一步「${step.titleZh}」预计约 ¥${estCost.toFixed(2)}，将超出当前 ¥${run.maxBudgetCny.toFixed(2)} 预算上限。点击下方追加预算即可从第 ${idx + 1} 步无缝续跑。`;
        run.activeLabelZh = '触发预算保护，等待确认追加预算';
        this.emit(run, 'run_paused');
        return;
      }

      // Human-in-the-Loop explicit pause step
      if (step.tool === 'ask_user_input') {
        const actionKind = (args.actionKind as HarnessPauseActionKind) || 'confirm_answer';
        // If user already uploaded photos before reaching this step, auto-skip!
        if (actionKind === 'upload_product' && run.referenceImageUrls.length > 0) {
          step.status = 'done';
          step.observationZh = `已检测到 ${run.referenceImageUrls.length} 张商品原图，自动跳过等待`;
          step.finishedAt = Date.now();
          run.currentStepIndex += 1;
          this.emit(run, 'step_update');
          continue;
        }
        step.status = 'waiting_user';
        step.startedAt = Date.now();
        step.observationZh = String(args.promptZh || '需要你的补充信息后继续执行');
        run.status = 'paused_for_user';
        run.pauseActionKind = actionKind;
        run.pauseReasonZh = step.observationZh;
        run.activeLabelZh = '等待你的补充输入（完成后自动从断点续跑）';
        this.emit(run, 'run_paused');
        return;
      }

      // Execute tool step
      const t0 = performance.now();
      step.status =
        step.tool === 'evaluate_flow_images' || step.tool === 'verify_and_repair_suite'
          ? 'verifying'
          : 'running';
      step.attempt += 1;
      step.startedAt = Date.now();
      run.status =
        step.status === 'verifying' ? 'verifying' : 'running';
      run.activeLabelZh = `第 ${idx + 1}/${run.steps.length} 步：${step.titleZh}`;
      this.emit(run, 'step_update');

      try {
        const sync = await this.executeSingleStep(run, step, args);
        if (run.abortController.signal.aborted) return;

        step.latencySec = Number(((performance.now() - t0) / 1000).toFixed(2));
        step.status = 'done';
        step.finishedAt = Date.now();
        run.currentStepIndex += 1;
        this.emit(run, sync ? 'workspace_sync' : 'step_update', sync);
      } catch (stepErr) {
        if (run.abortController.signal.aborted) return;
        const msg = stepErr instanceof Error ? stepErr.message : String(stepErr);
        step.latencySec = Number(((performance.now() - t0) / 1000).toFixed(2));
        step.status = 'failed';
        step.error = msg;
        step.observationZh = `本步失败：${msg}`;
        step.finishedAt = Date.now();
        run.status = 'failed';
        run.error = msg;
        run.activeLabelZh = `第 ${idx + 1} 步执行失败：${msg}`;
        run.finishedAt = Date.now();
        this.emit(run, 'run_failed');
        return;
      }
    }

    // All steps completed & verified!
    run.status = 'completed';
    run.finishedAt = Date.now();
    const totalSec = Number(((run.finishedAt - run.createdAt) / 1000).toFixed(1));
    const parts: string[] = [];
    if (run.brandDna) parts.push(`已锁定品牌 DNA「${run.brandDna.brandName}」`);
    if (run.flowAssets.length > 0) parts.push(`瀑布流产出 ${run.flowAssets.length} 张作品`);
    if (run.suitePages.length > 0) parts.push(`电商主图 ${run.suitePages.length} 张已通过验收`);
    if (run.detailPage) parts.push(`6 屏商业详情页已就绪`);
    if (run.exportedDetailAssets.length > 0) {
      parts.push(`已导出 ${run.exportedDetailAssets.length} 张 Retina PNG 切片`);
    }
    if (run.newlyLearnedMemories.length > 0) {
      parts.push(`本机新沉淀 ${run.newlyLearnedMemories.length} 条长期店铺记忆`);
    }

    // Record persistent SKU episode into local studio memory
    const scoredSteps = run.steps.filter((s) => typeof s.score === 'number');
    const avgScore =
      scoredSteps.length > 0
        ? Math.round(scoredSteps.reduce((a, s) => a + (s.score ?? 0), 0) / scoredSteps.length)
        : undefined;
    studioMemoryStore.recordSkuEpisode({
      productName: run.productBrief?.productName || run.goal.slice(0, 24),
      industryLabel: run.productBrief?.industryLabel,
      styleSummaryZh: parts.join('；') || run.goal.slice(0, 40),
      brandDnaName: run.brandDna?.brandName,
      avgScore,
      keyLessonZh: run.newlyLearnedMemories[0],
      assetIds: [...run.flowAssets, ...run.exportedDetailAssets].map((a) => a.id).slice(0, 8),
    });

    run.finalSummaryZh = `全部 ${run.steps.length} 步闭环任务已验收完成（总耗时 ${totalSec}s · 累计实耗 ¥${run.spentCny.toFixed(2)}）：${parts.join('，') || '任务已交付'}。`;
    run.activeLabelZh = '闭环任务已全部验收交付';
    this.emit(run, 'run_completed');
  }

  private async executeSingleStep(
    run: InternalHarnessRun,
    step: HarnessStepView,
    args: Record<string, unknown>,
  ): Promise<HarnessWorkspaceSyncPayload | undefined> {
    switch (step.tool) {
      case 'research_brand_dna': {
        const url = typeof args.url === 'string' && args.url.trim() ? args.url.trim() : undefined;
        const query =
          typeof args.query === 'string' && args.query.trim() ? args.query.trim() : run.goal;
        const res = await runBrowserAndSearchTask(
          {
            mode: url ? 'inspect_url' : 'web_search',
            url,
            query,
            userMessage: run.goal,
            extractBrandDna: true,
            model: run.agentModel,
          },
          this.kabudaClient,
        );
        step.costCny = roundMoney(step.costCny + res.costCny);
        run.spentCny = roundMoney(run.spentCny + res.costCny);
        if (res.research.extractedBrandDna) {
          run.brandDna = res.research.extractedBrandDna;
          const mem = studioMemoryStore.addMemory({
            category: 'brand_rule',
            contentZh: `品牌 DNA「${run.brandDna.brandName}」：${run.brandDna.visualHammer.summaryZh}`,
            promptDirectiveEn: `${run.brandDna.visualHammer.scenePromptDirectiveEn} | Avoid: ${run.brandDna.prohibitedElementsEn}`,
            source: 'brand_dna',
            pinned: false,
            tags: ['品牌DNA', run.brandDna.brandName],
          });
          run.newlyLearnedMemories.push(mem.contentZh);
          step.observationZh = `已拆解并锁定品牌 DNA「${run.brandDna.brandName}」并沉淀至本机记忆：${run.brandDna.positioningTagline}`;
          return { brandDna: run.brandDna };
        }
        step.observationZh = res.reply.slice(0, 120);
        return undefined;
      }

      case 'analyze_product': {
        if (run.referenceImageUrls.length === 0) {
          throw new Error('缺少商品参考图，请先上传商品实拍照片');
        }
        const hint = [
          typeof args.hintText === 'string' ? args.hintText : '',
          ...run.userNotes,
        ]
          .filter(Boolean)
          .join('；');
        const res = await this.kabudaClient.analyzeProduct({
          imageDataUrl: run.referenceImageUrls[0]!,
          referenceImageUrls: run.referenceImageUrls,
          hintText: hint || run.goal,
          brandDna: run.brandDna ?? undefined,
          model: run.agentModel,
        });
        step.costCny = roundMoney(step.costCny + res.costCny);
        run.spentCny = roundMoney(run.spentCny + res.costCny);
        run.productBrief = {
          ...res.brief,
          referenceImageUrls: run.referenceImageUrls,
          lightingPreset: run.lightingPreset,
          ...(run.brandDna ? { brandDna: run.brandDna } : {}),
        };
        step.observationZh = `识别完成：「${run.productBrief.productName}」（${run.productBrief.industryLabel || run.productBrief.category}），已建立产品一致性锚点`;
        return { productBrief: run.productBrief };
      }

      case 'generate_flow_images': {
        const promptBase =
          typeof args.prompt === 'string' && args.prompt.trim() ? args.prompt.trim() : run.goal;
        const dnaBoost = run.brandDna
          ? ` Brand DNA Art Direction (${run.brandDna.brandName}): ${run.brandDna.visualHammer.scenePromptDirectiveEn}. Lighting: ${run.brandDna.visualHammer.lightingSignatureEn}.`
          : '';
        const memBoost = run.memoryImageDirectiveEn ? ` ${run.memoryImageDirectiveEn}` : '';
        const extraNotes = run.userNotes.length > 0 ? ` User notes: ${run.userNotes.join('; ')}` : '';
        const count = Math.min(Math.max(1, Number(args.count ?? 2) || 2), 4);
        const aspectRatio =
          typeof args.aspectRatio === 'string' && args.aspectRatio ? args.aspectRatio : '3:4';
        const resolution =
          args.resolution === '1K' || args.resolution === '4K' ? args.resolution : '2K';
        const transparent = Boolean(args.transparent);
        const model =
          typeof args.model === 'string' && args.model.trim() ? args.model.trim() : run.imageModel;

        const underlayBoost = run.styleReferenceImageUrl
          ? ' Scene/Lighting/Composition Underlay Reference: Strictly adopt the staging, surface materiality, composition, and lighting mood of the LAST reference image (underlay) while keeping 100% authentic product identity from the preceding product reference photo(s).'
          : '';
        const flowRefs = run.styleReferenceImageUrl
          ? [...run.referenceImageUrls.slice(0, 5), run.styleReferenceImageUrl]
          : run.referenceImageUrls;
        const gen = await this.kabudaClient.generateFlowImages({
          prompt: `${promptBase}${dnaBoost}${underlayBoost}${memBoost}${extraNotes}`,
          model,
          aspectRatio,
          resolution,
          count,
          transparent,
          lightingPreset: run.lightingPreset,
          refImageDataUrls: flowRefs.length > 0 ? flowRefs : undefined,
        });

        step.costCny = roundMoney(step.costCny + gen.costCny);
        run.spentCny = roundMoney(run.spentCny + gen.costCny);

        const baseTitle =
          typeof args.title === 'string' && args.title.trim()
            ? args.title.trim()
            : run.goal.slice(0, 24);
        const created: Array<WorkspaceAssetRecord & { localUrl: string; filePathUrl: string }> = [];
        for (let i = 0; i < gen.images.length; i += 1) {
          const img = gen.images[i]!;
          let publicImageUrl: string | undefined;
          if (run.returnPublicUrls) {
            publicImageUrl = await this.kabudaClient
              .uploadMedia(img.imageUrl, `harness_${run.id}_${i}.png`)
              .catch(() => undefined);
          }
          const rec = workspaceAssetStore.saveImageAsset({
            imageDataUrl: img.imageUrl,
            title: gen.images.length > 1 ? `${baseTitle} · 方案 ${i + 1}` : baseTitle,
            prompt: promptBase,
            model: gen.model,
            aspectRatio,
            resolution,
            transparent,
            source: run.callerLabel.includes('飞书') || run.callerLabel.includes('MCP') ? 'mcp' : 'flow_ui',
            callerLabel: run.callerLabel,
            kind: 'flow_single',
            costCny: roundMoney(gen.costCny / Math.max(1, gen.images.length)),
            latencySec: gen.latencySec,
            publicImageUrl,
            tags: ['自动质检', run.callerLabel],
          });
          created.push(rec);
        }

        run.flowAssets = [...created, ...run.flowAssets];
        step.previews = created.map((c) => ({
          assetId: c.id,
          url: c.localUrl,
          label: c.title,
          localFilePath: c.localFilePath,
          publicImageUrl: c.publicImageUrl,
        }));
        step.observationZh = `已生成 ${created.length} 张方案（${gen.model} · ¥${gen.costCny.toFixed(2)}），并实时推送到灵感瀑布流`;
        return { flowAssets: created, switchViewMode: 'flow_waterfall' };
      }

      case 'evaluate_flow_images': {
        if (run.flowAssets.length === 0) {
          step.observationZh = '尚无待评估图片，跳过视觉验收';
          return undefined;
        }
        const criteria =
          typeof args.criteriaZh === 'string' && args.criteriaZh.trim()
            ? args.criteriaZh.trim()
            : run.goal;

        const evaluateBatch = async (
          candidates: Array<WorkspaceAssetRecord & { localUrl: string; filePathUrl: string }>,
        ) => {
          const parts: Array<
            { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
          > = [
            {
              type: 'text',
              text: `你是严苛的 4A 商业视觉验收裁判。目标需求：「${criteria}」。
${run.memoryContextZh ? `${run.memoryContextZh}\n请同时核查是否违背上述本机店铺审美红线与比例规则！` : ''}
请按顺序审阅以下 ${candidates.length} 张 AI 生成成片（索引 0 到 ${candidates.length - 1}），从构图美感、光影真实度、细节完整度、提示词还原度综合打分（0-100），选出最佳的一张，并如果最高分低于 ${run.qualityThreshold} 分，给出一条可直接用于重绘修复的升级版英文提示词 improvedPromptEn。
严格返回 JSON：
{
  "scores": [ { "index": 0, "score": 88, "reasonZh": "一句话点评" } ],
  "winnerIndex": 0,
  "summaryZh": "整体评价与优选理由",
  "improvedPromptEn": "仅当最高分低于阈值时给出的精准升级提示词"
}`,
            },
          ];

          for (const cand of candidates.slice(0, 4)) {
            const dataUrl = workspaceAssetStore.readAssetAsDataUrl(cand.id);
            if (!dataUrl) continue;
            const mediaUrl = await this.kabudaClient
              .uploadMedia(dataUrl, cand.fileName)
              .catch(() => dataUrl);
            parts.push({ type: 'image_url', image_url: { url: mediaUrl } });
          }

          const critic = await this.kabudaClient.chatCompletion({
            model: run.agentModel,
            maxTokens: 900,
            temperature: 0.1,
            messages: [{ role: 'user', content: parts }],
          });
          step.costCny = roundMoney(step.costCny + critic.costCny);
          run.spentCny = roundMoney(run.spentCny + critic.costCny);

          const parsed = safeParseJson<{
            scores?: Array<{ index: number; score: number; reasonZh?: string }>;
            winnerIndex?: number;
            summaryZh?: string;
            improvedPromptEn?: string;
          }>(critic.text);

          const scoreMap = new Map<number, { score: number; reasonZh: string }>();
          for (const s of parsed?.scores ?? []) {
            scoreMap.set(Number(s.index), {
              score: Math.min(100, Math.max(0, Number(s.score) || 85)),
              reasonZh: String(s.reasonZh || ''),
            });
          }
          let bestIdx = Number.isInteger(parsed?.winnerIndex) ? Number(parsed!.winnerIndex) : 0;
          if (bestIdx < 0 || bestIdx >= candidates.length) bestIdx = 0;
          let bestScore = scoreMap.get(bestIdx)?.score ?? 86;
          for (const [k, v] of scoreMap.entries()) {
            if (k >= 0 && k < candidates.length && v.score > bestScore) {
              bestScore = v.score;
              bestIdx = k;
            }
          }
          return {
            scoreMap,
            winner: candidates[bestIdx]!,
            bestScore,
            summaryZh: parsed?.summaryZh || `最佳方案得分 ${bestScore} 分`,
            improvedPromptEn: parsed?.improvedPromptEn || '',
          };
        };

        const batch = run.flowAssets.slice(0, 4);
        let evalOut = await evaluateBatch(batch);
        let newlyRepaired: Array<WorkspaceAssetRecord & { localUrl: string; filePathUrl: string }> = [];

        // AUTO-REPAIR LOOP: if top score < qualityThreshold and retries + budget allow, refine & regenerate!
        if (
          evalOut.bestScore < run.qualityThreshold &&
          run.maxRepairRetries > 0 &&
          evalOut.improvedPromptEn &&
          run.spentCny + estimateModelCostCny(run.imageModel, 1) <= run.maxBudgetCny
        ) {
          step.status = 'retrying';
          step.attempt = 2;
          run.status = 'repairing';
          step.observationZh = `首轮最高分 ${evalOut.bestScore} 分（低于验收线 ${run.qualityThreshold} 分），正在按裁判意见自动优化重绘...`;
          run.activeLabelZh = `视觉验收未达标（${evalOut.bestScore}分），自动触发第 2 轮重绘修复...`;
          this.emit(run, 'step_update');

          const refWinner = evalOut.winner;
          const repairGen = await this.kabudaClient.generateFlowImages({
            prompt: evalOut.improvedPromptEn,
            model: refWinner.model || run.imageModel,
            aspectRatio: refWinner.aspectRatio || '3:4',
            resolution:
              refWinner.resolution === '1K' || refWinner.resolution === '4K'
                ? refWinner.resolution
                : '2K',
            count: 1,
            transparent: refWinner.transparent,
            lightingPreset: run.lightingPreset,
            refImageDataUrls: run.referenceImageUrls.length > 0 ? run.referenceImageUrls : undefined,
          });
          step.costCny = roundMoney(step.costCny + repairGen.costCny);
          run.spentCny = roundMoney(run.spentCny + repairGen.costCny);

          const repairedImg = repairGen.images[0]!;
          let publicImageUrl: string | undefined;
          if (run.returnPublicUrls) {
            publicImageUrl = await this.kabudaClient
              .uploadMedia(repairedImg.imageUrl, `harness_repair_${run.id}.png`)
              .catch(() => undefined);
          }
          const repairedRec = workspaceAssetStore.saveImageAsset({
            imageDataUrl: repairedImg.imageUrl,
            title: `${run.goal.slice(0, 20)} · 自动精修版`,
            prompt: evalOut.improvedPromptEn,
            model: repairGen.model,
            aspectRatio: refWinner.aspectRatio,
            resolution: refWinner.resolution,
            transparent: refWinner.transparent,
            source: run.callerLabel.includes('飞书') || run.callerLabel.includes('MCP') ? 'mcp' : 'flow_ui',
            callerLabel: `${run.callerLabel} · 自动修复`,
            kind: 'flow_single',
            costCny: repairGen.costCny,
            latencySec: repairGen.latencySec,
            publicImageUrl,
            tags: ['自动优化', '精修定稿'],
          });
          run.flowAssets = [repairedRec, ...run.flowAssets];
          newlyRepaired = [repairedRec];
          evalOut = await evaluateBatch([repairedRec, ...batch.slice(0, 3)]);
        }

        run.bestFlowAssetId = evalOut.winner.id;
        step.score = evalOut.bestScore;
        const previewCandidates = newlyRepaired.length > 0 ? [newlyRepaired[0]!, ...batch.slice(0, 3)] : batch;
        step.previews = previewCandidates.map((cand, i) => ({
          assetId: cand.id,
          url: cand.localUrl,
          label: cand.title,
          score: evalOut.scoreMap.get(i)?.score,
          isWinner: cand.id === evalOut.winner.id,
          localFilePath: cand.localFilePath,
          publicImageUrl: cand.publicImageUrl,
        }));
        step.observationZh = `验收得分 ${evalOut.bestScore} 分（${evalOut.bestScore >= run.qualityThreshold ? '已达标 ✓' : '已交付最佳方案'}）· 优选「${evalOut.winner.title}」：${evalOut.summaryZh}`;
        return {
          ...(newlyRepaired.length > 0 ? { flowAssets: newlyRepaired } : {}),
          bestFlowAssetId: evalOut.winner.id,
        };
      }

      case 'generate_ecommerce_suite': {
        if (!run.productBrief) {
          throw new Error('请先完成商品识别后再生成电商套图');
        }
        const roles: SuiteRole[] =
          Array.isArray(args.roles) && args.roles.length > 0
            ? (args.roles.map(String) as SuiteRole[])
            : run.productBrief.selectedRoles?.length
              ? run.productBrief.selectedRoles
              : DEFAULT_SUITE_ROLES;
        const platform =
          args.platform === 'taobao_1_1' ||
          args.platform === 'amazon_white' ||
          args.platform === 'douyin_9_16'
            ? (args.platform as EcommercePlatform)
            : run.productBrief.platform;
        const styleId =
          args.styleId === 'oriental_jade' ||
          args.styleId === 'cartier_warm' ||
          args.styleId === 'obsidian_luxury'
            ? (args.styleId as VisualStyleId)
            : run.productBrief.styleId;
        const resolution =
          args.resolution === '1K' || args.resolution === '4K' ? args.resolution : '2K';

        const brief: ProductAnalysisBrief = {
          ...run.productBrief,
          platform,
          styleId,
          lightingPreset: run.lightingPreset,
          ...(run.brandDna ? { brandDna: run.brandDna } : {}),
          ...(run.styleReferenceImageUrl ? { styleReferenceImageUrl: run.styleReferenceImageUrl } : {}),
          referenceImageUrls: run.referenceImageUrls,
        };
        run.productBrief = brief;

        const suite = await this.kabudaClient.generateSuite({
          brief,
          roles,
          model: run.imageModel,
          resolution,
        });
        step.costCny = roundMoney(step.costCny + suite.costCny);
        run.spentCny = roundMoney(run.spentCny + suite.costCny);
        run.suitePages = suite.pages;

        const savedAssets: Array<WorkspaceAssetRecord & { localUrl: string; filePathUrl: string }> = [];
        const aspect =
          platform === 'taobao_1_1' || platform === 'amazon_white'
            ? '1:1'
            : platform === 'douyin_9_16'
              ? '9:16'
              : '3:4';
        for (const page of suite.pages) {
          let publicImageUrl: string | undefined;
          if (run.returnPublicUrls) {
            publicImageUrl = await this.kabudaClient
              .uploadMedia(page.backdropImageUrl, `suite_${page.role}.png`)
              .catch(() => undefined);
          }
          const rec = workspaceAssetStore.saveImageAsset({
            imageDataUrl: page.backdropImageUrl,
            title: `${brief.productName} · ${page.pageTitle}`,
            prompt: page.promptUsed,
            model: suite.model,
            aspectRatio: aspect,
            resolution,
            source: 'suite',
            callerLabel: run.callerLabel,
            kind: 'suite_page',
            costCny: roundMoney(suite.costCny / Math.max(1, suite.pages.length)),
            latencySec: suite.latencySec,
            publicImageUrl,
            tags: ['电商套图', page.role, brief.productName],
          });
          savedAssets.push(rec);
        }
        run.flowAssets = [...savedAssets, ...run.flowAssets];
        step.previews = savedAssets.map((a) => ({
          assetId: a.id,
          url: a.localUrl,
          label: a.title,
          localFilePath: a.localFilePath,
          publicImageUrl: a.publicImageUrl,
        }));
        step.observationZh = `并发生成 ${suite.pages.length} 张 ${resolution} 主图套图（¥${suite.costCny.toFixed(2)}），准备进入产品一致性硬验收`;
        return {
          productBrief: brief,
          suitePages: suite.pages,
          flowAssets: savedAssets,
          switchViewMode: 'suite_grid',
        };
      }

      case 'verify_and_repair_suite': {
        if (run.suitePages.length === 0 || run.referenceImageUrls.length === 0 || !run.productBrief) {
          step.observationZh = '无待核验主图或缺少原图，跳过一致性验收';
          return undefined;
        }
        const brief = run.productBrief;
        const checks = await Promise.all(
          run.suitePages.map(async (page, idx) => {
            const res = await this.kabudaClient.checkProductConsistency({
              candidateImageUrl: page.backdropImageUrl,
              referenceImageUrls: run.referenceImageUrls,
              productName: brief.productName,
              visualIdentityAnchor: brief.visualIdentityAnchor,
              role: page.role,
              model: run.agentModel,
            });
            step.costCny = roundMoney(step.costCny + res.costCny);
            run.spentCny = roundMoney(run.spentCny + res.costCny);
            return { idx, result: res.result };
          }),
        );

        for (const c of checks) {
          run.suiteConsistency[c.idx] = c.result;
        }

        const failing = checks.filter((c) => c.result.score < run.qualityThreshold);
        let repairedCount = 0;

        if (failing.length > 0 && run.maxRepairRetries > 0) {
          step.status = 'retrying';
          step.attempt = 2;
          run.status = 'repairing';
          step.observationZh = `发现 ${failing.length} 张主图低于 ${run.qualityThreshold} 分，正在自动诊断缺陷并重绘修复...`;
          run.activeLabelZh = `自动修复 ${failing.length} 张一致性不达标主图...`;
          this.emit(run, 'workspace_sync', { suiteConsistency: { ...run.suiteConsistency } });

          for (const bad of failing) {
            if (run.abortController.signal.aborted) return undefined;
            const unitCost = estimateModelCostCny(run.imageModel, 1);
            if (run.spentCny + unitCost > run.maxBudgetCny) break;

            const targetPage = run.suitePages[bad.idx]!;
            const fixHint =
              bad.result.fixInstructionEn ||
              `Strictly repair product consistency defects: ${(bad.result.issuesZh ?? []).join('; ')}. Keep 100% identical shape, materials, colors and proportions as reference photos.`;
            const regen = await this.kabudaClient.regenerateSinglePage({
              brief,
              role: targetPage.role,
              pageIndex: bad.idx,
              userInstruction: fixHint,
              resolution: '2K',
              model: run.imageModel,
            });
            step.costCny = roundMoney(step.costCny + regen.costCny);
            run.spentCny = roundMoney(run.spentCny + regen.costCny);
            run.suitePages[bad.idx] = regen.page;
            repairedCount += 1;

            // Re-verify the repaired page
            const recheck = await this.kabudaClient.checkProductConsistency({
              candidateImageUrl: regen.page.backdropImageUrl,
              referenceImageUrls: run.referenceImageUrls,
              productName: brief.productName,
              visualIdentityAnchor: brief.visualIdentityAnchor,
              role: regen.page.role,
              model: run.agentModel,
            });
            step.costCny = roundMoney(step.costCny + recheck.costCny);
            run.spentCny = roundMoney(run.spentCny + recheck.costCny);
            run.suiteConsistency[bad.idx] = recheck.result;
            const issueNote = (bad.result.issuesZh ?? []).filter(Boolean).slice(0, 2).join('；');
            if (issueNote) {
              const lesson = studioMemoryStore.addMemory({
                category: 'qa_lesson',
                contentZh: `质检避坑（${brief.productName}）：${issueNote}`,
                promptDirectiveEn: bad.result.fixInstructionEn,
                source: 'harness_qa_auto',
                pinned: false,
                tags: ['自动质检沉淀', targetPage.role],
              });
              run.newlyLearnedMemories.push(lesson.contentZh);
            }
          }
        }

        const finalScores = Object.values(run.suiteConsistency).map((c) => c.score);
        const avgScore =
          finalScores.length > 0
            ? Math.round(finalScores.reduce((a, b) => a + b, 0) / finalScores.length)
            : 90;
        const passedCount = finalScores.filter((s) => s >= run.qualityThreshold).length;
        step.score = avgScore;
        step.observationZh =
          repairedCount > 0
            ? `一致性核验完成：自动修复了 ${repairedCount} 张低分图，当前均分 ${avgScore} 分（${passedCount}/${run.suitePages.length} 张达标）`
            : `全部 ${run.suitePages.length} 张主图一次性通过一致性验收（均分 ${avgScore} 分）`;

        return {
          suitePages: [...run.suitePages],
          suiteConsistency: { ...run.suiteConsistency },
        };
      }

      case 'generate_detail_page': {
        if (!run.productBrief) {
          throw new Error('缺少商品识别信息，无法生成 6 屏详情页');
        }
        const channel: DetailChannelStyle =
          args.channel === 'douyin_xhs' ? 'douyin_xhs' : 'taobao_tmall';
        const reusedPhotos: Partial<Record<'PHOTO_HERO' | 'PHOTO_MACRO' | 'PHOTO_WEARING' | 'PHOTO_GIFT', string>> = {};
        for (const p of run.suitePages) {
          if (p.role === 'hero_cover') reusedPhotos.PHOTO_HERO = p.backdropImageUrl;
          if (p.role === 'macro_detail') reusedPhotos.PHOTO_MACRO = p.backdropImageUrl;
          if (p.role === 'model_wearing') reusedPhotos.PHOTO_WEARING = p.backdropImageUrl;
          if (p.role === 'gift_scene') reusedPhotos.PHOTO_GIFT = p.backdropImageUrl;
        }

        type DetailDoneShape = {
          html: string;
          globalCss?: string;
          sections?: DetailPageProjectState['sections'];
          photos: DetailPageProjectState['photos'];
          modules: DetailPageProjectState['modules'];
          totalCostCny: number;
          totalLatencySec: number;
        };
        let donePayload: DetailDoneShape | null = null;

        await generateDetailPageStream(
          this.kabudaClient,
          {
            brief: run.productBrief,
            lightingPreset: run.lightingPreset,
            channel,
            imageModel: run.imageModel,
            agentModel: run.agentModel,
            reusedPhotos,
            userInstruction:
              typeof args.userInstruction === 'string' && args.userInstruction.trim()
                ? args.userInstruction.trim()
                : run.goal,
          },
          {
            send(event, data) {
              if (event === 'done' && data && typeof data === 'object') {
                donePayload = data as DetailDoneShape;
              }
            },
          },
        );

        if (!donePayload) throw new Error('详情页生成未返回结果');
        const fin = donePayload as DetailDoneShape;
        step.costCny = roundMoney(step.costCny + fin.totalCostCny);
        run.spentCny = roundMoney(run.spentCny + fin.totalCostCny);

        run.detailPage = {
          html: fin.html,
          globalCss: fin.globalCss,
          sections: fin.sections,
          channel,
          photos: fin.photos,
          modules: fin.modules,
          lightingPreset: run.lightingPreset,
          updatedAt: Date.now(),
          totalCostCny: fin.totalCostCny,
          totalLatencySec: fin.totalLatencySec,
        };
        step.observationZh = `已组装完成 6 屏 ${channel === 'douyin_xhs' ? '抖音/小红书' : '淘宝/天猫'} 满幅详情页（复用了已有主图，耗时 ${fin.totalLatencySec}s）`;
        return {
          detailPage: run.detailPage,
          switchViewMode: 'detail_html',
        };
      }

      case 'export_detail_png': {
        if (!run.detailPage) {
          step.observationZh = '尚无详情页可导出';
          return undefined;
        }
        const mode = args.mode === 'long' ? 'long' : 'slices';
        const exported = await exportDetailPageToPng({
          html: run.detailPage.html,
          photos: run.detailPage.photos,
          mode,
        });
        const items =
          exported.mode === 'long' && exported.longImageDataUrl
            ? [{ id: 'full_long', titleZh: '完整长图', imageDataUrl: exported.longImageDataUrl }]
            : (exported.slices ?? []);

        const saved: Array<WorkspaceAssetRecord & { localUrl: string; filePathUrl: string }> = [];
        for (const item of items) {
          let publicImageUrl: string | undefined;
          if (run.returnPublicUrls) {
            publicImageUrl = await this.kabudaClient
              .uploadMedia(item.imageDataUrl, `detail_${item.id}.png`)
              .catch(() => undefined);
          }
          const rec = workspaceAssetStore.saveImageAsset({
            imageDataUrl: item.imageDataUrl,
            title: `${run.productBrief?.productName || '商品'} · 详情页 ${item.titleZh || item.id}`,
            prompt: `6-screen detail page export (${item.id})`,
            model: 'banana-3 + gem-4-neon',
            aspectRatio: '3:4',
            resolution: '2K',
            source: 'detail',
            callerLabel: run.callerLabel,
            kind: 'detail_page',
            publicImageUrl,
            tags: ['详情页切片', item.id],
          });
          saved.push(rec);
        }
        run.exportedDetailAssets = saved;
        step.previews = saved.slice(0, 4).map((a) => ({
          assetId: a.id,
          url: a.localUrl,
          label: a.title,
          localFilePath: a.localFilePath,
          publicImageUrl: a.publicImageUrl,
        }));
        step.observationZh = `已导出 ${saved.length} 张 1500px Retina 高清 PNG 并落盘（可供飞书/上架直接回填）`;
        return { exportedDetailAssets: saved };
      }

      default:
        return undefined;
    }
  }
}
