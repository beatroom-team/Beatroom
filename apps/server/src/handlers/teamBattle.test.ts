import { ERROR_CODES, EVENTS } from "@beatroom/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  expectNoEvent,
  startTestServer,
  waitForEvent,
  type StartedTestServer,
} from "../test/socketTestUtils.js";

describe("Team Battle 2v2 integration (#55)", () => {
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

  it("runs a 2v2 match with shared teammate grids/cursors and zero cross-side leaks", async () => {
    const room = srv.bundle.rooms.createRoom("team");
    const a1 = await srv.connect();
    const a2 = await srv.connect();
    const b1 = await srv.connect();
    const b2 = await srv.connect();
    const fifth = await srv.connect();
    const spec = await srv.connect();

    const join = async (c: typeof a1, nickname: string, role: "player" | "spectator") => {
      const p = waitForEvent(c, EVENTS.ROOM_STATE);
      c.emit(EVENTS.JOIN_ROOM, { roomCode: room._id, nickname, color: "#00ffaa", role });
      return p;
    };

    const sA1 = await join(a1, "Alice", "player");
    await join(a2, "Alex", "player");
    await join(b1, "Bob", "player");
    await join(b2, "Bella", "player");
    await join(spec, "Jury", "spectator");

    // 5th player rejected with ROOM_FULL
    const fullP = waitForEvent(fifth, EVENTS.ERROR);
    fifth.emit(EVENTS.JOIN_ROOM, {
      roomCode: room._id,
      nickname: "Extra",
      color: "#ff0000",
      role: "player",
    });
    expect((await fullP).code).toBe(ERROR_CODES.ROOM_FULL);

    // Pick sides (2 per side)
    const choose = async (c: typeof a1, side: "A" | "B") => {
      const p = waitForEvent(c, EVENTS.ROOM_STATE);
      c.emit(EVENTS.CHOOSE_SIDE, { side });
      return p;
    };
    await choose(a1, "A");
    await choose(a2, "A");

    // 3rd player on Side A gets SIDE_FULL
    const sideFullP = waitForEvent(b1, EVENTS.ERROR);
    b1.emit(EVENTS.CHOOSE_SIDE, { side: "A" });
    expect((await sideFullP).code).toBe(ERROR_CODES.SIDE_FULL);

    await choose(b1, "B");
    await choose(b2, "B");

    // Ready up all 4 players -> match starts
    const startedP = waitForEvent(a1, EVENTS.MATCH_STARTED);
    a1.emit(EVENTS.SET_READY, { ready: true });
    a2.emit(EVENTS.SET_READY, { ready: true });
    b1.emit(EVENTS.SET_READY, { ready: true });
    b2.emit(EVENTS.SET_READY, { ready: true });
    await startedP;

    // Move to Build phase
    const buildP = waitForEvent(a1, EVENTS.PHASE_CHANGED);
    srv.bundle.matchManager.transition(room, "THEME_DRAW_ENDED");
    expect((await buildP).phase).toBe("build");

    // Teammate A1 edits grid A -> A2 receives step-changed, B1 and B2 receive NOTHING
    const a2StepP = waitForEvent(a2, EVENTS.STEP_CHANGED);
    const noLeakB1 = expectNoEvent(b1, EVENTS.STEP_CHANGED, 120);
    const noLeakB2 = expectNoEvent(b2, EVENTS.STEP_CHANGED, 120);

    a1.emit(EVENTS.TOGGLE_STEP, { gridId: "A", trackId: "kick", step: 0, value: true });

    const stepEv = await a2StepP;
    expect(stepEv.gridId).toBe("A");
    expect(stepEv.by).toBe(sA1.selfId);
    await Promise.all([noLeakB1, noLeakB2]);

    // Teammate A1 cursor reaches teammate A2, NEVER leaks to Side B
    const a2CursorP = waitForEvent(a2, EVENTS.CURSOR_MOVED);
    const noCursorB1 = expectNoEvent(b1, EVENTS.CURSOR_MOVED, 100);
    a1.emit(EVENTS.CURSOR_MOVE, { x: 0.25, y: 0.6 });

    expect(await a2CursorP).toEqual({ userId: sA1.selfId, x: 0.25, y: 0.6 });
    await noCursorB1;

    // Complete match -> Voting -> Results
    srv.bundle.matchManager.transition(room, "BUILD_ENDED");
    srv.bundle.matchManager.transition(room, "REVEAL_ENDED");

    const resultsP = waitForEvent(a1, EVENTS.MATCH_RESULTS);
    spec.emit(EVENTS.CAST_VOTE, { side: "A" });
    const results = await resultsP;
    expect(results.winner).toBe("A");
  });
});
