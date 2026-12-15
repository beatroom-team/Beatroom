import {
  EVENTS,
  MIX_TRACK_IDS,
  TRACK_IDS,
  type ClientToServerEvents,
  type JoinRoomPayload,
  type MixTrackId,
  type ServerToClientEvents,
  type TrackId,
} from "@beatroom/shared";
import { io, type Socket } from "socket.io-client";
import type { StoreApi } from "zustand/vanilla";
import { getConfig } from "../config";
import { clockStore, type ClockStore } from "../store/clockStore";
import { roomStore, type RoomIntent, type RoomStore } from "../store/roomStore";
import { createClockSync, type Timer } from "./clockSync";

/** The typed Socket.io client socket (guide §4.3). */
export type BeatroomSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/** The part of a Socket.io socket this module uses, so tests can pass a fake (no network). */
export interface ClientSocket {
  readonly connected: boolean;
  connect(): unknown;
  disconnect(): unknown;
  emit<E extends keyof ClientToServerEvents>(
    event: E,
    ...args: Parameters<ClientToServerEvents[E]>
  ): unknown;
  on<E extends keyof ServerToClientEvents>(event: E, listener: ServerToClientEvents[E]): unknown;
  on(event: "connect", listener: () => void): unknown;
  on(event: "disconnect", listener: (reason: string) => void): unknown;
  /** The Manager: it reconnects after a dropped connection. */
  readonly io: { on(event: "reconnect_attempt" | "reconnect", listener: () => void): unknown };
}

export interface SocketClient {
  /** Connects if needed and joins; re-joins by itself after every reconnect. */
  joinRoom(identity: JoinRoomPayload): void;
  /** Disconnects and resets the connection status. */
  leave(): void;
}

export interface SocketClientDeps {
  url: string;
  store: StoreApi<RoomStore>;
  /** Where clock sync keeps the offset (#30). */
  clock: StoreApi<ClockStore>;
  connect?: (url: string) => ClientSocket;
  /** Network timer for clock sync, injected in tests. */
  timer?: Timer;
  now?: () => number;
}

function ioConnect(url: string): ClientSocket {
  const socket: BeatroomSocket = io(url, { autoConnect: false });
  return socket;
}

const isTrackId = (id: string): id is TrackId => (TRACK_IDS as readonly string[]).includes(id);
const isMixTrackId = (id: string): id is MixTrackId =>
  (MIX_TRACK_IDS as readonly string[]).includes(id);

/**
 * One typed socket for the app (guide §6.1): server events go into the room store, and the
 * store's intents go out as events. Every handler is registered once, here, never per join
 * or per render. Components never call `emit`; they call store actions.
 * Clock sync (#30) runs on every connect. Not wired yet: cursors (#34), challenge (#41)
 * and chaos events.
 */
export function createSocketClient({
  url,
  store,
  clock,
  connect = ioConnect,
  timer,
  now,
}: SocketClientDeps): SocketClient {
  const socket = connect(url);
  const clockSync = createClockSync({
    ping: (payload) => socket.emit(EVENTS.CLOCK_PING, payload),
    store: clock,
    timer,
    now,
  });
  const actions = () => store.getState();
  /** Who to join as; null when not in a room. */
  let identity: JoinRoomPayload | null = null;
  /** From join-room until room-state or an error: an error then means the join failed. */
  let joining = false;
  let wasConnected = false;

  const join = () => {
    if (!identity) return;
    joining = true;
    socket.emit(EVENTS.JOIN_ROOM, identity);
  };

  // Lifecycle → connection status. The server treats a new socket as a new user, so every
  // connect (the first and each reconnect) joins again and room-state replaces the room.
  socket.on("connect", () => {
    wasConnected = true;
    actions().setConnection("connected");
    // Sync on every connect, a reconnect included (plan §8), then every 30 s.
    clockSync.start();
    join();
  });
  socket.on("disconnect", (reason) => {
    clockSync.stop();
    if (!identity) return;
    actions().setConnection("reconnecting");
    // The server closed the socket: Socket.io does not retry that on its own.
    if (reason === "io server disconnect") socket.connect();
  });
  socket.io.on("reconnect_attempt", () =>
    actions().setConnection(wasConnected ? "reconnecting" : "connecting"),
  );
  socket.io.on("reconnect", () => actions().setConnection("connected"));

  socket.on(EVENTS.CLOCK_PONG, (pong) => clockSync.receivePong(pong));

  // Server → store (plan §10.2).
  socket.on(EVENTS.ROOM_STATE, (payload) => {
    joining = false;
    actions().hydrate(payload);
  });
  socket.on(EVENTS.USER_JOINED, ({ user }) => actions().userJoined(user));
  socket.on(EVENTS.USER_LEFT, ({ user }) => actions().userLeft(user));
  socket.on(EVENTS.STEP_CHANGED, (event) => actions().receiveStepChanged(event));
  socket.on(EVENTS.NOTE_CHANGED, (event) => actions().receiveNoteChanged(event));
  socket.on(EVENTS.TRACK_CHANGED, (event) => actions().receiveTrackChanged(event));
  // Play/stop/BPM are not optimistic: the store changes only here (#29).
  socket.on(EVENTS.BPM_CHANGED, (event) => actions().receiveBpmChanged(event));
  socket.on(EVENTS.TRANSPORT_STARTED, (event) => actions().receiveTransportStarted(event));
  socket.on(EVENTS.TRANSPORT_STOPPED, () => actions().receiveTransportStopped());
  socket.on(EVENTS.WORK_FINISHED, (event) => actions().receiveWorkFinished(event));
  socket.on(EVENTS.ERROR, (error) => {
    if (!joining) {
      actions().receiveError(error);
      return;
    }
    // Refused join (ROOM_FULL, ROOM_NOT_FOUND …): don't retry it on reconnect.
    joining = false;
    identity = null;
    actions().setJoinError(error);
  });

  // Store → server. Only while in a room: a reconnect's room-state replaces local edits.
  actions().setSender((intent: RoomIntent) => {
    if (!socket.connected || joining || !identity) return;
    switch (intent.kind) {
      case "play":
        socket.emit(EVENTS.PLAY, {});
        return;
      case "stop":
        socket.emit(EVENTS.STOP, {});
        return;
      case "setBpm":
        socket.emit(EVENTS.SET_BPM, { bpm: intent.bpm });
        return;
      case "toggleStep": {
        const { gridId, trackId, step, value } = intent;
        if (isTrackId(trackId)) socket.emit(EVENTS.TOGGLE_STEP, { gridId, trackId, step, value });
        return;
      }
      case "setTrack": {
        const { gridId, trackId, patch } = intent;
        if (isMixTrackId(trackId)) socket.emit(EVENTS.SET_TRACK, { gridId, trackId, patch });
        return;
      }
      case "setNote": {
        const { gridId, step, pitch, on } = intent;
        socket.emit(EVENTS.SET_NOTE, { gridId, step, pitch, on });
        return;
      }
      case "finishWork":
        socket.emit(EVENTS.FINISH_WORK, { name: intent.name });
        return;
    }
  });

  return {
    joinRoom(next) {
      identity = { ...next };
      // Never show the previous room while this one loads.
      actions().reset();
      if (socket.connected) {
        join();
        return;
      }
      actions().setConnection("connecting");
      socket.connect();
    },
    leave() {
      identity = null;
      joining = false;
      wasConnected = false;
      clockSync.stop();
      socket.disconnect();
      actions().setConnection("connecting");
    },
  };
}

let appClient: SocketClient | undefined;

/** The app's socket client, created on first use: importing this module opens nothing. */
export function getSocketClient(): SocketClient {
  appClient ??= createSocketClient({
    url: getConfig().serverUrl,
    store: roomStore,
    clock: clockStore,
  });
  return appClient;
}

/** Leaves the app's room; does nothing (and creates no socket) if none was joined. */
export function leaveRoom(): void {
  appClient?.leave();
}
