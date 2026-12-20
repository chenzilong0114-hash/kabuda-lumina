/**
 * Lumina Jewelry Studio — 2.5D GPU Virtual Studio Relight & Color Grade Filter
 *
 * PixiJS v8 (`Filter` + `GlProgram` + `UniformGroup`) custom GLSL shader implementing:
 *  1. 360° Virtual Jewelry Studio Reflection Dome:
 *       - White Overhead/Key Softbox tent with micro-facet specular roughness
 *       - Signature Black Absorber Card (negative fill edge carving for luxury metal)
 *       - Opposite Rim Strip (Fresnel contour separation highlight)
 *       - Studio Color Temperature bias
 *  2. Precious-Metal Chromaticity Lock (`hueLock`) via exact inline OKLab chroma lock
 *     (prevents warm ambient lights from yellowing 925 Silver / PT950 Platinum)
 *  3. Depth-Aware Bokeh (12-tap Vogel spiral disc gather with depth-bleed protection)
 *  4. Subtle Cross-Star Gemstone Glint on bright achromatic diamond specular peaks
 *  5. Real-time non-destructive Color Adjustments (exposure, contrast, highlights,
 *     shadows, saturation, temperature, tint, clarity)
 */

import {
  BufferImageSource,
  Filter,
  GlProgram,
  Matrix,
  Texture,
  UniformGroup,
} from 'pixi.js';
import type {
  FilterOptions,
  FilterSystem,
  RenderSurface,
  Sprite,
} from 'pixi.js';
import type { AdjustmentData, RelightConfig } from '../../types/document';
import {
  DEFAULT_ADJUSTMENT_DATA,
  DEFAULT_RELIGHT_CONFIG,
} from '../../types/document';

const RELIGHT_VERTEX_GLSL = `
in vec2 aPosition;
out vec2 vTextureCoord;
out vec2 vMapUv;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;
uniform mat3 uFilterMatrix;

vec4 filterVertexPosition(void) {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  return vec4(position, 0.0, 1.0);
}

vec2 filterTextureCoord(void) {
  return aPosition * (uOutputFrame.zw * uInputSize.zw);
}

void main(void) {
  gl_Position = filterVertexPosition();
  vec2 tc = filterTextureCoord();
  vTextureCoord = tc;
  vMapUv = (uFilterMatrix * vec3(tc, 1.0)).xy;
}
`;

const RELIGHT_FRAGMENT_GLSL = `
in vec2 vTextureCoord;
in vec2 vMapUv;

out vec4 finalColor;

uniform sampler2D uTexture;
uniform sampler2D uNormalTexture;
uniform sampler2D uDepthTexture;
uniform sampler2D uAlphaTexture;

uniform highp vec4 uInputSize;
uniform vec4 uInputClamp;

uniform mat2 uRotation;
uniform vec4 uLightParams;   // x: lightX, y: lightY, z: softbox, w: blackCard
uniform vec4 uSurfaceParams; // x: rim, y: sharpness, z: relightTemp, w: hueLock
uniform vec4 uLensParams;    // x: focusDepth, y: bokeh, z: glint, w: relightEnabled
uniform vec4 uMapFlags;      // x: hasNormal, y: hasDepth, z: hasAlpha, w: useSpriteMapUv
uniform vec4 uGradeA;        // x: exposure, y: contrast, z: highlights, w: shadows
uniform vec4 uGradeB;        // x: saturation, y: temperature, z: tint, w: clarity

float getLuma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec3 srgbToLinear(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(2.2));
}

vec3 linearToSrgb(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
}

// Exact OKLab forward transform for precious-metal chromaticity lock
vec3 linearSrgbToOklab(vec3 c) {
  float l = 0.4122214708 * c.r + 0.5363325363 * c.g + 0.0514459929 * c.b;
  float m = 0.2119034982 * c.r + 0.6806995451 * c.g + 0.1073969566 * c.b;
  float s = 0.0883024619 * c.r + 0.2817188376 * c.g + 0.6299787005 * c.b;

  float l_ = pow(max(l, 1e-6), 0.3333333333);
  float m_ = pow(max(m, 1e-6), 0.3333333333);
  float s_ = pow(max(s, 1e-6), 0.3333333333);

  return vec3(
    0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_
  );
}

vec3 oklabToLinearSrgb(vec3 lab) {
  float l_ = lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
  float m_ = lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
  float s_ = lab.x - 0.0894841775 * lab.y - 1.2914855480 * lab.z;

  float l = l_ * l_ * l_;
  float m = m_ * m_ * m_;
  float s = s_ * s_ * s_;

  return vec3(
    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  );
}

vec3 sampleStraight(vec2 uv) {
  vec4 t = texture(uTexture, clamp(uv, uInputClamp.xy, uInputClamp.zw));
  return t.rgb / max(t.a, 1e-4);
}

// Sobel fallback normal estimation when no explicit 3D normal map is attached
vec3 estimateSobelNormal(vec2 uv, vec2 texel) {
  float tl = getLuma(sampleStraight(uv + vec2(-texel.x, -texel.y)));
  float tc = getLuma(sampleStraight(uv + vec2(0.0,      -texel.y)));
  float tr = getLuma(sampleStraight(uv + vec2( texel.x, -texel.y)));
  float ml = getLuma(sampleStraight(uv + vec2(-texel.x,  0.0)));
  float mr = getLuma(sampleStraight(uv + vec2( texel.x,  0.0)));
  float bl = getLuma(sampleStraight(uv + vec2(-texel.x,  texel.y)));
  float bc = getLuma(sampleStraight(uv + vec2(0.0,       texel.y)));
  float br = getLuma(sampleStraight(uv + vec2( texel.x,  texel.y)));

  float gx = (tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl);
  float gy = (bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr);
  return normalize(vec3(-gx * 2.6, -gy * 2.6, 1.0));
}

float sampleDepth(vec2 mapUv) {
  if (uMapFlags.y > 0.5) {
    return texture(uDepthTexture, clamp(mapUv, vec2(0.001), vec2(0.999))).r;
  }
  vec2 centered = (mapUv - 0.5) * 2.0;
  return clamp(1.0 - length(centered) * 0.55, 0.1, 0.95);
}

// 12-tap Vogel spiral depth-aware bokeh with edge bleed guard
vec4 applyDepthBokeh(vec2 uv, vec2 mapUv, vec2 texel, vec4 centerSample) {
  float bokehStrength = uLensParams.y;
  if (uLensParams.w < 0.5 || bokehStrength < 0.006) {
    return centerSample;
  }

  float focusDepth = uLensParams.x;
  float centerDepth = sampleDepth(mapUv);
  float coc = abs(centerDepth - focusDepth) * bokehStrength * 11.5;
  if (coc < 0.35) {
    return centerSample;
  }

  vec4 accum = centerSample * 1.4;
  float weightSum = 1.4;

  // Constant 12-tap Vogel spiral offsets (WebGL1 & WebGL2 safe)
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float r = sqrt((fi + 0.5) / 12.0) * coc;
    float theta = fi * 2.39996323;
    vec2 offsetPx = vec2(cos(theta), sin(theta)) * r;
    vec2 sampleUv = clamp(uv + offsetPx * texel, uInputClamp.xy, uInputClamp.zw);
    vec2 sampleMapUv = mapUv + offsetPx * texel;

    vec4 s = texture(uTexture, sampleUv);
    float sDepth = sampleDepth(sampleMapUv);
    float sCoc = abs(sDepth - focusDepth) * bokehStrength * 11.5;

    // Prevent sharply focused foreground from bleeding blurred background halo
    float depthWeight = (sDepth > centerDepth + 0.08) ? smoothstep(0.0, 1.0, sCoc / max(coc, 0.01)) : 1.0;
    float w = max(0.05, depthWeight) * (0.25 + 0.75 * s.a);
    accum += s * w;
    weightSum += w;
  }

  return accum / max(weightSum, 1e-4);
}

// Subtle 4-ray + diagonal optical cross-star gemstone glint on diamond specular peaks
vec3 computeGemstoneGlint(vec2 uv, vec2 texel, float glintStrength) {
  if (uLensParams.w < 0.5 || glintStrength < 0.008) {
    return vec3(0.0);
  }

  vec3 glint = vec3(0.0);
  vec2 dirs[4];
  dirs[0] = vec2(1.0, 0.0);
  dirs[1] = vec2(0.0, 1.0);
  dirs[2] = vec2(0.7071, 0.7071);
  dirs[3] = vec2(0.7071, -0.7071);

  for (int d = 0; d < 4; d++) {
    float rayScale = (d < 2) ? 1.0 : 0.62;
    vec2 dir = dirs[d];
    for (int s = 1; s <= 4; s++) {
      float distPx = float(s) * 3.6;
      float falloff = exp(-float(s) * 0.68) * rayScale;

      vec2 uvPos = clamp(uv + dir * distPx * texel, uInputClamp.xy, uInputClamp.zw);
      vec2 uvNeg = clamp(uv - dir * distPx * texel, uInputClamp.xy, uInputClamp.zw);

      vec4 sp = texture(uTexture, uvPos);
      vec4 sn = texture(uTexture, uvNeg);

      vec3 cp = sp.rgb / max(sp.a, 1e-4);
      vec3 cn = sn.rgb / max(sn.a, 1e-4);

      float lp = getLuma(cp);
      float ln = getLuma(cn);
      float satP = max(cp.r, max(cp.g, cp.b)) - min(cp.r, min(cp.g, cp.b));
      float satN = max(cn.r, max(cn.g, cn.b)) - min(cn.r, min(cn.g, cn.b));

      // Isolate bright gemstone / polished specular peaks
      float peakP = smoothstep(0.78, 0.98, lp) * smoothstep(0.32, 0.06, satP) * sp.a;
      float peakN = smoothstep(0.78, 0.98, ln) * smoothstep(0.32, 0.06, satN) * sn.a;

      // Subtle diamond prismatic spectral shimmer along star arm
      vec3 dispTint = mix(
        vec3(0.95, 0.98, 1.06),
        vec3(1.05, 0.99, 0.92),
        float(s) * 0.22
      );
      glint += (peakP + peakN) * falloff * dispTint;
    }
  }

  return glint * glintStrength * 0.42;
}

// Real-time non-destructive color adjustments (exposure, contrast, WB, clarity, sat)
vec3 applyColorGrade(vec3 rgb, vec2 uv, vec2 texel) {
  float exposure = uGradeA.x;
  float contrast = uGradeA.y;
  float highlights = uGradeA.z;
  float shadows = uGradeA.w;
  float saturation = uGradeB.x;
  float temp = uGradeB.y;
  float tint = uGradeB.z;
  float clarity = uGradeB.w;

  // Exposure in EV stops
  if (abs(exposure) > 0.001) {
    rgb *= exp2(exposure);
  }

  // White balance temperature & tint
  if (abs(temp) > 0.001 || abs(tint) > 0.001) {
    vec3 wb = vec3(
      1.0 + temp * 0.18 + tint * 0.06,
      1.0 - tint * 0.12,
      1.0 - temp * 0.18 + tint * 0.06
    );
    rgb *= max(wb, vec3(0.25));
  }

  // Highlights & shadows luminance-masked recovery
  float lum = getLuma(rgb);
  if (abs(highlights) > 0.001) {
    float hiMask = smoothstep(0.45, 1.0, lum);
    rgb += vec3(highlights * 0.28 * hiMask);
  }
  if (abs(shadows) > 0.001) {
    float shMask = 1.0 - smoothstep(0.0, 0.55, lum);
    rgb += vec3(shadows * 0.28 * shMask);
  }

  // Contrast around perceptual mid-gray
  if (abs(contrast) > 0.001) {
    float cFactor = max(0.2, 1.0 + contrast * 0.65);
    rgb = (rgb - 0.5) * cFactor + 0.5;
  }

  // Local micro-contrast (clarity) via 4-tap unsharp mask
  if (abs(clarity) > 0.001) {
    vec3 blur4 = 0.25 * (
      sampleStraight(uv + vec2( texel.x * 2.0,  0.0)) +
      sampleStraight(uv + vec2(-texel.x * 2.0,  0.0)) +
      sampleStraight(uv + vec2( 0.0,  texel.y * 2.0)) +
      sampleStraight(uv + vec2( 0.0, -texel.y * 2.0))
    );
    rgb += (rgb - blur4) * clarity * 0.55;
  }

  // Saturation
  if (abs(saturation) > 0.001) {
    float g = getLuma(rgb);
    rgb = mix(vec3(g), rgb, max(0.0, 1.0 + saturation));
  }

  return clamp(rgb, 0.0, 1.0);
}

void main(void) {
  vec2 texel = uInputSize.zw;
  vec2 mapUv = (uMapFlags.w > 0.5) ? vMapUv : vTextureCoord;

  vec4 rawTex = texture(uTexture, vTextureCoord);
  vec4 bokehTex = applyDepthBokeh(vTextureCoord, mapUv, texel, rawTex);

  float alpha = bokehTex.a;
  vec3 baseRgb = bokehTex.rgb / max(alpha, 1e-4);
  vec3 outRgb = baseRgb;

  // 2.5D Virtual Jewelry Studio Relight Dome
  if (uLensParams.w > 0.5 && alpha > 0.004) {
    vec3 N;
    if (uMapFlags.x > 0.5) {
      vec3 nTex = texture(uNormalTexture, clamp(mapUv, vec2(0.001), vec2(0.999))).rgb;
      N = normalize(nTex * 2.0 - 1.0);
    } else {
      N = estimateSobelNormal(vTextureCoord, texel);
    }

    // Rotate XY normal by layer world rotation so studio dome stays world-anchored
    N.xy = uRotation * N.xy;
    N = normalize(N);

    float lightX = uLightParams.x;
    float lightY = uLightParams.y;
    float softbox = uLightParams.z;
    float blackCard = uLightParams.w;
    float rimStrength = uSurfaceParams.x;
    float sharpness = uSurfaceParams.y;
    float relightTemp = uSurfaceParams.z;
    float hueLock = uSurfaceParams.w;

    vec3 V = vec3(0.0, 0.0, 1.0);
    vec3 L = normalize(vec3(lightX * 1.48, lightY * 1.48, 0.78));
    vec3 H = normalize(L + V);
    vec3 R = reflect(-V, N);

    float ndl = max(dot(N, L), 0.0);
    float ndh = max(dot(N, H), 0.0);
    float ndv = clamp(N.z, 0.02, 1.0);

    // 1) White Overhead/Key Softbox tent + GGX-like specular lobe
    float softTent = smoothstep(0.35, 0.92, max(dot(R, L), 0.0));
    float specExp = mix(10.0, 108.0, sharpness);
    float specPeak = pow(ndh, specExp) * (0.42 + sharpness * 0.78);
    float keyEnergy = (0.34 + ndl * 0.74 + softTent * 0.42) * (0.45 + softbox * 0.75);

    // 2) Signature Black Absorber Card (negative fill carving crisp luxury edges)
    vec3 blackDir = normalize(vec3(-lightX * 0.85 - 0.34, -lightY * 0.62 + 0.44, 0.45));
    float blackBand = smoothstep(0.28, 0.88, max(dot(R, blackDir), 0.0));
    float blackAtten = 1.0 - blackBand * blackCard * 0.64;

    // 3) Opposite Rim Strip (Fresnel edge highlight)
    vec3 rimDir = normalize(vec3(-lightX * 1.1, -lightY * 1.1, 0.28));
    float fresnel = pow(1.0 - ndv, 2.65);
    float rimBias = 0.38 + 0.62 * max(dot(N, rimDir), 0.0);
    float rimGlow = fresnel * rimBias * rimStrength * 0.92;

    // 4) Studio color temperature tint (cool platinum <-> warm champagne gold)
    vec3 coolTint = vec3(0.84, 0.95, 1.15);
    vec3 warmTint = vec3(1.16, 1.01, 0.82);
    vec3 lightTint = mix(coolTint, warmTint, clamp(relightTemp * 0.5 + 0.5, 0.0, 1.0));

    // Metallic reflectance preserves metal color in specular while keeping gem highlights crisp
    float origLuma = getLuma(baseRgb);
    float origSat = max(baseRgb.r, max(baseRgb.g, baseRgb.b)) - min(baseRgb.r, min(baseRgb.g, baseRgb.b));
    vec3 specTint = mix(vec3(1.0), baseRgb / max(origLuma, 0.15), clamp(origSat * 1.4, 0.0, 0.65));

    vec3 litRgb = baseRgb * keyEnergy * blackAtten * lightTint
      + specTint * specPeak * (0.45 + softbox * 0.85) * blackAtten * lightTint
      + mix(vec3(1.0), lightTint, 0.45) * rimGlow;

    // Sharpness micro-facet contrast boost
    if (sharpness > 0.02) {
      vec3 avgN = 0.25 * (
        sampleStraight(vTextureCoord + vec2( texel.x,  0.0)) +
        sampleStraight(vTextureCoord + vec2(-texel.x,  0.0)) +
        sampleStraight(vTextureCoord + vec2( 0.0,  texel.y)) +
        sampleStraight(vTextureCoord + vec2( 0.0, -texel.y))
      );
      litRgb += (baseRgb - avgN) * (sharpness * 0.48);
    }

    litRgb = clamp(litRgb, 0.0, 1.0);

    // 5) Precious-Metal Chromaticity Lock (OKLab a*, b* lock prevents silver yellowing)
    if (hueLock > 0.5) {
      vec3 origLab = linearSrgbToOklab(srgbToLinear(baseRgb));
      vec3 litLab = linearSrgbToOklab(srgbToLinear(litRgb));

      // Keep crisp white specular highlights untinted while locking metal midtone chroma
      float highlightRelease = smoothstep(0.96, 0.72, litLab.x);
      float lockWeight = 0.88 * highlightRelease;

      // Scale original chroma gracefully in deep shadows to prevent dark oversaturation
      float lumaRatio = clamp(litLab.x / max(origLab.x, 0.08), 0.35, 1.25);
      vec2 lockedAb = mix(litLab.yz, origLab.yz * lumaRatio, lockWeight);

      vec3 lockedLinear = oklabToLinearSrgb(vec3(litLab.x, lockedAb.x, lockedAb.y));
      litRgb = clamp(linearToSrgb(lockedLinear), 0.0, 1.0);
    }

    // Optional Zone A alpha mask modulation
    float maskWeight = 1.0;
    if (uMapFlags.z > 0.5) {
      maskWeight = texture(uAlphaTexture, clamp(mapUv, vec2(0.001), vec2(0.999))).r;
    }

    outRgb = mix(baseRgb, litRgb, maskWeight);
  }

  // Real-time color grade adjustments
  if (alpha > 0.004) {
    outRgb = applyColorGrade(outRgb, vTextureCoord, texel);
  }

  // Cross-star gemstone optical glint (additive bloom can softly extend past silhouette)
  vec3 starGlint = computeGemstoneGlint(vTextureCoord, texel, uLensParams.z);
  float glintLuma = getLuma(starGlint);
  float outAlpha = clamp(max(alpha, glintLuma * 0.85), 0.0, 1.0);
  vec3 finalStraight = clamp(outRgb * step(0.004, alpha) + starGlint, 0.0, 1.0);

  // Premultiplied alpha output for PixiJS v8 compositor
  finalColor = vec4(finalStraight * outAlpha, outAlpha);
}
`;

export interface JewelryRelightFilterOptions extends FilterOptions {
  targetSprite?: Sprite | null;
  normalTexture?: Texture | null;
  depthTexture?: Texture | null;
  alphaTexture?: Texture | null;
  relight?: Partial<RelightConfig>;
  adjustments?: Partial<AdjustmentData> | null;
}

export function hasActiveAdjustments(adj?: AdjustmentData | null): boolean {
  if (!adj) return false;
  return (
    Math.abs(adj.exposure) > 0.001 ||
    Math.abs(adj.contrast) > 0.001 ||
    Math.abs(adj.highlights) > 0.001 ||
    Math.abs(adj.shadows) > 0.001 ||
    Math.abs(adj.saturation) > 0.001 ||
    Math.abs(adj.temperature) > 0.001 ||
    Math.abs(adj.tint) > 0.001 ||
    Math.abs(adj.clarity) > 0.001
  );
}

function createSolidFallbackTexture(r: number, g: number, b: number, a: number): Texture {
  const source = new BufferImageSource({
    resource: new Uint8Array([r, g, b, a]),
    width: 1,
    height: 1,
    format: 'rgba8unorm',
    alphaMode: 'no-premultiply-alpha',
  });
  return new Texture({ source });
}

interface RelightUniforms {
  uFilterMatrix: Matrix;
  uRotation: Float32Array;
  uLightParams: Float32Array;
  uSurfaceParams: Float32Array;
  uLensParams: Float32Array;
  uMapFlags: Float32Array;
  uGradeA: Float32Array;
  uGradeB: Float32Array;
}

export class JewelryRelightFilter extends Filter {
  private _targetSprite: Sprite | null = null;
  private readonly _fallbackNormal: Texture;
  private readonly _fallbackDepth: Texture;
  private readonly _fallbackAlpha: Texture;
  private readonly _relightUniforms: RelightUniforms;
  private _hasNormalMap = false;
  private _hasDepthMap = false;
  private _hasAlphaMap = false;
  private _isDisposed = false;

  constructor(options: JewelryRelightFilterOptions = {}) {
    const {
      targetSprite = null,
      normalTexture = null,
      depthTexture = null,
      alphaTexture = null,
      relight,
      adjustments,
      padding = 14,
      resolution = 'inherit',
      antialias = 'inherit',
      ...rest
    } = options;

    const fallbackNormal = createSolidFallbackTexture(128, 128, 255, 255);
    const fallbackDepth = createSolidFallbackTexture(128, 128, 128, 255);
    const fallbackAlpha = createSolidFallbackTexture(255, 255, 255, 255);

    const filterUniforms = new UniformGroup({
      uFilterMatrix: { value: new Matrix(), type: 'mat3x3<f32>' },
      uRotation: { value: new Float32Array([1, 0, 0, 1]), type: 'mat2x2<f32>' },
      uLightParams: { value: new Float32Array([0, -0.45, 0.78, 0.32]), type: 'vec4<f32>' },
      uSurfaceParams: { value: new Float32Array([0.45, 0.55, 0.05, 1.0]), type: 'vec4<f32>' },
      uLensParams: { value: new Float32Array([0.5, 0.12, 0.35, 1.0]), type: 'vec4<f32>' },
      uMapFlags: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' },
      uGradeA: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' },
      uGradeB: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' },
    });

    const glProgram = GlProgram.from({
      vertex: RELIGHT_VERTEX_GLSL,
      fragment: RELIGHT_FRAGMENT_GLSL,
      name: 'lumina-jewelry-relight-filter',
      preferredFragmentPrecision: 'highp',
    });

    const normalSrc = (normalTexture ?? fallbackNormal).source;
    const depthSrc = (depthTexture ?? fallbackDepth).source;
    const alphaSrc = (alphaTexture ?? fallbackAlpha).source;

    super({
      ...rest,
      padding,
      resolution,
      antialias,
      glProgram,
      resources: {
        filterUniforms,
        uNormalTexture: normalSrc,
        uDepthTexture: depthSrc,
        uAlphaTexture: alphaSrc,
      },
    });

    this._fallbackNormal = fallbackNormal;
    this._fallbackDepth = fallbackDepth;
    this._fallbackAlpha = fallbackAlpha;
    this._relightUniforms = filterUniforms.uniforms as unknown as RelightUniforms;
    this._targetSprite = targetSprite;

    this.setMaps({ normalTexture, depthTexture, alphaTexture });
    this.updateRelight({ ...DEFAULT_RELIGHT_CONFIG, ...relight });
    this.updateAdjustments(adjustments ? { ...DEFAULT_ADJUSTMENT_DATA, ...adjustments } : null);
  }

  private get _uniforms(): RelightUniforms {
    return this._relightUniforms;
  }

  public setTargetSprite(sprite: Sprite | null): void {
    this._targetSprite = sprite;
  }

  public setMaps(maps: {
    normalTexture?: Texture | null;
    depthTexture?: Texture | null;
    alphaTexture?: Texture | null;
  }): void {
    if (this._isDisposed) return;

    if (maps.normalTexture !== undefined) {
      this._hasNormalMap = Boolean(maps.normalTexture);
      this.resources.uNormalTexture = (maps.normalTexture ?? this._fallbackNormal).source;
    }
    if (maps.depthTexture !== undefined) {
      this._hasDepthMap = Boolean(maps.depthTexture);
      this.resources.uDepthTexture = (maps.depthTexture ?? this._fallbackDepth).source;
    }
    if (maps.alphaTexture !== undefined) {
      this._hasAlphaMap = Boolean(maps.alphaTexture);
      this.resources.uAlphaTexture = (maps.alphaTexture ?? this._fallbackAlpha).source;
    }

    const flags = this._uniforms.uMapFlags;
    flags[0] = this._hasNormalMap ? 1 : 0;
    flags[1] = this._hasDepthMap ? 1 : 0;
    flags[2] = this._hasAlphaMap ? 1 : 0;
  }

  public updateRelight(config: RelightConfig): void {
    if (this._isDisposed) return;
    const u = this._uniforms;

    u.uLightParams[0] = config.lightX;
    u.uLightParams[1] = config.lightY;
    u.uLightParams[2] = config.softbox;
    u.uLightParams[3] = config.blackCard;

    u.uSurfaceParams[0] = config.rim;
    u.uSurfaceParams[1] = config.sharpness;
    u.uSurfaceParams[2] = config.temperature;
    u.uSurfaceParams[3] = config.hueLock ? 1 : 0;

    u.uLensParams[0] = config.focusDepth;
    u.uLensParams[1] = config.bokeh;
    u.uLensParams[2] = config.glint;
    u.uLensParams[3] = config.enabled ? 1 : 0;
  }

  public updateAdjustments(adj?: AdjustmentData | null): void {
    if (this._isDisposed) return;
    const u = this._uniforms;
    const data = adj ?? DEFAULT_ADJUSTMENT_DATA;

    u.uGradeA[0] = data.exposure;
    u.uGradeA[1] = data.contrast;
    u.uGradeA[2] = data.highlights;
    u.uGradeA[3] = data.shadows;

    u.uGradeB[0] = data.saturation;
    u.uGradeB[1] = data.temperature;
    u.uGradeB[2] = data.tint;
    u.uGradeB[3] = data.clarity;
  }

  public override apply(
    filterManager: FilterSystem,
    input: Texture,
    output: RenderSurface,
    clearMode: boolean,
  ): void {
    const u = this._uniforms;
    const sprite = this._targetSprite;

    if (sprite && !sprite.destroyed && sprite.texture && sprite.texture.orig.width > 0) {
      filterManager.calculateSpriteMatrix(u.uFilterMatrix, sprite);
      const wt = sprite.worldTransform;
      const lenX = Math.hypot(wt.a, wt.b);
      const lenY = Math.hypot(wt.c, wt.d);
      if (lenX > 1e-5 && lenY > 1e-5) {
        u.uRotation[0] = wt.a / lenX;
        u.uRotation[1] = wt.b / lenX;
        u.uRotation[2] = wt.c / lenY;
        u.uRotation[3] = wt.d / lenY;
      } else {
        u.uRotation[0] = 1;
        u.uRotation[1] = 0;
        u.uRotation[2] = 0;
        u.uRotation[3] = 1;
      }
      u.uMapFlags[3] = 1;
    } else {
      u.uFilterMatrix.identity();
      u.uRotation[0] = 1;
      u.uRotation[1] = 0;
      u.uRotation[2] = 0;
      u.uRotation[3] = 1;
      u.uMapFlags[3] = 0;
    }

    filterManager.applyFilter(this, input, output, clearMode);
  }

  public override destroy(): void {
    if (this._isDisposed) return;
    this._isDisposed = true;
    this._targetSprite = null;
    this._fallbackNormal.destroy(true);
    this._fallbackDepth.destroy(true);
    this._fallbackAlpha.destroy(true);
    super.destroy();
  }
}

export function createJewelryRelightFilter(
  options?: JewelryRelightFilterOptions,
): JewelryRelightFilter {
  return new JewelryRelightFilter(options);
}
