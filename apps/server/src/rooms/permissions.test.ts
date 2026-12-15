import { ERROR_CODES } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { canChangeBpm, canControlTransport, canEditTrack } from "./permissions.js";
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
