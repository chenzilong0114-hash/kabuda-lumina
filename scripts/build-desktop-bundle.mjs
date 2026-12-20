import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const outDir = path.join(root, 'dist-electron');
mkdirSync(outDir, { recursive: true });

async function run() {
  await Promise.all([
    build({
      entryPoints: [path.join(root, 'server/index.ts')],
      bundle: true,
      platform: 'node',
      target: 'node20',
      format: 'cjs',
      outfile: path.join(outDir, 'server.cjs'),
      external: ['playwright-core', 'electron'],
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
      sourcemap: false,
    }),
  ]);
  console.log('[kabuda-lumina] Bundled dist-electron/{server,main,preload}.cjs successfully');
}

run().catch((err) => {
  console.error('[kabuda-lumina] Desktop bundle build failed:', err);
  process.exit(1);
});
