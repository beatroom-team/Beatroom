import { createEmptyGrid, type RoomStatePayload } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import {
  TRACK_IDS,
  createRoomState,
  roomReducer,
  roomStateFromPayload,
  transportStatus,
  type RoomState,
  presenceUser,
} from "./roomState";

const jam = () => createRoomState({ code: "k7x2mq", mode: "jam" });
const track = (s: RoomState, id: string, grid: "main" | "A" | "B" = "main") =>
  s.grids[grid]!.tracks.find((t) => t.id === id)!;

describe("createRoomState", () => {
  it("starts stopped at 120 BPM with six empty 32-step tracks", () => {
    const state = jam();
    expect(state).toMatchObject({ bpm: 120, version: 0, users: [] });
    expect(state.transport).toEqual({ playing: false, startAt: null });
    expect(state.grids.main!.tracks.map((t) => t.id)).toEqual([...TRACK_IDS]);
    for (const t of state.grids.main!.tracks) {
      expect(t.pattern).toEqual(Array(32).fill(null));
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
    expect(toggle("main", "kick", 32)).toBe(state);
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

describe("roomStateFromPayload", () => {
  const grid = createEmptyGrid();
  grid.tracks[0]!.pattern[2] = "u-ben";
  grid.tracks[4]!.volume = -8;
  grid.tracks[4]!.effects.reverbWet = 0.5;
  const payload: RoomStatePayload = {
    code: "k7x2mq",
    mode: "duel",
    maxPlayers: 2,
    bpm: 132,
    grids: { A: grid },
    transport: { playing: true, startAt: 4_000 },
    users: [
      { id: "u-arda", nickname: "Arda", color: "#ff5d73", role: "player", side: "A", ready: true },
      { id: "u-jury", nickname: "Jury", color: "#4dd4ac", role: "spectator" },
    ],
    version: 12,
    selfId: "u-arda",
  };

  it("keeps the room's code, mode, bpm, transport and version", () => {
    expect(roomStateFromPayload(payload)).toMatchObject({
      code: "k7x2mq",
      mode: "duel",
      bpm: 132,
      transport: { playing: true, startAt: 4_000 },
      version: 12,
    });
  });

  it("maps only the grids the server sent, track by track", () => {
    const { grids } = roomStateFromPayload(payload);
    expect(Object.keys(grids)).toEqual(["A"]);
    const tracks = grids.A!.tracks;
    expect(tracks.map((t) => t.id)).toEqual(TRACK_IDS);
    expect(tracks[0]!.pattern[2]).toBe("u-ben");
    expect(tracks[4]).toEqual({
      id: "bass",
      pattern: Array<null>(32).fill(null),
      volume: -8,
      muted: false,
      effects: { filterFreq: 18_000, reverbWet: 0.5, delayWet: 0 },
    });
  });

  it("copies arrays so the payload can't change the store", () => {
    const tracks = roomStateFromPayload(payload).grids.A!.tracks;
    expect(tracks[0]!.pattern).not.toBe(grid.tracks[0]!.pattern);
    expect(tracks[0]!.effects).not.toBe(grid.tracks[0]!.effects);
  });

  it("maps users, keeping a match seat only when the server set one (#41)", () => {
    expect(roomStateFromPayload(payload).users).toStrictEqual([
      { id: "u-arda", nickname: "Arda", color: "#ff5d73", role: "player", side: "A", ready: true },
      { id: "u-jury", nickname: "Jury", color: "#4dd4ac", role: "spectator" },
    ]);
  });
});

describe("keys in the room state (#122)", () => {
  const keys = (s: RoomState) => s.grids.main!.keys;

  it("gives every grid an empty keys track", () => {
    expect(keys(jam())).toEqual({
      id: "keys",
      notes: [],
      volume: 0,
      muted: false,
      effects: { filterFreq: 18_000, reverbWet: 0, delayWet: 0 },
    });
    const duel = createRoomState({ code: "k7x2mq", mode: "duel" });
    expect(duel.grids.A!.keys.notes).toEqual([]);
    expect(duel.grids.B!.keys).not.toBe(duel.grids.A!.keys);
  });

  it("sets notes on and off, keeping the drum tracks by reference", () => {
    const start = jam();
    const on = roomReducer(start, {
      type: "setNote",
      gridId: "main",
      step: 4,
      pitch: 67,
      on: true,
      userId: "u-arda",
    });
    expect(keys(on).notes).toEqual([{ step: 4, pitch: 67, by: "u-arda" }]);
    expect(on.version).toBe(1);
    expect(on.grids.main!.tracks).toBe(start.grids.main!.tracks);

    const off = roomReducer(on, {
      type: "setNote",
      gridId: "main",
      step: 4,
      pitch: 67,
      on: false,
      userId: "x",
    });
    expect(keys(off).notes).toEqual([]);
  });

  it("ignores a fourth note on a step, steps out of range and unchanged notes", () => {
    let s = jam();
    for (const pitch of [60, 64, 67]) {
      s = roomReducer(s, {
        type: "setNote",
        gridId: "main",
        step: 0,
        pitch,
        on: true,
        userId: "u",
      });
    }
    for (const action of [
      { step: 0, pitch: 71, on: true },
      { step: 32, pitch: 60, on: true },
      { step: 1, pitch: 60, on: false },
    ]) {
      expect(roomReducer(s, { type: "setNote", gridId: "main", userId: "u", ...action })).toBe(s);
    }
  });

  it("patches the keys mix with setTrack and keeps the drum tracks", () => {
    const start = jam();
    const next = roomReducer(start, {
      type: "setTrack",
      gridId: "main",
      trackId: "keys",
      patch: { muted: true, effects: { delayWet: 0.3 } },
    });
    expect(keys(next)).toMatchObject({ muted: true, effects: { delayWet: 0.3, reverbWet: 0 } });
    expect(next.grids.main!.tracks).toBe(start.grids.main!.tracks);
  });

  it("keeps keys when a drum track changes", () => {
    const start = jam();
    const next = roomReducer(start, {
      type: "setTrack",
      gridId: "main",
      trackId: "kick",
      patch: { volume: -3 },
    });
    expect(next.grids.main!.keys).toBe(start.grids.main!.keys);
  });

  it("copies the server's keys track", () => {
    const grid = createEmptyGrid();
    grid.keys.notes.push({ step: 1, pitch: 62, by: "u-ben" });
    grid.keys.volume = -4;
    const payload: RoomStatePayload = {
      code: "k7x2mq",
      mode: "jam",
      maxPlayers: 2,
      bpm: 120,
      grids: { main: grid },
      transport: { playing: false, startAt: null },
      users: [],
      version: 1,
      selfId: "u-arda",
    };
    const mapped = roomStateFromPayload(payload).grids.main!.keys;
    expect(mapped).toMatchObject({
      id: "keys",
      volume: -4,
      notes: [{ step: 1, pitch: 62, by: "u-ben" }],
    });
    expect(mapped.notes).not.toBe(grid.keys.notes);
    expect(mapped.notes[0]).not.toBe(grid.keys.notes[0]);
  });
});

describe("presenceUser (#176)", () => {
  const base = { id: "u1", nickname: "Kit", color: "#e0805f", role: "player" as const };

  it("keeps a signed-in seat's profile picture", () => {
    expect(presenceUser({ ...base, avatar: { kind: "preset", id: "mic" } })).toEqual({
      ...base,
      avatar: { kind: "preset", id: "mic" },
    });
  });

  it("adds no avatar for a guest", () => {
    expect(presenceUser(base)).not.toHaveProperty("avatar");
  });
});
