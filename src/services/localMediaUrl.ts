/**
 * Kabuda Lumina — Frontend Local-First Zero-Bandwidth Media Helpers
 *
 * - Routes grid/card/filmstrip previews through disk-cached thumbnails (`?w=...`) so browsing
 *   dozens of 2K assets uses ~40 KB cached JPEGs instead of decoding 7 MB PNGs.
 * - Preserves full lossless originals for editing, 3D Director, download & PNG/PSD export.
 * - Automatically resolves relative `/api/...` paths to absolute localhost URLs for `srcDoc`
 *   iframes (`DetailPageWorkshop`) so images still load directly from localhost disk cache
 *   without duplicating multi-megabyte base64 strings!
 */

const LOCAL_CACHEABLE_PATH_RE = /^(\/api\/(?:media\/file\/[^?]+|workspace-assets\/[^/]+\/file))(?:\?.*)?$/i;

/**
 * Returns a lightweight local disk-cached thumbnail URL (`?w=<width>`) for grid previews,
 * falling back cleanly to the original URL for SVGs / data URLs / blob URLs.
 */
export function toLocalThumbUrl(url: string | undefined | null, width = 480): string {
  if (!url) return '';
  const trimmed = url.trim();
  const match = LOCAL_CACHEABLE_PATH_RE.exec(trimmed);
  if (match?.[1]) {
    return `${match[1]}?w=${width}`;
  }
  return trimmed;
}

/**
 * Strips any `?w=...` thumbnail query so editing, 3D Director, lightbox zoom, and downloads
 * always receive the 100% lossless local original on disk.
 */
export function toFullLocalMediaUrl(url: string | undefined | null): string {
  if (!url) return '';
  const trimmed = url.trim();
  const match = LOCAL_CACHEABLE_PATH_RE.exec(trimmed);
  return match?.[1] ? match[1] : trimmed;
}

/**
 * Resolves relative `/api/...` URLs against `window.location.origin` (required inside `<iframe srcDoc>`
 * whose document origin is `about:srcdoc`). Never hits external internet bandwidth!
 */
export function toAbsoluteLocalMediaUrl(url: string | undefined | null): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('/api/') && typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${trimmed}`;
  }
  return trimmed;
}

/**
 * Uploads/persists any raw `data:image/...` or legacy remote `https://...` URL once to the local
 * backend disk cache (`~/.kabuda-lumina/media-cache/`) and returns its compact immutable
 * `/api/media/file/<hash>.<ext>` URL.
 *
 * Silently falls back to the input URL if the local server is unreachable.
 */
export async function persistImageToLocalDiskCache(
  input: string,
  options?: { minDataUrlChars?: number },
): Promise<string> {
  const trimmed = input?.trim() ?? '';
  if (!trimmed || trimmed.startsWith('data:image/svg+xml')) return trimmed;
  if (LOCAL_CACHEABLE_PATH_RE.test(trimmed)) return toFullLocalMediaUrl(trimmed);

  const isRemote = /^https?:\/\//i.test(trimmed) && !/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\//i.test(trimmed);
  const isDataImg = trimmed.startsWith('data:image/');
  const minChars = options?.minDataUrlChars ?? 32_000; // Persist anything >= ~24 KB (or all remote URLs)
  if (!isRemote && !(isDataImg && trimmed.length >= minChars)) {
    return trimmed;
  }

  try {
    const res = await fetch('/api/media/cache', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ input: trimmed }),
    });
    if (!res.ok) return trimmed;
    const data = (await res.json()) as { ok?: boolean; localUrl?: string };
    if (data.ok && typeof data.localUrl === 'string' && data.localUrl.startsWith('/api/media/file/')) {
      return data.localUrl;
    }
  } catch {
    // non-fatal fallback
  }
  return trimmed;
}
