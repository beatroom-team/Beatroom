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
 * set-bpm: while playing, the loop re-anchors at the next bar boundary of the OLD tempo,
 * so everyone switches on the same downbeat (plan §8). While stopped, startAt stays null.
 * The same BPM again changes nothing and returns null (no broadcast).
 */
export function applySetBpm(room: LiveRoom, bpm: number, now: number): BpmChangedPayload | null {
  if (bpm === room.bpm) return null;
  const { playing, startAt } = room.transport;
  const anchor = playing && startAt !== null ? nextBarBoundary(startAt, room.bpm, now) : null;

  room.bpm = bpm;
  if (anchor !== null) room.transport = { playing: true, startAt: anchor };
  room.version += 1;
  room.dirty = true;
  room.lastActivity = now;
  room.updatedAt = new Date(now);

  return { bpm, startAt: anchor, version: room.version };
}
