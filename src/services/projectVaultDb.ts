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
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      tx.objectStore(STORE_PROJECTS).put(project);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    setLastActiveProjectId(project.id);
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
    const db = await openVaultDb();
    const now = Date.now();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_ASSETS, 'readwrite');
      const store = tx.objectStore(STORE_ASSETS);
      assets.forEach((item, idx) => {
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
