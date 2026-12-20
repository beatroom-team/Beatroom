import {
  ERROR_CODES,
  type ErrorCode,
  type GridId,
  type MixTrackId,
  type SetTrackPayload,
} from "@beatroom/shared";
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

  // A finished record is locked (plan §2.6).
  if (room.finished) {
    return ERROR_CODES.ALREADY_FINISHED;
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

/**
 * set-track: as canEditTrack, but nobody changes `muted` on a track a Mute Roulette holds
 * (plan §2.3); volume and effects stay allowed. The lock lasts as long as the entry, not until
 * a timestamp, so no edit can slip in just before the expiry restores the track.
 */
export function canSetTrack(
  room: LiveRoom,
  user: LiveUser,
  { gridId, trackId, patch }: SetTrackPayload,
  nowMs: number = Date.now(),
): ErrorCode | null {
  const denied = canEditTrack(room, user, gridId, trackId, nowMs);
  if (denied) return denied;
  if (patch.muted !== undefined && room.chaos?.muted[trackId]) return ERROR_CODES.TRACK_FROZEN;
  return null;
}

/**
 * Play and stop. In Duel and Team Battle: during Build (each side hears its own grid) and
 * in Results, where the outcome screen loops the finished records (plan §2.5).
 */
export function canControlTransport(room: LiveRoom, user: LiveUser): ErrorCode | null {
  if (user.role !== "player") {
    return ERROR_CODES.NOT_ALLOWED;
  }
  if (room.mode === "duel" || room.mode === "team") {
    const phase = room.match?.phase ?? "lobby";
    if (phase !== "build" && phase !== "results") {
      return ERROR_CODES.WRONG_PHASE;
    }
  }
  return null;
}

/** set-bpm: as play and stop, but a finished record keeps its tempo, so matches allow it in Build only. */
export function canChangeBpm(room: LiveRoom, user: LiveUser): ErrorCode | null {
  const denied = canControlTransport(room, user);
  if (denied) return denied;
  if (room.finished) return ERROR_CODES.ALREADY_FINISHED;
  if ((room.mode === "duel" || room.mode === "team") && room.match?.phase !== "build") {
    return ERROR_CODES.WRONG_PHASE;
  }
  return null;
}

/**
 * finish-work (plan §2.6): players only, once. Open Floor at any time; Wild Card once no
 * round is running, to name what the round made. Matches end through their own flow.
 */
export function canFinishWork(room: LiveRoom, user: LiveUser): ErrorCode | null {
  if (user.role !== "player") return ERROR_CODES.NOT_ALLOWED;
  if (room.mode !== "jam" && room.mode !== "chaos") return ERROR_CODES.NOT_ALLOWED;
  if (room.finished) return ERROR_CODES.ALREADY_FINISHED;
  if (room.chaos) return ERROR_CODES.WRONG_PHASE;
  return null;
}
