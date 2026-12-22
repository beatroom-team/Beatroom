import { BeatReviewSchema, ERROR_CODES, EVENTS } from "@beatroom/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  expectNoEvent,
  startTestServer,
  waitForEvent,
  type StartedTestServer,
  type TestClient,
} from "../test/socketTestUtils.js";

describe("finish-work handler (Finish work, plan §2.6, §10.2)", () => {
  let srv: StartedTestServer;

  beforeAll(async () => {
    srv = await startTestServer();
  });

  afterAll(async () => {
    await srv.close();
  });

  const join = async (
    client: TestClient,
    roomCode: string,
    nickname: string,
    role: "player" | "spectator" = "player",
  ) => {
    const stateP = waitForEvent(client, EVENTS.ROOM_STATE);
    client.emit(EVENTS.JOIN_ROOM, { roomCode, nickname, color: "#00ffaa", role });
    return stateP;
  };

  const errorOf = async (client: TestClient, send: () => void) => {
    const error = waitForEvent(client, EVENTS.ERROR);
    send();
    return (await error).code;
  };

  it("names the record for the whole room, then locks the work", async () => {
    const room = srv.bundle.rooms.createRoom("jam");
    const alice = await srv.connect();
    const bob = await srv.connect();
    const viewer = await srv.connect();
    const aliceState = await join(alice, room._id, "Alice");
    await join(bob, room._id, "Bob");
    await join(viewer, room._id, "Viewer", "spectator");

    // Spectators can't finish the work.
    expect(await errorOf(viewer, () => viewer.emit(EVENTS.FINISH_WORK, { name: "Not mine" }))).toBe(
      ERROR_CODES.NOT_ALLOWED,
    );
    // The name is validated (and trimmed) on the server.
    expect(await errorOf(alice, () => alice.emit(EVENTS.FINISH_WORK, { name: "   " }))).toBe(
      ERROR_CODES.INVALID_PAYLOAD,
    );

    const received = [alice, bob, viewer].map((c) => waitForEvent(c, EVENTS.WORK_FINISHED));
    alice.emit(EVENTS.FINISH_WORK, { name: "  Night   Drive " });
    const payloads = await Promise.all(received);
    for (const p of payloads) {
      expect(p).toMatchObject({ name: "Night Drive", by: aliceState.selfId });
      expect(p.version).toBe(room.version);
    }
    expect(room.finished?.name).toBe("Night Drive");
    // Everyone gets the same stored review (#141).
    for (const p of payloads)
      expect(BeatReviewSchema.parse(p.review)).toEqual(room.finished?.review);

    // Once only, and the grid, keys and tempo are locked.
    expect(await errorOf(bob, () => bob.emit(EVENTS.FINISH_WORK, { name: "Another" }))).toBe(
      ERROR_CODES.ALREADY_FINISHED,
    );
    const noChange = expectNoEvent(alice, EVENTS.STEP_CHANGED);
    expect(
      await errorOf(bob, () =>
        bob.emit(EVENTS.TOGGLE_STEP, { gridId: "main", trackId: "kick", step: 0, value: true }),
      ),
    ).toBe(ERROR_CODES.ALREADY_FINISHED);
    await noChange;
    expect(
      await errorOf(bob, () =>
        bob.emit(EVENTS.SET_NOTE, { gridId: "main", step: 0, pitch: 60, on: true }),
      ),
    ).toBe(ERROR_CODES.ALREADY_FINISHED);
    expect(await errorOf(bob, () => bob.emit(EVENTS.SET_BPM, { bpm: 140 }))).toBe(
      ERROR_CODES.ALREADY_FINISHED,
    );

    // The loop still plays for everyone.
    const started = waitForEvent(viewer, EVENTS.TRANSPORT_STARTED);
    bob.emit(EVENTS.PLAY, {});
    await started;

    // Someone joining later gets the finished record in the snapshot.
    const late = await srv.connect();
    const lateState = await join(late, room._id, "Late", "spectator");
    expect(lateState.finished).toMatchObject({
      name: "Night Drive",
      by: aliceState.selfId,
      review: payloads[0]!.review,
    });
  });

  it("refuses Finish work in Face-Off: matches end through their own flow", async () => {
    const room = srv.bundle.rooms.createRoom("duel");
    const alice = await srv.connect();
    await join(alice, room._id, "Alice");
    expect(await errorOf(alice, () => alice.emit(EVENTS.FINISH_WORK, { name: "Mine" }))).toBe(
      ERROR_CODES.NOT_ALLOWED,
    );
    expect(room.finished).toBeUndefined();
  });
});
