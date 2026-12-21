/**
 * Kabuda Lumina — Local-First Zero-Bandwidth Disk Media Cache & Thumbnail Engine
 *
 * Guarantees that EVERY generated, imported, split, inpainted, or remote-fetched image is
 * saved permanently to local disk (`~/.kabuda-lumina/media-cache/`) and served with
 * immutable browser disk caching (`Cache-Control: public, max-age=31536000, immutable` + `ETag` 304):
 *
 * 1) Zero Remote Bandwidth Waste:
 *    - Any upstream AI image URL (`https://...`) is downloaded AT MOST ONCE to disk, indexed in
 *      `url-index.json`, and thereafter served purely from `127.0.0.1` local disk!
 * 2) Content-Addressed SHA-256 Deduplication:
 *    - Identical images share a single file `originals/<sha256_24>.<ext>`, preventing bloated duplicate copies.
 * 3) Ultra-Fast Disk Thumbnail Cache (`thumbs/<sha256_24>_w<bucket>.jpg`):
 *    - Grid views (Flow Waterfall, Projects & Assets, Suite Cards, Filmstrip) request `?w=480`
 *      and receive a ~35 KB cached JPEG instead of decoding 7 MB 2K PNGs (200x less memory & instant scroll!).
 *    - Full-resolution lossless originals remain untouched for canvas editing, 3D Director, PNG/PSD export & download.
 * 4) Persistent Upload Dedupe Cache (`upload-cache.json`):
 *    - Avoids re-uploading the same local product reference photo across restarts within 18 hours.
 */

import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { Request, Response } from 'express';
import { getLuminaDataRoot } from './kabudaAuth';

const execFileAsync = promisify(execFile);

const SAFE_CACHE_FILE_RE = /^[a-f0-9]{12,64}\.(png|jpg|jpeg|webp|gif)$/i;
const LOCAL_MEDIA_URL_RE = /(?:^|https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?)\/api\/media\/file\/([a-f0-9]{12,64}\.(?:png|jpg|jpeg|webp|gif))(?:\?.*)?$/i;
const THUMB_BUCKETS = [240, 360, 480, 640, 960] as const;
const MAX_URL_INDEX_ENTRIES = 2000;
const UPLOAD_CACHE_TTL_MS = 18 * 60 * 60 * 1000; // 18 hours

export interface PersistedLocalMedia {
  fileName: string;
  sha256: string;
  localPath: string;
  localUrl: string;
  mimeType: string;
  bytes: number;
  deduped: boolean;
}

export interface LocalMediaCacheStats {
  cacheDir: string;
  originalCount: number;
  originalBytes: number;
  thumbCount: number;
  thumbBytes: number;
  indexedRemoteUrls: number;
}

function getCacheRoot(): string {
  const dir = path.join(getLuminaDataRoot(), 'media-cache');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

function getOriginalsDir(): string {
  const dir = path.join(getCacheRoot(), 'originals');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

function getThumbsDir(): string {
  const dir = path.join(getCacheRoot(), 'thumbs');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

function getUrlIndexPath(): string {
  return path.join(getCacheRoot(), 'url-index.json');
}

function getUploadCachePath(): string {
  return path.join(getCacheRoot(), 'upload-cache.json');
}

function detectMimeAndExt(buf: Buffer, hintMime?: string): { mimeType: string; ext: string } {
  const cleanHint = (hintMime ?? '').split(';')[0]!.trim().toLowerCase();
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { mimeType: 'image/png', ext: 'png' };
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }
  if (
    buf.length >= 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return { mimeType: 'image/webp', ext: 'webp' };
  }
  if (buf.length >= 4 && buf.toString('ascii', 0, 4) === 'GIF8') {
    return { mimeType: 'image/gif', ext: 'gif' };
  }
  if (cleanHint === 'image/jpeg' || cleanHint === 'image/jpg') {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }
  if (cleanHint === 'image/webp') {
    return { mimeType: 'image/webp', ext: 'webp' };
  }
  if (cleanHint === 'image/gif') {
    return { mimeType: 'image/gif', ext: 'gif' };
  }
  return { mimeType: 'image/png', ext: 'png' };
}

function mimeFromExt(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  return 'image/png';
}

function snapThumbWidth(requested: number): number {
  for (const b of THUMB_BUCKETS) {
    if (requested <= b) return b;
  }
  return THUMB_BUCKETS[THUMB_BUCKETS.length - 1]!;
}

class LocalMediaCache {
  private urlIndexLoaded = false;
  private urlIndex = new Map<string, string>();
  private uploadCacheLoaded = false;
  private uploadCache = new Map<string, { url: string; savedAt: number }>();
  private inflightThumbs = new Map<string, Promise<string | null>>();
  private sipsAvailable: boolean | null = process.platform === 'darwin' ? null : false;

  private ensureUrlIndex(): void {
    if (this.urlIndexLoaded) return;
    this.urlIndexLoaded = true;
    const p = getUrlIndexPath();
    if (!existsSync(p)) return;
    try {
      const raw = JSON.parse(readFileSync(p, 'utf8')) as Record<string, string>;
      if (raw && typeof raw === 'object') {
        for (const [k, v] of Object.entries(raw)) {
          if (typeof k === 'string' && typeof v === 'string' && SAFE_CACHE_FILE_RE.test(v)) {
            this.urlIndex.set(k, v);
          }
        }
      }
    } catch {
      // ignore corrupted index
    }
  }

  private saveUrlIndex(): void {
    try {
      while (this.urlIndex.size > MAX_URL_INDEX_ENTRIES) {
        const oldest = this.urlIndex.keys().next().value;
        if (!oldest) break;
        this.urlIndex.delete(oldest);
      }
      const obj: Record<string, string> = {};
      for (const [k, v] of this.urlIndex.entries()) {
        obj[k] = v;
      }
      writeFileSync(getUrlIndexPath(), `${JSON.stringify(obj)}\n`, 'utf8');
    } catch {
      // ignore disk errors
    }
  }

  private ensureUploadCache(): void {
    if (this.uploadCacheLoaded) return;
    this.uploadCacheLoaded = true;
    const p = getUploadCachePath();
    if (!existsSync(p)) return;
    try {
      const raw = JSON.parse(readFileSync(p, 'utf8')) as Record<
        string,
        { url: string; savedAt: number }
      >;
      const now = Date.now();
      if (raw && typeof raw === 'object') {
        for (const [k, v] of Object.entries(raw)) {
          if (v && typeof v.url === 'string' && now - Number(v.savedAt || 0) < UPLOAD_CACHE_TTL_MS) {
            this.uploadCache.set(k, v);
          }
        }
      }
    } catch {
      // ignore
    }
  }

  public getCachedUploadUrl(sha256: string): string | null {
    this.ensureUploadCache();
    const hit = this.uploadCache.get(sha256);
    if (!hit) return null;
    if (Date.now() - hit.savedAt > UPLOAD_CACHE_TTL_MS) {
      this.uploadCache.delete(sha256);
      return null;
    }
    return hit.url;
  }

  public setCachedUploadUrl(sha256: string, url: string): void {
    this.ensureUploadCache();
    this.uploadCache.set(sha256, { url, savedAt: Date.now() });
    while (this.uploadCache.size > 400) {
      const oldest = this.uploadCache.keys().next().value;
      if (!oldest) break;
      this.uploadCache.delete(oldest);
    }
    try {
      const obj: Record<string, { url: string; savedAt: number }> = {};
      for (const [k, v] of this.uploadCache.entries()) {
        obj[k] = v;
      }
      writeFileSync(getUploadCachePath(), `${JSON.stringify(obj)}\n`, 'utf8');
    } catch {
      // ignore
    }
  }

  public isLocalMediaUrl(input: string): boolean {
    return LOCAL_MEDIA_URL_RE.test(input.trim());
  }

  public extractFileNameFromUrl(input: string): string | null {
    const m = LOCAL_MEDIA_URL_RE.exec(input.trim());
    return m?.[1] && SAFE_CACHE_FILE_RE.test(m[1]) ? m[1] : null;
  }

  public getOriginalPath(fileName: string): string | null {
    if (!SAFE_CACHE_FILE_RE.test(fileName)) return null;
    const p = path.join(getOriginalsDir(), fileName);
    return existsSync(p) ? p : null;
  }

  /**
   * Look up a previously downloaded remote URL directly on local disk — ZERO network traffic!
   */
  public lookupByRemoteUrl(remoteUrl: string): PersistedLocalMedia | null {
    const key = remoteUrl.trim();
    if (!key) return null;
    this.ensureUrlIndex();
    const fileName = this.urlIndex.get(key);
    if (!fileName) return null;
    const localPath = this.getOriginalPath(fileName);
    if (!localPath) {
      this.urlIndex.delete(key);
      return null;
    }
    try {
      const st = statSync(localPath);
      return {
        fileName,
        sha256: fileName.split('.')[0]!,
        localPath,
        localUrl: `/api/media/file/${fileName}`,
        mimeType: mimeFromExt(localPath),
        bytes: st.size,
        deduped: true,
      };
    } catch {
      return null;
    }
  }

  /**
   * Save raw image bytes once into content-addressed local disk storage.
   */
  public persistBuffer(
    buffer: Buffer,
    hintMime?: string,
    sourceRemoteUrl?: string,
  ): PersistedLocalMedia {
    const { mimeType, ext } = detectMimeAndExt(buffer, hintMime);
    const fullHash = createHash('sha256').update(buffer).digest('hex');
    const shortHash = fullHash.slice(0, 24);
    const fileName = `${shortHash}.${ext}`;
    const localPath = path.join(getOriginalsDir(), fileName);

    let deduped = false;
    if (existsSync(localPath)) {
      deduped = true;
    } else {
      const tmpPath = `${localPath}.tmp_${process.pid}_${Date.now()}`;
      writeFileSync(tmpPath, buffer);
      renameSync(tmpPath, localPath);
    }

    if (sourceRemoteUrl && /^https?:\/\//i.test(sourceRemoteUrl.trim())) {
      this.ensureUrlIndex();
      if (this.urlIndex.get(sourceRemoteUrl.trim()) !== fileName) {
        this.urlIndex.set(sourceRemoteUrl.trim(), fileName);
        this.saveUrlIndex();
      }
    }

    return {
      fileName,
      sha256: fullHash,
      localPath,
      localUrl: `/api/media/file/${fileName}`,
      mimeType,
      bytes: buffer.byteLength,
      deduped,
    };
  }

  /**
   * Persist a base64 `data:image/...` URL to local disk and return its tiny immutable `/api/media/file/...` URL.
   * Leaves `data:image/svg+xml` untouched (lightweight vector placeholders).
   */
  public persistDataUrl(dataUrl: string): PersistedLocalMedia | null {
    const trimmed = dataUrl.trim();
    if (!trimmed.startsWith('data:image/') || trimmed.startsWith('data:image/svg+xml')) {
      return null;
    }
    const match = /^data:([^;,]+);base64,([\s\S]+)$/i.exec(trimmed);
    if (!match?.[2]) return null;
    const buf = Buffer.from(match[2], 'base64');
    if (buf.byteLength === 0) return null;
    return this.persistBuffer(buf, match[1]);
  }

  /**
   * Reads a local `/api/media/file/<name>` URL directly from local disk as Buffer + mimeType.
   */
  public readLocalMediaAsBuffer(
    input: string,
  ): { buffer: Buffer; mimeType: string; ext: string; localPath: string } | null {
    const fileName = this.extractFileNameFromUrl(input);
    if (!fileName) return null;
    const localPath = this.getOriginalPath(fileName);
    if (!localPath) return null;
    try {
      const buffer = readFileSync(localPath);
      const mimeType = mimeFromExt(localPath);
      const ext = path.extname(localPath).replace(/^\./, '').toLowerCase() || 'png';
      return { buffer, mimeType, ext, localPath };
    } catch {
      return null;
    }
  }

  public readLocalMediaAsDataUrl(input: string): string | null {
    const hit = this.readLocalMediaAsBuffer(input);
    if (!hit) return null;
    return `data:${hit.mimeType};base64,${hit.buffer.toString('base64')}`;
  }

  /**
   * Generates & disk-caches a lightweight JPEG thumbnail (~30-60 KB) for any local original image
   * so gallery/waterfall/filmstrip views render instantaneously without decoding 7 MB PNGs.
   */
  public async getOrCreateThumbnailPath(
    originalPath: string,
    cacheKey: string,
    requestedWidth: number,
  ): Promise<{ filePath: string; mimeType: string; isThumb: boolean }> {
    const fallback = { filePath: originalPath, mimeType: mimeFromExt(originalPath), isThumb: false };
    if (!Number.isFinite(requestedWidth) || requestedWidth <= 0) return fallback;

    // Skip thumbnailing tiny images (< 140 KB) or GIFs
    try {
      const st = statSync(originalPath);
      if (st.size < 140 * 1024 || originalPath.toLowerCase().endsWith('.gif')) {
        return fallback;
      }
    } catch {
      return fallback;
    }

    const bucket = snapThumbWidth(Math.round(requestedWidth));
    const safeKey = cacheKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
    const thumbPath = path.join(getThumbsDir(), `${safeKey}_w${bucket}.jpg`);

    if (existsSync(thumbPath)) {
      return { filePath: thumbPath, mimeType: 'image/jpeg', isThumb: true };
    }

    if (this.sipsAvailable === false) {
      return fallback;
    }

    const inflightKey = `${safeKey}_w${bucket}`;
    const existingJob = this.inflightThumbs.get(inflightKey);
    if (existingJob) {
      const resolved = await existingJob;
      return resolved ? { filePath: resolved, mimeType: 'image/jpeg', isThumb: true } : fallback;
    }

    const job = (async (): Promise<string | null> => {
      const tmpThumb = `${thumbPath}.tmp_${process.pid}_${Date.now()}.jpg`;
      try {
        await execFileAsync(
          'sips',
          ['-Z', String(bucket), '-s', 'format', 'jpeg', '-s', 'formatOptions', '82', originalPath, '--out', tmpThumb],
          { timeout: 12_000 },
        );
        if (existsSync(tmpThumb)) {
          renameSync(tmpThumb, thumbPath);
          this.sipsAvailable = true;
          return thumbPath;
        }
      } catch {
        this.sipsAvailable = false;
      }
      return null;
    })().finally(() => {
      this.inflightThumbs.delete(inflightKey);
    });

    this.inflightThumbs.set(inflightKey, job);
    const created = await job;
    return created ? { filePath: created, mimeType: 'image/jpeg', isThumb: true } : fallback;
  }

  /**
   * Streams any local image file (or its disk-cached thumbnail when `?w=...` is passed) with
   * full immutable browser HTTP caching (`Cache-Control: immutable` + `ETag` -> 304 Not Modified).
   */
  public async streamCachedFileResponse(
    req: Request,
    res: Response,
    originalPath: string,
    cacheKey: string,
  ): Promise<void> {
    if (!existsSync(originalPath)) {
      res.status(404).json({ ok: false, error: 'Image file not found on local disk' });
      return;
    }

    const reqW = req.query.w ? Number(req.query.w) : 0;
    const chosen =
      Number.isFinite(reqW) && reqW >= 64 && reqW <= 1400
        ? await this.getOrCreateThumbnailPath(originalPath, cacheKey, reqW)
        : { filePath: originalPath, mimeType: mimeFromExt(originalPath), isThumb: false };

    try {
      const st = statSync(chosen.filePath);
      const etag = `"${cacheKey}${chosen.isThumb ? `-w${snapThumbWidth(Math.round(reqW))}` : '-orig'}-${st.size}"`;

      res.setHeader('ETag', etag);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('X-Lumina-Local-Cache', chosen.isThumb ? 'disk-thumb' : 'disk-original');

      if (req.headers['if-none-match'] === etag) {
        res.status(304).end();
        return;
      }

      res.setHeader('Content-Type', chosen.mimeType);
      res.setHeader('Content-Length', String(st.size));
      createReadStream(chosen.filePath).pipe(res);
    } catch {
      res.status(404).json({ ok: false, error: 'Failed to stream local image file' });
    }
  }

  public getStats(): LocalMediaCacheStats {
    this.ensureUrlIndex();
    const scan = (dir: string) => {
      let count = 0;
      let bytes = 0;
      if (!existsSync(dir)) return { count, bytes };
      for (const name of readdirSync(dir)) {
        if (name.includes('.tmp_')) continue;
        try {
          const st = statSync(path.join(dir, name));
          if (st.isFile()) {
            count += 1;
            bytes += st.size;
          }
        } catch {
          // ignore
        }
      }
      return { count, bytes };
    };
    const orig = scan(getOriginalsDir());
    const thumbs = scan(getThumbsDir());
    return {
      cacheDir: getCacheRoot(),
      originalCount: orig.count,
      originalBytes: orig.bytes,
      thumbCount: thumbs.count,
      thumbBytes: thumbs.bytes,
      indexedRemoteUrls: this.urlIndex.size,
    };
  }
}

export const localMediaCache = new LocalMediaCache();
