import { ERROR_CODES } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { chaosRoom } from "../test/chaosFixtures.js";
import {
  canChangeBpm,
  canControlTransport,
  canEditTrack,
  canFinishWork,
  canSetTrack,
} from "./permissions.js";
import { RoomManager } from "./RoomManager.js";

describe("canEditTrack", () => {
  it("allows players on main in Jam and rejects spectators or invalid gridIds", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("jam");
    const p = rooms.addUser({
      roomCode: room._id,
      socketId: "s1",
      nickname: "Alice",
      color: "#00ffaa",
      role: "player",
    });
    const v = rooms.addUser({
      roomCode: room._id,
      socketId: "s2",
      nickname: "Viewer",
      color: "#ffffff",
      role: "spectator",
    });
    if (!p.ok || !v.ok) throw new Error("setup failed");

    expect(canEditTrack(room, p.user, "main", "kick")).toBeNull();
    expect(canEditTrack(room, p.user, "A", "kick")).toBe(ERROR_CODES.NOT_ALLOWED);
    expect(canEditTrack(room, v.user, "main", "kick")).toBe(ERROR_CODES.NOT_ALLOWED);
  });

  it("enforces build phase and matching side in Duel and Team Battle", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("duel");
    const p = rooms.addUser({
      roomCode: room._id,
      socketId: "s1",
      nickname: "Alice",
      color: "#00ffaa",
      role: "player",
    });
    if (!p.ok) throw new Error("setup failed");
    p.user.side = "A";

    // Lobby phase rejects edits
    expect(canEditTrack(room, p.user, "A", "kick")).toBe(ERROR_CODES.WRONG_PHASE);

    // Build phase allows own side only
    room.match!.phase = "build";
    expect(canEditTrack(room, p.user, "A", "kick")).toBeNull();
    expect(canEditTrack(room, p.user, "B", "kick")).toBe(ERROR_CODES.NOT_OWNER);
    expect(canEditTrack(room, p.user, "main", "kick")).toBe(ERROR_CODES.NOT_OWNER);

    // Reveal phase locks edits again
    room.match!.phase = "reveal";
    expect(canEditTrack(room, p.user, "A", "kick")).toBe(ERROR_CODES.WRONG_PHASE);
  });

  it("enforces track ownership and active freeze timestamps in Chaos mode", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("chaos");
    const p = rooms.addUser({
      roomCode: room._id,
      socketId: "s1",
      nickname: "Alice",
      color: "#00ffaa",
      role: "player",
    });
    if (!p.ok) throw new Error("setup failed");

    room.chaos = {
      ownership: { [p.user.id]: ["kick", "hat"] },
      frozen: { kick: 5_000 },
      muted: {},
      roundEndsAt: 300_000,
      lastEventType: null,
      eventTimer: null,
      roundTimer: null,
      effectTimers: new Set(),
    };

    expect(canEditTrack(room, p.user, "main", "hat", 4_000)).toBeNull();
    expect(canEditTrack(room, p.user, "main", "snare", 4_000)).toBe(ERROR_CODES.NOT_OWNER);
    expect(canEditTrack(room, p.user, "main", "kick", 4_000)).toBe(ERROR_CODES.TRACK_FROZEN);
    // Freeze expired at 5_000
    expect(canEditTrack(room, p.user, "main", "kick", 5_000)).toBeNull();
  });

  it("locks only the mute of a track held by a Mute Roulette", () => {
    const { room, players } = chaosRoom(1);
    const set = (trackId: "kick" | "hat", patch: { muted?: boolean; volume?: number }) =>
      canSetTrack(room, players[0]!, { gridId: "main", trackId, patch }, 0);
    room.chaos!.muted.kick = { until: 10_000, restoreTo: false };

    expect(set("kick", { muted: false })).toBe(ERROR_CODES.TRACK_FROZEN);
    expect(set("kick", { muted: true, volume: 0.5 })).toBe(ERROR_CODES.TRACK_FROZEN);
    expect(set("kick", { volume: 0.5 })).toBeNull();
    expect(set("hat", { muted: true })).toBeNull();

    delete room.chaos!.muted.kick;
    expect(set("kick", { muted: false })).toBeNull();

    // The ownership and freeze rules of canEditTrack still come first.
    room.chaos!.ownership = {};
    expect(set("kick", { volume: 0.5 })).toBe(ERROR_CODES.NOT_OWNER);
  });
});

describe("canControlTransport / canChangeBpm", () => {
  function duelPlayer() {
    const rooms = new RoomManager();
    const room = rooms.createRoom("duel");
    const added = rooms.addUser({
      roomCode: room._id,
      socketId: "s1",
      nickname: "Alice",
      color: "#00ffaa",
      role: "player",
    });
    if (!added.ok || !room.match) throw new Error("setup failed");
    return { room, user: added.user, match: room.match };
  }

  it("lets match players play and stop in Build and in Results (the outcome loop)", () => {
    const { room, user, match } = duelPlayer();
    for (const phase of ["build", "results"] as const) {
      match.phase = phase;
      expect(canControlTransport(room, user)).toBeNull();
    }
    for (const phase of ["lobby", "themeDraw", "reveal", "voting"] as const) {
      match.phase = phase;
      expect(canControlTransport(room, user)).toBe(ERROR_CODES.WRONG_PHASE);
    }
  });

  it("keeps the tempo of a finished record: BPM changes stay Build-only", () => {
    const { room, user, match } = duelPlayer();
    match.phase = "build";
    expect(canChangeBpm(room, user)).toBeNull();
    match.phase = "results";
    expect(canChangeBpm(room, user)).toBe(ERROR_CODES.WRONG_PHASE);
  });
});

describe("canFinishWork and the lock after it (plan §2.6)", () => {
  function roomWith(mode: "jam" | "chaos" | "duel") {
    const rooms = new RoomManager();
    const room = rooms.createRoom(mode);
    const add = (nickname: string, role: "player" | "spectator") => {
      const added = rooms.addUser({
        roomCode: room._id,
        socketId: nickname,
        nickname,
        color: "#00ffaa",
        role,
      });
      if (!added.ok) throw new Error("setup failed");
      return added.user;
    };
    return { room, player: add("Alice", "player"), spectator: add("Viewer", "spectator") };
  }

  it("lets a player finish an Open Floor session, once", () => {
    const { room, player, spectator } = roomWith("jam");
    expect(canFinishWork(room, player)).toBeNull();
    expect(canFinishWork(room, spectator)).toBe(ERROR_CODES.NOT_ALLOWED);
    room.finished = { name: "Night Drive", finishedAt: 1, by: player.id };
    expect(canFinishWork(room, player)).toBe(ERROR_CODES.ALREADY_FINISHED);
  });

  it("lets Wild Card name its record only while no round is running", () => {
    const { room, player } = roomWith("chaos");
    room.chaos = {
      ownership: {},
      frozen: {},
      muted: {},
      roundEndsAt: 10,
      lastEventType: null,
      eventTimer: null,
      roundTimer: null,
      effectTimers: new Set(),
    };
    expect(canFinishWork(room, player)).toBe(ERROR_CODES.WRONG_PHASE);
    room.chaos = undefined;
    expect(canFinishWork(room, player)).toBeNull();
  });

  it("leaves Face-Off and Tag Team to their match flow", () => {
    const { room, player } = roomWith("duel");
    expect(canFinishWork(room, player)).toBe(ERROR_CODES.NOT_ALLOWED);
  });

  it("locks the grid, keys and tempo of a finished record, but keeps the loop playable", () => {
    const { room, player } = roomWith("jam");
    room.finished = { name: "Night Drive", finishedAt: 1, by: player.id };
    expect(canEditTrack(room, player, "main", "kick")).toBe(ERROR_CODES.ALREADY_FINISHED);
    expect(canEditTrack(room, player, "main", "keys")).toBe(ERROR_CODES.ALREADY_FINISHED);
    expect(canChangeBpm(room, player)).toBe(ERROR_CODES.ALREADY_FINISHED);
    expect(canControlTransport(room, player)).toBeNull();
  });
});
