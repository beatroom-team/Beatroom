import { ERROR_CODES, EVENTS, type StepChangedPayload } from "@beatroom/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestServer, waitForEvent, type StartedTestServer } from "../test/socketTestUtils.js";

describe("grid edit handlers integration", () => {
  let srv: StartedTestServer;

  beforeAll(async () => {
    srv = await startTestServer();
  });

  afterAll(async () => {
    await srv.close();
  });

  it("broadcasts step-changed and track-changed so simultaneous edits converge and rejects spectators", async () => {
    const room = srv.bundle.rooms.createRoom("jam");
    const p1 = await srv.connect();
    const p2 = await srv.connect();
    const spec = await srv.connect();

    const join = async (client: typeof p1, nickname: string, role: "player" | "spectator") => {
      const stateP = waitForEvent(client, EVENTS.ROOM_STATE);
      client.emit(EVENTS.JOIN_ROOM, { roomCode: room._id, nickname, color: "#00ffaa", role });
      return stateP;
    };

    await join(p1, "Alice", "player");
    await join(p2, "Bob", "player");
    await join(spec, "Viewer", "spectator");

    // Simultaneous edits to the same cell: both clients receive the exact same ordered sequence
    const seenBy1: StepChangedPayload[] = [];
    const seenBy2: StepChangedPayload[] = [];

    const bothDone = new Promise<void>((resolve) => {
      const check = () => {
        if (seenBy1.length === 2 && seenBy2.length === 2) resolve();
      };
      p1.on(EVENTS.STEP_CHANGED, (ev) => {
        seenBy1.push(ev);
        check();
      });
      p2.on(EVENTS.STEP_CHANGED, (ev) => {
        seenBy2.push(ev);
        check();
      });
    });

    p1.emit(EVENTS.TOGGLE_STEP, { gridId: "main", trackId: "kick", step: 0, value: true });
    p2.emit(EVENTS.TOGGLE_STEP, { gridId: "main", trackId: "kick", step: 0, value: false });

    await bothDone;
    expect(seenBy1).toEqual(seenBy2);
    expect(seenBy1[0]?.version).toBe(1);
    expect(seenBy1[1]?.version).toBe(2);

    // Track mix change broadcasts to all members
    const trackOn2 = waitForEvent(p2, EVENTS.TRACK_CHANGED);
    p1.emit(EVENTS.SET_TRACK, {
      gridId: "main",
      trackId: "hat",
      patch: { volume: -10, effects: { delayWet: 0.25 } },
    });
    const trackEv = await trackOn2;
    expect(trackEv.trackId).toBe("hat");
    expect(trackEv.version).toBe(3);

    // Spectator edit is rejected server-side
    const specErrP = waitForEvent(spec, EVENTS.ERROR);
    spec.emit(EVENTS.TOGGLE_STEP, { gridId: "main", trackId: "kick", step: 2, value: true });
    const specErr = await specErrP;
    expect(specErr.code).toBe(ERROR_CODES.NOT_ALLOWED);
  });
});
