import type { MixTrackId } from "@beatroom/shared";

/**
 * Tunable scoring weights and healthy ranges in one file (plan §7, guide §5.6).
 */
export const SCORING_CONFIG = {
  weights: {
    groove: 25,
    density: 20,
    syncopation: 15,
    variety: 20,
    theme: 20,
  },
  blend: {
    algorithm: 0.6,
    vote: 0.4,
  },
  densityRanges: {
    kick: { min: 0.15, max: 0.4 },
    snare: { min: 0.1, max: 0.25 },
    hat: { min: 0.25, max: 0.75 },
    clap: { min: 0.1, max: 0.5 },
    bass: { min: 0.1, max: 0.5 },
    synth: { min: 0.1, max: 0.5 },
    keys: { min: 0.1, max: 0.5 }, // "others" (plan §7)
  } satisfies Record<MixTrackId, { min: number; max: number }>,
  syncopation: {
    min: 0.2,
    max: 0.5,
  },
  variety: {
    targetActiveTracks: 4,
  },
  groove: {
    strongBeats: [4, 8, 12] as const, // 1-based steps 5, 9, 13
    backbeats: [4, 12] as const, // 1-based steps 5, 13
  },
} as const;
