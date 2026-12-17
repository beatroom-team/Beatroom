/**
 * Pure helpers for the AudioEngine (guide §3 "pure core, thin shell"; guide §7). No Tone.js here.
 */
import { BPM_MAX, BPM_MIN, STEPS, TRACK_IDS } from "@beatroom/shared";

export type TrackId = (typeof TRACK_IDS)[number];

/** The values the 32-step Tone.Sequence walks through: 0..STEPS - 1. */
export const STEP_INDICES: readonly number[] = Array.from({ length: STEPS }, (_, i) => i);

/**
 * Smallest delay before a Transport start, in seconds. A start whose shared moment has
 * already passed still starts cleanly a little later instead of in the past.
 * Late joiners get the right loop position from clock sync (#30), not from this.
 */
export const MIN_START_LEAD_SEC = 0.05;

/** Lead for a late join: start this far ahead, at the position the loop will be in then (plan §8). */
export const LATE_JOIN_LEAD_SEC = 0.1;

/** Sample URL per track, served from apps/web/public/samples/ (plan §9.1 `Track.sample`). */
export function sampleUrls(): ReadonlyMap<TrackId, string> {
  return new Map(TRACK_IDS.map((id) => [id, `/samples/${id}.wav`]));
}

/** The grid shape the sequencer reads: track ids and patterns (author userId or null). */
export interface SequencerGrid {
  tracks: readonly { id: string; pattern: readonly (string | null)[] }[];
  /** The keys track's notes (plan §2.4), when the grid has one. */
  keys?: { notes: readonly { step: number; pitch: number }[] };
}

/** Ids of the tracks that sound on `step`. A missing grid sounds nothing. */
export function tracksToTrigger(grid: SequencerGrid | undefined, step: number): string[] {
  if (!grid) return [];
  return grid.tracks.filter((t) => (t.pattern[step] ?? null) !== null).map((t) => t.id);
}

/** Keys pitches (MIDI) that sound on `step`, low to high, each once. */
export function pitchesToPlay(grid: SequencerGrid | undefined, step: number): number[] {
  const notes = grid?.keys?.notes ?? [];
  const pitches = new Set(notes.filter((n) => n.step === step).map((n) => n.pitch));
  return [...pitches].sort((a, b) => a - b);
}

/** Frequency in Hz of a MIDI note (A4 = 69 = 440 Hz, equal temperament). */
export function midiToHz(pitch: number): number {
  return 440 * 2 ** ((pitch - 69) / 12);
}

/**
 * Seconds from `nowMs` until `startAtMs` (both ms on the same clock), never less than
 * `minLeadSec`, so a start in the past or right now is pushed just ahead.
 */
export function startDelaySec(
  startAtMs: number,
  nowMs: number,
  minLeadSec = MIN_START_LEAD_SEC,
): number {
  const delay = (startAtMs - nowMs) / 1000;
  return Number.isFinite(delay) ? Math.max(minLeadSec, delay) : minLeadSec;
}

/** Clamps a tempo to BPM_MIN..BPM_MAX; null for a value that is not a finite number. */
export function clampTransportBpm(bpm: number): number | null {
  if (!Number.isFinite(bpm)) return null;
  return Math.min(BPM_MAX, Math.max(BPM_MIN, bpm));
}
