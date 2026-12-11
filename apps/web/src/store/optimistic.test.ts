import { describe, expect, it } from "vitest";
import {
  INITIAL_SYNC,
  applyLocalStep,
  applyLocalTrack,
  serverError,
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
