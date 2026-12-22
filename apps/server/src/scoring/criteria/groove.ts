import { STEPS, type Grid } from "@beatroom/shared";
import { SCORING_CONFIG } from "../config.js";
import { isStepOn, roundScore, type ScoredTrack } from "./helpers.js";

function trackDensity(track: ScoredTrack | undefined): number {
  if (!track || track.muted) return 0;
  return track.pattern.filter((step) => step !== null).length / STEPS;
}

function isValidBackbeatTrack(track: ScoredTrack | undefined): boolean {
  if (!track || track.muted) return false;
  if (trackDensity(track) > SCORING_CONFIG.groove.maxTrackDensity) return false;
  const hitsBackbeat = SCORING_CONFIG.groove.backbeats.some((idx) => isStepOn(track, idx));
  if (!hitsBackbeat) return false;
  // Stomping on all 4 downbeats (1, 5, 9, 13) copies a four-on-the-floor kick instead of accenting the backbeat.
  const stompsAllDownbeats = SCORING_CONFIG.groove.downbeats.every((idx) => isStepOn(track, idx));
  return !stompsAllDownbeats;
}

/**
 * Groove criterion (plan §7, max 25 pts):
 * - Kick on step 1 (index 0) and at least one other strong beat (steps 5, 9, 13 -> indices 4, 8, 12),
 *   provided the kick track is not over-dense spam (> maxTrackDensity).
 * - Snare or clap accenting step 5 and/or 13 (indices 4 and/or 12) without spamming > maxTrackDensity
 *   or stomping identically on all 4 downbeats.
 */
export function scoreGroove(grid: Grid): number {
  const max = SCORING_CONFIG.weights.groove;
  const half = max / 2;

  const kick = grid.tracks.find((t) => t.id === "kick");
  const snare = grid.tracks.find((t) => t.id === "snare");
  const clap = grid.tracks.find((t) => t.id === "clap");

  let kickScore = 0;
  if (trackDensity(kick) <= SCORING_CONFIG.groove.maxTrackDensity) {
    const kickOnOne = isStepOn(kick, 0);
    const kickOnOtherStrong = SCORING_CONFIG.groove.strongBeats.some((idx) => isStepOn(kick, idx));

    if (kickOnOne && kickOnOtherStrong) {
      kickScore = half;
    } else if (kickOnOne || kickOnOtherStrong) {
      kickScore = half / 2;
    }
  }

  const backbeatHit = isValidBackbeatTrack(snare) || isValidBackbeatTrack(clap);
  const backbeatScore = backbeatHit ? half : 0;

  return roundScore(kickScore + backbeatScore);
}
