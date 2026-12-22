import { describe, expect, it } from "vitest";
import { applyFinishWork, applySetNote, applySetTrack, applyToggleStep } from "./mutations.js";
import { RoomManager } from "./RoomManager.js";
import { reviewRecord } from "../scoring/review/reviewBeat.js";
import { buildRoomState } from "./snapshot.js";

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

describe("applySetNote (keys, plan §2.4)", () => {
  it("adds and removes notes with their author, bumping version", () => {
    const room = new RoomManager().createRoom("jam");
    room.dirty = false;
    const on = applySetNote(room, "u_1", { gridId: "main", step: 2, pitch: 60, on: true }, 1_000);
    expect(on).toEqual({ gridId: "main", step: 2, pitch: 60, on: true, version: 1, by: "u_1" });
    expect(room.grids.main?.keys.notes).toEqual([{ step: 2, pitch: 60, by: "u_1" }]);
    expect(room.dirty).toBe(true);

    const off = applySetNote(room, "u_2", { gridId: "main", step: 2, pitch: 60, on: false }, 2_000);
    expect(off?.version).toBe(2);
    expect(room.grids.main?.keys.notes).toEqual([]);
  });

  it("re-sends an unchanged note with a new version so clients converge", () => {
    const room = new RoomManager().createRoom("jam");
    const change = applySetNote(room, "u_1", { gridId: "main", step: 2, pitch: 60, on: false });
    expect(change).toMatchObject({ on: false, version: 1 });
    expect(room.grids.main?.keys.notes).toEqual([]);
  });

  it("returns null for a fourth note on a step and leaves the room untouched", () => {
    const room = new RoomManager().createRoom("jam");
    for (const pitch of [60, 64, 67]) {
      applySetNote(room, "u_1", { gridId: "main", step: 0, pitch, on: true });
    }
    room.dirty = false;
    expect(applySetNote(room, "u_1", { gridId: "main", step: 0, pitch: 71, on: true })).toBeNull();
    expect(room.version).toBe(3);
    expect(room.dirty).toBe(false);
  });

  it("applies set-track to the keys track", () => {
    const room = new RoomManager().createRoom("jam");
    applySetTrack(room, "u_1", {
      gridId: "main",
      trackId: "keys",
      patch: { effects: { reverbWet: 0.4 } },
    });
    expect(room.grids.main?.keys.effects.reverbWet).toBe(0.4);
  });
});

describe("applyFinishWork (plan §2.6)", () => {
  it("names the record once, bumps the version and marks the room dirty", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("jam");
    room.dirty = false;
    const before = room.version;
    const review = reviewRecord(room.grids.main!, room.bpm);
    const change = applyFinishWork(room, "u1", "Night Drive", 5_000);
    expect(room.finished).toEqual({
      name: "Night Drive",
      finishedAt: 5_000,
      by: "u1",
      review,
      accountIds: [],
    });
    expect(change).toEqual({
      name: "Night Drive",
      finishedAt: 5_000,
      by: "u1",
      review,
      version: before + 1,
    });
    expect(room.dirty).toBe(true);
    expect(room.updatedAt).toEqual(new Date(5_000));
  });
});

describe("applyFinishWork records the accounts (#176)", () => {
  it("stores the signed-in players, never sends them, and skips guests and spectators", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("chaos");
    const seat = (socketId: string, role: "player" | "spectator", accountId?: string) => {
      const added = rooms.addUser({
        roomCode: room._id,
        socketId,
        nickname: socketId,
        color: "#e0805f",
        role,
        ...(accountId ? { accountId } : {}),
      });
      if (!added.ok) throw new Error(added.message);
      return added.user;
    };
    const kit = seat("s1", "player", "acc_kit");
    seat("s2", "player");
    seat("s3", "spectator", "acc_watch");
    seat("s4", "player", "acc_amy");

    const change = applyFinishWork(room, kit.id, "Night Drive", 5_000);
    expect(room.finished?.accountIds).toEqual(["acc_amy", "acc_kit"]);
    expect(change).not.toHaveProperty("accountIds");
    const snapshot = buildRoomState(room, kit);
    expect(snapshot.finished).toEqual({
      name: "Night Drive",
      finishedAt: 5_000,
      by: kit.id,
      review: change.review,
    });
    expect(snapshot.finished).not.toHaveProperty("accountIds");
  });
});
