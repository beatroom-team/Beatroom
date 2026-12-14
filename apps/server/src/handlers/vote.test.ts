import { ERROR_CODES, EVENTS } from "@beatroom/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestServer, waitForEvent, type StartedTestServer } from "../test/socketTestUtils.js";

describe("cast-vote integration (#46)", () => {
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

  it("broadcasts vote-progress, blocks duplicate/player votes, and closes Voting when all spectators vote", async () => {
    const room = srv.bundle.rooms.createRoom("duel");
    const player = await srv.connect();
    const spec1 = await srv.connect();
    const spec2 = await srv.connect();

    const join = async (c: typeof player, nickname: string, role: "player" | "spectator") => {
      const p = waitForEvent(c, EVENTS.ROOM_STATE);
      c.emit(EVENTS.JOIN_ROOM, { roomCode: room._id, nickname, color: "#00ffaa", role });
      return p;
    };

    await join(player, "Alice", "player");
    await join(spec1, "Jury1", "spectator");
    await join(spec2, "Jury2", "spectator");

    // Advance match directly to voting for test
    room.match!.phase = "reveal";
    const votingP = waitForEvent(spec1, EVENTS.PHASE_CHANGED);
    srv.bundle.matchManager.transition(room, "REVEAL_ENDED");
    expect((await votingP).phase).toBe("voting");

    // Player vote rejected
    const playerErrP = waitForEvent(player, EVENTS.ERROR);
    player.emit(EVENTS.CAST_VOTE, { side: "A" });
    expect((await playerErrP).code).toBe(ERROR_CODES.NOT_ALLOWED);

    // First spectator votes A -> vote-progress broadcast
    const progress1P = waitForEvent(player, EVENTS.VOTE_PROGRESS);
    spec1.emit(EVENTS.CAST_VOTE, { side: "A" });
    expect(await progress1P).toEqual({ A: 1, B: 0 });

    // Second vote from same spectator rejected
    const dupErrP = waitForEvent(spec1, EVENTS.ERROR);
    spec1.emit(EVENTS.CAST_VOTE, { side: "B" });
    expect((await dupErrP).code).toBe(ERROR_CODES.ALREADY_VOTED);

    // Second spectator votes A -> all spectators voted -> transitions immediately to results
    const resultsPhaseP = waitForEvent(player, EVENTS.PHASE_CHANGED);
    const progress2P = waitForEvent(player, EVENTS.VOTE_PROGRESS);
    spec2.emit(EVENTS.CAST_VOTE, { side: "A" });

    const [progress2, nextPhase] = await Promise.all([progress2P, resultsPhaseP]);
    expect(progress2).toEqual({ A: 2, B: 0 });
    expect(nextPhase.phase).toBe("results");
  });
});
