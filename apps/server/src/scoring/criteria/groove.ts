import type { Grid } from "@beatroom/shared";
import { SCORING_CONFIG } from "../config.js";
import { isStepOn, roundScore } from "./helpers.js";

/**
 * Groove criterion (plan §7, max 25 pts):
 * - Kick on step 1 (index 0) and at least one other strong beat (steps 5, 9, 13 -> indices 4, 8, 12)
 * - Snare or clap on step 5 and/or 13 (indices 4 and/or 12)
 */
export function scoreGroove(grid: Grid): number {
  const max = SCORING_CONFIG.weights.groove;
  const half = max / 2;

  const kick = grid.tracks.find((t) => t.id === "kick");
  const snare = grid.tracks.find((t) => t.id === "snare");
  const clap = grid.tracks.find((t) => t.id === "clap");

  const kickOnOne = isStepOn(kick, 0);
  const kickOnOtherStrong = SCORING_CONFIG.groove.strongBeats.some((idx) => isStepOn(kick, idx));

  let kickScore = 0;
  if (kickOnOne && kickOnOtherStrong) {
    kickScore = half;
  } else if (kickOnOne || kickOnOtherStrong) {
    kickScore = half / 2;
  }

  const backbeatHit = SCORING_CONFIG.groove.backbeats.some(
    (idx) => isStepOn(snare, idx) || isStepOn(clap, idx),
  );
  const backbeatScore = backbeatHit ? half : 0;

  return roundScore(kickScore + backbeatScore);
}
