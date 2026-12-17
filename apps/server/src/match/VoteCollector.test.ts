import { ERROR_CODES } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { RoomManager } from "../rooms/RoomManager.js";
import { castSpectatorVote, hasSpectators, resetVotes } from "./VoteCollector.js";

describe("VoteCollector (#46)", () => {
  it("enforces Voting phase, spectator role, one vote per spectator, and early completion", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("duel");

    const p1 = rooms.addUser({
      roomCode: room._id,
      socketId: "sp1",
      nickname: "Alice",
      color: "#00ffaa",
      role: "player",
    });
    const v1 = rooms.addUser({
      roomCode: room._id,
      socketId: "sv1",
      nickname: "Jury1",
      color: "#ffffff",
      role: "spectator",
    });
    const v2 = rooms.addUser({
      roomCode: room._id,
      socketId: "sv2",
      nickname: "Jury2",
      color: "#eeeeee",
      role: "spectator",
    });
    if (!p1.ok || !v1.ok || !v2.ok) throw new Error("setup failed");

    // Outside Voting phase -> WRONG_PHASE
    expect(castSpectatorVote(room, v1.user, "A")).toMatchObject({
      ok: false,
      code: ERROR_CODES.WRONG_PHASE,
    });

    room.match!.phase = "voting";

    // Player cannot vote -> NOT_ALLOWED
    expect(castSpectatorVote(room, p1.user, "A")).toMatchObject({
      ok: false,
      code: ERROR_CODES.NOT_ALLOWED,
    });

    // First spectator votes A
    expect(castSpectatorVote(room, v1.user, "A")).toEqual({
      ok: true,
      votes: { A: 1, B: 0 },
      allSpectatorsVoted: false,
    });

    // Duplicate vote -> ALREADY_VOTED
    expect(castSpectatorVote(room, v1.user, "B")).toMatchObject({
      ok: false,
      code: ERROR_CODES.ALREADY_VOTED,
    });

    // Second spectator votes B -> all spectators voted
    expect(castSpectatorVote(room, v2.user, "B")).toEqual({
      ok: true,
      votes: { A: 1, B: 1 },
      allSpectatorsVoted: true,
    });

    // Reset clears totals and votedBy
    resetVotes(room);
    expect(room.match!.votes).toEqual({ A: 0, B: 0 });
    expect(room.match!.votedBy.size).toBe(0);
  });

  it("reports whether any spectator is in the room", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("duel");
    expect(hasSpectators(room)).toBe(false);

    rooms.addUser({
      roomCode: room._id,
      socketId: "sp1",
      nickname: "Alice",
      color: "#00ffaa",
      role: "player",
    });
    expect(hasSpectators(room)).toBe(false);

    rooms.addUser({
      roomCode: room._id,
      socketId: "sv1",
      nickname: "Jury1",
      color: "#ffffff",
      role: "spectator",
    });
    expect(hasSpectators(room)).toBe(true);

    rooms.removeUser("sv1");
    expect(hasSpectators(room)).toBe(false);
  });
});
