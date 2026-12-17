import { REVEAL_LOOPS, REVEAL_MIN_SIDE_MS, STEPS } from "./constants.js";

/** Sixteenth-note steps, 4 to a quarter-note beat: a 32-step loop is 8 beats (plan §8, §9.1). */
const STEPS_PER_BEAT = 4;
const BEATS_PER_LOOP = STEPS / STEPS_PER_BEAT;
const MS_PER_SECOND = 1000;
const SECONDS_PER_MINUTE = 60;

export type ClockSample = {
  /** Estimated `serverTime - clientTime` in ms (`serverTime ≈ Date.now() + offset`). */
  offset: number;
  /** Round-trip time `t1 - t0` in ms. */
  rtt: number;
};

function assertValidBpm(bpm: number): void {
  if (!Number.isFinite(bpm) || bpm <= 0) {
    throw new RangeError(`BPM must be a positive finite number, got ${bpm}`);
  }
}

function assertFiniteTimestamp(value: number, name: string): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${name} must be a finite timestamp in ms, got ${value}`);
  }
}

/**
 * Computes round-trip time and clock offset from one ping/pong exchange (plan §8).
 * `offset = ts + rtt / 2 - t1`, so `serverTime ≈ Date.now() + offset`.
 */
export function computeOffset(t0: number, ts: number, t1: number): ClockSample {
  assertFiniteTimestamp(t0, "t0");
  assertFiniteTimestamp(ts, "ts");
  assertFiniteTimestamp(t1, "t1");

  const rtt = t1 - t0;
  if (rtt < 0) {
    throw new RangeError(`t1 (${t1}) must be greater than or equal to t0 (${t0})`);
  }

  const offset = ts + rtt / 2 - t1;
  return { offset: offset === 0 ? 0 : offset, rtt: rtt === 0 ? 0 : rtt };
}

/**
 * Selects the sample with the lowest valid RTT (least network jitter, plan §8).
 * Returns `null` if no valid sample is provided. Ties keep the earliest sample.
 */
export function pickBestSample(samples: readonly ClockSample[]): ClockSample | null {
  let best: ClockSample | null = null;

  for (const sample of samples) {
    if (!Number.isFinite(sample.rtt) || !Number.isFinite(sample.offset) || sample.rtt < 0) {
      continue;
    }
    if (best === null || sample.rtt < best.rtt) {
      best = sample;
    }
  }

  return best;
}

/**
 * Duration of one 32-step (two-bar, 8-beat) loop in seconds at the given BPM (plan §8).
 */
export function loopDurationSec(bpm: number): number {
  assertValidBpm(bpm);
  return (SECONDS_PER_MINUTE / bpm) * BEATS_PER_LOOP;
}

/**
 * Whole loops each side plays during Reveal at `bpm` (plan §2.2, §6.5): enough to last
 * at least REVEAL_MIN_SIDE_MS, and never fewer than REVEAL_LOOPS.
 */
export function revealLoops(bpm: number): number {
  const loopMs = loopDurationSec(bpm) * MS_PER_SECOND;
  // Round first so float noise (e.g. 15000 / 2000.0000001) never adds a loop.
  const needed = Math.ceil(Math.round((REVEAL_MIN_SIDE_MS / loopMs) * 1e6) / 1e6);
  return Math.max(REVEAL_LOOPS, needed);
}

/**
 * Current playback position in seconds inside `[0, loopDurationSec(bpm))` for a
 * transport started at `startAt` (server ms). Returns `0` if `nowServer <= startAt`
 * (negative or zero elapsed — playback has not started yet). (plan §8)
 */
export function loopPosition(nowServer: number, startAt: number, bpm: number): number {
  assertFiniteTimestamp(nowServer, "nowServer");
  assertFiniteTimestamp(startAt, "startAt");

  const duration = loopDurationSec(bpm);
  const elapsedMs = nowServer - startAt;
  if (elapsedMs <= 0) {
    return 0;
  }

  const elapsedSec = elapsedMs / MS_PER_SECOND;
  const position = elapsedSec % duration;
  if (position === 0 || position >= duration) {
    return 0;
  }
  return position;
}

/**
 * Computes the next bar boundary (server ms) strictly after `nowServer` for re-anchoring
 * `startAt` on a live BPM change (plan §8). If playback has not started yet
 * (`nowServer < startAt`), returns `startAt`.
 */
export function nextBarBoundary(startAt: number, oldBpm: number, nowServer: number): number {
  assertFiniteTimestamp(startAt, "startAt");
  assertFiniteTimestamp(nowServer, "nowServer");

  const barDurationMs = loopDurationSec(oldBpm) * MS_PER_SECOND;
  if (nowServer < startAt) {
    return startAt;
  }

  const elapsedMs = nowServer - startAt;
  let nextBarIndex = Math.floor(elapsedMs / barDurationMs) + 1;
  let boundary = startAt + nextBarIndex * barDurationMs;

  // Guard against IEEE-754 rounding when nowServer sits right on a non-integer bar boundary.
  while (boundary <= nowServer) {
    nextBarIndex += 1;
    boundary = startAt + nextBarIndex * barDurationMs;
  }

  return boundary;
}
