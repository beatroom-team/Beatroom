/**
 * Pure planning for the WAV export (#60, guide §7): how long the offline render is and at
 * which tempo. No Tone.js here.
 */
import { loopDurationSec, revealLoops } from "@beatroom/shared";
import { clampTransportBpm, type SequencerGrid } from "./sequencer";
import { REVERB_DECAY_SEC, type MixValues } from "./trackMix";

/**
 * The grid the export reads: patterns and notes with each track's mix. The store's
 * `RoomGrid` and the shared `Grid` both fit, so callers pass what the screen shows.
 */
export interface ExportGrid extends SequencerGrid {
  tracks: readonly ({ id: string; pattern: readonly (string | null)[] } & MixValues)[];
  keys?: { notes: readonly { step: number; pitch: number }[] } & MixValues;
}

/** What to export: a grid at a tempo, for `loops` whole loops (default: `revealLoops`). */
export interface ExportBeat {
  bpm: number;
  grid: ExportGrid;
  loops?: number;
}

export const EXPORT_SAMPLE_RATE = 44_100;
/** Stereo: the shared reverb spreads the sound across both channels. */
export const EXPORT_CHANNELS = 2;
/**
 * Silence after the last loop so the effects ring out instead of being cut: the reverb's
 * decay, plus a second for the delay repeats (feedback 0.35 is under -36 dB after four
 * repeats, 2 s even at 60 BPM's half-second eighth) and the keys' 0.8 s release.
 */
export const EXPORT_TAIL_SEC = REVERB_DECAY_SEC + 1;

export interface ExportPlan {
  bpm: number;
  loops: number;
  /** Where the music stops: steps at or after this time are not played. */
  loopsSec: number;
  /** The whole render, music plus tail, on a whole number of samples. */
  durationSec: number;
  lengthSamples: number;
}

/**
 * The render for `beat`: its bpm clamped to the Transport's range, whole loops (at least
 * 15 s and never fewer than 2, as in Reveal), plus the tail. The length is rounded up to a
 * whole number of samples: an OfflineAudioContext length must be an integer, and Safari
 * and Firefox reject one that is not. Throws a readable Error for a bpm that is not a number.
 */
export function planExport(beat: ExportBeat): ExportPlan {
  const bpm = clampTransportBpm(beat.bpm);
  if (bpm === null) throw new Error("The beat's tempo is not a number, so it can't be exported.");
  const loops =
    beat.loops !== undefined && Number.isInteger(beat.loops) && beat.loops > 0
      ? beat.loops
      : revealLoops(bpm);
  const loopsSec = loops * loopDurationSec(bpm);
  const lengthSamples = Math.ceil((loopsSec + EXPORT_TAIL_SEC) * EXPORT_SAMPLE_RATE);
  return { bpm, loops, loopsSec, durationSec: lengthSamples / EXPORT_SAMPLE_RATE, lengthSamples };
}
