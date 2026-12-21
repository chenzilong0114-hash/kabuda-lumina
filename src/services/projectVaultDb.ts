/**
 * Lumina Persistent Project Files & Media Asset Vault (Native IndexedDB)
 *
 * Prevents ANY data loss across page refreshes, Vite HMR reloads, or multi-product
 * testing. Capable of storing hundreds of MBs of high-resolution 2K DataURL images
 * without hitting `localStorage`'s 5MB limit.
 */

import type {
  AgentChatMessage,
  DetailPageProjectState,
  ProductAnalysisBrief,
  StudioDocument,
} from '../types/document';
import { persistImageToLocalDiskCache } from './localMediaUrl';

/**
 * Externalizes any large base64 `data:image/...` or legacy remote `https://...` URLs inside
 * a project object to local disk (`~/.kabuda-lumina/media-cache/`) so IndexedDB stays tiny
 * (~40 KB instead of 100+ MB) and images load purely from local disk HTTP cache (0 bandwidth!).
 */
async function externalizeProjectMediaToLocalDisk(
  project: SavedStudioProject,
): Promise<SavedStudioProject> {
  const cacheMap = new Map<string, Promise<string>>();
  const localize = (url?: string | null): Promise<string> => {
    if (!url || typeof url !== 'string') return Promise.resolve('');
    const trimmed = url.trim();
    if (!trimmed || trimmed.startsWith('data:image/svg+xml') || trimmed.startsWith('/api/')) {
      return Promise.resolve(trimmed);
    }
    let pending = cacheMap.get(trimmed);
    if (!pending) {
      pending = persistImageToLocalDiskCache(trimmed);
      cacheMap.set(trimmed, pending);
    }
    return pending;
  };

  const coverThumbUrl = project.coverThumbUrl
    ? await localize(project.coverThumbUrl)
    : undefined;

  let productBrief = project.productBrief;
  if (productBrief) {
    const [sourceImageUrl, productCutoutUrl, styleReferenceImageUrl, refUrls] = await Promise.all([
      productBrief.sourceImageUrl ? localize(productBrief.sourceImageUrl) : Promise.resolve(undefined),
      productBrief.productCutoutUrl ? localize(productBrief.productCutoutUrl) : Promise.resolve(undefined),
      productBrief.styleReferenceImageUrl
        ? localize(productBrief.styleReferenceImageUrl)
        : Promise.resolve(undefined),
      Array.isArray(productBrief.referenceImageUrls)
        ? Promise.all(productBrief.referenceImageUrls.map((u) => localize(u)))
        : Promise.resolve(undefined),
    ]);
    productBrief = {
      ...productBrief,
      ...(sourceImageUrl !== undefined ? { sourceImageUrl } : {}),
      ...(productCutoutUrl !== undefined ? { productCutoutUrl } : {}),
      ...(styleReferenceImageUrl !== undefined ? { styleReferenceImageUrl } : {}),
      ...(refUrls ? { referenceImageUrls: refUrls.filter(Boolean) } : {}),
    };
  }

  const suitePages = await Promise.all(
    (project.suitePages ?? []).map(async (doc) => ({
      ...doc,
      layers: await Promise.all(
        doc.layers.map(async (layer) =>
          layer.imageDataUrl
            ? { ...layer, imageDataUrl: await localize(layer.imageDataUrl) }
            : layer,
        ),
      ),
    })),
  );

  let detailPage = project.detailPage ?? null;
  if (detailPage && Array.isArray(detailPage.photos)) {
    const localizedPhotos = await Promise.all(
      detailPage.photos.map(async (p) =>
        p.imageUrl ? { ...p, imageUrl: await localize(p.imageUrl) } : p,
      ),
    );
    detailPage = { ...detailPage, photos: localizedPhotos };
  }

  const chatMessages = await Promise.all(
    (project.chatMessages ?? []).map(async (msg) => {
      let next = msg;
      if (Array.isArray(msg.attachmentThumbs) && msg.attachmentThumbs.length > 0) {
        next = {
          ...next,
          attachmentThumbs: await Promise.all(msg.attachmentThumbs.map((u) => localize(u))),
        };
      }
      if (Array.isArray(msg.generatedImages) && msg.generatedImages.length > 0) {
        next = {
          ...next,
          generatedImages: await Promise.all(
            msg.generatedImages.map(async (img) => ({
              ...img,
              imageUrl: await localize(img.imageUrl),
            })),
          ),
        };
      }
      if (msg.generatedImage?.imageUrl) {
        next = {
          ...next,
          generatedImage: {
            ...msg.generatedImage,
            imageUrl: await localize(msg.generatedImage.imageUrl),
          },
        };
      }
      if (msg.browserResearch) {
        const br = msg.browserResearch;
        const localizedHero = br.heroScreenshotUrl
          ? await localize(br.heroScreenshotUrl)
          : br.heroScreenshotUrl;
        const localizedDetail = br.detailScreenshotUrl
          ? await localize(br.detailScreenshotUrl)
          : br.detailScreenshotUrl;
        const localizedDna = br.extractedBrandDna
          ? {
              ...br.extractedBrandDna,
              ...(br.extractedBrandDna.referenceThumbUrl
                ? { referenceThumbUrl: await localize(br.extractedBrandDna.referenceThumbUrl) }
                : {}),
            }
          : br.extractedBrandDna;
        next = {
          ...next,
          browserResearch: {
            ...br,
            heroScreenshotUrl: localizedHero,
            detailScreenshotUrl: localizedDetail,
            extractedBrandDna: localizedDna,
          },
        };
      }
      return next;
    }),
  );

  return {
    ...project,
    coverThumbUrl,
    productBrief,
    suitePages,
    detailPage,
    chatMessages,
  };
}

export interface SavedStudioProject {
  id: string;
  title: string;
  industryLabel?: string;
  coverThumbUrl?: string;
  productBrief: ProductAnalysisBrief | null;
  suitePages: StudioDocument[];
  activePageIndex: number;
  chatMessages: AgentChatMessage[];
  detailPage?: DetailPageProjectState | null;
  createdAt: number;
  updatedAt: number;
}

export type MediaAssetKind =
  | 'flow_single'
  | 'mcp_remote'
  | 'generated_suite'
  | 'detail_slice'
  | 'uploaded_product'
  | 'chat_underlay'
  | 'brand_kv';

export interface SavedMediaAsset {
  id: string;
  kind: MediaAssetKind;
  title: string;
  imageUrl: string;
  projectId?: string;
  projectTitle?: string;
  createdAt: number;
}

const DB_NAME = 'lumina_studio_vault_v1';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_ASSETS = 'assets';
const LAST_ACTIVE_PROJECT_KEY = 'lumina_last_active_project_id_v1';

let dbPromise: Promise<IDBDatabase> | null = null;

function openVaultDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
        const pStore = db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
        pStore.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_ASSETS)) {
        const aStore = db.createObjectStore(STORE_ASSETS, { keyPath: 'id' });
        aStore.createIndex('createdAt', 'createdAt', { unique: false });
        aStore.createIndex('kind', 'kind', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
  return dbPromise;
}

export function getLastActiveProjectId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(LAST_ACTIVE_PROJECT_KEY);
  } catch {
    return null;
  }
}

export function setLastActiveProjectId(projectId: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (projectId) window.localStorage.setItem(LAST_ACTIVE_PROJECT_KEY, projectId);
    else window.localStorage.removeItem(LAST_ACTIVE_PROJECT_KEY);
  } catch {
    // Ignore
  }
}

export async function saveProjectToVault(project: SavedStudioProject): Promise<void> {
  try {
    const compactProject = await externalizeProjectMediaToLocalDisk(project);
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      tx.objectStore(STORE_PROJECTS).put(compactProject);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    setLastActiveProjectId(compactProject.id);
  } catch (err) {
    console.warn('[projectVaultDb] saveProject failed:', err);
  }
}

export async function loadProjectFromVault(
  projectId: string,
): Promise<SavedStudioProject | null> {
  try {
    const db = await openVaultDb();
    return await new Promise<SavedStudioProject | null>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).get(projectId);
      req.onsuccess = () => resolve((req.result as SavedStudioProject | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function listProjectsFromVault(): Promise<SavedStudioProject[]> {
  try {
    const db = await openVaultDb();
    const all = await new Promise<SavedStudioProject[]>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).getAll();
      req.onsuccess = () => resolve((req.result as SavedStudioProject[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    return all.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export async function deleteProjectFromVault(projectId: string): Promise<void> {
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      tx.objectStore(STORE_PROJECTS).delete(projectId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

export async function renameProjectInVault(
  projectId: string,
  nextTitle: string,
): Promise<SavedStudioProject | null> {
  const clean = nextTitle.trim();
  if (!clean) return null;
  const existing = await loadProjectFromVault(projectId);
  if (!existing) return null;
  const updated: SavedStudioProject = {
    ...existing,
    title: clean,
    productBrief: existing.productBrief
      ? { ...existing.productBrief, productName: clean }
      : existing.productBrief,
    updatedAt: Date.now(),
  };
  await saveProjectToVault(updated);
  return updated;
}

export async function duplicateProjectInVault(
  projectId: string,
): Promise<SavedStudioProject | null> {
  const existing = await loadProjectFromVault(projectId);
  if (!existing) return null;
  const now = Date.now();
  const cloned: SavedStudioProject = {
    ...existing,
    id: `proj_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    title: `${existing.title}（副本）`,
    createdAt: now,
    updatedAt: now,
  };
  await saveProjectToVault(cloned);
  return cloned;
}

export async function archiveMediaAssetsToVault(
  assets: Array<Omit<SavedMediaAsset, 'id' | 'createdAt'> & { id?: string; createdAt?: number }>,
): Promise<void> {
  if (assets.length === 0) return;
  try {
    const localizedItems = await Promise.all(
      assets.map(async (item) => ({
        ...item,
        imageUrl: item.imageUrl ? await persistImageToLocalDiskCache(item.imageUrl) : item.imageUrl,
      })),
    );
    const db = await openVaultDb();
    const now = Date.now();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_ASSETS, 'readwrite');
      const store = tx.objectStore(STORE_ASSETS);
      localizedItems.forEach((item, idx) => {
        if (!item.imageUrl || item.imageUrl.startsWith('data:image/svg+xml')) return;
        const record: SavedMediaAsset = {
          id:
            item.id ??
            `asset_${now.toString(36)}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
          kind: item.kind,
          title: item.title,
          imageUrl: item.imageUrl,
          projectId: item.projectId,
          projectTitle: item.projectTitle,
          createdAt: item.createdAt ?? now + idx,
        };
        store.put(record);
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('[projectVaultDb] archiveMediaAssets failed:', err);
  }
}

export async function listMediaAssetsFromVault(): Promise<SavedMediaAsset[]> {
  try {
    const db = await openVaultDb();
    const all = await new Promise<SavedMediaAsset[]>((resolve, reject) => {
      const tx = db.transaction(STORE_ASSETS, 'readonly');
      const req = tx.objectStore(STORE_ASSETS).getAll();
      req.onsuccess = () => resolve((req.result as SavedMediaAsset[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    return all.sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function deleteMediaAssetFromVault(assetId: string): Promise<void> {
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_ASSETS, 'readwrite');
      tx.objectStore(STORE_ASSETS).delete(assetId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

export async function deleteMediaAssetsBatchFromVault(assetIds: string[]): Promise<void> {
  if (assetIds.length === 0) return;
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_ASSETS, 'readwrite');
      const store = tx.objectStore(STORE_ASSETS);
      assetIds.forEach((id) => store.delete(id));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore
  }
}

let legacyMigrationStarted = false;

/**
 * Quietly migrates any legacy IndexedDB projects & media assets that still contain
 * huge base64 strings or remote https:// URLs onto local disk (`~/.kabuda-lumina/media-cache/`)
 * so ZERO bandwidth is wasted and subsequent reloads are instantaneous.
 */
export async function migrateLegacyVaultMediaToDiskOnce(): Promise<boolean> {
  if (legacyMigrationStarted) return false;
  legacyMigrationStarted = true;
  let changed = false;
  try {
    const [projects, assets] = await Promise.all([
      listProjectsFromVault(),
      listMediaAssetsFromVault(),
    ]);

    const needsMigration = (url?: string | null): boolean => {
      if (!url || typeof url !== 'string') return false;
      const t = url.trim();
      if (!t || t.startsWith('/api/') || t.startsWith('data:image/svg+xml')) return false;
      if (t.startsWith('data:image/') && t.length >= 32_000) return true;
      return /^https?:\/\//i.test(t) && !/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\//i.test(t);
    };

    for (const proj of projects) {
      const serializedHit =
        needsMigration(proj.coverThumbUrl) ||
        needsMigration(proj.productBrief?.sourceImageUrl) ||
        needsMigration(proj.productBrief?.styleReferenceImageUrl) ||
        (proj.productBrief?.referenceImageUrls ?? []).some((u) => needsMigration(u)) ||
        (proj.suitePages ?? []).some((p) => p.layers.some((l) => needsMigration(l.imageDataUrl))) ||
        (proj.detailPage?.photos ?? []).some((p) => needsMigration(p.imageUrl));
      if (!serializedHit) continue;
      const compact = await externalizeProjectMediaToLocalDisk(proj);
      const db = await openVaultDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_PROJECTS, 'readwrite');
        tx.objectStore(STORE_PROJECTS).put(compact);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      changed = true;
    }

    const legacyAssets = assets.filter((a) => needsMigration(a.imageUrl));
    if (legacyAssets.length > 0) {
      const updatedAssets = await Promise.all(
        legacyAssets.map(async (a) => ({
          ...a,
          imageUrl: await persistImageToLocalDiskCache(a.imageUrl),
        })),
      );
      const db = await openVaultDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_ASSETS, 'readwrite');
        const store = tx.objectStore(STORE_ASSETS);
        updatedAssets.forEach((rec) => store.put(rec));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      changed = true;
    }
  } catch {
    // non-fatal
  }
  return changed;
}
