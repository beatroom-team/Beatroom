import { ERROR_CODES, EVENTS, type ErrorCode } from "@beatroom/shared";
import type { z } from "zod";
import { logger, type Logger } from "../logger.js";
import type { RoomManager } from "../rooms/RoomManager.js";
import type { LiveRoom, LiveUser } from "../rooms/types.js";
import type { BeatroomSocket } from "../server.js";

export function emitError(socket: BeatroomSocket, code: ErrorCode, message: string): void {
  socket.emit(EVENTS.ERROR, { code, message });
}

export type RoomHandlerContext<P> = {
  room: LiveRoom;
  user: LiveUser;
  payload: P;
};

/**
 * Standard handler pipeline wrapper (guide §5.2):
 * 1. Parse raw payload with Zod
 * 2. Look up room + user membership
 * 3. Execute handler inside try/catch, emitting typed `error` on failure
 */
export function withRoom<S extends z.ZodType>(
  socket: BeatroomSocket,
  rooms: RoomManager,
  schema: S,
  fn: (ctx: RoomHandlerContext<z.infer<S>>) => void,
  log: Logger = logger,
): (raw: unknown) => void {
  return (raw: unknown) => {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      emitError(socket, ERROR_CODES.INVALID_PAYLOAD, "Invalid event payload");
      return;
    }

    const ctx = rooms.lookup(socket.id);
    if (!ctx) {
      emitError(socket, ERROR_CODES.NOT_IN_ROOM, "Join a room first");
      return;
    }

    try {
      fn({ ...ctx, payload: parsed.data });
    } catch (err) {
      log.error(ctx.room._id, "Unhandled socket handler error", err);
      emitError(socket, ERROR_CODES.INTERNAL, "Something went wrong");
    }
  };
}
