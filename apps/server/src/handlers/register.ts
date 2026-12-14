import { logger, type Logger } from "../logger.js";
import type { RoomManager } from "../rooms/RoomManager.js";
import type { LiveRoom } from "../rooms/types.js";
import type { BeatroomIO } from "../server.js";
import { createCursorRateLimiter, registerCursorHandlers } from "./cursor.js";
import { registerGridHandlers } from "./grid.js";
import { registerRoomHandlers, type RoomLifecycleHooks } from "./room.js";

export type HandlerDeps = {
  io: BeatroomIO;
  rooms: RoomManager;
  hooks?: RoomLifecycleHooks & { onRoomDirty?: (room: LiveRoom) => void };
  now?: () => number;
  log?: Logger;
};

/** Attaches all Socket.io event handlers to every incoming connection. */
export function registerSocketHandlers({ io, rooms, hooks, now, log = logger }: HandlerDeps): void {
  const cursorLimiter = createCursorRateLimiter(now);

  io.on("connection", (socket) => {
    registerRoomHandlers(io, socket, rooms, hooks, log);
    registerGridHandlers(io, socket, rooms, {
      onRoomDirty: hooks?.onRoomDirty,
      now,
      log,
    });
    registerCursorHandlers(socket, rooms, cursorLimiter, log);
  });
}
