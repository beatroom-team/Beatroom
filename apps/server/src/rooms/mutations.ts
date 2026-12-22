import {
  createEmptyGrid,
  KEYS_TRACK_ID,
  setNote,
  type Grid,
  type KeysTrack,
  type MixTrackId,
  type NoteChangedPayload,
  type SetNotePayload,
  type SetTrackPayload,
  type StepChangedPayload,
  type ToggleStepPayload,
  type Track,
  type TrackChangedPayload,
  type WorkFinishedPayload,
} from "@beatroom/shared";
import { reviewRecord } from "../scoring/review/reviewBeat.js";
import type { LiveRoom } from "./types.js";

/** A drum track or the keys track: both carry volume, mute and effects. */
export function findMixTrack(grid: Grid, trackId: MixTrackId): Track | KeysTrack | undefined {
  return trackId === KEYS_TRACK_ID ? grid.keys : grid.tracks.find((t) => t.id === trackId);
}

/** Marks a room as changed: one `version` bump, dirty, and the activity times. */
export function touch(room: LiveRoom, nowMs: number): void {
  room.version += 1;
  room.dirty = true;
  room.lastActivity = nowMs;
  room.updatedAt = new Date(nowMs);
}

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

  const track = findMixTrack(grid, payload.trackId);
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

/**
 * Applies a validated `set-note` intent to the grid's keys track (plan §2.4, §10.2). Returns
 * null when the step already holds the most notes, leaving the room untouched. Re-sending the
 * current state still bumps `version` and is broadcast, so every client converges.
 */
export function applySetNote(
  room: LiveRoom,
  userId: string,
  payload: SetNotePayload,
  nowMs: number = Date.now(),
): NoteChangedPayload | null {
  const grid = room.grids[payload.gridId];
  if (!grid) {
    throw new Error(`Grid ${payload.gridId} does not exist in room ${room._id}`);
  }

  const result = setNote(grid.keys.notes, { ...payload, by: userId });
  if (result.kind === "full") return null;
  if (result.kind === "changed") grid.keys.notes = result.notes;
  touch(room, nowMs);

  return {
    gridId: payload.gridId,
    step: payload.step,
    pitch: payload.pitch,
    on: payload.on,
    version: room.version,
    by: userId,
  };
}

/** Names the record and locks the room (plan §2.6). Call after canFinishWork. */
export function applyFinishWork(
  room: LiveRoom,
  userId: string,
  name: string,
  nowMs: number = Date.now(),
): WorkFinishedPayload {
  // Plan §2.8: the accounts playing when it was finished get it on their profiles.
  const accountIds = [
    ...new Set(
      [...room.users.values()].flatMap((u) =>
        u.role === "player" && u.accountId ? [u.accountId] : [],
      ),
    ),
  ].sort();
  const review = reviewRecord(room.grids.main ?? createEmptyGrid(), room.bpm);
  room.finished = { name, finishedAt: nowMs, by: userId, review, accountIds };
  touch(room, nowMs);
  return { name, finishedAt: nowMs, by: userId, review, version: room.version };
}
