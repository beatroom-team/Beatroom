import type { GridId, Side } from "@beatroom/shared";
import type { LiveRoom } from "./types.js";

/** Socket.io channel naming helpers (plan §4.1, guide §5.2). */
export function roomChannel(code: string): string {
  return `room:${code}`;
}

export function sideChannel(code: string, side: Side): string {
  return `room:${code}:side:${side}`;
}

export function spectatorsChannel(code: string): string {
  return `room:${code}:spectators`;
}

/**
 * Picks the exact broadcast channel for a grid edit so private side edits in Duel/Team Battle
 * can never accidentally leak to `room:{code}` (guide §5.2).
 */
export function channelForGrid(room: LiveRoom, gridId: GridId): string {
  if ((room.mode === "duel" || room.mode === "team") && (gridId === "A" || gridId === "B")) {
    return sideChannel(room._id, gridId);
  }
  return roomChannel(room._id);
}
