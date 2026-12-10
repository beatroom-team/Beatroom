import { describe, expect, it } from "vitest";
import {
  TRACK_IDS,
  createRoomState,
  roomReducer,
  transportStatus,
  type RoomState,
} from "./roomState";

const jam = () => createRoomState({ code: "k7x2mq", mode: "jam" });
const track = (s: RoomState, id: string, grid: "main" | "A" | "B" = "main") =>
  s.grids[grid]!.tracks.find((t) => t.id === id)!;

describe("createRoomState", () => {
  it("starts stopped at 120 BPM with six empty 16-step tracks", () => {
    const state = jam();
    expect(state).toMatchObject({ bpm: 120, version: 0, users: [] });
    expect(state.transport).toEqual({ playing: false, startAt: null });
    expect(state.grids.main!.tracks.map((t) => t.id)).toEqual([...TRACK_IDS]);
    for (const t of state.grids.main!.tracks) {
      expect(t.pattern).toEqual(Array(16).fill(null));
    }
  });

  it("creates the grids each mode uses", () => {
    expect(Object.keys(jam().grids)).toEqual(["main"]);
    expect(Object.keys(createRoomState({ code: "x", mode: "chaos" }).grids)).toEqual(["main"]);
    expect(Object.keys(createRoomState({ code: "x", mode: "duel" }).grids)).toEqual(["A", "B"]);
    expect(Object.keys(createRoomState({ code: "x", mode: "team" }).grids)).toEqual(["A", "B"]);
  });
});

describe("roomReducer", () => {
  it("toggles a step on with the author and off again, bumping the version", () => {
    const on = roomReducer(jam(), {
      type: "toggleStep",
      gridId: "main",
      trackId: "kick",
      step: 4,
      userId: "me",
    });
    expect(track(on, "kick").pattern[4]).toBe("me");
    expect(on.version).toBe(1);

    const off = roomReducer(on, {
      type: "toggleStep",
      gridId: "main",
      trackId: "kick",
      step: 4,
      userId: "other",
    });
    expect(track(off, "kick").pattern[4]).toBeNull();
    expect(off.version).toBe(2);
  });

  it("keeps everything off the toggled step's path by reference", () => {
    const before = createRoomState({ code: "x", mode: "duel" });
    const after = roomReducer(before, {
      type: "toggleStep",
      gridId: "A",
      trackId: "kick",
      step: 0,
      userId: "me",
    });
    expect(after.grids.B).toBe(before.grids.B);
    expect(track(after, "snare", "A")).toBe(track(before, "snare", "A"));
    expect(track(after, "kick", "A")).not.toBe(track(before, "kick", "A"));
    expect(after.users).toBe(before.users);
  });

  it("ignores unknown grids, tracks and steps out of range without bumping", () => {
    const state = jam();
    const toggle = (gridId: "main" | "A", trackId: string, step: number) =>
      roomReducer(state, { type: "toggleStep", gridId, trackId, step, userId: "me" });
    expect(toggle("A", "kick", 0)).toBe(state);
    expect(toggle("main", "cowbell", 0)).toBe(state);
    expect(toggle("main", "kick", 16)).toBe(state);
    expect(toggle("main", "kick", -1)).toBe(state);
    expect(toggle("main", "kick", 1.5)).toBe(state);
  });

  it("clamps BPM and ignores invalid or unchanged values", () => {
    const state = jam();
    expect(roomReducer(state, { type: "setBpm", bpm: 300 }).bpm).toBe(180);
    expect(roomReducer(state, { type: "setBpm", bpm: 95 }).bpm).toBe(95);
    expect(roomReducer(state, { type: "setBpm", bpm: Number.NaN })).toBe(state);
    expect(roomReducer(state, { type: "setBpm", bpm: 120 })).toBe(state);
  });

  it("patches volume, mute and effects without dropping other effects", () => {
    let state = roomReducer(jam(), {
      type: "setTrack",
      gridId: "main",
      trackId: "snare",
      patch: { muted: true, effects: { reverbWet: 0.4 } },
    });
    state = roomReducer(state, {
      type: "setTrack",
      gridId: "main",
      trackId: "snare",
      patch: { volume: -12 },
    });
    expect(track(state, "snare")).toMatchObject({
      muted: true,
      volume: -12,
      effects: { filterFreq: 18_000, reverbWet: 0.4, delayWet: 0 },
    });
    expect(state.version).toBe(2);
  });

  it("plays with a start time and stops, ignoring repeats", () => {
    const playing = roomReducer(jam(), { type: "play", startAt: 1_000 });
    expect(playing.transport).toEqual({ playing: true, startAt: 1_000 });
    expect(roomReducer(playing, { type: "play", startAt: 2_000 })).toBe(playing);

    const stopped = roomReducer(playing, { type: "stop" });
    expect(stopped.transport).toEqual({ playing: false, startAt: null });
    expect(roomReducer(stopped, { type: "stop" })).toBe(stopped);
  });
});

describe("transportStatus", () => {
  it("is scheduled until the start time, then playing", () => {
    expect(transportStatus({ playing: false, startAt: null }, 0)).toBe("stopped");
    expect(transportStatus({ playing: true, startAt: 1_300 }, 1_000)).toBe("scheduled");
    expect(transportStatus({ playing: true, startAt: 1_000 }, 1_000)).toBe("playing");
    expect(transportStatus({ playing: true, startAt: null }, 1_000)).toBe("playing");
  });
});
