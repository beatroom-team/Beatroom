/**
 * Live cursor helpers (#34, plan §10.2 cursor-move / cursor-moved). Positions travel as
 * fractions of the grid's box (0..1), so a cursor over "Kick, step 5" lands on the same
 * cell on every screen size.
 */

export interface CursorPoint {
  x: number;
  y: number;
}

/** A pointer position as a fraction of the grid box, clamped to 0..1. */
export function normalizePoint(
  clientX: number,
  clientY: number,
  box: { left: number; top: number; width: number; height: number },
): CursorPoint {
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  return {
    x: box.width > 0 ? clamp((clientX - box.left) / box.width) : 0,
    y: box.height > 0 ? clamp((clientY - box.top) / box.height) : 0,
  };
}

/** Server limit is 20 cursor-move per second per socket (guide §5); stay under it. */
export const CURSOR_SEND_MS = 50;

/**
 * Throttle with a trailing call: at most one `send` per `ms`, and the last position is
 * always delivered so a cursor never stops short of where the pointer came to rest.
 * This paces UI messages, not musical timing.
 */
export function createThrottle<T>(
  send: (value: T) => void,
  ms: number,
  now: () => number,
  timers: { set: (fn: () => void, ms: number) => unknown; clear: (id: unknown) => void } = {
    set: (fn, wait) => setTimeout(fn, wait),
    clear: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
  },
): { push: (value: T) => void; cancel: () => void } {
  let last = -Infinity;
  let pending: { value: T } | null = null;
  let timer: unknown = null;

  const flush = () => {
    timer = null;
    if (!pending) return;
    last = now();
    const { value } = pending;
    pending = null;
    send(value);
  };

  return {
    push(value) {
      pending = { value };
      const wait = last + ms - now();
      if (wait <= 0) {
        if (timer !== null) timers.clear(timer);
        flush();
      } else if (timer === null) {
        timer = timers.set(flush, wait);
      }
    },
    cancel() {
      if (timer !== null) timers.clear(timer);
      timer = null;
      pending = null;
    },
  };
}

/**
 * Moves `current` toward `target`, covering half the gap every `halfLifeMs`, so cursors
 * glide between the 20 updates a second instead of jumping.
 */
export function approach(
  current: CursorPoint,
  target: CursorPoint,
  dtMs: number,
  halfLifeMs = 40,
): CursorPoint {
  const t = 1 - Math.pow(0.5, Math.max(0, dtMs) / halfLifeMs);
  return { x: current.x + (target.x - current.x) * t, y: current.y + (target.y - current.y) * t };
}

/** One frame of the glide; under reduced motion cursors jump straight to their target. */
export function glide(
  current: CursorPoint,
  target: CursorPoint,
  dtMs: number,
  reduceMotion: boolean,
): CursorPoint {
  return reduceMotion ? target : approach(current, target, dtMs);
}
