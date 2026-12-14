import { STEPS, type Grid } from "@beatroom/shared";
import { SCORING_CONFIG } from "../config.js";
import { activeTracksOf, roundScore } from "./helpers.js";

/**
 * Density balance criterion (plan §7, max 20 pts):
 * Share of active tracks whose note density falls in the healthy range for that instrument.
 */
export function scoreDensity(grid: Grid): number {
  const active = activeTracksOf(grid);
  if (active.length === 0) return 0;

  let healthy = 0;
  for (const track of active) {
    const notes = track.pattern.filter((step) => step !== null).length;
    const density = notes / STEPS;
    const range = SCORING_CONFIG.densityRanges[track.id];
    if (density >= range.min && density <= range.max) {
      healthy += 1;
    }
  }

  return roundScore(SCORING_CONFIG.weights.density * (healthy / active.length));
}
