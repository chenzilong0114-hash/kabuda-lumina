/**
 * Kabuda Lumina — Unified 3D Director Stage (Camera Orbit + Camera Gear Optics + Studio Relighting)
 *
 * Pure TypeScript math & optical prompt compiler shared by frontend Three.js 3D viewport and backend BFF / MCP.
 */

export type Director3DMode = 'lighting' | 'camera' | 'both';
export type Director3DLens = 'wide24' | 'street35' | 'standard50' | 'portrait85' | 'macro105';
export type Director3DAperture = 'f1.4' | 'f2.0' | 'f2.8' | 'f5.6' | 'f11';
export type Director3DCameraBody =
  | 'hasselblad_x2d'
  | 'phaseone_iq4'
  | 'leica_sl3'
  | 'sony_a7rv'
  | 'arri_alexa35'
  | 'fuji_gfx100';
export type Director3DFilmProfile =
  | 'studio_true'
  | 'kodak_portra'
  | 'fuji_classic'
  | 'leica_editorial'
  | 'cinema_clean';
export type Director3DViewMode = 'orbit' | 'camera';

export interface Director3DLightingState {
  azimuth: number; // -180 .. 180 deg (0 = front camera side, -90 = left, +90 = right, -180/180 = rear)
  elevation: number; // -90 .. 90 deg (+90 = top overhead, -90 = bottom)
  brightness: number; // 0 .. 100
  lightColor: string; // #rrggbb
  rimLight: boolean;
  rimAzimuth: number; // -180 .. 180
  rimElevation: number; // -90 .. 90
  rimBrightness: number; // 0 .. 100
  rimColor: string; // #rrggbb
  presetId: string;
}

export interface Director3DGearState {
  cameraBody: Director3DCameraBody;
  aperture: Director3DAperture;
  filmProfile: Director3DFilmProfile;
}

export interface Director3DCameraState {
  azimuth: number; // -180 .. 180 deg
  elevation: number; // -80 .. 80 deg
  distance: number; // 2.0 .. 10.0 (4.8 = reference distance)
  lens: Director3DLens;
  viewMode: Director3DViewMode;
}

export interface Director3DSettings {
  mode: Director3DMode;
  lighting: Director3DLightingState;
  camera: Director3DCameraState;
  gear: Director3DGearState;
  smartDesc: string;
  model: string;
  resolution: '1K' | '2K' | '4K' | '8K';
}

export interface Director3DLightingPreset {
  id: string;
  label: string;
  tag: string;
  swatch: string;
  prompt: string;
  settings: Partial<Director3DLightingState>;
}

export interface Director3DCameraPreset {
  id: string;
  label: string;
  azimuth: number;
  elevation: number;
  distance?: number;
}

export const DIRECTOR_3D_CAMERA_BODIES: Record<
  Director3DCameraBody,
  { labelZh: string; shortZh: string; sensorZh: string; promptEn: string }
> = {
  hasselblad_x2d: {
    labelZh: '哈苏 X2D 100C',
    shortZh: '哈苏中画幅',
    sensorZh: '中画幅 1亿像素 · 商业棚拍首选',
    promptEn:
      'Shot on Hasselblad X2D 100C medium-format digital camera (16-bit color depth, effortless tonal roll-off, authentic commercial studio micro-texture)',
  },
  phaseone_iq4: {
    labelZh: '飞思 IQ4 150MP',
    shortZh: '飞思静物',
    sensorZh: '顶级静物与珠宝微距解析',
    promptEn:
      'Shot on Phase One XF IQ4 150MP medium-format studio system (razor-sharp fine-art resolution, crisp specular rendering on metal, lacquer, glass, and weave)',
  },
  leica_sl3: {
    labelZh: '徕卡 SL3',
    shortZh: '徕卡德味',
    sensorZh: '高定杂志 · 立体反差质感',
    promptEn:
      'Shot on Leica SL3 with APO-Summicron optics (sculpted micro-contrast, rich dimensional shadow separation, refined luxury fashion editorial rendering)',
  },
  sony_a7rv: {
    labelZh: '索尼 A7R V',
    shortZh: '索尼高解析',
    sensorZh: '现代电商 · 干净通透锐利',
    promptEn:
      'Shot on Sony A7R V with G Master prime lens (ultra-clean modern commercial clarity, crisp edge-to-edge sharpness, neutral true-to-life white balance)',
  },
  arri_alexa35: {
    labelZh: 'ARRI Alexa 35',
    shortZh: 'ARRI 电影机',
    sensorZh: '电影宽容度 · 故事感氛围大片',
    promptEn:
      'Shot on ARRI Alexa 35 cinema camera with Master Prime cinema glass (17-stop cinematic highlight roll-off, organic subtle filmic texture, theatrical depth)',
  },
  fuji_gfx100: {
    labelZh: '富士 GFX100 II',
    shortZh: '富士中画幅',
    sensorZh: '通透空气感 · 小红书高赞美学',
    promptEn:
      'Shot on Fujifilm GFX100 II medium-format camera (airy luminous skin and material tones, delicate creamy transitions, soft refined lifestyle elegance)',
  },
};

export const DIRECTOR_3D_FOCAL_LENGTHS: Record<
  Director3DLens,
  { mm: number; labelZh: string; shortZh: string; promptEn: string }
> = {
  wide24: {
    mm: 24,
    labelZh: '24mm 广角',
    shortZh: '24mm',
    promptEn: '24mm wide-angle prime lens with expansive architectural spatial depth and zero fisheye distortion',
  },
  street35: {
    mm: 35,
    labelZh: '35mm 人文',
    shortZh: '35mm',
    promptEn: '35mm editorial lifestyle prime lens with natural immersive perspective and balanced scene context',
  },
  standard50: {
    mm: 50,
    labelZh: '50mm 标准',
    shortZh: '50mm',
    promptEn: '50mm standard prime lens with faithful distortion-free natural human-eye geometry',
  },
  portrait85: {
    mm: 85,
    labelZh: '85mm 人像',
    shortZh: '85mm',
    promptEn: '85mm portrait telephoto prime lens with flattering optical compression and creamy subject separation',
  },
  macro105: {
    mm: 105,
    labelZh: '105mm 微距',
    shortZh: '105mm',
    promptEn: '105mm commercial macro lens revealing tactile craftsmanship, fine grain, and crisp micro-surface relief',
  },
};

export const DIRECTOR_3D_APERTURES: Record<
  Director3DAperture,
  { labelZh: string; descZh: string; promptEn: string }
> = {
  'f1.4': {
    labelZh: 'f/1.4',
    descZh: '奶油虚化',
    promptEn: 'wide-open f/1.4 aperture with ultra-shallow depth of field and silky creamy optical bokeh',
  },
  'f2.0': {
    labelZh: 'f/2.0',
    descZh: '柔和浅景深',
    promptEn: 'f/2.0 aperture with smooth background separation and gentle focus falloff',
  },
  'f2.8': {
    labelZh: 'f/2.8',
    descZh: '商业标准',
    promptEn: 'f/2.8 commercial studio aperture keeping the full product crisp while softly melting background distractions',
  },
  'f5.6': {
    labelZh: 'f/5.6',
    descZh: '全身清晰',
    promptEn: 'f/5.6 deep-focus studio aperture ensuring sharp edge-to-edge subject and prop detail',
  },
  f11: {
    labelZh: 'f/11',
    descZh: '全景锐利',
    promptEn: 'f/11 architectural studio aperture with crisp front-to-back clarity across product and set',
  },
};

export const DIRECTOR_3D_FILM_PROFILES: Record<
  Director3DFilmProfile,
  { labelZh: string; promptEn: string }
> = {
  studio_true: {
    labelZh: '商业原色',
    promptEn: 'Hasselblad Natural Color Solution (HNCS) accurate true-to-life commercial color fidelity with zero color cast',
  },
  kodak_portra: {
    labelZh: '柯达 Portra',
    promptEn: 'Kodak Portra 400 medium-format film color science with warm organic skin tones, gentle pastel highlights, and fine analogue grain',
  },
  fuji_classic: {
    labelZh: '富士胶片',
    promptEn: 'Fujifilm Classic Negative tonal aesthetic with rich dimensional shadows, nostalgic delicate greens, and clean editorial highlights',
  },
  leica_editorial: {
    labelZh: '高奢杂志',
    promptEn: 'luxury fashion magazine editorial color grading with restrained saturation, deep velvet blacks, and sculpted specular luster',
  },
  cinema_clean: {
    labelZh: '清冷科技',
    promptEn: 'crisp modern industrial-design color science with clean neutral whites, subtle cool architectural shadows, and high micro-clarity',
  },
};

export const DIRECTOR_3D_LIGHTING_DIRECTIONS = [
  { label: '前光', azimuth: 0, elevation: 15 },
  { label: '左光', azimuth: -90, elevation: 20 },
  { label: '右光', azimuth: 90, elevation: 20 },
  { label: '背光', azimuth: -180, elevation: 20 },
  { label: '顶光', azimuth: 0, elevation: 85 },
  { label: '底光', azimuth: 0, elevation: -75 },
] as const;

export const DIRECTOR_3D_LIGHTING_PRESETS: Director3DLightingPreset[] = [
  {
    id: 'travertine_morning',
    label: '洞石晨光',
    tag: '电商爆款',
    swatch: '#ffe8c2',
    prompt:
      'sculpted warm morning window key light at a gentle 40-degree raking angle, tactile stone and material micro-relief, soft grounded contact shadow and airy high-taste commercial atmosphere',
    settings: {
      azimuth: -42,
      elevation: 32,
      brightness: 72,
      lightColor: '#fff1d6',
      rimLight: true,
      rimAzimuth: 145,
      rimElevation: 22,
      rimBrightness: 38,
      rimColor: '#e2efff',
    },
  },
  {
    id: 'luxury_black_gold',
    label: '高奢黑金',
    tag: '饰品大片',
    swatch: '#f2c777',
    prompt:
      'EXTREME DRAMATIC LOW-KEY LUXURY STUDIO CHIAROSCURO: completely darken the ambient room and background into deep moody charcoal-obsidian shadow, carving only the lit side of the subject with a sculpted warm champagne-gold key beam and a crisp luminous golden rim-light edge',
    settings: {
      azimuth: -55,
      elevation: 40,
      brightness: 30,
      lightColor: '#ffd27d',
      rimLight: true,
      rimAzimuth: 135,
      rimElevation: 28,
      rimBrightness: 82,
      rimColor: '#ffeaad',
    },
  },
  {
    id: 'film',
    label: '柔曝胶片',
    tag: '氛围',
    swatch: '#fff3dd',
    prompt:
      'airy high-key exposure with gently faded highlights, broad soft illumination and a subtle analogue-film finish',
    settings: { azimuth: 0, elevation: 25, brightness: 85, lightColor: '#fff3dd', rimLight: false },
  },
  {
    id: 'blue',
    label: '冰蓝背光',
    tag: '科技感',
    swatch: '#72a7ff',
    prompt:
      'a cool cobalt-blue backlight separating the silhouette from the scene, restrained frontal fill and a luminous atmospheric edge',
    settings: {
      azimuth: 0,
      elevation: 20,
      brightness: 28,
      lightColor: '#ffffff',
      rimLight: true,
      rimAzimuth: -180,
      rimElevation: 20,
      rimBrightness: 74,
      rimColor: '#72a7ff',
    },
  },
  {
    id: 'portrait',
    label: '经典肖像',
    tag: '人像',
    swatch: '#f8fafc',
    prompt:
      'a sculpted portrait Rembrandt key light from the upper side, a small luminous highlight on the shadowed side and rich painterly tonal depth',
    settings: { azimuth: -45, elevation: 35, brightness: 54, lightColor: '#ffffff', rimLight: false },
  },
  {
    id: 'golden',
    label: '金色柔光',
    tag: '暖阳',
    swatch: '#ffd28a',
    prompt:
      'gentle late-afternoon golden sunlight, smooth luminous highlights and delicate warm reflections with natural shadow detail',
    settings: { azimuth: -45, elevation: 15, brightness: 68, lightColor: '#ffd28a', rimLight: false },
  },
  {
    id: 'sunset',
    label: '暮色暖调',
    tag: '情绪',
    swatch: '#ffad69',
    prompt:
      'low amber sunset illumination, elongated soft shadows and warm nostalgic color with a dreamy dusk atmosphere',
    settings: {
      azimuth: -120,
      elevation: 10,
      brightness: 65,
      lightColor: '#ffad69',
      rimLight: true,
      rimAzimuth: 150,
      rimElevation: 10,
      rimBrightness: 52,
      rimColor: '#ffc078',
    },
  },
  {
    id: 'neon',
    label: '霓虹夜色',
    tag: '潮酷',
    swatch: '#52e5ec',
    prompt:
      'contrasting cyan and magenta light spilling across existing surfaces, vivid nocturnal color separation and a futuristic urban mood',
    settings: {
      azimuth: 90,
      elevation: 10,
      brightness: 55,
      lightColor: '#52e5ec',
      rimLight: true,
      rimAzimuth: -135,
      rimElevation: 15,
      rimBrightness: 68,
      rimColor: '#ff67ca',
    },
  },
  {
    id: 'noir',
    label: '暗影悬疑',
    tag: '低 key',
    swatch: '#475569',
    prompt:
      'restrained low-key illumination, dense shadow areas and selective crisp highlights for a tense editorial cinematic mood',
    settings: { azimuth: -90, elevation: 30, brightness: 18, lightColor: '#ffffff', rimLight: false },
  },
  {
    id: 'steel',
    label: '冷灰银幕',
    tag: '极简',
    swatch: '#b7c9db',
    prompt:
      'muted steel-blue and slate-grey commercial studio lighting, controlled saturation, crisp tonal separation and subtle cool shadows',
    settings: { azimuth: 45, elevation: 25, brightness: 44, lightColor: '#b7c9db', rimLight: false },
  },
];

export const DIRECTOR_3D_CAMERA_PRESETS: Director3DCameraPreset[] = [
  { id: 'front', label: '正面', azimuth: 0, elevation: 0 },
  { id: 'leftFront', label: '左前 45°', azimuth: -45, elevation: 8 },
  { id: 'rightFront', label: '右前 45°', azimuth: 45, elevation: 8 },
  { id: 'left', label: '左侧 90°', azimuth: -90, elevation: 0 },
  { id: 'right', label: '右侧 90°', azimuth: 90, elevation: 0 },
  { id: 'leftBack', label: '左后', azimuth: -135, elevation: 10 },
  { id: 'rightBack', label: '右后', azimuth: 135, elevation: 10 },
  { id: 'back', label: '背面', azimuth: -180, elevation: 0 },
  { id: 'high', label: '高机位俯拍', azimuth: 0, elevation: 55 },
  { id: 'low', label: '低机位仰拍', azimuth: 0, elevation: -45 },
];

export function createDefaultDirector3DSettings(): Director3DSettings {
  return {
    mode: 'lighting',
    lighting: {
      azimuth: -42,
      elevation: 32,
      brightness: 70,
      lightColor: '#fff2dc',
      rimLight: true,
      rimAzimuth: 145,
      rimElevation: 22,
      rimBrightness: 45,
      rimColor: '#9ec5ff',
      presetId: '',
    },
    camera: {
      azimuth: 0,
      elevation: 0,
      distance: 4.8,
      lens: 'standard50',
      viewMode: 'orbit',
    },
    gear: {
      cameraBody: 'hasselblad_x2d',
      aperture: 'f2.8',
      filmProfile: 'studio_true',
    },
    smartDesc: '',
    model: 'banana-3',
    resolution: '2K',
  };
}

export function normalizeLens(raw?: string): Director3DLens {
  if (raw === 'wide' || raw === 'wide24') return 'wide24';
  if (raw === 'street35') return 'street35';
  if (raw === 'telephoto' || raw === 'portrait85') return 'portrait85';
  if (raw === 'macro105') return 'macro105';
  return 'standard50';
}

export function wrapAzimuth(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((((value + 180) % 360) + 360) % 360 - 180);
}

export function clampElevation(value: number, limit = 90): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.max(-limit, Math.min(limit, value)));
}

export function clampDistance(value: number): number {
  if (!Number.isFinite(value)) return 4.8;
  return Math.round(Math.max(2, Math.min(10, value)) * 10) / 10;
}

export function getShotLabelZh(distance: number): string {
  if (distance <= 3.3) return '特写近景';
  if (distance >= 6.8) return '大气远景';
  return '商业中景';
}

export function getSphericalUnitPosition(azimuthDeg: number, elevationDeg: number): {
  x: number;
  y: number;
  z: number;
} {
  const h = (wrapAzimuth(azimuthDeg) * Math.PI) / 180;
  const v = (clampElevation(elevationDeg, 90) * Math.PI) / 180;
  return {
    x: Math.cos(v) * Math.sin(h),
    y: Math.sin(v),
    z: Math.cos(v) * Math.cos(h),
  };
}

export function getCameraCartesianPosition(
  cam: Pick<Director3DCameraState, 'azimuth' | 'elevation' | 'distance'>,
): { x: number; y: number; z: number } {
  const d = clampDistance(cam.distance);
  const u = getSphericalUnitPosition(cam.azimuth, clampElevation(cam.elevation, 80));
  return {
    x: d * u.x,
    y: d * u.y,
    z: d * u.z,
  };
}

function describeLightVector(azimuth: number, elevation: number, source: 'key' | 'rim'): string {
  const az = wrapAzimuth(azimuth);
  const el = clampElevation(elevation, 90);
  const pos = getSphericalUnitPosition(az, el);
  const side = az < 0 ? 'LEFT' : 'RIGHT';
  const rear = Math.abs(az) > 90;
  const horizontal =
    az === 0
      ? 'on the reference-camera side of the subject'
      : Math.abs(az) === 180
        ? 'directly behind the subject, opposite the reference camera'
        : Math.abs(az) === 90
          ? `directly to reference-image ${side} of the subject`
          : `${rear ? 'behind the subject' : 'on the reference-camera side'}, toward reference-image ${side}`;
  const vertical =
    el === 0
      ? 'at subject-center height'
      : `${Math.abs(el)} degrees ${el > 0 ? 'above' : 'below'} the horizontal plane through subject center`;
  const placement =
    Math.abs(el) >= 85
      ? `directly ${el > 0 ? 'above' : 'below'} the subject center`
      : `${horizontal}, ${vertical}`;
  const effect =
    rear && Math.abs(el) < 85
      ? 'This is backlighting: illuminate surfaces facing this rear source and carve luminous silhouette rim edges rather than washing the front flat.'
      : 'Illuminate surfaces facing this source; cast physically grounded shadows falling naturally away from the source.';
  return `Place the unseen ${source} studio light ${placement} (azimuth ${az}deg, elevation ${el}deg, normalized vector (${pos.x.toFixed(3)}, ${pos.y.toFixed(3)}, ${pos.z.toFixed(3)}), where +X is image RIGHT, +Y is UP, +Z points toward camera). Light travels FROM this point TOWARD subject center. ${effect}`;
}

export function buildDirector3DGearClause(
  gear: Director3DGearState | undefined,
  lens: Director3DLens,
  hasStylizedLighting = false,
): string {
  const safeGear = gear ?? createDefaultDirector3DSettings().gear;
  const body =
    DIRECTOR_3D_CAMERA_BODIES[safeGear.cameraBody] ?? DIRECTOR_3D_CAMERA_BODIES.hasselblad_x2d;
  const lensSpec = DIRECTOR_3D_FOCAL_LENGTHS[normalizeLens(lens)];
  const ap = DIRECTOR_3D_APERTURES[safeGear.aperture] ?? DIRECTOR_3D_APERTURES['f2.8'];
  const film =
    DIRECTOR_3D_FILM_PROFILES[safeGear.filmProfile] ?? DIRECTOR_3D_FILM_PROFILES.studio_true;
  const filmPart =
    hasStylizedLighting && safeGear.filmProfile === 'studio_true'
      ? 'rich 16-bit commercial tonal fidelity preserving the new studio lighting colors and deep shadow transitions'
      : film.promptEn;
  return `CAMERA & OPTICAL RIG: ${body.promptEn}, paired with a ${lensSpec.promptEn} at ${ap.promptEn}; tonal rendering: ${filmPart}.`;
}

export function buildDirector3DLightingClause(lighting: Director3DLightingState): string {
  const b = Math.max(0, Math.min(100, lighting.brightness));
  const brightnessBand =
    b <= 22
      ? 'EXTREME LOW-KEY DARK STUDIO EXPOSURE: extinguish original bright ambient daylight; plunge background and shadow side into deep moody darkness with only dramatic selective highlights'
      : b <= 42
        ? 'LOW-KEY SCULPTED STUDIO EXPOSURE: significantly darken ambient background light so directional key shadows look deep, rich, and high-contrast'
        : b <= 65
          ? 'balanced sculpted commercial exposure with unmistakable directional shadows and crisp specular highlights'
          : b <= 82
            ? 'bright open commercial illumination with lifted shadows and luminous tactile highlights'
            : 'intense airy high-key exposure with radiant highlights and clean bright overall tone';

  const presetPrompt =
    DIRECTOR_3D_LIGHTING_PRESETS.find((p) => p.id === lighting.presetId)?.prompt ?? '';
  const keyDir = describeLightVector(lighting.azimuth, lighting.elevation, 'key');
  const keyColor =
    lighting.lightColor && lighting.lightColor.toLowerCase() !== '#ffffff'
      ? `Visibly wash the directional key light in ${lighting.lightColor} color tint across highlights, reflections, and lit surfaces.`
      : 'Use crisp directional neutral-white studio key illumination.';

  const rimClause = lighting.rimLight
    ? `Add a clearly visible independent unseen rim/edge light: ${describeLightVector(lighting.rimAzimuth, lighting.rimElevation, 'rim')} Rim intensity ${Math.round(lighting.rimBrightness)}%${
        lighting.rimColor && lighting.rimColor.toLowerCase() !== '#ffffff'
          ? `, glowing visibly in ${lighting.rimColor} along silhouette edges and reflective contours`
          : ''
      }.`
    : 'No separate rear rim light; let the unlit side fall naturally into clean shadow.';

  return [
    'COMPLETELY REPLACE THE ORIGINAL LIGHTING & ATMOSPHERE OF IMAGE 1 (do NOT preserve Image 1 original flat/daylight illumination!):',
    presetPrompt,
    brightnessBand,
    keyDir,
    keyColor,
    rimClause,
    'Never render physical lamps, bulbs, stands, softboxes, or lighting gear in the image — show ONLY their optical light beams, specular highlights, and cast shadows.',
  ]
    .filter(Boolean)
    .join(' ');
}

export function buildDirector3DCameraClause(camera: Director3DCameraState): string {
  const az = wrapAzimuth(camera.azimuth);
  const el = clampElevation(camera.elevation, 80);
  const dist = clampDistance(camera.distance);
  const pos = getCameraCartesianPosition(camera);
  const lensSpec = DIRECTOR_3D_FOCAL_LENGTHS[normalizeLens(camera.lens)];

  const camSide = az < 0 ? 'LEFT' : 'RIGHT';
  const aimSide = az < 0 ? 'RIGHT' : 'LEFT';
  const rearView = Math.abs(az) > 90;

  const horizontal =
    az === 0
      ? 'Keep the camera centered horizontally.'
      : Math.abs(az) === 180
        ? 'FULL 180-DEGREE REVERSE ANGLE: place the camera on the exact opposite back side of the subject, showing the rear view and opposite background.'
        : rearView
          ? `DRAMATIC REAR-SIDE ORBIT (${Math.abs(az)}° ${camSide}): swing the camera far past the side profile into the back hemisphere on the ${camSide} side looking back toward center, clearly revealing rear-side geometry and rotated background walls.`
          : `NOTICEABLE 3D CAMERA ORBIT (${Math.abs(az)}° toward ${camSide}): physically move the camera ${Math.abs(az)} degrees around the subject toward the ${camSide} side of the scene, aiming ${aimSide} at the subject center. CLEARLY show the three-quarter angled perspective — reveal the ${camSide} side face of the subject/pedestal, shift background architecture diagonally toward the opposite side, and change object silhouette overlap authentically!`;

  const vertical =
    el === 0
      ? 'Maintain eye-level height.'
      : `CLEARLY change vertical camera angle to ${Math.abs(el)} degrees ${el > 0 ? 'ABOVE looking DOWN (high-angle perspective showing top surfaces)' : 'BELOW looking UP (heroic low-angle perspective looking up at the subject)'}.`;

  const visibility = rearView
    ? 'Reconstruct previously unseen back/side surfaces consistently with the subject materials. Never mirror front details onto the back.'
    : 'Render true 3D perspective geometry, depth parallax, and changed occlusion — NEVER return an identical front copy or flat 2D tilt of Image 1.';

  return [
    `CRITICAL CAMERA RE-SHOOT ORDER — DO NOT COPY THE ORIGINAL VIEWPOINT OF IMAGE 1! Photograph the SAME physical product/subject from Image 1 from this VISIBLY NEW 3D CAMERA POSITION: ${horizontal} ${vertical}`,
    `3D coordinates (+X right, +Y up, +Z original camera): subject at (0,0,0), old camera (0,0,4.8), NEW camera at (${pos.x.toFixed(2)}, ${pos.y.toFixed(2)}, ${pos.z.toFixed(2)}) looking at (0,0,0). Distance ${dist.toFixed(1)} (${(dist / 4.8).toFixed(2)}x reference, ${getShotLabelZh(dist)}), ${lensSpec.promptEn}.`,
    `${visibility} Keep the exact same product design, shape, and materials from Image 1 while unmistakably transforming the 3D camera viewpoint. Output zero cameras, guides, grids, or text.`,
  ].join(' ');
}

/**
 * Human-readable Chinese optical summary badge for prompt optimization preview & one-click copy.
 */
export function buildDirector3DChinesePromptSummary(settings: Director3DSettings): string {
  const safeGear = settings.gear ?? createDefaultDirector3DSettings().gear;
  const body =
    DIRECTOR_3D_CAMERA_BODIES[safeGear.cameraBody]?.labelZh ?? '哈苏 X2D 100C';
  const lens = DIRECTOR_3D_FOCAL_LENGTHS[normalizeLens(settings.camera.lens)].labelZh;
  const ap = DIRECTOR_3D_APERTURES[safeGear.aperture]?.labelZh ?? 'f/2.8';
  const apDesc = DIRECTOR_3D_APERTURES[safeGear.aperture]?.descZh ?? '商业标准';
  const film = DIRECTOR_3D_FILM_PROFILES[safeGear.filmProfile]?.labelZh ?? '商业原色';

  const parts: string[] = [`${body} + ${lens} ${ap}（${apDesc}）· ${film}`];
  if (settings.mode === 'camera' || settings.mode === 'both') {
    parts.push(
      `机位 水平${Math.round(settings.camera.azimuth)}° / 俯仰${Math.round(settings.camera.elevation)}° / ${getShotLabelZh(settings.camera.distance)}`,
    );
  }
  if (settings.mode === 'lighting' || settings.mode === 'both') {
    const presetName = DIRECTOR_3D_LIGHTING_PRESETS.find((p) => p.id === settings.lighting.presetId)?.label;
    parts.push(
      `主光 ${Math.round(settings.lighting.azimuth)}°/${Math.round(settings.lighting.elevation)}° 强度${Math.round(settings.lighting.brightness)}%${presetName ? `（${presetName}）` : ''}${settings.lighting.rimLight ? ' + 轮廓背光' : ''}`,
    );
  }
  if (settings.smartDesc.trim()) {
    parts.push(settings.smartDesc.trim());
  }
  return parts.join('，');
}

export function buildDirector3DPrompt(
  settings: Director3DSettings,
  productContextZh?: string,
): string {
  const extra = settings.smartDesc.trim()
    ? `Additional creative direction from director: ${settings.smartDesc.trim()}.`
    : '';
  const productAnchor = productContextZh?.trim()
    ? `Subject identity anchor: ${productContextZh.trim()} — keep the exact same physical object design and proportions.`
    : 'Keep the exact same physical subject/product design and structure from Image 1.';
  const hasStylizedLighting =
    settings.mode !== 'camera' &&
    (Boolean(settings.lighting.presetId) ||
      settings.lighting.brightness < 50 ||
      settings.lighting.lightColor.toLowerCase() !== '#ffffff' ||
      settings.lighting.rimLight);
  const gearClause = buildDirector3DGearClause(
    settings.gear,
    settings.camera.lens,
    hasStylizedLighting,
  );

  if (settings.mode === 'lighting') {
    return [
      buildDirector3DLightingClause(settings.lighting),
      'Keep the exact original camera framing, object positions, and subject structure from Image 1 while DRAMATICALLY transforming the illumination, shadows, exposure contrast, and color atmosphere.',
      productAnchor,
      gearClause,
      extra,
      'Output one finished clean photorealistic commercial image with zero text, watermarks, or visible lighting equipment.',
    ]
      .filter(Boolean)
      .join(' ');
  }

  if (settings.mode === 'camera') {
    return [
      buildDirector3DCameraClause(settings.camera),
      productAnchor,
      gearClause,
      extra,
    ]
      .filter(Boolean)
      .join(' ');
  }

  return [
    'BOTH 3D CAMERA VIEWPOINT AND STUDIO LIGHTING MUST DRAMATICALLY TRANSFORM FROM IMAGE 1:',
    buildDirector3DCameraClause(settings.camera),
    'AND SIMULTANEOUSLY APPLY THIS NEW 3D STUDIO LIGHTING:',
    buildDirector3DLightingClause(settings.lighting),
    productAnchor,
    gearClause,
    extra,
  ]
    .filter(Boolean)
    .join(' ');
}

export function buildDirector3DTitleZh(settings: Director3DSettings, baseTitle?: string): string {
  const cleanBase = (baseTitle || '3D 棚拍作品').replace(/\s*·\s*3D.*$/, '').trim().slice(0, 22);
  if (settings.mode === 'lighting') {
    const preset = DIRECTOR_3D_LIGHTING_PRESETS.find((p) => p.id === settings.lighting.presetId)?.label;
    return `${cleanBase} · 3D 打光${preset ? `(${preset})` : `(${Math.round(settings.lighting.azimuth)}°)`}`;
  }
  if (settings.mode === 'camera') {
    const preset = DIRECTOR_3D_CAMERA_PRESETS.find(
      (p) =>
        p.azimuth === wrapAzimuth(settings.camera.azimuth) &&
        p.elevation === clampElevation(settings.camera.elevation, 80),
    )?.label;
    return `${cleanBase} · 3D 机位${preset ? `(${preset})` : `(${Math.round(settings.camera.azimuth)}°)`}`;
  }
  return `${cleanBase} · 3D 导演棚拍`;
}
