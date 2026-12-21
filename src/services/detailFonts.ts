/**
 * Kabuda Lumina — Unified 4A Luxury Detail Page Typography System
 *
 * Self-hosts SIL-OFL luxury `.woff2` fonts in `public/fonts/` (`dist/fonts/` in production)
 * so every screen in a detail page renders with 100% consistent typography across:
 *  1) Live interactive `<iframe srcDoc>` preview (Mac & Windows, offline, 0ms load)
 *  2) Instant 0ms 1-click Font Pairing Switcher in the Detail Page Workshop toolbar
 *  3) Server-side headless Chromium 1500px PNG export (base64-inlined `@font-face`)
 */

import type { ContentLanguageCode, DetailFontPreset } from '../types/document';

export interface LocalFontFaceSpec {
  family: string;
  weight: number;
  style: 'normal' | 'italic';
  fileName: string;
}

export const DETAIL_LOCAL_FONT_FILES: LocalFontFaceSpec[] = [
  { family: 'Cormorant Garamond', weight: 300, style: 'normal', fileName: 'cormorant-garamond-300.woff2' },
  { family: 'Cormorant Garamond', weight: 400, style: 'normal', fileName: 'cormorant-garamond-400.woff2' },
  { family: 'Cormorant Garamond', weight: 500, style: 'normal', fileName: 'cormorant-garamond-500.woff2' },
  { family: 'Cormorant Garamond', weight: 600, style: 'normal', fileName: 'cormorant-garamond-600.woff2' },
  { family: 'Playfair Display', weight: 400, style: 'normal', fileName: 'playfair-display-400.woff2' },
  { family: 'Playfair Display', weight: 600, style: 'normal', fileName: 'playfair-display-600.woff2' },
  { family: 'Plus Jakarta Sans', weight: 400, style: 'normal', fileName: 'plus-jakarta-sans-400.woff2' },
  { family: 'Plus Jakarta Sans', weight: 500, style: 'normal', fileName: 'plus-jakarta-sans-500.woff2' },
  { family: 'Plus Jakarta Sans', weight: 600, style: 'normal', fileName: 'plus-jakarta-sans-600.woff2' },
];

export const LUMINA_FONT_BLOCK_START = '/* LUMINA_FONTS_START */';
export const LUMINA_FONT_BLOCK_END = '/* LUMINA_FONTS_END */';

export function resolveDefaultDetailFontPreset(
  targetLangCode: ContentLanguageCode = 'zh',
  isOriental = false,
): DetailFontPreset {
  if (isOriental && (targetLangCode === 'zh' || targetLangCode === 'zh-TW')) {
    return 'oriental_editorial';
  }
  return 'luxury_serif';
}

function getCjkSerifFallback(lang: ContentLanguageCode): string {
  switch (lang) {
    case 'ja':
      return '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif';
    case 'ko':
      return '"AppleMyungjo", "Batang", "Noto Serif KR", serif';
    case 'zh-TW':
      return '"Songti TC", "PMingLiU", "Noto Serif TC", serif';
    default:
      return '"Songti SC", "STSong", "Source Han Serif SC", "Noto Serif SC", "Microsoft YaHei", serif';
  }
}

function getCjkSansFallback(lang: ContentLanguageCode): string {
  switch (lang) {
    case 'ja':
      return '"Hiragino Sans", "Yu Gothic", "Noto Sans JP", sans-serif';
    case 'ko':
      return '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", sans-serif';
    case 'zh-TW':
      return '"PingFang TC", "Microsoft JhengHei", "Noto Sans TC", sans-serif';
    case 'th':
      return '"Thonburi", "Leelawadee UI", "Noto Sans Thai", sans-serif';
    default:
      return '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", -apple-system, sans-serif';
  }
}

export function getDetailFontTokens(
  preset: DetailFontPreset,
  targetLangCode: ContentLanguageCode = 'zh',
): {
  displayFamily: string;
  bodyFamily: string;
  displayWeight: number;
  displayTracking: string;
} {
  const cjkSerif = getCjkSerifFallback(targetLangCode);
  const cjkSans = getCjkSansFallback(targetLangCode);
  const isLatin =
    targetLangCode === 'en' ||
    targetLangCode === 'fr' ||
    targetLangCode === 'de' ||
    targetLangCode === 'es';

  switch (preset) {
    case 'editorial_playfair':
      return {
        displayFamily: isLatin
          ? `"Playfair Display", "Cormorant Garamond", ${cjkSerif}`
          : `"Playfair Display", ${cjkSerif}`,
        bodyFamily: `"Plus Jakarta Sans", ${cjkSans}`,
        displayWeight: isLatin ? 500 : 600,
        displayTracking: isLatin ? '-0.01em' : '0.05em',
      };
    case 'modern_minimal':
      return {
        displayFamily: `"Plus Jakarta Sans", ${cjkSans}`,
        bodyFamily: `"Plus Jakarta Sans", ${cjkSans}`,
        displayWeight: 600,
        displayTracking: isLatin ? '-0.02em' : '0.02em',
      };
    case 'oriental_editorial':
      return {
        displayFamily: isLatin
          ? `"Cormorant Garamond", "Playfair Display", ${cjkSerif}`
          : `${cjkSerif.replace(/,\s*serif$/i, '')}, "Cormorant Garamond", serif`,
        bodyFamily: `"Plus Jakarta Sans", ${cjkSans}`,
        displayWeight: isLatin ? 400 : 600,
        displayTracking: isLatin ? '0.01em' : '0.08em',
      };
    case 'luxury_serif':
    default:
      return {
        displayFamily: `"Cormorant Garamond", "Playfair Display", ${cjkSerif}`,
        bodyFamily: `"Plus Jakarta Sans", ${cjkSans}`,
        displayWeight: isLatin ? 400 : 600,
        displayTracking: isLatin ? '-0.01em' : '0.05em',
      };
  }
}

export function buildDetailFontFaceCss(basePrefix = ''): string {
  const prefix = basePrefix.replace(/\/+$/, '');
  return DETAIL_LOCAL_FONT_FILES.map(
    (f) => `@font-face {
  font-family: "${f.family}";
  src: url("${prefix}/fonts/${f.fileName}") format("woff2");
  font-weight: ${f.weight};
  font-style: ${f.style};
  font-display: swap;
}`,
  ).join('\n');
}

export function buildDetailFontCssBlock(
  preset: DetailFontPreset = 'luxury_serif',
  targetLangCode: ContentLanguageCode = 'zh',
  basePrefix = '',
): string {
  const tokens = getDetailFontTokens(preset, targetLangCode);
  return `${LUMINA_FONT_BLOCK_START}
${buildDetailFontFaceCss(basePrefix)}
:root {
  --font-display: ${tokens.displayFamily};
  --font-body: ${tokens.bodyFamily};
  --display-weight: ${tokens.displayWeight};
  --display-tracking: ${tokens.displayTracking};
}
${LUMINA_FONT_BLOCK_END}`;
}

/**
 * Hot-swaps the typography block inside an existing `globalCss` string in 0ms
 * (used when the user switches the 4-preset Font Pairing selector on an already-built detail page).
 */
export function applyDetailFontPresetToGlobalCss(
  globalCss: string,
  preset: DetailFontPreset,
  targetLangCode: ContentLanguageCode = 'zh',
): string {
  const nextBlock = buildDetailFontCssBlock(preset, targetLangCode);
  const startIdx = globalCss.indexOf(LUMINA_FONT_BLOCK_START);
  const endIdx = globalCss.indexOf(LUMINA_FONT_BLOCK_END);
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    return (
      globalCss.slice(0, startIdx) +
      nextBlock +
      globalCss.slice(endIdx + LUMINA_FONT_BLOCK_END.length)
    );
  }
  // Legacy detail pages saved before the unified font block: prepend tokens + override `.serif` & `body`
  return `${nextBlock}
html, body { font-family: var(--font-body) !important; }
.serif, h1, h2 { font-family: var(--font-display) !important; }
${globalCss}`;
}

/**
 * Resolves relative `url("/fonts/...")` inside `<iframe srcDoc>` to absolute localhost URLs
 * so Chromium / Electron loads local `.woff2` fonts instantaneously from disk!
 */
export function rewriteLocalFontUrlsForSrcDoc(css: string): string {
  if (!css || typeof window === 'undefined' || !window.location?.origin) return css;
  const origin = window.location.origin.replace(/\/+$/, '');
  return css.replace(
    /url\(\s*(["']?)\/fonts\/([^"')]+)\1\s*\)/gi,
    (_m, _q, file) => `url("${origin}/fonts/${file}")`,
  );
}
