import {
  EVENTS,
  PHASE_DURATIONS_MS,
  type MatchStartedPayload,
  type Side,
  type Theme,
} from "@beatroom/shared";
import { afterEach, describe, expect, it } from "vitest";
import { THEME_POOL } from "../match/themes.js";
import {
  startTestServer,
  waitForEvent,
  type StartedTestServer,
  type TestClient,
} from "../test/socketTestUtils.js";

/** Records every match-started a client receives, in order. */
function collectStarts(client: TestClient): MatchStartedPayload[] {
  const seen: MatchStartedPayload[] = [];
  client.on(EVENTS.MATCH_STARTED, (payload) => seen.push(payload));
  return seen;
}

describe("match-started per channel (#38, plan §6.4)", () => {
  let srv: StartedTestServer | undefined;

  afterEach(async () => {
    if (!srv) return;
    for (const room of srv.bundle.rooms.allRooms()) {
      srv.bundle.matchManager.clearTimers(room);
    }
    await srv.close();
    srv = undefined;
  });

  async function setUp(
    server: StartedTestServer,
    mode: "duel" | "team",
    sides: Side[],
    spectators: number,
  ) {
    const room = server.bundle.rooms.createRoom(mode);
    const join = async (role: "player" | "spectator", nickname: string) => {
      const c = await server.connect();
      const state = waitForEvent(c, EVENTS.ROOM_STATE);
      c.emit(EVENTS.JOIN_ROOM, { roomCode: room._id, nickname, color: "#00ffaa", role });
      return { c, state: await state };
    };

    const players: TestClient[] = [];
    for (const [i, side] of sides.entries()) {
      const { c } = await join("player", `P${i}`);
      const chosen = waitForEvent(c, EVENTS.ROOM_STATE);
      c.emit(EVENTS.CHOOSE_SIDE, { side });
      await chosen;
      players.push(c);
    }
    const specs: TestClient[] = [];
    for (let i = 0; i < spectators; i += 1) {
      specs.push((await join("spectator", `Jury${i}`)).c);
    }
    return { room, players, specs, join };
  }

  /** Readies every player, then waits until each client saw the themeDraw phase. */
  async function readyUp(players: TestClient[], everyone: TestClient[]) {
    const phases = everyone.map((c) => waitForEvent(c, EVENTS.PHASE_CHANGED));
    for (const p of players) p.emit(EVENTS.SET_READY, { ready: true });
    for (const phase of await Promise.all(phases)) expect(phase.phase).toBe("themeDraw");
  }

  it("draws from the pool with the injected rng; players get constraints, spectators do not", async () => {
    const rng = () => 0.5;
    const expected = THEME_POOL[Math.floor(0.5 * THEME_POOL.length)] as Theme;
    srv = await startTestServer({ rng, now: () => 1_000 });

    const { room, players, specs, join } = await setUp(srv, "duel", ["A", "B"], 1);
    const [spec] = specs as [TestClient];
    const playerStarts = players.map(collectStarts);
    const specStarts = collectStarts(spec);

    // Events arrive in order per socket, so match-started has landed once phase-changed has.
    await readyUp(players, [...players, spec]);

    for (const starts of playerStarts) {
      expect(starts).toHaveLength(1);
      expect(starts[0]).toEqual({
        theme: expected,
        constraints: expected.constraints,
        buildEndsAt: 1_000 + PHASE_DURATIONS_MS.themeDraw + PHASE_DURATIONS_MS.build,
      });
    }

    expect(specStarts).toHaveLength(1);
    expect(specStarts[0]?.theme).toEqual(expected);
    expect(specStarts[0]).not.toHaveProperty("constraints");
    expect(specStarts[0]?.buildEndsAt).toBe(
      1_000 + PHASE_DURATIONS_MS.themeDraw + PHASE_DURATIONS_MS.build,
    );

    // The drawn BPM becomes the room BPM, and the next snapshot carries it.
    expect(room.bpm).toBe(expected.bpm);
    const late = await join("spectator", "Late");
    expect(late.state.bpm).toBe(expected.bpm);
  });

  it("sends Tag Team teammates on both sides the constraints and spectators none", async () => {
    const theme: Theme = {
      title: "Test theme",
      bpm: 133,
      constraints: [{ kind: "forbidTrack", trackId: "keys" }],
    };
    srv = await startTestServer({ drawTheme: () => theme });

    const { room, players, specs } = await setUp(srv, "team", ["A", "A", "B", "B"], 2);
    const playerStarts = players.map(collectStarts);
    const specStarts = specs.map(collectStarts);

    await readyUp(players, [...players, ...specs]);

    for (const starts of playerStarts) {
      expect(starts).toHaveLength(1);
      expect(starts[0]?.constraints).toEqual(theme.constraints);
      expect(starts[0]?.theme).toEqual(theme);
    }
    for (const starts of specStarts) {
      expect(starts).toHaveLength(1);
      expect(starts[0]).not.toHaveProperty("constraints");
      expect(starts[0]?.theme).toEqual(theme);
    }
    expect(room.bpm).toBe(133);
  });
});
