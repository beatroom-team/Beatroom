import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { poseAt, type Pose } from "./scrollStory";

/**
 * The landing page's 3D console (three.js). Loaded with a dynamic import so only the
 * landing page downloads three.js. Visual only: nothing here plays sound or keeps time.
 */

export const CONSOLE_MODEL_URL = "/models/console.glb";

/** Poses through the scroll story: one per chapter, matching the copy beside it. */
export const CONSOLE_POSES: readonly Pose[] = [
  { at: 0, tilt: 0.55, turn: -0.55, scale: 1, x: 0.2, y: -0.35 },
  { at: 0.34, tilt: 0.85, turn: -0.12, scale: 1.05, x: 0.1, y: -0.45 },
  { at: 0.67, tilt: 0.5, turn: 0.55, scale: 1.2, x: 0.2, y: -0.5 },
  { at: 1, tilt: 0.7, turn: -0.3, scale: 0.95, x: 0.2, y: -0.35 },
];

export interface ConsoleRendererOptions {
  canvas: HTMLCanvasElement;
  /** Read every frame: 0–1 progress through the scroll story. */
  getProgress: () => number;
  /** Skip the idle float and ease straight to each pose. */
  reducedMotion: boolean;
  onReady: () => void;
  onError: (error: unknown) => void;
}

/** A soft dark ellipse under the console, so it sits on the page instead of floating. */
function contactShadow(): THREE.Mesh {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  if (g) {
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "rgba(0,0,0,0.75)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  }
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(c),
      transparent: true,
      depthWrite: false,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

const isPhone = () => window.innerWidth < 768;

export function startConsoleRenderer(opts: ConsoleRendererOptions): () => void {
  const { canvas, getProgress, reducedMotion } = opts;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0, 3.6, 10);
  camera.lookAt(0, 0, 0);

  // Warm studio light: a cream key from the front left, a brass rim from behind.
  scene.add(new THREE.HemisphereLight(0xffe9cc, 0x1a1410, 1.1));
  const key = new THREE.DirectionalLight(0xffd7a0, 2.6);
  key.position.set(-3, 5, 4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xc9a36b, 2.2);
  rim.position.set(3, 2, -4);
  scene.add(rim);

  const rig = new THREE.Group(); // scroll pose
  const float = new THREE.Group(); // idle bob
  rig.add(float);
  scene.add(rig);
  const shadow = contactShadow();
  scene.add(shadow);

  let disposed = false;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  loader.load(
    CONSOLE_MODEL_URL,
    (gltf) => {
      if (disposed) return;
      const model = gltf.scene;
      // Centre it and scale it to 4 units wide, whatever units it was exported in.
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const s = 4 / Math.max(size.x, size.z);
      model.scale.setScalar(s);
      model.position.set(-center.x * s, -center.y * s, -center.z * s);
      float.add(model);
      shadow.scale.set(size.x * s * 1.25, size.z * s * 1.6, 1);
      shadow.position.y = (-size.y * s) / 2 - 0.35;
      opts.onReady();
    },
    undefined,
    (error) => {
      if (!disposed) opts.onError(error);
    },
  );

  // Ease towards the scroll pose instead of jumping, so wheel steps look smooth.
  const current = { ...poseAt(CONSOLE_POSES, getProgress()) };
  let frame = 0;
  const start = performance.now();

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio())) renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Phones (the canvas sits under the copy): pull back so the whole console fits.
    camera.position.z = isPhone() ? 12 : 10;
    camera.updateProjectionMatrix();
  }

  function tick(now: number) {
    if (disposed) return;
    resize();
    const target = poseAt(CONSOLE_POSES, getProgress());
    const k = reducedMotion ? 1 : 0.08;
    for (const key of ["tilt", "turn", "scale", "x", "y"] as const) {
      current[key] += (target[key] - current[key]) * k;
    }
    const narrow = isPhone();
    rig.rotation.set(current.tilt, current.turn, 0);
    rig.scale.setScalar(current.scale);
    rig.position.set(narrow ? 0 : current.x, current.y, 0);
    shadow.position.x = rig.position.x;
    if (!reducedMotion) {
      const t = (now - start) / 1000;
      float.position.y = Math.sin(t * 1.1) * 0.05;
      float.rotation.z = Math.sin(t * 0.7) * 0.015;
    }
    renderer.render(scene, camera);
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);

  return () => {
    disposed = true;
    cancelAnimationFrame(frame);
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      for (const mat of ([] as THREE.Material[]).concat(mesh.material)) {
        for (const value of Object.values(mat)) if (value instanceof THREE.Texture) value.dispose();
        mat.dispose();
      }
    });
    renderer.dispose();
  };
}
