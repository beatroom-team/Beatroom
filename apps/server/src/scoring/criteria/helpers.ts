import { keysPattern, KEYS_TRACK_ID, type Grid, type MixTrackId } from "@beatroom/shared";

/** What scoring needs from a track: its id, step occupancy and whether it is muted. */
export type ScoredTrack = {
  id: MixTrackId;
  pattern: (string | null)[];
  muted: boolean;
};

/** Every track of a grid as scoring sees it: the drum tracks, then keys by step (plan §7). */
export function scoredTracksOf(grid: Grid): ScoredTrack[] {
  const keys: ScoredTrack = {
    id: KEYS_TRACK_ID,
    pattern: keysPattern(grid.keys.notes),
    muted: grid.keys.muted,
  };
  return [...grid.tracks, keys];
}

/** Returns non-muted tracks that have at least one active step, keys included. */
export function activeTracksOf(grid: Grid): ScoredTrack[] {
  return scoredTracksOf(grid).filter(
    (track) => !track.muted && track.pattern.some((step) => step !== null),
  );
}

export function isStepOn(track: ScoredTrack | undefined, index: number): boolean {
  if (!track || track.muted) return false;
  return track.pattern[index] !== null && track.pattern[index] !== undefined;
}

export function roundScore(value: number): number {
  return Math.round(value * 100) / 100;
}
