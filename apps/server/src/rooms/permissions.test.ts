import { ERROR_CODES } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { canEditTrack } from "./permissions.js";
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
