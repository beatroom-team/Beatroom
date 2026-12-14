import {
  EVENTS,
  loopDurationSec,
  PLAY_SCHEDULE_LEAD_MS,
  REVEAL_LOOPS,
  type RevealPlayPayload,
} from "@beatroom/shared";
import { roomChannel } from "../rooms/channels.js";
import type { LiveRoom } from "../rooms/types.js";
import type { BeatroomIO } from "../server.js";

/** Pure timing helper computing side A & B reveal start timestamps and total duration (ms). */
export function computeRevealSchedule(
  nowMs: number,
  bpm: number,
  loops: number = REVEAL_LOOPS,
): {
  startAtA: number;
  startAtB: number;
  endsAt: number;
  slotDurationMs: number;
} {
  const slotDurationMs = Math.ceil(loopDurationSec(bpm) * loops * 1_000);
  const startAtA = nowMs + PLAY_SCHEDULE_LEAD_MS;
  const startAtB = startAtA + slotDurationMs;
  const endsAt = startAtB + slotDurationMs;
  return { startAtA, startAtB, endsAt, slotDurationMs };
}

/**
 * Schedules synchronized 2-loop playback of Side A followed by Side B during Reveal,
 * then invokes `onRevealDone` to transition into Voting (plan §6.5, §6.6, §10.3).
 */
export function startRevealPlayback(
  io: BeatroomIO,
  room: LiveRoom,
  onRevealDone: () => void,
  now: () => number = Date.now,
): void {
  const match = room.match;
  if (!match || match.phase !== "reveal") return;

  const expectedPhaseId = match.phaseId;
  const gridA = room.grids.A;
  const gridB = room.grids.B;
  if (!gridA || !gridB) return;

  const schedule = computeRevealSchedule(now(), room.bpm, REVEAL_LOOPS);
  match.phaseEndsAt = schedule.endsAt;

  const emitSide = (side: "A" | "B", startAt: number) => {
    const payload: RevealPlayPayload = {
      side,
      grid: side === "A" ? gridA : gridB,
      bpm: room.bpm,
      startAt,
      loops: REVEAL_LOOPS,
    };
    io.to(roomChannel(room._id)).emit(EVENTS.REVEAL_PLAY, payload);
  };

  // Emit Side A immediately with PLAY_SCHEDULE_LEAD_MS lead time.
  emitSide("A", schedule.startAtA);

  // Schedule Side B emit right before Side A finishes so clients have full lead time.
  const delayBeforeEmitB = Math.max(0, schedule.startAtB - PLAY_SCHEDULE_LEAD_MS - now());
  match.revealTimer = setTimeout(() => {
    if (!room.match || room.match.phaseId !== expectedPhaseId) return;
    emitSide("B", schedule.startAtB);

    const delayBeforeVoting = Math.max(0, schedule.endsAt - now());
    room.match.revealTimer = setTimeout(() => {
      if (!room.match || room.match.phaseId !== expectedPhaseId) return;
      room.match.revealTimer = null;
      onRevealDone();
    }, delayBeforeVoting);
  }, delayBeforeEmitB);
}
