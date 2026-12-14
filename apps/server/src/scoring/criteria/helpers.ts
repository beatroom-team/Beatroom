import type { Grid, Track } from "@beatroom/shared";

/** Returns non-muted tracks that have at least one active step. */
export function activeTracksOf(grid: Grid): Track[] {
  return grid.tracks.filter((track) => !track.muted && track.pattern.some((step) => step !== null));
}

export function isStepOn(track: Track | undefined, index: number): boolean {
  if (!track || track.muted) return false;
  return track.pattern[index] !== null && track.pattern[index] !== undefined;
}

export function roundScore(value: number): number {
  return Math.round(value * 100) / 100;
}
