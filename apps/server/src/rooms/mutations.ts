import type {
  SetTrackPayload,
  StepChangedPayload,
  ToggleStepPayload,
  TrackChangedPayload,
} from "@beatroom/shared";
import type { LiveRoom } from "./types.js";

/**
 * Applies a validated `toggle-step` intent to a LiveRoom, bumping `version` and marking it dirty.
 * Pure domain mutation (no Socket.io or DB calls; plan §5.3, guide §5.2).
 */
export function applyToggleStep(
  room: LiveRoom,
  userId: string,
  payload: ToggleStepPayload,
  nowMs: number = Date.now(),
): StepChangedPayload {
  const grid = room.grids[payload.gridId];
  if (!grid) {
    throw new Error(`Grid ${payload.gridId} does not exist in room ${room._id}`);
  }

  const track = grid.tracks.find((t) => t.id === payload.trackId);
  if (!track) {
    throw new Error(`Track ${payload.trackId} does not exist in grid ${payload.gridId}`);
  }

  track.pattern[payload.step] = payload.value ? userId : null;
  room.version += 1;
  room.dirty = true;
  room.lastActivity = nowMs;
  room.updatedAt = new Date(nowMs);

  return {
    gridId: payload.gridId,
    trackId: payload.trackId,
    step: payload.step,
    value: payload.value,
    version: room.version,
    by: userId,
  };
}

/**
 * Applies a validated `set-track` patch to a LiveRoom, bumping `version` and marking it dirty.
 */
export function applySetTrack(
  room: LiveRoom,
  userId: string,
  payload: SetTrackPayload,
  nowMs: number = Date.now(),
): TrackChangedPayload {
  const grid = room.grids[payload.gridId];
  if (!grid) {
    throw new Error(`Grid ${payload.gridId} does not exist in room ${room._id}`);
  }

  const track = grid.tracks.find((t) => t.id === payload.trackId);
  if (!track) {
    throw new Error(`Track ${payload.trackId} does not exist in grid ${payload.gridId}`);
  }

  if (payload.patch.volume !== undefined) {
    track.volume = payload.patch.volume;
  }
  if (payload.patch.muted !== undefined) {
    track.muted = payload.patch.muted;
  }
  if (payload.patch.effects) {
    if (payload.patch.effects.filterFreq !== undefined) {
      track.effects.filterFreq = payload.patch.effects.filterFreq;
    }
    if (payload.patch.effects.reverbWet !== undefined) {
      track.effects.reverbWet = payload.patch.effects.reverbWet;
    }
    if (payload.patch.effects.delayWet !== undefined) {
      track.effects.delayWet = payload.patch.effects.delayWet;
    }
  }

  room.version += 1;
  room.dirty = true;
  room.lastActivity = nowMs;
  room.updatedAt = new Date(nowMs);

  return {
    gridId: payload.gridId,
    trackId: payload.trackId,
    patch: payload.patch,
    version: room.version,
    by: userId,
  };
}
