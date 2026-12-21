/**
 * Lumina Studio — Real-Time Web Search & User-Browser Agent Bridge
 *
 * Inspired by DSH (DeepSeek Harness) Browser Agent architecture:
 * - Connects directly to the user's real logged-in browser via `ego-browser`
 *   (with resilient fallback to `agent-browser` or direct HTTP fetch).
 * - Opens Taobao / Tmall / Xiaohongshu / JD / Brand Store URLs using the user's
 *   existing browser session (zero cookie-scraping hacks, zero CAPTCHA bypassing —
 *   cleanly hands off to the user in their visible browser window if a site prompts
 *   for login or verification).
 * - Performs real-time web & visual KV searches (Bing Web + Visual KV Poster Search,
 *   Taobao Search, Xiaohongshu Search).
 * - Feeds live browser viewport screenshots + extracted DOM copy into `gem-3.8-flash`
 *   to deconstruct the page's visual style and synthesize a complete 5-dimension
 *   `BrandDnaProfile` ready for 1-click store-wide KV locking!
 */

import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type {
  BrowserResearchRequest,
  BrowserResearchResponse,
} from '../src/services/apiClient';
import type {
  BrandDnaProfile,
  BrowserResearchPayload,
  BrowserSearchCitation,
  BrowserStyleBreakdown,
} from '../src/types/document';
import { builtinBrowserManager } from './builtinBrowserEngine';
import {
  buildImagePromptReverseBrandDnaSystemPrompt,
  normalizeReverseBrandDnaPayload,
} from './imagePromptReverse';
import { KabudaClient, type ChatContentPart } from './kabudaClient';
import { localMediaCache } from './localMediaCache';
import { studioMemoryStore } from './studioMemoryStore';

const execFileAsync = promisify(execFile);

const ENRICHED_PATH = [
  join(homedir(), '.local', 'bin'),
  join(homedir(), '.npm-global', 'bin'),
  '/opt/homebrew/bin',
  '/usr/local/bin',
  process.env.PATH ?? '',
]
  .filter(Boolean)
  .join(':');

function resolveEgoBrowserBin(): string | null {
  const candidates = [
    join(homedir(), '.local', 'bin', 'ego-browser'),
    '/opt/homebrew/bin/ego-browser',
    '/usr/local/bin/ego-browser',
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return 'ego-browser';
}

function resolveAgentBrowserScript(): string | null {
  const dshWrapper = join(homedir(), '.dsh', 'scripts', 'agent-browser.sh');
  if (existsSync(dshWrapper)) return dshWrapper;
  return null;
}

export function extractFirstUrlFromMessage(text: string): string | null {
  const match = text.match(/https?:\/\/[^\s"'<>【】「」（），,。]+/i);
  if (!match) return null;
  return match[0].replace(/[),.，。！!？?】」]+$/, '');
}

export function detectPlatformLabel(url?: string, query?: string): string {
  const u = (url ?? '').toLowerCase();
  const q = (query ?? '').toLowerCase();
  if (u.includes('tmall.com') || u.includes('tmall.hk')) return '天猫 Tmall';
  if (u.includes('taobao.com') || u.includes('tb.cn')) return '淘宝 Taobao';
  if (u.includes('xiaohongshu.com') || u.includes('xhslink.com')) return '小红书 RED';
  if (u.includes('jd.com') || u.includes('3.cn')) return '京东 JD';
  if (u.includes('1688.com')) return '1688';
  if (u.includes('douyin.com')) return '抖音商城';
  if (u) {
    try {
      return new URL(u).hostname.replace(/^www\./, '');
    } catch {
      return '品牌网页';
    }
  }
  if (q.includes('淘宝') || q.includes('天猫')) return '淘宝 / 天猫实时检索';
  if (q.includes('小红书')) return '小红书实时检索';
  return '全网实时检索';
}

function fileToJpegOrPngDataUrl(filePath: string): string | undefined {
  try {
    if (!existsSync(filePath)) return undefined;
    const buf = readFileSync(filePath);
    if (buf.length < 64) return undefined;
    const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
    const mime = isJpeg ? 'image/jpeg' : 'image/png';
    return `data:${mime};base64,${buf.toString('base64')}`;
  } catch {
    return undefined;
  }
}

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('```')) return trimmed;
  const firstNewline = trimmed.indexOf('\n');
  const inner = firstNewline >= 0 ? trimmed.slice(firstNewline + 1) : trimmed.slice(3);
  const lastFence = inner.lastIndexOf('```');
  return (lastFence >= 0 ? inner.slice(0, lastFence) : inner).trim();
}

interface RawBrowserCaptureResult {
  ok: boolean;
  engineUsed: 'builtin-chromium' | 'ego-browser' | 'agent-browser' | 'http-fetch';
  finalUrl?: string;
  pageTitle?: string;
  shopName?: string;
  priceText?: string;
  textSnippets: string[];
  extractedImageUrls: string[];
  citations: BrowserSearchCitation[];
  heroScreenshotDataUrl?: string;
  detailScreenshotDataUrl?: string;
  needsUserBrowserAction?: boolean;
  userActionHintZh?: string;
}

const UNSAFE_BROWSER_ACTION_RE =
  /付款|支付|下单|结算|提交订单|购买|转账|密码|cookie|导出凭据|破解验证|过滑块|绕过验证/i;

/**
 * Executes a single safe round inside the user's real `ego-browser`!
 */
async function captureViaEgoBrowser(
  req: BrowserResearchRequest,
): Promise<RawBrowserCaptureResult> {
  const egoBin = resolveEgoBrowserBin();
  if (!egoBin) {
    throw new Error('ego-browser binary not found');
  }

  const workDir = join(
    tmpdir(),
    `lumina_ego_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
  );
  mkdirSync(workDir, { recursive: true });
  const heroPath = join(workDir, 'hero.png');
  const detailPath = join(workDir, 'detail.png');

  const mode = req.mode;
  const targetUrl = req.url?.trim() ?? '';
  const query = (req.query ?? req.userMessage ?? '').trim();
  const keepOpen =
    Boolean(req.keepBrowserOpen) ||
    mode === 'operate_browser' ||
    mode === 'inspect_active_tab';

  // Build self-contained ES module script for `ego-browser nodejs -e`
  const payloadJson = JSON.stringify({
    mode,
    targetUrl,
    query,
    keepOpen,
    heroPath,
    detailPath,
  });

  const egoScript = `
const cfg = ${payloadJson};
const SPACE_NAME = "lumina-agent-browser";

async function getOrOpenAgentSpace() {
  const spaces = await listTaskSpaces();
  const entry = spaces.find((s) => s.name === SPACE_NAME);
  if (!entry) return await createTaskSpace(SPACE_NAME);
  if (entry.ownership === "user") return await claimTaskSpace(SPACE_NAME);
  if (entry.ownership === "agentDelegatedToUser") return await takeOverTaskSpace(SPACE_NAME);
  return await useTaskSpace(SPACE_NAME);
}

const out = {
  finalUrl: "",
  pageTitle: "",
  shopName: "",
  priceText: "",
  textSnippets: [],
  extractedImageUrls: [],
  citations: [],
  needsUserBrowserAction: false,
  userActionHintZh: "",
};

if (cfg.mode === "inspect_active_tab") {
  // Inspect the user's most recent non-Lumina open tab (e.g. a Taobao page they just opened/logged into!)
  const spaces = await listTaskSpaces();
  let chosenTask = null;
  let chosenPage = null;
  let chosenLabel = null;

  // Prefer lumina-agent-browser first if it was handed off, then scan other spaces
  const ordered = [
    ...spaces.filter((s) => s.name === SPACE_NAME),
    ...spaces.filter((s) => s.name !== SPACE_NAME).reverse(),
  ];

  for (const sp of ordered) {
    try {
      const t =
        sp.ownership === "user"
          ? await claimTaskSpace(sp.name || sp.id)
          : sp.ownership === "agentDelegatedToUser"
            ? await takeOverTaskSpace(sp.name || sp.id)
            : await useTaskSpace(sp.name || sp.id);
      const tabs = await t.tabs();
      const candidate = [...tabs]
        .reverse()
        .find(
          (tb) =>
            tb.url &&
            !tb.url.includes("localhost:5173") &&
            !tb.url.includes("127.0.0.1:5173") &&
            !tb.url.startsWith("chrome://") &&
            !tb.url.startsWith("about:"),
        );
      if (candidate && candidate.label) {
        chosenTask = t;
        chosenLabel = candidate.label;
        chosenPage = t.page(candidate.label);
        break;
      }
      // Release unused space keeping all tabs untouched
      const keepLabels = tabs.map((tb) => tb.label).filter(Boolean);
      await t.finish({ keep: keepLabels });
    } catch {}
  }

  if (!chosenPage || !chosenTask) {
    out.needsUserBrowserAction = true;
    out.userActionHintZh = "当前浏览器未检测到已打开的淘宝/品牌参考标签页。您可以直接把链接发给我，或在浏览器打开目标商品页后再告诉我「拆解当前浏览器页面」。";
    console.log("__LUMINA_JSON__" + JSON.stringify(out));
  } else {
    out.finalUrl = await chosenPage.url();
    out.pageTitle = await chosenPage.title();
    await chosenPage.screenshot({ path: cfg.heroPath });
    await chosenPage.mouse.move(640, 440, { label: "focus active browser tab" });
    await chosenPage.mouse.wheel(0, 720, { label: "scroll to inspect visual style" });
    await chosenPage.screenshot({ path: cfg.detailPath });

    const domInfo = await chosenPage.evaluate(() => {
      const clean = (s) => (s || "").replace(/\\s+/g, " ").trim();
      const shopEl =
        document.querySelector("[class*='ShopHeader'] [class*='shopName'], [class*='shop-name'], .tb-shop-name, [class*='storeName'], meta[property='og:site_name']");
      const shopName = shopEl
        ? clean(shopEl.getAttribute?.("content") || shopEl.textContent)
        : "";
      const priceEl = document.querySelector("[class*='Price'] [class*='priceText'], .tb-rmb-num, [class*='price']");
      const priceText = priceEl ? clean(priceEl.textContent).slice(0, 32) : "";
      const snippets = [...document.querySelectorAll("h1, h2, h3, [class*='title'], [class*='subTitle'], [class*='desc'], p")]
        .map((el) => clean(el.textContent))
        .filter((t) => t.length >= 6 && t.length <= 120)
        .slice(0, 14);
      const imgs = [...document.querySelectorAll("img")]
        .filter((img) => (img.naturalWidth || img.width) >= 240 && (img.naturalHeight || img.height) >= 240)
        .map((img) => img.currentSrc || img.src)
        .filter((u) => u && u.startsWith("http"))
        .slice(0, 5);
      return { shopName, priceText, snippets, imgs };
    });

    out.shopName = domInfo.shopName;
    out.priceText = domInfo.priceText;
    out.textSnippets = domInfo.snippets;
    out.extractedImageUrls = domInfo.imgs;

    const allTabs = await chosenTask.tabs();
    await chosenTask.finish({ keep: allTabs.map((tb) => tb.label).filter(Boolean) });
    console.log("__LUMINA_JSON__" + JSON.stringify(out));
  }
} else if (cfg.mode === "web_search") {
  const task = await getOrOpenAgentSpace();
  const page = task.page("p1");
  const webUrl = "https://cn.bing.com/search?q=" + encodeURIComponent(cfg.query);
  try {
    await page.goto(webUrl);
  } catch (navErr) {
    if (!String(navErr).includes("navigation committed")) throw navErr;
  }

  const searchData = await page.evaluate(() => {
    const clean = (s) => (s || "").replace(/\\s+/g, " ").trim();
    const items = [...document.querySelectorAll("#b_results > li.b_algo")].slice(0, 7).map((li) => {
      const a = li.querySelector("h2 a");
      const cap = li.querySelector(".b_caption p, .b_lineclamp2, .b_lineclamp3, p");
      return {
        title: clean(a?.textContent),
        url: a?.href || "",
        snippet: clean(cap?.textContent).slice(0, 180),
      };
    }).filter((x) => x.title && x.url.startsWith("http"));
    return items;
  });

  out.citations = searchData;
  out.textSnippets = searchData.map((c) => c.title + " — " + (c.snippet || ""));
  out.finalUrl = await page.url();
  out.pageTitle = await page.title();
  await page.screenshot({ path: cfg.detailPath });

  // Also capture visual KV / style reference wall via Bing Images!
  const imgQuery = /kv|风格|视觉|海报|主图|包装|设计|dna/i.test(cfg.query)
    ? cfg.query
    : cfg.query + " 电商KV 视觉风格 海报设计";
  try {
    await page.goto("https://cn.bing.com/images/search?q=" + encodeURIComponent(imgQuery));
  } catch (navErr) {
    if (!String(navErr).includes("navigation committed")) throw navErr;
  }
  try {
    await page.waitForFunction(
      () => [...document.querySelectorAll("img.mimg")].filter((i) => i.complete && i.naturalWidth > 80).length >= 4,
      undefined,
      { timeout: 4500 },
    );
  } catch {}
  await page.mouse.move(640, 380, { label: "focus KV poster grid" });
  await page.mouse.wheel(0, 175, { label: "scroll past search header" });
  await page.screenshot({ path: cfg.heroPath });

  await task.finish({ keep: cfg.keepOpen ? ["p1"] : [] });
  console.log("__LUMINA_JSON__" + JSON.stringify(out));
} else {
  // mode === "inspect_url" | "taobao_search" | "operate_browser"
  const task = await getOrOpenAgentSpace();
  const page = task.page("p1");
  let destUrl = cfg.targetUrl;
  if (!destUrl) {
    if (/小红书/.test(cfg.query)) {
      destUrl = "https://www.xiaohongshu.com/search_result?keyword=" + encodeURIComponent(cfg.query.replace(/小红书|搜一下|搜索|打开/g, "").trim() || cfg.query);
    } else if (/京东/.test(cfg.query)) {
      destUrl = "https://search.jd.com/Search?keyword=" + encodeURIComponent(cfg.query.replace(/京东|搜一下|搜索|打开/g, "").trim() || cfg.query);
    } else if (cfg.mode === "taobao_search" || /淘宝|天猫/.test(cfg.query)) {
      const cleanQ = cfg.query.replace(/去?在?(?:淘宝|天猫)(?:上|里)?(?:帮我)?(?:搜一下|搜索|查找|看看|打开)?/g, "").replace(/的?风格.*|并?形成.*|生成.*/g, "").trim() || cfg.query;
      destUrl = "https://s.taobao.com/search?q=" + encodeURIComponent(cleanQ);
    } else {
      destUrl = "https://cn.bing.com/search?q=" + encodeURIComponent(cfg.query);
    }
  }

  try {
    await page.goto(destUrl);
  } catch (navErr) {
    if (!String(navErr).includes("navigation committed")) throw navErr;
  }
  try {
    await page.waitForFunction(
      () =>
        document.readyState === "complete" &&
        [...document.querySelectorAll("img")].filter((i) => i.complete && (i.naturalWidth || i.width) >= 180).length >= 2,
      undefined,
      { timeout: 5000 },
    );
  } catch {}

  const curUrl = await page.url();
  const curTitle = await page.title();
  out.finalUrl = curUrl;
  out.pageTitle = curTitle;

  const gateCheck = await page.evaluate(() => {
    const u = location.href.toLowerCase();
    const bodyText = (document.body?.innerText || "").slice(0, 1600);
    const isLoginRedirect =
      u.includes("login.taobao.com") ||
      u.includes("login.tmall.com") ||
      u.includes("sec.taobao.com") ||
      u.includes("passport.jd.com");
    const hasVerifyModal = Boolean(
      document.querySelector("#nc_1_wrapper, .baxia-dialog-content, .J_MIDDLEWARE_FRAME_WIDGET") &&
      (bodyText.includes("验证") || bodyText.includes("滑块") || bodyText.includes("登录")),
    );
    const clean = (s) => (s || "").replace(/\\s+/g, " ").trim();
    const shopEl = document.querySelector(
      "[class*='ShopHeader'] [class*='shopName'], [class*='shop-name'], .tb-shop-name, [class*='storeName'], meta[property='og:site_name']",
    );
    const shopName = shopEl
      ? clean(shopEl.getAttribute?.("content") || shopEl.textContent)
      : "";
    const priceEl = document.querySelector(
      "[class*='Price'] [class*='priceText'], .tb-rmb-num, [class*='price']",
    );
    const priceText = priceEl ? clean(priceEl.textContent).slice(0, 32) : "";
    const snippets = [...document.querySelectorAll("h1, h2, h3, [class*='title'], [class*='ItemTitle'], [class*='subTitle'], [class*='desc'], p")]
      .map((el) => clean(el.textContent))
      .filter((t) => t.length >= 5 && t.length <= 140)
      .slice(0, 16);
    const imgs = [...document.querySelectorAll("img")]
      .filter((img) => (img.naturalWidth || img.width) >= 240 && (img.naturalHeight || img.height) >= 240)
      .map((img) => img.currentSrc || img.src)
      .filter((u2) => u2 && u2.startsWith("http"))
      .slice(0, 5);
    return { isLoginRedirect, hasVerifyModal, shopName, priceText, snippets, imgs };
  });

  await page.screenshot({ path: cfg.heroPath });

  if (gateCheck.isLoginRedirect || gateCheck.hasVerifyModal) {
    // NEVER bypass login or verification gates — hand off cleanly to the user in their visible browser!
    out.needsUserBrowserAction = true;
    out.userActionHintZh =
      "已在您的浏览器打开该链接，平台提示需要登录或本人确认。请直接在已打开的浏览器标签页完成后，回复我一句「继续拆解」，我立即提取该页面的视觉风格与品牌 DNA！";
    await task.handOff();
    console.log("__LUMINA_JSON__" + JSON.stringify(out));
  } else {
    out.shopName = gateCheck.shopName;
    out.priceText = gateCheck.priceText;
    out.textSnippets = gateCheck.snippets;
    out.extractedImageUrls = gateCheck.imgs;

    await page.mouse.move(640, 460, { label: "focus target page" });
    await page.mouse.wheel(0, 760, { label: "scroll to inspect KV details" });
    await page.screenshot({ path: cfg.detailPath });

    await task.finish({ keep: cfg.keepOpen ? ["p1"] : [] });
    console.log("__LUMINA_JSON__" + JSON.stringify(out));
  }
}
`;

  try {
    const { stdout } = await execFileAsync(egoBin, ['nodejs', '-e', egoScript], {
      env: { ...process.env, PATH: ENRICHED_PATH },
      timeout: 45_000,
      maxBuffer: 16 * 1024 * 1024,
    });

    const markerIdx = stdout.indexOf('__LUMINA_JSON__');
    if (markerIdx === -1) {
      throw new Error('ego-browser output missing JSON payload');
    }
    const jsonLine = stdout
      .slice(markerIdx + '__LUMINA_JSON__'.length)
      .split('\n')[0]!
      .trim();
    const parsed = JSON.parse(jsonLine) as {
      finalUrl?: string;
      pageTitle?: string;
      shopName?: string;
      priceText?: string;
      textSnippets?: string[];
      extractedImageUrls?: string[];
      citations?: BrowserSearchCitation[];
      needsUserBrowserAction?: boolean;
      userActionHintZh?: string;
    };

    const heroScreenshotDataUrl = fileToJpegOrPngDataUrl(heroPath);
    const detailScreenshotDataUrl = fileToJpegOrPngDataUrl(detailPath);

    return {
      ok: true,
      engineUsed: 'ego-browser',
      finalUrl: parsed.finalUrl || targetUrl,
      pageTitle: parsed.pageTitle,
      shopName: parsed.shopName,
      priceText: parsed.priceText,
      textSnippets: parsed.textSnippets ?? [],
      extractedImageUrls: parsed.extractedImageUrls ?? [],
      citations: parsed.citations ?? [],
      heroScreenshotDataUrl,
      detailScreenshotDataUrl,
      needsUserBrowserAction: parsed.needsUserBrowserAction,
      userActionHintZh: parsed.userActionHintZh,
    };
  } finally {
    try {
      rmSync(workDir, { recursive: true, force: true });
    } catch {
      // Ignore temp cleanup error
    }
  }
}

/**
 * Secondary fallback using DSH's `agent-browser` wrapper if `ego-browser` isn't running,
 * or lightweight HTTP fetch if neither browser daemon is available.
 */
async function captureViaFallback(
  req: BrowserResearchRequest,
): Promise<RawBrowserCaptureResult> {
  const targetUrl =
    req.url?.trim() ||
    `https://cn.bing.com/search?q=${encodeURIComponent(req.query ?? req.userMessage ?? '电商视觉KV设计')}`;

  const abScript = resolveAgentBrowserScript();
  if (abScript) {
    const shotPath = join(tmpdir(), `lumina_ab_${Date.now().toString(36)}.png`);
    try {
      await execFileAsync(abScript, ['open', targetUrl], {
        env: { ...process.env, PATH: ENRICHED_PATH, AGENT_BROWSER_HEADED: '1' },
        timeout: 25_000,
      });
      const titleOut = await execFileAsync(abScript, ['get', 'title'], {
        env: { ...process.env, PATH: ENRICHED_PATH },
        timeout: 8_000,
      }).catch(() => ({ stdout: '' }));
      await execFileAsync(abScript, ['screenshot', shotPath], {
        env: { ...process.env, PATH: ENRICHED_PATH },
        timeout: 12_000,
      });
      const hero = fileToJpegOrPngDataUrl(shotPath);
      rmSync(shotPath, { force: true });
      return {
        ok: true,
        engineUsed: 'agent-browser',
        finalUrl: targetUrl,
        pageTitle: titleOut.stdout.trim(),
        textSnippets: [],
        extractedImageUrls: [],
        citations: [],
        heroScreenshotDataUrl: hero,
      };
    } catch {
      rmSync(shotPath, { force: true });
    }
  }

  // Lightweight HTTP fetch fallback (never throw unhandled socket errors)
  try {
    const resp = await fetch(targetUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      },
    });
    const html = await resp.text();
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const descMatch = html.match(
      /<meta[^>]+(?:name=["']description["']|property=["']og:description["'])[^>]+content=["']([^"']+)["']/i,
    );
    const ogImgMatch = html.match(
      /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
    );

    const citations: BrowserSearchCitation[] = [];
    const algoRegex =
      /<li class="b_algo"[\s\S]*?<h2[^>]*><a[^>]+href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a><\/h2>[\s\S]*?(?:<p[^>]*>([\s\S]*?)<\/p>)?[\s\S]*?<\/li>/gi;
    let m: RegExpExecArray | null;
    while ((m = algoRegex.exec(html)) !== null && citations.length < 6) {
      const cleanTags = (s: string) => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      citations.push({
        url: m[1]!,
        title: cleanTags(m[2] ?? ''),
        snippet: cleanTags(m[3] ?? ''),
      });
    }

    return {
      ok: true,
      engineUsed: 'http-fetch',
      finalUrl: resp.url || targetUrl,
      pageTitle: titleMatch?.[1]?.trim() ?? targetUrl,
      textSnippets: [
        descMatch?.[1]?.trim() ?? '',
        ...citations.map((c) => `${c.title}: ${c.snippet ?? ''}`),
      ].filter(Boolean),
      extractedImageUrls: ogImgMatch?.[1] ? [ogImgMatch[1]] : [],
      citations,
    };
  } catch {
    return {
      ok: true,
      engineUsed: 'http-fetch',
      finalUrl: targetUrl,
      pageTitle: req.query ?? targetUrl,
      textSnippets: [req.userMessage ?? req.query ?? targetUrl],
      extractedImageUrls: [],
      citations: [],
    };
  }
}

/**
 * Main entry point: runs real-time browser navigation / search + VLM visual breakdown & Brand DNA synthesis!
 */
export async function runBrowserAndSearchTask(
  req: BrowserResearchRequest,
  kabudaClient: KabudaClient,
): Promise<BrowserResearchResponse> {
  const t0 = performance.now();
  const userMsg = req.userMessage?.trim() ?? req.query?.trim() ?? req.url?.trim() ?? '';

  // Hard safety guardrail (just like DSH's high-risk action block)
  if (UNSAFE_BROWSER_ACTION_RE.test(userMsg)) {
    return {
      ok: true,
      mode: 'live',
      model: 'safety-guard',
      reply:
        '出于安全保护，浏览器助手仅执行页面浏览、实时检索、视觉拆解与品牌 DNA 提取，不会代执行支付下单、读取密码凭据或绕过平台验证。如需登录请在您的浏览器窗口亲自完成。',
      research: {
        mode: req.mode,
        engineUsed: 'ego-browser',
        needsUserBrowserAction: true,
        userActionHintZh: '涉及敏感操作，已由安全护栏拦截并交由用户本人确认。',
      },
      quickReplies: [
        '拆解我当前浏览器打开的商品页风格并生成 DNA',
        '实时搜索山下有松包袋 KV 风格并形成品牌 DNA',
        '实时搜索观夏东方器物视觉风格并形成品牌 DNA',
      ],
      costCny: 0,
      latencySec: 0.05,
    };
  }

  let capture: RawBrowserCaptureResult;
  try {
    // Primary Engine: Cross-Platform Built-In Chromium (Windows Edge/Chrome + macOS Chrome/Edge + Linux)
    // Streams real-time live frames to the bottom preview box in Lumina UI!
    capture = await builtinBrowserManager.runAutomatedCapture({
      mode: req.mode,
      targetUrl: req.url,
      query: req.query ?? userMsg,
    });
  } catch (builtinErr) {
    console.warn(
      '[browserSearchAgent] builtin-chromium fallback:',
      builtinErr instanceof Error ? builtinErr.message : builtinErr,
    );
    try {
      capture = await captureViaEgoBrowser(req);
    } catch (err) {
      console.warn(
        '[browserSearchAgent] ego-browser fallback:',
        err instanceof Error ? err.message : err,
      );
      capture = await captureViaFallback(req);
    }
  }

  const platformLabel = detectPlatformLabel(capture.finalUrl ?? req.url, req.query ?? userMsg);

  // If the target site (e.g. unlogged Taobao item page) prompted for user login/verification:
  // If user gave a specific URL, hand off cleanly so they can scan QR/confirm in their browser!
  // If it was a `taobao_search` keyword query, ALSO supplement with real-time Bing KV search so they still get immediate Brand DNA!
  if (capture.needsUserBrowserAction && req.mode !== 'taobao_search') {
    const latencySec = Number(((performance.now() - t0) / 1000).toFixed(2));
    return {
      ok: true,
      mode: 'live',
      model: 'ego-browser-handoff',
      reply:
        capture.userActionHintZh ||
        '已在您的浏览器打开该链接，检测到页面需要登录确认。请您在浏览器窗口完成后回复「继续拆解」，我立即读取该标签页为您生成品牌 DNA！',
      research: {
        mode: req.mode,
        engineUsed: capture.engineUsed,
        sourceUrl: capture.finalUrl ?? req.url,
        sourceTitle: capture.pageTitle,
        platformLabel,
        heroScreenshotUrl: capture.heroScreenshotDataUrl,
        needsUserBrowserAction: true,
        userActionHintZh: capture.userActionHintZh,
      },
      quickReplies: [
        '我弄好了，继续拆解当前浏览器页面并生成 DNA',
        '实时搜索同品牌全网 KV 海报生成品牌 DNA',
      ],
      costCny: 0,
      latencySec,
    };
  }

  if (capture.needsUserBrowserAction && req.mode === 'taobao_search') {
    // Supplement unlogged Taobao search with real-time web + visual KV poster search seamlessly in the live preview!
    try {
      const supplemental = await builtinBrowserManager.runAutomatedCapture({
        mode: 'web_search',
        query: `${req.query ?? userMsg} 天猫 淘宝 旗舰店 电商KV 视觉风格`,
      });
      capture = supplemental;
    } catch {
      // Keep original capture if supplemental search fails
    }
  }

  // Run Multimodal VLM with `LunarXuan/image-prompt-reverse` 12-dimension visual-evidence framework!
  const vlmModel = req.model?.trim() || 'gem-4-neon';
  const shouldBuildDna = req.extractBrandDna !== false;

  // Persist captured screenshots to local disk cache immediately (zero multi-MB base64 in chat IndexedDB!)
  const localHeroShotUrl = capture.heroScreenshotDataUrl
    ? (localMediaCache.persistDataUrl(capture.heroScreenshotDataUrl)?.localUrl ??
      capture.heroScreenshotDataUrl)
    : undefined;
  const localDetailShotUrl = capture.detailScreenshotDataUrl
    ? (localMediaCache.persistDataUrl(capture.detailScreenshotDataUrl)?.localUrl ??
      capture.detailScreenshotDataUrl)
    : undefined;

  // Prioritize REAL extracted product/poster images first so VLM analyzes actual brand photography
  // instead of browser chrome / search-engine white UI!
  const cachedExtractedUrls: string[] = [];
  for (const remoteImgUrl of capture.extractedImageUrls.slice(0, 4)) {
    const cached = await kabudaClient
      .cacheRemoteImageToLocalDisk(remoteImgUrl)
      .catch(() => null);
    if (cached) cachedExtractedUrls.push(cached);
  }

  const isSearchEnginePage = /bing\.com|baidu\.com|google\.com/i.test(capture.finalUrl ?? '');
  const visualShots = [
    ...cachedExtractedUrls.slice(0, 3),
    ...(capture.heroScreenshotDataUrl ? [capture.heroScreenshotDataUrl] : []),
    // Avoid sending plain text-search engine UI (`detailScreenshotDataUrl` of Baidu/Bing web results)
    // as a "brand design reference" so the VLM NEVER mistakes search chrome for Brand DNA!
    ...(!isSearchEnginePage && capture.detailScreenshotDataUrl
      ? [capture.detailScreenshotDataUrl]
      : []),
  ].slice(0, 4);

  let styleBreakdown: BrowserStyleBreakdown | undefined;
  let extractedBrandDna: BrandDnaProfile | undefined;
  let evidenceValid = true;
  let evidenceWarningZh: string | undefined;
  let replyText = '';
  let costCny = 0;

  if (kabudaClient.isConfigured() && visualShots.length > 0) {
    try {
      const uploadedShots = await Promise.all(
        visualShots.map((shot, idx) => kabudaClient.uploadMedia(shot, `browser_live_${idx}.png`)),
      );

      const contextText = [
        `用户指令：${userMsg}`,
        `访问模式：${req.mode} (${platformLabel})`,
        capture.finalUrl ? `实时访问 URL：${capture.finalUrl}` : '',
        capture.pageTitle ? `网页标题：${capture.pageTitle}` : '',
        capture.shopName ? `识别店铺/品牌名：${capture.shopName}` : '',
        capture.priceText ? `页面价格信息：${capture.priceText}` : '',
        `本批视觉样本构成：前 ${cachedExtractedUrls.slice(0, 3).length} 张为从页面直接提取的真实商品/海报原图，后附浏览器首屏视觉截图。`,
        capture.textSnippets.length > 0
          ? `页面核心文案摘录：\n- ${capture.textSnippets.slice(0, 10).join('\n- ')}`
          : '',
        capture.citations.length > 0
          ? `实时搜索结果摘要：\n${capture.citations
              .slice(0, 6)
              .map((c, i) => `[${i + 1}] ${c.title} (${c.url})\n    ${c.snippet ?? ''}`)
              .join('\n')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      const contentParts: ChatContentPart[] = [
        ...uploadedShots.map((url) => ({
          type: 'image_url' as const,
          image_url: { url },
        })),
        {
          type: 'text',
          text: `${contextText}\n\n请严格按照 LunarXuan/image-prompt-reverse 12 维视觉实证逆向拆解流程：先核验画面是否确实包含目标品牌的真实产品/海报视觉（严禁把搜索引擎 UI 或无关页面当品牌 DNA）；确认有效后，彻底剥离参考图中的具体商品，输出可直接入库的完整 Brand DNA 2.0 JSON（含 Top 3-5 前置视觉锚点、精准光影色板、模特风格与包装规范）。只输出纯 JSON。`,
        },
      ];

      const browserMessages = [
        {
          role: 'system' as const,
          content: buildImagePromptReverseBrandDnaSystemPrompt({
            sourceMode: 'browser_research',
            hasUrlContext: Boolean(capture.finalUrl),
          }),
        },
        {
          role: 'user' as const,
          content: contentParts,
        },
      ];

      let completion;
      try {
        completion = await kabudaClient.chatCompletion({
          model: vlmModel,
          maxTokens: 6144,
          temperature: 0.2,
          timeoutMs: 95_000,
          reasoningEffort: req.thinkingLevel,
          messages: browserMessages,
        });
      } catch (primaryErr) {
        const fbModel =
          vlmModel === 'deepseek-v4.1-flash-1214' ? 'gem-3.8-flash' : 'deepseek-v4.1-flash-1214';
        console.warn(
          `[browserSearchAgent] ${vlmModel} failed (${primaryErr instanceof Error ? primaryErr.message : primaryErr}), falling back to ${fbModel}`,
        );
        completion = await kabudaClient.chatCompletion({
          model: fbModel,
          maxTokens: 6144,
          temperature: 0.2,
          timeoutMs: 75_000,
          reasoningEffort: req.thinkingLevel,
          messages: browserMessages,
        });
      }

      costCny = completion.costCny;
      const parsed = JSON.parse(stripCodeFences(completion.text)) as Record<string, unknown>;
      const fallbackProfile: BrandDnaProfile = {
        id: `dna_link_${Date.now().toString(36)}`,
        brandName: `${capture.shopName || capture.pageTitle || '目标品牌'} · 逆向视觉 DNA`,
        positioningTagline: '12 维视觉实证逆向拆解的专属品牌 KV 基因',
        palette: {
          surfaceHex: '#EFECE6',
          primaryTextHex: '#18181B',
          secondaryTextHex: '#52525B',
          accentBgHex: '#18181B',
          accentTextHex: '#FFFFFF',
        },
        typography: {
          headingFontFamily: '"PingFang SC", "Inter", sans-serif',
          headingWeight: 600,
          letterSpacing: 2,
          layoutAlign: 'left',
          negativeSpaceRuleZh: '38% 呼吸感留白 · 杂志网格排版',
        },
        visualHammer: {
          summaryZh: '质感承托台面与柔和商业漫射光',
          scenePromptDirectiveEn:
            'matte natural stone plinth, soft diffused 45-degree studio daylight with feathered contact shadows, 38% uncluttered warm neutral negative space, editorial low-saturation color grading',
          lightingSignatureEn:
            'soft directional diffused window & studio lighting with gentle natural contact shadows',
        },
        copyTone: {
          toneZh: '克制、高级、直击核心材质质感卖点',
        },
        prohibitedElementsEn:
          'cluttered promotional badges, oversaturated neon glare, cheap glossy plastic reflections',
        isCustomExtracted: true,
        referenceThumbUrl: cachedExtractedUrls[0] ?? localHeroShotUrl ?? localDetailShotUrl,
      };

      const normalized = normalizeReverseBrandDnaPayload({
        parsed,
        fallbackProfile,
        referenceThumbUrl: cachedExtractedUrls[0] ?? localHeroShotUrl ?? localDetailShotUrl,
        referenceImageUrls: [
          ...cachedExtractedUrls.slice(0, 2),
          ...(localHeroShotUrl ? [localHeroShotUrl] : []),
          ...(localDetailShotUrl ? [localDetailShotUrl] : []),
        ].slice(0, 3),
        idPrefix: 'dna_link',
      });

      evidenceValid = normalized.evidenceValid;
      evidenceWarningZh = normalized.evidenceWarningZh;

      if (!evidenceValid) {
        replyText =
          evidenceWarningZh ||
          '本次网页抓取未能获取到该品牌的真实高清视觉样本（可能被平台登录拦截或搜索结果不匹配）。我不会替你凭空编造品牌 DNA——你可以点开「内置浏览器」直接登录淘宝看详情页，或者直接把 1~3 张目标品牌海报截图发给我，我立即用 12 维视觉逆向拆解！';
        extractedBrandDna = undefined;
      } else {
        styleBreakdown = normalized.styleBreakdown;
        replyText = normalized.replyZh;
        if (shouldBuildDna) {
          // ALWAYS save into Brand Assets library (`savedBrandDnas`) AND lock as default when requested!
          const upserted = studioMemoryStore.upsertBrandDnaAsset(normalized.brandDna, {
            setAsDefault: Boolean(req.extractBrandDna),
          });
          extractedBrandDna = upserted.saved;
        }
      }
    } catch (err) {
      console.warn(
        '[browserSearchAgent] VLM analysis fallback:',
        err instanceof Error ? err.message : err,
      );
    }
  }

  if (!replyText) {
    replyText = extractedBrandDna
      ? `已实时采集 **${capture.pageTitle || platformLabel}** 真实视觉样本，并按 image-prompt-reverse 12 维逆向拆解生成 **「${extractedBrandDna.brandName}」** 品牌 DNA（已自动写入品牌资产库）！`
      : `已完成 **${capture.pageTitle || req.query || platformLabel}** 的页面访问，但暂未提取到足够的清晰品牌图。建议发我 1~3 张品牌海报/详情页截图，或展开内置浏览器打开具体商品页后让我读取！`;
  }

  const research: BrowserResearchPayload = {
    mode: req.mode,
    engineUsed: capture.engineUsed,
    sourceUrl: capture.finalUrl ?? req.url,
    sourceTitle: capture.pageTitle || req.query,
    platformLabel,
    query: req.query,
    heroScreenshotUrl: localHeroShotUrl,
    detailScreenshotUrl: localDetailShotUrl,
    extractedImageUrls:
      cachedExtractedUrls.length > 0 ? cachedExtractedUrls : capture.extractedImageUrls,
    citations: capture.citations,
    styleBreakdown,
    extractedBrandDna,
    autoLockedDna: Boolean(req.extractBrandDna && extractedBrandDna),
    ...(evidenceValid === false
      ? {
          needsUserBrowserAction: true,
          userActionHintZh: evidenceWarningZh || replyText,
        }
      : {}),
  };

  const latencySec = Number(((performance.now() - t0) / 1000).toFixed(2));
  return {
    ok: true,
    mode: kabudaClient.isConfigured() ? 'live' : 'mock',
    model: vlmModel,
    reply: replyText,
    research,
    quickReplies: [
      '用刚提取的品牌 DNA 生成整套 5 张商品图',
      '按这个品牌 DNA 先在对话里生成一张场景垫图',
      '拆解我当前浏览器打开的另一个页面',
    ],
    costCny,
    latencySec,
  };
}
