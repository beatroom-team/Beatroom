import { ERROR_CODES, EVENTS } from "@beatroom/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  expectNoEvent,
  startTestServer,
  waitForEvent,
  type StartedTestServer,
} from "../test/socketTestUtils.js";

describe("side channels, lobby ready-up and zero opponent grid leaks (#37)", () => {
  let srv: StartedTestServer;

  beforeAll(async () => {
    srv = await startTestServer();
  });

  afterAll(async () => {
    for (const room of srv.bundle.rooms.allRooms()) {
      srv.bundle.matchManager.clearTimers(room);
    }
    await srv.close();
  });

  it("isolates Side A and Side B edits/cursors before Reveal and hides opponent grids in snapshots", async () => {
    const room = srv.bundle.rooms.createRoom("duel");
    const a = await srv.connect();
    const b = await srv.connect();
    const spec = await srv.connect();

    const join = async (c: typeof a, nickname: string, role: "player" | "spectator") => {
      const p = waitForEvent(c, EVENTS.ROOM_STATE);
      c.emit(EVENTS.JOIN_ROOM, { roomCode: room._id, nickname, color: "#00ffaa", role });
      return p;
    };

    await join(a, "Alice", "player");
    await join(b, "Bob", "player");

    // Choose sides
    const aStateP = waitForEvent(a, EVENTS.ROOM_STATE);
    a.emit(EVENTS.CHOOSE_SIDE, { side: "A" });
    const aState = await aStateP;
    expect(Object.keys(aState.grids)).toEqual(["A"]);

    // Second player trying to take already-full side A in Duel gets SIDE_FULL
    const fullErrP = waitForEvent(b, EVENTS.ERROR);
    b.emit(EVENTS.CHOOSE_SIDE, { side: "A" });
    expect((await fullErrP).code).toBe(ERROR_CODES.SIDE_FULL);

    const bStateP = waitForEvent(b, EVENTS.ROOM_STATE);
    b.emit(EVENTS.CHOOSE_SIDE, { side: "B" });
    const bState = await bStateP;
    expect(Object.keys(bState.grids)).toEqual(["B"]);

    // Ready up -> triggers match-started and themeDraw
    const matchStartedP = waitForEvent(a, EVENTS.MATCH_STARTED);
    const phaseChangedP = waitForEvent(a, EVENTS.PHASE_CHANGED);
    a.emit(EVENTS.SET_READY, { ready: true });
    b.emit(EVENTS.SET_READY, { ready: true });

    const [started, phase] = await Promise.all([matchStartedP, phaseChangedP]);
    expect(started.theme.title).toBeTruthy();
    expect(phase.phase).toBe("themeDraw");

    // Advance immediately into build for this integration test
    const buildP = waitForEvent(a, EVENTS.PHASE_CHANGED);
    srv.bundle.matchManager.transition(room, "THEME_DRAW_ENDED");
    expect((await buildP).phase).toBe("build");

    // Spectator joining mid-Build sees ZERO grids
    const specState = await join(spec, "Jury", "spectator");
    expect(Object.keys(specState.grids)).toEqual([]);

    // Side B edits grid B -> Side B receives step-changed, Side A and Spectator NEVER receive it
    const bSeesOwnEdit = waitForEvent(b, EVENTS.STEP_CHANGED);
    const aGetsNoLeak = expectNoEvent(a, EVENTS.STEP_CHANGED, 120);
    const specGetsNoLeak = expectNoEvent(spec, EVENTS.STEP_CHANGED, 120);

    b.emit(EVENTS.TOGGLE_STEP, { gridId: "B", trackId: "kick", step: 0, value: true });

    const editEv = await bSeesOwnEdit;
    expect(editEv.gridId).toBe("B");
    await Promise.all([aGetsNoLeak, specGetsNoLeak]);

    // Side A cannot edit Side B's grid
    const crossSideErrP = waitForEvent(a, EVENTS.ERROR);
    a.emit(EVENTS.TOGGLE_STEP, { gridId: "B", trackId: "kick", step: 4, value: true });
    expect((await crossSideErrP).code).toBe(ERROR_CODES.NOT_OWNER);

    // Side B cursor never leaks to Side A
    const aGetsNoCursor = expectNoEvent(a, EVENTS.CURSOR_MOVED, 100);
    b.emit(EVENTS.CURSOR_MOVE, { x: 0.5, y: 0.5 });
    await aGetsNoCursor;
  });
});
