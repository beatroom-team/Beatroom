import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import type {
  BpmChangedPayload,
  ErrorPayload,
  Grid,
  NoteChangedPayload,
  RoomStatePayload,
  Side,
  TransportStartedPayload,
  User,
  WorkFinishedPayload,
} from "@beatroom/shared";
import type { ConnectionStatus } from "../components/presence";
import { clampBpm, type TrackPatch } from "../components/tracks";
import {
  INITIAL_SYNC,
  applyLocalNote,
  applyLocalStep,
  applyLocalTrack,
  serverError,
  serverNoteChanged,
  serverStepChanged,
  serverTrackChanged,
  type SyncState,
} from "./optimistic";
import {
  createRoomState,
  presenceUser,
  roomGrid,
  roomStateFromPayload,
  type GridId,
  type RoomInit,
} from "./roomState";

/**
 * Intents the store sends. The socket client (#24) emits them with the shared EVENTS
 * constants: toggle-step / set-note / set-track (optimistic), play / stop / set-bpm (#29, not).
 */
export type RoomIntent =
  | { kind: "toggleStep"; gridId: GridId; trackId: string; step: number; value: boolean }
  | { kind: "setTrack"; gridId: GridId; trackId: string; patch: TrackPatch }
  | { kind: "setNote"; gridId: GridId; step: number; pitch: number; on: boolean }
  | { kind: "play" }
  | { kind: "stop" }
  | { kind: "setBpm"; bpm: number }
  | { kind: "finishWork"; name: string };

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
  /** Turns the keys note at (step, pitch) on or off for `userId` (plan §2.4). */
  toggleNote: (gridId: GridId, step: number, pitch: number, userId: string) => void;
  setBpm: (bpm: number) => void;
  play: () => void;
  stop: () => void;
  /** Finish work (plan §2.6): not optimistic, the record locks in on work-finished. */
  finishWork: (name: string) => void;
  /** work-finished: names the record and locks the room. */
  receiveWorkFinished: (event: WorkFinishedPayload) => void;
  /** step-changed from the server: its value wins (guide §6.3). */
  receiveStepChanged: (event: ServerStepChanged) => void;
  /** note-changed from the server: its value wins. */
  receiveNoteChanged: (event: NoteChangedPayload) => void;
  /** track-changed from the server. */
  receiveTrackChanged: (event: ServerTrackChanged) => void;
  /** error from the server: rolls back the refused edit. */
  receiveError: (event: { code: string; message: string }) => void;
  /** room-state (plan §6.2): the server's snapshot replaces the room; selfId is me. */
  hydrate: (payload: RoomStatePayload) => void;
  /** user-joined: adds the user, or replaces the one with the same id. */
  userJoined: (user: User) => void;
  /** user-left. */
  userLeft: (user: User) => void;
  /** bpm-changed, transport-started, transport-stopped (#29). */
  receiveBpmChanged: (event: BpmChangedPayload) => void;
  receiveTransportStarted: (event: TransportStartedPayload) => void;
  receiveTransportStopped: () => void;
  /** reveal-play (plan §6.5): the side's grid as the server locked it, now shared. */
  receiveRevealedGrid: (side: Side, grid: Grid) => void;
  /** chaos-ended (plan §10.4): replaces main with the server's settled final grid. */
  receiveChaosEnded: (finalGrid: Grid) => void;
  /** match-started: the server set the room's tempo to the theme's (no bpm-changed). */
  receiveThemeBpm: (bpm: number) => void;
  setConnection: (status: ConnectionStatus) => void;
  /** The server refused join-room (ROOM_FULL, ROOM_NOT_FOUND …). */
  setJoinError: (error: ErrorPayload | null) => void;
  /** An empty room with no user: after leaving, or before a new join. */
  reset: () => void;
  /** Where intents go from now on: the socket client registers itself (#24). */
  setSender: (send: (intent: RoomIntent) => void) => void;
}

export type RoomStore = SyncState & {
  meId: string | null;
  connection: ConnectionStatus;
  joinError: ErrorPayload | null;
} & RoomActions;

export interface RoomStoreDeps {
  /** Where intents go until `setSender` replaces it. */
  send?: (intent: RoomIntent) => void;
}

const EMPTY_ROOM: RoomInit = { code: "", mode: "jam" };

/**
 * The room store (guide §6.2). Step and track edits are optimistic (#28, guide §6.3): they
 * apply at once, go out as intents, and reconcile with the server's broadcasts. BPM and
 * play/stop are not optimistic: they go out as intents and change the room only when
 * bpm-changed / transport-started / transport-stopped come back (#29).
 * Serializable state only: the socket and Tone.js objects live in their own modules.
 */
export function createRoomStore({
  send: initialSend = () => {},
}: RoomStoreDeps = {}): StoreApi<RoomStore> {
  let send = initialSend;
  return createStore<RoomStore>()((set, get) => {
    const fresh = (init: RoomInit) => ({
      ...createRoomState(init),
      ...INITIAL_SYNC,
      // Local stand-ins (match, chaos) put the joining user first; room-state uses selfId.
      meId: init.users?.[0]?.id ?? null,
    });
    return {
      ...fresh(EMPTY_ROOM),
      connection: "connecting",
      joinError: null,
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
      toggleNote: (gridId, step, pitch, userId) => {
        const { state, change } = applyLocalNote(get(), gridId, step, pitch, userId);
        if (!change || change.kind !== "note") return;
        set(state);
        send({ kind: "setNote", gridId, step, pitch, on: change.before === null });
      },
      receiveStepChanged: (event) => set((s) => serverStepChanged(s, event, s.meId)),
      receiveNoteChanged: (event) => set((s) => serverNoteChanged(s, event, s.meId)),
      receiveTrackChanged: (event) => set((s) => serverTrackChanged(s, event, s.meId)),
      receiveError: (event) => set((s) => serverError(s, event)),
      hydrate: (payload) =>
        set({
          ...roomStateFromPayload(payload),
          ...INITIAL_SYNC,
          meId: payload.selfId,
          joinError: null,
        }),
      userJoined: (user) =>
        set((s) => {
          const next = presenceUser(user);
          const i = s.users.findIndex((u) => u.id === user.id);
          return {
            users: i < 0 ? [...s.users, next] : s.users.map((u, j) => (j === i ? next : u)),
          };
        }),
      userLeft: (user) => set((s) => ({ users: s.users.filter((u) => u.id !== user.id) })),
      // A new startAt re-anchors the loop at the next bar (plan §8). Only if we play: in
      // Duel/Team bpm-changed reaches the whole room, but the transport is per side.
      receiveBpmChanged: ({ bpm, startAt, version }) =>
        set((s) => ({
          bpm,
          version,
          ...(startAt !== null && s.transport.playing && { transport: { playing: true, startAt } }),
        })),
      receiveTransportStarted: ({ bpm, startAt }) =>
        set({ bpm, transport: { playing: true, startAt } }),
      receiveTransportStopped: () => set({ transport: { playing: false, startAt: null } }),
      receiveRevealedGrid: (side, grid) =>
        set((s) => ({ grids: { ...s.grids, [side]: roomGrid(grid) } })),
      receiveChaosEnded: (finalGrid) =>
        set((s) => ({ grids: { ...s.grids, main: roomGrid(finalGrid) } })),
      receiveThemeBpm: (bpm) => set({ bpm }),
      setConnection: (connection) => set({ connection }),
      setJoinError: (joinError) => set({ joinError }),
      reset: () => set({ ...fresh(EMPTY_ROOM), joinError: null }),
      setSender: (next) => {
        send = next;
      },
      setBpm: (bpm) => {
        const next = clampBpm(bpm);
        if (next !== null && next !== get().bpm) send({ kind: "setBpm", bpm: next });
      },
      play: () => send({ kind: "play" }),
      stop: () => send({ kind: "stop" }),
      finishWork: (name) => send({ kind: "finishWork", name }),
      receiveWorkFinished: ({ name, finishedAt, by, review, version }) =>
        set({ finished: { name, finishedAt, by, review }, version }),
    };
  });
}

/** The app's room store. The audio engine (#13) reads it with `roomStore.subscribe`. */
export const roomStore = createRoomStore();

/** React hook: always pass a narrow selector (see `selectors.ts`). */
export function useRoomStore<T>(selector: (state: RoomStore) => T): T {
  return useStore(roomStore, selector);
}
