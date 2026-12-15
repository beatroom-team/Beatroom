import type { Theme } from "@beatroom/shared";
import { logger, type Logger } from "../logger.js";
import type { MatchManager } from "../match/MatchManager.js";
import type { RoomManager } from "../rooms/RoomManager.js";
import type { LiveRoom } from "../rooms/types.js";
import type { BeatroomIO } from "../server.js";
import { createCursorRateLimiter, registerCursorHandlers } from "./cursor.js";
import { registerFinishHandlers } from "./finish.js";
import { registerGridHandlers } from "./grid.js";
import { registerMatchHandlers } from "./match.js";
import { registerRoomHandlers, type RoomLifecycleHooks } from "./room.js";
import { registerTransportHandlers } from "./transport.js";

export type HandlerDeps = {
  io: BeatroomIO;
  rooms: RoomManager;
  matchManager: MatchManager;
  drawTheme?: () => Theme;
  hooks?: RoomLifecycleHooks & { onRoomDirty?: (room: LiveRoom) => void };
  now?: () => number;
  log?: Logger;
};

/** Attaches all Socket.io event handlers to every incoming connection. */
export function registerSocketHandlers({
  io,
  rooms,
  matchManager,
  drawTheme,
  hooks,
  now,
  log = logger,
}: HandlerDeps): void {
  const cursorLimiter = createCursorRateLimiter(now);

  io.on("connection", (socket) => {
    registerRoomHandlers(io, socket, rooms, hooks, log);
    registerGridHandlers(io, socket, rooms, {
      onRoomDirty: hooks?.onRoomDirty,
      now,
      log,
    });
    registerTransportHandlers(io, socket, rooms, {
      onRoomDirty: hooks?.onRoomDirty,
      now,
      log,
    });
    registerFinishHandlers(io, socket, rooms, {
      onRoomDirty: hooks?.onRoomDirty,
      now,
      log,
    });
    registerCursorHandlers(socket, rooms, cursorLimiter, log);
    registerMatchHandlers(io, socket, rooms, {
      matchManager,
      drawTheme,
      now,
      log,
    });
  });
}
