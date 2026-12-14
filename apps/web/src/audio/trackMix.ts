/**
 * Pure helpers for the per-track mix (#14, guide §7, plan §9.1). No Tone.js here.
 */
import {
  DEFAULT_EFFECTS,
  DEFAULT_VOLUME,
  FILTER_MAX_HZ,
  FILTER_MIN_HZ,
  VOLUME_MAX,
  VOLUME_MIN,
  WET_MAX,
  WET_MIN,
} from "@beatroom/shared";

/** The mix fields of a track (plan §9.1 `Track`): volume in dB, mute and effects. */
export interface MixValues {
  volume: number;
  muted: boolean;
  effects: { filterFreq: number; reverbWet: number; delayWet: number };
}

/** A partial mix update, shaped like the `set-track` patch (plan §10.2). */
export interface MixPatch {
  volume?: number;
  muted?: boolean;
  effects?: Partial<MixValues["effects"]>;
}

export const DEFAULT_MIX: MixValues = {
  volume: DEFAULT_VOLUME,
  muted: false,
  effects: { ...DEFAULT_EFFECTS },
};

/** Ramp time for volume, filter and send changes: short enough to feel instant, long enough not to click. */
export const MIX_RAMP_SEC = 0.03;
/** Shared reverb tail length in seconds. */
export const REVERB_DECAY_SEC = 2;
/** Shared delay feedback: a few audible repeats. */
export const DELAY_FEEDBACK = 0.35;

function clamp(value: number, min: number, max: number, fallback: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

/**
 * The mix fields of `mix`, clamped to the shared ranges. A value that is not a finite
 * number falls back to its default (DEFAULT_VOLUME / DEFAULT_EFFECTS).
 */
export function clampTrackMix(mix: MixValues): MixValues {
  return {
    volume: clamp(mix.volume, VOLUME_MIN, VOLUME_MAX, DEFAULT_VOLUME),
    muted: mix.muted,
    effects: {
      filterFreq: clamp(
        mix.effects.filterFreq,
        FILTER_MIN_HZ,
        FILTER_MAX_HZ,
        DEFAULT_EFFECTS.filterFreq,
      ),
      reverbWet: clamp(mix.effects.reverbWet, WET_MIN, WET_MAX, DEFAULT_EFFECTS.reverbWet),
      delayWet: clamp(mix.effects.delayWet, WET_MIN, WET_MAX, DEFAULT_EFFECTS.delayWet),
    },
  };
}

/** `mix` with `patch` applied (not clamped). */
export function applyMixPatch(mix: MixValues, patch: MixPatch): MixValues {
  return {
    volume: patch.volume ?? mix.volume,
    muted: patch.muted ?? mix.muted,
    effects: { ...mix.effects, ...patch.effects },
  };
}

/** The mix fields that differ from `prev` to `next`, or null when nothing changed. */
export function mixPatch(prev: MixValues, next: MixValues): MixPatch | null {
  const patch: MixPatch = {};
  if (next.volume !== prev.volume) patch.volume = next.volume;
  if (next.muted !== prev.muted) patch.muted = next.muted;
  const effects: MixPatch["effects"] = {};
  for (const key of ["filterFreq", "reverbWet", "delayWet"] as const) {
    if (next.effects[key] !== prev.effects[key]) effects[key] = next.effects[key];
  }
  if (Object.keys(effects).length > 0) patch.effects = effects;
  return Object.keys(patch).length > 0 ? patch : null;
}

/** An eighth note in seconds at `bpm`: the shared delay's tempo-synced time ("8n"). */
export function eighthNoteSec(bpm: number): number {
  return 30 / bpm;
}
