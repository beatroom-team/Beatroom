import { ERROR_CODES, EVENTS } from "@beatroom/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestServer, waitForEvent, type StartedTestServer } from "../test/socketTestUtils.js";

describe("join-room and presence integration", () => {
  let srv: StartedTestServer;

  beforeAll(async () => {
    srv = await startTestServer();
  });

  afterAll(async () => {
    await srv.close();
  });

  it("lets two players join and see each other, rejects a third player with ROOM_FULL, and broadcasts user-left", async () => {
    const room = srv.bundle.rooms.createRoom("jam");
    const c1 = await srv.connect();
    const c2 = await srv.connect();
    const c3 = await srv.connect();
    const spec = await srv.connect();

    const state1Promise = waitForEvent(c1, EVENTS.ROOM_STATE);
    c1.emit(EVENTS.JOIN_ROOM, {
      roomCode: room._id,
      nickname: "Alice",
      color: "#00ffaa",
      role: "player",
    });
    const state1 = await state1Promise;
    expect(state1.code).toBe(room._id);
    expect(state1.users).toHaveLength(1);
    expect(state1.grids.main).toBeDefined();

    // Second player joins: c1 receives user-joined, c2 receives room-state with both users
    const joinedOn1 = waitForEvent(c1, EVENTS.USER_JOINED);
    const state2Promise = waitForEvent(c2, EVENTS.ROOM_STATE);
    c2.emit(EVENTS.JOIN_ROOM, {
      roomCode: room._id,
      nickname: "Bob",
      color: "#ff00aa",
      role: "player",
    });
    const [joinedPayload, state2] = await Promise.all([joinedOn1, state2Promise]);
    expect(joinedPayload.user.nickname).toBe("Bob");
    expect(state2.users).toHaveLength(2);

    // Third player gets ROOM_FULL
    const err3Promise = waitForEvent(c3, EVENTS.ERROR);
    c3.emit(EVENTS.JOIN_ROOM, {
      roomCode: room._id,
      nickname: "Charlie",
      color: "#ffaa00",
      role: "player",
    });
    const err3 = await err3Promise;
    expect(err3.code).toBe(ERROR_CODES.ROOM_FULL);

    // Spectator still joins successfully
    const specStatePromise = waitForEvent(spec, EVENTS.ROOM_STATE);
    spec.emit(EVENTS.JOIN_ROOM, {
      roomCode: room._id,
      nickname: "Viewer",
      color: "#ffffff",
      role: "spectator",
    });
    const specState = await specStatePromise;
    expect(specState.users).toHaveLength(3);

    // Disconnecting c2 broadcasts user-left to c1
    const leftOn1 = waitForEvent(c1, EVENTS.USER_LEFT);
    c2.disconnect();
    const leftPayload = await leftOn1;
    expect(leftPayload.user.nickname).toBe("Bob");
  });
});
