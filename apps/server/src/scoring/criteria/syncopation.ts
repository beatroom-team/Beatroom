import { STEPS, type Grid } from "@beatroom/shared";
import { SCORING_CONFIG } from "../config.js";
import { activeTracksOf, roundScore } from "./helpers.js";

/**
 * Syncopation criterion (plan §7, max 15 pts):
 * Share of notes on offbeat 16ths (1-based steps 2, 4, 6..32 -> odd 0-based indices).
 * Full points between 18% and 45% inclusive; linear falloff outside that band.
 * Tracks denser than `maxTrackDensity` (e.g. solid 16th-note spam) are excluded.
 */
export function scoreSyncopation(grid: Grid): number {
  const active = activeTracksOf(grid);
  const { min, max, maxTrackDensity } = SCORING_CONFIG.syncopation;
  let totalNotes = 0;
  let offbeatNotes = 0;

  for (const track of active) {
    const trackNotes = track.pattern.filter((step) => step !== null).length;
    if (trackNotes / STEPS > maxTrackDensity) continue;

    for (let i = 0; i < track.pattern.length; i += 1) {
      if (track.pattern[i] !== null) {
        totalNotes += 1;
        if (i % 2 === 1) {
          offbeatNotes += 1;
        }
      }
    }
  }

  if (totalNotes === 0) return 0;

  const ratio = offbeatNotes / totalNotes;
  const weight = SCORING_CONFIG.weights.syncopation;

  if (ratio >= min && ratio <= max) {
    return weight;
  }
  if (ratio < min) {
    return roundScore(weight * (ratio / min));
  }
  return roundScore(weight * Math.max(0, 1 - (ratio - max) / (1 - max)));
}
