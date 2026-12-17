import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { flightAt } from "./scrollStory";

/*
 * The landing page's "BR-16" groovebox, built from primitives: a cream top plate in a
 * walnut case, two jog disks, a 4 × 16 pad rack and a two-octave keyboard. Colors are
 * the app palette (src/index.css). Visual only: nothing here plays sound or keeps time.
 */

export const PALETTE = {
  walnut: 0x5b3a24,
  walnutDark: 0x4a2f1d,
  plate: 0xe6dfd0,
  rack: 0xd8d0bf,
  ink: 0x1a1816,
  knob: 0x2a2622,
  whiteKey: 0xf4efe4,
  blackKey: 0x1a1918,
  terra: 0xc8674a,
  sage: 0x8fb3a0,
  brass: 0xc9a36b,
  cream: 0xe9dfc9,
} as const;

/** Rows of the pad rack: one per drum track, in the app's track colors. */
const RACK = [
  { name: "KICK", steps: "x...x...x..xx...", color: PALETTE.terra },
  { name: "SNARE", steps: "....x.......x...", color: PALETTE.sage },
  { name: "HAT", steps: "x.x.x.x.x.xxx.x.", color: PALETTE.brass },
  { name: "CLAP", steps: "............x..x", color: PALETTE.cream },
] as const;

/** White keys C3–B4; a black key sits after each listed white key. */
const WHITE_KEYS = 14;
const BLACK_AFTER = [0, 1, 3, 4, 5, 7, 8, 10, 11, 12];
/** A short melody (white-key indexes) the keyboard plays along to the playhead. */
const MELODY = [7, 9, 11, 9, 7, 4, 5, 7];

/** Decorative tempo for the playhead and the keys, matching the display. */
const BPM = 124;
const STEP_S = 60 / BPM / 4;

export interface Groovebox {
  group: THREE.Group;
  /** Outer size, for framing and the contact shadow. */
  size: THREE.Vector3;
  /**
   * Advance the animation to `t` seconds. `flight` drives the keys flying out: story
   * progress, and the camera's position in the groovebox's own coordinates.
   */
  update: (t: number, flight?: Flight) => void;
}

export interface Flight {
  progress: number;
  viewer: THREE.Vector3;
}

/** The rear panel's knobs: four, right of the printing, all inside the panel. */
export const KNOB_X0 = 1.85;
export const KNOB_PITCH = 0.3;
export const KNOB_COUNT = 4;

/** How far towards the viewer a key travels at the top of its flight. */
const FLY_REACH = 0.62;

/** Deterministic 0–1 noise per key, so every visit tumbles the same way. */
const noise = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

interface Flyer {
  mesh: THREE.Object3D;
  rest: THREE.Vector3;
  /** Extra sideways and upward drift, so the parts fan out instead of stacking. */
  drift: THREE.Vector3;
  /** Full turns about each axis at the top of the flight. */
  spin: THREE.Vector3;
  /** Vertical offset from rest this frame while landed: a pressed key, a pad on the beat. */
  dip: number;
}

const std = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.05, ...extra });

/**
 * A box. Only the case gets rounded edges: rounded-box geometry bends the normals across
 * large flat faces, which shows up as dark diagonal bands on the plate and keys.
 */
function box(w: number, h: number, d: number, mat: THREE.Material, round = 0): THREE.Mesh {
  const geo =
    round > 0
      ? new RoundedBoxGeometry(w, h, d, 4, Math.min(round, h / 2, w / 2, d / 2))
      : new THREE.BoxGeometry(w, h, d);
  return new THREE.Mesh(geo, mat);
}

/** Top strip printing: wordmark, BPM display and model name, drawn on a canvas. */
function stripTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 2048;
  c.height = 160;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const draw = () => {
    const g = c.getContext("2d");
    if (!g) return;
    g.fillStyle = "#e6dfd0";
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#1a1816";
    g.font = '800 72px "Archivo", system-ui, sans-serif';
    g.textBaseline = "middle";
    g.fillText("BEATROOM", 40, 84);
    // The display: dark glass with brass digits.
    g.fillStyle = "#121110";
    g.beginPath();
    g.roundRect(720, 30, 640, 104, 10);
    g.fill();
    g.fillStyle = "#e9b872";
    g.font = '500 46px "JetBrains Mono", ui-monospace, monospace';
    g.fillText(`${BPM} BPM · K7X2MQ`, 760, 84);
    g.fillStyle = "#6b5f50";
    g.font = '500 28px "JetBrains Mono", ui-monospace, monospace';
    g.fillText("BR-16", 1420, 84);
    tex.needsUpdate = true;
  };
  draw();
  // Redraw once the page's fonts have loaded, so the wordmark uses Archivo.
  void document.fonts?.ready.then(draw);
  return tex;
}

/** Track names beside the rack rows. */
function labelTexture(text: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const g = c.getContext("2d");
  if (g) {
    g.fillStyle = "#4a443c";
    g.font = '500 34px "JetBrains Mono", ui-monospace, monospace';
    g.textBaseline = "middle";
    g.fillText(text, 8, 34);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Grooves, a brass centre cap and a cream marker, so the spin reads. */
function platterTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d");
  if (g) {
    g.fillStyle = "#1a1816";
    g.fillRect(0, 0, 512, 512);
    for (let r = 90; r < 250; r += 7) {
      g.strokeStyle = r % 3 === 0 ? "rgba(233,223,201,0.10)" : "rgba(0,0,0,0.35)";
      g.lineWidth = 2;
      g.beginPath();
      g.arc(256, 256, r, 0, Math.PI * 2);
      g.stroke();
    }
    g.fillStyle = "#c9a36b";
    g.beginPath();
    g.arc(256, 256, 70, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#e6dfd0";
    g.fillRect(250, 14, 12, 70);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * A jog disk: the well and its light ring stay on the board (`group`); the disc itself
 * (`platter`) can fly out, and spins inside it (`spinner`), so flight and spin never clash.
 */
function jogDisk(): { group: THREE.Group; platter: THREE.Group; spinner: THREE.Group } {
  const group = new THREE.Group();
  const well = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.04, 64), std(PALETTE.rack));
  well.position.y = 0.02;
  group.add(well);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.65, 0.012, 8, 96),
    std(PALETTE.terra, { emissive: PALETTE.terra, emissiveIntensity: 0.6 }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.045;
  group.add(ring);
  const platter = new THREE.Group();
  const spinner = new THREE.Group();
  const side = std(PALETTE.knob, { metalness: 0.4, roughness: 0.35 });
  const top = new THREE.MeshStandardMaterial({ map: platterTexture(), roughness: 0.45 });
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.62, 0.09, 64), [side, top, side]);
  disc.position.y = 0.09;
  spinner.add(disc);
  platter.add(spinner);
  return { group, platter, spinner };
}

function knob(): { group: THREE.Group; cap: THREE.Group } {
  const group = new THREE.Group();
  const cap = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.12, 0.09, 32),
    std(PALETTE.knob, { roughness: 0.4 }),
  );
  body.position.y = 0.045;
  cap.add(body);
  const tick = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.01, 0.07), std(PALETTE.plate));
  tick.position.set(0, 0.093, -0.05);
  cap.add(tick);
  group.add(cap);
  return { group, cap };
}

export function buildGroovebox(): Groovebox {
  const group = new THREE.Group();
  const W = 6.2;
  const D = 4;
  const H = 0.62;

  // Case and top plate. Depth comes from a tall walnut case, wooden cheeks that rise
  // above the plate, a dark plinth underneath and a raised rear panel.
  const walnut = std(PALETTE.walnut, { roughness: 0.7 });
  const caseMesh = box(W, H, D, walnut, 0.08);
  caseMesh.position.y = -H / 2;
  group.add(caseMesh);
  const plinth = box(W - 0.3, 0.14, D - 0.3, std(0x161311, { roughness: 0.9 }), 0.05);
  plinth.position.y = -H - 0.07;
  group.add(plinth);
  for (const side of [-1, 1]) {
    const cheek = box(0.2, H + 0.16, D + 0.04, std(PALETTE.walnutDark, { roughness: 0.65 }), 0.06);
    cheek.position.set(side * (W / 2 - 0.08), -H / 2 + 0.08, 0);
    group.add(cheek);
  }
  const plate = box(
    W - 0.36,
    0.04,
    D - 0.14,
    new THREE.MeshLambertMaterial({ color: PALETTE.plate }),
  );
  plate.position.y = 0.0;
  group.add(plate);
  const top = 0.02;

  // Raised rear panel carrying the printing and the knobs.
  const riserH = 0.14;
  const riser = box(W - 0.4, riserH, 0.52, new THREE.MeshLambertMaterial({ color: PALETTE.rack }));
  riser.position.set(0, top + riserH / 2, -1.55);
  group.add(riser);
  const riserTop = top + riserH;

  // Top strip: printing, plus four knobs on the right, all on the panel.
  const strip = new THREE.Mesh(
    new THREE.PlaneGeometry(4.3, 4.3 * (160 / 2048)),
    new THREE.MeshStandardMaterial({ map: stripTexture(), roughness: 0.8 }),
  );
  strip.rotation.x = -Math.PI / 2;
  strip.position.set(-0.55, riserTop + 0.002, -1.55);
  group.add(strip);
  const knobs = Array.from({ length: KNOB_COUNT }, (_, i) => {
    const k = knob();
    k.group.position.set(KNOB_X0 + i * KNOB_PITCH, riserTop, -1.55);
    k.cap.rotation.y = -1.2 + i * 0.55;
    group.add(k.group);
    return k;
  });

  // Two jog disks, either side of the rack.
  // The discs sit in the groovebox itself (not in the well's group), so they fly from
  // the same coordinates as the keys and pads.
  const jogs = [-2.22, 2.22].map((x) => {
    const j = jogDisk();
    j.group.position.set(x, top, -0.3);
    j.platter.position.set(x, top, -0.3);
    group.add(j.group, j.platter);
    return j;
  });

  // Pad rack: 4 rows × 16 steps on a darker panel.
  const rackPanel = box(2.95, 0.02, 1.32, std(PALETTE.rack));
  rackPanel.position.set(0.025, top + 0.01, -0.3);
  group.add(rackPanel);
  const pitch = 0.148;
  const padGeo = new RoundedBoxGeometry(0.12, 0.05, 0.22, 2, 0.015);
  const pads: { mesh: THREE.Mesh; step: number; lit: boolean; color: number }[] = [];
  RACK.forEach((row, r) => {
    const z = -0.78 + r * 0.32;
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(0.4, 0.1),
      new THREE.MeshBasicMaterial({ map: labelTexture(row.name), transparent: true }),
    );
    label.rotation.x = -Math.PI / 2;
    label.position.set(-1.2, top + 0.022, z);
    group.add(label);
    [...row.steps].forEach((s, step) => {
      const lit = s === "x";
      const off = step % 4 === 0 ? 0x3a3631 : 0x2e2b27;
      const mat = std(lit ? row.color : off, {
        emissive: lit ? row.color : 0xfff0d6,
        emissiveIntensity: lit ? 0.35 : 0,
        roughness: 0.5,
      });
      const mesh = new THREE.Mesh(padGeo, mat);
      mesh.position.set(-0.84 + step * pitch, top + 0.045, z);
      group.add(mesh);
      pads.push({ mesh, step, lit, color: row.color });
    });
  });

  // Keyboard well and keys.
  const keyWell = box(5.3, 0.03, 0.96, std(0x121110));
  keyWell.position.set(0, top + 0.0, 1.32);
  group.add(keyWell);
  const keyW = 5.16 / WHITE_KEYS;
  const keyX = (i: number) => -2.58 + keyW * (i + 0.5);
  const whiteMat = std(PALETTE.whiteKey, { roughness: 0.65 });
  const pressedMat = std(0xe9b872, {
    emissive: 0xe9b872,
    emissiveIntensity: 0.35,
    roughness: 0.65,
  });
  // Everything that flies out on scroll: the keys, the pads and the jog discs.
  const flyers: Flyer[] = [];
  const flyerOf = new Map<THREE.Object3D, Flyer>();
  const addFlyer = (mesh: THREE.Object3D) => {
    const i = flyers.length;
    const f: Flyer = {
      mesh,
      rest: mesh.position.clone(),
      drift: new THREE.Vector3(mesh.position.x * 0.35, 0.5 + noise(i, 1) * 0.9, 0),
      spin: new THREE.Vector3(
        (noise(i, 2) - 0.5) * 2.4,
        (noise(i, 3) - 0.5) * 1.6,
        (noise(i, 4) - 0.5) * 2.4,
      ).multiplyScalar(Math.PI),
      dip: 0,
    };
    flyers.push(f);
    flyerOf.set(mesh, f);
  };
  const whites = Array.from({ length: WHITE_KEYS }, (_, i) => {
    const key = box(keyW - 0.03, 0.09, 0.84, whiteMat);
    key.position.set(keyX(i), top + 0.06, 1.32);
    group.add(key);
    addFlyer(key);
    return key;
  });
  const blackMat = std(PALETTE.blackKey, { roughness: 0.35 });
  for (const i of BLACK_AFTER) {
    const key = box(keyW * 0.58, 0.1, 0.5, blackMat);
    key.position.set(keyX(i) + keyW / 2, top + 0.13, 1.14);
    group.add(key);
    addFlyer(key);
  }
  for (const pad of pads) addFlyer(pad.mesh);
  for (const j of jogs) addFlyer(j.platter);
  // One wave, left to right across the whole device: discs, pads and keys together.
  flyers.sort((a, b) => a.rest.x - b.rest.x);

  // Status LED on the front face.
  const led = new THREE.Mesh(
    new THREE.SphereGeometry(0.035, 16, 16),
    std(0xe9b872, { emissive: 0xe9b872, emissiveIntensity: 1.2 }),
  );
  led.position.set(W / 2 - 0.4, -H / 2, D / 2 + 0.005);
  group.add(led);

  let pressed = -1;
  const to = new THREE.Vector3();
  function fly(flight: Flight | undefined) {
    flyers.forEach((f, k) => {
      const a = flight ? flightAt(flight.progress, k, flyers.length) : 0;
      if (a === 0) {
        f.mesh.position.set(f.rest.x, f.rest.y + f.dip, f.rest.z);
        f.mesh.rotation.set(0, 0, 0);
        return;
      }
      // Out along the line to the viewer, fanned out by the drift, tumbling as it goes.
      to.copy(flight!.viewer)
        .sub(f.rest)
        .multiplyScalar(FLY_REACH * a);
      f.mesh.position.copy(f.rest).add(to).addScaledVector(f.drift, a);
      f.mesh.rotation.set(f.spin.x * a, f.spin.y * a, f.spin.z * a);
    });
  }

  function update(t: number, flight?: Flight) {
    // Clamp: a first frame can be stamped just before the renderer started.
    const step = Math.floor(Math.max(0, t) / STEP_S) % 16;
    for (const pad of pads) {
      const mat = pad.mesh.material as THREE.MeshStandardMaterial;
      const onHead = pad.step === step;
      mat.emissiveIntensity = pad.lit ? (onHead ? 1.2 : 0.5) : onHead ? 0.14 : 0;
      flyerOf.get(pad.mesh)!.dip = pad.lit && onHead ? -0.01 : 0;
    }
    // The disc keeps spinning in flight: the spin is on the inner group.
    for (const [i, j] of jogs.entries()) j.spinner.rotation.y = (i === 0 ? -1 : 1) * t * 1.4;
    knobs[2]!.cap.rotation.y = -0.1 + Math.sin(t * 0.6) * 0.5;
    // Every other step, the next note of the melody goes down.
    const note = MELODY[Math.floor(step / 2) % MELODY.length]!;
    if (note !== pressed) {
      if (pressed >= 0) {
        whites[pressed]!.material = whiteMat;
        flyerOf.get(whites[pressed]!)!.dip = 0;
      }
      whites[note]!.material = pressedMat;
      flyerOf.get(whites[note]!)!.dip = -0.025;
      pressed = note;
    }
    fly(flight);
  }
  update(0);

  return { group, size: new THREE.Vector3(W, H + 0.25, D), update };
}
