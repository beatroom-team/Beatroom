import type { Constraint, Grid, Theme } from "@beatroom/shared";
import { SCORING_CONFIG } from "../config.js";
import { activeTracksOf, isStepOn, roundScore, scoredTracksOf } from "./helpers.js";

function satisfiesConstraint(grid: Grid, constraint: Constraint): boolean {
  if (constraint.kind === "maxTracks") {
    return activeTracksOf(grid).length <= constraint.value;
  }

  if (constraint.kind === "forbidTrack") {
    const track = scoredTracksOf(grid).find((t) => t.id === constraint.trackId);
    if (!track || track.muted) return true;
    return track.pattern.every((step) => step === null);
  }

  // requireStep: target track must be unmuted and have all required steps active.
  const track = scoredTracksOf(grid).find((t) => t.id === constraint.trackId);
  return constraint.steps.every((step) => isStepOn(track, step));
}

/**
 * Theme compliance criterion (plan §7, max 20 pts):
 * Fraction of round constraints (including target BPM) satisfied by the final pattern.
 */
export function scoreTheme(grid: Grid, theme: Theme, bpm: number): number {
  const checks: boolean[] = [bpm === theme.bpm];
  for (const constraint of theme.constraints) {
    checks.push(satisfiesConstraint(grid, constraint));
  }

  const passed = checks.filter(Boolean).length;
  return roundScore(SCORING_CONFIG.weights.theme * (passed / checks.length));
}
