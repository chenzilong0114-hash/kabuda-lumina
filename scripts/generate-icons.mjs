/**
 * Generates high-resolution Kabuda Lumina app icons for macOS (.icns), Windows (.ico),
 * and PNG (1024x1024) using local headless Chromium + macOS iconutil / pure-JS ICO writer.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const root = process.cwd();
const buildDir = path.join(root, 'build');
mkdirSync(buildDir, { recursive: true });

const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#22201D"/>
      <stop offset="55%" stop-color="#141312"/>
      <stop offset="100%" stop-color="#0B0A0A"/>
    </linearGradient>
    <linearGradient id="gold" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#F6E3BE"/>
      <stop offset="50%" stop-color="#D4AF72"/>
      <stop offset="100%" stop-color="#9A743B"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="32%" r="60%">
      <stop offset="0%" stop-color="#E6C998" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#E6C998" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect x="44" y="44" width="936" height="936" rx="224" fill="url(#bg)"/>
  <rect x="44" y="44" width="936" height="936" rx="224" fill="url(#glow)"/>
  <rect x="66" y="66" width="892" height="892" rx="204" fill="none" stroke="url(#gold)" stroke-width="5" stroke-opacity="0.42"/>
  <!-- Architectural L Monogram + Four-Point Atelier Star -->
  <path d="M312 248 H418 V662 H692 V764 H312 Z" fill="url(#gold)"/>
  <path d="M642 250 L666 334 L750 358 L666 382 L642 466 L618 382 L534 358 L618 334 Z" fill="#F8EBD0"/>
  <circle cx="718" cy="482" r="16" fill="#D4AF72" opacity="0.75"/>
</svg>`;

function packPngsToIco(pngBuffers) {
  // Standard PNG-in-ICO container (supported natively by Windows Vista/7/10/11 & electron-builder)
  const count = pngBuffers.length;
  const headerSize = 6 + count * 16;
  let offset = headerSize;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = ICO
  header.writeUInt16LE(count, 4);

  for (let i = 0; i < count; i += 1) {
    const { size, buf } = pngBuffers[i];
    const entryOffset = 6 + i * 16;
    header.writeUInt8(size >= 256 ? 0 : size, entryOffset);
    header.writeUInt8(size >= 256 ? 0 : size, entryOffset + 1);
    header.writeUInt8(0, entryOffset + 2);
    header.writeUInt8(0, entryOffset + 3);
    header.writeUInt16LE(1, entryOffset + 4);
    header.writeUInt16LE(32, entryOffset + 6);
    header.writeUInt32LE(buf.length, entryOffset + 8);
    header.writeUInt32LE(offset, entryOffset + 12);
    offset += buf.length;
  }
  return Buffer.concat([header, ...pngBuffers.map((p) => p.buf)]);
}

async function run() {
  const execPath = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ].find((p) => existsSync(p));
  if (!execPath) {
    throw new Error('No local Chromium/Chrome found to render build icons');
  }

  const browser = await chromium.launch({ executablePath: execPath, headless: true });
  const sizes = [16, 32, 48, 64, 128, 256, 512, 1024];
  const rendered = new Map();

  try {
    const page = await browser.newPage();
    for (const s of sizes) {
      await page.setViewportSize({ width: s, height: s });
      await page.setContent(
        `<!DOCTYPE html><html><body style="margin:0;background:transparent;overflow:hidden;width:${s}px;height:${s}px;"><div style="width:${s}px;height:${s}px;">${ICON_SVG.replace('width="1024" height="1024"', `width="${s}" height="${s}"`)}</div></body></html>`,
      );
      const buf = await page.screenshot({ type: 'png', omitBackground: true });
      rendered.set(s, buf);
    }
  } finally {
    await browser.close();
  }

  // 1) 1024x1024 master PNG
  writeFileSync(path.join(buildDir, 'icon.png'), rendered.get(1024));

  // 2) Windows multi-size .ico
  const icoBuf = packPngsToIco(
    [16, 32, 48, 64, 128, 256].map((size) => ({ size, buf: rendered.get(size) })),
  );
  writeFileSync(path.join(buildDir, 'icon.ico'), icoBuf);

  // 3) macOS .icns via native iconutil
  if (process.platform === 'darwin') {
    const iconsetDir = path.join(buildDir, 'icon.iconset');
    rmSync(iconsetDir, { recursive: true, force: true });
    mkdirSync(iconsetDir, { recursive: true });
    const mapping = [
      ['icon_16x16.png', 16],
      ['icon_16x16@2x.png', 32],
      ['icon_32x32.png', 32],
      ['icon_32x32@2x.png', 64],
      ['icon_128x128.png', 128],
      ['icon_128x128@2x.png', 256],
      ['icon_256x256.png', 256],
      ['icon_256x256@2x.png', 512],
      ['icon_512x512.png', 512],
      ['icon_512x512@2x.png', 1024],
    ];
    for (const [name, sz] of mapping) {
      writeFileSync(path.join(iconsetDir, name), rendered.get(sz));
    }
    execFileSync('iconutil', ['-c', 'icns', iconsetDir, '-o', path.join(buildDir, 'icon.icns')]);
    rmSync(iconsetDir, { recursive: true, force: true });
  }

  console.log('[kabuda-lumina] Generated build/icon.png, build/icon.ico, build/icon.icns');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
