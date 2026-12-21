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
      '品牌 DNA 参考图直通生图模型且严守“只借风格不借产品”：拆解保存的品牌参考原图（最多 3 张）现在会直接传入生图参考槽位，并用严格编号隔绝商品本体与风格图，大幅提升光影/质感/色调还原度，同时杜绝混入参考图里的其它商品',
      '全站新增生图分辨率选型与分档计价（1K / 2K / 4K / 8K）：侧边栏出图引擎、灵感瀑布流与 3D 导演台均按所选模型动态显示支持档位与单张预估价（含 Banana 3 8K、Seedream 5.5 固定 2K、GPT 2.6 全档特价 ¥0.09），并全链路真实透传至套图/单图/详情页/自由助理',
      '彻底修复「拆图（拆出调大小）」超时卡顿与薄荷绿内衬误抠，详情页升级 4A 奢品离线字体体系并新增 4 档思考等级调控',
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
