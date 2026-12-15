import * as THREE from "three";
import { buildGroovebox } from "./groovebox";
import { poseAt, type Pose } from "./scrollStory";

/**
 * The landing page's 3D console (three.js). Loaded with a dynamic import so only the
 * landing page downloads three.js. Visual only: nothing here plays sound or keeps time.
 */

/** Poses through the scroll story: one per chapter, matching the copy beside it. */
export const CONSOLE_POSES: readonly Pose[] = [
  { at: 0, tilt: 0.5, turn: -0.45, scale: 1, x: 0, y: -0.25 },
  { at: 0.34, tilt: 0.95, turn: -0.08, scale: 1.05, x: 0, y: -0.3 },
  { at: 0.67, tilt: 0.55, turn: 0.42, scale: 1.06, x: 0, y: -0.3 },
  { at: 1, tilt: 0.7, turn: -0.25, scale: 0.95, x: 0, y: -0.25 },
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
    grad.addColorStop(0, "rgba(0,0,0,0.6)");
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
  renderer.toneMappingExposure = 0.95;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0, 3.6, 10);
  camera.lookAt(0, 0, 0);

  // Warm studio light: a cream key from the front left, a brass rim from behind.
  scene.add(new THREE.HemisphereLight(0xffe9cc, 0x1a1410, 0.8));
  const key = new THREE.DirectionalLight(0xffd7a0, 2.1);
  key.position.set(-3, 5, 4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xc9a36b, 2.2);
  rim.position.set(3, 2, -4);
  scene.add(rim);

  const rig = new THREE.Group(); // scroll pose
  const float = new THREE.Group(); // idle bob
  rig.add(float);
  scene.add(rig);
  // A soft pool of shade on the "floor", low enough that a tilted device never reaches it.
  const shadow = contactShadow();
  scene.add(shadow);

  let disposed = false;
  const box = buildGroovebox();
  // Scale it to 3.9 units wide, the size the poses and camera are framed for.
  const s = 3.9 / box.size.x;
  box.group.scale.setScalar(s);
  float.add(box.group);
  shadow.scale.set(box.size.x * s * 1.5, box.size.z * s * 1.8, 1);
  shadow.position.y = -1.9;
  queueMicrotask(() => {
    if (!disposed) opts.onReady();
  });

  // Ease towards the scroll pose instead of jumping, so wheel steps look smooth.
  const current = { ...poseAt(CONSOLE_POSES, getProgress()) };
  // Smoothed story progress for the flying keys, so a wheel step doesn't teleport them.
  let flightProgress = getProgress();
  const viewer = new THREE.Vector3();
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
    // Wider screens: the canvas spans the whole stage, so shift the device into the right
    // column (its centre sits about 21% of the stage width right of the middle).
    const halfWidth =
      Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.length() * camera.aspect;
    const column = narrow ? 0 : halfWidth * 0.42;
    rig.position.set(narrow ? 0 : column + current.x, current.y, 0);
    shadow.position.x = rig.position.x;
    // rAF can stamp the first frame slightly before `start`; never run time backwards.
    const t = Math.max(0, now - start) / 1000;
    if (!reducedMotion) {
      flightProgress += (getProgress() - flightProgress) * 0.1;
      // The camera, seen from inside the groovebox, is where the keys fly towards.
      box.group.updateWorldMatrix(true, false);
      viewer.copy(camera.position);
      box.group.worldToLocal(viewer);
      box.update(t, { progress: flightProgress, viewer });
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
