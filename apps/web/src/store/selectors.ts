import type { GridId, RoomKeys, RoomTrack } from "./roomState";
import type { RoomStore } from "./roomStore";

/**
 * Narrow selectors for `useRoomStore` (guide §6.2). The reducer keeps untouched grids,
 * tracks and patterns by reference, so a step toggle only changes the values on that
 * step's path; memoized components below a selector skip the rest.
 */
const NO_TRACKS: readonly RoomTrack[] = [];

export const selectBpm = (s: RoomStore) => s.bpm;
export const selectTransport = (s: RoomStore) => s.transport;
export const selectUsers = (s: RoomStore) => s.users;
export const selectVersion = (s: RoomStore) => s.version;
export const selectConnection = (s: RoomStore) => s.connection;
export const selectMeId = (s: RoomStore) => s.meId;
export const selectJoinError = (s: RoomStore) => s.joinError;
export const selectFinished = (s: RoomStore) => s.finished;

export const selectTracks =
  (gridId: GridId) =>
  (s: RoomStore): readonly RoomTrack[] =>
    s.grids[gridId]?.tracks ?? NO_TRACKS;

/** A grid's keys track (plan §2.4), or null before the room arrives. */
export const selectKeys =
  (gridId: GridId) =>
  (s: RoomStore): RoomKeys | null =>
    s.grids[gridId]?.keys ?? null;

/** The author of one step, or null: re-renders only when that step changes. */
export const selectStep =
  (gridId: GridId, trackIndex: number, step: number) =>
  (s: RoomStore): string | null =>
    s.grids[gridId]?.tracks[trackIndex]?.pattern[step] ?? null;
