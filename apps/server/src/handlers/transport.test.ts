import { ERROR_CODES, EVENTS, nextBarBoundary, type Role } from "@beatroom/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { LiveRoom } from "../rooms/types.js";
import {
  expectNoEvent,
  startTestServer,
  waitForEvent,
  type StartedTestServer,
  type TestClient,
} from "../test/socketTestUtils.js";

describe("transport handlers integration (#29)", () => {
  let srv: StartedTestServer;
  /** Injected server time in ms. */
  let clock = 50_000;
  const dirty: string[] = [];

  beforeAll(async () => {
    srv = await startTestServer({
      now: () => clock,
      hooks: { onRoomDirty: (room) => dirty.push(room._id) },
    });
  });

  afterAll(async () => {
    for (const room of srv.bundle.rooms.allRooms()) {
      srv.bundle.matchManager.clearTimers(room);
    }
    await srv.close();
  });

  async function join(room: LiveRoom, nickname: string, role: Role = "player") {
    const client = await srv.connect();
    const state = waitForEvent(client, EVENTS.ROOM_STATE);
    client.emit(EVENTS.JOIN_ROOM, { roomCode: room._id, nickname, color: "#00ffaa", role });
    await state;
    return client;
  }

  async function errorOf(client: TestClient, send: () => void) {
    const error = waitForEvent(client, EVENTS.ERROR);
    send();
    return (await error).code;
  }

  it("answers clock-ping on the sender's socket only, echoing t0, even before joining", async () => {
    const a = await srv.connect();
    const b = await srv.connect();
    clock = 61_234;
    const pong = waitForEvent(a, EVENTS.CLOCK_PONG);
    const noLeak = expectNoEvent(b, EVENTS.CLOCK_PONG);
    a.emit(EVENTS.CLOCK_PING, { t0: 987.5 });
    expect(await pong).toEqual({ t0: 987.5, serverTime: 61_234 });
    await noLeak;

    const raw = a as unknown as { emit: (event: string, payload: unknown) => void };
    expect(await errorOf(a, () => raw.emit(EVENTS.CLOCK_PING, { t0: "soon" }))).toBe(
      ERROR_CODES.INVALID_PAYLOAD,
    );
  });

  it("plays, re-anchors BPM at the next bar and stops for everyone in a Jam room", async () => {
    const room = srv.bundle.rooms.createRoom("jam");
    const p1 = await join(room, "Alice");
    const p2 = await join(room, "Bob");
    const spec = await join(room, "Viewer", "spectator");
    dirty.length = 0;

    // play → startAt = now + 300 for everyone, spectators included
    clock = 100_000;
    const started = [p1, p2, spec].map((c) => waitForEvent(c, EVENTS.TRANSPORT_STARTED));
    p1.emit(EVENTS.PLAY, {});
    for (const ev of await Promise.all(started)) {
      expect(ev).toEqual({ startAt: 100_300, bpm: 120 });
    }

    // A second play while playing keeps the shared start
    clock = 101_000;
    const again = waitForEvent(p1, EVENTS.TRANSPORT_STARTED);
    p2.emit(EVENTS.PLAY, {});
    expect((await again).startAt).toBe(100_300);
    expect(dirty).toEqual([]);

    // set-bpm while playing → next bar boundary of the OLD bpm
    clock = 105_000;
    const bpm = [p1, p2, spec].map((c) => waitForEvent(c, EVENTS.BPM_CHANGED));
    p2.emit(EVENTS.SET_BPM, { bpm: 90 });
    const expected = { bpm: 90, startAt: nextBarBoundary(100_300, 120, 105_000), version: 1 };
    expect(expected.startAt).toBe(106_300);
    for (const ev of await Promise.all(bpm)) expect(ev).toEqual(expected);
    expect(dirty).toEqual([room._id]);

    // stop → transport-stopped for everyone
    const stopped = [p1, p2, spec].map((c) => waitForEvent(c, EVENTS.TRANSPORT_STOPPED));
    p2.emit(EVENTS.STOP, {});
    for (const ev of await Promise.all(stopped)) expect(ev).toEqual({});
    expect(room.transport).toEqual({ playing: false, startAt: null });

    // set-bpm while stopped → startAt null
    const stoppedBpm = waitForEvent(p1, EVENTS.BPM_CHANGED);
    p1.emit(EVENTS.SET_BPM, { bpm: 128 });
    expect(await stoppedBpm).toEqual({ bpm: 128, startAt: null, version: 2 });
  });

  it("rejects spectators, invalid payloads and sockets outside a room", async () => {
    const room = srv.bundle.rooms.createRoom("jam");
    const p1 = await join(room, "Alice");
    const spec = await join(room, "Viewer", "spectator");
    const outsider = await srv.connect();
    const raw = p1 as unknown as { emit: (event: string, payload: unknown) => void };

    const noStart = expectNoEvent(p1, EVENTS.TRANSPORT_STARTED);
    expect(await errorOf(spec, () => spec.emit(EVENTS.PLAY, {}))).toBe(ERROR_CODES.NOT_ALLOWED);
    expect(await errorOf(spec, () => spec.emit(EVENTS.SET_BPM, { bpm: 100 }))).toBe(
      ERROR_CODES.NOT_ALLOWED,
    );
    await noStart;

    for (const bpm of [59, 181, 120.5]) {
      expect(await errorOf(p1, () => raw.emit(EVENTS.SET_BPM, { bpm }))).toBe(
        ERROR_CODES.INVALID_PAYLOAD,
      );
    }
    expect(await errorOf(p1, () => raw.emit(EVENTS.PLAY, "now"))).toBe(ERROR_CODES.INVALID_PAYLOAD);
    expect(await errorOf(outsider, () => outsider.emit(EVENTS.PLAY, {}))).toBe(
      ERROR_CODES.NOT_IN_ROOM,
    );
    expect(room.bpm).toBe(120);
    expect(room.transport.playing).toBe(false);
  });

  it("keeps Duel transport inside the side during Build and refuses it outside Build", async () => {
    const room = srv.bundle.rooms.createRoom("duel");
    const a = await join(room, "Alice");
    const b = await join(room, "Bob");

    for (const [client, side] of [
      [a, "A"],
      [b, "B"],
    ] as const) {
      const state = waitForEvent(client, EVENTS.ROOM_STATE);
      client.emit(EVENTS.CHOOSE_SIDE, { side });
      await state;
    }

    // Lobby: not Build yet
    expect(await errorOf(a, () => a.emit(EVENTS.PLAY, {}))).toBe(ERROR_CODES.WRONG_PHASE);

    const themeDraw = waitForEvent(a, EVENTS.PHASE_CHANGED);
    a.emit(EVENTS.SET_READY, { ready: true });
    b.emit(EVENTS.SET_READY, { ready: true });
    expect((await themeDraw).phase).toBe("themeDraw");
    const build = waitForEvent(a, EVENTS.PHASE_CHANGED);
    srv.bundle.matchManager.transition(room, "THEME_DRAW_ENDED");
    expect((await build).phase).toBe("build");
    const spec = await join(room, "Jury", "spectator");

    // Side A's play and stop reach Side A only
    clock = 200_000;
    const aStarted = waitForEvent(a, EVENTS.TRANSPORT_STARTED);
    const bNoStart = expectNoEvent(b, EVENTS.TRANSPORT_STARTED);
    const specNoStart = expectNoEvent(spec, EVENTS.TRANSPORT_STARTED);
    a.emit(EVENTS.PLAY, {});
    expect((await aStarted).startAt).toBe(200_300);
    await Promise.all([bNoStart, specNoStart]);

    const aStopped = waitForEvent(a, EVENTS.TRANSPORT_STOPPED);
    const bNoStop = expectNoEvent(b, EVENTS.TRANSPORT_STOPPED);
    a.emit(EVENTS.STOP, {});
    await Promise.all([aStopped, bNoStop]);
  });

  it("plays the outcome loop for the whole room in Results, but keeps the record's tempo", async () => {
    const room = srv.bundle.rooms.createRoom("duel");
    const a = await join(room, "Alice");
    const b = await join(room, "Bob");
    const spec = await join(room, "Jury", "spectator");
    for (const [client, side] of [
      [a, "A"],
      [b, "B"],
    ] as const) {
      const state = waitForEvent(client, EVENTS.ROOM_STATE);
      client.emit(EVENTS.CHOOSE_SIDE, { side });
      await state;
    }
    room.match!.phase = "results";

    // Alice's play reaches both sides and the spectators: everyone hears the same loop.
    clock = 300_000;
    const started = [a, b, spec].map((c) => waitForEvent(c, EVENTS.TRANSPORT_STARTED));
    a.emit(EVENTS.PLAY, {});
    const payloads = await Promise.all(started);
    expect(payloads.map((p) => p.startAt)).toEqual([300_300, 300_300, 300_300]);

    // Bob opening his outcome screen joins the running loop instead of restarting it.
    clock = 301_000;
    const again = waitForEvent(b, EVENTS.TRANSPORT_STARTED);
    b.emit(EVENTS.PLAY, {});
    expect((await again).startAt).toBe(300_300);

    expect(await errorOf(a, () => a.emit(EVENTS.SET_BPM, { bpm: 140 }))).toBe(
      ERROR_CODES.WRONG_PHASE,
    );
    expect(await errorOf(spec, () => spec.emit(EVENTS.STOP, {}))).toBe(ERROR_CODES.NOT_ALLOWED);

    const stopped = [a, b, spec].map((c) => waitForEvent(c, EVENTS.TRANSPORT_STOPPED));
    b.emit(EVENTS.STOP, {});
    await Promise.all(stopped);
  });
});
