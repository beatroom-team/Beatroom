import { CursorMoveSchema, EVENTS } from "@beatroom/shared";
import { logger, type Logger } from "../logger.js";
import { roomChannel, sideChannel } from "../rooms/channels.js";
import type { RoomManager } from "../rooms/RoomManager.js";
import type { LiveRoom, LiveUser } from "../rooms/types.js";
import type { BeatroomSocket } from "../server.js";
import { SlidingWindowRateLimiter } from "./rateLimit.js";
import { withRoom } from "./withRoom.js";

export const CURSOR_MAX_PER_SEC = 20;
const CURSOR_WINDOW_MS = 1_000;

function cursorChannelFor(room: LiveRoom, user: LiveUser): string | null {
  if (user.role !== "player") return null;
  if (room.mode === "duel" || room.mode === "team") {
    return user.side ? sideChannel(room._id, user.side) : null;
  }
  return roomChannel(room._id);
}

/**
 * Registers `cursor-move` handler with a server-side 20/s per-socket rate limit (guide §5.2).
 * Broadcasts only to the room channel (Jam/Chaos) or the player's side channel (Duel/Team).
 */
export function registerCursorHandlers(
  socket: BeatroomSocket,
  rooms: RoomManager,
  limiter: SlidingWindowRateLimiter,
  log: Logger = logger,
): void {
  socket.on(
    EVENTS.CURSOR_MOVE,
    withRoom(
      socket,
      rooms,
      CursorMoveSchema,
      ({ room, user, payload }) => {
        if (!limiter.allow(socket.id)) {
          return;
        }

        const channel = cursorChannelFor(room, user);
        if (!channel) return;

        // Rebuilt from the parsed payload: unknown fields never reach other clients.
        socket.to(channel).emit(EVENTS.CURSOR_MOVED, {
          userId: user.id,
          x: payload.x,
          y: payload.y,
          ...(payload.area ? { area: payload.area } : {}),
          ...(payload.pitch !== undefined ? { pitch: payload.pitch } : {}),
        });
      },
      log,
    ),
  );

  socket.on("disconnect", () => {
    limiter.clear(socket.id);
  });
}

export function createCursorRateLimiter(now: () => number = Date.now): SlidingWindowRateLimiter {
  return new SlidingWindowRateLimiter(CURSOR_MAX_PER_SEC, CURSOR_WINDOW_MS, now);
}
