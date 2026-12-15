import { ERROR_CODES, EVENTS, type NoteChangedPayload } from "@beatroom/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  expectNoEvent,
  startTestServer,
  waitForEvent,
  type StartedTestServer,
  type TestClient,
} from "../test/socketTestUtils.js";

describe("set-note handler (keys, plan §2.4, §10.2)", () => {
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

  it("broadcasts note-changed with author and version, and caps a step at three notes", async () => {
    const room = srv.bundle.rooms.createRoom("jam");
    const p1 = await srv.connect();
    const p2 = await srv.connect();
    const s1 = await join(p1, room._id, "Alice");
    await join(p2, room._id, "Bob");
    expect(s1.grids.main?.keys.notes).toEqual([]);

    const onP2 = waitForEvent(p2, EVENTS.NOTE_CHANGED);
    p1.emit(EVENTS.SET_NOTE, { gridId: "main", step: 0, pitch: 60, on: true });
    expect(await onP2).toEqual<NoteChangedPayload>({
      gridId: "main",
      step: 0,
      pitch: 60,
      on: true,
      version: 1,
      by: s1.selfId,
    });

    for (const pitch of [64, 67]) {
      const both = Promise.all([
        waitForEvent(p1, EVENTS.NOTE_CHANGED),
        waitForEvent(p2, EVENTS.NOTE_CHANGED),
      ]);
      p1.emit(EVENTS.SET_NOTE, { gridId: "main", step: 0, pitch, on: true });
      await both;
    }
    expect(room.grids.main?.keys.notes).toHaveLength(3);

    const fullErr = waitForEvent(p1, EVENTS.ERROR);
    const noBroadcast = expectNoEvent(p2, EVENTS.NOTE_CHANGED, 120);
    p1.emit(EVENTS.SET_NOTE, { gridId: "main", step: 0, pitch: 71, on: true });
    expect((await fullErr).code).toBe(ERROR_CODES.STEP_FULL);
    await noBroadcast;
    expect(room.version).toBe(3);

    const offEv = waitForEvent(p2, EVENTS.NOTE_CHANGED);
    p2.emit(EVENTS.SET_NOTE, { gridId: "main", step: 0, pitch: 64, on: false });
    expect(await offEv).toMatchObject({ pitch: 64, on: false, version: 4 });
    expect(room.grids.main?.keys.notes.map((n) => n.pitch)).toEqual([60, 67]);
  });

  it("mixes the keys track with set-track and rejects spectators and off-scale pitches", async () => {
    const room = srv.bundle.rooms.createRoom("jam");
    const p1 = await srv.connect();
    const spec = await srv.connect();
    await join(p1, room._id, "Alice");
    await join(spec, room._id, "Viewer", "spectator");

    const trackEv = waitForEvent(spec, EVENTS.TRACK_CHANGED);
    p1.emit(EVENTS.SET_TRACK, {
      gridId: "main",
      trackId: "keys",
      patch: { volume: -6, muted: true },
    });
    expect((await trackEv).trackId).toBe("keys");
    expect(room.grids.main?.keys).toMatchObject({ volume: -6, muted: true });

    const specErr = waitForEvent(spec, EVENTS.ERROR);
    spec.emit(EVENTS.SET_NOTE, { gridId: "main", step: 1, pitch: 60, on: true });
    expect((await specErr).code).toBe(ERROR_CODES.NOT_ALLOWED);

    const badPitch = waitForEvent(p1, EVENTS.ERROR);
    p1.emit(EVENTS.SET_NOTE, { gridId: "main", step: 1, pitch: 61, on: true });
    expect((await badPitch).code).toBe(ERROR_CODES.INVALID_PAYLOAD);
    expect(room.grids.main?.keys.notes).toEqual([]);
  });

  it("keeps a Duel side's notes on its private channel", async () => {
    const room = srv.bundle.rooms.createRoom("duel");
    const a = await srv.connect();
    const b = await srv.connect();
    await join(a, room._id, "Alice");
    await join(b, room._id, "Bob");

    for (const [client, side] of [
      [a, "A"],
      [b, "B"],
    ] as const) {
      const stateP = waitForEvent(client, EVENTS.ROOM_STATE);
      client.emit(EVENTS.CHOOSE_SIDE, { side });
      await stateP;
    }
    const startedP = waitForEvent(a, EVENTS.MATCH_STARTED);
    a.emit(EVENTS.SET_READY, { ready: true });
    b.emit(EVENTS.SET_READY, { ready: true });
    await startedP;
    const buildP = waitForEvent(a, EVENTS.PHASE_CHANGED);
    srv.bundle.matchManager.transition(room, "THEME_DRAW_ENDED");
    expect((await buildP).phase).toBe("build");

    const ownEcho = waitForEvent(a, EVENTS.NOTE_CHANGED);
    const noLeak = expectNoEvent(b, EVENTS.NOTE_CHANGED, 120);
    a.emit(EVENTS.SET_NOTE, { gridId: "A", step: 3, pitch: 62, on: true });
    expect((await ownEcho).gridId).toBe("A");
    await noLeak;

    const wrongSide = waitForEvent(a, EVENTS.ERROR);
    a.emit(EVENTS.SET_NOTE, { gridId: "B", step: 3, pitch: 62, on: true });
    expect((await wrongSide).code).toBe(ERROR_CODES.NOT_OWNER);
    expect(room.grids.B?.keys.notes).toEqual([]);
  });
});
