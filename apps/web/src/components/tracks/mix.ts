/**
 * Track mix limits and value helpers.
 * Ranges for bpm and volume come from plan §9.1. TODO(#5): move these limits to
 * @beatroom/shared constants so the server validates against the same values.
 * The filter range is not in the plan yet; 80 Hz–18 kHz is a placeholder.
 */
export const BPM_MIN = 60;
export const BPM_MAX = 180;
export const VOLUME_MIN_DB = -40;
export const VOLUME_MAX_DB = 6;
export const FILTER_MIN_HZ = 80;
export const FILTER_MAX_HZ = 18_000;

/** The mixer-relevant parts of a track (plan §9.1 `Track`). */
export interface TrackMix {
  id: string;
  volume: number;
  muted: boolean;
  effects: { filterFreq: number; reverbWet: number; delayWet: number };
}

/** A partial update, shaped like the `set-track` patch (plan §10.2). */
export interface TrackPatch {
  volume?: number;
  muted?: boolean;
  effects?: Partial<TrackMix["effects"]>;
}

/** Clamps and rounds a BPM to a whole number in [BPM_MIN, BPM_MAX]; NaN returns null. */
export function clampBpm(value: number): number | null {
  if (!Number.isFinite(value)) return null;
  return Math.min(BPM_MAX, Math.max(BPM_MIN, Math.round(value)));
}

/** Filter frequency (Hz) → 0–1 on a log scale, so the knob feels even across octaves. */
export function freqToNorm(hz: number): number {
  const clamped = Math.min(FILTER_MAX_HZ, Math.max(FILTER_MIN_HZ, hz));
  return Math.log(clamped / FILTER_MIN_HZ) / Math.log(FILTER_MAX_HZ / FILTER_MIN_HZ);
}

/** 0–1 → filter frequency (Hz), rounded to a whole Hz. Inverse of `freqToNorm`. */
export function normToFreq(norm: number): number {
  const n = Math.min(1, Math.max(0, norm));
  return Math.round(FILTER_MIN_HZ * (FILTER_MAX_HZ / FILTER_MIN_HZ) ** n);
}

/** "1.2 kHz", "480 Hz". */
export function formatHz(hz: number): string {
  return hz >= 1000 ? `${(hz / 1000).toFixed(1)} kHz` : `${Math.round(hz)} Hz`;
}

/** "+3 dB", "−12 dB", "0 dB" (with a real minus sign). */
export function formatDb(db: number): string {
  const rounded = Math.round(db);
  if (rounded === 0) return "0 dB";
  return rounded > 0 ? `+${rounded} dB` : `−${Math.abs(rounded)} dB`;
}

/** "35%". */
export function formatPercent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}
