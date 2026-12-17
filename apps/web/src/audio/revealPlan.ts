/**
 * Pure helpers for the reveal (#40, plan §2.2 phase 4, §6.6, §8). No Tone.js here.
 * The reveal starts like the transport (`AudioEngine.startAt`): the same lead constants and
 * the same `startAt - offset - now` formula, but it plays a fixed number of loops, so a
 * late join is a position inside the whole reveal, not inside one loop.
 */
import { STEPS, loopDurationSec } from "@beatroom/shared";
import { LATE_JOIN_LEAD_SEC, MIN_START_LEAD_SEC } from "./sequencer";

export interface RevealTiming {
  /** The shared start, server ms. */
  startAtMs: number;
  /** Clock offset in ms (`serverTime ≈ now + offset`). */
  offsetMs: number;
  /** Local wall-clock ms, as `Date.now`. */
  nowMs: number;
  /** A valid tempo (already clamped). */
  bpm: number;
  loops: number;
}

export type RevealStart =
  /** Start `delaySec` from now at the reveal's first step. */
  | { kind: "future"; delaySec: number }
  /** Start `leadSec` from now, `positionSec` into the reveal (it can be past loop 1). */
  | { kind: "late"; leadSec: number; positionSec: number }
  /** The reveal is over: play nothing. */
  | { kind: "over" };

/** Seconds the whole reveal lasts. */
export function revealDurationSec(bpm: number, loops: number): number {
  return loops * loopDurationSec(bpm);
}

/**
 * How to start a reveal now. Same rules as `startAt`: a delay of at least
 * MIN_START_LEAD_SEC starts at the shared moment; otherwise it joins LATE_JOIN_LEAD_SEC
 * from now at the position it will be in then; a non-finite time starts just ahead.
 */
export function planRevealStart({
  startAtMs,
  offsetMs,
  nowMs,
  bpm,
  loops,
}: RevealTiming): RevealStart {
  const delaySec = (startAtMs - offsetMs - nowMs) / 1000;
  if (!Number.isFinite(delaySec)) return { kind: "future", delaySec: MIN_START_LEAD_SEC };
  if (delaySec >= MIN_START_LEAD_SEC) return { kind: "future", delaySec };
  const positionSec = LATE_JOIN_LEAD_SEC - delaySec;
  if (positionSec >= revealDurationSec(bpm, loops)) return { kind: "over" };
  return { kind: "late", leadSec: LATE_JOIN_LEAD_SEC, positionSec };
}

export interface RevealStep {
  /** 1-based. */
  loop: number;
  /** 0..STEPS - 1. */
  step: number;
}

/**
 * The loop and step sounding `offsetSec` after the reveal's first step, or null outside
 * [0, loops · loop). Steps sit on multiples of a step, so rounding to the nearest step
 * gives half a step of tolerance for float error at the window's edges.
 */
export function revealStepAt(offsetSec: number, bpm: number, loops: number): RevealStep | null {
  if (!Number.isFinite(offsetSec)) return null;
  const index = Math.round(offsetSec / stepDurationSec(bpm)) + 0; // + 0 turns -0 into 0
  if (index < 0 || index >= loops * STEPS) return null;
  return { loop: Math.floor(index / STEPS) + 1, step: index % STEPS };
}

/** Largest distance from a step boundary, in steps, still counted as on it. */
export const STEP_ALIGN_TOLERANCE = 0.25;

/**
 * Whole steps from `fromSec` to `toSec` at `bpm`, or null when `toSec` is not on a step
 * boundary of a loop whose step sits at `fromSec` (within STEP_ALIGN_TOLERANCE).
 */
export function stepsBetween(fromSec: number, toSec: number, bpm: number): number | null {
  const steps = (toSec - fromSec) / stepDurationSec(bpm);
  if (!Number.isFinite(steps)) return null;
  const whole = Math.round(steps);
  return Math.abs(steps - whole) <= STEP_ALIGN_TOLERANCE ? whole + 0 : null;
}

function stepDurationSec(bpm: number): number {
  return loopDurationSec(bpm) / STEPS;
}
