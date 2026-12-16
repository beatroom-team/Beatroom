/**
 * Falling snow behind the landing page, for the winter holidays. Pure: positions are
 * stepped from the frame time, and every random pick comes from an injected `rng`.
 */

export interface Flake {
  x: number;
  y: number;
  /** Radius, px. */
  r: number;
  /** Fall speed, px per second. Bigger flakes are closer, so they fall faster. */
  speed: number;
  /** How far it drifts side to side, px. */
  sway: number;
  phase: number;
  alpha: number;
}

/** Snow falls in December and January only, so it turns itself off after the holidays. */
export function isSnowSeason(date: Date): boolean {
  const month = date.getMonth();
  return month === 11 || month === 0;
}

/** About one flake per 14,000 px², so phones and wide screens look equally snowy. */
export function flakeCount(width: number, height: number): number {
  return Math.round(Math.min(160, Math.max(30, (width * height) / 14_000)));
}

function makeFlake(width: number, height: number, rng: () => number): Flake {
  const depth = rng();
  return {
    x: rng() * width,
    y: rng() * height,
    r: 0.8 + depth * 2.2,
    speed: 18 + depth * 42,
    sway: 6 + rng() * 18,
    phase: rng() * Math.PI * 2,
    alpha: 0.25 + depth * 0.55,
  };
}

export function makeFlakes(
  count: number,
  width: number,
  height: number,
  rng: () => number,
): Flake[] {
  return Array.from({ length: count }, () => makeFlake(width, height, rng));
}

/** Longest step taken in one frame, so a tab coming back doesn't teleport the snow. */
export const MAX_STEP_MS = 50;

/**
 * Moves every flake on by `dtMs` at frame time `timeMs`. A flake that falls out of the
 * bottom comes back in at the top, somewhere new. Mutates and returns `flakes`.
 */
export function stepFlakes(
  flakes: Flake[],
  dtMs: number,
  timeMs: number,
  width: number,
  height: number,
  rng: () => number,
): Flake[] {
  const dt = Math.min(Math.max(dtMs, 0), MAX_STEP_MS) / 1000;
  const t = timeMs / 1000;
  for (const f of flakes) {
    f.y += f.speed * dt;
    // Sway is the change of a sine, so flakes drift without moving off on average.
    f.x += Math.cos(t * 0.8 + f.phase) * f.sway * 0.8 * dt;
    if (f.y - f.r > height) {
      f.y = -f.r;
      f.x = rng() * width;
    }
    if (f.x < -f.r) f.x += width + 2 * f.r;
    else if (f.x > width + f.r) f.x -= width + 2 * f.r;
  }
  return flakes;
}
