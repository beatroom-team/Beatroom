import {
  PLAY_SCHEDULE_LEAD_MS,
  nextBarBoundary,
  type BpmChangedPayload,
  type TransportStartedPayload,
} from "@beatroom/shared";
import type { LiveRoom } from "../rooms/types.js";

/**
 * Transport mutations (plan §6.6, §6.8, §8; guide §5.5). Pure domain functions on a
 * LiveRoom: no Socket.io, no timers. `now` is server time in ms.
 * The transport is in-memory only (plan §9.3); only the BPM is persisted.
 */

/**
 * play: schedules the start PLAY_SCHEDULE_LEAD_MS ahead so every client can prepare.
 * Already playing: the current transport stays, so a second press restarts no one.
 */
export function applyPlay(room: LiveRoom, now: number): TransportStartedPayload {
  const { playing, startAt: current } = room.transport;
  const startAt = playing && current !== null ? current : now + PLAY_SCHEDULE_LEAD_MS;
  room.transport = { playing: true, startAt };
  room.lastActivity = now;
  return { startAt, bpm: room.bpm };
}

/** stop: idempotent. */
export function applyStop(room: LiveRoom): Record<string, never> {
  room.transport = { playing: false, startAt: null };
  return {};
}

/**
 * Changes the tempo, for set-bpm and the Chaos Tempo Shift. While playing, the loop re-anchors
 * at the next bar boundary of the OLD tempo, so everyone switches on the same downbeat
 * (plan §8). While stopped, startAt stays null. The caller bumps `version`.
 */
export function changeBpm(room: LiveRoom, bpm: number, now: number): void {
  const { playing, startAt } = room.transport;
  if (playing && startAt !== null) {
    room.transport = { playing: true, startAt: nextBarBoundary(startAt, room.bpm, now) };
  }
  room.bpm = bpm;
}

/** set-bpm. The same BPM again changes nothing and returns null (no broadcast). */
export function applySetBpm(room: LiveRoom, bpm: number, now: number): BpmChangedPayload | null {
  if (bpm === room.bpm) return null;
  changeBpm(room, bpm, now);
  room.version += 1;
  room.dirty = true;
  room.lastActivity = now;
  room.updatedAt = new Date(now);

  return { bpm, startAt: room.transport.startAt, version: room.version };
}
