import { RECONNECT_GRACE_MS } from "@beatroom/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLogger } from "../logger.js";
import { RoomManager } from "../rooms/RoomManager.js";
import type { BeatroomIO } from "../server.js";
import {
  handlePlayerDisconnectDuringMatch,
  tryRestoreDisconnectedPlayer,
} from "./disconnectGrace.js";
import { MatchManager } from "./MatchManager.js";

const silentLog = createLogger({ stdout: () => {}, stderr: () => {} });

function createMockIO() {
  const io = {
    to() {
      return { emit() {} };
    },
  } as unknown as BeatroomIO;
  return io;
}

describe("mid-match 30 s disconnect grace and timeout (#53)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-14T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("restores a player's side and cancels timeout if they reconnect within 30 s", () => {
    const rooms = new RoomManager({ now: () => Date.now() });
    const room = rooms.createRoom("duel");
    const io = createMockIO();
    const matchManager = new MatchManager(io, { now: () => Date.now(), log: silentLog });

    const p1 = rooms.addUser({
      roomCode: room._id,
      socketId: "s1",
      nickname: "Alice",
      color: "#00ffaa",
      role: "player",
    });
    const p2 = rooms.addUser({
      roomCode: room._id,
      socketId: "s2",
      nickname: "Bob",
      color: "#ff00aa",
      role: "player",
    });
    if (!p1.ok || !p2.ok) throw new Error("setup failed");
    p1.user.side = "A";
    p2.user.side = "B";
    const originalId = p1.user.id;

    room.match!.phase = "build";
    room.match!.phaseId = 2;

    // Alice disconnects during Build
    rooms.removeUser("s1");
    expect(
      handlePlayerDisconnectDuringMatch(io, matchManager, room, p1.user, {
        now: () => Date.now(),
        log: silentLog,
      }),
    ).toBe(true);

    // 15 s later Alice rejoins -> side and original userId restored, timer cancelled
    vi.advanceTimersByTime(15_000);
    const rejoined = rooms.addUser({
      roomCode: room._id,
      socketId: "s1-new",
      nickname: "Alice",
      color: "#00ffaa",
      role: "player",
    });
    if (!rejoined.ok) throw new Error("rejoin failed");

    expect(tryRestoreDisconnectedPlayer(room, rejoined.user, undefined, silentLog)).toBe(true);
    expect(rejoined.user.side).toBe("A");
    expect(rejoined.user.id).toBe(originalId);

    // Passing the full 30 s window leaves match in build
    vi.advanceTimersByTime(RECONNECT_GRACE_MS);
    expect(room.match!.phase).toBe("build");
  });

  it("transitions Build -> Lobby after 30 s if the disconnected player does not return", () => {
    const rooms = new RoomManager({ now: () => Date.now() });
    const room = rooms.createRoom("duel");
    const io = createMockIO();
    const matchManager = new MatchManager(io, { now: () => Date.now(), log: silentLog });

    const p1 = rooms.addUser({
      roomCode: room._id,
      socketId: "s1",
      nickname: "Alice",
      color: "#00ffaa",
      role: "player",
    });
    if (!p1.ok) throw new Error("setup failed");
    p1.user.side = "A";
    room.match!.phase = "build";
    room.match!.phaseId = 2;

    rooms.removeUser("s1");
    handlePlayerDisconnectDuringMatch(io, matchManager, room, p1.user, {
      now: () => Date.now(),
      log: silentLog,
    });

    vi.advanceTimersByTime(RECONNECT_GRACE_MS - 1);
    expect(room.match!.phase).toBe("build");

    vi.advanceTimersByTime(1);
    expect(room.match!.phase).toBe("lobby");
  });
});
