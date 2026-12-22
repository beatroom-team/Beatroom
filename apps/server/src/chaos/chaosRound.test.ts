import {
  CHAOS_EFFECT_DURATION_MS,
  CHAOS_EVENT_MIN_MS,
  ERROR_CODES,
  EVENTS,
  type Role,
} from "@beatroom/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rngOf } from "../test/chaosFixtures.js";
import {
  startTestServer,
  waitForEvent,
  type StartedTestServer,
  type TestClient,
} from "../test/socketTestUtils.js";

// waitForEvent times out on the faked clock too, so it must outlast every advance below.
const WAIT_MS = 120_000;

describe("a Chaos round over real sockets (#58)", () => {
  let server: StartedTestServer | undefined;

  afterEach(async () => {
    vi.useRealTimers();
    await server?.close();
  });

  it("sends Tempo Shift and Mute Roulette to everyone and enforces the mute", async () => {
    const rng = rngOf(
      ...[0], // auto-started round on Alice's join (stopped before fake-timer restart below)
      ...[0], // first event after 25 s
      ...[0, 0.5, 0], // the 1st type, Tempo Shift: up, by 10
      ...[0], // next event 25 s later
      ...[0.99, 0], // the last type, Mute Roulette: kick
    );
    let skippedMs = 0;
    server = await startTestServer({ rng, now: () => Date.now() + skippedMs });
    const advance = (ms: number) => {
      skippedMs += ms;
      vi.advanceTimersByTime(ms);
    };
    const { bundle } = server;
    const room = bundle.rooms.createRoom("chaos");

    const join = async (nickname: string, role: Role): Promise<TestClient> => {
      const client = await server!.connect();
      const joined = waitForEvent(client, EVENTS.ROOM_STATE);
      client.emit(EVENTS.JOIN_ROOM, { roomCode: room._id, nickname, color: "#00ffaa", role });
      await joined;
      return client;
    };
    const kickOwner = await join("Alice", "player"); // the first player owns the first track
    const other = await join("Bob", "player");
    const spectator = await join("Sam", "spectator");
    const clients = [kickOwner, other, spectator];
    const everyone = <K extends Parameters<typeof waitForEvent>[1]>(event: K) =>
      Promise.all(clients.map((client) => waitForEvent(client, event, WAIT_MS)));

    // Faked only once the sockets are up: the engine's timers are then ours to advance, while
    // network I/O stays real and the heartbeats keep the real timers they started with. Date
    // stays real too: the client drops a connection whose heartbeat looks overdue, so only the
    // server's injected clock jumps.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    const started = everyone(EVENTS.TRANSPORT_STARTED);
    kickOwner.emit(EVENTS.PLAY, {});
    const startAt = (await started)[0]!.startAt;
    expect(bundle.chaosEngine.startRound(room)).toBe(true);

    const shift = Promise.all([everyone(EVENTS.CHAOS_EVENT), everyone(EVENTS.BPM_CHANGED)]);
    advance(CHAOS_EVENT_MIN_MS);
    const [shiftEvents, bpmChanges] = await shift;
    const bpmChanged = { bpm: 130, startAt: startAt + 28_000, version: room.version };
    for (const event of shiftEvents) {
      expect(event).toEqual({ type: "tempoShift", params: { bpmDelta: 10 }, endsAt: null });
    }
    for (const change of bpmChanges) expect(change).toEqual(bpmChanged);

    const mute = Promise.all([everyone(EVENTS.CHAOS_EVENT), everyone(EVENTS.TRACK_CHANGED)]);
    advance(CHAOS_EVENT_MIN_MS);
    const [muteEvents, mutes] = await mute;
    for (const event of muteEvents) {
      expect(event).toMatchObject({ type: "muteRoulette", params: { trackId: "kick" } });
    }
    for (const change of mutes) {
      expect(change).toMatchObject({ trackId: "kick", patch: { muted: true }, by: "chaos" });
    }

    const unmute = { gridId: "main", trackId: "kick", patch: { muted: false } } as const;
    const codeFor = async (client: TestClient) => {
      const error = waitForEvent(client, EVENTS.ERROR, WAIT_MS);
      client.emit(EVENTS.SET_TRACK, unmute);
      return (await error).code;
    };
    expect(await codeFor(kickOwner)).toBe(ERROR_CODES.TRACK_FROZEN);
    expect(await codeFor(other)).toBe(ERROR_CODES.NOT_OWNER);
    expect(await codeFor(spectator)).toBe(ERROR_CODES.NOT_ALLOWED);
    expect(room.grids.main!.tracks[0]!.muted).toBe(true);

    const restore = everyone(EVENTS.TRACK_CHANGED);
    advance(CHAOS_EFFECT_DURATION_MS);
    for (const change of await restore) {
      expect(change).toMatchObject({ patch: { muted: false }, version: room.version });
    }
  });

  it("auto-starts one shared Chaos round for real players without practice bots (#188)", async () => {
    server = await startTestServer({ rng: () => 0.5 });
    const room = server.bundle.rooms.createRoom("chaos");

    const alice = await server.connect();
    const aliceStatePromise = waitForEvent(alice, EVENTS.ROOM_STATE);
    alice.emit(EVENTS.JOIN_ROOM, {
      roomCode: room._id,
      nickname: "Alice",
      color: "#ff5d73",
      role: "player",
    });
    const aliceState = await aliceStatePromise;

    expect(aliceState.users).toHaveLength(1);
    expect(aliceState.chaos).toBeDefined();
    expect(aliceState.chaos!.ownership[aliceState.selfId]).toHaveLength(7);

    // Bob joins the same room as a real player (not forced to spectator, no practice bots).
    const aliceOwnershipUpdate = waitForEvent(alice, EVENTS.OWNERSHIP_CHANGED);
    const aliceSeesBob = waitForEvent(alice, EVENTS.USER_JOINED);
    const bob = await server.connect();
    const bobStatePromise = waitForEvent(bob, EVENTS.ROOM_STATE);
    bob.emit(EVENTS.JOIN_ROOM, {
      roomCode: room._id,
      nickname: "Bob",
      color: "#00ffaa",
      role: "player",
    });
    const [bobState, ownershipUpdate, joinedEvent] = await Promise.all([
      bobStatePromise,
      aliceOwnershipUpdate,
      aliceSeesBob,
    ]);

    expect(joinedEvent.user.nickname).toBe("Bob");
    expect(bobState.users.map((u) => u.nickname)).toEqual(["Alice", "Bob"]);
    expect(bobState.chaos).toBeDefined();
    expect(bobState.chaos!.roundEndsAt).toBe(aliceState.chaos!.roundEndsAt);
    expect(bobState.chaos!.ownership).toEqual(ownershipUpdate.ownership);
    expect(bobState.chaos!.ownership[aliceState.selfId]).toHaveLength(4);
    expect(bobState.chaos!.ownership[bobState.selfId]).toHaveLength(3);
  });
});
