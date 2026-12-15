import { ERROR_CODES, type ErrorCode, type GridId, type MixTrackId } from "@beatroom/shared";
import type { LiveRoom, LiveUser } from "./types.js";

/**
 * Pure server-side permission checks (guide §1 rule 4, §5.2).
 * Each function returns an ErrorCode when denied, or `null` when allowed.
 */
export function canEditTrack(
  room: LiveRoom,
  user: LiveUser,
  gridId: GridId,
  trackId: MixTrackId,
  nowMs: number = Date.now(),
): ErrorCode | null {
  if (user.role !== "player") {
    return ERROR_CODES.NOT_ALLOWED;
  }

  if (room.mode === "jam") {
    return gridId === "main" ? null : ERROR_CODES.NOT_ALLOWED;
  }

  if (room.mode === "duel" || room.mode === "team") {
    const phase = room.match?.phase ?? "lobby";
    if (phase !== "build") {
      return ERROR_CODES.WRONG_PHASE;
    }
    if (!user.side || gridId !== user.side) {
      return ERROR_CODES.NOT_OWNER;
    }
    return null;
  }

  // Chaos mode: must target main grid, own the track (when active), and track must not be frozen.
  if (gridId !== "main") {
    return ERROR_CODES.NOT_ALLOWED;
  }

  if (room.chaos) {
    const ownedTracks = room.chaos.ownership[user.id] ?? [];
    if (!ownedTracks.includes(trackId)) {
      return ERROR_CODES.NOT_OWNER;
    }
    const frozenUntil = room.chaos.frozen[trackId];
    if (frozenUntil !== undefined && frozenUntil > nowMs) {
      return ERROR_CODES.TRACK_FROZEN;
    }
  }

  return null;
}

export function canControlTransport(room: LiveRoom, user: LiveUser): ErrorCode | null {
  if (user.role !== "player") {
    return ERROR_CODES.NOT_ALLOWED;
  }
  if (room.mode === "duel" || room.mode === "team") {
    const phase = room.match?.phase ?? "lobby";
    if (phase !== "build") {
      return ERROR_CODES.WRONG_PHASE;
    }
  }
  return null;
}
