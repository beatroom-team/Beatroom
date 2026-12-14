import { describe, expect, it } from "vitest";
import { DEFAULT_EFFECTS, DEFAULT_VOLUME, STEPS, TRACK_IDS } from "./constants.js";
import { createEmptyGrid, createEmptyTrack, gridIdsForMode } from "./model.js";

describe("createEmptyTrack", () => {
  it("builds a track with default sample path, mix and 16 null steps", () => {
    const track = createEmptyTrack("kick");
    expect(track).toEqual({
      id: "kick",
      sample: "/samples/kick.wav",
      pattern: Array<string | null>(STEPS).fill(null),
      volume: DEFAULT_VOLUME,
      muted: false,
      effects: { ...DEFAULT_EFFECTS },
    });
  });
});

describe("createEmptyGrid", () => {
  it("creates one empty track per TRACK_IDS entry", () => {
    const grid = createEmptyGrid();
    expect(grid.tracks).toHaveLength(TRACK_IDS.length);
    expect(grid.tracks.map((t) => t.id)).toEqual([...TRACK_IDS]);

    for (const track of grid.tracks) {
      expect(track.pattern).toHaveLength(STEPS);
      expect(track.pattern.every((step) => step === null)).toBe(true);
      expect(track.sample).toBe(`/samples/${track.id}.wav`);
    }
  });

  it("returns independent mutable arrays and objects on each call", () => {
    const first = createEmptyGrid();
    const second = createEmptyGrid();

    first.tracks[0]!.pattern[0] = "user-1";
    first.tracks[0]!.effects.reverbWet = 0.5;

    expect(second.tracks[0]!.pattern[0]).toBeNull();
    expect(second.tracks[0]!.effects.reverbWet).toBe(0);
  });
});

describe("gridIdsForMode", () => {
  it("returns main for shared-grid modes and A/B for competitive modes", () => {
    expect(gridIdsForMode("jam")).toEqual(["main"]);
    expect(gridIdsForMode("chaos")).toEqual(["main"]);
    expect(gridIdsForMode("duel")).toEqual(["A", "B"]);
    expect(gridIdsForMode("team")).toEqual(["A", "B"]);
  });
});
