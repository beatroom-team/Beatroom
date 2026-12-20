import {
  EVENTS,
  PLAYER_COLORS,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from "@beatroom/shared";
import { io, type Socket } from "socket.io-client";
import type { JoinRoom } from "./smokeChecks.js";

const JOIN_TIMEOUT_MS = 9_000; // just under the check's own timeout, for a clearer message

/**
 * Joins a room over a real socket and waits for its state. WebSocket only, so a host that
 * blocks WebSockets fails here instead of silently falling back to polling.
 */
export const joinRoomOverSocket: JoinRoom = (serverUrl, origin, roomCode) =>
  new Promise((resolve) => {
    const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(serverUrl, {
      transports: ["websocket"],
      forceNew: true,
      reconnection: false,
      extraHeaders: { origin },
    });
    const finish = (outcome: string) => {
      clearTimeout(timer);
      socket.disconnect();
      resolve(outcome);
    };
    const timer = setTimeout(
      () =>
        finish(socket.connected ? "timed out waiting for the room state" : "timed out connecting"),
      JOIN_TIMEOUT_MS,
    );

    socket.once("connect_error", () => finish("the WebSocket connection failed"));
    socket.once(EVENTS.ERROR, ({ code }) => finish(`the server refused the join (${code})`));
    socket.once(EVENTS.ROOM_STATE, () => finish("room-state"));
    socket.once("connect", () => {
      socket.emit(EVENTS.JOIN_ROOM, {
        roomCode,
        nickname: "smoke-test",
        color: PLAYER_COLORS[0],
        role: "player",
      });
    });
  });
