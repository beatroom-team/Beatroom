/**
 * Snow lying on a ledge of the landing page, and the snowballs a cursor rolls out of it.
 * Pure: everything is stepped from the frame time, and every random pick comes from an
 * injected `rng`. Positions are px on the canvas, y pointing down.
 */
import { MAX_STEP_MS } from "./snowfall";

export interface Ledge {
  left: number;
  right: number;
  /** The surface the snow lies on. */
  top: number;
}

export interface Snowball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  /** Rotation, radians. */
  angle: number;
  /** Time since the cursor last touched it, ms. */
  idleMs: number;
  /** Set once it has rolled off an end of the ledge. */
  falling: boolean;
  alpha: number;
}

export interface SnowPile {
  ledge: Ledge;
  /** Snow depth per column, and the depth it slowly grows back to. */
  depth: number[];
  full: number[];
  balls: Snowball[];
  /** Where the cursor was in the snow on the last step; null when it wasn't. */
  cursorX: number | null;
  /** Where the last snowball was made during this pass of the cursor. */
  spawnX: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Width of one column of snow, px. */
export const COLUMN = 4;
export const MAX_DEPTH = 24;
export const MAX_BALLS = 12;
export const MAX_RADIUS = 17;
const START_RADIUS = 5;
/** The pile starts at this share of its depth, so people see it build up. */
const START_SHARE = 0.4;
const REFILL_PER_S = 2.5;
/** How far the cursor travels in the snow before it makes another ball, px. */
const SPAWN_EVERY = 44;
/** How far above and below the snow the cursor still touches it, px. */
const REACH_ABOVE = 14;
const REACH_BELOW = 10;
/** A ball nobody touches for this long sinks back into the snow. */
const IDLE_MS = 9_000;
const MAX_SPEED = 700;
const GRAVITY = 1_300;

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

/** Full depth at a distance along the ledge: gentle drifts, rounded off at both ends. */
function fullDepth(at: number, width: number): number {
  const drifts = 0.76 + 0.14 * Math.sin(at * 0.017 + 1) + 0.1 * Math.sin(at * 0.041);
  const end = clamp(Math.min(at, width - at) / 22, 0, 1);
  return MAX_DEPTH * drifts * Math.sqrt(1 - (1 - end) ** 2);
}

export function makeSnowPile(ledge: Ledge, share = START_SHARE): SnowPile {
  const width = Math.max(0, ledge.right - ledge.left);
  const full = Array.from({ length: Math.ceil(width / COLUMN) + 1 }, (_, i) =>
    // The last column is narrower when the width isn't a multiple of COLUMN.
    fullDepth(Math.min(i * COLUMN, width), width),
  );
  return {
    ledge,
    full,
    depth: full.map((d) => d * share),
    balls: [],
    cursorX: null,
    spawnX: 0,
  };
}

/** Snow depth at a canvas x, between columns too; 0 beyond the ledge. */
export function depthAt({ ledge, depth }: SnowPile, x: number): number {
  if (x < ledge.left || x > ledge.right) return 0;
  const at = (x - ledge.left) / COLUMN;
  const i = Math.floor(at);
  const a = depth[i] ?? 0;
  return a + ((depth[i + 1] ?? a) - a) * (at - i);
}

/** Takes a share of the snow within `radius` of x, and returns how much (px²). */
function scoop(pile: SnowPile, x: number, radius: number, share: number): number {
  const from = Math.max(0, Math.ceil((x - radius - pile.ledge.left) / COLUMN));
  const to = Math.min(pile.depth.length - 1, Math.floor((x + radius - pile.ledge.left) / COLUMN));
  let taken = 0;
  for (let i = from; i <= to; i++) {
    const bite = pile.depth[i]! * share;
    pile.depth[i]! -= bite;
    taken += bite * COLUMN;
  }
  return taken;
}

function moveCursor(pile: SnowPile, cursor: Point | null, dt: number, rng: () => number) {
  const { ledge } = pile;
  const surface = cursor ? ledge.top - depthAt(pile, cursor.x) : 0;
  // A ball stands taller than the snow, so it can be pushed by its top as well.
  if (
    cursor === null ||
    cursor.y < surface - REACH_ABOVE - MAX_RADIUS ||
    cursor.y > ledge.top + REACH_BELOW
  ) {
    pile.cursorX = null;
    return;
  }
  const inSnow = cursor.x >= ledge.left && cursor.x <= ledge.right;
  // A quick flick can leave the ledge within one frame: finish the push up to its end.
  if (!inSnow && pile.cursorX === null) return;
  const entered = pile.cursorX === null;
  const x = cursor.x;
  const lastX = pile.cursorX ?? x;
  const dx = x - lastX;
  pile.cursorX = inSnow ? x : null;

  let touched = false;
  for (const b of pile.balls) {
    if (b.falling) continue;
    const reach = b.r + 6;
    if (b.x < Math.min(lastX, x) - reach || b.x > Math.max(lastX, x) + reach) continue;
    touched = true;
    b.idleMs = 0;
    if (dx === 0 || dt === 0) continue;
    // The ball is shoved along just ahead of the cursor.
    const dir = Math.sign(dx);
    b.vx = clamp(dx / dt, -MAX_SPEED, MAX_SPEED);
    const ahead = x + dir * b.r * 0.7;
    if ((ahead - b.x) * dir > 0) roll(pile, b, ahead - b.x);
  }

  if (!inSnow || touched || pile.balls.length >= MAX_BALLS) return;
  if (cursor.y < surface - REACH_ABOVE) return;
  if (!entered && Math.abs(x - pile.spawnX) < SPAWN_EVERY) return;
  if (depthAt(pile, x) < 3) return;
  pile.spawnX = x;
  const r = START_RADIUS + rng() * 2;
  scoop(pile, x, r, 0.4);
  pile.balls.push({
    x,
    y: ledge.top - depthAt(pile, x) - r,
    vx: 0,
    vy: 0,
    r,
    angle: rng() * Math.PI * 2,
    idleMs: 0,
    falling: false,
    alpha: 1,
  });
}

/** Rolls a ball along the snow; it picks up what it rolls over and grows. */
function roll(pile: SnowPile, b: Snowball, dx: number) {
  const { left, right } = pile.ledge;
  const from = b.x;
  b.x += dx;
  b.angle += dx / b.r;
  // In short hops, so a fast ball leaves a track and not a dotted line.
  const hops = Math.min(40, Math.ceil(Math.abs(dx) / COLUMN));
  for (let i = 1; i <= hops && b.r < MAX_RADIUS; i++) {
    const x = from + (dx * i) / hops;
    if (x < left || x > right) break;
    const snow = scoop(pile, x, b.r * 0.6, 0.12);
    b.r = Math.min(MAX_RADIUS, Math.sqrt(b.r ** 2 + (snow * 0.6) / Math.PI));
  }
}

function moveBall(pile: SnowPile, b: Snowball, dt: number) {
  const { ledge } = pile;
  if (!b.falling) {
    b.idleMs += dt * 1000;
    if (b.idleMs > IDLE_MS) b.r -= 5 * dt;
    // Downhill, which near the ends of the ledge means over the edge.
    const slope = (depthAt(pile, b.x - 5) - depthAt(pile, b.x + 5)) / 10;
    if (Math.abs(slope) > 0.35) b.vx += slope * 260 * dt;
    b.vx *= Math.exp(-2.4 * dt);
    if (Math.abs(b.vx) < 4) b.vx = 0;
    else roll(pile, b, b.vx * dt);
    if (b.x >= ledge.left && b.x <= ledge.right) {
      // Sits a little way into the snow, and rides up and down with it.
      b.y = ledge.top - depthAt(pile, b.x) * 0.85 - b.r;
      return;
    }
    b.falling = true;
  }
  // Clear of the ledge, so it never falls across the panel below.
  const side = b.x < (ledge.left + ledge.right) / 2 ? -1 : 1;
  b.vx = side * clamp(Math.abs(b.vx) * Math.exp(-3 * dt), 50, 260);
  b.vy += GRAVITY * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  if (b.y + b.r > ledge.top) {
    b.x = side < 0 ? Math.min(b.x, ledge.left - b.r) : Math.max(b.x, ledge.right + b.r);
  }
  b.angle += (b.vx / b.r) * dt;
  b.alpha -= 1.5 * dt;
}

/** Balls on the ledge can't overlap: they push apart and pass their speed on. */
function collide(balls: Snowball[]) {
  const rolling = balls.filter((b) => !b.falling).sort((a, b) => a.x - b.x);
  for (let i = 1; i < rolling.length; i++) {
    const a = rolling[i - 1]!;
    const b = rolling[i]!;
    const overlap = (a.r + b.r) * 0.95 - (b.x - a.x);
    if (overlap <= 0) continue;
    a.x -= overlap / 2;
    b.x += overlap / 2;
    if (a.vx > b.vx) [a.vx, b.vx] = [b.vx * 0.9, a.vx * 0.9];
    a.idleMs = b.idleMs = Math.min(a.idleMs, b.idleMs);
  }
}

/** New snow fills the tracks, and steep sides slump, so the pile always heals. */
function settle(pile: SnowPile, dt: number) {
  const { depth, full } = pile;
  const slump = Math.min(0.5, 2 * dt);
  let before = depth[0] ?? 0;
  for (let i = 0; i < depth.length; i++) {
    const here = depth[i]!;
    const after = depth[i + 1] ?? here;
    const smooth = here + ((before + after) / 2 - here) * slump;
    before = here;
    depth[i] = Math.min(full[i]!, smooth + REFILL_PER_S * dt);
  }
}

/** Moves the snow and every ball on by `dtMs`. Mutates and returns `pile`. */
export function stepSnowPile(
  pile: SnowPile,
  dtMs: number,
  cursor: Point | null,
  rng: () => number,
): SnowPile {
  const dt = clamp(dtMs, 0, MAX_STEP_MS) / 1000;
  moveCursor(pile, cursor, dt, rng);
  for (const b of pile.balls) moveBall(pile, b, dt);
  collide(pile.balls);
  settle(pile, dt);
  pile.balls = pile.balls.filter((b) => b.alpha > 0 && b.r > 2);
  return pile;
}
