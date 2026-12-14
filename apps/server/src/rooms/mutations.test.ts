import { describe, expect, it } from "vitest";
import { applySetTrack, applyToggleStep } from "./mutations.js";
import { RoomManager } from "./RoomManager.js";

describe("room mutations", () => {
  it("applies toggle-step, stores userId authorship, bumps version and marks dirty", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("jam");
    room.dirty = false;

    const on = applyToggleStep(
      room,
      "u_1",
      { gridId: "main", trackId: "kick", step: 4, value: true },
      1_000,
    );
    expect(on).toEqual({
      gridId: "main",
      trackId: "kick",
      step: 4,
      value: true,
      version: 1,
      by: "u_1",
    });
    expect(room.grids.main?.tracks[0]?.pattern[4]).toBe("u_1");
    expect(room.dirty).toBe(true);
    expect(room.version).toBe(1);

    const off = applyToggleStep(
      room,
      "u_2",
      { gridId: "main", trackId: "kick", step: 4, value: false },
      2_000,
    );
    expect(off.version).toBe(2);
    expect(room.grids.main?.tracks[0]?.pattern[4]).toBeNull();
  });

  it("applies partial set-track patches and bumps version", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("jam");
    room.dirty = false;

    const change = applySetTrack(
      room,
      "u_1",
      {
        gridId: "main",
        trackId: "snare",
        patch: { volume: -6, muted: true, effects: { reverbWet: 0.4 } },
      },
      3_000,
    );

    expect(change.version).toBe(1);
    const snare = room.grids.main?.tracks.find((t) => t.id === "snare");
    expect(snare?.volume).toBe(-6);
    expect(snare?.muted).toBe(true);
    expect(snare?.effects).toEqual({ filterFreq: 18_000, reverbWet: 0.4, delayWet: 0 });
    expect(room.dirty).toBe(true);
  });
});
