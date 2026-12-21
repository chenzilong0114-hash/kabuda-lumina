/**
 * Lumina Jewelry Studio (Route B) — Express 5 BFF Server
 *
 * Exposes all 13 typed `/api/*` endpoints consumed by `src/services/apiClient.ts`
 * (10 Wave 1–3 GPU/AI Workbench endpoints + 3 Wave 4 Canva Suite & Conversational Agent endpoints),
 * routing live traffic to Kabuda AI Studio (`https://39.96.211.22/v1`) with
 * automatic Demo/Mock fallback whenever `KABUDA_API_KEY` is unset.
 */

import 'dotenv/config';
import { execFile } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import type http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';

const execFileAsync = promisify(execFile);
import type {
  AgentChatRequest,
  AgentDocumentSnapshot,
  AgentPlanRequest,
  AnalyzeProductRequest,
  BrowserResearchRequest,
  CheckConsistencyRequest,
  DecomposeBgRequest,
  ExtractBrandDnaRequest,
  GenerateSceneRequest,
  GenerateSuiteRequest,
  HealthResponse,
  InpaintLocalRegionRequest,
  PerceptionRequest,
  QaJudgeRequest,
  ReblendResizedJewelryRequest,
  RegenerateSinglePageRequest,
  RoiWearRequest,
  SplitJewelryLayerRequest,
  SvgPromoRequest,
} from '../src/services/apiClient';
import {
  DEFAULT_RELIGHT_CONFIG,
  DEFAULT_TRIZONE_CONFIG,
  type DetailChannelStyle,
  type DetailIntakeExtraAssetSlot,
  type DetailIntakeField,
  type DetailPagePhotoSlot,
  type DetailPageSectionBlock,
  type DetailPinpointTarget,
  type ProductAnalysisBrief,
  type StudioLightingPreset,
} from '../src/types/document';
import {
  buildDirector3DPrompt,
  buildDirector3DTitleZh,
  type Director3DSettings,
} from '../src/services/director3dPrompt';
import { handleStudioAgentChat, planStudioAgentCommands } from './agentOrchestrator';
import { LuminaAgentHarness } from './agentHarness';
import { runBrowserAndSearchTask } from './browserSearchAgent';
import {
  editDetailPageSection,
  exportDetailPageToPng,
  generateDetailPageStream,
  planDetailPageIntake,
  refineDetailPageHtml,
  reshootDetailPagePhoto,
} from './detailPageEngine';
import {
  builtinBrowserManager,
  type LiveBrowserStateSnapshot,
} from './builtinBrowserEngine';
import {
  runFreeAgentStream,
  type FreeAgentStreamRequest,
} from './freeAgentRuntime';
import {
  clearLocalKabudaConfig,
  DEFAULT_KABUDA_ORIGIN,
  ensurePersistentMcpToken,
  loadLocalKabudaConfig,
  loginWithKabudaAccount,
  maskApiKey,
  maskMcpToken,
  normalizeGatewayOrigin,
  redeemKabudaCard,
  regenerateMcpToken,
  registerKabudaAccount,
  saveLocalKabudaConfig,
  verifyKabudaApiKey,
  writeMcpRuntimeFile,
  type KabudaAuthSessionView,
  type PersistedKabudaConfig,
} from './kabudaAuth';
import { KabudaClient, KabudaUpstreamError } from './kabudaClient';
import { createLuminaMcpRouter } from './mcpServer';
import { agentSoulStore } from './agentSoulStore';
import { localMediaCache } from './localMediaCache';
import { otaUpdater } from './otaUpdater';
import { studioMemoryStore } from './studioMemoryStore';
import { workspaceAssetStore } from './workspaceAssetStore';

const SERVICE_NAME = 'kabuda-lumina-bff';
const SERVICE_VERSION = process.env.LUMINA_VERSION_EMBEDDED || '1.3.0';
const SERVICE_BUILD = process.env.LUMINA_BUILD_ID_EMBEDDED || 'dev';
const PORT = Number(process.env.PORT ?? 8787) || 8787;

const bootLocal = loadLocalKabudaConfig();
let activeAuthConfig: PersistedKabudaConfig | null = bootLocal.config;
let activeAuthSource = bootLocal.source;
let activeMcpToken: string = ensurePersistentMcpToken();
let activeServerPort = PORT;
let activeServerBaseUrl = `http://127.0.0.1:${PORT}`;

const kabudaClient = new KabudaClient(
  activeAuthConfig
    ? {
        apiKey: activeAuthConfig.apiKey,
        origin: activeAuthConfig.baseUrl,
        baseUrl: `${activeAuthConfig.baseUrl}/v1`,
      }
    : undefined,
);
const agentHarness = new LuminaAgentHarness(kabudaClient);
const app = express();

app.disable('x-powered-by');
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Stateless Self-Healing Streamable HTTP MCP Endpoint (Feishu / OpenClaw / DSH / Codex / Antigravity)
app.use(
  '/mcp',
  createLuminaMcpRouter({
    kabudaClient,
    agentHarness,
    getToken: () => activeMcpToken,
    getServerInfo: () => ({
      mcpUrl: `${activeServerBaseUrl}/mcp`,
      apiBaseUrl: activeServerBaseUrl,
      port: activeServerPort,
      userName: activeAuthConfig?.userName || 'Kabuda AI',
    }),
  }),
);

function sendBadRequest(res: Response, message: string, details?: unknown): void {
  res.status(400).json({
    ok: false,
    error: message,
    message,
    code: 'INVALID_REQUEST',
    ...(details !== undefined ? { details } : {}),
  });
}

/* ============================================================================
 * Health & Kabuda Telemetry Routes
 * ============================================================================ */

app.get('/api/health', (_req: Request, res: Response) => {
  const status = kabudaClient.getStatus();
  const otaStatus = otaUpdater.getStatus();
  const payload: HealthResponse & { build: string; runningFromOta: boolean } = {
    ok: true,
    service: SERVICE_NAME,
    version: otaStatus.currentVersion,
    build: otaStatus.currentBuild,
    runningFromOta: otaStatus.runningFromOta,
    kabudaBaseUrl: status.baseUrl,
    kabudaConfigured: status.configured,
    verifySsl: status.verifySsl,
    uptimeSec: Number(process.uptime().toFixed(2)),
    timestamp: new Date().toISOString(),
  };
  res.json(payload);
});

/* ============================================================================
 * In-App Remote Hot-Update & Auto-Updater (OTA) Routes
 * ============================================================================ */

app.get('/api/updater/status', (_req: Request, res: Response) => {
  res.json(otaUpdater.getStatus());
});

app.post('/api/updater/check', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { autoApplyIfEnabled?: boolean };
  const status = await otaUpdater.checkForUpdates({
    autoApplyIfEnabled: Boolean(body.autoApplyIfEnabled),
  });
  res.json(status);
});

app.post('/api/updater/apply', async (_req: Request, res: Response) => {
  try {
    const status = await otaUpdater.applyRemoteUpdate();
    res.json(status);
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : '热更新下载或校验失败',
      status: otaUpdater.getStatus(),
    });
  }
});

app.post('/api/updater/restart', (_req: Request, res: Response) => {
  res.json(otaUpdater.requestRestart());
});

app.put('/api/updater/settings', (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { autoUpdateEnabled?: boolean; feedUrl?: string };
  res.json(otaUpdater.updateSettings(body));
});

app.get('/api/kabuda/balance', async (_req: Request, res: Response) => {
  const result = await kabudaClient.getBalance();
  res.json(result);
});

app.get('/api/kabuda/models', async (_req: Request, res: Response) => {
  const result = await kabudaClient.getModels();
  res.json(result);
});

/* ============================================================================
 * Kabuda AI Account Auth, API Key Binding & Card Top-Up Routes
 * ============================================================================ */

function buildSessionView(
  balanceCny: number | null,
  usedCny: number | null,
): KabudaAuthSessionView {
  const status = kabudaClient.getStatus();
  const loggedIn = status.configured && Boolean(activeAuthConfig?.apiKey);
  return {
    loggedIn,
    mode: loggedIn ? (activeAuthConfig?.mode ?? 'apikey') : 'none',
    origin: activeAuthConfig?.baseUrl || status.origin || DEFAULT_KABUDA_ORIGIN,
    baseUrlV1: status.baseUrl,
    userName: activeAuthConfig?.userName || (loggedIn ? 'Kabuda AI 专属密钥' : ''),
    email: activeAuthConfig?.email,
    maskedKey: loggedIn ? maskApiKey(activeAuthConfig?.apiKey) : '',
    balanceCny,
    usedCny,
    configSource: activeAuthSource,
    canRedeemCard: Boolean(
      loggedIn && activeAuthConfig?.accessToken && activeAuthConfig?.userId,
    ),
  };
}

app.get('/api/auth/session', async (_req: Request, res: Response) => {
  if (!activeAuthConfig?.apiKey) {
    res.json({ ok: true, session: buildSessionView(null, null) });
    return;
  }
  try {
    const bal = await kabudaClient.getBalance();
    if (
      activeAuthConfig.mode !== 'account' &&
      bal.userLabel &&
      bal.userLabel !== '未登录 Kabuda AI' &&
      bal.userLabel !== '网关暂不可达（已切演示回退）'
    ) {
      activeAuthConfig = { ...activeAuthConfig, userName: bal.userLabel };
    }
    res.json({
      ok: true,
      session: buildSessionView(
        bal.mode === 'live' ? (bal.balance ?? null) : null,
        bal.mode === 'live' ? (bal.quotaUsed ?? null) : null,
      ),
    });
  } catch {
    res.json({ ok: true, session: buildSessionView(null, null) });
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    origin?: string;
    username?: string;
    password?: string;
  };
  if (typeof body.username !== 'string' || !body.username.trim() || typeof body.password !== 'string' || !body.password) {
    sendBadRequest(res, '请输入 Kabuda AI 用户名与密码');
    return;
  }
  try {
    const out = await loginWithKabudaAccount({
      origin: body.origin,
      username: body.username,
      password: body.password,
    });
    activeAuthConfig = out.config;
    activeAuthSource = 'kabuda.config.json';
    kabudaClient.updateCredentials({
      apiKey: out.config.apiKey,
      origin: out.config.baseUrl,
    });
    res.json({
      ok: true,
      session: buildSessionView(out.balanceCny, out.usedCny),
    });
  } catch (err) {
    res.status(401).json({
      ok: false,
      error: err instanceof Error ? err.message : '登录失败',
      message: err instanceof Error ? err.message : '登录失败',
      code: 'AUTH_LOGIN_FAILED',
    });
  }
});

app.post('/api/auth/register', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    origin?: string;
    username?: string;
    password?: string;
    email?: string;
    affCode?: string;
  };
  if (typeof body.username !== 'string' || !body.username.trim() || typeof body.password !== 'string' || body.password.length < 6) {
    sendBadRequest(res, '请输入用户名及至少 6 位登录密码');
    return;
  }
  try {
    const out = await registerKabudaAccount({
      origin: body.origin,
      username: body.username,
      password: body.password,
      email: body.email,
      affCode: body.affCode,
    });
    activeAuthConfig = out.config;
    activeAuthSource = 'kabuda.config.json';
    kabudaClient.updateCredentials({
      apiKey: out.config.apiKey,
      origin: out.config.baseUrl,
    });
    res.json({
      ok: true,
      session: buildSessionView(out.balanceCny, out.usedCny),
    });
  } catch (err) {
    res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : '注册失败',
      message: err instanceof Error ? err.message : '注册失败',
      code: 'AUTH_REGISTER_FAILED',
    });
  }
});

app.post('/api/auth/apikey', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { origin?: string; apiKey?: string };
  if (typeof body.apiKey !== 'string' || !body.apiKey.trim()) {
    sendBadRequest(res, '请粘贴 Kabuda AI 专属密钥（sk-...）');
    return;
  }
  try {
    const origin = normalizeGatewayOrigin(body.origin);
    const verified = await verifyKabudaApiKey(origin, body.apiKey);
    const cfg: PersistedKabudaConfig = {
      baseUrl: verified.origin,
      apiKey: verified.apiKey,
      mode: 'apikey',
      userName: verified.name,
    };
    const savedPath = saveLocalKabudaConfig(cfg);
    activeAuthConfig = cfg;
    activeAuthSource = savedPath;
    kabudaClient.updateCredentials({
      apiKey: cfg.apiKey,
      origin: cfg.baseUrl,
    });
    res.json({
      ok: true,
      session: buildSessionView(verified.balanceCny, verified.usedCny),
    });
  } catch (err) {
    res.status(401).json({
      ok: false,
      error: err instanceof Error ? err.message : '密钥验证失败',
      message: err instanceof Error ? err.message : '密钥验证失败',
      code: 'AUTH_APIKEY_INVALID',
    });
  }
});

app.post('/api/auth/redeem', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { code?: string };
  if (typeof body.code !== 'string' || !body.code.trim()) {
    sendBadRequest(res, '请输入充值卡密');
    return;
  }
  if (!activeAuthConfig) {
    res.status(401).json({
      ok: false,
      error: '请先登录 Kabuda AI 账号',
      message: '请先登录 Kabuda AI 账号',
      code: 'AUTH_REQUIRED',
    });
    return;
  }
  try {
    const out = await redeemKabudaCard(activeAuthConfig, body.code);
    const bal = await kabudaClient.getBalance().catch(() => null);
    res.json({
      ok: true,
      addedCny: out.addedCny,
      session: buildSessionView(bal?.balance ?? null, bal?.quotaUsed ?? null),
    });
  } catch (err) {
    res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : '卡密兑换失败',
      message: err instanceof Error ? err.message : '卡密兑换失败',
      code: 'REDEEM_FAILED',
    });
  }
});

app.post('/api/auth/logout', (_req: Request, res: Response) => {
  clearLocalKabudaConfig();
  activeAuthConfig = null;
  activeAuthSource = 'none';
  kabudaClient.updateCredentials({ apiKey: '' });
  res.json({ ok: true, session: buildSessionView(null, null) });
});

/**
 * Converts iPhone `.HEIC` / `.HEIF` / raw DataURLs into standard browser-decodable JPEG DataURLs
 * via macOS `/usr/bin/sips` so beginners can drag raw iPhone photos directly into the web app.
 */
app.post('/api/utils/normalize-upload', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { dataUrl?: string; fileName?: string };
  if (typeof body.dataUrl !== 'string' || !body.dataUrl.includes('base64,')) {
    sendBadRequest(res, '缺少有效的 base64 dataUrl');
    return;
  }

  const b64 = body.dataUrl.slice(body.dataUrl.indexOf('base64,') + 7);
  const extRaw = path.extname(body.fileName ?? '').toLowerCase() || '.heic';
  const safeExt = /^[.][a-z0-9]{2,5}$/.test(extRaw) ? extRaw : '.heic';
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const inPath = path.join(os.tmpdir(), `lumina_in_${stamp}${safeExt}`);
  const outPath = path.join(os.tmpdir(), `lumina_out_${stamp}.jpg`);

  try {
    // Already standard web image format? Persist straight to local disk cache and return compact local URL!
    if (safeExt === '.jpg' || safeExt === '.jpeg' || safeExt === '.png' || safeExt === '.webp') {
      const persisted = localMediaCache.persistDataUrl(body.dataUrl);
      res.json({ ok: true, imageDataUrl: persisted?.localUrl ?? body.dataUrl });
      return;
    }
    await fs.writeFile(inPath, Buffer.from(b64, 'base64'));
    if (process.platform === 'darwin' && existsSync('/usr/bin/sips')) {
      await execFileAsync('/usr/bin/sips', [
        '-s',
        'format',
        'jpeg',
        '-s',
        'formatOptions',
        '90',
        '-Z',
        '1536',
        inPath,
        '--out',
        outPath,
      ]);
      const jpgBuf = await fs.readFile(outPath);
      const persisted = localMediaCache.persistBuffer(jpgBuf, 'image/jpeg');
      res.json({
        ok: true,
        imageDataUrl: persisted.localUrl,
      });
      return;
    }
    // Windows / Linux fallback: try ImageMagick (`magick`) if installed, else return helpful message
    try {
      await execFileAsync('magick', [inPath, '-resize', '1536x1536>', '-quality', '90', outPath]);
      const jpgBuf = await fs.readFile(outPath);
      const persisted = localMediaCache.persistBuffer(jpgBuf, 'image/jpeg');
      res.json({
        ok: true,
        imageDataUrl: persisted.localUrl,
      });
      return;
    } catch {
      sendBadRequest(
        res,
        '当前 Windows/Linux 环境未安装 HEIC 解码器，请在相册中将 .HEIC 照片另存为 JPG 或 PNG 后拖入。',
      );
      return;
    }
  } catch (err) {
    sendBadRequest(
      res,
      `图片格式转换失败：${err instanceof Error ? err.message : String(err)}`,
    );
  } finally {
    await fs.unlink(inPath).catch(() => {});
    await fs.unlink(outPath).catch(() => {});
  }
});

/* ============================================================================
 * Kabuda Multimodal Generation & Studio Pipeline Routes
 * ============================================================================ */

app.post('/api/kabuda/generate', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Partial<GenerateSceneRequest>;
  if (typeof body.prompt !== 'string' || !body.prompt.trim()) {
    sendBadRequest(res, '缺少必填参数 prompt（场景提示词）');
    return;
  }

  const result = await kabudaClient.generateScene({
    prompt: body.prompt.trim(),
    model: body.model,
    aspectRatio: body.aspectRatio,
    resolution: body.resolution,
    refImageDataUrls: Array.isArray(body.refImageDataUrls) ? body.refImageDataUrls : undefined,
    negativePrompt: body.negativePrompt,
    metalPreset: body.metalPreset,
    stylePreset: body.stylePreset,
    count: body.count,
  });
  res.json(result);
});

app.post('/api/kabuda/roi-wear', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Partial<RoiWearRequest>;
  if (
    typeof body.baseImageDataUrl !== 'string' ||
    !body.baseImageDataUrl.trim() ||
    typeof body.jewelryImageDataUrl !== 'string' ||
    !body.jewelryImageDataUrl.trim() ||
    !body.roiBox ||
    typeof body.roiBox !== 'object'
  ) {
    sendBadRequest(res, '缺少必填参数 baseImageDataUrl、jewelryImageDataUrl 或 roiBox');
    return;
  }

  const result = await kabudaClient.roiWear({
    baseImageDataUrl: body.baseImageDataUrl,
    jewelryImageDataUrl: body.jewelryImageDataUrl,
    alphaMaskDataUrl: body.alphaMaskDataUrl,
    roiBox: body.roiBox,
    prompt:
      typeof body.prompt === 'string' && body.prompt.trim()
        ? body.prompt.trim()
        : '高奢珠宝自然佩戴贴合皮肤与真实接触阴影',
    model: body.model,
    metalPreset: body.metalPreset,
    bodyPart: body.bodyPart,
    keepSkinTexture: body.keepSkinTexture,
    castShadowStrength: body.castShadowStrength,
  });
  res.json(result);
});

app.post('/api/kabuda/decompose-bg', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Partial<DecomposeBgRequest>;
  if (typeof body.imageDataUrl !== 'string' || !body.imageDataUrl.trim()) {
    sendBadRequest(res, '缺少必填参数 imageDataUrl');
    return;
  }

  const result = await kabudaClient.decomposeBg({
    imageDataUrl: body.imageDataUrl,
    model: body.model,
    preserveShadows: body.preserveShadows,
  });
  res.json(result);
});

app.post('/api/kabuda/perception', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Partial<PerceptionRequest>;
  if (typeof body.imageDataUrl !== 'string' || !body.imageDataUrl.trim()) {
    sendBadRequest(res, '缺少必填参数 imageDataUrl');
    return;
  }

  const result = await kabudaClient.analyzePerception({
    imageDataUrl: body.imageDataUrl,
    alphaMaskUrl: body.alphaMaskUrl,
    model: body.model,
    generateNormal: body.generateNormal,
    generateDepth: body.generateDepth,
  });
  res.json(result);
});

app.post('/api/kabuda/svg-promo', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Partial<SvgPromoRequest>;
  if (typeof body.headline !== 'string' || !body.headline.trim()) {
    sendBadRequest(res, '缺少必填参数 headline（促销主标题）');
    return;
  }

  const result = await kabudaClient.generateSvgPromo({
    headline: body.headline.trim(),
    subheadline: body.subheadline,
    priceTag: body.priceTag,
    badgeText: body.badgeText,
    style: body.style,
    width: body.width,
    height: body.height,
    model: body.model,
  });
  res.json(result);
});

/* ============================================================================
 * Vision QA Judge & Natural-Language Canvas Command Bus Agent Routes
 * ============================================================================ */

app.post('/api/qa/judge', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Partial<QaJudgeRequest>;
  if (
    typeof body.pristineJewelryUrl !== 'string' ||
    !body.pristineJewelryUrl.trim() ||
    typeof body.candidateImageUrl !== 'string' ||
    !body.candidateImageUrl.trim()
  ) {
    sendBadRequest(res, '缺少必填参数 pristineJewelryUrl 或 candidateImageUrl');
    return;
  }

  const result = await kabudaClient.judgeQa({
    pristineJewelryUrl: body.pristineJewelryUrl,
    candidateImageUrl: body.candidateImageUrl,
    prompt: body.prompt,
    metalPreset: body.metalPreset,
    colorMetrics: body.colorMetrics,
    model: body.model,
  });
  res.json(result);
});

app.post('/api/qa/consistency-check', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Partial<CheckConsistencyRequest>;
  if (typeof body.candidateImageUrl !== 'string' || !body.candidateImageUrl.trim()) {
    sendBadRequest(res, '缺少必填参数 candidateImageUrl');
    return;
  }

  const result = await kabudaClient.checkProductConsistency({
    candidateImageUrl: body.candidateImageUrl.trim(),
    referenceImageUrls: Array.isArray(body.referenceImageUrls) ? body.referenceImageUrls : [],
    productName: typeof body.productName === 'string' ? body.productName : '当前商品',
    visualIdentityAnchor: body.visualIdentityAnchor,
    role: body.role,
    model: body.model,
  });
  res.json(result);
});

app.post('/api/agent/plan', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Partial<AgentPlanRequest>;
  if (typeof body.instruction !== 'string' || !body.instruction.trim()) {
    sendBadRequest(res, '缺少必填参数 instruction（自然语言设计指令）');
    return;
  }
  if (!body.documentSnapshot || typeof body.documentSnapshot !== 'object') {
    sendBadRequest(res, '缺少必填参数 documentSnapshot（当前画布文档快照）');
    return;
  }

  const result = await planStudioAgentCommands(
    {
      instruction: body.instruction.trim(),
      documentSnapshot: body.documentSnapshot,
      previewDataUrl: body.previewDataUrl,
      history: Array.isArray(body.history) ? body.history : undefined,
      model: body.model,
    },
    kabudaClient,
  );
  res.json(result);
});

/* ============================================================================
 * Wave 4 — Canva Product Analyzer, 5-Page Suite Generator & Multi-Turn Chat Director
 * ============================================================================ */

app.post('/api/agent/analyze-product', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Partial<AnalyzeProductRequest> & {
    fileName?: string;
    userHint?: string;
  };

  const imageDataUrl =
    typeof body.imageDataUrl === 'string' && body.imageDataUrl.trim()
      ? body.imageDataUrl.trim()
      : typeof body.cutoutDataUrl === 'string' && body.cutoutDataUrl.trim()
        ? body.cutoutDataUrl.trim()
        : '';

  if (!imageDataUrl) {
    sendBadRequest(res, '缺少必填参数 imageDataUrl（上传的珠宝商品图片 DataURL/URL）');
    return;
  }

  const mergedHint = [body.hintText, body.fileName, body.userHint]
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim())
    .join(' ');

  const result = await kabudaClient.analyzeProduct({
    imageDataUrl,
    referenceImageUrls: Array.isArray(body.referenceImageUrls)
      ? body.referenceImageUrls
      : undefined,
    cutoutDataUrl: body.cutoutDataUrl,
    alphaMaskDataUrl: body.alphaMaskDataUrl,
    normalMapDataUrl: body.normalMapDataUrl,
    depthMapDataUrl: body.depthMapDataUrl,
    preferredPlatform: body.preferredPlatform,
    preferredStyleId: body.preferredStyleId,
    hintText: mergedHint || undefined,
    brandDna: body.brandDna,
    targetLanguage: body.targetLanguage,
    model: body.model,
    thinkingLevel: body.thinkingLevel,
  });
  res.json(result);
});

app.post('/api/brand/extract-dna', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Partial<ExtractBrandDnaRequest>;
  if (!Array.isArray(body.referenceImageUrls) || body.referenceImageUrls.length === 0) {
    sendBadRequest(res, '请至少上传 1 张品牌 KV 参考海报图');
    return;
  }

  const result = await kabudaClient.extractBrandDna({
    referenceImageUrls: body.referenceImageUrls,
    brandNameHint: body.brandNameHint,
    model: body.model,
    thinkingLevel: body.thinkingLevel,
  });
  if (result.ok && result.brandDna) {
    const upserted = studioMemoryStore.upsertBrandDnaAsset(result.brandDna, { setAsDefault: true });
    result.brandDna = upserted.saved;
  }
  res.json(result);
});

app.post('/api/kabuda/generate-suite', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Partial<GenerateSuiteRequest>;
  if (!body.brief || typeof body.brief !== 'object') {
    sendBadRequest(res, '缺少必填参数 brief（ProductAnalysisBrief 商品解析简报）');
    return;
  }

  const result = await kabudaClient.generateSuite({
    brief: body.brief,
    roles: Array.isArray(body.roles) ? body.roles : undefined,
    model: body.model,
    resolution: body.resolution,
  });
  res.json(result);
});

app.post('/api/kabuda/regenerate-page', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Partial<RegenerateSinglePageRequest>;
  if (!body.brief || typeof body.brief !== 'object' || !body.role) {
    sendBadRequest(res, '缺少必填参数 brief 或 role');
    return;
  }

  const result = await kabudaClient.regenerateSinglePage({
    brief: body.brief,
    role: body.role,
    pageIndex: typeof body.pageIndex === 'number' ? body.pageIndex : 0,
    userInstruction: body.userInstruction,
    resolution: body.resolution,
    model: body.model,
  });
  res.json(result);
});

app.post('/api/kabuda/split-jewelry-layer', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Partial<SplitJewelryLayerRequest>;
  if (
    typeof body.currentPageImageUrl !== 'string' ||
    !body.currentPageImageUrl.trim() ||
    !body.brief ||
    typeof body.brief !== 'object'
  ) {
    sendBadRequest(res, '缺少必填参数 currentPageImageUrl 或 brief');
    return;
  }

  const result = await kabudaClient.splitJewelryLayer({
    currentPageImageUrl: body.currentPageImageUrl.trim(),
    brief: body.brief,
    aspectRatio: body.aspectRatio,
    needIsolatedProduct: body.needIsolatedProduct,
  });
  res.json(result);
});

app.post('/api/kabuda/reblend-resized', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Partial<ReblendResizedJewelryRequest>;
  if (
    typeof body.compositeGuideImageUrl !== 'string' ||
    !body.compositeGuideImageUrl.trim() ||
    !body.brief ||
    typeof body.brief !== 'object'
  ) {
    sendBadRequest(res, '缺少必填参数 compositeGuideImageUrl 或 brief');
    return;
  }

  const result = await kabudaClient.reblendResizedJewelry({
    compositeGuideImageUrl: body.compositeGuideImageUrl.trim(),
    brief: body.brief,
    role: body.role,
    aspectRatio: body.aspectRatio,
    scalePercent: typeof body.scalePercent === 'number' ? body.scalePercent : undefined,
    userNote: body.userNote,
  });
  res.json(result);
});

app.post('/api/kabuda/inpaint-region', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Partial<InpaintLocalRegionRequest>;
  if (
    typeof body.currentImageUrl !== 'string' ||
    !body.currentImageUrl.trim() ||
    typeof body.annotatedGuideImageUrl !== 'string' ||
    !body.annotatedGuideImageUrl.trim() ||
    typeof body.prompt !== 'string' ||
    !body.prompt.trim()
  ) {
    sendBadRequest(res, '缺少必填参数 currentImageUrl、annotatedGuideImageUrl 或 prompt');
    return;
  }

  const result = await kabudaClient.inpaintLocalRegion({
    currentImageUrl: body.currentImageUrl.trim(),
    annotatedGuideImageUrl: body.annotatedGuideImageUrl.trim(),
    regionNormBox: body.regionNormBox ?? { x: 0.25, y: 0.25, width: 0.5, height: 0.5 },
    prompt: body.prompt.trim(),
    brief: body.brief ?? null,
    includeProductRefs: body.includeProductRefs,
    customReferenceImageUrls: Array.isArray(body.customReferenceImageUrls)
      ? body.customReferenceImageUrls.filter((u): u is string => typeof u === 'string' && Boolean(u.trim())).slice(0, 3)
      : undefined,
    aspectRatio: body.aspectRatio,
  });
  res.json(result);
});

/* ============================================================================
 * Cross-Platform Built-In Browser Live Stream & Interactive Remote Control
 * ============================================================================ */

app.get('/api/browser/state', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    state: builtinBrowserManager.getState(),
  });
});

app.get('/api/browser/stream', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  builtinBrowserManager.addStreamSubscriber();

  const sendSnapshot = (snap: LiveBrowserStateSnapshot) => {
    try {
      res.write(`data: ${JSON.stringify(snap)}\n\n`);
    } catch {
      // Ignore write after close
    }
  };

  sendSnapshot(builtinBrowserManager.getState());
  builtinBrowserManager.on('update', sendSnapshot);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      // Ignore
    }
  }, 15_000);

  // Always listen on `res.on('close')` (not `req.on('close')`) so Node 18+ body-read completion never aborts SSE!
  res.on('close', () => {
    clearInterval(heartbeat);
    builtinBrowserManager.off('update', sendSnapshot);
    builtinBrowserManager.removeStreamSubscriber();
  });
});

app.post('/api/browser/navigate', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { url?: string };
  if (typeof body.url !== 'string' || !body.url.trim()) {
    sendBadRequest(res, '缺少必填参数 url');
    return;
  }
  const state = await builtinBrowserManager.navigateInteractive(body.url.trim());
  res.json({ ok: true, state });
});

app.post('/api/browser/interact', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    type?: 'click' | 'wheel' | 'type' | 'key' | 'back' | 'forward' | 'reload';
    nx?: number;
    ny?: number;
    deltaX?: number;
    deltaY?: number;
    text?: string;
    key?: string;
  };
  if (!body.type) {
    sendBadRequest(res, '缺少必填参数 type');
    return;
  }
  const state = await builtinBrowserManager.interact({
    type: body.type,
    nx: body.nx,
    ny: body.ny,
    deltaX: body.deltaX,
    deltaY: body.deltaY,
    text: body.text,
    key: body.key,
  });
  res.json({ ok: true, state });
});

app.post('/api/agent/browser-research', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Partial<BrowserResearchRequest>;
  const mode =
    body.mode === 'inspect_url' ||
    body.mode === 'web_search' ||
    body.mode === 'taobao_search' ||
    body.mode === 'inspect_active_tab' ||
    body.mode === 'operate_browser'
      ? body.mode
      : body.url
        ? 'inspect_url'
        : 'web_search';

  const result = await runBrowserAndSearchTask(
    {
      mode,
      url: typeof body.url === 'string' ? body.url.trim() : undefined,
      query: typeof body.query === 'string' ? body.query.trim() : undefined,
      userMessage: typeof body.userMessage === 'string' ? body.userMessage.trim() : undefined,
      extractBrandDna: body.extractBrandDna !== false,
      keepBrowserOpen: body.keepBrowserOpen === true,
      model: typeof body.model === 'string' && body.model.trim() ? body.model.trim() : undefined,
      thinkingLevel: body.thinkingLevel,
    },
    kabudaClient,
  );
  res.json(result);
});

/* ============================================================================
 * E-Commerce Detail Page Workshop (Image Gen + Live HTML Stream + Retina PNG)
 * ============================================================================ */

app.post('/api/detail/plan-intake', (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { brief?: ProductAnalysisBrief };
  if (!body.brief || typeof body.brief !== 'object') {
    sendBadRequest(res, '缺少必填参数 brief');
    return;
  }
  const intake = planDetailPageIntake(body.brief);
  res.json({ ok: true, intake });
});

app.post('/api/detail/generate-stream', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    brief?: ProductAnalysisBrief;
    lightingPreset?: StudioLightingPreset;
    channel?: DetailChannelStyle;
    intakeFields?: DetailIntakeField[];
    extraAssets?: DetailIntakeExtraAssetSlot[];
    imageModel?: string;
    imageResolution?: '1K' | '2K' | '4K' | '8K';
    agentModel?: string;
    thinkingLevel?: 'none' | 'low' | 'medium' | 'high';
    fontPreset?: 'luxury_serif' | 'editorial_playfair' | 'modern_minimal' | 'oriental_editorial';
    reusedPhotos?: Partial<Record<DetailPagePhotoSlot['slotKey'], string>>;
    userInstruction?: string;
  };
  if (!body.brief || typeof body.brief !== 'object') {
    sendBadRequest(res, '缺少必填参数 brief');
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  // NOTE: In Node 18+, `req.on('close')` fires as soon as the POST body finishes parsing —
  // ALWAYS listen on `res.on('close')` to detect true client disconnect!
  let closed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      closed = true;
    }
  });

  const heartbeat = setInterval(() => {
    if (!closed && !res.writableEnded) {
      res.write(': keepalive\n\n');
    }
  }, 12_000);

  const emitter = {
    send(event: string, data: unknown) {
      if (closed || res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    },
  };

  try {
    await generateDetailPageStream(
      kabudaClient,
      {
        brief: body.brief,
        lightingPreset: body.lightingPreset ?? body.brief.lightingPreset ?? 'natural_raking',
        channel: body.channel,
        intakeFields: Array.isArray(body.intakeFields) ? body.intakeFields : undefined,
        extraAssets: Array.isArray(body.extraAssets) ? body.extraAssets : undefined,
        imageModel: body.imageModel,
        imageResolution: body.imageResolution,
        agentModel: body.agentModel,
        thinkingLevel: body.thinkingLevel,
        fontPreset: body.fontPreset,
        reusedPhotos: body.reusedPhotos,
        userInstruction: body.userInstruction,
      },
      emitter,
    );
  } catch (err) {
    emitter.send('error', {
      message: err instanceof Error ? err.message : String(err),
    });
  } finally {
    clearInterval(heartbeat);
    if (!res.writableEnded) {
      res.end();
    }
  }
});

app.post('/api/agent/free-stream', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as FreeAgentStreamRequest;
  const hasMessage = typeof body.message === 'string' && body.message.trim().length > 0;
  const hasAttachments = Array.isArray(body.attachments) && body.attachments.length > 0;
  if (!hasMessage && !hasAttachments) {
    res.status(400).json({ ok: false, error: '请输入消息或添加参考图片' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const abortController = new AbortController();
  let closed = false;
  // CRITICAL: In Node 18+/20+/26, `req.on('close')` fires immediately once express.json() reads the POST body!
  // ALWAYS listen on `res.on('close')` to detect true client disconnect or Stop button abort.
  res.on('close', () => {
    if (!res.writableEnded) {
      closed = true;
      abortController.abort();
    }
  });

  const heartbeat = setInterval(() => {
    if (!closed && !res.writableEnded) {
      res.write(': keepalive\n\n');
    }
  }, 12_000);

  const emit = (event: string, data: Record<string, unknown>) => {
    if (closed || res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    await runFreeAgentStream({
      req: body,
      kabudaClient,
      emit,
      signal: abortController.signal,
    });
  } catch (err) {
    emit('error', {
      message: err instanceof Error ? err.message : String(err),
    });
  } finally {
    clearInterval(heartbeat);
    if (!res.writableEnded) {
      res.end();
    }
  }
});

app.post('/api/detail/edit-section', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    section?: DetailPageSectionBlock;
    globalCss?: string;
    instruction?: string;
    target?: DetailPinpointTarget | null;
    brief?: ProductAnalysisBrief | null;
    photos?: DetailPagePhotoSlot[];
    lightingPreset?: StudioLightingPreset;
    agentModel?: string;
    imageModel?: string;
    imageResolution?: '1K' | '2K' | '4K' | '8K';
    thinkingLevel?: 'none' | 'low' | 'medium' | 'high';
  };
  if (!body.section || typeof body.instruction !== 'string' || !body.instruction.trim()) {
    sendBadRequest(res, '缺少必填参数 section 或 instruction');
    return;
  }
  const result = await editDetailPageSection(kabudaClient, {
    section: body.section,
    globalCss: body.globalCss ?? '',
    instruction: body.instruction,
    target: body.target ?? null,
    brief: body.brief ?? null,
    photos: Array.isArray(body.photos) ? body.photos : [],
    lightingPreset: body.lightingPreset ?? body.brief?.lightingPreset ?? 'natural_raking',
    agentModel: body.agentModel,
    imageModel: body.imageModel,
    imageResolution: body.imageResolution,
    thinkingLevel: body.thinkingLevel,
  });
  res.json({ ok: true, ...result });
});

app.post('/api/detail/refine-html', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    currentHtml?: string;
    instruction?: string;
    brief?: ProductAnalysisBrief | null;
    model?: string;
    thinkingLevel?: 'none' | 'low' | 'medium' | 'high';
  };
  if (
    typeof body.currentHtml !== 'string' ||
    !body.currentHtml.trim() ||
    typeof body.instruction !== 'string' ||
    !body.instruction.trim()
  ) {
    sendBadRequest(res, '缺少必填参数 currentHtml 或 instruction');
    return;
  }
  const result = await refineDetailPageHtml(kabudaClient, {
    currentHtml: body.currentHtml,
    instruction: body.instruction,
    brief: body.brief ?? null,
    model: body.model,
    thinkingLevel: body.thinkingLevel,
  });
  res.json({ ok: true, ...result });
});

app.post('/api/detail/reshoot-photo', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    brief?: ProductAnalysisBrief;
    slot?: DetailPagePhotoSlot;
    lightingPreset?: StudioLightingPreset;
    userInstruction?: string;
    model?: string;
    resolution?: '1K' | '2K' | '4K' | '8K';
  };
  if (!body.brief || !body.slot) {
    sendBadRequest(res, '缺少必填参数 brief 或 slot');
    return;
  }
  const result = await reshootDetailPagePhoto(kabudaClient, {
    brief: body.brief,
    slot: body.slot,
    lightingPreset: body.lightingPreset ?? body.brief.lightingPreset ?? 'natural_raking',
    userInstruction: body.userInstruction,
    model: body.model,
    resolution: body.resolution,
  });
  res.json({ ok: true, ...result });
});

app.post('/api/detail/export-png', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    html?: string;
    photos?: Array<{ slotKey: string; imageUrl?: string }>;
    mode?: 'long' | 'slices';
  };
  if (typeof body.html !== 'string' || !body.html.trim()) {
    sendBadRequest(res, '缺少必填参数 html');
    return;
  }
  const result = await exportDetailPageToPng({
    html: body.html,
    photos: Array.isArray(body.photos) ? body.photos : [],
    mode: body.mode === 'slices' ? 'slices' : 'long',
  });
  res.json({ ok: true, ...result });
});

app.post('/api/agent/chat', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Partial<AgentChatRequest>;
  if (typeof body.message !== 'string' || !body.message.trim()) {
    sendBadRequest(res, '缺少必填参数 message（对话消息文本）');
    return;
  }

  const fallbackSnapshot: AgentDocumentSnapshot = {
    documentName: 'Lumina 套图画布',
    pageTitle: '01 主图封面',
    suiteRole: 'hero_cover',
    width: 1080,
    height: 1440,
    selectedLayerId: null,
    layers: [],
    roiBox: null,
    relight: { ...DEFAULT_RELIGHT_CONFIG },
    triZone: { ...DEFAULT_TRIZONE_CONFIG },
    lastColorMetrics: null,
  };

  const result = await handleStudioAgentChat(
    {
      message: body.message.trim(),
      history: Array.isArray(body.history) ? body.history : [],
      activePageIndex:
        typeof body.activePageIndex === 'number' && Number.isFinite(body.activePageIndex)
          ? Math.max(0, Math.round(body.activePageIndex))
          : 0,
      pagesOverview: Array.isArray(body.pagesOverview) ? body.pagesOverview : [],
      documentSnapshot:
        body.documentSnapshot && typeof body.documentSnapshot === 'object'
          ? body.documentSnapshot
          : fallbackSnapshot,
      productBrief: body.productBrief ?? null,
      allPageSnapshots: Array.isArray(body.allPageSnapshots) ? body.allPageSnapshots : undefined,
      previewDataUrl: body.previewDataUrl,
      model: body.model,
    },
    kabudaClient,
  );
  res.json(result);
});

/* ============================================================================
 * Flow Waterfall Single/Batch Studio + Persistent Disk Workspace Assets + MCP Status
 * ============================================================================ */

app.post('/api/flow/generate', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    prompt?: string;
    model?: string;
    aspectRatio?: string;
    resolution?: '1K' | '2K' | '4K' | '8K';
    count?: number;
    transparent?: boolean;
    lightingPreset?: StudioLightingPreset | 'none';
    refImageDataUrls?: string[];
    title?: string;
    tags?: string[];
  };
  if (typeof body.prompt !== 'string' || !body.prompt.trim()) {
    sendBadRequest(res, '请输入画面描述提示词');
    return;
  }
  const result = await kabudaClient.generateFlowImages({
    prompt: body.prompt,
    model: body.model,
    aspectRatio: body.aspectRatio,
    resolution: body.resolution,
    count: body.count,
    transparent: body.transparent,
    lightingPreset: body.lightingPreset,
    refImageDataUrls: Array.isArray(body.refImageDataUrls)
      ? body.refImageDataUrls.map((item) => workspaceAssetStore.resolveImageInput(item)).filter(Boolean)
      : undefined,
  });

  const baseTitle =
    typeof body.title === 'string' && body.title.trim()
      ? body.title.trim()
      : body.prompt.trim().slice(0, 28);

  const savedAssets = result.images.map((img, idx) =>
    workspaceAssetStore.saveImageAsset({
      imageDataUrl: img.imageUrl,
      title: result.images.length > 1 ? `${baseTitle} #${idx + 1}` : baseTitle,
      prompt: body.prompt!.trim(),
      model: result.model,
      aspectRatio: body.aspectRatio || '3:4',
      resolution: body.resolution || '2K',
      transparent: Boolean(body.transparent),
      source: 'flow_ui',
      callerLabel: '灵感瀑布流',
      kind: 'flow_single',
      costCny: Number((result.costCny / Math.max(1, result.images.length)).toFixed(4)),
      latencySec: result.latencySec,
      tags: Array.isArray(body.tags) ? body.tags : ['单图灵感'],
    }),
  );

  res.json({
    ok: true,
    model: result.model,
    costCny: result.costCny,
    latencySec: result.latencySec,
    assets: savedAssets,
  });
});

app.post('/api/kabuda/director-3d', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    sourceImageUrl?: string;
    settings?: Director3DSettings;
    aspectRatio?: string;
    title?: string;
    productContextZh?: string;
  };
  if (typeof body.sourceImageUrl !== 'string' || !body.sourceImageUrl.trim() || !body.settings) {
    sendBadRequest(res, '缺少必填参数 sourceImageUrl 或 3D 导演台配置 settings');
    return;
  }

  const resolvedSource = workspaceAssetStore.resolveImageInput(body.sourceImageUrl.trim());
  if (!resolvedSource) {
    sendBadRequest(res, '无法解析源参考图片，请确认图片存在');
    return;
  }

  const promptUsed = buildDirector3DPrompt(body.settings, body.productContextZh);
  const model = body.settings.model?.trim() || 'banana-3';
  const resolution =
    body.settings.resolution === '1K' ||
    body.settings.resolution === '4K' ||
    body.settings.resolution === '8K'
      ? body.settings.resolution
      : '2K';
  const aspectRatio = body.aspectRatio || '3:4';

  const result = await kabudaClient.generateFlowImages({
    prompt: promptUsed,
    model,
    aspectRatio,
    resolution,
    count: 1,
    transparent: false,
    lightingPreset: 'none',
    refImageDataUrls: [resolvedSource],
  });

  const first = result.images[0];
  if (!first?.imageUrl) {
    res.status(502).json({ ok: false, error: '3D 导演台出图未返回有效图片' });
    return;
  }

  const modeTag =
    body.settings.mode === 'lighting'
      ? '3D 打光'
      : body.settings.mode === 'camera'
        ? '3D 换机位'
        : '3D 导演联动';
  const finalTitle =
    typeof body.title === 'string' && body.title.trim()
      ? body.title.trim()
      : buildDirector3DTitleZh(body.settings);

  const savedAsset = workspaceAssetStore.saveImageAsset({
    imageDataUrl: first.imageUrl,
    title: finalTitle,
    prompt: body.settings.smartDesc?.trim() || `${modeTag}（水平 ${Math.round(body.settings.mode === 'camera' ? body.settings.camera.azimuth : body.settings.lighting.azimuth)}° / 俯仰 ${Math.round(body.settings.mode === 'camera' ? body.settings.camera.elevation : body.settings.lighting.elevation)}°）`,
    model: result.model,
    aspectRatio,
    resolution,
    transparent: false,
    source: 'flow_ui',
    callerLabel: '3D 导演台',
    kind: 'flow_single',
    costCny: result.costCny,
    latencySec: result.latencySec,
    tags: ['3D 导演台', modeTag],
  });

  res.json({
    ok: true,
    model: result.model,
    imageUrl: first.imageUrl,
    promptUsed,
    costCny: result.costCny,
    latencySec: result.latencySec,
    asset: savedAsset,
  });
});

app.post('/api/workspace-assets/upload', (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    imageDataUrl?: string;
    title?: string;
    tags?: string[];
  };
  if (
    typeof body.imageDataUrl !== 'string' ||
    (!body.imageDataUrl.startsWith('data:image/') &&
      !localMediaCache.isLocalMediaUrl(body.imageDataUrl))
  ) {
    sendBadRequest(res, '缺少有效的 imageDataUrl（支持 base64 图片或本地缓存路径）');
    return;
  }
  const saved = workspaceAssetStore.saveImageAsset({
    imageDataUrl: body.imageDataUrl,
    title: typeof body.title === 'string' && body.title.trim() ? body.title.trim() : '品牌 DNA 专属参考图',
    prompt: '品牌 DNA 专属参考资产（模特图 / 包装图 / Logo / 场景风格图）',
    model: 'brand-dna-asset',
    aspectRatio: '1:1',
    resolution: '2K',
    source: 'upload',
    kind: 'product_ref',
    tags: Array.isArray(body.tags) && body.tags.length > 0 ? body.tags : ['品牌DNA资产'],
  });
  res.json({ ok: true, asset: saved });
});

app.get('/api/workspace-assets', (req: Request, res: Response) => {
  const limit = req.query.limit ? Number(req.query.limit) : 120;
  const source = typeof req.query.source === 'string' && req.query.source ? req.query.source : undefined;
  const kind = typeof req.query.kind === 'string' && req.query.kind ? req.query.kind : undefined;
  const query = typeof req.query.query === 'string' ? req.query.query : undefined;
  const assets = workspaceAssetStore.listAssets({
    source: source as never,
    kind: kind as never,
    query,
    limit: Number.isFinite(limit) ? limit : 120,
  });
  res.json({
    ok: true,
    assetsDirectory: workspaceAssetStore.getAssetsDirectory(),
    assets,
  });
});

/* ============================================================================
 * Local-First Zero-Bandwidth Media Cache Routes (/api/media/*)
 * ============================================================================ */

app.get('/api/media/file/:fileName', async (req: Request, res: Response) => {
  const fileName = String(req.params.fileName ?? '').trim();
  const originalPath = localMediaCache.getOriginalPath(fileName);
  if (!originalPath) {
    res.status(404).json({ ok: false, error: 'Cached media file not found' });
    return;
  }
  await localMediaCache.streamCachedFileResponse(
    req,
    res,
    originalPath,
    fileName.replace(/\.[^.]+$/, ''),
  );
});

app.post('/api/media/cache', async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { input?: string };
  const input = typeof body.input === 'string' ? body.input.trim() : '';
  if (!input) {
    sendBadRequest(res, '缺少有效的图片 input');
    return;
  }
  if (localMediaCache.isLocalMediaUrl(input)) {
    const fileName = localMediaCache.extractFileNameFromUrl(input)!;
    res.json({ ok: true, localUrl: `/api/media/file/${fileName}`, deduped: true });
    return;
  }
  if (input.startsWith('data:image/')) {
    const persisted = localMediaCache.persistDataUrl(input);
    if (!persisted) {
      sendBadRequest(res, '无效的 base64 图片格式');
      return;
    }
    res.json({
      ok: true,
      localUrl: persisted.localUrl,
      fileName: persisted.fileName,
      bytes: persisted.bytes,
      deduped: persisted.deduped,
    });
    return;
  }
  if (/^https?:\/\//i.test(input)) {
    const localUrl = await kabudaClient.cacheRemoteImageToLocalDisk(input);
    res.json({
      ok: true,
      localUrl,
      cachedLocally: localMediaCache.isLocalMediaUrl(localUrl),
    });
    return;
  }
  sendBadRequest(res, '不支持的图片输入格式');
});

app.get('/api/media/stats', (_req: Request, res: Response) => {
  res.json({ ok: true, stats: localMediaCache.getStats() });
});

app.get('/api/workspace-assets/:id/file', async (req: Request, res: Response) => {
  const id = String(req.params.id ?? '').trim();
  const asset = workspaceAssetStore.getAsset(id);
  if (!asset) {
    res.status(404).json({ ok: false, error: 'Asset not found' });
    return;
  }
  await localMediaCache.streamCachedFileResponse(req, res, asset.localFilePath, asset.sha256?.slice(0, 24) || asset.id);
});

app.delete('/api/workspace-assets/:id', (req: Request, res: Response) => {
  const id = String(req.params.id ?? '').trim();
  const ok = workspaceAssetStore.deleteAsset(id);
  res.json({ ok, assetId: id });
});

app.get('/api/mcp/status', (_req: Request, res: Response) => {
  const stdioScriptPath = path.resolve(process.cwd(), 'scripts', 'mcp-stdio.mjs');
  const assets = workspaceAssetStore.listAssets({ limit: 300 });
  res.json({
    ok: true,
    online: true,
    stateless: true,
    protocolVersion: '2025-03-26',
    serverName: 'kabuda-lumina',
    version: SERVICE_VERSION,
    mcpUrl: `${activeServerBaseUrl}/mcp`,
    apiBaseUrl: activeServerBaseUrl,
    port: activeServerPort,
    maskedToken: maskMcpToken(activeMcpToken),
    token: activeMcpToken,
    assetsDirectory: workspaceAssetStore.getAssetsDirectory(),
    totalAssets: assets.length,
    stdioScriptPath,
    recentActivity: workspaceAssetStore.listMcpActivity(30),
  });
});

app.post('/api/mcp/regenerate-token', (_req: Request, res: Response) => {
  activeMcpToken = regenerateMcpToken(activeServerPort);
  writeMcpRuntimeFile({
    port: activeServerPort,
    host: '127.0.0.1',
    token: activeMcpToken,
  });
  res.json({
    ok: true,
    maskedToken: maskMcpToken(activeMcpToken),
    token: activeMcpToken,
    mcpUrl: `${activeServerBaseUrl}/mcp`,
  });
});

app.get('/api/mcp/events', (_req: Request, res: Response) => {
  workspaceAssetStore.subscribeSse(res);
});

/* ============================================================================
 * Visual Agent Harness Runs (Autonomous Multi-Step Loop + SSE + HITL Resume)
 * & Local Persistent E-Commerce Studio Memory Routes
 * ============================================================================ */

app.post('/api/harness/runs', (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    goal?: string;
    maxBudgetCny?: number;
    qualityThreshold?: number;
    maxRepairRetries?: number;
    callerLabel?: string;
    returnPublicUrls?: boolean;
    context?: Record<string, unknown>;
  };
  if (typeof body.goal !== 'string' || !body.goal.trim()) {
    sendBadRequest(res, '请输入闭环任务目标');
    return;
  }
  const run = agentHarness.startRun({
    goal: body.goal,
    maxBudgetCny: body.maxBudgetCny,
    qualityThreshold: body.qualityThreshold,
    maxRepairRetries: body.maxRepairRetries,
    callerLabel: body.callerLabel || 'Kabuda Lumina 助理',
    returnPublicUrls: body.returnPublicUrls,
    context: body.context as never,
  });
  res.json({ ok: true, run });
});

app.get('/api/harness/runs', (_req: Request, res: Response) => {
  res.json({ ok: true, runs: agentHarness.listRuns(20) });
});

app.get('/api/harness/runs/:id', (req: Request, res: Response) => {
  const id = String(req.params.id ?? '').trim();
  const report = agentHarness.getRunFullReport(id);
  if (!report) {
    res.status(404).json({ ok: false, error: 'Harness run not found' });
    return;
  }
  res.json({ ok: true, ...report });
});

app.get('/api/harness/runs/:id/stream', (req: Request, res: Response) => {
  const id = String(req.params.id ?? '').trim();
  const ok = agentHarness.subscribeStream(id, res);
  if (!ok) {
    res.status(404).json({ ok: false, error: 'Harness run not found' });
  }
});

app.post('/api/harness/runs/:id/resume', (req: Request, res: Response) => {
  const id = String(req.params.id ?? '').trim();
  const body = (req.body ?? {}) as {
    userReply?: string;
    uploadedImageDataUrls?: string[];
    addBudgetCny?: number;
  };
  const run = agentHarness.resumeRun(id, body);
  if (!run) {
    res.status(404).json({ ok: false, error: 'Harness run not found' });
    return;
  }
  res.json({ ok: true, run });
});

app.post('/api/harness/runs/:id/cancel', (req: Request, res: Response) => {
  const id = String(req.params.id ?? '').trim();
  const run = agentHarness.cancelRun(id);
  if (!run) {
    res.status(404).json({ ok: false, error: 'Harness run not found' });
    return;
  }
  res.json({ ok: true, run });
});

app.get('/api/memory', (_req: Request, res: Response) => {
  res.json({ ok: true, memory: studioMemoryStore.getSnapshot() });
});

app.put('/api/memory/profile', (req: Request, res: Response) => {
  const profile = studioMemoryStore.updateStoreProfile((req.body ?? {}) as never);
  res.json({ ok: true, storeProfile: profile, memory: studioMemoryStore.getSnapshot() });
});

app.post('/api/memory/entries', (req: Request, res: Response) => {
  const body = (req.body ?? {}) as {
    category?: string;
    contentZh?: string;
    promptDirectiveEn?: string;
    pinned?: boolean;
    tags?: string[];
  };
  if (typeof body.contentZh !== 'string' || !body.contentZh.trim()) {
    sendBadRequest(res, '请输入要记住的电商规则内容');
    return;
  }
  const entry = studioMemoryStore.addMemory({
    category: (body.category as never) || 'preference',
    contentZh: body.contentZh,
    promptDirectiveEn: body.promptDirectiveEn,
    source: 'user_explicit',
    pinned: body.pinned !== false,
    tags: body.tags,
  });
  res.json({ ok: true, entry, memory: studioMemoryStore.getSnapshot() });
});

app.patch('/api/memory/entries/:id', (req: Request, res: Response) => {
  const id = String(req.params.id ?? '').trim();
  const updated = studioMemoryStore.updateMemory(id, (req.body ?? {}) as never);
  if (!updated) {
    res.status(404).json({ ok: false, error: 'Memory entry not found' });
    return;
  }
  res.json({ ok: true, entry: updated, memory: studioMemoryStore.getSnapshot() });
});

app.delete('/api/memory/entries/:id', (req: Request, res: Response) => {
  const id = String(req.params.id ?? '').trim();
  const removed = studioMemoryStore.deleteMemory(id);
  res.json({ ok: removed, id, memory: studioMemoryStore.getSnapshot() });
});

/* ============================================================================
 * Agent Art-Director Soul (`SOUL.md` — ~/.kabuda-lumina/SOUL.md)
 * ============================================================================ */

app.get(['/api/soul', '/api/memory/soul'], (_req: Request, res: Response) => {
  res.json({ ok: true, soul: agentSoulStore.getSnapshot() });
});

app.put(['/api/soul', '/api/memory/soul'], (req: Request, res: Response) => {
  const body = (req.body ?? {}) as { content?: string; appendRule?: string };
  if (typeof body.appendRule === 'string' && body.appendRule.trim()) {
    const soul = agentSoulStore.appendCustomRule(body.appendRule.trim());
    res.json({ ok: true, soul });
    return;
  }
  if (typeof body.content !== 'string' || !body.content.trim()) {
    sendBadRequest(res, 'SOUL.md 内容不能为空');
    return;
  }
  const soul = agentSoulStore.updateSoul(body.content);
  res.json({ ok: true, soul });
});

app.post(['/api/soul/reset', '/api/memory/soul/reset'], (_req: Request, res: Response) => {
  const soul = agentSoulStore.resetToDefault();
  res.json({ ok: true, soul });
});

/* ============================================================================
 * 404 & Global Error Handling Middleware
 * ============================================================================ */

app.use('/api', (req: Request, res: Response) => {
  res.status(404).json({
    ok: false,
    error: `Unknown BFF endpoint: ${req.method} ${req.originalUrl}`,
    message: `未找到接口：${req.method} ${req.originalUrl}`,
    code: 'NOT_FOUND',
  });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof KabudaUpstreamError) {
    const status = err.status >= 400 && err.status < 600 ? err.status : 502;
    res.status(status).json({
      ok: false,
      error: err.message,
      message: err.message,
      code: err.code,
      details: err.details,
    });
    return;
  }

  const message = err instanceof Error ? err.message : 'Internal server error';
  console.error('[lumina-bff] Unhandled error:', err);
  res.status(500).json({
    ok: false,
    error: message,
    message,
    code: 'INTERNAL_SERVER_ERROR',
  });
});

/* ============================================================================
 * Optional Production Static Frontend Serving (Desktop Electron & `npm start`)
 * ============================================================================ */

function mountStaticFrontendIfPresent(staticDir?: string): void {
  // Always expose self-hosted luxury detail fonts (`/fonts/*.woff2`) with immutable 1-year caching
  // in both production (`dist/fonts`) and dev (`public/fonts`) modes!
  const fontCandidates = [
    staticDir ? path.join(staticDir, 'fonts') : undefined,
    process.env.LUMINA_STATIC_DIR ? path.join(process.env.LUMINA_STATIC_DIR, 'fonts') : undefined,
    path.resolve(process.cwd(), 'dist', 'fonts'),
    path.resolve(process.cwd(), 'public', 'fonts'),
  ].filter((p): p is string => Boolean(p));

  for (const fontDir of fontCandidates) {
    if (existsSync(fontDir)) {
      app.use(
        '/fonts',
        express.static(fontDir, {
          maxAge: '365d',
          immutable: true,
        }),
      );
      break;
    }
  }

  const candidates = [
    staticDir,
    process.env.LUMINA_STATIC_DIR,
    path.resolve(process.cwd(), 'dist'),
  ].filter((p): p is string => Boolean(p));

  for (const dir of candidates) {
    const idxFile = path.join(dir, 'index.html');
    if (existsSync(idxFile)) {
      app.use(express.static(dir, { maxAge: '1h' }));
      app.get(/^(?!\/(?:api|mcp|fonts)(?:\/|$)).*/, (_req: Request, res: Response) => {
        res.sendFile(idxFile);
      });
      return;
    }
  }
}

/* ============================================================================
 * Server Bootstrap & Graceful Shutdown
 * ============================================================================ */

function listenOnce(
  port: number,
  host: string,
): Promise<{ server: http.Server; port: number; url: string }> {
  return new Promise((resolve, reject) => {
    const srv = app.listen(port, host, () => {
      const addr = srv.address();
      const boundPort = typeof addr === 'object' && addr ? addr.port : port;
      const publicHost = host === '0.0.0.0' ? '127.0.0.1' : host;
      const url = `http://${publicHost}:${boundPort}`;
      resolve({ server: srv, port: boundPort, url });
    });
    srv.on('error', reject);
  });
}

export async function startLuminaServer(options?: {
  port?: number;
  host?: string;
  staticDir?: string;
  fallbackToEphemeral?: boolean;
  shellVersion?: string;
  runningFromOta?: boolean;
  activeOtaVersion?: string;
  activeOtaBuild?: string;
  onRequestRestart?: () => void;
}): Promise<{ server: http.Server; port: number; url: string }> {
  otaUpdater.configureRuntime({
    currentVersion: options?.activeOtaVersion || SERVICE_VERSION,
    currentBuild: options?.activeOtaBuild || SERVICE_BUILD,
    shellVersion: options?.shellVersion || SERVICE_VERSION,
    runningFromOta: Boolean(options?.runningFromOta),
    isDesktop: process.env.LUMINA_DESKTOP === '1',
    onRequestRestart: options?.onRequestRestart,
  });

  const serveStatic =
    Boolean(options?.staticDir) ||
    process.env.LUMINA_SERVE_STATIC === '1' ||
    process.env.NODE_ENV === 'production';
  if (serveStatic) {
    mountStaticFrontendIfPresent(options?.staticDir);
  }
  const targetPort = options?.port ?? PORT;
  const targetHost = options?.host ?? '127.0.0.1';

  let started: { server: http.Server; port: number; url: string };
  try {
    started = await listenOnce(targetPort, targetHost);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (options?.fallbackToEphemeral && targetPort !== 0 && code === 'EADDRINUSE') {
      started = await listenOnce(0, targetHost);
    } else {
      throw err;
    }
  }

  activeServerPort = started.port;
  activeServerBaseUrl = started.url;
  workspaceAssetStore.setActiveApiBaseUrl(started.url);
  writeMcpRuntimeFile({
    port: started.port,
    host: targetHost,
    token: activeMcpToken,
  });

  const status = kabudaClient.getStatus();
  const modeLabel = status.configured ? 'LIVE (Kabuda Gateway)' : 'UNBOUND (Waiting for Login)';
  console.log(
    `[kabuda-lumina-bff] Listening on ${started.url} | mcp=${started.url}/mcp | mode=${modeLabel} | gateway=${status.baseUrl} | config=${activeAuthSource}`,
  );
  return started;
}

if (process.env.LUMINA_NO_AUTO_LISTEN !== '1') {
  void startLuminaServer({ port: PORT, host: '0.0.0.0' }).then(({ server }) => {
    const shutdown = (signal: string) => {
      console.log(`[kabuda-lumina-bff] Received ${signal}, shutting down cleanly...`);
      server.close(() => {
        process.exit(0);
      });
    };
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  });
}

export { app, kabudaClient };
