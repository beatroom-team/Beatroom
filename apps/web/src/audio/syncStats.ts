/**
 * Pure helpers for the dev-only sync debug overlay (guide §7 "Measure drift", #31).
 * No Tone.js here: the engine passes in Tone's clock readings.
 */
import { STEPS, loopDurationSec } from "@beatroom/shared";

/** Week 4 target for the gap between devices (plan §12). */
export const SYNC_TARGET_MS = 20;

/** What one `startAt()` decided. */
export interface StartRecord {
  /** The shared start moment, server ms. */
  startAtMs: number;
  /** The clock offset used for this start, ms. */
  offsetMs: number;
  /** The tempo the run started at. */
  bpm: number;
  /** The Tone time (s) the Transport was told to start at. */
  plannedToneSec: number;
  /** The same moment in server ms. */
  plannedServerMs: number;
  /** True when the moment had passed and the run joined at a loop position. */
  lateJoin: boolean;
  /** Transport position (s) the run started at; 0 for an on-time start. */
  positionSec: number;
}

/** The first step after a start, measured in the Sequence callback. */
export interface StepMeasure {
  step: number;
  /** The step's scheduled audio time, converted to server ms. */
  actualServerMs: number;
  /** Where that step belongs on the shared grid, server ms. */
  expectedServerMs: number;
  /** actual − expected, ms (positive = late). */
  errorMs: number;
}

/** AudioContext latencies in seconds; null when the browser doesn't report them. */
export interface Latencies {
  baseLatencySec: number | null;
  outputLatencySec: number | null;
}

export interface SyncStats extends Latencies {
  start: StartRecord | null;
  firstStep: StepMeasure | null;
}

export const EMPTY_SYNC_STATS: SyncStats = {
  start: null,
  firstStep: null,
  baseLatencySec: null,
  outputLatencySec: null,
};

/** An audio time (s on Tone's clock) as server ms: `now + offset + (time − toneNow) · 1000`. */
export function audioTimeToServerMs(
  audioTimeSec: number,
  toneNowSec: number,
  nowMs: number,
  offsetMs: number,
): number {
  return nowMs + offsetMs + (audioTimeSec - toneNowSec) * 1000;
}

/**
 * The server time `step` belongs at on the grid of a run started at `startAtMs`:
 * `startAt + k · stepMs` for the loop nearest `nearMs`, so a late join is compared with
 * the grid line it actually played.
 */
export function expectedStepServerMs(
  startAtMs: number,
  bpm: number,
  step: number,
  nearMs: number,
): number {
  const loopMs = loopDurationSec(bpm) * 1000;
  const stepOffsetMs = (step * loopMs) / STEPS;
  const loops = Math.round((nearMs - startAtMs - stepOffsetMs) / loopMs);
  return startAtMs + loops * loopMs + stepOffsetMs;
}

/** Measures one step: its actual server time against the shared grid. Null if not finite. */
export function measureStep(
  start: StartRecord,
  step: number,
  actualServerMs: number,
): StepMeasure | null {
  if (!Number.isFinite(start.startAtMs) || !Number.isFinite(actualServerMs)) return null;
  const expectedServerMs = expectedStepServerMs(start.startAtMs, start.bpm, step, actualServerMs);
  return { step, actualServerMs, expectedServerMs, errorMs: actualServerMs - expectedServerMs };
}

/** Within the drift target? */
export function withinTarget(errorMs: number, targetMs = SYNC_TARGET_MS): boolean {
  return Math.abs(errorMs) < targetMs;
}

const finiteOrNull = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

/**
 * `baseLatency` / `outputLatency` of an AudioContext; null for each one it lacks
 * (browsers differ: older Safari has no `outputLatency`).
 */
export function readLatencies(context: unknown): Latencies {
  if (typeof context !== "object" || context === null) {
    return { baseLatencySec: null, outputLatencySec: null };
  }
  return {
    baseLatencySec: "baseLatency" in context ? finiteOrNull(context.baseLatency) : null,
    outputLatencySec: "outputLatency" in context ? finiteOrNull(context.outputLatency) : null,
  };
}
