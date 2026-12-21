/**
 * Kabuda Lumina — Pure-Node OTA Hot-Update Bundle Packager
 *
 * Packages dist/ (excluding .map files) + dist-electron/server.cjs into a single
 * gzipped JSON bundle (`release/ota/lumina-ota-<ver>-<build>.bundle.gz`), computes SHA-256,
 * and emits `release/ota/latest.json` ready to upload to `https://39.96.211.22/updates/lumina/`.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const buildMetaPath = path.join(root, 'dist-electron', 'build-meta.json');
const buildMeta = fs.existsSync(buildMetaPath)
  ? JSON.parse(fs.readFileSync(buildMetaPath, 'utf8'))
  : {};

const version = pkg.version || '1.3.0';
const pad2 = (n) => String(n).padStart(2, '0');
const now = new Date();
const defaultBuild = `${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}.${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}`;
const buildId = process.env.LUMINA_BUILD_ID || buildMeta.build || defaultBuild;
const minShellVersion = process.env.LUMINA_MIN_SHELL_VERSION || '1.3.0';
const baseUrl = (process.env.LUMINA_OTA_PUBLIC_BASE || 'https://39.96.211.22/updates/lumina').replace(
  /\/+$/,
  '',
);

const distDir = path.join(root, 'dist');
const serverCjsPath = path.join(root, 'dist-electron', 'server.cjs');
if (!fs.existsSync(path.join(distDir, 'index.html')) || !fs.existsSync(serverCjsPath)) {
  console.error('[kabuda-lumina:ota] Missing dist/index.html or dist-electron/server.cjs. Run npm run build:desktop first.');
  process.exit(1);
}

const files = {};

function walkDist(dir, relPrefix) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    const rel = path.posix.join(relPrefix, entry.name);
    if (entry.isDirectory()) {
      walkDist(abs, rel);
    } else if (entry.isFile()) {
      // Skip giant sourcemaps to keep OTA downloads ultra-fast (~1.5 MB)
      if (entry.name.endsWith('.map')) continue;
      files[rel] = fs.readFileSync(abs).toString('base64');
    }
  }
}

walkDist(distDir, 'dist');
files['server.cjs'] = fs.readFileSync(serverCjsPath).toString('base64');

const archive = {
  schemaVersion: 1,
  version,
  build: buildId,
  minShellVersion,
  createdAt: now.toISOString(),
  files,
};

const jsonBuf = Buffer.from(JSON.stringify(archive), 'utf8');
const gzBuf = zlib.gzipSync(jsonBuf, { level: 9 });
const sha256 = crypto.createHash('sha256').update(gzBuf).digest('hex');

const otaOutDir = path.join(root, 'release', 'ota');
fs.mkdirSync(otaOutDir, { recursive: true });

const bundleFileName = `lumina-ota-${version}-${buildId}.bundle.gz`;
const bundleOutPath = path.join(otaOutDir, bundleFileName);
fs.writeFileSync(bundleOutPath, gzBuf);

const notesRaw = process.env.LUMINA_OTA_NOTES || '';
const notesZh = notesRaw
  ? notesRaw.split('|').map((s) => s.trim()).filter(Boolean)
  : [
      '彻底根治“识图超时误报 18K 黄金钻戒”缺陷：上传识图改用 640px 极速压缩图 + 多模型自动容灾（gem-4-neon → gem-3.8-flash → gpt-5.4），绝不瞎猜兜底',
      '全链路本地磁盘图片缓存（SHA-256 去重 + 不可变 HTTP 304 缓存 + 缩略图压缩 99%），不重复耗带宽、项目库极速秒开',
      '品牌 DNA 拆解接入 LunarXuan/image-prompt-reverse 12 维视觉实证法（剥离原商品、前置视觉锚点、杜绝搜索页编造）',
      '全面根治 AI 助理体验：不失忆商品图、不偷懒套旧预设、一键填入品牌资产库 + 生成绑定专属固定模特图、断网自动容灾重试',
      '内置浏览器录屏智能限帧与空闲停流，彻底解决后台高 CPU 占用；新增按参考图偏差精准修词能力',
    ];

const latestManifest = {
  version,
  build: buildId,
  releasedAt: now.toISOString(),
  minShellVersion,
  channel: 'stable',
  notesZh,
  bundleUrl: `${baseUrl}/${bundleFileName}`,
  bundleSha256: sha256,
  bundleSizeBytes: gzBuf.byteLength,
  macDmgUrl: `https://39.96.211.22/downloads/Kabuda-Lumina-${version}-mac-arm64.dmg`,
  winInstallerUrl: `https://39.96.211.22/downloads/Kabuda-Lumina-${version}-win-x64.zip`,
};

fs.writeFileSync(path.join(otaOutDir, 'latest.json'), JSON.stringify(latestManifest, null, 2), 'utf8');

console.log(
  `[kabuda-lumina:ota] Built ${bundleFileName} (${(gzBuf.byteLength / 1024 / 1024).toFixed(2)} MB, ${Object.keys(files).length} files, sha256=${sha256.slice(0, 12)}...)`,
);
