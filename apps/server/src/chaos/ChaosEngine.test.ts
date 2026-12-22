import {
  CHAOS_EFFECT_DURATION_MS,
  CHAOS_EVENT_MAX_MS,
  CHAOS_EVENT_MIN_MS,
  CHAOS_ROUND_MS,
  ERROR_CODES,
  EVENTS,
  MIX_TRACK_IDS,
  TRACK_IDS,
  type ChaosEndedPayload,
  type ChaosEventPayload,
  type ChaosStartedPayload,
  type RoomStatePayload,
  type TrackChangedPayload,
} from "@beatroom/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyPlay } from "../clock/transport.js";
import { createLogger } from "../logger.js";
import { roomChannel } from "../rooms/channels.js";
import { canEditTrack } from "../rooms/permissions.js";
import { RoomManager } from "../rooms/RoomManager.js";
import { reviewRecord } from "../scoring/review/reviewBeat.js";
import type { BeatroomIO } from "../server.js";
import { chaosRoom } from "../test/chaosFixtures.js";
import { ChaosEngine } from "./ChaosEngine.js";
import { mirror } from "./events/mirror.js";
import { muteRoulette } from "./events/muteRoulette.js";
import { tempoShift } from "./events/tempoShift.js";
import type { ChaosEventDefinition } from "./events/index.js";
import { freeze } from "./events/freeze.js";
import { assignTrackOwnership, pickNextChaosEventType, rotateOwnership } from "./ownership.js";

const silentLog = createLogger({ stdout: () => {}, stderr: () => {} });

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function createMockIO(onEmit?: (event: string, payload: unknown) => void) {
  const emitted: { channel: string; event: string; payload: unknown }[] = [];
  const io = {
    to(channel: string) {
      return {
        emit(event: string, payload: unknown) {
          onEmit?.(event, payload);
          // Copied, as the real server serializes a payload when it is emitted.
          emitted.push({ channel, event, payload: structuredClone(payload) });
        },
      };
    },
  } as unknown as BeatroomIO;

  return { io, emitted };
}

describe("Chaos ownership and event scheduling (#57)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-14T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("assigns 1–2 tracks per player across all 7 tracks (keys included) and rotates ownership cleanly", () => {
    const ownership = assignTrackOwnership(["u1", "u2", "u3", "u4"]);
    const allAssigned = Object.values(ownership).flat();

    expect(allAssigned.sort()).toEqual([...MIX_TRACK_IDS].sort());
    for (const tracks of Object.values(ownership)) {
      expect(tracks.length).toBeGreaterThanOrEqual(1);
      expect(tracks.length).toBeLessThanOrEqual(2);
    }

    const rotated = rotateOwnership(ownership);
    expect(rotated.u1).toEqual(ownership.u4);
    expect(rotated.u2).toEqual(ownership.u1);
  });

  it("never picks the same chaos event type twice in a row", () => {
    const rng = createSeededRng(42);
    const types = ["tempoShift", "trackSwap", "freeze", "mirror", "muteRoulette"] as const;
    let last: (typeof types)[number] | null = null;

    for (let i = 0; i < 30; i += 1) {
      const next = pickNextChaosEventType(types, last, rng);
      expect(next).not.toBe(last);
      last = next;
    }
  });

  it("runs a full 5-min Chaos round: chaos-started, events every 25–35 s, permissions enforced, chaos-ended", () => {
    const rng = createSeededRng(1337);
    const rooms = new RoomManager({ now: () => Date.now() });
    const room = rooms.createRoom("chaos");

    const users = ["Alice", "Bob", "Cara", "Dan"].map((nickname, idx) => {
      const added = rooms.addUser({
        roomCode: room._id,
        socketId: `s${idx}`,
        nickname,
        color: "#00ffaa",
        role: "player",
      });
      if (!added.ok) throw new Error("setup failed");
      return added.user;
    });

    const { io, emitted } = createMockIO();
    const engine = new ChaosEngine(io, { rng, now: () => Date.now(), log: silentLog });

    const startTime = Date.now();
    expect(engine.startRound(room)).toBe(true);

    // chaos-started emitted with roundEndsAt = start + 5 min
    const started = emitted.find((e) => e.event === EVENTS.CHAOS_STARTED)
      ?.payload as ChaosStartedPayload;
    expect(started.roundEndsAt).toBe(startTime + CHAOS_ROUND_MS);
    expect(Object.keys(started.ownership)).toHaveLength(4);

    // canEditTrack enforces ownership
    const alice = users[0]!;
    const aliceTrack = started.ownership[alice.id]![0]!;
    const otherTrack = TRACK_IDS.find((t) => !started.ownership[alice.id]!.includes(t))!;

    expect(canEditTrack(room, alice, "main", aliceTrack, Date.now())).toBeNull();
    expect(canEditTrack(room, alice, "main", otherTrack, Date.now())).toBe(ERROR_CODES.NOT_OWNER);

    // Verify nextEventDelayMs stays strictly in [25 s, 35 s]
    for (let i = 0; i < 20; i += 1) {
      const delay = engine.nextEventDelayMs();
      expect(delay).toBeGreaterThanOrEqual(CHAOS_EVENT_MIN_MS);
      expect(delay).toBeLessThanOrEqual(CHAOS_EVENT_MAX_MS);
    }

    // Advance full 5 minutes -> multiple events fire with no consecutive repeats, then chaos-ended
    vi.advanceTimersByTime(CHAOS_ROUND_MS);

    const chaosEvents = emitted
      .filter((e) => e.event === EVENTS.CHAOS_EVENT)
      .map((e) => e.payload as ChaosEventPayload);
    expect(chaosEvents.length).toBeGreaterThanOrEqual(7);
    for (let i = 1; i < chaosEvents.length; i += 1) {
      expect(chaosEvents[i]?.type).not.toBe(chaosEvents[i - 1]?.type);
    }

    const ended = emitted.filter((e) => e.event === EVENTS.CHAOS_ENDED);
    expect(ended).toHaveLength(1);
    expect(room.chaos).toBeUndefined();
  });
});

describe("Chaos event broadcasts and expiry (#58)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-14T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** A running round of the given events. rng 0: every delay is 25 s and the track is kick. */
  function startRound(events?: ChaosEventDefinition[], rng: () => number = () => 0) {
    const { room, players } = chaosRoom(4);
    const onRoomDirty = vi.fn();
    const seen: { version: number; roomVersion: number }[] = [];
    const { io, emitted } = createMockIO((event, payload) => {
      if (event === EVENTS.BPM_CHANGED || event === EVENTS.TRACK_CHANGED) {
        seen.push({
          version: (payload as { version: number }).version,
          roomVersion: room.version,
        });
      }
    });
    const engine = new ChaosEngine(io, { rng, log: silentLog, events, onRoomDirty });
    engine.startRound(room);
    const of = (event: string) => emitted.filter((e) => e.event === event);
    return { room, players, engine, emitted, seen, of, onRoomDirty };
  }

  it("fires at least 4 event types in a seeded round, with one growing version each", () => {
    const { of, seen, room } = startRound(undefined, createSeededRng(7));
    vi.advanceTimersByTime(CHAOS_ROUND_MS);

    const types = of(EVENTS.CHAOS_EVENT).map((e) => (e.payload as ChaosEventPayload).type);
    expect(new Set(types).size).toBeGreaterThanOrEqual(4);
    types.slice(1).forEach((type, i) => expect(type).not.toBe(types[i]));

    expect(of(EVENTS.BPM_CHANGED).length).toBeGreaterThan(1);
    expect(of(EVENTS.TRACK_CHANGED).length).toBeGreaterThan(1);
    for (const { version, roomVersion } of seen) expect(version).toBe(roomVersion);
    const versions = seen.map((s) => s.version);
    expect(versions).toEqual([...new Set(versions)].sort((a, b) => a - b));
    expect(room.version).toBeGreaterThanOrEqual(types.length);
  });

  it("Tempo Shift sends chaos-event, then bpm-changed with the final version", () => {
    const { room, emitted } = startRound([tempoShift]);
    applyPlay(room, Date.now());
    const { startAt } = room.transport;
    emitted.length = 0;
    vi.advanceTimersByTime(CHAOS_EVENT_MIN_MS);

    const channel = roomChannel(room._id);
    expect(room.version).toBe(1);
    expect(emitted).toEqual([
      {
        channel,
        event: EVENTS.CHAOS_EVENT,
        payload: { type: "tempoShift", params: { bpmDelta: -10 }, endsAt: null },
      },
      {
        channel,
        event: EVENTS.BPM_CHANGED,
        // A loop at 120 BPM lasts 4 s, so 25 s in, the next one starts 28 s after the first.
        payload: { bpm: 110, startAt: startAt! + 28_000, version: 1 },
      },
    ]);
  });

  it("Mirror sends every member one filtered snapshot with the mirrored grid", () => {
    const { room, players, of } = startRound([mirror]);
    room.grids.main!.tracks[0]!.pattern[0] = "a";
    vi.advanceTimersByTime(CHAOS_EVENT_MIN_MS);

    const states = of(EVENTS.ROOM_STATE);
    expect(states.map((s) => s.channel)).toEqual(players.map((p) => p.socketId));
    states.forEach((state, i) => {
      const payload = state.payload as RoomStatePayload;
      expect(payload.selfId).toBe(players[i]!.id);
      expect(payload.version).toBe(1);
      expect(payload.grids.main!.tracks[0]!.pattern).toHaveLength(32);
      expect(payload.grids.main!.tracks[0]!.pattern[31]).toBe("a");
      expect(Array.isArray(payload.users)).toBe(true);
      expect(Object.keys(payload.chaos!).sort()).toEqual(["frozen", "ownership", "roundEndsAt"]);
    });
  });

  it("Mute Roulette sends track-changed at both ends and marks the room dirty each time", () => {
    const { room, of, onRoomDirty } = startRound([muteRoulette]);
    vi.advanceTimersByTime(CHAOS_EVENT_MIN_MS);
    const change = (muted: boolean, version: number) => ({
      gridId: "main",
      trackId: "kick",
      patch: { muted },
      version,
      by: "chaos",
    });
    expect(of(EVENTS.TRACK_CHANGED).map((e) => e.payload)).toEqual([change(true, 1)]);
    expect(onRoomDirty).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(CHAOS_EFFECT_DURATION_MS);
    expect(of(EVENTS.TRACK_CHANGED).map((e) => e.payload)).toEqual([
      change(true, 1),
      change(false, 2),
    ]);
    expect(onRoomDirty).toHaveBeenCalledTimes(2);
    expect(room.chaos!.effectTimers.size).toBe(0);
  });

  it("sends nothing when a roulette expires on a track that was already muted", () => {
    const { room, of, onRoomDirty } = startRound([muteRoulette]);
    room.grids.main!.tracks[0]!.muted = true;
    vi.advanceTimersByTime(CHAOS_EVENT_MIN_MS + CHAOS_EFFECT_DURATION_MS);
    expect(of(EVENTS.TRACK_CHANGED)).toHaveLength(1);
    expect(room.grids.main!.tracks[0]!.muted).toBe(true);
    expect(room.chaos!.muted).toEqual({});
    expect(onRoomDirty).toHaveBeenCalledTimes(1);
  });

  it("a freeze ends without a version bump or save: it is in-memory only (plan §9.3)", () => {
    const { room, emitted, onRoomDirty } = startRound([freeze]);
    vi.advanceTimersByTime(CHAOS_EVENT_MIN_MS);
    expect(room.chaos!.frozen).toHaveProperty("kick");
    const sent = emitted.length;
    vi.advanceTimersByTime(CHAOS_EFFECT_DURATION_MS);
    expect(room.chaos!.frozen).toEqual({});
    expect(room.version).toBe(1);
    expect(onRoomDirty).toHaveBeenCalledTimes(1);
    expect(emitted).toHaveLength(sent);
  });

  it("never runs an expiry after stopRound", () => {
    const { room, engine, emitted } = startRound([muteRoulette]);
    vi.advanceTimersByTime(CHAOS_EVENT_MIN_MS);
    engine.stopRound(room);
    const sent = emitted.length;
    vi.advanceTimersByTime(CHAOS_ROUND_MS);
    expect(emitted).toHaveLength(sent);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("restores a roulette cut short by the end of the round before chaos-ended", () => {
    // rng 0.45: an event every 29.5 s, so the tenth starts 5 s before the round ends.
    const { room, emitted } = startRound([muteRoulette], () => 0.45);
    vi.advanceTimersByTime(CHAOS_ROUND_MS - 1);
    expect(room.grids.main!.tracks.some((t) => t.muted)).toBe(true);
    vi.advanceTimersByTime(1);

    const [restored, ended] = emitted.slice(-2);
    expect((restored!.payload as TrackChangedPayload).patch).toEqual({ muted: false });
    expect(ended!.event).toBe(EVENTS.CHAOS_ENDED);
    const { finalGrid, review } = ended!.payload as ChaosEndedPayload;
    // The review reads the settled beat, after the mute was undone (#141).
    expect(review).toEqual(reviewRecord(finalGrid, room.bpm));
    expect(finalGrid.tracks.some((t) => t.muted)).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("starts on first player join, re-deals on later joins/leaves, and stops when empty (#188)", () => {
    const rooms = new RoomManager({ now: () => 1_000 });
    const room = rooms.createRoom("chaos");
    const { io, emitted } = createMockIO();
    const engine = new ChaosEngine(io, { rng: () => 0.5, now: () => 1_000, log: silentLog });

    // A spectator joining an empty room does not start a round.
    const spec = rooms.addUser({
      roomCode: room._id,
      socketId: "s_spec",
      nickname: "Sam",
      color: "#aaa",
      role: "spectator",
    });
    if (!spec.ok) throw new Error("expected ok");
    engine.handlePlayerJoined(room, spec.user);
    expect(room.chaos).toBeUndefined();

    // First player starts the round and owns all 7 tracks.
    const p1 = rooms.addUser({
      roomCode: room._id,
      socketId: "s_1",
      nickname: "Alice",
      color: "#ff0",
      role: "player",
    });
    if (!p1.ok) throw new Error("expected ok");
    engine.handlePlayerJoined(room, p1.user);
    expect(room.chaos).toBeDefined();
    const roundEndsAt = room.chaos!.roundEndsAt;
    expect(room.chaos!.ownership[p1.user.id]).toHaveLength(7);

    // Second player joins mid-round: ownership re-deals evenly without resetting the clock.
    const p2 = rooms.addUser({
      roomCode: room._id,
      socketId: "s_2",
      nickname: "Bob",
      color: "#0ff",
      role: "player",
    });
    if (!p2.ok) throw new Error("expected ok");
    engine.handlePlayerJoined(room, p2.user);
    expect(room.chaos!.roundEndsAt).toBe(roundEndsAt);
    expect(room.chaos!.ownership[p1.user.id]).toHaveLength(4);
    expect(room.chaos!.ownership[p2.user.id]).toHaveLength(3);
    expect(emitted.at(-1)?.event).toBe(EVENTS.OWNERSHIP_CHANGED);

    // Second player leaves: first player regains all 7 tracks.
    rooms.removeUser("s_2");
    engine.handlePlayerLeft(room, p2.user);
    expect(room.chaos!.ownership[p1.user.id]).toHaveLength(7);
    expect(room.chaos!.ownership[p2.user.id]).toBeUndefined();

    // Last player leaves: round stops and all timers are cleared.
    rooms.removeUser("s_1");
    engine.handlePlayerLeft(room, p1.user);
    expect(room.chaos).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("never starts a new Chaos round on a finished room (#188)", () => {
    const rooms = new RoomManager({ now: () => 1_000 });
    const room = rooms.createRoom("chaos");
    room.finished = { name: "Done", finishedAt: 900, by: "u_old" };
    const { io } = createMockIO();
    const engine = new ChaosEngine(io, { rng: () => 0.5, now: () => 1_000, log: silentLog });
    const p1 = rooms.addUser({
      roomCode: room._id,
      socketId: "s_1",
      nickname: "Alice",
      color: "#ff0",
      role: "player",
    });
    if (!p1.ok) throw new Error("expected ok");
    engine.handlePlayerJoined(room, p1.user);
    expect(room.chaos).toBeUndefined();
  });
});
