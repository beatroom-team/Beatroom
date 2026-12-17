import { PLAY_SCHEDULE_LEAD_MS, loopDurationSec, nextBarBoundary } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { RoomManager } from "../rooms/RoomManager.js";
import { applyPlay, applySetBpm, applyStop } from "./transport.js";

function jamRoom() {
  const room = new RoomManager().createRoom("jam");
  room.dirty = false;
  return room;
}

describe("applyPlay", () => {
  it("schedules the start PLAY_SCHEDULE_LEAD_MS ahead at the room's BPM", () => {
    const room = jamRoom();
    expect(applyPlay(room, 10_000)).toEqual({ startAt: 10_300, bpm: 120 });
    expect(PLAY_SCHEDULE_LEAD_MS).toBe(300);
    expect(room.transport).toEqual({ playing: true, startAt: 10_300 });
  });

  it("keeps the current startAt when already playing", () => {
    const room = jamRoom();
    applyPlay(room, 10_000);
    expect(applyPlay(room, 12_345)).toEqual({ startAt: 10_300, bpm: 120 });
    expect(room.transport.startAt).toBe(10_300);
  });

  it("is in-memory only: no version bump, not dirty", () => {
    const room = jamRoom();
    applyPlay(room, 10_000);
    expect(room.version).toBe(0);
    expect(room.dirty).toBe(false);
  });
});

describe("applyStop", () => {
  it("stops and is idempotent", () => {
    const room = jamRoom();
    applyPlay(room, 10_000);
    expect(applyStop(room)).toEqual({});
    expect(room.transport).toEqual({ playing: false, startAt: null });
    expect(applyStop(room)).toEqual({});
    expect(room.transport).toEqual({ playing: false, startAt: null });
    expect(room.dirty).toBe(false);
  });

  it("lets the next play schedule a fresh start", () => {
    const room = jamRoom();
    applyPlay(room, 10_000);
    applyStop(room);
    expect(applyPlay(room, 20_000).startAt).toBe(20_300);
  });
});

describe("applySetBpm", () => {
  it("re-anchors at the next bar boundary of the OLD tempo while playing", () => {
    const room = jamRoom();
    applyPlay(room, 0); // startAt 300; one 32-step loop at 120 BPM is 4 000 ms
    const now = 5_000;
    const change = applySetBpm(room, 90, now);
    expect(change).toEqual({ bpm: 90, startAt: 8_300, version: 1 });
    expect(change?.startAt).toBe(nextBarBoundary(300, 120, now));
    expect(loopDurationSec(120)).toBe(4);
    expect(room.bpm).toBe(90);
    expect(room.transport).toEqual({ playing: true, startAt: 8_300 });
  });

  it("keeps a start that is still scheduled", () => {
    const room = jamRoom();
    applyPlay(room, 1_000);
    expect(applySetBpm(room, 100, 1_100)).toMatchObject({ startAt: 1_300 });
  });

  it("leaves startAt null while stopped", () => {
    const room = jamRoom();
    expect(applySetBpm(room, 140, 5_000)).toEqual({ bpm: 140, startAt: null, version: 1 });
    expect(room.transport).toEqual({ playing: false, startAt: null });
  });

  it("bumps version and marks the room dirty: the BPM is persisted", () => {
    const room = jamRoom();
    applySetBpm(room, 140, 5_000);
    applySetBpm(room, 141, 6_000);
    expect(room.version).toBe(2);
    expect(room.dirty).toBe(true);
    expect(room.updatedAt).toEqual(new Date(6_000));
  });

  it("returns null and changes nothing for the same BPM", () => {
    const room = jamRoom();
    applyPlay(room, 0);
    expect(applySetBpm(room, 120, 5_000)).toBeNull();
    expect(room.version).toBe(0);
    expect(room.dirty).toBe(false);
    expect(room.transport.startAt).toBe(300);
  });
});
