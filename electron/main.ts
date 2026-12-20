/**
 * Kabuda Lumina — Cross-Platform Electron Main Process (macOS & Windows)
 *
 * Boots our embedded Express BFF + static Vite frontend in-process on `127.0.0.1:0`
 * (ephemeral port -> zero port conflicts, zero external Node/Bun required for end users),
 * persists `kabuda.config.json` in OS `userData`, and provides native OS window menus.
 */

import path from 'node:path';
import type http from 'node:http';
import { app, BrowserWindow, dialog, Menu, shell } from 'electron';

let mainWindow: BrowserWindow | null = null;
let embeddedServer: http.Server | null = null;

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
  process.env.LUMINA_DATA_DIR = app.getPath('userData');
  process.env.NODE_ENV = 'production';

  const appRoot = app.getAppPath();
  const staticDir = path.join(appRoot, 'dist');
  const serverBundlePath = path.join(__dirname, 'server.cjs');

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const serverMod = require(serverBundlePath) as {
    startLuminaServer: (opts: {
      port?: number;
      host?: string;
      staticDir?: string;
      fallbackToEphemeral?: boolean;
    }) => Promise<{ server: http.Server; port: number; url: string }>;
  };

  const started = await serverMod.startLuminaServer({
    port: 8787,
    host: '127.0.0.1',
    staticDir,
    fallbackToEphemeral: true,
  });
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
