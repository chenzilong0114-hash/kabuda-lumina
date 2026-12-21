/**
 * Kabuda Lumina — Server-Side Persistent Workspace Asset Store & Real-Time SSE Bus
 *
 * Bridges the desktop/web Flow Waterfall UI with external MCP agents
 * (Codex, OpenClaw, DSH, Antigravity, Feishu bots, Claude Code):
 * - Saves every generated or MCP-created image as a real PNG/JPG/WebP file on disk
 *   under `~/.kabuda-lumina/workspace-assets/` so external agents can immediately read,
 *   upload to Feishu Drive/Bitable, or pass back as reference images.
 * - Maintains a fast JSON manifest (`manifest.json`) with rich metadata (prompt, model,
 *   aspect ratio, cost, callerLabel, tags, dimensions).
 * - Broadcasts real-time SSE events (`/api/mcp/events`) so any image generated from
 *   Feishu / OpenClaw / Codex / DSH pops live into the Kabuda Lumina Flow Waterfall!
 */

import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Response } from 'express';
import { getLuminaDataRoot } from './kabudaAuth';
import { localMediaCache } from './localMediaCache';

export type WorkspaceAssetSource = 'flow_ui' | 'mcp' | 'suite' | 'detail' | 'upload';
export type WorkspaceAssetKind = 'flow_single' | 'suite_page' | 'detail_page' | 'product_ref';

export interface WorkspaceAssetRecord {
  id: string;
  title: string;
  prompt: string;
  model: string;
  aspectRatio: string;
  resolution: string;
  transparent?: boolean;
  source: WorkspaceAssetSource;
  callerLabel?: string;
  kind: WorkspaceAssetKind;
  fileName: string;
  localFilePath: string;
  sha256?: string;
  mimeType: string;
  bytes: number;
  width?: number;
  height?: number;
  costCny?: number;
  latencySec?: number;
  publicImageUrl?: string;
  tags: string[];
  createdAt: number;
}

export interface McpActivityLogItem {
  id: string;
  toolName: string;
  callerLabel: string;
  status: 'running' | 'ok' | 'error';
  summary: string;
  assetIds?: string[];
  costCny?: number;
  latencySec?: number;
  timestamp: number;
}

export interface WorkspaceSseEvent {
  type: 'connected' | 'asset_created' | 'asset_deleted' | 'mcp_activity';
  timestamp: number;
  asset?: WorkspaceAssetRecord & { localUrl: string };
  assetId?: string;
  activity?: McpActivityLogItem;
}

const MAX_ASSETS = 300;
const MAX_ACTIVITY_LOGS = 60;

function getAssetsDir(): string {
  const dir = path.join(getLuminaDataRoot(), 'workspace-assets');
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function getManifestPath(): string {
  return path.join(getAssetsDir(), 'manifest.json');
}

function decodeImageDataUrl(dataUrl: string): { buffer: Buffer; mimeType: string; ext: string } | null {
  const match = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl.trim());
  if (!match) return null;
  const mimeType = match[1]!.toLowerCase();
  const buffer = Buffer.from(match[2]!, 'base64');
  let ext = 'png';
  if (mimeType.includes('jpeg') || mimeType.includes('jpg')) ext = 'jpg';
  else if (mimeType.includes('webp')) ext = 'webp';
  else if (mimeType.includes('svg')) ext = 'svg';
  return { buffer, mimeType, ext };
}

function detectImageDimensions(buf: Buffer): { width?: number; height?: number } {
  try {
    // PNG IHDR header
    if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return {
        width: buf.readUInt32BE(16),
        height: buf.readUInt32BE(20),
      };
    }
    // JPEG SOF marker scan
    if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
      let offset = 2;
      while (offset + 9 < buf.length) {
        if (buf[offset] !== 0xff) {
          offset += 1;
          continue;
        }
        const marker = buf[offset + 1]!;
        if (marker === 0xd9 || marker === 0xda) break;
        const len = buf.readUInt16BE(offset + 2);
        if (
          (marker >= 0xc0 && marker <= 0xc3) ||
          (marker >= 0xc5 && marker <= 0xc7) ||
          (marker >= 0xc9 && marker <= 0xcb) ||
          (marker >= 0xcd && marker <= 0xcf)
        ) {
          return {
            height: buf.readUInt16BE(offset + 5),
            width: buf.readUInt16BE(offset + 7),
          };
        }
        if (len < 2) break;
        offset += 2 + len;
      }
    }
  } catch {
    // ignore dimension probe errors
  }
  return {};
}

class WorkspaceAssetStore {
  private assets: WorkspaceAssetRecord[] = [];
  private activityLogs: McpActivityLogItem[] = [];
  private sseClients = new Set<Response>();
  private loaded = false;
  private activeApiBaseUrl = 'http://127.0.0.1:8787';

  public setActiveApiBaseUrl(baseUrl: string): void {
    this.activeApiBaseUrl = baseUrl.replace(/\/+$/, '');
  }

  public getActiveApiBaseUrl(): string {
    return this.activeApiBaseUrl;
  }

  public getAssetsDirectory(): string {
    return getAssetsDir();
  }

  private ensureLoaded(): void {
    if (this.loaded) return;
    this.loaded = true;
    const manifestPath = getManifestPath();
    if (!existsSync(manifestPath)) {
      this.assets = [];
      return;
    }
    try {
      const parsed = JSON.parse(readFileSync(manifestPath, 'utf8')) as unknown;
      if (Array.isArray(parsed)) {
        this.assets = parsed.filter(
          (item): item is WorkspaceAssetRecord =>
            Boolean(item && typeof item === 'object' && typeof (item as WorkspaceAssetRecord).id === 'string'),
        );
      }
    } catch {
      this.assets = [];
    }
  }

  private persistManifest(): void {
    const manifestPath = getManifestPath();
    writeFileSync(manifestPath, `${JSON.stringify(this.assets, null, 2)}\n`, 'utf8');
  }

  public toPublicRecord(rec: WorkspaceAssetRecord): WorkspaceAssetRecord & { localUrl: string; filePathUrl: string } {
    return {
      ...rec,
      localUrl: `/api/workspace-assets/${encodeURIComponent(rec.id)}/file`,
      filePathUrl: `${this.activeApiBaseUrl}/api/workspace-assets/${encodeURIComponent(rec.id)}/file`,
    };
  }

  public saveImageAsset(input: {
    imageDataUrl?: string;
    buffer?: Buffer;
    mimeType?: string;
    title: string;
    prompt: string;
    model: string;
    aspectRatio?: string;
    resolution?: string;
    transparent?: boolean;
    source: WorkspaceAssetSource;
    callerLabel?: string;
    kind?: WorkspaceAssetKind;
    costCny?: number;
    latencySec?: number;
    publicImageUrl?: string;
    tags?: string[];
  }): WorkspaceAssetRecord & { localUrl: string; filePathUrl: string } {
    this.ensureLoaded();
    let buffer: Buffer;
    let mimeType = input.mimeType ?? 'image/png';

    if (input.buffer && input.buffer.length > 0) {
      buffer = input.buffer;
    } else if (input.imageDataUrl) {
      const localCached = localMediaCache.readLocalMediaAsBuffer(input.imageDataUrl);
      if (localCached) {
        buffer = localCached.buffer;
        mimeType = localCached.mimeType;
      } else {
        const decoded = decodeImageDataUrl(input.imageDataUrl);
        if (!decoded) {
          throw new Error('saveImageAsset requires a base64 data URL, local media URL, or image buffer');
        }
        buffer = decoded.buffer;
        mimeType = decoded.mimeType;
      }
    } else {
      throw new Error('saveImageAsset requires imageDataUrl or buffer');
    }

    const sha256 = createHash('sha256').update(buffer).digest('hex');
    const cleanTitle = input.title.trim() || 'AI 生成图片';
    // Deduplicate identical image already saved in workspace assets (zero duplicate multi-MB files!)
    const existingSame = this.assets.find(
      (a) => a.sha256 === sha256 && existsSync(a.localFilePath),
    );
    if (existingSame && existingSame.title === cleanTitle) {
      return this.toPublicRecord(existingSame);
    }

    // Reuse canonical localMediaCache original file on disk so zero extra MBs are duplicated!
    const persisted = localMediaCache.persistBuffer(buffer, mimeType, input.publicImageUrl);
    const id = `ast_${Date.now().toString(36)}_${randomUUID().slice(0, 8)}`;
    const fileName = persisted.fileName;
    const localFilePath = persisted.localPath;

    const dims = detectImageDimensions(buffer);
    const rec: WorkspaceAssetRecord = {
      id,
      title: cleanTitle,
      prompt: input.prompt.trim(),
      model: input.model,
      aspectRatio: input.aspectRatio || '1:1',
      resolution: input.resolution || '2K',
      transparent: Boolean(input.transparent),
      source: input.source,
      callerLabel: input.callerLabel?.trim() || undefined,
      kind: input.kind || 'flow_single',
      fileName,
      localFilePath,
      sha256,
      mimeType: persisted.mimeType,
      bytes: buffer.byteLength,
      width: dims.width,
      height: dims.height,
      costCny: input.costCny,
      latencySec: input.latencySec,
      publicImageUrl: input.publicImageUrl,
      tags: Array.isArray(input.tags)
        ? input.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 12)
        : [],
      createdAt: Date.now(),
    };

    this.assets = [rec, ...this.assets].slice(0, MAX_ASSETS);
    this.persistManifest();

    const decorated = this.toPublicRecord(rec);
    this.broadcast({
      type: 'asset_created',
      timestamp: Date.now(),
      asset: decorated,
    });
    return decorated;
  }

  public listAssets(filter?: {
    source?: WorkspaceAssetSource;
    kind?: WorkspaceAssetKind;
    tag?: string;
    query?: string;
    limit?: number;
  }): Array<WorkspaceAssetRecord & { localUrl: string; filePathUrl: string }> {
    this.ensureLoaded();
    let list = this.assets.filter((item) => existsSync(item.localFilePath));
    if (filter?.source) {
      list = list.filter((item) => item.source === filter.source);
    }
    if (filter?.kind) {
      list = list.filter((item) => item.kind === filter.kind);
    }
    if (filter?.tag?.trim()) {
      const needle = filter.tag.trim().toLowerCase();
      list = list.filter((item) => item.tags.some((t) => t.toLowerCase().includes(needle)));
    }
    if (filter?.query?.trim()) {
      const q = filter.query.trim().toLowerCase();
      list = list.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.prompt.toLowerCase().includes(q) ||
          item.model.toLowerCase().includes(q) ||
          (item.callerLabel ?? '').toLowerCase().includes(q) ||
          item.tags.some((t) => t.toLowerCase().includes(q)),
      );
    }
    const lim = Math.min(Math.max(1, filter?.limit ?? 100), 300);
    return list.slice(0, lim).map((item) => this.toPublicRecord(item));
  }

  public getAsset(id: string): (WorkspaceAssetRecord & { localUrl: string; filePathUrl: string }) | null {
    this.ensureLoaded();
    const found = this.assets.find((item) => item.id === id);
    if (!found || !existsSync(found.localFilePath)) return null;
    return this.toPublicRecord(found);
  }

  public readAssetAsDataUrl(id: string): string | null {
    const rec = this.getAsset(id);
    if (!rec) return null;
    try {
      const buf = readFileSync(rec.localFilePath);
      return `data:${rec.mimeType};base64,${buf.toString('base64')}`;
    } catch {
      return null;
    }
  }

  public setAssetPublicUrl(id: string, publicImageUrl: string): void {
    this.ensureLoaded();
    const target = this.assets.find((item) => item.id === id);
    if (!target) return;
    target.publicImageUrl = publicImageUrl;
    this.persistManifest();
  }

  public deleteAsset(id: string): boolean {
    this.ensureLoaded();
    const idx = this.assets.findIndex((item) => item.id === id);
    if (idx < 0) return false;
    const [removed] = this.assets.splice(idx, 1);
    // Only unlink legacy workspace-assets files (never delete shared content-addressed media-cache files still referenced by projects)
    if (
      removed &&
      existsSync(removed.localFilePath) &&
      removed.localFilePath.startsWith(getAssetsDir()) &&
      !this.assets.some((a) => a.localFilePath === removed.localFilePath)
    ) {
      try {
        unlinkSync(removed.localFilePath);
      } catch {
        // ignore
      }
    }
    this.persistManifest();
    this.broadcast({
      type: 'asset_deleted',
      timestamp: Date.now(),
      assetId: id,
    });
    return true;
  }

  /**
   * Resolves any reference input passed by an external MCP agent or UI:
   * - `ast_...` assetId from this workspace vault
   * - Local absolute/relative image path (e.g. `/tmp/feishu_photo.jpg` or `C:\Users\...\pic.png`)
   * - `data:image/...` DataURL
   * - `http://` or `https://` URL
   */
  public resolveImageInput(input: string): string {
    const trimmed = input.trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('data:image/')) {
      return trimmed;
    }
    const localMediaDataUrl = localMediaCache.readLocalMediaAsDataUrl(trimmed);
    if (localMediaDataUrl) {
      return localMediaDataUrl;
    }
    const localApiMatch = trimmed.match(/\/api\/workspace-assets\/(ast_[a-z0-9_]+)\/file/i);
    if (localApiMatch?.[1]) {
      const dataUrl = this.readAssetAsDataUrl(localApiMatch[1]);
      if (dataUrl) return dataUrl;
    }
    if (/^https?:\/\//i.test(trimmed)) {
      return trimmed;
    }
    if (trimmed.startsWith('ast_')) {
      const dataUrl = this.readAssetAsDataUrl(trimmed);
      if (dataUrl) return dataUrl;
    }
    // Local file path on disk (for Codex / OpenClaw / DSH / Feishu downloaded attachments)
    const expanded = trimmed.startsWith('~/')
      ? path.join(path.dirname(getLuminaDataRoot()), trimmed.slice(2))
      : trimmed;
    if (existsSync(expanded)) {
      const buf = readFileSync(expanded);
      const ext = path.extname(expanded).toLowerCase();
      let mime = 'image/png';
      if (ext === '.jpg' || ext === '.jpeg') mime = 'image/jpeg';
      else if (ext === '.webp') mime = 'image/webp';
      else if (ext === '.gif') mime = 'image/gif';
      return `data:${mime};base64,${buf.toString('base64')}`;
    }
    return trimmed;
  }

  public recordMcpActivity(entry: Omit<McpActivityLogItem, 'id' | 'timestamp'>): McpActivityLogItem {
    const item: McpActivityLogItem = {
      ...entry,
      id: `mcp_${Date.now().toString(36)}_${randomUUID().slice(0, 6)}`,
      timestamp: Date.now(),
    };
    this.activityLogs = [item, ...this.activityLogs].slice(0, MAX_ACTIVITY_LOGS);
    this.broadcast({
      type: 'mcp_activity',
      timestamp: Date.now(),
      activity: item,
    });
    return item;
  }

  public listMcpActivity(limit = 30): McpActivityLogItem[] {
    return this.activityLogs.slice(0, Math.min(Math.max(1, limit), MAX_ACTIVITY_LOGS));
  }

  public subscribeSse(res: Response): void {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const hello: WorkspaceSseEvent = {
      type: 'connected',
      timestamp: Date.now(),
    };
    res.write(`data: ${JSON.stringify(hello)}\n\n`);

    const heartbeat = setInterval(() => {
      if (!res.destroyed && !res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 25_000);

    this.sseClients.add(res);
    const cleanup = () => {
      clearInterval(heartbeat);
      this.sseClients.delete(res);
    };
    res.once('close', cleanup);
    res.socket?.once('close', cleanup);
  }

  private broadcast(event: WorkspaceSseEvent): void {
    const chunk = `data: ${JSON.stringify(event)}\n\n`;
    for (const res of Array.from(this.sseClients)) {
      if (res.destroyed || res.writableEnded) {
        this.sseClients.delete(res);
        continue;
      }
      try {
        res.write(chunk);
      } catch {
        this.sseClients.delete(res);
      }
    }
  }
}

export const workspaceAssetStore = new WorkspaceAssetStore();
