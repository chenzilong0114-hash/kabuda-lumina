/**
 * Lumina Cross-Platform Built-In Browser Engine (Windows / macOS / Linux)
 *
 * - Zero external CLI dependency (`ego-browser` or `dsh` NOT required!).
 * - Auto-discovers standard system browsers out of the box:
 *   - Windows 10/11: Microsoft Edge (pre-installed on 100% of Windows PCs) or Google Chrome
 *   - macOS: Google Chrome, Microsoft Edge, Chromium, Brave, or cached Chrome for Testing
 *   - Linux: Google Chrome or Chromium
 * - Persists user login cookies & localStorage (e.g. Taobao / Tmall / Xiaohongshu QR login)
 *   in `~/.lumina-studio/builtin-browser-profile` across restarts.
 * - Broadcasts real-time live JPEG screencast frames + Agent cursor/action telemetry over
 *   Server-Sent Events (`GET /api/browser/stream`) so the user sees a live working preview
 *   box inside the chat and can expand an interactive built-in browser at any time!
 */

import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { join } from 'node:path';
import {
  chromium,
  type BrowserContext,
  type CDPSession,
  type Page,
} from 'playwright-core';
import type { BrowserSearchCitation } from '../src/types/document';

export interface LiveBrowserCursor {
  /** Normalized X in [0..1] across the 1280px viewport */
  nx: number;
  /** Normalized Y in [0..1] across the 800px viewport */
  ny: number;
  label?: string;
}

export interface LiveBrowserStateSnapshot {
  ready: boolean;
  busy: boolean;
  url: string;
  title: string;
  statusText: string;
  frameDataUrl?: string;
  cursor?: LiveBrowserCursor | null;
  osPlatform: string;
  engineLabel: string;
  updatedAt: number;
}

export interface BuiltinCaptureOutput {
  ok: boolean;
  engineUsed: 'builtin-chromium';
  finalUrl: string;
  pageTitle: string;
  shopName: string;
  priceText: string;
  textSnippets: string[];
  extractedImageUrls: string[];
  citations: BrowserSearchCitation[];
  heroScreenshotDataUrl?: string;
  detailScreenshotDataUrl?: string;
  needsUserBrowserAction?: boolean;
  userActionHintZh?: string;
}

const VIEWPORT_WIDTH = 1280;
const VIEWPORT_HEIGHT = 800;

function findCachedCftBinary(baseDir: string): string | null {
  try {
    if (!existsSync(baseDir)) return null;
    const entries = readdirSync(baseDir);
    for (const entry of entries) {
      const macPath = join(
        baseDir,
        entry,
        'Google Chrome for Testing.app',
        'Contents',
        'MacOS',
        'Google Chrome for Testing',
      );
      if (existsSync(macPath)) return macPath;
      const winPath = join(baseDir, entry, 'chrome-win64', 'chrome.exe');
      if (existsSync(winPath)) return winPath;
    }
  } catch {
    // Ignore
  }
  return null;
}

export function resolveCrossPlatformBrowserExecutable(): {
  executablePath?: string;
  label: string;
} {
  const customEnv = process.env.LUMINA_BROWSER_PATH?.trim();
  if (customEnv && existsSync(customEnv)) {
    return { executablePath: customEnv, label: 'Custom Chromium' };
  }

  const os = platform();

  if (os === 'win32') {
    const localAppData = process.env.LOCALAPPDATA ?? '';
    const programFiles = process.env['PROGRAMFILES'] ?? 'C:\\Program Files';
    const programFilesX86 =
      process.env['PROGRAMFILES(X86)'] ?? 'C:\\Program Files (x86)';

    const winCandidates: Array<{ path: string; label: string }> = [
      {
        path: join(programFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        label: 'Windows Chrome',
      },
      {
        path: join(programFilesX86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        label: 'Windows Chrome',
      },
      {
        path: join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe'),
        label: 'Windows Chrome',
      },
      {
        path: join(
          programFilesX86,
          'Microsoft',
          'Edge',
          'Application',
          'msedge.exe',
        ),
        label: 'Windows Edge Chromium',
      },
      {
        path: join(programFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        label: 'Windows Edge Chromium',
      },
      {
        path: join(localAppData, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
        label: 'Windows Edge Chromium',
      },
    ];
    for (const c of winCandidates) {
      if (c.path && existsSync(c.path)) {
        return { executablePath: c.path, label: c.label };
      }
    }
  }

  if (os === 'darwin') {
    const macCandidates: Array<{ path: string; label: string }> = [
      {
        path: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        label: 'macOS Built-in Chrome',
      },
      {
        path: '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        label: 'macOS Edge Chromium',
      },
      {
        path: '/Applications/Chromium.app/Contents/MacOS/Chromium',
        label: 'macOS Chromium',
      },
      {
        path: '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
        label: 'macOS Brave Chromium',
      },
    ];
    for (const c of macCandidates) {
      if (existsSync(c.path)) {
        return { executablePath: c.path, label: c.label };
      }
    }
    const cft = findCachedCftBinary(join(homedir(), '.agent-browser', 'browsers'));
    if (cft) {
      return { executablePath: cft, label: 'macOS Chrome for Testing' };
    }
  }

  if (os === 'linux') {
    const linuxCandidates = [
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
    ];
    for (const p of linuxCandidates) {
      if (existsSync(p)) {
        return { executablePath: p, label: 'Linux Chromium' };
      }
    }
  }

  // Let playwright-core try default bundled Chromium if installed
  return { executablePath: undefined, label: 'Playwright Chromium' };
}

class BuiltinBrowserManager extends EventEmitter {
  private context: BrowserContext | null = null;
  private page: Page | null = null;
  private cdp: CDPSession | null = null;
  private screencastRunning = false;
  private launchPromise: Promise<Page> | null = null;
  private activeSubscribers = 0;

  private state: LiveBrowserStateSnapshot = {
    ready: false,
    busy: false,
    url: 'about:blank',
    title: 'Lumina 内置跨平台浏览器',
    statusText: '内置浏览器就绪',
    frameDataUrl: undefined,
    cursor: null,
    osPlatform: platform(),
    engineLabel: resolveCrossPlatformBrowserExecutable().label,
    updatedAt: Date.now(),
  };

  public getState(): LiveBrowserStateSnapshot {
    return { ...this.state };
  }

  private emitState(patch: Partial<LiveBrowserStateSnapshot>): void {
    this.state = {
      ...this.state,
      ...patch,
      updatedAt: Date.now(),
    };
    this.emit('update', this.state);
  }

  public addStreamSubscriber(): void {
    this.activeSubscribers += 1;
    if (this.page && !this.screencastRunning) {
      void this.startScreencast();
    }
  }

  public removeStreamSubscriber(): void {
    this.activeSubscribers = Math.max(0, this.activeSubscribers - 1);
    if (this.activeSubscribers === 0 && !this.state.busy && this.screencastRunning) {
      void this.stopScreencast();
    }
  }

  public async ensurePage(): Promise<Page> {
    if (this.context && this.page && !this.page.isClosed()) {
      return this.page;
    }
    if (this.launchPromise) {
      return this.launchPromise;
    }

    this.launchPromise = (async () => {
      const profileDir = join(homedir(), '.lumina-studio', 'builtin-browser-profile');
      mkdirSync(profileDir, { recursive: true });
      const resolved = resolveCrossPlatformBrowserExecutable();

      this.emitState({
        busy: true,
        engineLabel: resolved.label,
        statusText: `正在启动内置浏览器 (${resolved.label})...`,
      });

      const ctx = await chromium.launchPersistentContext(profileDir, {
        ...(resolved.executablePath ? { executablePath: resolved.executablePath } : {}),
        headless: true,
        viewport: { width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT },
        deviceScaleFactor: 1.5,
        locale: 'zh-CN',
        ignoreHTTPSErrors: true,
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        args: [
          '--disable-blink-features=AutomationControlled',
          '--no-default-browser-check',
          '--no-first-run',
        ],
      });

      this.context = ctx;
      const existingPages = ctx.pages();
      const pg = existingPages[0] ?? (await ctx.newPage());
      await pg.setViewportSize({ width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT });

      pg.on('framenavigated', (frame) => {
        if (frame === pg.mainFrame()) {
          this.emitState({ url: pg.url() });
          void pg
            .title()
            .then((t) => {
              if (t) this.emitState({ title: t });
            })
            .catch(() => undefined);
        }
      });

      this.page = pg;
      this.cdp = null;
      this.screencastRunning = false;
      this.emitState({
        ready: true,
        busy: false,
        url: pg.url(),
        statusText: '内置浏览器已就绪',
      });

      if (this.activeSubscribers > 0) {
        await this.startScreencast();
      }
      return pg;
    })();

    try {
      return await this.launchPromise;
    } finally {
      this.launchPromise = null;
    }
  }

  private async startScreencast(): Promise<void> {
    if (!this.page || this.page.isClosed() || this.screencastRunning) return;
    try {
      if (!this.cdp) {
        this.cdp = await this.page.context().newCDPSession(this.page);
        this.cdp.on('Page.screencastFrame', (event: { data: string; sessionId: number }) => {
          void this.cdp
            ?.send('Page.screencastFrameAck', { sessionId: event.sessionId })
            .catch(() => undefined);
          if (event.data) {
            this.emitState({
              frameDataUrl: `data:image/jpeg;base64,${event.data}`,
            });
          }
        });
      }
      await this.cdp.send('Page.startScreencast', {
        format: 'jpeg',
        quality: 68,
        maxWidth: 1024,
        maxHeight: 640,
        everyNthFrame: 1,
      });
      this.screencastRunning = true;
    } catch {
      // Fallback gracefully to manual frame snapshots
    }
  }

  private async stopScreencast(): Promise<void> {
    if (!this.cdp || !this.screencastRunning) return;
    try {
      await this.cdp.send('Page.stopScreencast');
    } catch {
      // Ignore
    }
    this.screencastRunning = false;
  }

  public async pushManualFrame(patch?: Partial<LiveBrowserStateSnapshot>): Promise<string | undefined> {
    if (!this.page || this.page.isClosed()) return undefined;
    try {
      const buf = await this.page.screenshot({
        type: 'jpeg',
        quality: 76,
      });
      const dataUrl = `data:image/jpeg;base64,${buf.toString('base64')}`;
      const title = await this.page.title().catch(() => this.state.title);
      this.emitState({
        url: this.page.url(),
        title: title || this.state.title,
        frameDataUrl: dataUrl,
        ...(patch ?? {}),
      });
      return dataUrl;
    } catch {
      if (patch) this.emitState(patch);
      return this.state.frameDataUrl;
    }
  }

  /**
   * User Interactive Remote Control: navigate built-in browser to any URL or search keyword.
   */
  public async navigateInteractive(rawInput: string): Promise<LiveBrowserStateSnapshot> {
    const page = await this.ensurePage();
    await this.startScreencast();

    const trimmed = rawInput.trim();
    let targetUrl = trimmed;
    if (!/^https?:\/\//i.test(trimmed)) {
      if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(trimmed)) {
        targetUrl = `https://${trimmed}`;
      } else {
        targetUrl = `https://cn.bing.com/search?q=${encodeURIComponent(trimmed)}`;
      }
    }

    this.emitState({
      busy: true,
      url: targetUrl,
      statusText: `正在打开 ${targetUrl.slice(0, 56)}...`,
      cursor: { nx: 0.5, ny: 0.12, label: '跳转目标地址' },
    });

    try {
      await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 18_000 });
      await page.waitForTimeout(700);
    } catch {
      // Even on slow subresources, keep whatever rendered
    }

    await this.pushManualFrame({
      busy: false,
      statusText: '页面加载完成（可直接点击、滚动或一键拆解品牌 DNA）',
      cursor: null,
    });
    return this.getState();
  }

  /**
   * User Interactive Remote Control: forward mouse clicks, wheel scrolls, keyboard input, and history buttons.
   */
  public async interact(action: {
    type: 'click' | 'wheel' | 'type' | 'key' | 'back' | 'forward' | 'reload';
    nx?: number;
    ny?: number;
    deltaX?: number;
    deltaY?: number;
    text?: string;
    key?: string;
  }): Promise<LiveBrowserStateSnapshot> {
    const page = await this.ensurePage();
    await this.startScreencast();

    const px = Math.round(Math.max(0, Math.min(1, action.nx ?? 0.5)) * VIEWPORT_WIDTH);
    const py = Math.round(Math.max(0, Math.min(1, action.ny ?? 0.5)) * VIEWPORT_HEIGHT);

    try {
      if (action.type === 'click') {
        this.emitState({
          cursor: { nx: px / VIEWPORT_WIDTH, ny: py / VIEWPORT_HEIGHT, label: '点击' },
        });
        await page.mouse.click(px, py);
        await page.waitForTimeout(350);
      } else if (action.type === 'wheel') {
        await page.mouse.move(px, py);
        await page.mouse.wheel(action.deltaX ?? 0, action.deltaY ?? 320);
        await page.waitForTimeout(180);
      } else if (action.type === 'type' && action.text) {
        await page.keyboard.insertText(action.text);
        await page.waitForTimeout(160);
      } else if (action.type === 'key' && action.key) {
        await page.keyboard.press(action.key);
        await page.waitForTimeout(260);
      } else if (action.type === 'back') {
        await page.goBack({ waitUntil: 'domcontentloaded', timeout: 8_000 }).catch(() => undefined);
      } else if (action.type === 'forward') {
        await page
          .goForward({ waitUntil: 'domcontentloaded', timeout: 8_000 })
          .catch(() => undefined);
      } else if (action.type === 'reload') {
        await page.reload({ waitUntil: 'domcontentloaded', timeout: 12_000 }).catch(() => undefined);
      }
    } catch {
      // Ignore transient navigation/input errors
    }

    await this.pushManualFrame({ cursor: null });
    return this.getState();
  }

  /**
   * Agent Automated Browser Task with Live Streaming Preview, Smooth Visible Scrolling & Honest Login Handoff!
   */
  public async runAutomatedCapture(params: {
    mode:
      | 'inspect_url'
      | 'web_search'
      | 'taobao_search'
      | 'inspect_active_tab'
      | 'operate_browser';
    targetUrl?: string;
    query?: string;
  }): Promise<BuiltinCaptureOutput> {
    const page = await this.ensurePage();
    await this.startScreencast();

    const query = (params.query ?? '').trim();
    let destUrl = (params.targetUrl ?? '').trim();

    try {
      if (params.mode === 'inspect_active_tab') {
        const curUrl = page.url();
        if (!curUrl || curUrl === 'about:blank') {
          await this.pushManualFrame({
            busy: false,
            statusText: '内置浏览器当前为空白页，请先输入淘宝/品牌网址或直接粘贴链接',
            cursor: null,
          });
          return {
            ok: true,
            engineUsed: 'builtin-chromium',
            finalUrl: '',
            pageTitle: '',
            shopName: '',
            priceText: '',
            textSnippets: [],
            extractedImageUrls: [],
            citations: [],
            needsUserBrowserAction: true,
            userActionHintZh:
              '内置浏览器当前尚未打开页面。您可以点击「展开内置浏览器」访问任意淘宝/品牌页，或直接把商品链接发到对话框！',
          };
        }

        this.emitState({
          busy: true,
          statusText: '📸 正在读取内置浏览器当前页面主视觉...',
          cursor: { nx: 0.48, ny: 0.36, label: '采集当前画面' },
        });
        const heroShot = await this.pushManualFrame();

        this.emitState({
          statusText: '🖱️ 正在向下滚动采集详情版式与色彩...',
          cursor: { nx: 0.52, ny: 0.58, label: '滚动采集详情 KV' },
        });
        await page.mouse.move(640, 440);
        await page.mouse.wheel(0, 560);
        await page.waitForTimeout(450);
        const detailShot = await this.pushManualFrame();

        const domInfo = await this.extractDomMetadata(page);
        this.emitState({
          busy: false,
          statusText: '🧬 页面采样完成，正在提炼品牌 DNA...',
          cursor: null,
        });

        return {
          ok: true,
          engineUsed: 'builtin-chromium',
          finalUrl: page.url(),
          pageTitle: await page.title().catch(() => ''),
          shopName: domInfo.shopName,
          priceText: domInfo.priceText,
          textSnippets: domInfo.snippets,
          extractedImageUrls: domInfo.imgs,
          citations: [],
          heroScreenshotDataUrl: heroShot,
          detailScreenshotDataUrl: detailShot,
        };
      }

      if (params.mode === 'web_search') {
        const searchUrl = `https://cn.bing.com/search?q=${encodeURIComponent(query)}`;
        this.emitState({
          busy: true,
          url: searchUrl,
          statusText: `🔍 正在实时搜索：${query.slice(0, 32)}...`,
          cursor: { nx: 0.38, ny: 0.18, label: '实时检索关键词' },
        });
        await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 15_000 }).catch(() => undefined);
        await page
          .waitForFunction(
            () => document.querySelectorAll('#b_results > li.b_algo').length >= 2,
            undefined,
            { timeout: 4500 },
          )
          .catch(() => undefined);
        await page.waitForTimeout(350);
        const detailShot = await this.pushManualFrame({
          statusText: '📑 已获取全网权威检索结果，正在采集品牌 KV 视觉海报墙...',
          cursor: { nx: 0.45, ny: 0.42, label: '提取检索摘要' },
        });

        const citations = await page
          .evaluate(() => {
            const clean = (s?: string | null) => (s || '').replace(/\s+/g, ' ').trim();
            return [...document.querySelectorAll('#b_results > li.b_algo')]
              .slice(0, 7)
              .map((li) => {
                const a = li.querySelector('h2 a') as HTMLAnchorElement | null;
                const cap = li.querySelector('.b_caption p, .b_lineclamp2, .b_lineclamp3, p');
                return {
                  title: clean(a?.textContent),
                  url: a?.href || '',
                  snippet: clean(cap?.textContent).slice(0, 180),
                };
              })
              .filter((item) => item.title && item.url.startsWith('http'));
          })
          .catch(() => [] as BrowserSearchCitation[]);

        const imgQuery = /kv|风格|视觉|海报|主图|包装|设计|dna/i.test(query)
          ? query
          : `${query} 电商KV 视觉风格 海报设计`;
        const imgUrl = `https://cn.bing.com/images/search?q=${encodeURIComponent(imgQuery)}`;

        this.emitState({
          url: imgUrl,
          statusText: `🖼️ 正在巡航「${query.slice(0, 18)}」KV 视觉海报矩阵...`,
          cursor: { nx: 0.54, ny: 0.48, label: '巡航 KV 海报墙' },
        });
        await page.goto(imgUrl, { waitUntil: 'domcontentloaded', timeout: 15_000 }).catch(() => undefined);
        await page.waitForTimeout(950);
        await page.mouse.move(640, 420);
        await page.mouse.wheel(0, 185);
        await page.waitForTimeout(450);

        const heroShot = await this.pushManualFrame({
          busy: false,
          statusText: '🧬 视觉样本采集完成，正在合成品牌 DNA...',
          cursor: null,
        });

        return {
          ok: true,
          engineUsed: 'builtin-chromium',
          finalUrl: page.url(),
          pageTitle: await page.title().catch(() => query),
          shopName: '',
          priceText: '',
          textSnippets: citations.map((c) => `${c.title} — ${c.snippet ?? ''}`),
          extractedImageUrls: [],
          citations,
          heroScreenshotDataUrl: heroShot,
          detailScreenshotDataUrl: detailShot,
        };
      }

      // mode === 'inspect_url' | 'taobao_search' | 'operate_browser'
      if (!destUrl) {
        if (/小红书/.test(query)) {
          const q = query.replace(/小红书|搜一下|搜索|打开/g, '').trim() || query;
          destUrl = `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(q)}`;
        } else if (/京东/.test(query)) {
          const q = query.replace(/京东|搜一下|搜索|打开/g, '').trim() || query;
          destUrl = `https://search.jd.com/Search?keyword=${encodeURIComponent(q)}`;
        } else if (params.mode === 'taobao_search' || /淘宝|天猫/.test(query)) {
          const q =
            query
              .replace(/去?在?(?:淘宝|天猫)(?:上|里)?(?:帮我)?(?:搜一下|搜索|查找|看看|打开)?/g, '')
              .replace(/的?风格.*|并?形成.*|生成.*/g, '')
              .trim() || query;
          destUrl = `https://s.taobao.com/search?q=${encodeURIComponent(q)}`;
        } else {
          destUrl = `https://cn.bing.com/search?q=${encodeURIComponent(query)}`;
        }
      }

      this.emitState({
        busy: true,
        url: destUrl,
        statusText: `🌐 内置浏览器正在打开：${destUrl.slice(0, 52)}...`,
        cursor: { nx: 0.46, ny: 0.22, label: '打开目标链接' },
      });

      await page.goto(destUrl, { waitUntil: 'domcontentloaded', timeout: 18_000 }).catch(() => undefined);
      await page.waitForTimeout(1100);
      const heroShot = await this.pushManualFrame({
        statusText: '📸 已捕获首屏视觉画面，正在检测页面状态...',
        cursor: { nx: 0.5, ny: 0.44, label: '首屏主视觉采样' },
      });

      // Honest Login / Verification Gate Check (NEVER bypass or solve CAPTCHAs!)
      const gate = await page
        .evaluate(() => {
          const u = location.href.toLowerCase();
          const txt = (document.body?.innerText || '').slice(0, 1600);
          const isLoginRedirect =
            u.includes('login.taobao.com') ||
            u.includes('login.tmall.com') ||
            u.includes('sec.taobao.com') ||
            u.includes('passport.jd.com');
          const hasVerifyModal = Boolean(
            document.querySelector(
              'iframe[src*="login.taobao"], iframe[src*="mini_login"], #login-form, .login-box, [class*="login-content"]',
            ) ||
              (document.querySelector(
                '#nc_1_wrapper, .baxia-dialog-content, .J_MIDDLEWARE_FRAME_WIDGET',
              ) &&
                (txt.includes('验证') || txt.includes('滑块') || txt.includes('扫码登录'))) ||
              txt.includes('密码登录') && txt.includes('短信登录'),
          );
          return { isLoginRedirect, hasVerifyModal };
        })
        .catch(() => ({ isLoginRedirect: false, hasVerifyModal: false }));

      if (gate.isLoginRedirect || gate.hasVerifyModal) {
        this.emitState({
          busy: false,
          statusText: '🔒 页面需要登录确认 — 可点右上角「展开内置浏览器」直接扫码登录（登录态自动持久保存）',
          cursor: null,
        });
        return {
          ok: true,
          engineUsed: 'builtin-chromium',
          finalUrl: page.url(),
          pageTitle: await page.title().catch(() => ''),
          shopName: '',
          priceText: '',
          textSnippets: [],
          extractedImageUrls: [],
          citations: [],
          heroScreenshotDataUrl: heroShot,
          needsUserBrowserAction: true,
          userActionHintZh:
            '已在内置浏览器打开该淘宝/电商页面，平台提示需登录确认。您可以直接点击下方预览框的「⤢ 展开内置浏览器」扫码登录（Windows 与 Mac 均自动持久保存登录态），完成后点「继续拆解」即可！',
        };
      }

      // Smooth multi-step visible scrolling so the user watches the live preview box work!
      await page.mouse.move(640, 460);
      for (let step = 1; step <= 3; step++) {
        this.emitState({
          statusText: `🖱️ 正在滚动浏览页面 KV 与排版细节 (${step}/3)...`,
          cursor: {
            nx: 0.48 + step * 0.03,
            ny: 0.35 + step * 0.12,
            label: '滚动巡航详情视觉',
          },
        });
        await page.mouse.wheel(0, 260);
        await page.waitForTimeout(320);
      }

      const detailShot = await this.pushManualFrame({
        busy: false,
        statusText: '🧬 双屏视觉采样完成，正在提炼 5 维品牌 DNA...',
        cursor: null,
      });

      const domInfo = await this.extractDomMetadata(page);

      return {
        ok: true,
        engineUsed: 'builtin-chromium',
        finalUrl: page.url(),
        pageTitle: await page.title().catch(() => ''),
        shopName: domInfo.shopName,
        priceText: domInfo.priceText,
        textSnippets: domInfo.snippets,
        extractedImageUrls: domInfo.imgs,
        citations: [],
        heroScreenshotDataUrl: heroShot,
        detailScreenshotDataUrl: detailShot,
      };
    } catch (err) {
      this.emitState({
        busy: false,
        statusText: '内置浏览器采样结束',
        cursor: null,
      });
      throw err;
    } finally {
      if (this.activeSubscribers === 0 && !this.state.busy) {
        void this.stopScreencast();
      }
    }
  }

  private async extractDomMetadata(page: Page): Promise<{
    shopName: string;
    priceText: string;
    snippets: string[];
    imgs: string[];
  }> {
    return page
      .evaluate(() => {
        const clean = (s?: string | null) => (s || '').replace(/\s+/g, ' ').trim();
        const shopEl = document.querySelector(
          "[class*='ShopHeader'] [class*='shopName'], [class*='shop-name'], .tb-shop-name, [class*='storeName'], meta[property='og:site_name']",
        );
        const shopName = shopEl
          ? clean(shopEl.getAttribute?.('content') || shopEl.textContent)
          : '';
        const priceEl = document.querySelector(
          "[class*='Price'] [class*='priceText'], .tb-rmb-num, [class*='price']",
        );
        const priceText = priceEl ? clean(priceEl.textContent).slice(0, 32) : '';
        const snippets = [
          ...document.querySelectorAll(
            "h1, h2, h3, [class*='title'], [class*='ItemTitle'], [class*='subTitle'], [class*='desc'], p",
          ),
        ]
          .map((el) => clean(el.textContent))
          .filter((t) => t.length >= 5 && t.length <= 140)
          .slice(0, 16);
        const imgs = [...document.querySelectorAll('img')]
          .filter(
            (img) =>
              (img.naturalWidth || img.width) >= 240 &&
              (img.naturalHeight || img.height) >= 240,
          )
          .map((img) => img.currentSrc || img.src)
          .filter((u) => u && u.startsWith('http'))
          .slice(0, 5);
        return { shopName, priceText, snippets, imgs };
      })
      .catch(() => ({ shopName: '', priceText: '', snippets: [], imgs: [] }));
  }
}

export const builtinBrowserManager = new BuiltinBrowserManager();
