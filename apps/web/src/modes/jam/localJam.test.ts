import { describe, expect, it } from "vitest";
import { JAM_TRACK_IDS, createLocalJam, localJamReducer, type LocalJamState } from "./localJam";

const kick = (s: LocalJamState) => s.tracks.find((t) => t.id === "kick")!;

describe("createLocalJam", () => {
  it("starts stopped at 120 BPM with six empty 16-step tracks", () => {
    const state = createLocalJam();
    expect(state.bpm).toBe(120);
    expect(state.transport).toBe("stopped");
    expect(state.tracks.map((t) => t.id)).toEqual([...JAM_TRACK_IDS]);
    for (const track of state.tracks) {
      expect(track.pattern).toHaveLength(16);
      expect(track.pattern.every((v) => v === null)).toBe(true);
    }
  });
});

describe("localJamReducer", () => {
  it("toggles a step on with the author and off again", () => {
    const on = localJamReducer(createLocalJam(), {
      type: "toggleStep",
      trackId: "kick",
      step: 4,
      userId: "me",
    });
    expect(kick(on).pattern[4]).toBe("me");
    const off = localJamReducer(on, { type: "toggleStep", trackId: "kick", step: 4, userId: "me" });
    expect(kick(off).pattern[4]).toBeNull();
  });

  it("leaves other tracks untouched (same object) so memoized rows skip rendering", () => {
    const before = createLocalJam();
    const after = localJamReducer(before, {
      type: "toggleStep",
      trackId: "kick",
      step: 0,
      userId: "me",
    });
    expect(after.tracks[1]).toBe(before.tracks[1]);
  });

  it("ignores unknown tracks and out-of-range steps", () => {
    const state = createLocalJam();
    expect(
      localJamReducer(state, { type: "toggleStep", trackId: "cowbell", step: 0, userId: "me" }),
    ).toBe(state);
    expect(
      localJamReducer(state, { type: "toggleStep", trackId: "kick", step: 16, userId: "me" }),
    ).toBe(state);
    expect(
      localJamReducer(state, { type: "toggleStep", trackId: "kick", step: -1, userId: "me" }),
    ).toBe(state);
  });

  it("clamps BPM to 60–180", () => {
    const state = createLocalJam();
    expect(localJamReducer(state, { type: "setBpm", bpm: 300 }).bpm).toBe(180);
    expect(localJamReducer(state, { type: "setBpm", bpm: 95 }).bpm).toBe(95);
    expect(localJamReducer(state, { type: "setBpm", bpm: Number.NaN })).toBe(state);
  });

  it("applies set-track patches, merging effects", () => {
    let state = createLocalJam();
    state = localJamReducer(state, {
      type: "setTrack",
      trackId: "kick",
      patch: { volume: -12, muted: true },
    });
    state = localJamReducer(state, {
      type: "setTrack",
      trackId: "kick",
      patch: { effects: { reverbWet: 0.3 } },
    });
    expect(kick(state)).toMatchObject({
      volume: -12,
      muted: true,
      effects: { filterFreq: 18_000, reverbWet: 0.3, delayWet: 0 },
    });
  });

  it("plays and stops", () => {
    const playing = localJamReducer(createLocalJam(), { type: "play" });
    expect(playing.transport).toBe("playing");
    expect(localJamReducer(playing, { type: "play" })).toBe(playing);
    expect(localJamReducer(playing, { type: "stop" }).transport).toBe("stopped");
  });
});
