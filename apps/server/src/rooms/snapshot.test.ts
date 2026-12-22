import { describe, expect, it } from "vitest";
import { RoomManager } from "./RoomManager.js";
import { reviewRecord } from "../scoring/review/reviewBeat.js";
import { buildRoomState } from "./snapshot.js";

describe("buildRoomState", () => {
  it("hides opponent grids before Reveal and exposes both grids during Reveal", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("duel");
    const addedA = rooms.addUser({
      roomCode: room._id,
      socketId: "sA",
      nickname: "Alice",
      color: "#00ffaa",
      role: "player",
    });
    const addedB = rooms.addUser({
      roomCode: room._id,
      socketId: "sB",
      nickname: "Bob",
      color: "#ff00aa",
      role: "player",
    });
    const addedSpec = rooms.addUser({
      roomCode: room._id,
      socketId: "sV",
      nickname: "Viewer",
      color: "#ffffff",
      role: "spectator",
    });

    if (!addedA.ok || !addedB.ok || !addedSpec.ok) throw new Error("setup failed");
    addedA.user.side = "A";
    addedB.user.side = "B";
    room.match!.phase = "build";

    const snapA = buildRoomState(room, addedA.user);
    const snapB = buildRoomState(room, addedB.user);
    const snapSpec = buildRoomState(room, addedSpec.user);

    expect(Object.keys(snapA.grids)).toEqual(["A"]);
    expect(Object.keys(snapB.grids)).toEqual(["B"]);
    expect(Object.keys(snapSpec.grids)).toEqual([]);
    expect(snapA.selfId).toBe(addedA.user.id);

    // Neither snapshot leaks socketId
    for (const user of snapA.users) {
      expect("socketId" in user).toBe(false);
    }

    // Once Reveal starts, everyone sees both grids
    room.match!.phase = "reveal";
    expect(Object.keys(buildRoomState(room, addedA.user).grids).sort()).toEqual(["A", "B"]);
    expect(Object.keys(buildRoomState(room, addedSpec.user).grids).sort()).toEqual(["A", "B"]);
  });
});

describe("buildRoomState and Finish work (plan §2.6)", () => {
  it("carries the finished record, so late joiners land on the outcome screen", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("jam");
    const added = rooms.addUser({
      roomCode: room._id,
      socketId: "s1",
      nickname: "Late",
      color: "#00ffaa",
      role: "spectator",
    });
    if (!added.ok) throw new Error("setup failed");
    expect(buildRoomState(room, added.user).finished).toBeUndefined();
    room.finished = { name: "Night Drive", finishedAt: 5_000, by: "u1" };
    // A record finished before #141 has no stored review: the snapshot computes the same one.
    const review = reviewRecord(room.grids.main!, room.bpm);
    expect(buildRoomState(room, added.user).finished).toEqual({ ...room.finished, review });
    const stored = { ...review, text: "Stored." };
    room.finished.review = stored;
    expect(buildRoomState(room, added.user).finished?.review).toEqual(stored);
  });
});
