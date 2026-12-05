import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Model3dSource } from '../utils/model3d';

interface Moto3DViewerProps {
  source: Model3dSource;
  modelName: string;
  badgeText: string;
  resetCameraLabel: string;
  loadingText: string;
  onError: () => void;
}

const DRACO_DECODER_PATH = 'https://www.gstatic.com/draco/versioned/decoders/1.5.7/';

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl =
      probeCanvas.getContext('webgl2') ||
      probeCanvas.getContext('webgl') ||
      probeCanvas.getContext('experimental-webgl');
    if (!gl) return true;
    const debugInfo = (gl as WebGLRenderingContext).getExtension('WEBGL_debug_renderer_info');
    if (debugInfo) {
      const rendererName = String(
        (gl as WebGLRenderingContext).getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || ''
      );
      if (/SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererName)) {
        return true;
      }
    }
  } catch {
    return true;
  }
  return false;
}

function disposeObject3DResources(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (!mat) return;
    const materials = Array.isArray(mat) ? mat : [mat];
    for (const m of materials) {
      for (const value of Object.values(m)) {
        if (value && typeof value === 'object' && 'isTexture' in value && value.isTexture) {
          (value as THREE.Texture).dispose();
        }
      }
      m.dispose();
    }
  });
}

function stopCarouselGesturePropagation(e: React.SyntheticEvent): void {
  e.stopPropagation();
}

export function Moto3DViewer({
  source,
  modelName,
  badgeText,
  resetCameraLabel,
  loadingText,
  onError,
}: Moto3DViewerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const resetHandlerRef = useRef<(() => void) | null>(null);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const [isLoading, setIsLoading] = useState(source.kind === 'gltf');
  const [iframeKey, setIframeKey] = useState(0);

  useEffect(() => {
    if (source.kind !== 'gltf') {
      setIsLoading(false);
      return;
    }

    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    let disposed = false;
    setIsLoading(true);

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      onErrorRef.current();
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffffff);

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    renderer.setSize(width, height, false);

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.05, 100);
    camera.position.set(2.8, 1.4, 3.2);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();

    const keyLight = new THREE.DirectionalLight(0xfffcf8, 1.25);
    keyLight.position.set(4, 7, 5);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 25;
      const shadowExtent = 3.5;
      keyLight.shadow.camera.left = -shadowExtent;
      keyLight.shadow.camera.right = shadowExtent;
      keyLight.shadow.camera.top = shadowExtent;
      keyLight.shadow.camera.bottom = -shadowExtent;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xf3f6ff, 0.45);
    rimLight.position.set(-5, 3, -4);
    scene.add(rimLight);

    const shadowPlaneGeo = new THREE.PlaneGeometry(18, 18);
    const shadowPlaneMat = new THREE.ShadowMaterial({ opacity: 0.14 });
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    const controls = new OrbitControls(camera, canvas);
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.enableRotate = true;
    controls.zoomSpeed = 0.85;
    controls.rotateSpeed = 0.85;
    controls.minPolarAngle = 0.18;
    controls.maxPolarAngle = Math.PI * 0.52;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_ROTATE,
    };

    const defaultTarget = new THREE.Vector3(0, 0.65, 0);
    const defaultCamPos = new THREE.Vector3(2.8, 1.4, 3.2);
    controls.target.copy(defaultTarget);
    controls.update();

    let loadedRoot: THREE.Object3D | null = null;
    let renderScheduled = false;
    let rafId: number | null = null;
    let dampingBudget = 0;
    let awaitingEndDamp = false;

    const afterDraw = (cb: () => void) => {
      if (!isSoftwareGl) {
        cb();
        return;
      }
      requestAnimationFrame(() => requestAnimationFrame(cb));
    };

    const executeRender = () => {
      renderScheduled = false;
      if (disposed) return;

      if (controls.enableDamping && (awaitingEndDamp || dampingBudget > 0)) {
        const changed = controls.update();
        renderer.render(scene, camera);
        if (changed && dampingBudget > 0) {
          dampingBudget -= 1;
          scheduleRender();
        } else {
          awaitingEndDamp = false;
          dampingBudget = 0;
        }
        return;
      }

      renderer.render(scene, camera);
    };

    const scheduleRender = () => {
      if (disposed || renderScheduled) return;
      renderScheduled = true;
      rafId = requestAnimationFrame(() => {
        afterDraw(executeRender);
      });
    };

    const frameCamera = (fitFactor = 1.18) => {
      if (!loadedRoot) return;
      const box = new THREE.Box3().setFromObject(loadedRoot);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const maxDim = Math.max(size.x, size.y, size.z, 0.25);
      const sphere = new THREE.Sphere();
      box.getBoundingSphere(sphere);
      const radius = Math.max(sphere.radius, 0.2);

      const aspect = Math.max(camera.aspect, 0.5);
      const vFov = THREE.MathUtils.degToRad(camera.fov);
      const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
      const distV = (size.y * 0.5) / Math.tan(vFov / 2);
      const distH = (Math.max(size.x, size.z) * 0.5) / Math.tan(hFov / 2);
      const distance = Math.max(distV, distH, radius * 1.45) * fitFactor;

      // 3/4 automotive/motorcycle showcase angle
      const azimuth = THREE.MathUtils.degToRad(38);
      const elevation = THREE.MathUtils.degToRad(14);
      const dir = new THREE.Vector3(
        Math.cos(elevation) * Math.sin(azimuth),
        Math.sin(elevation),
        Math.cos(elevation) * Math.cos(azimuth)
      ).normalize();

      defaultTarget.copy(center);
      defaultCamPos.copy(center).addScaledVector(dir, distance);

      camera.near = Math.max(0.02, radius * 0.04);
      camera.far = Math.max(60, radius * 25);
      camera.updateProjectionMatrix();

      camera.position.copy(defaultCamPos);
      controls.target.copy(defaultTarget);
      controls.minDistance = Math.max(radius * 1.1, maxDim * 0.55);
      controls.maxDistance = Math.max(radius * 4.5, distance * 2.3);
      controls.update();
    };

    resetHandlerRef.current = () => {
      if (disposed) return;
      dampingBudget = 0;
      awaitingEndDamp = false;
      camera.position.copy(defaultCamPos);
      controls.target.copy(defaultTarget);
      controls.update();
      scheduleRender();
    };

    const handleControlsChange = () => {
      scheduleRender();
    };
    const handleControlsEnd = () => {
      if (controls.enableDamping) {
        awaitingEndDamp = true;
        dampingBudget = 40;
        scheduleRender();
      }
    };
    controls.addEventListener('change', handleControlsChange);
    controls.addEventListener('end', handleControlsEnd);

    const resizeObserver = new ResizeObserver((entries) => {
      if (disposed) return;
      for (const entry of entries) {
        const w = Math.max(Math.round(entry.contentRect.width), 1);
        const h = Math.max(Math.round(entry.contentRect.height), 1);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        scheduleRender();
      }
    });
    resizeObserver.observe(container);

    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath(DRACO_DECODER_PATH);
    const gltfLoader = new GLTFLoader();
    gltfLoader.setDRACOLoader(dracoLoader);
    gltfLoader.setCrossOrigin('anonymous');

    gltfLoader.load(
      source.src,
      (gltf) => {
        if (disposed) {
          disposeObject3DResources(gltf.scene);
          return;
        }
        const root = gltf.scene;

        // Normalize position: center X/Z and place bottom cleanly at y = 0
        const rawBox = new THREE.Box3().setFromObject(root);
        const rawCenter = new THREE.Vector3();
        rawBox.getCenter(rawCenter);
        root.position.set(-rawCenter.x, -rawBox.min.y, -rawCenter.z);

        root.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (mesh.isMesh) {
            if (!isSoftwareGl) {
              mesh.castShadow = true;
              mesh.receiveShadow = true;
            }
            const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of materials) {
              if (m && 'envMapIntensity' in m) {
                (m as THREE.MeshStandardMaterial).envMapIntensity = 1.05;
              }
            }
          }
        });

        scene.add(root);
        loadedRoot = root;
        frameCamera(1.16);
        setIsLoading(false);
        scheduleRender();
      },
      undefined,
      () => {
        if (!disposed) {
          setIsLoading(false);
          onErrorRef.current();
        }
      }
    );

    return () => {
      disposed = true;
      resetHandlerRef.current = null;
      if (rafId !== null) cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.removeEventListener('change', handleControlsChange);
      controls.removeEventListener('end', handleControlsEnd);
      controls.dispose();
      dracoLoader.dispose();
      if (loadedRoot) {
        scene.remove(loadedRoot);
        disposeObject3DResources(loadedRoot);
      }
      shadowPlaneGeo.dispose();
      shadowPlaneMat.dispose();
      envTarget.dispose();
      pmremGenerator.dispose();
      renderer.dispose();
    };
  }, [source]);

  const handleReset = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    if (source.kind === 'gltf') {
      resetHandlerRef.current?.();
    } else {
      setIframeKey((k) => k + 1);
    }
  }, [source.kind]);

  return (
    <div
      ref={containerRef}
      data-html2canvas-ignore="true"
      onPointerDown={stopCarouselGesturePropagation}
      onPointerMove={stopCarouselGesturePropagation}
      onPointerUp={stopCarouselGesturePropagation}
      onTouchStart={stopCarouselGesturePropagation}
      onTouchMove={stopCarouselGesturePropagation}
      onTouchEnd={stopCarouselGesturePropagation}
      onMouseDown={stopCarouselGesturePropagation}
      onWheel={stopCarouselGesturePropagation}
      onDragStart={(e) => e.preventDefault()}
      style={{ touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none' }}
      className="relative h-full min-h-[260px] w-full overflow-hidden bg-white sm:min-h-[310px] lg:min-h-[430px]"
    >
      {source.kind === 'gltf' ? (
        <canvas
          ref={canvasRef}
          aria-label={`Visualizador 3D Honda ${modelName}`}
          className="block h-full w-full cursor-grab active:cursor-grabbing focus:outline-none"
        />
      ) : (
        <iframe
          key={iframeKey}
          src={source.src}
          title={`Modelo 3D Honda ${modelName}`}
          loading="lazy"
          referrerPolicy="no-referrer"
          allow="autoplay; fullscreen; xr-spatial-tracking"
          sandbox="allow-scripts allow-same-origin allow-popups"
          onLoad={() => setIsLoading(false)}
          onError={() => onErrorRef.current()}
          className="block h-full min-h-[260px] w-full border-0 bg-white sm:min-h-[310px] lg:min-h-[430px]"
        />
      )}

      {isLoading && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-white">
          <span className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-600 shadow-sm">
            {loadingText}
          </span>
        </div>
      )}

      {/* Controle discreto no canto inferior: interação 360° e reset de ângulo */}
      <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex items-center justify-between gap-2">
        <div className="pointer-events-none inline-flex items-center whitespace-nowrap rounded-full border border-gray-200 bg-white/95 px-3 py-1 text-[11px] font-semibold text-gray-700 shadow-sm">
          {badgeText}
        </div>
        <button
          type="button"
          onClick={handleReset}
          title={resetCameraLabel}
          aria-label={resetCameraLabel}
          className="pointer-events-auto inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-gray-200 bg-white/95 text-gray-700 shadow-sm transition-colors hover:border-[#C8102E] hover:text-[#C8102E]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
