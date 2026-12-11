/**
 * Optimistic edits (#28, guide §6.3) for toggle-step and set-track. Pure functions over
 * the room state plus a FIFO of pending changes:
 *
 * 1. `applyLocal*` updates the grid at once and queues what the cell held before.
 * 2. The intent goes to the server (the store does that).
 * 3. `serverStepChanged` / `serverTrackChanged` apply the server's value: the server
 *    always wins. Our own echo acknowledges the oldest pending change on that cell;
 *    anyone else's change supersedes ours (for set-track, only the fields they changed),
 *    so a rollback never undoes their change.
 * 4. `serverError` rolls back the oldest pending change. The server handles one client's
 *    intents in order and `error` carries no change id (plan §10.2), so the oldest
 *    unacknowledged change is the one it refused.
 *
 * BPM, play/stop and match actions are not optimistic: they wait for the server.
 */
import type { TrackPatch } from "../components/tracks";
import { roomReducer, type GridId, type RoomState, type RoomTrack } from "./roomState";

export type PendingChange =
  | {
      id: number;
      kind: "step";
      gridId: GridId;
      trackId: string;
      step: number;
      /** The step's author before our edit, to restore on rollback. */
      before: string | null;
      superseded: boolean;
    }
  | {
      id: number;
      kind: "track";
      gridId: GridId;
      trackId: string;
      /** The values of the patched fields before our edit. */
      before: TrackPatch;
      superseded: boolean;
    };

export interface SyncState extends RoomState {
  pending: PendingChange[];
  nextChangeId: number;
  /** The last rolled-back change, for a toast; `id` changes every time. */
  rollback: { id: number; message: string } | null;
}

export const INITIAL_SYNC = { pending: [], nextChangeId: 1, rollback: null } satisfies Pick<
  SyncState,
  "pending" | "nextChangeId" | "rollback"
>;

const trackOf = (state: RoomState, gridId: GridId, trackId: string): RoomTrack | undefined =>
  state.grids[gridId]?.tracks.find((t) => t.id === trackId);

/** The current values of the fields a patch touches. */
function snapshot(track: RoomTrack, patch: TrackPatch): TrackPatch {
  const before: TrackPatch = {};
  if (patch.volume !== undefined) before.volume = track.volume;
  if (patch.muted !== undefined) before.muted = track.muted;
  if (patch.effects) {
    before.effects = Object.fromEntries(
      Object.keys(patch.effects).map((k) => [k, track.effects[k as keyof RoomTrack["effects"]]]),
    );
  }
  return before;
}

function setStepAuthor(
  state: SyncState,
  gridId: GridId,
  trackId: string,
  step: number,
  author: string | null,
): SyncState {
  const current = trackOf(state, gridId, trackId)?.pattern[step];
  if (current === undefined || current === author) return state;
  // toggleStep flips; from `current` to `author` is exactly one flip when they differ in
  // on/off, and two (off, then on as `author`) when one author replaces another.
  let next: RoomState = state;
  if (current !== null)
    next = roomReducer(next, { type: "toggleStep", gridId, trackId, step, userId: "" });
  if (author !== null)
    next = roomReducer(next, { type: "toggleStep", gridId, trackId, step, userId: author });
  return { ...state, ...next };
}

/** Step 1 for toggle-step. Returns the same state (and no change) for invalid edits. */
export function applyLocalStep(
  state: SyncState,
  gridId: GridId,
  trackId: string,
  step: number,
  userId: string,
): { state: SyncState; change: PendingChange | null } {
  const before = trackOf(state, gridId, trackId)?.pattern[step];
  const next = roomReducer(state, { type: "toggleStep", gridId, trackId, step, userId });
  if (next === state || before === undefined) return { state, change: null };
  const change: PendingChange = {
    id: state.nextChangeId,
    kind: "step",
    gridId,
    trackId,
    step,
    before,
    superseded: false,
  };
  return {
    state: {
      ...state,
      ...next,
      pending: [...state.pending, change],
      nextChangeId: state.nextChangeId + 1,
    },
    change,
  };
}

/** Step 1 for set-track. */
export function applyLocalTrack(
  state: SyncState,
  gridId: GridId,
  trackId: string,
  patch: TrackPatch,
): { state: SyncState; change: PendingChange | null } {
  const track = trackOf(state, gridId, trackId);
  if (!track) return { state, change: null };
  const next = roomReducer(state, { type: "setTrack", gridId, trackId, patch });
  const change: PendingChange = {
    id: state.nextChangeId,
    kind: "track",
    gridId,
    trackId,
    before: snapshot(track, patch),
    superseded: false,
  };
  return {
    state: {
      ...state,
      ...next,
      pending: [...state.pending, change],
      nextChangeId: state.nextChangeId + 1,
    },
    change,
  };
}

const sameStep = (c: PendingChange, gridId: GridId, trackId: string, step: number) =>
  c.kind === "step" && c.gridId === gridId && c.trackId === trackId && c.step === step;
const sameTrack = (c: PendingChange, gridId: GridId, trackId: string) =>
  c.kind === "track" && c.gridId === gridId && c.trackId === trackId;

/** Acknowledges our oldest live change on the cell, or supersedes all of ours there. */
function settle(
  pending: PendingChange[],
  matches: (c: PendingChange) => boolean,
  ours: boolean,
): PendingChange[] {
  if (ours) {
    const i = pending.findIndex((c) => matches(c) && !c.superseded);
    return i < 0 ? pending : pending.filter((_, j) => j !== i);
  }
  return pending.map((c) => (matches(c) ? { ...c, superseded: true } : c));
}

/** step-changed `{ gridId, trackId, step, value, version, by }` (plan §10.2). */
export function serverStepChanged(
  state: SyncState,
  e: { gridId: GridId; trackId: string; step: number; value: boolean; version: number; by: string },
  meId: string | null,
): SyncState {
  const ours = e.by === meId;
  const pending = settle(state.pending, (c) => sameStep(c, e.gridId, e.trackId, e.step), ours);
  const others = pending.some((c) => sameStep(c, e.gridId, e.trackId, e.step) && !c.superseded);
  // While a newer edit of ours on this cell is still in flight, keep showing it.
  const applied =
    ours && others
      ? state
      : setStepAuthor(state, e.gridId, e.trackId, e.step, e.value ? e.by : null);
  return { ...applied, pending, version: e.version };
}

/**
 * Someone else changed some fields of a track we have a pending patch on: those fields are
 * theirs now, so a rollback must not touch them. Only when none are left is ours superseded.
 */
function overwrite(
  change: Extract<PendingChange, { kind: "track" }>,
  theirs: TrackPatch,
): PendingChange {
  const before: TrackPatch = {};
  if (change.before.volume !== undefined && theirs.volume === undefined)
    before.volume = change.before.volume;
  if (change.before.muted !== undefined && theirs.muted === undefined)
    before.muted = change.before.muted;
  const effects = Object.fromEntries(
    Object.entries(change.before.effects ?? {}).filter(
      ([k]) => !(theirs.effects && k in theirs.effects),
    ),
  );
  if (Object.keys(effects).length > 0) before.effects = effects;
  const left =
    before.volume !== undefined || before.muted !== undefined || before.effects !== undefined;
  return { ...change, before, superseded: change.superseded || !left };
}

/** track-changed `{ gridId, trackId, patch, version, by }` (plan §10.2). */
export function serverTrackChanged(
  state: SyncState,
  e: { gridId: GridId; trackId: string; patch: TrackPatch; version: number; by: string },
  meId: string | null,
): SyncState {
  const ours = e.by === meId;
  const pending = ours
    ? settle(state.pending, (c) => sameTrack(c, e.gridId, e.trackId), true)
    : state.pending.map((c) =>
        sameTrack(c, e.gridId, e.trackId) && c.kind === "track" ? overwrite(c, e.patch) : c,
      );
  const others = pending.some((c) => sameTrack(c, e.gridId, e.trackId) && !c.superseded);
  const applied =
    ours && others
      ? state
      : {
          ...state,
          ...roomReducer(state, {
            type: "setTrack",
            gridId: e.gridId,
            trackId: e.trackId,
            patch: e.patch,
          }),
        };
  return { ...applied, pending, version: e.version };
}

/** error `{ code, message }`: undo the oldest pending change unless someone overwrote it. */
export function serverError(state: SyncState, e: { code: string; message: string }): SyncState {
  const [oldest, ...rest] = state.pending;
  if (!oldest) return state;
  const base = { ...state, pending: rest };
  if (oldest.superseded) return base;
  const rolledBack =
    oldest.kind === "step"
      ? setStepAuthor(base, oldest.gridId, oldest.trackId, oldest.step, oldest.before)
      : {
          ...base,
          ...roomReducer(base, {
            type: "setTrack",
            gridId: oldest.gridId,
            trackId: oldest.trackId,
            patch: oldest.before,
          }),
        };
  return { ...rolledBack, rollback: { id: oldest.id, message: e.message } };
}
