/**
 * Pure helpers for the landing page's pinned scroll story: how far through the pinned
 * section the reader is, the 3D console's pose at that point, and which chapter shows.
 * No DOM or three.js here, so it is unit-tested directly.
 */

export interface Pose {
  /** 0–1 position through the story where this pose applies. */
  at: number;
  /** Tilt towards the camera, radians. */
  tilt: number;
  /** Turn left/right, radians. */
  turn: number;
  scale: number;
  /** Horizontal and vertical offset, in scene units. */
  x: number;
  y: number;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * 0 when the pinned section's top reaches the top of the viewport, 1 when its bottom
 * reaches the bottom. `top` is the section's `getBoundingClientRect().top`.
 */
export function scrollProgress(top: number, height: number, viewportHeight: number): number {
  const travel = height - viewportHeight;
  if (travel <= 0) return 0;
  return clamp01(-top / travel);
}

/** Smoothstep: eases in and out so the console doesn't snap between poses. */
export const ease = (t: number) => t * t * (3 - 2 * t);

/** The pose at progress `p`, eased between the two keyframes around it. */
export function poseAt(keys: readonly Pose[], p: number): Omit<Pose, "at"> {
  const first = keys[0];
  if (!first) throw new Error("poseAt needs at least one pose");
  let i = 0;
  while (i < keys.length - 2 && p > keys[i + 1]!.at) i++;
  const a = keys[i]!;
  const b = keys[i + 1] ?? a;
  const span = b.at - a.at;
  const t = span > 0 ? ease(clamp01((p - a.at) / span)) : 0;
  const mix = (k: keyof Omit<Pose, "at">) => a[k] + (b[k] - a[k]) * t;
  return { tilt: mix("tilt"), turn: mix("turn"), scale: mix("scale"), x: mix("x"), y: mix("y") };
}

/** Index of the chapter that owns progress `p` out of `count` equal chapters. */
export function chapterAt(p: number, count: number): number {
  return Math.min(count - 1, Math.max(0, Math.floor(clamp01(p) * count)));
}

/** How much of each chapter's slice, at either edge, its entry or its exit takes. */
const EDGE = 0.25;

/**
 * Where chapter `index` is in its life: -1 not yet in, 0 fully shown, 1 gone. A chapter
 * leaves in the last quarter of its slice and the next arrives in the first quarter of
 * its own, so two chapters are never on screen together. The first chapter is shown
 * before the story starts and the last after it ends.
 */
export function chapterPhase(p: number, index: number, count: number): number {
  const d = clamp01(p) * count - (index + 0.5);
  if ((index === 0 && d < 0) || (index === count - 1 && d > 0)) return 0;
  const edge = (Math.abs(d) - (0.5 - EDGE)) / EDGE;
  return Math.sign(d) * clamp01(edge);
}

/** Stagger between the elements of a chapter, as a share of the chapter's phase. */
const STAGGER = 0.14;

/**
 * Phase of element `k` of `n` inside a chapter at `phase`, on the same -1..1 scale.
 * Elements come in one after another, top first, and leave in the same order.
 */
export function elementPhase(phase: number, k: number, n: number): number {
  const span = 1 - STAGGER * (n - 1);
  const local = (t: number) => clamp01((t - STAGGER * k) / span);
  return phase < 0 ? -(1 - local(1 + phase)) : local(phase);
}

/**
 * When the groovebox's keys fly: across the whole story. The first key leaves at the
 * first scroll, all are furthest out at the middle, and the last lands at the end
 * (a hair inside 0 and 1, so floating point never leaves a key airborne at the ends).
 */
export const FLIGHT = { center: 0.5, half: 0.445, spread: 0.1 } as const;

/**
 * How far key `k` of `n` has flown out towards the viewer at story progress `p`: 0 at
 * rest, 1 at the far point. Each key gets its own window, offset by its index, so the
 * keys leave in a wave from left to right and come back in the same order.
 */
export function flightAt(p: number, k: number, n: number, f = FLIGHT): number {
  const offset = n > 1 ? (k / (n - 1) - 0.5) * f.spread : 0;
  const local = (p - (f.center + offset - f.half)) / (2 * f.half);
  if (local <= 0 || local >= 1) return 0;
  return ease(1 - Math.abs(2 * local - 1));
}
