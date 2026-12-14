import {
  EVENTS,
  loopDurationSec,
  PHASE_DURATIONS_MS,
  PLAY_SCHEDULE_LEAD_MS,
  REVEAL_LOOPS,
  type PhaseChangedPayload,
  type RevealPlayPayload,
} from "@beatroom/shared";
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

describe("synced reveal schedule (#39)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-14T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("plays Side A for 2 loops, then Side B for 2 loops, then transitions to Voting", () => {
    const rooms = new RoomManager({ now: () => Date.now() });
    const room = rooms.createRoom("duel");
    room.bpm = 120; // 2 s per loop => 4000 ms per side (2 loops)
    room.grids.A!.tracks[0]!.pattern[0] = "u_a";
    room.grids.B!.tracks[1]!.pattern[4] = "u_b";

    const { io, emitted } = createMockIO();
    const manager = new MatchManager(io, { now: () => Date.now(), log: silentLog });

    manager.transition(room, "ALL_READY");
    vi.advanceTimersByTime(PHASE_DURATIONS_MS.themeDraw);
    expect(room.match?.phase).toBe("build");

    // End build -> enters reveal and immediately emits reveal-play for side A
    const revealStartNow = Date.now() + PHASE_DURATIONS_MS.build;
    vi.advanceTimersByTime(PHASE_DURATIONS_MS.build);
    expect(room.match?.phase).toBe("reveal");

    const reveals = () =>
      emitted
        .filter((e) => e.event === EVENTS.REVEAL_PLAY)
        .map((e) => e.payload as RevealPlayPayload);

    const slotMs = Math.ceil(loopDurationSec(120) * REVEAL_LOOPS * 1_000);
    expect(slotMs).toBe(4_000);
    expect(reveals()).toHaveLength(1);
    expect(reveals()[0]).toMatchObject({
      side: "A",
      bpm: 120,
      loops: REVEAL_LOOPS,
      startAt: revealStartNow + PLAY_SCHEDULE_LEAD_MS,
    });
    expect(reveals()[0]?.grid.tracks[0]?.pattern[0]).toBe("u_a");

    // Advance slotMs -> Side B reveal-play emitted
    vi.advanceTimersByTime(slotMs);
    expect(reveals()).toHaveLength(2);
    expect(reveals()[1]).toMatchObject({
      side: "B",
      bpm: 120,
      loops: REVEAL_LOOPS,
      startAt: revealStartNow + PLAY_SCHEDULE_LEAD_MS + slotMs,
    });
    expect(reveals()[1]?.grid.tracks[1]?.pattern[4]).toBe("u_b");
    expect(room.match?.phase).toBe("reveal");

    // Advance remaining slotMs + lead -> Voting begins
    vi.advanceTimersByTime(slotMs + PLAY_SCHEDULE_LEAD_MS);
    expect(room.match?.phase).toBe("voting");

    const phaseEvents = emitted
      .filter((e) => e.event === EVENTS.PHASE_CHANGED)
      .map((e) => (e.payload as PhaseChangedPayload).phase);
    expect(phaseEvents).toEqual(["themeDraw", "build", "reveal", "voting"]);

    manager.clearTimers(room);
  });
});
