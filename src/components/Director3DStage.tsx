import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Camera, Sun } from 'lucide-react';
import {
  clampDistance,
  clampElevation,
  DIRECTOR_3D_FOCAL_LENGTHS,
  getCameraCartesianPosition,
  getSphericalUnitPosition,
  normalizeLens,
  wrapAzimuth,
  type Director3DCameraState,
  type Director3DLightingState,
  type Director3DMode,
} from '../services/director3dPrompt';

export interface Director3DStageProps {
  imageUrl: string;
  mode: Director3DMode;
  lighting: Director3DLightingState;
  camera: Director3DCameraState;
  activeLight: 'key' | 'rim';
  disabled?: boolean;
  onSelectLight: (kind: 'key' | 'rim') => void;
  onUpdateLighting: (patch: Partial<Director3DLightingState>) => void;
  onUpdateCamera: (patch: Partial<Director3DCameraState>) => void;
  onAspectRatioDetected?: (ratio: number) => void;
}

interface ProjectedLightHandle {
  kind: 'key' | 'rim';
  label: string;
  left: string;
  top: string;
  visible: boolean;
  color: string;
  azimuth: number;
  elevation: number;
}

interface ProjectedCameraHandle {
  left: string;
  top: string;
  visible: boolean;
}

interface ProjectedDirectionLabel {
  text: string;
  left: string;
  top: string;
  visible: boolean;
}

export const Director3DStage: React.FC<Director3DStageProps> = ({
  imageUrl,
  mode,
  lighting,
  camera,
  activeLight,
  disabled = false,
  onSelectLight,
  onUpdateLighting,
  onUpdateCamera,
  onAspectRatioDetected,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasHostRef = useRef<HTMLDivElement>(null);

  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [imageStatus, setImageStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [lightHandles, setLightHandles] = useState<ProjectedLightHandle[]>([]);
  const [cameraHandle, setCameraHandle] = useState<ProjectedCameraHandle>({
    left: '50%',
    top: '50%',
    visible: false,
  });
  const [directionLabels, setDirectionLabels] = useState<ProjectedDirectionLabel[]>([]);

  // Keep fresh props in ref so WebGL render loop & pointer drag always read live values
  const propsRef = useRef({
    mode,
    lighting,
    camera,
    activeLight,
    disabled,
    onSelectLight,
    onUpdateLighting,
    onUpdateCamera,
    onAspectRatioDetected,
  });
  propsRef.current = {
    mode,
    lighting,
    camera,
    activeLight,
    disabled,
    onSelectLight,
    onUpdateLighting,
    onUpdateCamera,
    onAspectRatioDetected,
  };

  // Drag state ref (key light / rim light / camera rig)
  const dragRef = useRef<{
    target: 'key' | 'rim' | 'camera';
    pointerId: number;
    handleEl: HTMLButtonElement;
    startX: number;
    startY: number;
    startAzimuth: number;
    startElevation: number;
  } | null>(null);

  const controlsRef = useRef<OrbitControls | null>(null);
  const scheduleRenderRef = useRef<(() => void) | null>(null);
  const loadImageRef = useRef<((url: string) => void) | null>(null);

  useEffect(() => {
    const viewport = viewportRef.current;
    const canvasHost = canvasHostRef.current;
    if (!viewport || !canvasHost) return;

    // Create a fresh DOM <canvas> per mount so React StrictMode double-mount never hits a lost WebGL context!
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.className = 'block h-full w-full touch-none';
    canvasHost.innerHTML = '';
    canvasHost.appendChild(canvas);

    let disposed = false;
    let rafId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let controls: OrbitControls | null = null;
    let texture: THREE.Texture | null = null;
    let glowTexture: THREE.CanvasTexture | null = null;
    let imageLoadSeq = 0;
    let lastOverviewScaleRef = 4.8;

    const LIGHT_RADIUS = 2.05;
    const scene = new THREE.Scene();

    const overviewCamera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
    const targetCamera = new THREE.PerspectiveCamera(40, 1, 0.05, 100);
    const frustumCamera = new THREE.PerspectiveCamera(40, 1, 0.2, 4.8);

    // Subject Photo Plane (Front: textured lit PBR material; Back: cool studio slate so users know front vs back)
    const imageMaterial = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      side: THREE.FrontSide,
      roughness: 0.92,
      metalness: 0.04,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.18,
    });
    const imagePlane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), imageMaterial);
    imagePlane.castShadow = true;
    imagePlane.receiveShadow = true;

    const imageBack = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshStandardMaterial({
        color: 0x64748b,
        side: THREE.BackSide,
        roughness: 0.95,
      }),
    );
    imageBack.castShadow = true;
    imageBack.receiveShadow = true;
    imagePlane.add(imageBack);

    // Titanium Metallic Gallery Frame
    const frameGroup = new THREE.Group();
    const frameMaterial = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.38,
      metalness: 0.42,
    });
    for (let i = 0; i < 4; i += 1) {
      const horiz = i < 2;
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(horiz ? 1.036 : 0.036, horiz ? 0.036 : 1, 0.055),
        frameMaterial,
      );
      bar.position.set(
        horiz ? 0 : i === 2 ? -0.502 : 0.502,
        horiz ? (i === 0 ? -0.502 : 0.502) : 0,
        0,
      );
      bar.castShadow = true;
      bar.receiveShadow = true;
      frameGroup.add(bar);
    }

    // Studio Cyclorama Ground Disc + Architectural Grid
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(4.8, 80),
      new THREE.MeshStandardMaterial({
        color: 0xdbe3ee,
        roughness: 0.95,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
      }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -1.75;
    ground.receiveShadow = true;

    const grid = new THREE.GridHelper(9.2, 18, 0x94a3b8, 0xcbd5e1);
    grid.position.y = ground.position.y + 0.005;
    if (!Array.isArray(grid.material)) {
      grid.material.transparent = true;
      grid.material.opacity = 0.34;
    }

    // Lighting Orbit Ring (warm gold-slate ring at radius = LIGHT_RADIUS)
    const lightRing = new THREE.Mesh(
      new THREE.TorusGeometry(LIGHT_RADIUS, 0.014, 8, 96),
      new THREE.MeshBasicMaterial({
        color: 0x64748b,
        transparent: true,
        opacity: 0.45,
      }),
    );
    lightRing.rotation.x = Math.PI / 2;

    // Camera Orbit Rings (horizontal + vertical meridian in Electric Cobalt)
    const camGuideGroup = new THREE.Group();
    const camHorizRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.004, 8, 100),
      new THREE.MeshBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.48 }),
    );
    camHorizRing.rotation.x = Math.PI / 2;
    const camVertRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.0025, 8, 100),
      new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.25 }),
    );
    camGuideGroup.add(camHorizRing, camVertRing);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.62);
    scene.add(imagePlane, frameGroup, ground, grid, lightRing, camGuideGroup, ambientLight);

    // 3D Key & Rim Studio Lights (Glowing Bulb + Soft Glow Sprite + SpotLight + Target Ray)
    const lightSources = (['key', 'rim'] as const).map((kind) => {
      const bulbMat = new THREE.MeshBasicMaterial({ toneMapped: false, depthTest: false });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 22, 14), bulbMat);
      const glowMat = new THREE.SpriteMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
      });
      const glow = new THREE.Sprite(glowMat);
      glow.scale.setScalar(0.76);
      bulb.add(glow);
      bulb.renderOrder = 3;

      const lamp = new THREE.SpotLight(0xffffff, 0, 0, 1.08, 0.68, 0);
      lamp.target = imagePlane;
      lamp.castShadow = true;
      lamp.shadow.mapSize.set(1024, 1024);
      lamp.shadow.camera.near = 0.1;
      lamp.shadow.camera.far = 14;
      lamp.shadow.bias = -0.0002;
      lamp.shadow.normalBias = 0.015;

      const rayLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0, 0, 1),
        ]),
        new THREE.LineBasicMaterial({ transparent: true, opacity: 0.38 }),
      );
      scene.add(bulb, lamp, rayLine);
      return { kind, bulb, bulbMat, glow, glowMat, lamp, rayLine };
    });

    // 3D Cinema Camera Model + Electric Cobalt Frustum Helper
    const cameraRigGroup = new THREE.Group();
    const camBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.34, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.35, metalness: 0.6 }),
    );
    const camLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.15, 0.24, 24),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.2, metalness: 0.7 }),
    );
    camLens.rotation.x = Math.PI / 2;
    camLens.position.z = -0.23;
    const camTop = new THREE.Mesh(
      new THREE.BoxGeometry(0.19, 0.09, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.3, metalness: 0.5 }),
    );
    camTop.position.set(-0.05, 0.21, 0);
    cameraRigGroup.add(camBody, camLens, camTop);
    cameraRigGroup.scale.setScalar(1.25);

    const cameraFrustum = new THREE.CameraHelper(frustumCamera);
    const cobaltColor = new THREE.Color(0x2563eb);
    cameraFrustum.setColors(cobaltColor, cobaltColor, cobaltColor, cobaltColor, cobaltColor);
    const frustumMats = Array.isArray(cameraFrustum.material)
      ? cameraFrustum.material
      : [cameraFrustum.material];
    for (const m of frustumMats) {
      m.transparent = true;
      m.opacity = 0.3;
    }
    scene.add(cameraRigGroup, cameraFrustum);

    const projectToScreen = (
      vec: THREE.Vector3,
      activeCam: THREE.Camera,
    ): { left: string; top: string; visible: boolean } => {
      const p = vec.clone().project(activeCam);
      return {
        left: `${(p.x + 1) * 50}%`,
        top: `${(1 - p.y) * 50}%`,
        visible: p.z >= -1 && p.z <= 1,
      };
    };

    const renderFrame = () => {
      rafId = 0;
      if (!renderer || disposed || !viewport) return;
      const width = viewport.clientWidth;
      const height = viewport.clientHeight;
      if (!width || !height) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (renderer.getPixelRatio() !== dpr) renderer.setPixelRatio(dpr);
      const curSize = renderer.getSize(new THREE.Vector2());
      if (curSize.x !== width || curSize.y !== height) {
        renderer.setSize(width, height, false);
      }

      const {
        mode: curMode,
        lighting: curLighting,
        camera: curCamera,
        activeLight: curActiveLight,
      } = propsRef.current;

      const showLighting = curMode === 'lighting' || curMode === 'both';
      const showCameraRig = curMode === 'camera' || curMode === 'both';
      const inCameraViewfinder = showCameraRig && curCamera.viewMode === 'camera';

      // Adjust overview camera distance gently so both lighting ring (r=2.05) and camera orbit ring (r=2..10) frame comfortably inside viewport
      const distVal = clampDistance(curCamera.distance);
      const desiredOverviewRef = showCameraRig ? Math.max(7.8, distVal * 1.65) : 3.6;
      if (Math.abs(desiredOverviewRef - lastOverviewScaleRef) > 0.05) {
        overviewCamera.position.multiplyScalar(desiredOverviewRef / lastOverviewScaleRef);
        lastOverviewScaleRef = desiredOverviewRef;
        controls?.update();
      }

      // Target camera pose & frustum
      const camPos = getCameraCartesianPosition(curCamera);
      targetCamera.position.set(camPos.x, camPos.y, camPos.z);
      targetCamera.lookAt(0, 0, 0);
      targetCamera.aspect = overviewCamera.aspect = frustumCamera.aspect = width / height;
      const focalMm = DIRECTOR_3D_FOCAL_LENGTHS[normalizeLens(curCamera.lens)]?.mm ?? 50;
      targetCamera.setFocalLength(focalMm);
      targetCamera.updateMatrixWorld();
      overviewCamera.updateProjectionMatrix();
      overviewCamera.updateMatrixWorld();

      frustumCamera.position.copy(targetCamera.position);
      frustumCamera.quaternion.copy(targetCamera.quaternion);
      frustumCamera.fov = targetCamera.fov;
      frustumCamera.far = distVal;
      frustumCamera.updateProjectionMatrix();
      frustumCamera.updateMatrixWorld();
      cameraFrustum.update();

      cameraRigGroup.position.copy(targetCamera.position);
      cameraRigGroup.quaternion.copy(targetCamera.quaternion);

      // Visibility toggles
      lightRing.visible = showLighting && !inCameraViewfinder;
      camGuideGroup.visible = showCameraRig && !inCameraViewfinder;
      cameraRigGroup.visible = showCameraRig && !inCameraViewfinder;
      cameraFrustum.visible = showCameraRig && !inCameraViewfinder;
      grid.visible = !inCameraViewfinder;
      ground.visible = !inCameraViewfinder;

      camHorizRing.scale.setScalar(distVal);
      camVertRing.scale.setScalar(distVal);

      // Lighting simulation on subject plane
      imageMaterial.emissive.set(0xffffff);
      imageMaterial.emissiveIntensity = showLighting ? 0.14 : 0.85;
      frameMaterial.emissive.set(0x000000);
      ambientLight.intensity = showLighting ? 0.42 : 1.05;

      const activeRenderCam = inCameraViewfinder ? targetCamera : overviewCamera;

      const nextLightHandles: ProjectedLightHandle[] = [];
      for (const src of lightSources) {
        const isRim = src.kind === 'rim';
        const enabled = showLighting && (!isRim || curLighting.rimLight);
        src.bulb.visible = enabled && !inCameraViewfinder;
        src.rayLine.visible = enabled && !inCameraViewfinder;
        src.lamp.visible = enabled;
        if (!enabled) continue;

        const az = isRim ? curLighting.rimAzimuth : curLighting.azimuth;
        const el = isRim ? curLighting.rimElevation : curLighting.elevation;
        const bright = isRim ? curLighting.rimBrightness : curLighting.brightness;
        const hexColor = isRim ? curLighting.rimColor : curLighting.lightColor;
        const safeHex = /^#[0-9a-f]{6}$/i.test(hexColor) ? hexColor : '#ffffff';
        const strength = Math.max(0, Math.min(100, bright)) / 100;

        const unit = getSphericalUnitPosition(az, el);
        src.bulb.position.set(unit.x * LIGHT_RADIUS, unit.y * LIGHT_RADIUS, unit.z * LIGHT_RADIUS);
        src.bulbMat.color.set(safeHex);
        src.glowMat.color.set(safeHex);
        src.glowMat.opacity = 0.22 + strength * 0.68;

        src.lamp.position.copy(src.bulb.position);
        src.lamp.color.set(safeHex);
        src.lamp.intensity = strength * 5.2;

        const lineMat = src.rayLine.material as THREE.LineBasicMaterial;
        lineMat.color.set(safeHex);
        lineMat.opacity = curActiveLight === src.kind ? 0.52 : 0.18;
        const posAttr = src.rayLine.geometry.getAttribute('position');
        posAttr.setXYZ(1, src.bulb.position.x, src.bulb.position.y, src.bulb.position.z);
        posAttr.needsUpdate = true;
        src.rayLine.geometry.computeBoundingSphere();

        // Subtle backlight transmission on flat reference photo & metallic rim edge
        if (isRim) {
          const backFactor = Math.max(0, -src.bulb.position.z / LIGHT_RADIUS) * strength;
          imageMaterial.emissive.lerp(src.lamp.color, backFactor * 0.45);
          imageMaterial.emissiveIntensity += backFactor * 0.18;
          frameMaterial.emissive.copy(src.lamp.color).multiplyScalar(backFactor * 0.42);
        }

        if (!inCameraViewfinder) {
          const proj = projectToScreen(src.bulb.position, activeRenderCam);
          nextLightHandles.push({
            kind: src.kind,
            label: isRim ? '轮廓光' : '主光',
            left: proj.left,
            top: proj.top,
            visible: proj.visible,
            color: safeHex,
            azimuth: Math.round(az),
            elevation: Math.round(el),
          });
        }
      }
      setLightHandles(nextLightHandles);

      if (showCameraRig && !inCameraViewfinder) {
        const camProj = projectToScreen(targetCamera.position, activeRenderCam);
        setCameraHandle(camProj);
      } else {
        setCameraHandle({ left: '24px', top: '24px', visible: inCameraViewfinder });
      }

      if (!inCameraViewfinder) {
        const refR = showCameraRig ? Math.max(LIGHT_RADIUS + 0.35, distVal + 0.3) : LIGHT_RADIUS + 0.35;
        setDirectionLabels([
          {
            text: '正面机位 · 0°',
            ...projectToScreen(new THREE.Vector3(0, -0.22, refR), activeRenderCam),
          },
          {
            text: '背侧 · 180°',
            ...projectToScreen(new THREE.Vector3(0, -0.22, -refR), activeRenderCam),
          },
          {
            text: '左侧 · −90°',
            ...projectToScreen(new THREE.Vector3(-refR, -0.22, 0), activeRenderCam),
          },
          {
            text: '右侧 · 90°',
            ...projectToScreen(new THREE.Vector3(refR, -0.22, 0), activeRenderCam),
          },
        ]);
      } else {
        setDirectionLabels([]);
      }

      renderer.render(scene, activeRenderCam);
    };

    const scheduleRender = () => {
      if (!rafId && !disposed) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };
    scheduleRenderRef.current = scheduleRender;

    const loadPhotoTexture = (url: string) => {
      const seq = ++imageLoadSeq;
      texture?.dispose();
      texture = null;
      imageMaterial.map = null;
      imageMaterial.emissiveMap = null;
      imageMaterial.color.set(0xe2e8f0);
      imageMaterial.needsUpdate = true;
      imagePlane.scale.set(1.85, 2.35, 1);
      frameGroup.scale.copy(imagePlane.scale);
      if (!url) {
        setImageStatus('idle');
        scheduleRender();
        return;
      }
      setImageStatus('loading');
      scheduleRender();
      const loader = new THREE.TextureLoader();
      loader.setCrossOrigin('anonymous');
      loader.load(
        url,
        (loaded) => {
          if (disposed || seq !== imageLoadSeq) {
            loaded.dispose();
            return;
          }
          texture = loaded;
          loaded.colorSpace = THREE.SRGBColorSpace;
          const imgEl = loaded.image as HTMLImageElement;
          const ratio =
            imgEl && imgEl.naturalWidth && imgEl.naturalHeight
              ? imgEl.naturalWidth / imgEl.naturalHeight
              : 0.75;
          propsRef.current.onAspectRatioDetected?.(ratio);
          const maxSpan = 2.45;
          const sx = ratio >= 1 ? maxSpan : maxSpan * ratio;
          const sy = ratio >= 1 ? maxSpan / ratio : maxSpan;
          imagePlane.scale.set(sx, sy, 1);
          frameGroup.scale.copy(imagePlane.scale);
          imageMaterial.map = loaded;
          imageMaterial.emissiveMap = loaded;
          imageMaterial.color.set(0xffffff);
          imageMaterial.needsUpdate = true;
          setImageStatus('idle');
          scheduleRender();
        },
        undefined,
        () => {
          if (!disposed && seq === imageLoadSeq) {
            setImageStatus('error');
          }
        },
      );
    };
    loadImageRef.current = loadPhotoTexture;

    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      // Soft radial bulb glow sprite
      const gc = document.createElement('canvas');
      gc.width = gc.height = 64;
      const gctx = gc.getContext('2d');
      if (gctx) {
        const grad = gctx.createRadialGradient(32, 32, 0, 32, 32, 32);
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.22, '#ffffffcc');
        grad.addColorStop(0.55, '#ffffff38');
        grad.addColorStop(1, '#ffffff00');
        gctx.fillStyle = grad;
        gctx.fillRect(0, 0, 64, 64);
        glowTexture = new THREE.CanvasTexture(gc);
        for (const s of lightSources) {
          s.glowMat.map = glowTexture;
        }
      }

      lastOverviewScaleRef = propsRef.current.mode === 'lighting' ? 3.6 : 7.8;
      overviewCamera.position
        .set(4.1, 3.0, 6.2)
        .multiplyScalar(lastOverviewScaleRef / 4.8);
      controls = new OrbitControls(overviewCamera, canvas);
      controls.enablePan = false;
      controls.enableDamping = false;
      controls.minDistance = 4.2;
      controls.maxDistance = 28;
      controls.minPolarAngle = 0.18;
      controls.maxPolarAngle = Math.PI - 0.18;
      controls.update();
      controls.addEventListener('change', scheduleRender);
      controlsRef.current = controls;
      setWebglUnavailable(false);
    } catch {
      setWebglUnavailable(true);
    }

    const ro = new ResizeObserver(scheduleRender);
    ro.observe(viewport);
    window.addEventListener('resize', scheduleRender);
    loadPhotoTexture(imageUrl);

    return () => {
      disposed = true;
      imageLoadSeq += 1;
      if (rafId) window.cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('resize', scheduleRender);
      controls?.dispose();
      controlsRef.current = null;
      texture?.dispose();
      glowTexture?.dispose();
      for (const s of lightSources) s.lamp.shadow.dispose();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
          obj.geometry.dispose();
        }
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Sprite) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => m.dispose());
        }
      });
      renderer?.dispose();
      if (canvas.parentElement === canvasHost) {
        canvasHost.removeChild(canvas);
      }
    };
    // Mount WebGL context once; react to imageUrl & state via effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadImageRef.current?.(imageUrl);
  }, [imageUrl]);

  useEffect(() => {
    const ctrl = controlsRef.current;
    if (ctrl) {
      const inCameraView = (mode === 'camera' || mode === 'both') && camera.viewMode === 'camera';
      ctrl.enabled = !disabled && !inCameraView && !dragRef.current;
    }
    scheduleRenderRef.current?.();
  }, [mode, lighting, camera, activeLight, disabled]);

  const startDragHandle = (
    e: React.PointerEvent<HTMLButtonElement>,
    target: 'key' | 'rim' | 'camera',
  ) => {
    if (disabled || e.button !== 0 || dragRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    const el = e.currentTarget;
    el.focus();
    el.setPointerCapture(e.pointerId);
    if (target === 'key' || target === 'rim') {
      onSelectLight(target);
    }
    const startAzimuth =
      target === 'camera'
        ? camera.azimuth
        : target === 'rim'
          ? lighting.rimAzimuth
          : lighting.azimuth;
    const startElevation =
      target === 'camera'
        ? camera.elevation
        : target === 'rim'
          ? lighting.rimElevation
          : lighting.elevation;
    dragRef.current = {
      target,
      pointerId: e.pointerId,
      handleEl: el,
      startX: e.clientX,
      startY: e.clientY,
      startAzimuth,
      startElevation,
    };
    if (controlsRef.current) controlsRef.current.enabled = false;
  };

  const moveDragHandle = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId || disabled) return;
    e.preventDefault();
    const nextAz = wrapAzimuth(d.startAzimuth + (e.clientX - d.startX) * 0.78);
    if (d.target === 'camera') {
      const nextEl = clampElevation(d.startElevation - (e.clientY - d.startY) * 0.58, 80);
      onUpdateCamera({ azimuth: nextAz, elevation: nextEl });
    } else if (d.target === 'rim') {
      const nextEl = clampElevation(d.startElevation - (e.clientY - d.startY) * 0.58, 90);
      onUpdateLighting({ rimAzimuth: nextAz, rimElevation: nextEl, presetId: '' });
    } else {
      const nextEl = clampElevation(d.startElevation - (e.clientY - d.startY) * 0.58, 90);
      onUpdateLighting({ azimuth: nextAz, elevation: nextEl, presetId: '' });
    }
  };

  const endDragHandle = (e?: React.PointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d || (e && e.pointerId !== d.pointerId)) return;
    dragRef.current = null;
    if (d.handleEl.hasPointerCapture(d.pointerId)) {
      d.handleEl.releasePointerCapture(d.pointerId);
    }
    const inCameraView = (mode === 'camera' || mode === 'both') && camera.viewMode === 'camera';
    if (controlsRef.current) controlsRef.current.enabled = !disabled && !inCameraView;
  };

  const handleKeyNudge = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    target: 'key' | 'rim' | 'camera',
  ) => {
    if (disabled) return;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '=', '-'].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    const step = e.shiftKey ? 1 : 5;
    if (target === 'camera') {
      if (e.key === '+' || e.key === '=' || e.key === '-') {
        const delta = e.key === '-' ? 0.4 : -0.4;
        onUpdateCamera({ distance: clampDistance(camera.distance + delta) });
        return;
      }
      onUpdateCamera({
        azimuth: wrapAzimuth(
          camera.azimuth + (e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0),
        ),
        elevation: clampElevation(
          camera.elevation + (e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0),
          80,
        ),
      });
      return;
    }
    onSelectLight(target);
    const curAz = target === 'rim' ? lighting.rimAzimuth : lighting.azimuth;
    const curEl = target === 'rim' ? lighting.rimElevation : lighting.elevation;
    const nextAz = wrapAzimuth(
      curAz + (e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0),
    );
    const nextEl = clampElevation(
      curEl + (e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0),
      90,
    );
    if (target === 'rim') {
      onUpdateLighting({ rimAzimuth: nextAz, rimElevation: nextEl, presetId: '' });
    } else {
      onUpdateLighting({ azimuth: nextAz, elevation: nextEl, presetId: '' });
    }
  };

  const inCameraViewfinder = (mode === 'camera' || mode === 'both') && camera.viewMode === 'camera';

  return (
    <div
      ref={viewportRef}
      className="relative h-[400px] w-full select-none overflow-hidden rounded-2xl border border-[#e5e7eb] bg-[radial-gradient(ellipse_at_50%_32%,#ffffff_0%,#eef2f8_65%,#e2e8f0_100%)]"
    >
      <div ref={canvasHostRef} className="h-full w-full" />

      {!webglUnavailable ? (
        <>
          {/* 3D Compass Direction Labels */}
          {directionLabels.map(
            (lbl) =>
              lbl.visible && (
                <span
                  key={lbl.text}
                  style={{ left: lbl.left, top: lbl.top }}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-white/75 px-2 py-0.5 text-[11px] font-medium text-[#64748b] backdrop-blur-xs"
                >
                  {lbl.text}
                </span>
              ),
          )}

          {/* Draggable 3D Light Handles (Key Light + Rim Light) */}
          {lightHandles.map(
            (h) =>
              h.visible && (
                <button
                  key={h.kind}
                  type="button"
                  disabled={disabled}
                  onClick={() => onSelectLight(h.kind)}
                  onPointerDown={(e) => startDragHandle(e, h.kind)}
                  onPointerMove={moveDragHandle}
                  onPointerUp={endDragHandle}
                  onPointerCancel={endDragHandle}
                  onKeyDown={(e) => handleKeyNudge(e, h.kind)}
                  title={`拖动调整${h.label}位置（水平 ${h.azimuth}° / 俯仰 ${h.elevation}°）`}
                  style={{
                    left: h.left,
                    top: h.top,
                    borderColor: h.color === '#ffffff' ? '#2563eb' : h.color,
                    boxShadow:
                      activeLight === h.kind
                        ? `0 0 0 4px ${h.color === '#ffffff' ? 'rgba(37,99,235,0.22)' : `${h.color}55`}, 0 4px 18px ${h.color === '#ffffff' ? 'rgba(37,99,235,0.35)' : `${h.color}88`}`
                        : `0 0 14px ${h.color}66`,
                  }}
                  className={`group absolute flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 cursor-grab items-center justify-center rounded-full border-2 bg-white/80 backdrop-blur-xs transition-transform active:cursor-grabbing ${
                    activeLight === h.kind ? 'z-20 scale-110' : 'z-10 hover:scale-105'
                  }`}
                >
                  <Sun
                    className="h-4 w-4"
                    style={{ color: h.color === '#ffffff' ? '#2563eb' : h.color }}
                  />
                  <span
                    className={`pointer-events-none absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold shadow-xs ${
                      activeLight === h.kind
                        ? 'bg-[#18181b] text-white'
                        : 'bg-white/95 text-[#3f3f46] ring-1 ring-[#e5e7eb]'
                    }`}
                  >
                    {h.label}
                  </span>
                </button>
              ),
          )}

          {/* Draggable 3D Camera Handle */}
          {(mode === 'camera' || mode === 'both') && cameraHandle.visible && (
            <button
              type="button"
              disabled={disabled}
              onPointerDown={(e) => startDragHandle(e, 'camera')}
              onPointerMove={moveDragHandle}
              onPointerUp={endDragHandle}
              onPointerCancel={endDragHandle}
              onKeyDown={(e) => handleKeyNudge(e, 'camera')}
              title={`拖动调整 3D 机位（水平 ${Math.round(camera.azimuth)}° / 俯仰 ${Math.round(camera.elevation)}°）`}
              style={
                inCameraViewfinder
                  ? { left: '34px', top: '34px' }
                  : { left: cameraHandle.left, top: cameraHandle.top }
              }
              className="z-20 absolute flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 cursor-grab items-center justify-center rounded-xl border-2 border-[#2563eb] bg-white/92 text-[#2563eb] shadow-[0_6px_20px_rgba(37,99,235,0.28)] backdrop-blur-xs transition-transform hover:scale-105 active:cursor-grabbing"
            >
              <Camera className="h-4.5 w-4.5" />
              <span className="pointer-events-none absolute left-1/2 top-full mt-1 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#2563eb] px-2 py-0.5 text-[11px] font-semibold text-white shadow-xs">
                相机
              </span>
            </button>
          )}

          {imageStatus !== 'idle' && (
            <div className="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 rounded-full bg-white/90 px-3 py-1 text-[12px] font-medium text-[#52525b] shadow-xs">
              {imageStatus === 'loading' ? '正在载入参考图...' : '参考图载入失败'}
            </div>
          )}

          {/* Subtle Bottom Studio Guide Pill */}
          <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white/85 px-3.5 py-1 text-[12px] font-medium text-[#52525b] shadow-2xs ring-1 ring-[#e5e7eb] backdrop-blur-xs">
            {inCameraViewfinder
              ? '按住左上角相机图标拖拽调整机位角度'
              : mode === 'lighting'
                ? '拖动发光灯球调整光位 · 拖动空白处旋转 3D 影棚视角'
                : mode === 'camera'
                  ? '拖动蓝色相机调整机位 · 拖动空白处旋转空间总览'
                  : '同时拖动 3D 相机与灯球联动布景 · 拖动空白处旋转总览'}
          </div>
        </>
      ) : (
        <div className="flex h-full items-center justify-center px-6 text-center text-[13.5px] text-[#64748b]">
          当前浏览器未开启 WebGL 3D 预览，请直接使用右侧角度与灯光滑块精准调节
        </div>
      )}
    </div>
  );
};
