import {
  CHAOS_EVENT_MAX_MS,
  CHAOS_EVENT_MIN_MS,
  CHAOS_ROUND_MS,
  ERROR_CODES,
  EVENTS,
  MIX_TRACK_IDS,
  TRACK_IDS,
  type ChaosEventPayload,
  type ChaosStartedPayload,
} from "@beatroom/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLogger } from "../logger.js";
import { canEditTrack } from "../rooms/permissions.js";
import { RoomManager } from "../rooms/RoomManager.js";
import type { BeatroomIO } from "../server.js";
import { ChaosEngine } from "./ChaosEngine.js";
import { assignTrackOwnership, pickNextChaosEventType, rotateOwnership } from "./ownership.js";

const silentLog = createLogger({ stdout: () => {}, stderr: () => {} });

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function createMockIO() {
  const emitted: { channel: string; event: string; payload: unknown }[] = [];
  const io = {
    to(channel: string) {
      return {
        emit(event: string, payload: unknown) {
          emitted.push({ channel, event, payload });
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
