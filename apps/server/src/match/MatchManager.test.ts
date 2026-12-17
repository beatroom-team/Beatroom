import { EVENTS, PHASE_DURATIONS_MS, type PhaseChangedPayload } from "@beatroom/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLogger } from "../logger.js";
import { RoomManager } from "../rooms/RoomManager.js";
import type { BeatroomIO } from "../server.js";
import { MatchManager } from "./MatchManager.js";

const silentLog = createLogger({ stdout: () => {}, stderr: () => {} });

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

describe("MatchManager", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-14T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("drives timed transitions from lobby -> themeDraw -> build -> reveal with server timestamps", () => {
    const rooms = new RoomManager({ now: () => Date.now() });
    const room = rooms.createRoom("duel");
    const { io, emitted } = createMockIO();
    const manager = new MatchManager(io, { now: () => Date.now(), log: silentLog });

    const t0 = Date.now();
    expect(manager.transition(room, "ALL_READY")).toBe("themeDraw");
    expect(emitted[0]).toEqual({
      channel: `room:${room._id}`,
      event: EVENTS.PHASE_CHANGED,
      payload: {
        phase: "themeDraw",
        endsAt: t0 + PHASE_DURATIONS_MS.themeDraw,
      } satisfies PhaseChangedPayload,
    });

    // After 5 s themeDraw -> build
    vi.advanceTimersByTime(PHASE_DURATIONS_MS.themeDraw);
    expect(room.match?.phase).toBe("build");
    expect(emitted[1]?.payload).toEqual({
      phase: "build",
      endsAt: t0 + PHASE_DURATIONS_MS.themeDraw + PHASE_DURATIONS_MS.build,
    });

    // After 3 min build -> reveal (no automatic phase timer; reveal scheduler handles it)
    vi.advanceTimersByTime(PHASE_DURATIONS_MS.build);
    expect(room.match?.phase).toBe("reveal");
    expect(emitted[2]?.payload).toEqual({ phase: "reveal", endsAt: null });

    // Manual reveal -> voting -> results (after 30 s)
    expect(manager.transition(room, "REVEAL_ENDED")).toBe("voting");
    vi.advanceTimersByTime(PHASE_DURATIONS_MS.voting);
    expect(room.match?.phase).toBe("results");

    manager.clearTimers(room);
  });

  it("clears previous timers on early transition or eviction so stale timers never fire", () => {
    const rooms = new RoomManager({ now: () => Date.now() });
    const room = rooms.createRoom("duel");
    const { io } = createMockIO();
    const manager = new MatchManager(io, { now: () => Date.now(), log: silentLog });

    manager.transition(room, "ALL_READY");
    vi.advanceTimersByTime(PHASE_DURATIONS_MS.themeDraw);
    expect(room.match?.phase).toBe("build");

    // Evict / clear timers before build ends
    manager.clearTimers(room);
    vi.advanceTimersByTime(PHASE_DURATIONS_MS.build + 10_000);
    expect(room.match?.phase).toBe("build");
  });

  it("ignores forbidden transitions without mutating phase or broadcasting", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("duel");
    const { io, emitted } = createMockIO();
    const manager = new MatchManager(io, { log: silentLog });

    expect(manager.transition(room, "VOTING_ENDED")).toBeNull();
    expect(room.match?.phase).toBe("lobby");
    expect(emitted).toHaveLength(0);
  });

  it("stops the outcome loop when a match leaves Results, so a rematch starts silent", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("duel");
    const { io, emitted } = createMockIO();
    const manager = new MatchManager(io, { log: silentLog });
    room.match!.phase = "results";
    room.transport = { playing: true, startAt: 1_000 };

    expect(manager.transition(room, "REMATCH")).toBe("lobby");
    expect(room.transport).toEqual({ playing: false, startAt: null });
    expect(emitted).toContainEqual({
      channel: `room:${room._id}`,
      event: EVENTS.TRANSPORT_STOPPED,
      payload: {},
    });
  });

  it.each([
    ["BUILD_ENDED", "reveal"],
    ["DISCONNECT_TIMEOUT", "lobby"],
  ] as const)(
    "stops a side's Build loop on %s, before phase-changed, so Results starts fresh",
    (event, next) => {
      const rooms = new RoomManager();
      const room = rooms.createRoom("duel");
      const { io, emitted } = createMockIO();
      const manager = new MatchManager(io, { log: silentLog });
      room.match!.phase = "build";
      room.transport = { playing: true, startAt: 1_000 };

      expect(manager.transition(room, event)).toBe(next);
      expect(room.transport).toEqual({ playing: false, startAt: null });
      expect(emitted[0]).toEqual({
        channel: `room:${room._id}`,
        event: EVENTS.TRANSPORT_STOPPED,
        payload: {},
      });
      expect(emitted[1]?.event).toBe(EVENTS.PHASE_CHANGED);
    },
  );

  it("emits no transport-stopped when leaving Build with the transport stopped", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("duel");
    const { io, emitted } = createMockIO();
    const manager = new MatchManager(io, { log: silentLog });
    room.match!.phase = "build";

    expect(manager.transition(room, "BUILD_ENDED")).toBe("reveal");
    expect(emitted.map((e) => e.event)).not.toContain(EVENTS.TRANSPORT_STOPPED);
  });
});
