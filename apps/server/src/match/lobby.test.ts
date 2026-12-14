import { ERROR_CODES } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { RoomManager } from "../rooms/RoomManager.js";
import { areAllPlayersReady, canChooseSide, seatsPerSide } from "./lobby.js";

describe("Team Battle lobby rules (#55)", () => {
  it("allows 2 players per side, rejects a 3rd on the same side, and requires all 4 ready", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("team");
    expect(seatsPerSide(room)).toBe(2);

    const players = ["A1", "A2", "B1", "B2"].map((nickname, idx) => {
      const added = rooms.addUser({
        roomCode: room._id,
        socketId: `s${idx}`,
        nickname,
        color: "#00ffaa",
        role: "player",
      });
      if (!added.ok) throw new Error("setup failed");
      return added.user;
    });

    const [a1, a2, b1, b2] = players as [
      (typeof players)[0],
      (typeof players)[0],
      (typeof players)[0],
      (typeof players)[0],
    ];

    expect(canChooseSide(room, a1, "A")).toBeNull();
    a1.side = "A";
    expect(canChooseSide(room, a2, "A")).toBeNull();
    a2.side = "A";
    // Side A is now full (2/2)
    expect(canChooseSide(room, b1, "A")).toBe(ERROR_CODES.SIDE_FULL);
    expect(canChooseSide(room, b1, "B")).toBeNull();
    b1.side = "B";
    expect(canChooseSide(room, b2, "B")).toBeNull();
    b2.side = "B";

    a1.ready = true;
    a2.ready = true;
    b1.ready = true;
    expect(areAllPlayersReady(room)).toBe(false);

    b2.ready = true;
    expect(areAllPlayersReady(room)).toBe(true);
  });
});
