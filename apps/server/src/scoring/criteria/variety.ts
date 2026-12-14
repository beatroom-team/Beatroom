import type { Grid } from "@beatroom/shared";
import { SCORING_CONFIG } from "../config.js";
import { activeTracksOf, roundScore } from "./helpers.js";

/**
 * Variety criterion (plan §7, max 20 pts):
 * Number of active tracks (up to 4 counts fully) and how many have distinct rhythmic patterns.
 */
export function scoreVariety(grid: Grid): number {
  const active = activeTracksOf(grid);
  if (active.length === 0) return 0;

  const half = SCORING_CONFIG.weights.variety / 2;
  const countPart = half * Math.min(1, active.length / SCORING_CONFIG.variety.targetActiveTracks);

  const uniqueMasks = new Set(
    active.map((track) => track.pattern.map((step) => (step !== null ? "1" : "0")).join("")),
  );
  const distinctPart = half * (uniqueMasks.size / active.length);

  return roundScore(countPart + distinctPart);
}
