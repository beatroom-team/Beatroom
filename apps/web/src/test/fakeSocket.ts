import {
  CHAOS_ROUND_MS,
  EVENTS,
  MIX_TRACK_IDS,
  createEmptyGrid,
  gridIdsForMode,
  type ClientToServerEvents,
  type ErrorPayload,
  type JoinRoomPayload,
  type Mode,
  type RoomStatePayload,
  type ServerToClientEvents,
} from "@beatroom/shared";
import type { ClientSocket } from "../net/socket";

export interface Emitted {
  event: keyof ClientToServerEvents;
  payload: unknown;
}

/**
 * A tiny typed stand-in for a Socket.io client socket: records what the client emits and
 * lets a test fire server and lifecycle events. No network.
 */
export class FakeSocket implements ClientSocket {
  connected = false;
  emitted: Emitted[] = [];
  connectCalls = 0;
  disconnectCalls = 0;
  /** Answers emits like a server would (optional). */
  server?: (socket: FakeSocket, event: keyof ClientToServerEvents, payload: unknown) => void;
  /** connect() fires "connect" at once, as if the server were up. */
  autoConnect = false;
  private listeners = new Map<string, unknown[]>();

  readonly io = {
    on: (event: "reconnect_attempt" | "reconnect", listener: () => void) =>
      this.add(`io:${event}`, listener),
  };

  connect(): this {
    this.connectCalls += 1;
    if (this.autoConnect) this.serverConnect();
    return this;
  }

  disconnect(): this {
    this.disconnectCalls += 1;
    if (this.connected) {
      this.connected = false;
      this.fire("disconnect", ["io client disconnect"]);
    }
    return this;
  }

  emit<E extends keyof ClientToServerEvents>(
    event: E,
    ...args: Parameters<ClientToServerEvents[E]>
  ): this {
    this.emitted.push({ event, payload: args[0] });
    this.server?.(this, event, args[0]);
    return this;
  }

  on<E extends keyof ServerToClientEvents>(event: E, listener: ServerToClientEvents[E]): this;
  on(event: "connect", listener: () => void): this;
  on(event: "disconnect", listener: (reason: string) => void): this;
  on(event: string, listener: unknown): this {
    this.add(event, listener);
    return this;
  }

  /** How many handlers are registered for an event. */
  listenerCount(event: string): number {
    return this.listeners.get(event)?.length ?? 0;
  }

  /** The server sends an event to this client. */
  serverEmit<E extends keyof ServerToClientEvents>(
    event: E,
    ...args: Parameters<ServerToClientEvents[E]>
  ): void {
    this.fire(event, args);
  }

  serverConnect(): void {
    this.connected = true;
    this.fire("connect", []);
  }

  /** The connection drops (server down, network gone). */
  drop(reason = "transport close"): void {
    this.connected = false;
    this.fire("disconnect", [reason]);
  }

  /** The Manager's reconnect lifecycle. */
  manager(event: "reconnect_attempt" | "reconnect"): void {
    this.fire(`io:${event}`, []);
  }

  private add(event: string, listener: unknown): void {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
  }

  private fire(event: string, args: unknown[]): void {
    for (const listener of this.listeners.get(event) ?? []) {
      (listener as (...a: unknown[]) => void)(...args);
    }
  }
}

/** A room-state like the server's for someone who just joined an empty room. */
export function roomStateFor(join: JoinRoomPayload, mode: Mode, selfId: string): RoomStatePayload {
  return {
    code: join.roomCode,
    mode,
    maxPlayers: mode === "team" || mode === "chaos" ? 4 : 2,
    bpm: 120,
    grids: Object.fromEntries(gridIdsForMode(mode).map((id) => [id, createEmptyGrid()])),
    transport: { playing: false, startAt: null },
    users: [{ id: selfId, nickname: join.nickname, color: join.color, role: join.role }],
    version: 0,
    selfId,
    ...(mode === "chaos" &&
      join.role === "player" && {
        chaos: {
          ownership: { [selfId]: [...MIX_TRACK_IDS] },
          frozen: {},
          roundEndsAt: Date.now() + CHAOS_ROUND_MS,
        },
      }),
  };
}

/** What the fake server in `fakeSocketIoModule` does on join-room. */
export const fakeServer: { mode: Mode; refuse: ErrorPayload | null } = {
  mode: "jam",
  refuse: null,
};

/** The app's socket in page tests: connects at once and answers join-room and clock-ping. */
export const fakeSocket = new FakeSocket();
fakeSocket.autoConnect = true;
fakeSocket.server = (socket, event, payload) => {
  if (event === EVENTS.CLOCK_PING) {
    const { t0 } = payload as { t0: number };
    socket.serverEmit(EVENTS.CLOCK_PONG, { t0, serverTime: t0 });
    return;
  }
  if (event !== EVENTS.JOIN_ROOM) return;
  if (fakeServer.refuse) {
    socket.serverEmit(EVENTS.ERROR, fakeServer.refuse);
    return;
  }
  socket.serverEmit(
    EVENTS.ROOM_STATE,
    roomStateFor(payload as JoinRoomPayload, fakeServer.mode, "server-me"),
  );
};

/**
 * Replacement for `socket.io-client` in page tests: use with
 * `vi.mock("socket.io-client", () => import("<path>/test/fakeSocket").then((m) => m.fakeSocketIoModule))`.
 */
export const fakeSocketIoModule = { io: () => fakeSocket };
