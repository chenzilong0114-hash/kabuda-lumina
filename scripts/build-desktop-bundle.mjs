import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const outDir = path.join(root, 'dist-electron');
mkdirSync(outDir, { recursive: true });

const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = pkg.version || '1.3.0';
const pad2 = (n) => String(n).padStart(2, '0');
const now = new Date();
const buildId =
  process.env.LUMINA_BUILD_ID ||
  `${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}.${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}`;

async function run() {
  const defines = {
    'process.env.LUMINA_BUILD_ID_EMBEDDED': JSON.stringify(buildId),
    'process.env.LUMINA_VERSION_EMBEDDED': JSON.stringify(version),
  };

  await Promise.all([
    build({
      entryPoints: [path.join(root, 'server/index.ts')],
      bundle: true,
      platform: 'node',
      target: 'node20',
      format: 'cjs',
      outfile: path.join(outDir, 'server.cjs'),
      external: ['playwright-core', 'electron'],
      define: defines,
      sourcemap: false,
      minify: false,
    }),
    build({
      entryPoints: [path.join(root, 'electron/main.ts')],
      bundle: true,
      platform: 'node',
      target: 'node20',
      format: 'cjs',
      outfile: path.join(outDir, 'main.cjs'),
      external: ['electron', './server.cjs'],
      define: defines,
      sourcemap: false,
    }),
    build({
      entryPoints: [path.join(root, 'electron/preload.ts')],
      bundle: true,
      platform: 'node',
      target: 'node20',
      format: 'cjs',
      outfile: path.join(outDir, 'preload.cjs'),
      external: ['electron'],
      define: defines,
      sourcemap: false,
    }),
  ]);

  writeFileSync(
    path.join(outDir, 'build-meta.json'),
    JSON.stringify({ version, build: buildId, builtAt: now.toISOString() }, null, 2),
    'utf8',
  );
  console.log(
    `[kabuda-lumina] Bundled dist-electron/{server,main,preload}.cjs (v${version} · Build ${buildId})`,
  );
}

run().catch((err) => {
  console.error('[kabuda-lumina] Desktop bundle build failed:', err);
  process.exit(1);
});
