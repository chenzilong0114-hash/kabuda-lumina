/**
 * Kabuda Lumina — Stateless Self-Healing Streamable HTTP MCP Server (JSON-RPC 2.0)
 *
 * Designed as an enterprise-grade AI visual creation & asset collection carrier for:
 * - Feishu (飞书) + OpenClaw / DSH / Codex automation pipelines
 * - Antigravity, Claude Code, Cursor, Windsurf, and custom MCP agents
 *
 * Architectural Highlights:
 * - 100% Stateless Streamable HTTP (`POST/GET/DELETE /mcp`) — NEVER returns 404 on
 *   stale `Mcp-Session-Id` after app restart or new conversations!
 * - Persistent Bearer token stored in `kabuda.config.json` + runtime discovery file
 *   `~/.kabuda-lumina/mcp-runtime.json`.
 * - Every generated image is persisted as a real disk file under
 *   `~/.kabuda-lumina/workspace-assets/`, pushed live to the open Kabuda Lumina Flow
 *   Waterfall UI over SSE, AND returned with `localFilePath`, `localUrl`, and optional
 *   `publicImageUrl` for instant Feishu message card / Bitable backfill!
 */

import { timingSafeEqual } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type {
  DetailChannelStyle,
  EcommercePlatform,
  StudioLightingPreset,
  StudioMemoryCategory,
  SuiteRole,
  VisualStyleId,
} from '../src/types/document';
import {
  buildDirector3DPrompt,
  buildDirector3DTitleZh,
  createDefaultDirector3DSettings,
  normalizeLens,
  type Director3DAperture,
  type Director3DCameraBody,
  type Director3DFilmProfile,
  type Director3DMode,
  type Director3DSettings,
} from '../src/services/director3dPrompt';
import { agentSoulStore } from './agentSoulStore';
import type { LuminaAgentHarness } from './agentHarness';
import { generateDetailPageStream, exportDetailPageToPng } from './detailPageEngine';
import type { KabudaClient } from './kabudaClient';
import { getPublicModelCatalog } from './modelRouter';
import { studioMemoryStore } from './studioMemoryStore';
import { workspaceAssetStore } from './workspaceAssetStore';

const MCP_PROTOCOL_VERSION = '2025-03-26';
const SERVER_INFO = {
  name: 'kabuda-lumina',
  version: '1.3.0',
};

export const KABUDA_LUMINA_MCP_RULES = `# Kabuda Lumina MCP 操作与飞书/智能体联调规范 (v1.3.0)

1. **核心定位（AI 视觉创作与资产载体）**
   - Kabuda Lumina 既支持自由单图/多图瀑布流创作（类似 Google Flow），也支持全行业电商 5 张主图套图与 6 屏满幅详情页。
   - 所有通过 MCP 生成的图片都会**实时落地到本机磁盘**（\`localFilePath\`）、**实时推送到客户端瀑布流界面**，并可选择同步生成 \`publicImageUrl\` 便于飞书多维表格/机器人直接收集回填。

2. **飞书 + OpenClaw / DSH / Codex 标准联动流程**
   - 第 1 步：收到飞书群/多维表格里的生图需求或参考图后，先调用 \`get_studio_status\` 确认余额与在线状态。
   - 第 2 步：
     - 单张/多张创意图、海报、透明底素材：调用 \`generate_image\`（支持 \`referenceImages\` 传入本机路径、URL 或已有 \`assetId\`；开启 \`transparent: true\` 可直出免抠透明底 PNG）。
     - 电商主图套图（最多 5 张）：调用 \`generate_ecommerce_suite\`，传入商品参考图路径/URL，自动识品并并发出图。
     - 电商 6 屏详情页：调用 \`generate_detail_page\`，传入 \`exportPng: true\` 可直接输出高清长图或 6 屏切片 PNG 文件路径。
   - 第 3 步：收集回填 — 工具返回每张图的 \`assetId\`、\`localFilePath\`（本机绝对路径，可直接上传飞书云盘/消息附件）、\`localUrl\` 与 \`publicImageUrl\`（传入 \`returnPublicUrl: true\` 时返回公网直链，便于飞书卡片/多维表格直接写入）。
   - 第 4 步：随时可调用 \`list_assets\` / \`get_asset\` 检索历史生成资产并批量回填。

3. **人民币 \`¥\` 透明模型选型（直连 Kabuda AI 网关）**
   - \`banana-3\`（约 ¥0.27/张，推荐主力）：2K/4K 商业摄影、高一致性多参考图（最多 14 张）、支持原生透明底 PNG。
   - \`gpt-image-2.6-sunburst-特价\`（约 ¥0.09/张）：高速 4K 变体与批量多方案探索，性价比极高。
   - \`tt-image-2.6\`（约 ¥0.065/张）：透明底 PNG 道具、电商标签元素与文字海报，支持最多 16 张参考图。
   - \`doubao-seedream-5-5-261028\`（约 ¥0.33/张）：新中式、玉石翡翠、古法金与东方美学氛围大片。
   - \`muse-image\`（约 ¥0.10/张）：超宽幅横幅 Banner。

4. **安全约束**
   - 严禁在飞书消息、终端日志或对话回复中打印完整 Kabuda API Key 或 MCP Bearer Token。
`;

interface McpToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  execute: (args: Record<string, unknown>) => Promise<unknown>;
}

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

function safeTokenEquals(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

function extractBearerToken(req: Request): string {
  const auth = String(req.headers.authorization ?? '').trim();
  if (/^Bearer\s+/i.test(auth)) {
    return auth.replace(/^Bearer\s+/i, '').trim();
  }
  const qToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  return qToken;
}

function resolveRefImages(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !item.trim()) continue;
    const resolved = workspaceAssetStore.resolveImageInput(item);
    if (resolved) out.push(resolved);
  }
  return out;
}

export interface CreateMcpRouterOptions {
  kabudaClient: KabudaClient;
  agentHarness: LuminaAgentHarness;
  getToken: () => string;
  getServerInfo: () => {
    mcpUrl: string;
    apiBaseUrl: string;
    port: number;
    userName: string;
  };
}

export function createLuminaMcpRouter(options: CreateMcpRouterOptions): Router {
  const { kabudaClient, agentHarness } = options;

  const tools: McpToolDef[] = [
    {
      name: 'get_studio_status',
      description:
        '查询 Kabuda Lumina 运行状态、Kabuda AI 账号余额（人民币 ¥）、MCP 端点、本地资产目录路径与已保存图片数量。',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      execute: async () => {
        const status = kabudaClient.getStatus();
        const bal = await kabudaClient.getBalance().catch(() => null);
        const info = options.getServerInfo();
        const assets = workspaceAssetStore.listAssets({ limit: 300 });
        const soul = agentSoulStore.getSnapshot();
        return {
          ok: true,
          service: 'kabuda-lumina',
          version: SERVER_INFO.version,
          mcpUrl: info.mcpUrl,
          apiBaseUrl: info.apiBaseUrl,
          assetsDirectory: workspaceAssetStore.getAssetsDirectory(),
          soulFilePath: soul.filePath,
          soulRoleTitleZh: soul.roleTitleZh,
          totalAssets: assets.length,
          kabudaGateway: {
            configured: status.configured,
            origin: status.origin,
            mode: bal?.mode ?? (status.configured ? 'live' : 'mock'),
            userLabel: bal?.userLabel || info.userName || '未登录',
            balanceCny: bal?.mode === 'live' ? bal.balance : null,
            usedCny: bal?.mode === 'live' ? bal.quotaUsed ?? 0 : null,
          },
        };
      },
    },
    {
      name: 'get_lumina_rules',
      description:
        '获取 Kabuda Lumina MCP 完整操作规范、模型人民币选型指南以及飞书 + OpenClaw/DSH/Codex 图片生成与收集回填最佳实践。',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      execute: async () => KABUDA_LUMINA_MCP_RULES,
    },
    {
      name: 'get_agent_soul',
      description:
        '读取 Kabuda Lumina 持久化美工灵魂档案 SOUL.md（~/.kabuda-lumina/SOUL.md），包含资深 4A 电商美工总监在主图拍摄、详情页 6 屏排版与 AI 对话上的完整审美与转化宪法。',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      execute: async () => ({
        ok: true,
        soul: agentSoulStore.getSnapshot(),
      }),
    },
    {
      name: 'update_agent_soul',
      description:
        '追加一条店铺专属美工规则或更新本机 SOUL.md（~/.kabuda-lumina/SOUL.md），保存后主图拍摄、详情页排版与 AI 对话立即全局生效。',
      inputSchema: {
        type: 'object',
        properties: {
          appendRule: {
            type: 'string',
            description: '向 SOUL.md 末尾店铺专属准则追加一条规则（推荐，保留原宪法结构）',
          },
          content: {
            type: 'string',
            description: '可选：完整覆写 SOUL.md 的 Markdown 全文',
          },
          resetToDefault: {
            type: 'boolean',
            description: '设为 true 时恢复内置 4A 电商美工总监默认版 SOUL.md',
          },
        },
        additionalProperties: false,
      },
      execute: async (args) => {
        if (args.resetToDefault === true) {
          return { ok: true, soul: agentSoulStore.resetToDefault() };
        }
        if (typeof args.appendRule === 'string' && args.appendRule.trim()) {
          return { ok: true, soul: agentSoulStore.appendCustomRule(args.appendRule.trim()) };
        }
        if (typeof args.content === 'string' && args.content.trim()) {
          return { ok: true, soul: agentSoulStore.updateSoul(args.content) };
        }
        return { ok: true, soul: agentSoulStore.getSnapshot() };
      },
    },
    {
      name: 'list_models',
      description: '列出 Kabuda Lumina 可用的全部生图与多模态识品模型及其人民币单价、参考图上限与适用场景。',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      execute: async () => ({
        ok: true,
        models: getPublicModelCatalog(),
      }),
    },
    {
      name: 'generate_image',
      description:
        '自由单图或批量生成 1~4 张高清商业图片（同步显示在 Kabuda Lumina 瀑布流画廊并落盘为本机文件）。支持传入本机参考图路径/URL/assetId、透明底 PNG、光影预设与公网回填直链。非常适合飞书机器人、OpenClaw、DSH、Codex 批量出图与收集回填。',
      inputSchema: {
        type: 'object',
        properties: {
          prompt: {
            type: 'string',
            description: '生图提示词（支持中英文，描述主体、构图、材质、光影与氛围）',
          },
          model: {
            type: 'string',
            description:
              '生图模型，默认 banana-3；可选 gpt-image-2.6-sunburst-特价、tt-image-2.6、doubao-seedream-5-5-261028、muse-image',
          },
          aspectRatio: {
            type: 'string',
            enum: ['1:1', '3:4', '4:3', '4:5', '9:16', '16:9'],
            description: '画面比例，默认 3:4',
          },
          resolution: {
            type: 'string',
            enum: ['1K', '2K', '4K'],
            description: '输出分辨率，默认 2K',
          },
          count: {
            type: 'integer',
            minimum: 1,
            maximum: 4,
            description: '一次生成张数（1-4），默认 1',
          },
          transparent: {
            type: 'boolean',
            description: '是否生成原生透明底免抠 PNG（banana-3 / tt-image-2.6 / gpt-image-2.6 支持）',
          },
          lightingPreset: {
            type: 'string',
            enum: ['none', 'natural_raking', 'luxury_softbox', 'sunlit_dappled', 'crisp_editorial'],
            description: '商业影棚布光预设，默认 none（自由风格）',
          },
          referenceImages: {
            type: 'array',
            items: { type: 'string' },
            description: '可选参考图列表：支持本机文件绝对路径、http(s) URL、data URL 或已有 assetId（ast_...）',
          },
          title: {
            type: 'string',
            description: '自定义图片标题（显示在瀑布流卡片和资产库中）',
          },
          tags: {
            type: 'array',
            items: { type: 'string' },
            description: '资产分类标签（如 ["飞书任务", "夏日海报"]），方便后续按标签批量收集回填',
          },
          callerLabel: {
            type: 'string',
            description: '来源标识（如 "Feishu / OpenClaw"、"Codex"、"DSH"）',
          },
          returnPublicUrl: {
            type: 'boolean',
            description: '是否同步上传至 Kabuda 媒体直链并返回 publicImageUrl（便于飞书多维表格/卡片直接回填，默认 false）',
          },
        },
        required: ['prompt'],
      },
      execute: async (args) => {
        const prompt = String(args.prompt ?? '').trim();
        if (!prompt) throw new Error('prompt 不能为空');
        const model = typeof args.model === 'string' && args.model.trim() ? args.model.trim() : 'banana-3';
        const aspectRatio = typeof args.aspectRatio === 'string' ? args.aspectRatio : '3:4';
        const resolution =
          args.resolution === '1K' || args.resolution === '4K' ? args.resolution : '2K';
        const count = Math.min(Math.max(1, Number(args.count ?? 1) || 1), 4);
        const transparent = Boolean(args.transparent);
        const lightingPreset =
          typeof args.lightingPreset === 'string'
            ? (args.lightingPreset as StudioLightingPreset | 'none')
            : 'none';
        const refImageDataUrls = resolveRefImages(args.referenceImages);
        const callerLabel =
          typeof args.callerLabel === 'string' && args.callerLabel.trim()
            ? args.callerLabel.trim()
            : 'MCP Agent';
        const tags = Array.isArray(args.tags)
          ? args.tags.map((x) => String(x).trim()).filter(Boolean)
          : [];
        const returnPublicUrl = Boolean(args.returnPublicUrl);

        const result = await kabudaClient.generateFlowImages({
          prompt,
          model,
          aspectRatio,
          resolution,
          count,
          transparent,
          lightingPreset,
          refImageDataUrls,
        });

        const savedAssets = [];
        for (let i = 0; i < result.images.length; i += 1) {
          const img = result.images[i]!;
          let publicImageUrl: string | undefined;
          if (returnPublicUrl) {
            publicImageUrl = await kabudaClient
              .uploadMedia(img.imageUrl, `lumina_mcp_${Date.now()}_${i}.png`)
              .catch(() => undefined);
          }
          const baseTitle =
            typeof args.title === 'string' && args.title.trim()
              ? args.title.trim()
              : prompt.slice(0, 26);
          const rec = workspaceAssetStore.saveImageAsset({
            imageDataUrl: img.imageUrl,
            title: result.images.length > 1 ? `${baseTitle} #${i + 1}` : baseTitle,
            prompt,
            model: result.model,
            aspectRatio,
            resolution,
            transparent,
            source: 'mcp',
            callerLabel,
            kind: 'flow_single',
            costCny: Number((result.costCny / result.images.length).toFixed(4)),
            latencySec: result.latencySec,
            publicImageUrl,
            tags: ['MCP', ...tags],
          });
          savedAssets.push({
            assetId: rec.id,
            title: rec.title,
            localFilePath: rec.localFilePath,
            localUrl: rec.filePathUrl,
            publicImageUrl: rec.publicImageUrl,
            width: rec.width,
            height: rec.height,
            bytes: rec.bytes,
            aspectRatio: rec.aspectRatio,
            transparent: rec.transparent,
          });
        }

        const bal = await kabudaClient.getBalance().catch(() => null);
        return {
          ok: true,
          model: result.model,
          count: savedAssets.length,
          costCny: result.costCny,
          latencySec: result.latencySec,
          balanceCny: bal?.mode === 'live' ? bal.balance : null,
          assets: savedAssets,
        };
      },
    },
    {
      name: 'analyze_product',
      description:
        '使用 Gem 4 Neon 对商品实拍图（支持多角度本机路径/URL/assetId）进行跨行业识品，返回品类、材质工艺卖点、视觉一致性锚点与推荐套图文案。',
      inputSchema: {
        type: 'object',
        properties: {
          imagePaths: {
            type: 'array',
            items: { type: 'string' },
            description: '商品实拍参考图路径、URL 或 assetId（1~6 张）',
          },
          userHint: {
            type: 'string',
            description: '商家补充说明（品牌、价格、人群、核心卖点等）',
          },
        },
        required: ['imagePaths'],
      },
      execute: async (args) => {
        const refs = resolveRefImages(args.imagePaths);
        if (refs.length === 0) throw new Error('请至少提供 1 张有效的商品参考图路径或 URL');
        const out = await kabudaClient.analyzeProduct({
          imageDataUrl: refs[0]!,
          referenceImageUrls: refs,
          hintText: typeof args.userHint === 'string' ? args.userHint : undefined,
        });
        return {
          ok: true,
          model: out.model,
          costCny: out.costCny,
          latencySec: out.latencySec,
          brief: out.brief,
        };
      },
    },
    {
      name: 'generate_ecommerce_suite',
      description:
        '一键生成商业电商主图套图（支持 1~5 张：主图封面/细节特写/上身场景/礼盒氛围/卖点海报），自动识品并保持高商品一致性，成片自动落盘并推送至客户端。',
      inputSchema: {
        type: 'object',
        properties: {
          productImages: {
            type: 'array',
            items: { type: 'string' },
            description: '商品实拍参考图（本机路径、URL 或 assetId，1~6 张）',
          },
          productName: { type: 'string', description: '商品名称（可选，未传时自动 VLM 识品）' },
          platform: {
            type: 'string',
            enum: ['taobao_1_1', 'xiaohongshu_3_4', 'amazon_white', 'douyin_9_16'],
            description: '目标电商平台与比例，默认 xiaohongshu_3_4',
          },
          styleId: {
            type: 'string',
            enum: ['natural_morning', 'oriental_jade', 'cartier_warm', 'obsidian_luxury'],
            description: '视觉风格预设，默认 natural_morning',
          },
          roles: {
            type: 'array',
            items: {
              type: 'string',
              enum: ['hero_cover', 'macro_detail', 'model_wearing', 'gift_scene', 'promo_poster'],
            },
            description: '要生成的套图角色列表，默认生成前 3 张核心图（hero_cover, macro_detail, model_wearing），也可传全部 5 张',
          },
          lightingPreset: {
            type: 'string',
            enum: ['natural_raking', 'luxury_softbox', 'sunlit_dappled', 'crisp_editorial'],
          },
          userHint: { type: 'string', description: '额外需求说明（色调、背景、人群等）' },
          callerLabel: { type: 'string' },
          returnPublicUrl: { type: 'boolean' },
        },
        required: ['productImages'],
      },
      execute: async (args) => {
        const refs = resolveRefImages(args.productImages);
        if (refs.length === 0) throw new Error('请至少提供 1 张有效的商品参考图');

        const analyzed = await kabudaClient.analyzeProduct({
          imageDataUrl: refs[0]!,
          referenceImageUrls: refs,
          hintText: typeof args.userHint === 'string' ? args.userHint : undefined,
        });

        const platform: EcommercePlatform =
          args.platform === 'taobao_1_1' ||
          args.platform === 'amazon_white' ||
          args.platform === 'douyin_9_16'
            ? args.platform
            : 'xiaohongshu_3_4';
        const styleId: VisualStyleId =
          args.styleId === 'oriental_jade' ||
          args.styleId === 'cartier_warm' ||
          args.styleId === 'obsidian_luxury'
            ? args.styleId
            : 'natural_morning';
        const lightingPreset: StudioLightingPreset =
          args.lightingPreset === 'luxury_softbox' ||
          args.lightingPreset === 'sunlit_dappled' ||
          args.lightingPreset === 'crisp_editorial'
            ? args.lightingPreset
            : 'natural_raking';

        const brief = {
          ...analyzed.brief,
          productName:
            typeof args.productName === 'string' && args.productName.trim()
              ? args.productName.trim()
              : analyzed.brief.productName,
          platform,
          styleId,
          lightingPreset,
          referenceImageUrls: refs,
        };

        const roles: SuiteRole[] =
          Array.isArray(args.roles) && args.roles.length > 0
            ? (args.roles.map(String) as SuiteRole[])
            : ['hero_cover', 'macro_detail', 'model_wearing'];

        const suite = await kabudaClient.generateSuite({
          brief,
          roles,
          resolution: '2K',
        });

        const callerLabel =
          typeof args.callerLabel === 'string' && args.callerLabel.trim()
            ? args.callerLabel.trim()
            : 'MCP E-Commerce';
        const returnPublicUrl = Boolean(args.returnPublicUrl);
        const aspect =
          brief.platform === 'taobao_1_1' || brief.platform === 'amazon_white'
            ? '1:1'
            : brief.platform === 'douyin_9_16'
              ? '9:16'
              : '3:4';

        const saved = [];
        for (const page of suite.pages) {
          let publicImageUrl: string | undefined;
          if (returnPublicUrl) {
            publicImageUrl = await kabudaClient
              .uploadMedia(page.backdropImageUrl, `suite_${page.role}.png`)
              .catch(() => undefined);
          }
          const rec = workspaceAssetStore.saveImageAsset({
            imageDataUrl: page.backdropImageUrl,
            title: `${brief.productName} · ${page.pageTitle}`,
            prompt: page.promptUsed,
            model: suite.model,
            aspectRatio: aspect,
            resolution: '2K',
            source: 'mcp',
            callerLabel,
            kind: 'suite_page',
            costCny: Number((suite.costCny / Math.max(1, suite.pages.length)).toFixed(4)),
            latencySec: suite.latencySec,
            publicImageUrl,
            tags: ['MCP', '电商套图', page.role, brief.productName],
          });
          saved.push({
            assetId: rec.id,
            role: page.role,
            title: rec.title,
            localFilePath: rec.localFilePath,
            localUrl: rec.filePathUrl,
            publicImageUrl: rec.publicImageUrl,
            width: rec.width,
            height: rec.height,
          });
        }

        return {
          ok: true,
          productName: brief.productName,
          industryLabel: brief.industryLabel,
          totalCostCny: Number((analyzed.costCny + suite.costCny).toFixed(4)),
          latencySec: Number((analyzed.latencySec + suite.latencySec).toFixed(2)),
          assets: saved,
        };
      },
    },
    {
      name: 'generate_detail_page',
      description:
        '一键生成 6 屏淘宝/天猫或抖音满幅商业详情页（图片生成 + HTML 精密排版），可选 exportPng=true 直接渲染为 1500px Retina 长图或 6 屏独立 PNG 文件落盘，便于飞书回填。',
      inputSchema: {
        type: 'object',
        properties: {
          productImages: {
            type: 'array',
            items: { type: 'string' },
            description: '商品实拍参考图（本机路径、URL 或 assetId）',
          },
          productName: { type: 'string' },
          channel: {
            type: 'string',
            enum: ['taobao_tmall', 'douyin_xhs'],
            description: '电商渠道风格，默认 taobao_tmall',
          },
          userInstruction: { type: 'string', description: '详情页文案或设计要求' },
          exportPng: {
            type: 'boolean',
            description: '是否同步用无头浏览器渲染为 Retina 切片 PNG 并落盘（默认 true）',
          },
          exportMode: {
            type: 'string',
            enum: ['slices', 'long'],
            description: '导出切片（6 屏独立 PNG）或单张完整长图，默认 slices',
          },
          callerLabel: { type: 'string' },
          returnPublicUrl: { type: 'boolean' },
        },
        required: ['productImages'],
      },
      execute: async (args) => {
        const refs = resolveRefImages(args.productImages);
        if (refs.length === 0) throw new Error('请至少提供 1 张有效的商品参考图');

        const analyzed = await kabudaClient.analyzeProduct({
          imageDataUrl: refs[0]!,
          referenceImageUrls: refs,
          hintText: typeof args.userInstruction === 'string' ? args.userInstruction : undefined,
        });
        const brief = {
          ...analyzed.brief,
          productName:
            typeof args.productName === 'string' && args.productName.trim()
              ? args.productName.trim()
              : analyzed.brief.productName,
          referenceImageUrls: refs,
        };
        const channel: DetailChannelStyle =
          args.channel === 'douyin_xhs' ? 'douyin_xhs' : 'taobao_tmall';

        let finalResult: {
          html: string;
          photos: Array<{ slotKey: string; imageUrl?: string }>;
          modules: Array<{ id: string; titleZh: string }>;
          totalCostCny: number;
          totalLatencySec: number;
        } | null = null;

        await generateDetailPageStream(
          kabudaClient,
          {
            brief,
            channel,
            lightingPreset: 'natural_raking',
            userInstruction:
              typeof args.userInstruction === 'string' ? args.userInstruction : undefined,
          },
          {
            send(event: string, data: unknown) {
              if (event === 'done' && data && typeof data === 'object') {
                const payload = data as {
                  html: string;
                  photos: Array<{ slotKey: string; imageUrl?: string }>;
                  modules: Array<{ id: string; titleZh: string }>;
                  totalCostCny: number;
                  totalLatencySec: number;
                };
                finalResult = payload;
              }
            },
          },
        );

        if (!finalResult) {
          throw new Error('详情页生成未返回完成事件');
        }
        const done = finalResult as {
          html: string;
          photos: Array<{ slotKey: string; imageUrl?: string }>;
          modules: Array<{ id: string; titleZh: string }>;
          totalCostCny: number;
          totalLatencySec: number;
        };

        const callerLabel =
          typeof args.callerLabel === 'string' && args.callerLabel.trim()
            ? args.callerLabel.trim()
            : 'MCP Detail Page';
        const doExport = args.exportPng !== false;
        const exportMode = args.exportMode === 'long' ? 'long' : 'slices';
        const returnPublicUrl = Boolean(args.returnPublicUrl);
        const savedSlices = [];

        if (doExport) {
          const exported = await exportDetailPageToPng({
            html: done.html,
            photos: done.photos,
            mode: exportMode,
          });
          const exportedItems: Array<{
            id: string;
            titleZh: string;
            imageDataUrl: string;
            width: number;
            height: number;
          }> =
            exported.mode === 'long' && exported.longImageDataUrl
              ? [
                  {
                    id: 'full_long',
                    titleZh: '完整长图',
                    imageDataUrl: exported.longImageDataUrl,
                    width: exported.width ?? 1500,
                    height: exported.height ?? 7200,
                  },
                ]
              : (exported.slices ?? []);

          for (const item of exportedItems) {
            let publicImageUrl: string | undefined;
            if (returnPublicUrl) {
              publicImageUrl = await kabudaClient
                .uploadMedia(item.imageDataUrl, `detail_${item.id}.png`)
                .catch(() => undefined);
            }
            const rec = workspaceAssetStore.saveImageAsset({
              imageDataUrl: item.imageDataUrl,
              title: `${brief.productName} · 详情页 ${item.titleZh || item.id}`,
              prompt: `6-screen detail page (${channel}) · ${item.id}`,
              model: 'banana-3 + gem-4-neon',
              aspectRatio: '3:4',
              resolution: '2K',
              source: 'mcp',
              callerLabel,
              kind: 'detail_page',
              publicImageUrl,
              tags: ['MCP', '详情页', channel, brief.productName],
            });
            savedSlices.push({
              assetId: rec.id,
              sliceId: item.id,
              localFilePath: rec.localFilePath,
              localUrl: rec.filePathUrl,
              publicImageUrl: rec.publicImageUrl,
              width: item.width,
              height: item.height,
            });
          }
        }

        return {
          ok: true,
          productName: brief.productName,
          channel,
          modules: done.modules,
          totalCostCny: Number((analyzed.costCny + done.totalCostCny).toFixed(4)),
          totalLatencySec: done.totalLatencySec,
          exportedAssets: savedSlices,
        };
      },
    },
    {
      name: 'extract_brand_dna',
      description: '从 1~6 张品牌海报、KV 参考图或页面截图中提取结构化品牌视觉 DNA（色板、构图网格、视觉锤、文案语调与禁用规范）。',
      inputSchema: {
        type: 'object',
        properties: {
          referenceImages: {
            type: 'array',
            items: { type: 'string' },
            description: '参考 KV 图本机路径、URL 或 assetId',
          },
          brandNameHint: { type: 'string', description: '品牌名提示（可选）' },
        },
        required: ['referenceImages'],
      },
      execute: async (args) => {
        const refs = resolveRefImages(args.referenceImages);
        if (refs.length === 0) throw new Error('请至少提供 1 张有效的品牌 KV 参考图');
        const out = await kabudaClient.extractBrandDna({
          referenceImageUrls: refs,
          brandNameHint: typeof args.brandNameHint === 'string' ? args.brandNameHint : undefined,
        });
        return {
          ok: true,
          model: out.model,
          costCny: out.costCny,
          brandDna: out.brandDna,
        };
      },
    },
    {
      name: 'run_autonomous_mission',
      description:
        '【推荐·全自动电商视觉闭环引擎】只需发一句完整目标（如“拆解观夏风格，给这个商品做3张主图并自动质检修复，再出6屏详情页”），Lumina 会在内部自动规划多步任务、载入本机店铺长期记忆、循环执行生图与视觉打分、不合格自动重绘修复并控制人民币预算上限，直到验收交付才返回全部成片路径与公网回填直链！',
      inputSchema: {
        type: 'object',
        properties: {
          goal: { type: 'string', description: '完整的自然语言任务目标' },
          productImages: {
            type: 'array',
            items: { type: 'string' },
            description: '可选参考图/商品原图（本机路径、URL 或 assetId）',
          },
          maxBudgetCny: {
            type: 'number',
            description: '单次闭环任务最高人民币预算上限（默认读取本机店铺记忆或 ¥3.5）',
          },
          qualityThreshold: {
            type: 'integer',
            description: '视觉验收及格分（60-98，默认 85；低于此分自动重绘修复）',
          },
          waitForCompletion: {
            type: 'boolean',
            description: '是否等待整套闭环任务执行完成或触发人工断点后再返回（默认 true）',
          },
          returnPublicUrls: {
            type: 'boolean',
            description: '是否自动为每张交付成片生成公网回填直链（飞书多维表格/卡片推荐 true）',
          },
          callerLabel: {
            type: 'string',
            description: '来源标识（如 "飞书 / OpenClaw"、"Codex"、"DSH"）',
          },
        },
        required: ['goal'],
      },
      execute: async (args) => {
        const goal = String(args.goal ?? '').trim();
        if (!goal) throw new Error('goal 不能为空');
        const refs = resolveRefImages(args.productImages);
        const started = agentHarness.startRun({
          goal,
          maxBudgetCny: typeof args.maxBudgetCny === 'number' ? args.maxBudgetCny : undefined,
          qualityThreshold:
            typeof args.qualityThreshold === 'number' ? args.qualityThreshold : undefined,
          callerLabel:
            typeof args.callerLabel === 'string' && args.callerLabel.trim()
              ? args.callerLabel.trim()
              : 'MCP 智能体',
          returnPublicUrls: args.returnPublicUrls !== false,
          context: {
            referenceImageUrls: refs,
          },
        });

        if (args.waitForCompletion === false) {
          return { ok: true, runId: started.id, run: started };
        }

        await agentHarness.waitForTerminalOrPause(started.id, 420_000);
        const report = agentHarness.getRunFullReport(started.id);
        return {
          ok: report?.run.status !== 'failed',
          runId: started.id,
          ...(report ?? { run: agentHarness.getRunView(started.id) }),
        };
      },
    },
    {
      name: 'get_mission_status',
      description:
        '查询指定全自动视觉任务的执行进度、验收得分与交付成片；若任务处于等待补充状态（paused_for_user），也可传入 resumeReply / uploadedImages / addBudgetCny 直接继续完成。',
      inputSchema: {
        type: 'object',
        properties: {
          runId: { type: 'string', description: '任务 ID（省略则返回最近任务列表）' },
          resumeReply: { type: 'string', description: '从断点续跑时的文字补充说明' },
          uploadedImages: {
            type: 'array',
            items: { type: 'string' },
            description: '从断点续跑时补传的商品参考图路径或 URL',
          },
          addBudgetCny: { type: 'number', description: '预算不足暂停时追加的人民币预算' },
          waitForCompletion: { type: 'boolean', description: '续跑后是否等待完成' },
        },
      },
      execute: async (args) => {
        const runId = typeof args.runId === 'string' ? args.runId.trim() : '';
        if (!runId) {
          return { ok: true, runs: agentHarness.listRuns(15) };
        }
        if (args.resumeReply || args.uploadedImages || typeof args.addBudgetCny === 'number') {
          const refs = resolveRefImages(args.uploadedImages);
          agentHarness.resumeRun(runId, {
            userReply: typeof args.resumeReply === 'string' ? args.resumeReply : undefined,
            uploadedImageDataUrls: refs.length > 0 ? refs : undefined,
            addBudgetCny: typeof args.addBudgetCny === 'number' ? args.addBudgetCny : undefined,
          });
          if (args.waitForCompletion !== false) {
            await agentHarness.waitForTerminalOrPause(runId, 420_000);
          }
        }
        const report = agentHarness.getRunFullReport(runId);
        if (!report) throw new Error(`未找到闭环任务：${runId}`);
        return { ok: true, ...report };
      },
    },
    {
      name: 'get_studio_memory',
      description:
        '读取 Kabuda Lumina 本机持久化电商记忆库（店铺档案、审美偏好、视觉红线、比例规则、历史质检避坑经验与近期 SKU 交付记录）。',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      execute: async () => ({
        ok: true,
        memory: studioMemoryStore.getSnapshot(),
      }),
    },
    {
      name: 'save_studio_memory',
      description:
        '向 Kabuda Lumina 本机长期电商记忆库写入一条永久规则或更新店铺档案（后续全部出图、质检与闭环任务都会自动遵守）。',
      inputSchema: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            enum: ['preference', 'avoid', 'proportion', 'brand_rule', 'qa_lesson'],
            description: '记忆分类：审美偏好 / 视觉红线 / 比例规则 / 品牌规范 / 质检避坑',
          },
          contentZh: { type: 'string', description: '中文记忆规则内容' },
          promptDirectiveEn: { type: 'string', description: '可选对应的英文生图约束指令' },
          pinned: { type: 'boolean', description: '是否置顶常驻生效（默认 true）' },
          tags: { type: 'array', items: { type: 'string' } },
        },
        required: ['contentZh'],
      },
      execute: async (args) => {
        const entry = studioMemoryStore.addMemory({
          category: (typeof args.category === 'string'
            ? args.category
            : 'preference') as StudioMemoryCategory,
          contentZh: String(args.contentZh ?? ''),
          promptDirectiveEn:
            typeof args.promptDirectiveEn === 'string' ? args.promptDirectiveEn : undefined,
          source: 'user_explicit',
          pinned: args.pinned !== false,
          tags: Array.isArray(args.tags) ? args.tags.map(String) : ['MCP记忆'],
        });
        return { ok: true, entry };
      },
    },
    {
      name: 'director_3d_shoot',
      description:
        '使用 Kabuda Lumina 3D 导演台对已有图片进行物理级 3D 重打光（主光+轮廓光方位角/俯仰角/亮度/色温）或 3D 换机位（水平环绕/俯仰/拍摄距离/镜头焦段），或机位+打光联动生成新成片，自动落盘并返回本机路径与公网直链。',
      inputSchema: {
        type: 'object',
        properties: {
          sourceImage: {
            type: 'string',
            description: '源图片的 assetId（如 ast_...）、本机绝对路径、HTTP URL 或 data URL',
          },
          mode: {
            type: 'string',
            enum: ['lighting', 'camera', 'both'],
            description: '模式：lighting（仅3D重打光）/ camera（仅3D换机位）/ both（机位+打光联动）',
          },
          lightAzimuth: { type: 'number', description: '主光水平角 -180..180（0=正面，-90=左，90=右，-180=背光）' },
          lightElevation: { type: 'number', description: '主光俯仰角 -90..90' },
          lightBrightness: { type: 'number', description: '主光强度 0..100' },
          lightColor: { type: 'string', description: '主光颜色 Hex（如 #fff2dc）' },
          rimLight: { type: 'boolean', description: '是否启用独立轮廓背光' },
          rimAzimuth: { type: 'number', description: '轮廓光水平角 -180..180' },
          rimElevation: { type: 'number', description: '轮廓光俯仰角 -90..90' },
          rimColor: { type: 'string', description: '轮廓光颜色 Hex（如 #72a7ff）' },
          cameraAzimuth: { type: 'number', description: '相机水平环绕角 -180..180' },
          cameraElevation: { type: 'number', description: '相机垂直俯仰角 -80..80' },
          cameraDistance: { type: 'number', description: '拍摄距离 2..10（默认 4.8，越小越近景）' },
          lens: {
            type: 'string',
            enum: ['wide24', 'street35', 'standard50', 'portrait85', 'macro105'],
            description: '镜头焦段 24/35/50/85/105mm',
          },
          cameraBody: {
            type: 'string',
            enum: ['hasselblad_x2d', 'phaseone_iq4', 'leica_sl3', 'sony_a7rv', 'arri_alexa35', 'fuji_gfx100'],
            description: '相机机身（如 hasselblad_x2d / leica_sl3 / arri_alexa35）',
          },
          aperture: {
            type: 'string',
            enum: ['f1.4', 'f2.0', 'f2.8', 'f5.6', 'f11'],
            description: '光圈景深',
          },
          filmProfile: {
            type: 'string',
            enum: ['studio_true', 'kodak_portra', 'fuji_classic', 'leica_editorial', 'cinema_clean'],
            description: '色彩科学 / 胶片风格',
          },
          smartDesc: { type: 'string', description: '可选额外光影/氛围描述' },
          aspectRatio: { type: 'string', enum: ['1:1', '3:4', '4:3', '9:16', '16:9'] },
          resolution: { type: 'string', enum: ['1K', '2K', '4K'] },
          model: { type: 'string', description: '生图模型，默认 banana-3' },
          returnPublicUrl: { type: 'boolean' },
        },
        required: ['sourceImage'],
      },
      execute: async (args) => {
        const rawSource = String(args.sourceImage ?? '').trim();
        const resolved =
          (rawSource.startsWith('ast_') ? workspaceAssetStore.readAssetAsDataUrl(rawSource) : null) ||
          workspaceAssetStore.resolveImageInput(rawSource);
        if (!resolved) {
          throw new Error(`找不到源图片：${rawSource}`);
        }
        const defaults = createDefaultDirector3DSettings();
        const mode: Director3DMode =
          args.mode === 'camera' || args.mode === 'both' ? args.mode : 'lighting';
        const lensVal = normalizeLens(typeof args.lens === 'string' ? args.lens : undefined);
        const bodyVal: Director3DCameraBody =
          typeof args.cameraBody === 'string' &&
          ['hasselblad_x2d', 'phaseone_iq4', 'leica_sl3', 'sony_a7rv', 'arri_alexa35', 'fuji_gfx100'].includes(
            args.cameraBody,
          )
            ? (args.cameraBody as Director3DCameraBody)
            : 'hasselblad_x2d';
        const apertureVal: Director3DAperture =
          typeof args.aperture === 'string' &&
          ['f1.4', 'f2.0', 'f2.8', 'f5.6', 'f11'].includes(args.aperture)
            ? (args.aperture as Director3DAperture)
            : 'f2.8';
        const filmVal: Director3DFilmProfile =
          typeof args.filmProfile === 'string' &&
          ['studio_true', 'kodak_portra', 'fuji_classic', 'leica_editorial', 'cinema_clean'].includes(
            args.filmProfile,
          )
            ? (args.filmProfile as Director3DFilmProfile)
            : 'studio_true';
        const resVal: '1K' | '2K' | '4K' =
          args.resolution === '1K' || args.resolution === '4K' ? args.resolution : '2K';
        const settings: Director3DSettings = {
          ...defaults,
          mode,
          lighting: {
            ...defaults.lighting,
            ...(typeof args.lightAzimuth === 'number' ? { azimuth: args.lightAzimuth } : {}),
            ...(typeof args.lightElevation === 'number' ? { elevation: args.lightElevation } : {}),
            ...(typeof args.lightBrightness === 'number' ? { brightness: args.lightBrightness } : {}),
            ...(typeof args.lightColor === 'string' && args.lightColor ? { lightColor: args.lightColor } : {}),
            ...(typeof args.rimLight === 'boolean' ? { rimLight: args.rimLight } : {}),
            ...(typeof args.rimAzimuth === 'number' ? { rimAzimuth: args.rimAzimuth } : {}),
            ...(typeof args.rimElevation === 'number' ? { rimElevation: args.rimElevation } : {}),
            ...(typeof args.rimColor === 'string' && args.rimColor ? { rimColor: args.rimColor } : {}),
          },
          camera: {
            ...defaults.camera,
            ...(typeof args.cameraAzimuth === 'number' ? { azimuth: args.cameraAzimuth } : {}),
            ...(typeof args.cameraElevation === 'number' ? { elevation: args.cameraElevation } : {}),
            ...(typeof args.cameraDistance === 'number' ? { distance: args.cameraDistance } : {}),
            lens: lensVal,
          },
          gear: {
            cameraBody: bodyVal,
            aperture: apertureVal,
            filmProfile: filmVal,
          },
          smartDesc: typeof args.smartDesc === 'string' ? args.smartDesc : '',
          model: typeof args.model === 'string' && args.model.trim() ? args.model.trim() : 'banana-3',
          resolution: resVal,
        };
        const aspectRatio = typeof args.aspectRatio === 'string' ? args.aspectRatio : '3:4';
        const promptUsed = buildDirector3DPrompt(settings);
        const gen = await kabudaClient.generateFlowImages({
          prompt: promptUsed,
          model: settings.model,
          aspectRatio,
          resolution: settings.resolution,
          count: 1,
          transparent: false,
          lightingPreset: 'none',
          refImageDataUrls: [resolved],
        });
        const img = gen.images[0];
        if (!img?.imageUrl) throw new Error('3D 导演台生成失败');
        let publicImageUrl: string | undefined;
        if (args.returnPublicUrl !== false) {
          publicImageUrl = await kabudaClient
            .uploadMedia(img.imageUrl, `director3d_${Date.now()}.png`)
            .catch(() => undefined);
        }
        const saved = workspaceAssetStore.saveImageAsset({
          imageDataUrl: img.imageUrl,
          title: buildDirector3DTitleZh(settings),
          prompt: settings.smartDesc || `MCP 3D 导演台 (${mode})`,
          model: gen.model,
          aspectRatio,
          resolution: settings.resolution,
          source: 'mcp',
          callerLabel: 'MCP · 3D 导演台',
          kind: 'flow_single',
          costCny: gen.costCny,
          latencySec: gen.latencySec,
          publicImageUrl,
          tags: ['MCP', '3D 导演台'],
        });
        return {
          ok: true,
          assetId: saved.id,
          localFilePath: saved.localFilePath,
          localUrl: saved.filePathUrl,
          publicImageUrl: saved.publicImageUrl,
          model: gen.model,
          costCny: gen.costCny,
          latencySec: gen.latencySec,
        };
      },
    },
    {
      name: 'list_assets',
      description:
        '列出或检索本机 Kabuda Lumina 资产库中所有图片（包含瀑布流生成图、MCP 远程生图、电商套图与详情页切片），返回每张图的 assetId、localFilePath、localUrl、publicImageUrl、标签与提示词，用于飞书任务收集与批量回填。',
      inputSchema: {
        type: 'object',
        properties: {
          source: {
            type: 'string',
            enum: ['flow_ui', 'mcp', 'suite', 'detail', 'upload'],
            description: '按来源筛选',
          },
          kind: {
            type: 'string',
            enum: ['flow_single', 'suite_page', 'detail_page', 'product_ref'],
            description: '按类型筛选',
          },
          tag: { type: 'string', description: '按标签筛选（模糊匹配）' },
          query: { type: 'string', description: '按标题/提示词/来源关键词搜索' },
          limit: { type: 'integer', minimum: 1, maximum: 100, description: '返回条数，默认 30' },
        },
      },
      execute: async (args) => {
        const items = workspaceAssetStore.listAssets({
          source: typeof args.source === 'string' ? (args.source as never) : undefined,
          kind: typeof args.kind === 'string' ? (args.kind as never) : undefined,
          tag: typeof args.tag === 'string' ? args.tag : undefined,
          query: typeof args.query === 'string' ? args.query : undefined,
          limit: typeof args.limit === 'number' ? args.limit : 30,
        });
        return {
          ok: true,
          total: items.length,
          assetsDirectory: workspaceAssetStore.getAssetsDirectory(),
          assets: items.map((item) => ({
            assetId: item.id,
            title: item.title,
            prompt: item.prompt,
            model: item.model,
            aspectRatio: item.aspectRatio,
            resolution: item.resolution,
            transparent: item.transparent,
            source: item.source,
            callerLabel: item.callerLabel,
            kind: item.kind,
            localFilePath: item.localFilePath,
            localUrl: item.filePathUrl,
            publicImageUrl: item.publicImageUrl,
            width: item.width,
            height: item.height,
            bytes: item.bytes,
            tags: item.tags,
            createdAt: item.createdAt,
          })),
        };
      },
    },
    {
      name: 'get_asset',
      description:
        '按 assetId 获取单张图片的完整信息与本机文件路径；支持 ensurePublicUrl=true 自动生成公网直链供飞书多维表格/消息卡片回填，或 includeBase64=true 返回 base64。',
      inputSchema: {
        type: 'object',
        properties: {
          assetId: { type: 'string', description: '资产 ID（如 ast_...）' },
          ensurePublicUrl: {
            type: 'boolean',
            description: '若尚无公网直链，自动上传 Kabuda 媒体直链并缓存返回',
          },
          includeBase64: {
            type: 'boolean',
            description: '是否附带 dataUrl Base64（大图体量较大，默认 false，优先使用 localFilePath 或 publicImageUrl）',
          },
        },
        required: ['assetId'],
      },
      execute: async (args) => {
        const assetId = String(args.assetId ?? '').trim();
        const rec = workspaceAssetStore.getAsset(assetId);
        if (!rec) throw new Error(`未找到资产：${assetId}`);

        let publicImageUrl = rec.publicImageUrl;
        if (Boolean(args.ensurePublicUrl) && !publicImageUrl) {
          const dataUrl = workspaceAssetStore.readAssetAsDataUrl(assetId);
          if (dataUrl) {
            publicImageUrl = await kabudaClient.uploadMedia(dataUrl, rec.fileName);
            workspaceAssetStore.setAssetPublicUrl(assetId, publicImageUrl);
          }
        }
        const dataUrl = Boolean(args.includeBase64)
          ? workspaceAssetStore.readAssetAsDataUrl(assetId) ?? undefined
          : undefined;

        return {
          ok: true,
          asset: {
            assetId: rec.id,
            title: rec.title,
            prompt: rec.prompt,
            model: rec.model,
            aspectRatio: rec.aspectRatio,
            resolution: rec.resolution,
            transparent: rec.transparent,
            source: rec.source,
            callerLabel: rec.callerLabel,
            kind: rec.kind,
            localFilePath: rec.localFilePath,
            localUrl: rec.filePathUrl,
            publicImageUrl,
            width: rec.width,
            height: rec.height,
            bytes: rec.bytes,
            tags: rec.tags,
            createdAt: rec.createdAt,
            ...(dataUrl ? { dataUrl } : {}),
          },
        };
      },
    },
    {
      name: 'delete_asset',
      description: '按 assetId 从本机 Kabuda Lumina 资产库与磁盘中删除指定图片。',
      inputSchema: {
        type: 'object',
        properties: {
          assetId: { type: 'string' },
        },
        required: ['assetId'],
      },
      execute: async (args) => {
        const assetId = String(args.assetId ?? '').trim();
        const removed = workspaceAssetStore.deleteAsset(assetId);
        return { ok: removed, assetId };
      },
    },
  ];

  const toolMap = new Map(tools.map((t) => [t.name, t]));
  const router = Router();

  const authorize = (req: Request, res: Response): boolean => {
    const expected = options.getToken();
    const provided = extractBearerToken(req);
    if (!expected || !provided || !safeTokenEquals(provided, expected)) {
      res.setHeader('WWW-Authenticate', 'Bearer realm="Kabuda Lumina MCP"');
      res.status(401).json({
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32001,
          message: 'MCP 访问凭证无效或缺失，请在 Authorization Header 中传入 Bearer Token',
        },
      });
      return false;
    }
    return true;
  };

  router.all('/', async (req: Request, res: Response) => {
    res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    if (!authorize(req, res)) return;

    if (req.method === 'DELETE') {
      // Idempotent stateless session cleanup — never 404!
      res.status(200).json({ ok: true });
      return;
    }

    if (req.method === 'GET') {
      const accept = String(req.headers.accept ?? '');
      if (accept.includes('text/event-stream')) {
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders?.();
        res.write(': connected\n\n');
        const keepalive = setInterval(() => {
          if (!res.destroyed && !res.writableEnded) res.write(': keepalive\n\n');
        }, 25_000);
        const cleanup = () => clearInterval(keepalive);
        res.once('close', cleanup);
        res.socket?.once('close', cleanup);
        return;
      }
      res.json({
        ok: true,
        server: SERVER_INFO.name,
        version: SERVER_INFO.version,
        protocolVersion: MCP_PROTOCOL_VERSION,
        transport: 'streamable-http',
        stateless: true,
        toolsCount: tools.length,
      });
      return;
    }

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST, DELETE');
      res.status(405).json({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32000, message: 'Method not allowed.' },
      });
      return;
    }

    const body = req.body as JsonRpcRequest | JsonRpcRequest[];
    const requests = Array.isArray(body) ? body : [body];
    const responses: Array<Record<string, unknown>> = [];

    for (const rpc of requests) {
      if (!rpc || typeof rpc !== 'object' || typeof rpc.method !== 'string') {
        responses.push({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32600, message: 'Invalid JSON-RPC request' },
        });
        continue;
      }

      const id = rpc.id ?? null;
      const isNotification = rpc.id === undefined || rpc.method.startsWith('notifications/');

      try {
        if (rpc.method === 'notifications/initialized' || rpc.method === 'notifications/cancelled') {
          continue;
        }

        if (rpc.method === 'ping') {
          if (!isNotification) responses.push({ jsonrpc: '2.0', id, result: {} });
          continue;
        }

        if (rpc.method === 'initialize') {
          responses.push({
            jsonrpc: '2.0',
            id,
            result: {
              protocolVersion: MCP_PROTOCOL_VERSION,
              capabilities: {
                tools: { listChanged: false },
                resources: { subscribe: false, listChanged: false },
              },
              serverInfo: SERVER_INFO,
              instructions: KABUDA_LUMINA_MCP_RULES,
            },
          });
          continue;
        }

        if (rpc.method === 'tools/list') {
          responses.push({
            jsonrpc: '2.0',
            id,
            result: {
              tools: tools.map((t) => ({
                name: t.name,
                description: t.description,
                inputSchema: t.inputSchema,
              })),
            },
          });
          continue;
        }

        if (rpc.method === 'tools/call') {
          const params = (rpc.params ?? {}) as {
            name?: string;
            arguments?: Record<string, unknown>;
          };
          const toolName = String(params.name ?? '');
          const tool = toolMap.get(toolName);
          if (!tool) {
            responses.push({
              jsonrpc: '2.0',
              id,
              error: { code: -32602, message: `未知工具：${toolName}` },
            });
            continue;
          }

          const toolArgs =
            params.arguments && typeof params.arguments === 'object' ? params.arguments : {};
          const callerLabel =
            typeof toolArgs.callerLabel === 'string' && toolArgs.callerLabel.trim()
              ? toolArgs.callerLabel.trim()
              : String(req.headers['x-mcp-client'] ?? '外部 MCP 智能体');
          const t0 = performance.now();

          try {
            const output = await tool.execute(toolArgs);
            const latencySec = Number(((performance.now() - t0) / 1000).toFixed(2));
            const outObj =
              output && typeof output === 'object' ? (output as Record<string, unknown>) : null;
            const assetIds = Array.isArray(outObj?.assets)
              ? (outObj.assets as Array<{ assetId?: string }>)
                  .map((a) => a.assetId)
                  .filter((x): x is string => Boolean(x))
              : Array.isArray(outObj?.exportedAssets)
                ? (outObj.exportedAssets as Array<{ assetId?: string }>)
                    .map((a) => a.assetId)
                    .filter((x): x is string => Boolean(x))
                : undefined;

            workspaceAssetStore.recordMcpActivity({
              toolName,
              callerLabel,
              status: 'ok',
              summary:
                toolName === 'generate_image'
                  ? `生成 ${assetIds?.length ?? 1} 张图 · ${String(toolArgs.prompt ?? '').slice(0, 36)}`
                  : toolName === 'generate_ecommerce_suite'
                    ? `生成 ${assetIds?.length ?? 0} 张电商套图`
                    : toolName === 'generate_detail_page'
                      ? `生成 6 屏详情页并导出 ${assetIds?.length ?? 0} 张切片`
                      : `调用 ${toolName} 完成`,
              assetIds,
              costCny:
                typeof outObj?.costCny === 'number'
                  ? outObj.costCny
                  : typeof outObj?.totalCostCny === 'number'
                    ? outObj.totalCostCny
                    : undefined,
              latencySec,
            });

            const text = typeof output === 'string' ? output : JSON.stringify(output, null, 2);
            responses.push({
              jsonrpc: '2.0',
              id,
              result: {
                content: [{ type: 'text', text }],
                ...(outObj ? { structuredContent: outObj } : {}),
              },
            });
          } catch (toolErr) {
            const msg = toolErr instanceof Error ? toolErr.message : String(toolErr);
            workspaceAssetStore.recordMcpActivity({
              toolName,
              callerLabel,
              status: 'error',
              summary: `调用 ${toolName} 失败：${msg.slice(0, 80)}`,
              latencySec: Number(((performance.now() - t0) / 1000).toFixed(2)),
            });
            responses.push({
              jsonrpc: '2.0',
              id,
              result: {
                isError: true,
                content: [{ type: 'text', text: msg }],
              },
            });
          }
          continue;
        }

        if (rpc.method === 'resources/list') {
          responses.push({
            jsonrpc: '2.0',
            id,
            result: {
              resources: [
                {
                  uri: 'lumina://status',
                  name: 'Kabuda Lumina 状态与余额',
                  mimeType: 'application/json',
                },
                {
                  uri: 'lumina://rules',
                  name: 'Kabuda Lumina MCP 操作与飞书联调规范',
                  mimeType: 'text/markdown',
                },
                {
                  uri: 'lumina://assets',
                  name: '本机已生成图片资产清单',
                  mimeType: 'application/json',
                },
              ],
            },
          });
          continue;
        }

        if (rpc.method === 'resources/templates/list') {
          responses.push({ jsonrpc: '2.0', id, result: { resourceTemplates: [] } });
          continue;
        }

        if (rpc.method === 'resources/read') {
          const uri = String(rpc.params?.uri ?? '');
          if (uri === 'lumina://rules') {
            responses.push({
              jsonrpc: '2.0',
              id,
              result: {
                contents: [{ uri, mimeType: 'text/markdown', text: KABUDA_LUMINA_MCP_RULES }],
              },
            });
          } else if (uri === 'lumina://status') {
            const data = await toolMap.get('get_studio_status')!.execute({});
            responses.push({
              jsonrpc: '2.0',
              id,
              result: {
                contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(data, null, 2) }],
              },
            });
          } else if (uri === 'lumina://assets') {
            const data = await toolMap.get('list_assets')!.execute({ limit: 50 });
            responses.push({
              jsonrpc: '2.0',
              id,
              result: {
                contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(data, null, 2) }],
              },
            });
          } else {
            responses.push({
              jsonrpc: '2.0',
              id,
              error: { code: -32002, message: `未知资源：${uri}` },
            });
          }
          continue;
        }

        responses.push({
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Method not found: ${rpc.method}` },
        });
      } catch (err) {
        responses.push({
          jsonrpc: '2.0',
          id,
          error: {
            code: -32603,
            message: err instanceof Error ? err.message : String(err),
          },
        });
      }
    }

    if (responses.length === 0) {
      res.status(202).end();
      return;
    }

    res.status(200).json(Array.isArray(body) ? responses : responses[0]);
  });

  return router;
}
