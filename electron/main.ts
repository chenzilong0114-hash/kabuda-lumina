/**
 * Kabuda Lumina — Cross-Platform Electron Main Process (macOS & Windows)
 *
 * Boots our embedded Express BFF + static Vite frontend in-process on `127.0.0.1:0`
 * (ephemeral port -> zero port conflicts, zero external Node/Bun required for end users),
 * persists `kabuda.config.json` in OS `userData`, and provides native OS window menus.
 */

import fs from 'node:fs';
import Module from 'node:module';
import os from 'node:os';
import path from 'node:path';
import type http from 'node:http';
import { app, BrowserWindow, dialog, Menu, shell } from 'electron';

let mainWindow: BrowserWindow | null = null;
let embeddedServer: http.Server | null = null;

function parseSemverTuple(ver: string): [number, number, number] {
  const clean = String(ver || '0.0.0').replace(/^v/i, '').split('-')[0] ?? '0.0.0';
  const parts = clean.split('.').map((n) => Number.parseInt(n, 10) || 0);
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

function compareSemverTuple(a: string, b: string): number {
  const pa = parseSemverTuple(a);
  const pb = parseSemverTuple(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i]! !== pb[i]!) return pa[i]! > pb[i]! ? 1 : -1;
  }
  return 0;
}

interface ActiveOtaMeta {
  version: string;
  build: string;
  minShellVersion?: string;
  dir: string;
}

function resolveCandidateOtaBundle(
  dataDir: string,
  shellVersion: string,
): { serverPath: string; staticDir: string; version: string; build: string; pointerFile: string } | null {
  const otaRoot = path.join(dataDir, 'ota');
  const pointerFile = path.join(otaRoot, 'active.json');
  try {
    if (!fs.existsSync(pointerFile)) return null;
    const active = JSON.parse(fs.readFileSync(pointerFile, 'utf8')) as ActiveOtaMeta;
    if (!active?.dir || !active.version || !active.build) return null;
    if (active.minShellVersion && compareSemverTuple(active.minShellVersion, shellVersion) > 0) {
      return null;
    }
    const failedPath = path.join(otaRoot, 'failed.json');
    if (fs.existsSync(failedPath)) {
      const failed = JSON.parse(fs.readFileSync(failedPath, 'utf8')) as { blockedBuilds?: string[] };
      if (failed.blockedBuilds?.includes(`${active.version}-${active.build}`)) {
        return null;
      }
    }
    const serverPath = path.join(active.dir, 'server.cjs');
    const staticDir = path.join(active.dir, 'dist');
    if (!fs.existsSync(serverPath) || !fs.existsSync(path.join(staticDir, 'index.html'))) {
      return null;
    }
    return {
      serverPath,
      staticDir,
      version: active.version,
      build: active.build,
      pointerFile,
    };
  } catch {
    return null;
  }
}

function recordOtaRollback(dataDir: string, version: string, build: string, pointerFile: string): void {
  try {
    const failedPath = path.join(dataDir, 'ota', 'failed.json');
    let blockedBuilds: string[] = [];
    if (fs.existsSync(failedPath)) {
      const parsed = JSON.parse(fs.readFileSync(failedPath, 'utf8')) as { blockedBuilds?: string[] };
      if (Array.isArray(parsed.blockedBuilds)) blockedBuilds = parsed.blockedBuilds;
    }
    const key = `${version}-${build}`;
    if (!blockedBuilds.includes(key)) blockedBuilds.push(key);
    fs.mkdirSync(path.dirname(failedPath), { recursive: true });
    fs.writeFileSync(failedPath, JSON.stringify({ blockedBuilds: blockedBuilds.slice(-10) }, null, 2), 'utf8');
    if (fs.existsSync(pointerFile)) fs.unlinkSync(pointerFile);
  } catch {
    // ignore rollback logging error
  }
}

function triggerOpenUpdaterInRenderer(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    void mainWindow.webContents.executeJavaScript(
      `window.dispatchEvent(new CustomEvent('lumina:open-updater'))`,
    );
  }
}

// Prevent multiple desktop instances from fighting over IndexedDB
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function buildNativeMenu(): void {
  const isMac = process.platform === 'darwin';
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' as const, label: '关于 Kabuda Lumina' },
              {
                label: '检查更新…',
                click: () => triggerOpenUpdaterInRenderer(),
              },
              { type: 'separator' as const },
              { role: 'hide' as const, label: '隐藏窗口' },
              { role: 'hideOthers' as const, label: '隐藏其他' },
              { role: 'unhide' as const, label: '全部显示' },
              { type: 'separator' as const },
              { role: 'quit' as const, label: '退出 Kabuda Lumina' },
            ],
          },
        ]
      : []),
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' },
      ],
    },
    {
      label: '视图',
      submenu: [
        { role: 'reload', label: '刷新界面' },
        { role: 'forceReload', label: '强制刷新' },
        { role: 'toggleDevTools', label: '开发者工具' },
        { type: 'separator' },
        { role: 'resetZoom', label: '实际大小' },
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '切换全屏' },
      ],
    },
    {
      label: '帮助',
      submenu: [
        {
          label: '检查远程更新 / 自动更新设置',
          click: () => triggerOpenUpdaterInRenderer(),
        },
        { type: 'separator' },
        {
          label: '打开 Kabuda AI 算力控制台',
          click: () => void shell.openExternal('https://39.96.211.22'),
        },
        {
          label: 'GitHub 开源仓库 (kabuda-lumina)',
          click: () => void shell.openExternal('https://github.com/chenzilong0114-hash/kabuda-lumina'),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createDesktopWindow(): Promise<void> {
  process.env.LUMINA_DESKTOP = '1';
  process.env.LUMINA_NO_AUTO_LISTEN = '1';
  process.env.LUMINA_SERVE_STATIC = '1';
  const dataDir = path.join(os.homedir(), '.kabuda-lumina');
  process.env.LUMINA_DATA_DIR = dataDir;
  process.env.NODE_ENV = 'production';

  const shellVersion = app.getVersion() || process.env.LUMINA_VERSION_EMBEDDED || '1.3.0';
  const appRoot = app.getAppPath();
  const builtinStaticDir = path.join(appRoot, 'dist');
  const builtinServerPath = path.join(__dirname, 'server.cjs');

  type ServerMod = {
    startLuminaServer: (opts: {
      port?: number;
      host?: string;
      staticDir?: string;
      fallbackToEphemeral?: boolean;
      shellVersion?: string;
      runningFromOta?: boolean;
      activeOtaVersion?: string;
      activeOtaBuild?: string;
      onRequestRestart?: () => void;
    }) => Promise<{ server: http.Server; port: number; url: string }>;
  };

  const requestCleanRestart = () => {
    if (embeddedServer) {
      try {
        embeddedServer.close();
      } catch {
        // ignore
      }
      embeddedServer = null;
    }
    app.relaunch();
    app.exit(0);
  };

  // Crash-safe OTA boot: expose the Electron shell's bundled node_modules (e.g. playwright-core inside app.asar.unpacked)
  // to OTA server bundles loaded from ~/.kabuda-lumina/ota/versions/* so require('playwright-core') always succeeds!
  const shellNodeModules = [
    path.join(appRoot.replace(/app\.asar$/i, 'app.asar.unpacked'), 'node_modules'),
    path.join(appRoot, 'node_modules'),
  ].filter((p, idx, arr) => Boolean(p) && arr.indexOf(p) === idx && fs.existsSync(p));
  if (shellNodeModules.length > 0) {
    const existing = process.env.NODE_PATH ? process.env.NODE_PATH.split(path.delimiter) : [];
    process.env.NODE_PATH = [...shellNodeModules, ...existing].join(path.delimiter);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (Module as unknown as { _initPaths?: () => void })._initPaths?.();
  }

  let started: { server: http.Server; port: number; url: string } | null = null;
  const otaCandidate = resolveCandidateOtaBundle(dataDir, shellVersion);

  // Crash-safe OTA boot: try active remote hot-update bundle first, auto-rollback to built-in shell on any error
  if (otaCandidate) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const otaServerMod = require(otaCandidate.serverPath) as ServerMod;
      started = await otaServerMod.startLuminaServer({
        port: 8787,
        host: '127.0.0.1',
        staticDir: otaCandidate.staticDir,
        fallbackToEphemeral: true,
        shellVersion,
        runningFromOta: true,
        activeOtaVersion: otaCandidate.version,
        activeOtaBuild: otaCandidate.build,
        onRequestRestart: requestCleanRestart,
      });
    } catch (otaErr) {
      console.error('[kabuda-lumina] OTA boot failed, rolling back to built-in shell:', otaErr);
      recordOtaRollback(dataDir, otaCandidate.version, otaCandidate.build, otaCandidate.pointerFile);
      started = null;
    }
  }

  if (!started) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const serverMod = require(builtinServerPath) as ServerMod;
    started = await serverMod.startLuminaServer({
      port: 8787,
      host: '127.0.0.1',
      staticDir: builtinStaticDir,
      fallbackToEphemeral: true,
      shellVersion,
      runningFromOta: false,
      onRequestRestart: requestCleanRestart,
    });
  }
  embeddedServer = started.server;

  mainWindow = new BrowserWindow({
    width: 1480,
    height: 940,
    minWidth: 1120,
    minHeight: 700,
    title: 'Kabuda AI · Lumina 视觉工坊',
    backgroundColor: '#f8f9fb',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  // External links (`target="_blank"`) open cleanly in the user's default OS browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url) && !url.startsWith(started.url)) {
      void shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(started.url);
}

app.whenReady().then(async () => {
  buildNativeMenu();
  try {
    await createDesktopWindow();
  } catch (err) {
    dialog.showErrorBox(
      'Kabuda Lumina 启动失败',
      err instanceof Error ? `${err.message}\n\n${err.stack ?? ''}` : String(err),
    );
    app.quit();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createDesktopWindow();
    }
  });
});

app.on('before-quit', () => {
  if (embeddedServer) {
    try {
      embeddedServer.close();
    } catch {
      // ignore
    }
    embeddedServer = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
