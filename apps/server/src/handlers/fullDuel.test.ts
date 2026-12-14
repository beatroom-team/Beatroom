import { EVENTS } from "@beatroom/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestServer, waitForEvent, type StartedTestServer } from "../test/socketTestUtils.js";

describe("full Duel lifecycle: lobby -> build -> reveal -> voting -> results -> rematch (#47)", () => {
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

  it("runs a complete Duel, emits match-results with deterministic winner, and resets cleanly on rematch", async () => {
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
    await join(spec, "Jury", "spectator");

    // 1. Lobby: choose sides & ready up
    const aChosen = waitForEvent(a, EVENTS.ROOM_STATE);
    a.emit(EVENTS.CHOOSE_SIDE, { side: "A" });
    await aChosen;

    const bChosen = waitForEvent(b, EVENTS.ROOM_STATE);
    b.emit(EVENTS.CHOOSE_SIDE, { side: "B" });
    await bChosen;

    const matchStartedP = waitForEvent(a, EVENTS.MATCH_STARTED);
    a.emit(EVENTS.SET_READY, { ready: true });
    b.emit(EVENTS.SET_READY, { ready: true });
    await matchStartedP;

    // 2. Build: Side A builds a strong beat, Side B leaves grid empty
    const buildP = waitForEvent(a, EVENTS.PHASE_CHANGED);
    srv.bundle.matchManager.transition(room, "THEME_DRAW_ENDED");
    expect((await buildP).phase).toBe("build");

    const toggleA = async (trackId: "kick" | "snare" | "hat" | "clap", step: number) => {
      const p = waitForEvent(a, EVENTS.STEP_CHANGED);
      a.emit(EVENTS.TOGGLE_STEP, { gridId: "A", trackId, step, value: true });
      await p;
    };

    await toggleA("kick", 0);
    await toggleA("kick", 8);
    await toggleA("clap", 4);
    await toggleA("clap", 12);
    await toggleA("hat", 1);
    await toggleA("hat", 5);

    // 3. Reveal -> Voting
    const revealPlayP = waitForEvent(spec, EVENTS.REVEAL_PLAY);
    srv.bundle.matchManager.transition(room, "BUILD_ENDED");
    const firstReveal = await revealPlayP;
    expect(firstReveal.side).toBe("A");

    const votingP = waitForEvent(spec, EVENTS.PHASE_CHANGED);
    srv.bundle.matchManager.transition(room, "REVEAL_ENDED");
    expect((await votingP).phase).toBe("voting");

    // 4. Spectator votes for A -> Voting closes -> match-results emitted
    const resultsOnA = waitForEvent(a, EVENTS.MATCH_RESULTS);
    const resultsOnSpec = waitForEvent(spec, EVENTS.MATCH_RESULTS);
    spec.emit(EVENTS.CAST_VOTE, { side: "A" });

    const [resA, resSpec] = await Promise.all([resultsOnA, resultsOnSpec]);
    expect(resA).toEqual(resSpec);
    expect(resA.winner).toBe("A");
    expect(resA.scores.A.final).toBeGreaterThan(resA.scores.B.final);
    expect(resA.scores.A.vote).toBe(100);
    expect(resA.judgeComment).toContain("Side A");

    // 5. Rematch returns to Lobby, keeps sides, resets grids & ready flags
    const lobbyPhaseP = waitForEvent(a, EVENTS.PHASE_CHANGED);
    const aRematchStateP = waitForEvent(a, EVENTS.ROOM_STATE);
    a.emit(EVENTS.REMATCH, {});

    const [lobbyPhase, rematchState] = await Promise.all([lobbyPhaseP, aRematchStateP]);
    expect(lobbyPhase.phase).toBe("lobby");
    const alice = rematchState.users.find((u) => u.nickname === "Alice");
    const bob = rematchState.users.find((u) => u.nickname === "Bob");
    expect(alice?.side).toBe("A");
    expect(alice?.ready).toBe(false);
    expect(bob?.side).toBe("B");
    expect(bob?.ready).toBe(false);
    expect(rematchState.grids.A?.tracks[0]?.pattern.every((s) => s === null)).toBe(true);
    expect(rematchState.grids.B).toBeUndefined();
  });
});
