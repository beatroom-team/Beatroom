import { EVENTS } from "@beatroom/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  expectNoEvent,
  startTestServer,
  waitForEvent,
  type StartedTestServer,
} from "../test/socketTestUtils.js";

describe("cursor-move handler integration", () => {
  let srv: StartedTestServer;

  beforeAll(async () => {
    srv = await startTestServer();
  });

  afterAll(async () => {
    await srv.close();
  });

  it("broadcasts cursor-moved to peers in the room and not back to the sender", async () => {
    const room = srv.bundle.rooms.createRoom("jam");
    const p1 = await srv.connect();
    const p2 = await srv.connect();

    const s1P = waitForEvent(p1, EVENTS.ROOM_STATE);
    p1.emit(EVENTS.JOIN_ROOM, {
      roomCode: room._id,
      nickname: "Alice",
      color: "#00ffaa",
      role: "player",
    });
    const s1 = await s1P;

    const s2P = waitForEvent(p2, EVENTS.ROOM_STATE);
    p2.emit(EVENTS.JOIN_ROOM, {
      roomCode: room._id,
      nickname: "Bob",
      color: "#ff00aa",
      role: "player",
    });
    await s2P;

    const cursorOn2 = waitForEvent(p2, EVENTS.CURSOR_MOVED);
    const noEchoOn1 = expectNoEvent(p1, EVENTS.CURSOR_MOVED, 80);

    p1.emit(EVENTS.CURSOR_MOVE, { x: 0.4, y: 0.75 });

    const moved = await cursorOn2;
    await noEchoOn1;

    expect(moved).toEqual({ userId: s1.selfId, x: 0.4, y: 0.75 });
  });

  it("relays the keys area and pitch, and drops invalid ones", async () => {
    const room = srv.bundle.rooms.createRoom("jam");
    const [p1, p2] = [await srv.connect(), await srv.connect()];
    const s1P = waitForEvent(p1, EVENTS.ROOM_STATE);
    p1.emit(EVENTS.JOIN_ROOM, {
      roomCode: room._id,
      nickname: "Alice",
      color: "#00ffaa",
      role: "player",
    });
    const s1 = await s1P;
    const s2P = waitForEvent(p2, EVENTS.ROOM_STATE);
    p2.emit(EVENTS.JOIN_ROOM, {
      roomCode: room._id,
      nickname: "Bob",
      color: "#ff00aa",
      role: "player",
    });
    await s2P;

    const keysOn2 = waitForEvent(p2, EVENTS.CURSOR_MOVED);
    p1.emit(EVENTS.CURSOR_MOVE, { x: 0.2, y: 0.3, area: "keys", pitch: 64 });
    expect(await keysOn2).toEqual({ userId: s1.selfId, x: 0.2, y: 0.3, area: "keys", pitch: 64 });

    // An off-scale pitch fails validation: nothing is relayed.
    const nothing = expectNoEvent(p2, EVENTS.CURSOR_MOVED, 80);
    p1.emit(EVENTS.CURSOR_MOVE, { x: 0.2, y: 0.3, area: "keys", pitch: 61 });
    await nothing;
  });
});
