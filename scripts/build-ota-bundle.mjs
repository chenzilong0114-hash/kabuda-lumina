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
      '彻底修复「拆图（拆出调大小）」长时间卡顿与 3 分钟超时失败：中间拆层改用极速 1K 并发 + 单路 85 秒自动防卡死重试与兜底（最终重融仍输出 2K 高清），同时自动识别薄荷绿/青绿内衬改用洋红幕布防止误抠',
      '详情页全面升级 4A 奢品离线字体体系（Cormorant Garamond / Playfair Display / Plus Jakarta Sans / 东方宋韵）：全页 6 屏 100% 字体统一，新增工具栏 4 套字体风格一键 0ms 瞬切并同步高清 1500px PNG 导出',
      '右侧助理模型面板新增「思考等级（Thinking Level）」4 档调控（关闭极速 / 轻量 / 均衡 / 深度），全链路透传 reasoning_effort 至对话、识图、品牌 DNA 拆解与详情页策展，兼容 DeepSeek 1214 与 Gemini 4 Neon',
      '全新接入 DeepSeek V4.1 Flash (1214新版 · 官方5折 · 1M上下文多模态并发调工具) 与 DeepSeek V4 Pro，支持下拉一键切换与三模型容灾接力',
      '强化详情页构图与多语言防裁剪：生图锁完整主体与呼吸留白，容器自动匹配真实长宽比，非中文零汉字硬校验',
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
