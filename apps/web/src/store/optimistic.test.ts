import { describe, expect, it } from "vitest";
import {
  INITIAL_SYNC,
  applyLocalNote,
  applyLocalStep,
  applyLocalTrack,
  serverError,
  serverNoteChanged,
  serverStepChanged,
  serverTrackChanged,
  type SyncState,
} from "./optimistic";
import { createRoomState } from "./roomState";

const fresh = (): SyncState => ({
  ...createRoomState({ code: "k7x2mq", mode: "jam" }),
  ...INITIAL_SYNC,
});
const kick = (s: SyncState) => s.grids.main!.tracks.find((t) => t.id === "kick")!;
const bass = (s: SyncState) => s.grids.main!.tracks.find((t) => t.id === "bass")!;
const step = (over: Partial<Parameters<typeof serverStepChanged>[1]> = {}) => ({
  gridId: "main" as const,
  trackId: "kick",
  step: 0,
  value: true,
  version: 10,
  by: "me",
  ...over,
});

describe("applyLocalStep", () => {
  it("updates the grid at once and queues the previous value", () => {
    const { state, change } = applyLocalStep(fresh(), "main", "kick", 0, "me");
    expect(kick(state).pattern[0]).toBe("me");
    expect(change).toMatchObject({ kind: "step", step: 0, before: null, superseded: false });
    expect(state.pending).toHaveLength(1);
  });

  it("ignores invalid edits", () => {
    const s = fresh();
    expect(applyLocalStep(s, "main", "kick", 99, "me")).toEqual({ state: s, change: null });
    expect(applyLocalStep(s, "A", "kick", 0, "me").change).toBeNull();
  });
});

describe("serverStepChanged", () => {
  it("acknowledges our own echo and takes the server version", () => {
    const local = applyLocalStep(fresh(), "main", "kick", 0, "me").state;
    const next = serverStepChanged(local, step(), "me");
    expect(next.pending).toEqual([]);
    expect(kick(next).pattern[0]).toBe("me");
    expect(next.version).toBe(10);
  });

  it("applies other people's edits with their author", () => {
    const next = serverStepChanged(fresh(), step({ by: "ana" }), "me");
    expect(kick(next).pattern[0]).toBe("ana");
    const off = serverStepChanged(next, step({ by: "ana", value: false, version: 11 }), "me");
    expect(kick(off).pattern[0]).toBeNull();
  });

  it("lets the server win when someone else edits the same step", () => {
    const local = applyLocalStep(fresh(), "main", "kick", 0, "me").state;
    const next = serverStepChanged(local, step({ by: "ana", value: false }), "me");
    expect(kick(next).pattern[0]).toBeNull();
    expect(next.pending[0]?.superseded).toBe(true);
  });

  it("keeps showing a newer local edit while it is still in flight", () => {
    let s = applyLocalStep(fresh(), "main", "kick", 0, "me").state; // on
    s = applyLocalStep(s, "main", "kick", 0, "me").state; // off again
    s = serverStepChanged(s, step({ value: true }), "me"); // echo of the first
    expect(kick(s).pattern[0]).toBeNull();
    expect(s.pending).toHaveLength(1);
    s = serverStepChanged(s, step({ value: false, version: 11 }), "me");
    expect(kick(s).pattern[0]).toBeNull();
    expect(s.pending).toEqual([]);
  });
});

describe("serverError", () => {
  it("rolls back the oldest pending edit and reports it", () => {
    let s = applyLocalStep(fresh(), "main", "kick", 0, "me").state;
    s = applyLocalStep(s, "main", "kick", 4, "me").state;
    const next = serverError(s, { code: "FORBIDDEN", message: "Spectators can't edit" });
    expect(kick(next).pattern[0]).toBeNull();
    expect(kick(next).pattern[4]).toBe("me");
    expect(next.pending).toHaveLength(1);
    expect(next.rollback).toEqual({ id: 1, message: "Spectators can't edit" });
  });

  it("restores another author's step", () => {
    let s = serverStepChanged(fresh(), step({ by: "ana" }), "me");
    s = applyLocalStep(s, "main", "kick", 0, "me").state; // turn ana's step off
    const next = serverError(s, { code: "LOCKED", message: "Time is up" });
    expect(kick(next).pattern[0]).toBe("ana");
  });

  it("never rolls back over someone else's newer change", () => {
    let s = applyLocalStep(fresh(), "main", "kick", 0, "me").state;
    s = serverStepChanged(s, step({ by: "ana" }), "me");
    const next = serverError(s, { code: "LOCKED", message: "Time is up" });
    expect(kick(next).pattern[0]).toBe("ana");
    expect(next.pending).toEqual([]);
    expect(next.rollback).toBeNull();
  });

  it("does nothing with nothing pending", () => {
    const s = fresh();
    expect(serverError(s, { code: "X", message: "x" })).toBe(s);
  });
});

describe("set-track", () => {
  it("does not roll back fields someone else has since changed", () => {
    let s = applyLocalTrack(fresh(), "main", "bass", { volume: -6, muted: true }).state;
    s = serverTrackChanged(
      s,
      { gridId: "main", trackId: "bass", patch: { volume: -12 }, version: 3, by: "ana" },
      "me",
    );
    s = serverError(s, { code: "FORBIDDEN", message: "No" });
    expect(bass(s).volume).toBe(-12);
    expect(bass(s).muted).toBe(false);
  });

  it("drops a patch fully overwritten by someone else", () => {
    let s = applyLocalTrack(fresh(), "main", "bass", { volume: -6 }).state;
    s = serverTrackChanged(
      s,
      { gridId: "main", trackId: "bass", patch: { volume: -12 }, version: 3, by: "ana" },
      "me",
    );
    s = serverError(s, { code: "FORBIDDEN", message: "No" });
    expect(bass(s).volume).toBe(-12);
    expect(s.rollback).toBeNull();
  });

  it("applies the patch at once and rolls back only the patched fields", () => {
    let s = applyLocalTrack(fresh(), "main", "bass", {
      volume: -6,
      effects: { reverbWet: 0.4 },
    }).state;
    expect(bass(s).volume).toBe(-6);
    expect(bass(s).effects.reverbWet).toBe(0.4);
    s = serverTrackChanged(
      s,
      { gridId: "main", trackId: "bass", patch: { muted: true }, version: 3, by: "ana" },
      "me",
    );
    expect(bass(s).muted).toBe(true);
    s = serverError(s, { code: "FORBIDDEN", message: "No" });
    expect(bass(s).volume).toBe(0);
    expect(bass(s).effects).toEqual({ filterFreq: 18_000, reverbWet: 0, delayWet: 0 });
    // Ana's mute is hers: the rollback leaves it alone.
    expect(bass(s).muted).toBe(true);
  });

  it("acknowledges our own echo", () => {
    const local = applyLocalTrack(fresh(), "main", "bass", { muted: true }).state;
    const next = serverTrackChanged(
      local,
      { gridId: "main", trackId: "bass", patch: { muted: true }, version: 5, by: "me" },
      "me",
    );
    expect(next.pending).toEqual([]);
    expect(bass(next).muted).toBe(true);
    expect(next.version).toBe(5);
  });

  it("ignores unknown tracks", () => {
    expect(applyLocalTrack(fresh(), "main", "cowbell", { muted: true }).change).toBeNull();
  });
});

describe("set-note (#122)", () => {
  const notes = (s: SyncState) => s.grids.main!.keys.notes;
  const note = (over: Partial<Parameters<typeof serverNoteChanged>[1]> = {}) => ({
    gridId: "main" as const,
    step: 0,
    pitch: 60,
    on: true,
    version: 10,
    by: "me",
    ...over,
  });

  it("turns a note on at once with its author and queues what was there", () => {
    const { state, change } = applyLocalNote(fresh(), "main", 2, 64, "me");
    expect(notes(state)).toEqual([{ step: 2, pitch: 64, by: "me" }]);
    expect(change).toMatchObject({ kind: "note", step: 2, pitch: 64, before: null });

    const off = applyLocalNote(state, "main", 2, 64, "me");
    expect(notes(off.state)).toEqual([]);
    expect(off.change).toMatchObject({ kind: "note", before: "me" });
  });

  it("makes no change for a fourth note on a step or a missing grid", () => {
    let s = fresh();
    for (const pitch of [60, 64, 67]) s = applyLocalNote(s, "main", 0, pitch, "me").state;
    expect(applyLocalNote(s, "main", 0, 71, "me")).toEqual({ state: s, change: null });
    expect(applyLocalNote(s, "A", 0, 60, "me").change).toBeNull();
  });

  it("acknowledges our own echo and applies other people's notes", () => {
    const { state } = applyLocalNote(fresh(), "main", 0, 60, "me");
    const acked = serverNoteChanged(state, note(), "me");
    expect(acked.pending).toHaveLength(0);
    expect(acked.version).toBe(10);
    expect(notes(acked)).toEqual([{ step: 0, pitch: 60, by: "me" }]);

    const theirs = serverNoteChanged(
      acked,
      note({ step: 5, pitch: 67, by: "ben", version: 11 }),
      "me",
    );
    expect(notes(theirs)).toContainEqual({ step: 5, pitch: 67, by: "ben" });
  });

  it("lets the server win when someone else removes our note", () => {
    const { state } = applyLocalNote(fresh(), "main", 0, 60, "me");
    const after = serverNoteChanged(state, note({ on: false, by: "ben" }), "me");
    expect(notes(after)).toEqual([]);
    expect(after.pending[0]?.superseded).toBe(true);
  });

  it("rolls back a refused note, restoring the previous author", () => {
    const withBens = serverNoteChanged(fresh(), note({ by: "ben", version: 1 }), "me");
    const { state } = applyLocalNote(withBens, "main", 0, 60, "me"); // removes Ben's note
    expect(notes(state)).toEqual([]);
    const rolled = serverError(state, { code: "STEP_FULL", message: "Full" });
    expect(notes(rolled)).toEqual([{ step: 0, pitch: 60, by: "ben" }]);
    expect(rolled.rollback).toMatchObject({ message: "Full" });
  });

  it("set-track patches the keys mix and rolls it back", () => {
    const { state } = applyLocalTrack(fresh(), "main", "keys", { volume: -9 });
    expect(state.grids.main!.keys.volume).toBe(-9);
    const rolled = serverError(state, { code: "NOT_OWNER", message: "No" });
    expect(rolled.grids.main!.keys.volume).toBe(0);
  });
});
