/**
 * Lumina Jewelry Studio — Studio-Grade Procedural Demo Asset Generator
 *
 * Synthesizes a pixel-aligned 2.5D relightable luxury jewelry scene completely
 * client-side on offscreen canvases (zero external network dependencies):
 *  - 1024×1024 dark velvet & honed basalt studio pedestal backdrop
 *  - 512×512 18K yellow gold solitaire diamond ring (RGBA) with:
 *      • Brushed precious-metal high-frequency micro-texture
 *      • Crisp engraved "Au750" hallmark with carved normal relief
 *      • 4 sculpted cathedral claw prongs
 *      • Exact analytical convex-polyhedron octagonal brilliant-cut diamond
 *  - Pixel-aligned 512×512 camera-space 3D Normal Map (RGB)
 *  - Pixel-aligned 512×512 Monocular Depth Map (grayscale)
 *  - Pixel-aligned 512×512 Alpha Mask (Zone A matte)
 *  - Editable luxury editorial headline & sub-caption vector text layers
 */

import type { LayerNode, StudioDocument } from '../../types/document';
import {
  DEFAULT_RELIGHT_CONFIG,
  DEFAULT_TRIZONE_CONFIG,
} from '../../types/document';

export interface ProceduralRingAssets {
  width: number;
  height: number;
  ringDataUrl: string;
  normalMapUrl: string;
  depthMapUrl: string;
  alphaMaskUrl: string;
}

export interface ProceduralDemoBundle {
  backdropDataUrl: string;
  ringDataUrl: string;
  normalMapUrl: string;
  depthMapUrl: string;
  alphaMaskUrl: string;
  layers: LayerNode[];
  document: StudioDocument;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface FacetPlane {
  nx: number;
  ny: number;
  nz: number;
  d: number;
  kind: 'table' | 'star' | 'bezel' | 'girdle' | 'pavilion';
  index: number;
}

let cachedBundle: ProceduralDemoBundle | null = null;
let cachedBackdropUrl: string | null = null;
let cachedRingAssets: ProceduralRingAssets | null = null;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function normalize3(x: number, y: number, z: number): Vec3 {
  const len = Math.hypot(x, y, z) || 1;
  return { x: x / len, y: y / len, z: z / len };
}

function dot3(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
  return ax * bx + ay * by + az * bz;
}

/** Deterministic fast hash in [0, 1] for micro-grain and brushed metal texture. */
function hash2(x: number, y: number): number {
  const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}

function valueNoise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * Rasterizes crisp "Au750" engraving stencil into a height buffer in [0, 1]
 * so both albedo shading and 3D normal map share identical sub-pixel engraving.
 */
function buildEngravingMask(): { width: number; height: number; data: Float32Array } {
  const w = 160;
  const h = 44;
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const data = new Float32Array(w * h);

  if (!ctx) return { width: w, height: h, data };

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 22px "Georgia", "Times New Roman", serif';
  ctx.fillText('Au750', w / 2, h / 2 + 1);

  const img = ctx.getImageData(0, 0, w, h).data;
  for (let i = 0; i < w * h; i++) {
    data[i] = (img[i * 4 + 3] ?? 0) / 255;
  }
  return { width: w, height: h, data };
}

function sampleMaskBilinear(
  mask: { width: number; height: number; data: Float32Array },
  u: number,
  v: number,
): number {
  if (u <= 0 || u >= 1 || v <= 0 || v >= 1) return 0;
  const fx = u * (mask.width - 1);
  const fy = v * (mask.height - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(mask.width - 1, x0 + 1);
  const y1 = Math.min(mask.height - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const w = mask.width;
  const a = mask.data[y0 * w + x0] ?? 0;
  const b = mask.data[y0 * w + x1] ?? 0;
  const c = mask.data[y1 * w + x0] ?? 0;
  const d = mask.data[y1 * w + x1] ?? 0;
  return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
}

/**
 * Generates a 1024×1024 dark obsidian velvet sweep & honed basalt pedestal backdrop.
 */
export function createProceduralBackdropDataUrl(
  width = 1024,
  height = 1024,
): string {
  if (cachedBackdropUrl && width === 1024 && height === 1024) {
    return cachedBackdropUrl;
  }

  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // 1. Deep obsidian velvet sweep with overhead studio softbox falloff
  const bgGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.36,
    width * 0.04,
    width * 0.5,
    height * 0.44,
    width * 0.72,
  );
  bgGrad.addColorStop(0, '#272a36');
  bgGrad.addColorStop(0.32, '#181a23');
  bgGrad.addColorStop(0.68, '#0f1117');
  bgGrad.addColorStop(1, '#07080c');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle champagne atmospheric rim halo behind hero subject
  const auraGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.48,
    width * 0.02,
    width * 0.5,
    height * 0.5,
    width * 0.36,
  );
  auraGrad.addColorStop(0, 'rgba(230, 194, 122, 0.13)');
  auraGrad.addColorStop(0.45, 'rgba(185, 150, 82, 0.045)');
  auraGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = auraGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Sculpted dark basalt luxury pedestal (top slab + front chamfer + vertical face)
  const horizonY = height * 0.675;
  const plinthTopY = height * 0.66;
  const plinthEdgeY = height * 0.785;

  // Back velvet horizon shelf
  const floorGrad = ctx.createLinearGradient(0, horizonY, 0, height);
  floorGrad.addColorStop(0, '#14161e');
  floorGrad.addColorStop(0.35, '#0d0e14');
  floorGrad.addColorStop(1, '#07080b');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, horizonY, width, height - horizonY);

  // Honed basalt geometric plinth top plane (perspective trapezoid)
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(width * 0.16, plinthEdgeY);
  ctx.lineTo(width * 0.27, plinthTopY);
  ctx.lineTo(width * 0.73, plinthTopY);
  ctx.lineTo(width * 0.84, plinthEdgeY);
  ctx.closePath();

  const topPlinthGrad = ctx.createLinearGradient(0, plinthTopY, 0, plinthEdgeY);
  topPlinthGrad.addColorStop(0, '#222530');
  topPlinthGrad.addColorStop(0.55, '#191b24');
  topPlinthGrad.addColorStop(1, '#14161d');
  ctx.fillStyle = topPlinthGrad;
  ctx.fill();

  // Front vertical basalt block face
  ctx.beginPath();
  ctx.moveTo(width * 0.16, plinthEdgeY);
  ctx.lineTo(width * 0.84, plinthEdgeY);
  ctx.lineTo(width * 0.84, height);
  ctx.lineTo(width * 0.16, height);
  ctx.closePath();

  const frontPlinthGrad = ctx.createLinearGradient(width * 0.16, plinthEdgeY, width * 0.84, height);
  frontPlinthGrad.addColorStop(0, '#0e1016');
  frontPlinthGrad.addColorStop(0.45, '#141720');
  frontPlinthGrad.addColorStop(1, '#090a0e');
  ctx.fillStyle = frontPlinthGrad;
  ctx.fill();

  // Crisp specular chamfered edge catching warm overhead softbox
  const bevelGrad = ctx.createLinearGradient(width * 0.16, 0, width * 0.84, 0);
  bevelGrad.addColorStop(0, 'rgba(230, 194, 122, 0.04)');
  bevelGrad.addColorStop(0.25, 'rgba(244, 216, 155, 0.24)');
  bevelGrad.addColorStop(0.5, 'rgba(255, 240, 205, 0.36)');
  bevelGrad.addColorStop(0.75, 'rgba(230, 194, 122, 0.22)');
  bevelGrad.addColorStop(1, 'rgba(230, 194, 122, 0.04)');
  ctx.strokeStyle = bevelGrad;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(width * 0.16, plinthEdgeY);
  ctx.lineTo(width * 0.84, plinthEdgeY);
  ctx.stroke();

  // Subtle top back rim of pedestal
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(width * 0.27, plinthTopY);
  ctx.lineTo(width * 0.73, plinthTopY);
  ctx.stroke();
  ctx.restore();

  // 3. Soft dual-layer contact shadow + subtle gold caustic reflection on basalt
  const contactShadow = ctx.createRadialGradient(
    width * 0.5,
    height * 0.72,
    width * 0.015,
    width * 0.5,
    height * 0.72,
    width * 0.21,
  );
  contactShadow.addColorStop(0, 'rgba(0, 0, 0, 0.86)');
  contactShadow.addColorStop(0.42, 'rgba(0, 0, 0, 0.54)');
  contactShadow.addColorStop(0.78, 'rgba(0, 0, 0, 0.18)');
  contactShadow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.save();
  ctx.translate(width * 0.5, height * 0.722);
  ctx.scale(1.0, 0.24);
  ctx.translate(-width * 0.5, -height * 0.72);
  ctx.fillStyle = contactShadow;
  ctx.fillRect(width * 0.22, height * 0.5, width * 0.56, height * 0.44);
  ctx.restore();

  // Subtle reflected gold bounce sheen on basalt top
  const bounceGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.738,
    width * 0.01,
    width * 0.5,
    height * 0.738,
    width * 0.16,
  );
  bounceGrad.addColorStop(0, 'rgba(232, 188, 102, 0.12)');
  bounceGrad.addColorStop(0.6, 'rgba(216, 166, 78, 0.035)');
  bounceGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.save();
  ctx.translate(width * 0.5, height * 0.742);
  ctx.scale(1.15, 0.22);
  ctx.translate(-width * 0.5, -height * 0.738);
  ctx.fillStyle = bounceGrad;
  ctx.fillRect(width * 0.26, height * 0.55, width * 0.48, height * 0.4);
  ctx.restore();

  // 4. Fine velvet & honed basalt micro-grain (tiled 128×128 organic noise)
  const grainSize = 128;
  const grainCanvas = createCanvas(grainSize, grainSize);
  const gCtx = grainCanvas.getContext('2d');
  if (gCtx) {
    const gImg = gCtx.createImageData(grainSize, grainSize);
    for (let y = 0; y < grainSize; y++) {
      for (let x = 0; x < grainSize; x++) {
        const n = hash2(x * 1.7 + 3.1, y * 1.9 + 7.3);
        const v = Math.floor(110 + n * 50);
        const idx = (y * grainSize + x) * 4;
        gImg.data[idx] = v;
        gImg.data[idx + 1] = v;
        gImg.data[idx + 2] = v + 6;
        gImg.data[idx + 3] = 11;
      }
    }
    gCtx.putImageData(gImg, 0, 0);
    const pat = ctx.createPattern(grainCanvas, 'repeat');
    if (pat) {
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, width, height);
    }
  }

  // Subtle dark editorial vignette
  const vig = ctx.createRadialGradient(
    width * 0.5,
    height * 0.48,
    width * 0.34,
    width * 0.5,
    height * 0.5,
    width * 0.74,
  );
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, 'rgba(4, 5, 8, 0.58)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);

  const url = canvas.toDataURL('image/png');
  if (width === 1024 && height === 1024) {
    cachedBackdropUrl = url;
  }
  return url;
}

/**
 * Builds the convex-polyhedron half-space planes of an octagonal brilliant-cut
 * diamond in its own local frame (+Z = table normal pointing toward viewer/up).
 */
function buildDiamondPlanes(radius: number): FacetPlane[] {
  const planes: FacetPlane[] = [];

  // 1. Flat octagonal table facet
  planes.push({ nx: 0, ny: 0, nz: 1, d: radius * 0.38, kind: 'table', index: 0 });

  // 2. 8 Star facets (subtle shallow bevel around table)
  const starTilt = 0.36; // ~20.6 deg
  const sCos = Math.cos(starTilt);
  const sSin = Math.sin(starTilt);
  for (let k = 0; k < 8; k++) {
    const a = ((k + 0.5) * Math.PI) / 4;
    planes.push({
      nx: Math.cos(a) * sSin,
      ny: Math.sin(a) * sSin,
      nz: sCos,
      d: radius * 0.58,
      kind: 'star',
      index: k,
    });
  }

  // 3. 8 Kite Bezel facets (main crown brilliance facets)
  const bezelTilt = 0.62; // ~35.5 deg
  const bCos = Math.cos(bezelTilt);
  const bSin = Math.sin(bezelTilt);
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    planes.push({
      nx: Math.cos(a) * bSin,
      ny: Math.sin(a) * bSin,
      nz: bCos,
      d: radius * 0.72,
      kind: 'bezel',
      index: k,
    });
  }

  // 4. 8 Octagonal Girdle facets (outer crown rim)
  const girdleTilt = 1.24; // steep ~71 deg
  const gCos = Math.cos(girdleTilt);
  const gSin = Math.sin(girdleTilt);
  for (let k = 0; k < 8; k++) {
    const a = ((k + 0.25) * Math.PI) / 4;
    planes.push({
      nx: Math.cos(a) * gSin,
      ny: Math.sin(a) * gSin,
      nz: gCos,
      d: radius * 0.96,
      kind: 'girdle',
      index: k,
    });
  }

  // 5. 8 Pavilion planes tapering downward to culet
  const pavTilt = 0.74;
  const pCos = Math.cos(pavTilt);
  const pSin = Math.sin(pavTilt);
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    planes.push({
      nx: Math.cos(a) * pSin,
      ny: Math.sin(a) * pSin,
      nz: -pCos,
      d: radius * 0.76,
      kind: 'pavilion',
      index: k,
    });
  }

  return planes;
}

/**
 * Generates pixel-aligned 512×512 18K gold solitaire diamond ring RGBA,
 * camera-space 3D Normal Map, Monocular Depth Map, and Alpha Mask.
 */
export function createProceduralRingAssets(): ProceduralRingAssets {
  if (cachedRingAssets) return cachedRingAssets;

  const size = 512;
  const albedoCanvas = createCanvas(size, size);
  const normalCanvas = createCanvas(size, size);
  const depthCanvas = createCanvas(size, size);
  const alphaCanvas = createCanvas(size, size);

  const aCtx = albedoCanvas.getContext('2d');
  const nCtx = normalCanvas.getContext('2d');
  const dCtx = depthCanvas.getContext('2d');
  const mCtx = alphaCanvas.getContext('2d');

  if (!aCtx || !nCtx || !dCtx || !mCtx) {
    return {
      width: size,
      height: size,
      ringDataUrl: '',
      normalMapUrl: '',
      depthMapUrl: '',
      alphaMaskUrl: '',
    };
  }

  const albedoImg = aCtx.createImageData(size, size);
  const normalImg = nCtx.createImageData(size, size);
  const depthImg = dCtx.createImageData(size, size);
  const alphaImg = mCtx.createImageData(size, size);

  const aData = albedoImg.data;
  const nData = normalImg.data;
  const dData = depthImg.data;
  const mData = alphaImg.data;

  // Initialize neutral background for normal (0.5, 0.5, 1.0), depth (12), alpha (0)
  for (let i = 0; i < size * size; i++) {
    const p = i * 4;
    nData[p] = 128;
    nData[p + 1] = 128;
    nData[p + 2] = 255;
    nData[p + 3] = 255;

    dData[p] = 10;
    dData[p + 1] = 10;
    dData[p + 2] = 10;
    dData[p + 3] = 255;

    mData[p] = 0;
    mData[p + 1] = 0;
    mData[p + 2] = 0;
    mData[p + 3] = 255;
  }

  const engravingMask = buildEngravingMask();

  // Ring global pose: slightly rotated in 3D for sculptural luxury studio depth
  const ringCx = 256;
  const ringCy = 298;
  const majorR = 112;
  const pitch = 0.34; // ~19.5 deg forward tilt (exposes inner band Au750 + cathedral crown)
  const yaw = -0.22;  // ~-12.6 deg subtle 3/4 editorial turn
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);

  // World -> Ring-local rotation (inverse of Ry(yaw) * Rx(pitch))
  function worldToRing(wx: number, wy: number, wz: number): Vec3 {
    // Inverse yaw around Y
    const x1 = wx * cosY - wz * sinY;
    const z1 = wx * sinY + wz * cosY;
    // Inverse pitch around X
    const y2 = wy * cosP + z1 * sinP;
    const z2 = -wy * sinP + z1 * cosP;
    return { x: x1, y: y2, z: z2 };
  }

  // Ring-local normal -> Camera/world normal
  function ringToWorldDir(lx: number, ly: number, lz: number): Vec3 {
    // Pitch around X
    const y1 = ly * cosP - lz * sinP;
    const z1 = ly * sinP + lz * cosP;
    // Yaw around Y
    const x2 = lx * cosY + z1 * sinY;
    const z2 = -lx * sinY + z1 * cosY;
    return normalize3(x2, y1, z2);
  }

  // Comfort-fit sculpted gold band SDF + cathedral shoulder + gallery basket + 4 prongs
  const diamondCenterLocal: Vec3 = { x: 0, y: -majorR - 22, z: 0 };
  const diamondRadius = 52;

  // 4 Prong positions around diamond girdle (at 45, 135, 225, 315 deg in diamond plane)
  const prongAngles = [
    Math.PI * 0.25,
    Math.PI * 0.75,
    Math.PI * 1.25,
    Math.PI * 1.75,
  ];

  // Diamond local frame tilted UP (-Y) and TOWARD CAMERA (+Z) so octagonal table sparkles!
  const diaPitch = 0.68; // ~39 deg: local +Z maps to (0, -0.63 up, +0.78 toward camera)
  const diaRoll = 0.08;
  const cosDP = Math.cos(diaPitch);
  const sinDP = Math.sin(diaPitch);
  const cosDR = Math.cos(diaRoll);
  const sinDR = Math.sin(diaRoll);

  function ringToDiamond(rx: number, ry: number, rz: number): Vec3 {
    const dx = rx - diamondCenterLocal.x;
    const dy = ry - diamondCenterLocal.y;
    const dz = rz - diamondCenterLocal.z;
    // Rotate around X so local +Z points up-and-toward-camera
    const y1 = dy * cosDP + dz * sinDP;
    const z1 = -dy * sinDP + dz * cosDP;
    const x2 = dx * cosDR + y1 * sinDR;
    const y2 = -dx * sinDR + y1 * cosDR;
    return { x: x2, y: y2, z: z1 };
  }

  function diamondToRingDir(dx: number, dy: number, dz: number): Vec3 {
    const x1 = dx * cosDR - dy * sinDR;
    const y1 = dx * sinDR + dy * cosDR;
    const y2 = y1 * cosDP - dz * sinDP;
    const z2 = y1 * sinDP + dz * cosDP;
    return normalize3(x1, y2, z2);
  }

  // Compute world-space diamond center & planes for ultra-fast exact ray-polyhedron intersection
  const diaPlanesLocal = buildDiamondPlanes(diamondRadius);
  const diaCenterWorld = (() => {
    const p = diamondCenterLocal;
    const y1 = p.y * cosP - p.z * sinP;
    const z1 = p.y * sinP + p.z * cosP;
    const x2 = p.x * cosY + z1 * sinY;
    const z2 = -p.x * sinY + z1 * cosY;
    return { x: x2, y: y1, z: z2 };
  })();

  const diaPlanesWorld: FacetPlane[] = diaPlanesLocal.map((pl) => {
    const nr = diamondToRingDir(pl.nx, pl.ny, pl.nz);
    const nw = ringToWorldDir(nr.x, nr.y, nr.z);
    return {
      nx: nw.x,
      ny: nw.y,
      nz: nw.z,
      d: pl.d,
      kind: pl.kind,
      index: pl.index,
    };
  });

  // Precompute 4 claw prong anchor capsules in ring-local space
  interface ProngDef {
    bx: number;
    by: number;
    bz: number;
    tx: number;
    ty: number;
    tz: number;
  }

  const prongs: ProngDef[] = prongAngles.map((ang) => {
    // Base on gallery collar, tip gripping over diamond bezel edge
    const bLocal = diamondToRingDir(Math.cos(ang) * 0.72, Math.sin(ang) * 0.72, -0.58);
    const tLocal = diamondToRingDir(Math.cos(ang) * 0.94, Math.sin(ang) * 0.94, 0.34);
    return {
      bx: diamondCenterLocal.x + bLocal.x * (diamondRadius * 0.72),
      by: diamondCenterLocal.y + bLocal.y * (diamondRadius * 0.72),
      bz: diamondCenterLocal.z + bLocal.z * (diamondRadius * 0.72),
      tx: diamondCenterLocal.x + tLocal.x * (diamondRadius * 0.88),
      ty: diamondCenterLocal.y + tLocal.y * (diamondRadius * 0.88),
      tz: diamondCenterLocal.z + tLocal.z * (diamondRadius * 0.88),
    };
  });

  function sdCapsule(
    px: number,
    py: number,
    pz: number,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    rBase: number,
    rTip: number,
  ): number {
    const pax = px - ax;
    const pay = py - ay;
    const paz = pz - az;
    const bax = bx - ax;
    const bay = by - ay;
    const baz = bz - az;
    const denom = bax * bax + bay * bay + baz * baz || 1;
    const h = clamp((pax * bax + pay * bay + paz * baz) / denom, 0, 1);
    const dx = pax - bax * h;
    const dy = pay - bay * h;
    const dz = paz - baz * h;
    const r = rBase + (rTip - rBase) * h;
    return Math.hypot(dx, dy, dz) - r;
  }

  function smin(a: number, b: number, k: number): number {
    const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
    return b * (1 - h) + a * h - k * h * (1 - h);
  }

  /**
   * Signed distance function for the 18K gold ring shank, cathedral shoulders,
   * gallery collar, and 4 sculpted prongs.
   * Returns { dist, material: 0 = gold shank, 1 = prong/gallery platinum-gold }.
   */
  function evalMetalSdf(wx: number, wy: number, wz: number): { dist: number; mat: number } {
    const p = worldToRing(wx, wy, wz);
    const radial = Math.hypot(p.x, p.y);
    const angle = Math.atan2(p.y, p.x); // -PI/2 is top (diamond crown), +PI/2 is bottom

    // Distance from top crown angle (-PI/2)
    let dTop = Math.abs(angle + Math.PI * 0.5);
    if (dTop > Math.PI) dTop = 2 * Math.PI - dTop;

    // Cathedral taper: graceful narrowing at bottom, slightly taller sculptural shoulders near top
    const shoulderLift = Math.exp(-dTop * dTop * 3.8);
    const localMajorR = majorR + shoulderLift * 10;

    // Comfort-fit band cross-section (slightly wider in Z, refined radial thickness)
    const dr = radial - localMajorR;
    const tubeWidthZ = 18.5 - shoulderLift * 3.5;
    const tubeThickR = 11.2 + shoulderLift * 2.2;
    // Rounded-box / superellipse comfort-fit profile
    const nr = dr / tubeThickR;
    const nz = p.z / tubeWidthZ;
    const dBand = (Math.pow(Math.abs(nr), 2.6) + Math.pow(Math.abs(nz), 2.6)) ** (1 / 2.6) - 1;
    let dist = dBand * Math.min(tubeThickR, tubeWidthZ);

    // Carve subtle opening directly under the diamond seat for cathedral gallery
    const dDiaCenter = Math.hypot(
      p.x - diamondCenterLocal.x,
      p.y - diamondCenterLocal.y,
      p.z - diamondCenterLocal.z,
    );
    const seatCut = (diamondRadius * 0.72) - dDiaCenter;
    dist = Math.max(dist, seatCut);

    // Sculpted circular gallery bezel ring beneath diamond
    const dp = ringToDiamond(p.x, p.y, p.z);
    const galRadial = Math.hypot(dp.x, dp.y) - diamondRadius * 0.66;
    const galZ = dp.z + diamondRadius * 0.32;
    const dGallery = Math.hypot(galRadial, galZ) - 6.8;

    let mat = 0;
    const mergedGallery = smin(dist, dGallery, 6.0);
    if (dGallery < dist) mat = 0.4;
    dist = mergedGallery;

    // 4 Tapered claw prongs with rounded jewel tips
    let dProngs = 1e6;
    for (let i = 0; i < prongs.length; i++) {
      const pr = prongs[i]!;
      const dpCap = sdCapsule(p.x, p.y, p.z, pr.bx, pr.by, pr.bz, pr.tx, pr.ty, pr.tz, 6.2, 4.6);
      if (dpCap < dProngs) dProngs = dpCap;
    }

    if (dProngs < dist) {
      mat = 1;
    }
    dist = smin(dist, dProngs, 2.2);

    return { dist, mat };
  }

  function calcMetalNormal(wx: number, wy: number, wz: number): Vec3 {
    const e = 0.45;
    const dx = evalMetalSdf(wx + e, wy, wz).dist - evalMetalSdf(wx - e, wy, wz).dist;
    const dy = evalMetalSdf(wx, wy + e, wz).dist - evalMetalSdf(wx, wy - e, wz).dist;
    const dz = evalMetalSdf(wx, wy, wz + e).dist - evalMetalSdf(wx, wy, wz - e).dist;
    return normalize3(dx, dy, dz);
  }

  /**
   * Exact convex-polyhedron ray intersection for the octagonal brilliant-cut diamond.
   * Ray starts at (wx, wy, +180) traveling along (0, 0, -1).
   */
  function intersectDiamond(wx: number, wy: number): {
    hit: boolean;
    z: number;
    zBack: number;
    facet: FacetPlane | null;
    backFacet: FacetPlane | null;
    edgeDist: number;
  } {
    const ox = wx - diaCenterWorld.x;
    const oy = wy - diaCenterWorld.y;
    // Ray origin z = +200 relative to diamond center, dir = (0, 0, -1)
    // Plane eq: nx*ox + ny*oy + nz*(oz - t) <= d
    // => nx*ox + ny*oy + nz*oz - d <= nz * t
    const oz = 200;
    let tNear = -1e9;
    let tFar = 1e9;
    let secondNear = -1e9;
    let hitFacet: FacetPlane | null = null;
    let backFacet: FacetPlane | null = null;

    for (let i = 0; i < diaPlanesWorld.length; i++) {
      const pl = diaPlanesWorld[i]!;
      const num = pl.nx * ox + pl.ny * oy + pl.nz * oz - pl.d;
      const denom = pl.nz; // dot(n, -dir) since dir = (0,0,-1) => -dot(n, dir) = +nz
      if (Math.abs(denom) < 1e-6) {
        if (num > 0) {
          return { hit: false, z: -1e9, zBack: -1e9, facet: null, backFacet: null, edgeDist: 1 };
        }
        continue;
      }
      const t = num / denom;
      if (denom > 0) {
        // Entering plane
        if (t > tNear) {
          secondNear = tNear;
          tNear = t;
          hitFacet = pl;
        } else if (t > secondNear) {
          secondNear = t;
        }
      } else {
        // Exiting plane
        if (t < tFar) {
          tFar = t;
          backFacet = pl;
        }
      }
    }

    if (tNear <= tFar && hitFacet) {
      const zFront = diaCenterWorld.z + (oz - tNear);
      const zBack = diaCenterWorld.z + (oz - tFar);
      const edgeDist = Math.max(0, tNear - secondNear);
      return { hit: true, z: zFront, zBack, facet: hitFacet, backFacet, edgeDist };
    }
    return { hit: false, z: -1e9, zBack: -1e9, facet: null, backFacet: null, edgeDist: 1 };
  }

  /**
   * Evaluates virtual studio dome environment reflection for initial baked hero look
   * (preserving rich 18K gold & diamond facets even before GPU relight adjustments).
   */
  function sampleStudioEnv(rx: number, ry: number, rz: number, warmMetal: boolean): Vec3 {
    // Key studio softbox (upper-left)
    const l1 = normalize3(-0.38, -0.58, 0.72);
    const d1 = Math.max(0, dot3(rx, ry, rz, l1.x, l1.y, l1.z));
    const softbox = Math.pow(d1, 5.0) * 1.15 + smoothstep(0.72, 0.94, d1) * 0.85;

    // Secondary right rim strip
    const l2 = normalize3(0.76, -0.22, 0.61);
    const d2 = Math.max(0, dot3(rx, ry, rz, l2.x, l2.y, l2.z));
    const rimStrip = Math.pow(d2, 9.0) * 0.72;

    // Subtle lower champagne bounce
    const l3 = normalize3(0.0, 0.85, 0.52);
    const d3 = Math.max(0, dot3(rx, ry, rz, l3.x, l3.y, l3.z));
    const floorBounce = Math.pow(d3, 3.0) * 0.24;

    // Signature black studio card absorber band (carves high-luxury contrast!)
    const blk = normalize3(0.42, 0.28, 0.86);
    const dBlk = Math.max(0, dot3(rx, ry, rz, blk.x, blk.y, blk.z));
    const blackCut = 1.0 - smoothstep(0.65, 0.93, dBlk) * 0.56;

    const base = (0.19 + softbox + rimStrip + floorBounce) * blackCut;
    if (warmMetal) {
      return {
        x: base * 1.05,
        y: base * 0.98,
        z: base * 0.88,
      };
    }
    return {
      x: base * 0.96,
      y: base * 0.99,
      z: base * 1.06,
    };
  }

  // Tight bounding box covering ring + diamond crown
  const minX = 96;
  const maxX = 416;
  const minY = 58;
  const maxY = 468;

  // Depth normalization range in camera space
  const zMin = -135;
  const zMax = 135;

  for (let py = minY; py <= maxY; py++) {
    const wy = py - ringCy;
    for (let px = minX; px <= maxX; px++) {
      const wx = px - ringCx;

      // Quick radial reject outside ring+crown silhouette
      if (wx * wx + (wy + 18) * (wy + 18) > 205 * 205) continue;

      // 1. Intersect octagonal brilliant-cut diamond (exact convex polyhedron)
      const dia = intersectDiamond(wx, wy);

      // 2. Sphere-trace 18K gold band + cathedral gallery + 4 prongs
      let hitMetal = false;
      let metalZ = -1e9;
      let metalMat = 0;
      let t = 0;
      const startZ = 160;
      const maxDist = 310;
      let minStepDist = 1e6;

      for (let step = 0; step < 34; step++) {
        const curZ = startZ - t;
        const res = evalMetalSdf(wx, wy, curZ);
        if (res.dist < minStepDist) minStepDist = res.dist;
        if (res.dist < 0.35) {
          hitMetal = true;
          metalZ = curZ;
          metalMat = res.mat;
          break;
        }
        t += Math.max(res.dist * 0.92, 0.45);
        if (t > maxDist) break;
      }

      if (!hitMetal && !dia.hit) {
        // Subtle 1px anti-aliased fringe for razor-smooth ring silhouette
        if (minStepDist < 1.35) {
          const edgeAlpha = clamp(1.0 - (minStepDist - 0.35) / 1.0, 0, 1);
          const idx = (py * size + px) * 4;
          aData[idx] = 178;
          aData[idx + 1] = 142;
          aData[idx + 2] = 74;
          aData[idx + 3] = Math.round(edgeAlpha * 140);
          mData[idx] = Math.round(edgeAlpha * 140);
          mData[idx + 1] = Math.round(edgeAlpha * 140);
          mData[idx + 2] = Math.round(edgeAlpha * 140);
        }
        continue;
      }

      const idx = (py * size + px) * 4;
      const useDiamond = dia.hit && (!hitMetal || dia.z > metalZ - 0.6);

      if (useDiamond && dia.facet) {
        const nf = dia.facet;
        const nx = nf.nx;
        const ny = nf.ny;
        const nz = nf.nz;

        // Reflection vector R = reflect(-V, N) with V = (0, 0, 1)
        const ndv = Math.max(0, nz);
        const rx = 2 * ndv * nx;
        const ry = 2 * ndv * ny;
        const rz = 2 * ndv * nz - 1;

        // External crisp reflection from studio dome
        const envExt = sampleStudioEnv(rx, ry, rz, false);

        // Internal pavilion bounce & rainbow fire dispersion (IOR = 2.417)
        const bn = dia.backFacet ?? nf;
        const irx = rx * 0.45 - bn.nx * 0.85;
        const iry = ry * 0.45 - bn.ny * 0.85;
        const irz = Math.abs(rz * 0.55 - bn.nz * 0.65);
        const intNorm = normalize3(irx, iry, irz);
        const envInt = sampleStudioEnv(intNorm.x, intNorm.y, intNorm.z, false);

        // Per-facet contrast & internal optical scintillation
        const facetHash = hash2(nf.index * 13.7 + 2.1, nf.kind === 'table' ? 1.0 : nf.kind === 'bezel' ? 3.0 : 7.0);
        const dispersionPhase = (nf.index * 0.82 + (wx * 0.025 + wy * 0.02)) % 6.283;
        const fireStrength = nf.kind === 'table' ? 0.14 : nf.kind === 'bezel' ? 0.34 : 0.28;
        const fireR = (0.5 + 0.5 * Math.sin(dispersionPhase)) * fireStrength;
        const fireG = (0.5 + 0.5 * Math.sin(dispersionPhase + 2.1)) * fireStrength;
        const fireB = (0.5 + 0.5 * Math.sin(dispersionPhase + 4.2)) * fireStrength;

        // Crisp facet junction hairline highlight (authentic cut-gem edge sharpness)
        const edgeSparkle = smoothstep(2.4, 0.0, dia.edgeDist) * 0.42;

        // Fresnel reflectance of diamond (F0 ≈ 0.17)
        const fresnel = 0.17 + 0.83 * Math.pow(1 - ndv, 4.0);
        const facetContrast = nf.kind === 'table'
          ? 0.96
          : 0.55 + facetHash * 0.75;

        let cr = (envExt.x * (0.55 + fresnel) + envInt.x * 0.88 * facetContrast + fireR + edgeSparkle);
        let cg = (envExt.y * (0.58 + fresnel) + envInt.y * 0.91 * facetContrast + fireG + edgeSparkle);
        let cb = (envExt.z * (0.65 + fresnel) + envInt.z * 0.98 * facetContrast + fireB + edgeSparkle);

        // Bright diamond table & kite specular flash
        if (nf.kind === 'table') {
          const tableSheen = 0.28 + 0.32 * smoothstep(-32, 32, -wx - wy * 0.4);
          cr += tableSheen;
          cg += tableSheen * 1.02;
          cb += tableSheen * 1.06;
        }

        aData[idx] = clamp(Math.round(cr * 255), 0, 255);
        aData[idx + 1] = clamp(Math.round(cg * 255), 0, 255);
        aData[idx + 2] = clamp(Math.round(cb * 255), 0, 255);
        aData[idx + 3] = 255;

        // Write exact per-facet 3D normal (camera space)
        nData[idx] = clamp(Math.round((nx * 0.5 + 0.5) * 255), 0, 255);
        nData[idx + 1] = clamp(Math.round((ny * 0.5 + 0.5) * 255), 0, 255);
        nData[idx + 2] = clamp(Math.round((nz * 0.5 + 0.5) * 255), 0, 255);
        nData[idx + 3] = 255;

        const normDepth = clamp((dia.z - zMin) / (zMax - zMin), 0.08, 1.0);
        const dByte = Math.round(normDepth * 255);
        dData[idx] = dByte;
        dData[idx + 1] = dByte;
        dData[idx + 2] = dByte;
        dData[idx + 3] = 255;

        mData[idx] = 255;
        mData[idx + 1] = 255;
        mData[idx + 2] = 255;
        mData[idx + 3] = 255;
      } else if (hitMetal) {
        let n = calcMetalNormal(wx, wy, metalZ);
        const localP = worldToRing(wx, wy, metalZ);
        const ringAngle = Math.atan2(localP.y, localP.x);
        const radial = Math.hypot(localP.x, localP.y);

        // Brushed-metal circumferential high-frequency micro-texture
        const brushCoordA = ringAngle * 42.0;
        const brushCoordB = (radial - majorR) * 3.2 + localP.z * 2.4;
        const brushFine =
          (valueNoise2(brushCoordA * 1.1, brushCoordB * 4.5) - 0.5) * 0.65 +
          (valueNoise2(brushCoordA * 2.7, brushCoordB * 11.0) - 0.5) * 0.35;

        // Subtle brushed normal perturbation along tangent
        const tangentX = -Math.sin(ringAngle);
        const tangentY = Math.cos(ringAngle);
        const brushBump = brushFine * 0.085;
        n = normalize3(n.x + tangentX * brushBump, n.y + tangentY * brushBump, n.z);

        // Crisp "Au750" engraving on the visible lower-inner arch of the 18K gold band
        // (angle near +PI/2 = bottom inner surface facing camera/up; PI/2 - angle runs left -> right!)
        let engraveDepth = 0;
        if (metalMat < 0.25 && localP.y > 42 && radial < majorR + 4.5) {
          // Map arc around bottom (angle around PI/2) left-to-right and inner band Z top-to-bottom
          const u = (Math.PI * 0.5 - ringAngle) / 0.84 + 0.5;
          const v = 0.5 - localP.z / 32.0;
          if (u > 0.02 && u < 0.98 && v > 0.05 && v < 0.95) {
            engraveDepth = sampleMaskBilinear(engravingMask, u, v);
            if (engraveDepth > 0.02) {
              const du = 0.012;
              const dv = 0.03;
              const gx =
                sampleMaskBilinear(engravingMask, u + du, v) -
                sampleMaskBilinear(engravingMask, u - du, v);
              const gy =
                sampleMaskBilinear(engravingMask, u, v + dv) -
                sampleMaskBilinear(engravingMask, u, v - dv);
              // Carve crisp V-groove normal relief into camera-space normal map!
              n = normalize3(n.x + gx * 0.65, n.y - gy * 0.65, n.z);
            }
          }
        }

        // Reflection vector
        const ndv = Math.max(0.02, n.z);
        const rx = 2 * ndv * n.x;
        const ry = 2 * ndv * n.y;
        const rz = 2 * ndv * n.z - 1;

        const isProng = metalMat >= 0.8;
        const env = sampleStudioEnv(rx, ry, rz, !isProng);

        // 18K Yellow Gold physically calibrated chromaticity (matches PRECIOUS_METAL_SPECS.gold_18k!)
        // Prongs use slightly brighter champagne-platinum alloy tip highlight
        const baseR = isProng ? 0.95 : 0.93;
        const baseG = isProng ? 0.86 : 0.76;
        const baseB = isProng ? 0.68 : 0.44;

        // Conductor Fresnel + soft diffuse wrap
        const fresnel = Math.pow(1.0 - ndv, 3.2);
        const brushMod = 1.0 + brushFine * 0.09;

        // Ambient occlusion near diamond seat & inner band recesses
        const dDia = Math.hypot(
          localP.x - diamondCenterLocal.x,
          localP.y - diamondCenterLocal.y,
          localP.z - diamondCenterLocal.z,
        );
        const seatAo = smoothstep(diamondRadius * 0.62, diamondRadius * 1.15, dDia);
        const innerAo = radial < majorR ? 0.84 : 1.0;
        const ao = (0.62 + 0.38 * seatAo) * innerAo;

        // Engraved Au750 dark cavity shading + subtle bright bevel edge
        const engraveShade = 1.0 - engraveDepth * 0.58;

        // Sharp specular highlight for mirror-lapped 18K gold sheen
        const keyDir = normalize3(-0.36, -0.56, 0.74);
        const halfVec = normalize3(keyDir.x, keyDir.y, keyDir.z + 1.0);
        const spec = Math.pow(Math.max(0, dot3(n.x, n.y, n.z, halfVec.x, halfVec.y, halfVec.z)), 42.0);

        const cr = (baseR * env.x * brushMod + spec * (isProng ? 0.85 : 0.72) + fresnel * 0.16) * ao * engraveShade;
        const cg = (baseG * env.y * brushMod + spec * (isProng ? 0.82 : 0.63) + fresnel * 0.13) * ao * engraveShade;
        const cb = (baseB * env.z * brushMod + spec * (isProng ? 0.76 : 0.42) + fresnel * 0.08) * ao * engraveShade;

        aData[idx] = clamp(Math.round(cr * 255), 0, 255);
        aData[idx + 1] = clamp(Math.round(cg * 255), 0, 255);
        aData[idx + 2] = clamp(Math.round(cb * 255), 0, 255);
        aData[idx + 3] = 255;

        nData[idx] = clamp(Math.round((n.x * 0.5 + 0.5) * 255), 0, 255);
        nData[idx + 1] = clamp(Math.round((n.y * 0.5 + 0.5) * 255), 0, 255);
        nData[idx + 2] = clamp(Math.round((n.z * 0.5 + 0.5) * 255), 0, 255);
        nData[idx + 3] = 255;

        const normDepth = clamp((metalZ - zMin) / (zMax - zMin), 0.08, 1.0);
        const dByte = Math.round(normDepth * 255);
        dData[idx] = dByte;
        dData[idx + 1] = dByte;
        dData[idx + 2] = dByte;
        dData[idx + 3] = 255;

        mData[idx] = 255;
        mData[idx + 1] = 255;
        mData[idx + 2] = 255;
        mData[idx + 3] = 255;
      }
    }
  }

  aCtx.putImageData(albedoImg, 0, 0);
  nCtx.putImageData(normalImg, 0, 0);
  dCtx.putImageData(depthImg, 0, 0);
  mCtx.putImageData(alphaImg, 0, 0);

  // Add subtle pinpoint optical star glint on the top-left diamond bezel vertex
  const glintX = ringCx + diaCenterWorld.x - 16;
  const glintY = ringCy + diaCenterWorld.y - 14;
  aCtx.save();
  aCtx.globalCompositeOperation = 'lighter';
  const glintGrad = aCtx.createRadialGradient(glintX, glintY, 0.5, glintX, glintY, 18);
  glintGrad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
  glintGrad.addColorStop(0.28, 'rgba(232, 242, 255, 0.34)');
  glintGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  aCtx.fillStyle = glintGrad;
  aCtx.fillRect(glintX - 20, glintY - 20, 40, 40);
  aCtx.restore();

  cachedRingAssets = {
    width: size,
    height: size,
    ringDataUrl: albedoCanvas.toDataURL('image/png'),
    normalMapUrl: normalCanvas.toDataURL('image/png'),
    depthMapUrl: depthCanvas.toDataURL('image/png'),
    alphaMaskUrl: alphaCanvas.toDataURL('image/png'),
  };

  return cachedRingAssets;
}

/**
 * Generates (and memoizes) the full studio-grade procedural demo bundle:
 * velvet basalt backdrop + 18K gold solitaire diamond ring + 3D Normal/Depth/Alpha
 * maps + editable luxury editorial typography layers.
 */
export function generateProceduralDemoAssets(): ProceduralDemoBundle {
  if (cachedBundle) return cachedBundle;

  const backdropDataUrl = createProceduralBackdropDataUrl(1024, 1024);
  const ring = createProceduralRingAssets();

  const layers: LayerNode[] = [
    {
      id: 'layer_studio_bg',
      name: '黑曜石丝绒玄武岩影棚底图',
      type: 'raster',
      role: 'background',
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: 'normal',
      transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 },
      imageDataUrl: backdropDataUrl,
      naturalWidth: 1024,
      naturalHeight: 1024,
    },
    {
      id: 'layer_jewelry_subject',
      name: '星耀 18K 黄金四爪钻戒 · Au750',
      type: 'raster',
      role: 'jewelry_subject',
      visible: true,
      locked: false,
      opacity: 1,
      blendMode: 'normal',
      transform: { x: 256, y: 268, scaleX: 1, scaleY: 1, rotation: 0 },
      imageDataUrl: ring.ringDataUrl,
      originalImageDataUrl: ring.ringDataUrl,
      normalMapUrl: ring.normalMapUrl,
      depthMapUrl: ring.depthMapUrl,
      alphaMaskUrl: ring.alphaMaskUrl,
      realWidthMm: 14.5,
      naturalWidth: ring.width,
      naturalHeight: ring.height,
    },
    {
      id: 'layer_editorial_headline',
      name: '高奢主标题 · LUMINA',
      type: 'vector_text',
      role: 'text',
      visible: true,
      locked: false,
      opacity: 0.94,
      blendMode: 'normal',
      transform: { x: 288, y: 72, scaleX: 1, scaleY: 1, rotation: 0 },
      textData: {
        text: 'LUMINA ATELIER',
        fontFamily: 'Georgia, "Noto Serif SC", "Times New Roman", serif',
        fontSize: 44,
        fontWeight: 600,
        color: '#f4e3be',
        letterSpacing: 10,
        lineHeight: 1.2,
        align: 'center',
      },
    },
    {
      id: 'layer_editorial_subhead',
      name: '高奢副标 · AU750 SOLITAIRE',
      type: 'vector_text',
      role: 'text',
      visible: true,
      locked: false,
      opacity: 0.78,
      blendMode: 'normal',
      transform: { x: 318, y: 132, scaleX: 1, scaleY: 1, rotation: 0 },
      textData: {
        text: 'AU750 · 18K GOLD SOLITAIRE',
        fontFamily: '"Inter", "SF Pro Display", sans-serif',
        fontSize: 16,
        fontWeight: 500,
        color: '#c9b48a',
        letterSpacing: 6,
        lineHeight: 1.35,
        align: 'center',
      },
    },
  ];

  const doc: StudioDocument = {
    id: 'doc_lumina_procedural_demo',
    name: 'Lumina 高奢钻戒棚拍示例_01',
    width: 1024,
    height: 1024,
    layers,
    roiBox: null,
    stagingCandidates: [],
    activeCandidateId: null,
    splitWipeRatio: 0.5,
    splitWipeEnabled: false,
    loupeEnabled: false,
    relight: { ...DEFAULT_RELIGHT_CONFIG },
    triZone: { ...DEFAULT_TRIZONE_CONFIG },
    lastColorMetrics: null,
    caliper: null,
  };

  cachedBundle = {
    backdropDataUrl,
    ringDataUrl: ring.ringDataUrl,
    normalMapUrl: ring.normalMapUrl,
    depthMapUrl: ring.depthMapUrl,
    alphaMaskUrl: ring.alphaMaskUrl,
    layers,
    document: doc,
  };

  return cachedBundle;
}

/**
 * Returns a fresh clone of the procedural demo `StudioDocument` ready to mount
 * into `useStudioStore.getState().setDocument(...)`.
 */
export function createProceduralDemoDocument(): StudioDocument {
  const bundle = generateProceduralDemoAssets();
  return structuredClone(bundle.document);
}
