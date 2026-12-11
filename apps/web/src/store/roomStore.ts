import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import type { TrackPatch } from "../components/tracks";
import {
  INITIAL_SYNC,
  applyLocalStep,
  applyLocalTrack,
  serverError,
  serverStepChanged,
  serverTrackChanged,
  type SyncState,
} from "./optimistic";
import {
  createRoomState,
  roomReducer,
  type GridId,
  type RoomAction,
  type RoomInit,
} from "./roomState";

/**
 * Intents the store sends for optimistic edits. The socket client (#24) emits them as
 * toggle-step / set-track using the shared EVENTS constants (#5).
 */
export type RoomIntent =
  | { kind: "toggleStep"; gridId: GridId; trackId: string; step: number; value: boolean }
  | { kind: "setTrack"; gridId: GridId; trackId: string; patch: TrackPatch };

/** Server broadcasts the socket client feeds in (plan §10.2). */
export interface ServerStepChanged {
  gridId: GridId;
  trackId: string;
  step: number;
  value: boolean;
  version: number;
  by: string;
}
export interface ServerTrackChanged {
  gridId: GridId;
  trackId: string;
  patch: TrackPatch;
  version: number;
  by: string;
}

export interface RoomActions {
  /** Resets the store for a room you just joined. */
  enterRoom: (init: RoomInit) => void;
  toggleStep: (gridId: GridId, trackId: string, step: number, userId: string) => void;
  setTrack: (gridId: GridId, trackId: string, patch: TrackPatch) => void;
  setBpm: (bpm: number) => void;
  play: () => void;
  stop: () => void;
  /** step-changed from the server: its value wins (guide §6.3). */
  receiveStepChanged: (event: ServerStepChanged) => void;
  /** track-changed from the server. */
  receiveTrackChanged: (event: ServerTrackChanged) => void;
  /** error from the server: rolls back the refused edit. */
  receiveError: (event: { code: string; message: string }) => void;
}

export type RoomStore = SyncState & { meId: string | null } & RoomActions;

export interface RoomStoreDeps {
  /** Server time in ms; clock sync (#33) replaces Date.now. */
  now?: () => number;
  /** Where intents go. TODO(#24): the socket client; until then nothing listens. */
  send?: (intent: RoomIntent) => void;
}

/**
 * The room store (guide §6.2). Step and track edits are optimistic (#28, guide §6.3): they
 * apply at once, go out as intents, and reconcile with the server's broadcasts. BPM and
 * play/stop still apply locally. TODO(#24): wait for bpm-changed / transport-started.
 * Serializable state only: the socket and Tone.js objects live in their own modules.
 */
export function createRoomStore({
  now = Date.now,
  send = () => {},
}: RoomStoreDeps = {}): StoreApi<RoomStore> {
  return createStore<RoomStore>()((set, get) => {
    const dispatch = (action: RoomAction) => set((s) => roomReducer(s, action));
    const fresh = (init: RoomInit) => ({
      ...createRoomState(init),
      ...INITIAL_SYNC,
      // The joining user comes first in `users` (Room's join, #23/#24).
      meId: init.users?.[0]?.id ?? null,
    });
    return {
      ...fresh({ code: "", mode: "jam" }),
      enterRoom: (init) => set(fresh(init)),
      toggleStep: (gridId, trackId, step, userId) => {
        const { state, change } = applyLocalStep(get(), gridId, trackId, step, userId);
        if (!change || change.kind !== "step") return;
        set(state);
        send({ kind: "toggleStep", gridId, trackId, step, value: change.before === null });
      },
      setTrack: (gridId, trackId, patch) => {
        const { state, change } = applyLocalTrack(get(), gridId, trackId, patch);
        if (!change) return;
        set(state);
        send({ kind: "setTrack", gridId, trackId, patch });
      },
      receiveStepChanged: (event) => set((s) => serverStepChanged(s, event, s.meId)),
      receiveTrackChanged: (event) => set((s) => serverTrackChanged(s, event, s.meId)),
      receiveError: (event) => set((s) => serverError(s, event)),
      setBpm: (bpm) => dispatch({ type: "setBpm", bpm }),
      // Local play starts now; the server will hand out a shared startAt (plan §8).
      play: () => dispatch({ type: "play", startAt: now() }),
      stop: () => dispatch({ type: "stop" }),
    };
  });
}

/** The app's room store. The audio engine (#13) reads it with `roomStore.subscribe`. */
export const roomStore = createRoomStore();

/** React hook: always pass a narrow selector (see `selectors.ts`). */
export function useRoomStore<T>(selector: (state: RoomStore) => T): T {
  return useStore(roomStore, selector);
}
