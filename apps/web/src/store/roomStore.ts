import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import type { TrackPatch } from "../components/tracks";
import {
  createRoomState,
  roomReducer,
  type GridId,
  type RoomAction,
  type RoomInit,
  type RoomState,
} from "./roomState";

export interface RoomActions {
  /** Resets the store for a room you just joined. */
  enterRoom: (init: RoomInit) => void;
  toggleStep: (gridId: GridId, trackId: string, step: number, userId: string) => void;
  setTrack: (gridId: GridId, trackId: string, patch: TrackPatch) => void;
  setBpm: (bpm: number) => void;
  play: () => void;
  stop: () => void;
}

export type RoomStore = RoomState & RoomActions;

export interface RoomStoreDeps {
  /** Server time in ms; clock sync (#33) replaces Date.now. */
  now?: () => number;
}

/**
 * The room store (guide §6.2). Actions apply locally through `roomReducer`. TODO(#24/#28):
 * emit the matching intent and reconcile with the server's broadcast instead.
 * Serializable state only: the socket and Tone.js objects live in their own modules.
 */
export function createRoomStore({ now = Date.now }: RoomStoreDeps = {}): StoreApi<RoomStore> {
  return createStore<RoomStore>()((set) => {
    const dispatch = (action: RoomAction) => set((s) => roomReducer(s, action));
    return {
      ...createRoomState({ code: "", mode: "jam" }),
      enterRoom: (init) => set(createRoomState(init)),
      toggleStep: (gridId, trackId, step, userId) =>
        dispatch({ type: "toggleStep", gridId, trackId, step, userId }),
      setTrack: (gridId, trackId, patch) => dispatch({ type: "setTrack", gridId, trackId, patch }),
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
