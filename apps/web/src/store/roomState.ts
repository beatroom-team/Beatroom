/**
 * Room state and its pure reducer (#12, guide §6.2). The socket client (#24) hydrates it
 * from room-state and applies the server's broadcasts through the same reducer.
 * TODO(#5): take Mode, GridId, Track, TRACK_IDS and the user type from @beatroom/shared.
 */
import {
  KEYS_TRACK_ID,
  STEPS,
  setNote,
  type PublicFinishedRecord,
  type Grid,
  type Note,
  type RoomStatePayload,
  type Side,
  type User,
} from "@beatroom/shared";
import type { GridTrack } from "../components/grid";
import type { PresenceUser } from "../components/presence";
import { clampBpm, type TrackMix, type TrackPatch } from "../components/tracks";
import type { RoomMode } from "../net/roomsApi";

/** Track ids from plan §9.1. */
export const TRACK_IDS = ["kick", "snare", "hat", "clap", "bass", "synth"] as const;

export type GridId = "main" | "A" | "B";
export type RoomTrack = GridTrack & TrackMix & { pattern: (string | null)[] };
/** The keys track (plan §2.4): sparse notes plus the same mix as a drum track. */
export type RoomKeys = TrackMix & { notes: Note[] };
export interface RoomGrid {
  tracks: RoomTrack[];
  /** The melody (plan §2.4). */
  keys: RoomKeys;
}

/** A room user; in Duel and Team Battle also their seat (plan §9.3). */
export type RoomUser = PresenceUser & { side?: Side; ready?: boolean };

export interface RoomState {
  code: string;
  mode: RoomMode;
  bpm: number;
  /** jam, chaos: { main }; duel, team: { A, B } (plan §9.1). */
  grids: Partial<Record<GridId, RoomGrid>>;
  /** Shared start time in server ms (plan §8); null while stopped. */
  transport: { playing: boolean; startAt: number | null };
  users: RoomUser[];
  /** Bumped on every applied change; the server's value wins once it exists. */
  version: number;
  /** The named record once someone used Finish work (plan §2.6); the room is locked. */
  finished: PublicFinishedRecord | null;
}

export type RoomAction =
  | { type: "toggleStep"; gridId: GridId; trackId: string; step: number; userId: string }
  | { type: "setTrack"; gridId: GridId; trackId: string; patch: TrackPatch }
  | { type: "setNote"; gridId: GridId; step: number; pitch: number; on: boolean; userId: string }
  | { type: "setBpm"; bpm: number }
  | { type: "play"; startAt: number }
  | { type: "stop" };

export function createTrack(id: string): RoomTrack {
  return {
    id,
    pattern: Array<string | null>(STEPS).fill(null),
    volume: 0,
    muted: false,
    effects: { filterFreq: 18_000, reverbWet: 0, delayWet: 0 },
  };
}

/** An empty keys track with the default mix (plan §9.1). */
export function createKeys(): RoomKeys {
  return {
    id: KEYS_TRACK_ID,
    notes: [],
    volume: 0,
    muted: false,
    effects: { filterFreq: 18_000, reverbWet: 0, delayWet: 0 },
  };
}

function gridIdsFor(mode: RoomMode): GridId[] {
  return mode === "duel" || mode === "team" ? ["A", "B"] : ["main"];
}

export interface RoomInit {
  code: string;
  mode: RoomMode;
  users?: PresenceUser[];
  bpm?: number;
}

/** A fresh room: empty grids for the mode, 120 BPM, stopped. */
export function createRoomState({ code, mode, users = [], bpm = 120 }: RoomInit): RoomState {
  return {
    code,
    mode,
    bpm,
    grids: Object.fromEntries(
      gridIdsFor(mode).map((id) => [
        id,
        { tracks: TRACK_IDS.map(createTrack), keys: createKeys() },
      ]),
    ),
    transport: { playing: false, startAt: null },
    users,
    version: 0,
    finished: null,
  };
}

/** A shared `Grid` (room-state, reveal-play) as the store's grid. */
export function roomGrid(grid: Grid): RoomGrid {
  return {
    tracks: grid.tracks.map((t) => ({
      id: t.id,
      pattern: [...t.pattern],
      volume: t.volume,
      muted: t.muted,
      effects: { ...t.effects },
    })),
    keys: {
      id: KEYS_TRACK_ID,
      notes: grid.keys.notes.map((n) => ({ ...n })),
      volume: grid.keys.volume,
      muted: grid.keys.muted,
      effects: { ...grid.keys.effects },
    },
  };
}

/**
 * The server's room-state snapshot (plan §10.2) as the store's room. The store still has
 * stand-in types (TODO(#5)), so this keeps only the fields they hold: a track's `sample`
 * is not stored yet.
 */
export function roomStateFromPayload(payload: RoomStatePayload): RoomState {
  const grids: Partial<Record<GridId, RoomGrid>> = {};
  for (const [id, grid] of Object.entries(payload.grids) as [GridId, Grid | undefined][]) {
    if (grid) grids[id] = roomGrid(grid);
  }
  return {
    code: payload.code,
    mode: payload.mode,
    bpm: payload.bpm,
    grids,
    transport: { playing: payload.transport.playing, startAt: payload.transport.startAt },
    users: payload.users.map(presenceUser),
    version: payload.version,
    finished: payload.finished ? { ...payload.finished } : null,
  };
}

/**
 * A shared `User` as the store's user; `side`, `ready` and `avatar` (a signed-in seat's
 * profile picture, plan §2.8) only when the server set them.
 */
export function presenceUser({ id, nickname, color, role, side, ready, avatar }: User): RoomUser {
  return {
    id,
    nickname,
    color,
    role,
    ...(side !== undefined && { side }),
    ...(ready !== undefined && { ready }),
    ...(avatar !== undefined && { avatar }),
  };
}

/** Replaces a grid's keys track, keeping everything else by reference. */
function updateKeys(
  state: RoomState,
  gridId: GridId,
  update: (keys: RoomKeys) => RoomKeys,
): RoomState {
  const grid = state.grids[gridId];
  if (!grid) return state;
  const keys = update(grid.keys);
  if (keys === grid.keys) return state;
  return { ...state, grids: { ...state.grids, [gridId]: { ...grid, keys } } };
}

/**
 * Replaces one track, keeping every other grid, track and pattern array by reference so
 * narrow selectors on the rest of the room don't fire.
 */
function updateTrack(
  state: RoomState,
  gridId: GridId,
  trackId: string,
  update: (track: RoomTrack) => RoomTrack,
): RoomState {
  const grid = state.grids[gridId];
  if (!grid?.tracks.some((t) => t.id === trackId)) return state;
  return {
    ...state,
    grids: {
      ...state.grids,
      [gridId]: { ...grid, tracks: grid.tracks.map((t) => (t.id === trackId ? update(t) : t)) },
    },
  };
}

function apply(state: RoomState, action: RoomAction): RoomState {
  switch (action.type) {
    case "toggleStep": {
      const { gridId, trackId, step, userId } = action;
      if (!Number.isInteger(step) || step < 0 || step >= STEPS) return state;
      return updateTrack(state, gridId, trackId, (t) => ({
        ...t,
        // Off → on stores the author; on → off clears it (plan §9.1).
        pattern: t.pattern.map((author, i) => (i === step ? (author ? null : userId) : author)),
      }));
    }
    case "setTrack": {
      const patched = <T extends TrackMix>(t: T): T => ({
        ...t,
        ...(action.patch.volume !== undefined && { volume: action.patch.volume }),
        ...(action.patch.muted !== undefined && { muted: action.patch.muted }),
        effects: { ...t.effects, ...action.patch.effects },
      });
      return action.trackId === KEYS_TRACK_ID
        ? updateKeys(state, action.gridId, patched)
        : updateTrack(state, action.gridId, action.trackId, patched);
    }
    case "setNote": {
      const { gridId, step, pitch, on, userId } = action;
      if (!Number.isInteger(step) || step < 0 || step >= STEPS) return state;
      return updateKeys(state, gridId, (keys) => {
        const result = setNote(keys.notes, { step, pitch, on, by: userId });
        return result.kind === "changed" ? { ...keys, notes: result.notes } : keys;
      });
    }
    case "setBpm": {
      const bpm = clampBpm(action.bpm);
      return bpm === null || bpm === state.bpm ? state : { ...state, bpm };
    }
    case "play":
      return state.transport.playing
        ? state
        : { ...state, transport: { playing: true, startAt: action.startAt } };
    case "stop":
      return state.transport.playing
        ? { ...state, transport: { playing: false, startAt: null } }
        : state;
  }
}

/** Applies an action; returns the same object for no-ops, otherwise bumps `version`. */
export function roomReducer(state: RoomState, action: RoomAction): RoomState {
  const next = apply(state, action);
  return next === state ? state : { ...next, version: state.version + 1 };
}

/** "scheduled" until the shared start time passes (plan §8), then "playing". */
export function transportStatus(
  transport: RoomState["transport"],
  now: number,
): "stopped" | "scheduled" | "playing" {
  if (!transport.playing) return "stopped";
  return transport.startAt !== null && transport.startAt > now ? "scheduled" : "playing";
}
