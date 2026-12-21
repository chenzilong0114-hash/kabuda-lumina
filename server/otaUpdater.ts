/**
 * Kabuda Lumina — Cross-Platform Remote Hot-Update & Auto-Updater (OTA) Engine
 *
 * Delivers lightweight ~1-2 MB frontend (`dist/`) + backend (`server.cjs`) updates
 * directly from `https://39.96.211.22/updates/lumina/latest.json` without forcing
 * macOS or Windows users to re-download / reinstall the full 130 MB desktop package:
 * - Zero macOS Squirrel notarization blockers (runs inside the signed/installed shell)
 * - Exact SHA-256 integrity verification before extraction
 * - Atomic `active.json` pointer swap + automatic crash-safe rollback in `electron/main.ts`
 * - TLS-resilient downloader with pre-handshake retry (works smoothly behind VPN/Shadowrocket)
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

export interface RemoteOtaManifest {
  version: string;
  build: string;
  releasedAt: string;
  minShellVersion: string;
  channel?: string;
  notesZh: string[];
  bundleUrl: string;
  bundleSha256: string;
  bundleSizeBytes: number;
  macDmgUrl?: string;
  winInstallerUrl?: string;
}

export interface ActiveOtaPointer {
  version: string;
  build: string;
  minShellVersion: string;
  dir: string;
  appliedAt: string;
}

export interface OtaUpdaterConfig {
  autoUpdateEnabled: boolean;
  feedUrl?: string;
}

export interface OtaUpdaterStatus {
  ok: true;
  currentVersion: string;
  currentBuild: string;
  shellVersion: string;
  runningFromOta: boolean;
  isDesktop: boolean;
  autoUpdateEnabled: boolean;
  feedUrl: string;
  checking: boolean;
  downloading: boolean;
  downloadProgress: number;
  lastCheckedAt: string | null;
  updateAvailable: boolean;
  needsFullInstaller: boolean;
  readyToRestart: boolean;
  pendingVersion: string | null;
  pendingBuild: string | null;
  remoteManifest: RemoteOtaManifest | null;
  lastError: string | null;
}

interface OtaBundleArchive {
  schemaVersion: 1;
  version: string;
  build: string;
  minShellVersion: string;
  createdAt: string;
  files: Record<string, string>; // relative path (e.g. "server.cjs", "dist/index.html") -> base64 content
}

export const DEFAULT_OTA_FEED_URL = 'https://39.96.211.22/updates/lumina/latest.json';

function parseSemver(ver: string): [number, number, number] {
  const clean = String(ver || '0.0.0').replace(/^v/i, '').split('-')[0] ?? '0.0.0';
  const parts = clean.split('.').map((n) => Number.parseInt(n, 10) || 0);
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i]! !== pb[i]!) return pa[i]! > pb[i]! ? 1 : -1;
  }
  return 0;
}

/**
 * Returns > 0 if (remoteVer, remoteBuild) is strictly newer than (curVer, curBuild).
 */
export function compareVersionAndBuild(
  remoteVer: string,
  remoteBuild: string,
  curVer: string,
  curBuild: string,
): number {
  const sem = compareSemver(remoteVer, curVer);
  if (sem !== 0) return sem;
  const rb = String(remoteBuild || '').trim();
  const cb = String(curBuild || '').trim();
  if (!rb || !cb || rb === cb) return 0;
  return rb > cb ? 1 : -1;
}

function resolveDataDir(): string {
  return process.env.LUMINA_DATA_DIR || path.join(os.homedir(), '.kabuda-lumina');
}

function resolveOtaRoot(): string {
  return path.join(resolveDataDir(), 'ota');
}

function readJsonSafe<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
  } catch {
    return null;
  }
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function fetchBufferResilient(
  urlStr: string,
  options?: {
    timeoutMs?: number;
    onProgress?: (pct: number) => void;
    maxRedirects?: number;
  },
): Promise<Buffer> {
  const timeoutMs = options?.timeoutMs ?? 45_000;
  const maxRedirects = options?.maxRedirects ?? 4;
  const maxRetries = 3;
  const backoffs = [400, 1100, 2200];

  const fetchOnce = (target: string, attempt: number, redirectsLeft: number): Promise<Buffer> =>
    new Promise((resolve, reject) => {
      const parsed = new URL(target);
      const isHttps = parsed.protocol === 'https:';
      const transport = isHttps ? https : http;
      const agent = isHttps
        ? new https.Agent({
            rejectUnauthorized: false,
            keepAlive: false,
            maxCachedSessions: 0,
            ...(attempt === maxRetries ? { minVersion: 'TLSv1.2', maxVersion: 'TLSv1.2' } : {}),
          })
        : undefined;

      const req = transport.request(
        {
          protocol: parsed.protocol,
          hostname: parsed.hostname,
          port: parsed.port || (isHttps ? 443 : 80),
          path: `${parsed.pathname}${parsed.search}`,
          method: 'GET',
          headers: {
            Accept: '*/*',
            'Cache-Control': 'no-cache',
            'User-Agent': 'Kabuda-Lumina-OTA/1.3',
          },
          agent,
          timeout: timeoutMs,
        },
        (res) => {
          const status = res.statusCode ?? 0;
          const loc = res.headers.location;
          if (status >= 300 && status < 400 && loc && redirectsLeft > 0) {
            res.resume();
            agent?.destroy();
            const nextUrl = new URL(loc, target).toString();
            void fetchOnce(nextUrl, attempt, redirectsLeft - 1).then(resolve, reject);
            return;
          }
          if (status < 200 || status >= 300) {
            res.resume();
            agent?.destroy();
            reject(new Error(`更新服务器返回 HTTP ${status}`));
            return;
          }
          const total = Number(res.headers['content-length'] ?? 0) || 0;
          const chunks: Buffer[] = [];
          let received = 0;
          res.on('data', (chunk: Buffer | string) => {
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            chunks.push(buf);
            received += buf.byteLength;
            if (total > 0 && options?.onProgress) {
              options.onProgress(Math.min(95, Math.round((received / total) * 95)));
            }
          });
          res.on('end', () => {
            agent?.destroy();
            resolve(Buffer.concat(chunks));
          });
          res.on('error', (err) => {
            agent?.destroy();
            reject(err);
          });
        },
      );
      req.on('timeout', () => {
        agent?.destroy();
        req.destroy(new Error(`请求更新服务器超时 (${Math.round(timeoutMs / 1000)}s)`));
      });
      req.on('error', (err) => {
        agent?.destroy();
        reject(err);
      });
      req.end();
    });

  return (async () => {
    let lastErr: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fetchOnce(urlStr, attempt, maxRedirects);
      } catch (err) {
        lastErr = err;
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, backoffs[attempt] ?? 1500));
        }
      }
    }
    throw lastErr;
  })();
}

class OtaUpdaterManager {
  private currentVersion = '1.3.0';
  private currentBuild = '00000000.0000';
  private shellVersion = '1.3.0';
  private runningFromOta = false;
  private isDesktop = false;
  private onRequestRestart: (() => void) | null = null;

  private checking = false;
  private downloading = false;
  private downloadProgress = 0;
  private lastCheckedAt: string | null = null;
  private updateAvailable = false;
  private needsFullInstaller = false;
  private readyToRestart = false;
  private pendingVersion: string | null = null;
  private pendingBuild: string | null = null;
  private remoteManifest: RemoteOtaManifest | null = null;
  private lastError: string | null = null;

  public configureRuntime(opts: {
    currentVersion: string;
    currentBuild: string;
    shellVersion?: string;
    runningFromOta?: boolean;
    isDesktop?: boolean;
    onRequestRestart?: () => void;
  }): void {
    this.currentVersion = opts.currentVersion;
    this.currentBuild = opts.currentBuild;
    this.shellVersion = opts.shellVersion || opts.currentVersion;
    this.runningFromOta = Boolean(opts.runningFromOta);
    this.isDesktop = Boolean(opts.isDesktop);
    this.onRequestRestart = opts.onRequestRestart ?? null;

    // Detect if a newer OTA bundle was already staged on disk waiting for restart
    const active = readJsonSafe<ActiveOtaPointer>(path.join(resolveOtaRoot(), 'active.json'));
    if (
      active &&
      active.dir &&
      fs.existsSync(path.join(active.dir, 'server.cjs')) &&
      compareVersionAndBuild(active.version, active.build, this.currentVersion, this.currentBuild) > 0
    ) {
      this.readyToRestart = true;
      this.pendingVersion = active.version;
      this.pendingBuild = active.build;
    }
  }

  private loadConfig(): OtaUpdaterConfig {
    const cfg = readJsonSafe<Partial<OtaUpdaterConfig>>(path.join(resolveOtaRoot(), 'config.json'));
    return {
      autoUpdateEnabled: cfg?.autoUpdateEnabled !== false,
      feedUrl:
        typeof cfg?.feedUrl === 'string' && cfg.feedUrl.trim()
          ? cfg.feedUrl.trim()
          : undefined,
    };
  }

  public getFeedUrl(): string {
    if (process.env.LUMINA_UPDATE_FEED_URL?.trim()) {
      return process.env.LUMINA_UPDATE_FEED_URL.trim();
    }
    return this.loadConfig().feedUrl || DEFAULT_OTA_FEED_URL;
  }

  public updateSettings(patch: Partial<OtaUpdaterConfig>): OtaUpdaterStatus {
    const cur = this.loadConfig();
    const next: OtaUpdaterConfig = {
      autoUpdateEnabled:
        typeof patch.autoUpdateEnabled === 'boolean'
          ? patch.autoUpdateEnabled
          : cur.autoUpdateEnabled,
      ...(typeof patch.feedUrl === 'string' && patch.feedUrl.trim()
        ? { feedUrl: patch.feedUrl.trim() }
        : cur.feedUrl
          ? { feedUrl: cur.feedUrl }
          : {}),
    };
    writeJsonAtomic(path.join(resolveOtaRoot(), 'config.json'), next);
    return this.getStatus();
  }

  public getStatus(): OtaUpdaterStatus {
    const cfg = this.loadConfig();
    return {
      ok: true,
      currentVersion: this.currentVersion,
      currentBuild: this.currentBuild,
      shellVersion: this.shellVersion,
      runningFromOta: this.runningFromOta,
      isDesktop: this.isDesktop,
      autoUpdateEnabled: cfg.autoUpdateEnabled,
      feedUrl: this.getFeedUrl(),
      checking: this.checking,
      downloading: this.downloading,
      downloadProgress: this.downloadProgress,
      lastCheckedAt: this.lastCheckedAt,
      updateAvailable: this.updateAvailable,
      needsFullInstaller: this.needsFullInstaller,
      readyToRestart: this.readyToRestart,
      pendingVersion: this.pendingVersion,
      pendingBuild: this.pendingBuild,
      remoteManifest: this.remoteManifest,
      lastError: this.lastError,
    };
  }

  public async checkForUpdates(opts?: { autoApplyIfEnabled?: boolean }): Promise<OtaUpdaterStatus> {
    if (this.checking) return this.getStatus();
    this.checking = true;
    this.lastError = null;
    try {
      const feedUrl = this.getFeedUrl();
      const cacheBustUrl = `${feedUrl}${feedUrl.includes('?') ? '&' : '?'}t=${Date.now()}`;
      const raw = await fetchBufferResilient(cacheBustUrl, { timeoutMs: 20_000 });
      const manifest = JSON.parse(raw.toString('utf8')) as RemoteOtaManifest;
      if (!manifest || typeof manifest.version !== 'string' || typeof manifest.bundleUrl !== 'string') {
        throw new Error('远端更新清单格式无效');
      }

      this.remoteManifest = manifest;
      this.lastCheckedAt = new Date().toISOString();

      const effectiveCurVer = this.pendingVersion || this.currentVersion;
      const effectiveCurBuild = this.pendingBuild || this.currentBuild;
      const cmp = compareVersionAndBuild(
        manifest.version,
        manifest.build || '',
        effectiveCurVer,
        effectiveCurBuild,
      );

      this.updateAvailable = cmp > 0;
      this.needsFullInstaller =
        this.updateAvailable &&
        Boolean(manifest.minShellVersion) &&
        compareSemver(manifest.minShellVersion, this.shellVersion) > 0;

      // Also check if this remote build was previously rolled back due to startup crash
      const failedMeta = readJsonSafe<{ blockedBuilds?: string[] }>(
        path.join(resolveOtaRoot(), 'failed.json'),
      );
      const buildKey = `${manifest.version}-${manifest.build}`;
      if (this.updateAvailable && failedMeta?.blockedBuilds?.includes(buildKey)) {
        this.updateAvailable = false;
        this.lastError = `版本 ${buildKey} 曾启动异常已被安全跳过`;
      }

      const cfg = this.loadConfig();
      if (
        this.updateAvailable &&
        !this.needsFullInstaller &&
        !this.readyToRestart &&
        opts?.autoApplyIfEnabled &&
        cfg.autoUpdateEnabled &&
        this.isDesktop
      ) {
        this.checking = false;
        return await this.applyRemoteUpdate();
      }
      return this.getStatus();
    } catch (err) {
      this.lastCheckedAt = new Date().toISOString();
      this.lastError = err instanceof Error ? err.message : String(err);
      return this.getStatus();
    } finally {
      this.checking = false;
    }
  }

  public async applyRemoteUpdate(): Promise<OtaUpdaterStatus> {
    if (this.downloading) return this.getStatus();
    if (!this.remoteManifest) {
      await this.checkForUpdates({ autoApplyIfEnabled: false });
    }
    const manifest = this.remoteManifest;
    if (!manifest) {
      throw new Error(this.lastError || '未能获取远端更新清单');
    }
    if (
      manifest.minShellVersion &&
      compareSemver(manifest.minShellVersion, this.shellVersion) > 0
    ) {
      this.needsFullInstaller = true;
      throw new Error(
        `此更新包含底层桌面壳升级（需要 v${manifest.minShellVersion}），请点击下载新版安装包覆盖安装`,
      );
    }

    this.downloading = true;
    this.downloadProgress = 5;
    this.lastError = null;

    try {
      const gzBuffer = await fetchBufferResilient(manifest.bundleUrl, {
        timeoutMs: 90_000,
        onProgress: (pct) => {
          this.downloadProgress = Math.max(5, Math.min(88, pct));
        },
      });

      this.downloadProgress = 90;
      const actualSha = crypto.createHash('sha256').update(gzBuffer).digest('hex');
      if (manifest.bundleSha256 && actualSha.toLowerCase() !== manifest.bundleSha256.toLowerCase()) {
        throw new Error('更新包 SHA-256 校验未通过，已自动放弃以保护应用安全');
      }

      this.downloadProgress = 94;
      const jsonBuf = zlib.gunzipSync(gzBuffer);
      const archive = JSON.parse(jsonBuf.toString('utf8')) as OtaBundleArchive;
      if (
        !archive ||
        archive.schemaVersion !== 1 ||
        !archive.files ||
        typeof archive.files['server.cjs'] !== 'string' ||
        typeof archive.files['dist/index.html'] !== 'string'
      ) {
        throw new Error('热更新包结构不完整（缺少核心前端或后端文件）');
      }

      const otaRoot = resolveOtaRoot();
      const safeTag = `${manifest.version}-${manifest.build || Date.now()}`.replace(
        /[^a-zA-Z0-9._-]+/g,
        '_',
      );
      const targetDir = path.join(otaRoot, 'versions', safeTag);
      const stageDir = `${targetDir}.staging_${Date.now()}`;
      fs.mkdirSync(stageDir, { recursive: true });

      try {
        for (const [relRaw, b64] of Object.entries(archive.files)) {
          const normalized = path.posix.normalize(relRaw).replace(/^\/+/, '');
          if (
            !normalized ||
            normalized.startsWith('..') ||
            normalized.includes('/../') ||
            path.isAbsolute(normalized)
          ) {
            throw new Error(`非法热更新文件路径：${relRaw}`);
          }
          const absPath = path.join(stageDir, ...normalized.split('/'));
          fs.mkdirSync(path.dirname(absPath), { recursive: true });
          fs.writeFileSync(absPath, Buffer.from(b64, 'base64'));
        }
        writeJsonAtomic(path.join(stageDir, 'manifest.json'), manifest);

        if (fs.existsSync(targetDir)) {
          fs.rmSync(targetDir, { recursive: true, force: true });
        }
        fs.renameSync(stageDir, targetDir);
      } catch (extractErr) {
        fs.rmSync(stageDir, { recursive: true, force: true });
        throw extractErr;
      }

      const pointer: ActiveOtaPointer = {
        version: manifest.version,
        build: manifest.build,
        minShellVersion: manifest.minShellVersion || this.shellVersion,
        dir: targetDir,
        appliedAt: new Date().toISOString(),
      };
      writeJsonAtomic(path.join(otaRoot, 'active.json'), pointer);

      // Prune older OTA folders (keep current active + 1 previous backup)
      try {
        const versionsRoot = path.join(otaRoot, 'versions');
        const entries = fs
          .readdirSync(versionsRoot, { withFileTypes: true })
          .filter((d) => d.isDirectory() && !d.name.includes('.staging_'))
          .map((d) => {
            const full = path.join(versionsRoot, d.name);
            return { full, mtime: fs.statSync(full).mtimeMs };
          })
          .sort((a, b) => b.mtime - a.mtime);
        for (const old of entries.slice(2)) {
          if (old.full !== targetDir) {
            fs.rmSync(old.full, { recursive: true, force: true });
          }
        }
      } catch {
        // Non-critical cleanup
      }

      this.downloadProgress = 100;
      this.readyToRestart = true;
      this.updateAvailable = false;
      this.pendingVersion = manifest.version;
      this.pendingBuild = manifest.build;
      return this.getStatus();
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      this.downloadProgress = 0;
      throw err;
    } finally {
      this.downloading = false;
    }
  }

  public requestRestart(): { ok: boolean; restarting: boolean; message: string } {
    if (this.onRequestRestart) {
      setTimeout(() => {
        try {
          this.onRequestRestart?.();
        } catch {
          // ignore
        }
      }, 220);
      return { ok: true, restarting: true, message: '正在重启 Kabuda Lumina 以应用最新版本...' };
    }
    return {
      ok: true,
      restarting: false,
      message: '新版本已就绪，请关闭并重新打开 Kabuda Lumina 即可生效。',
    };
  }
}

export const otaUpdater = new OtaUpdaterManager();
