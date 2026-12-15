import { EVENTS, FinishWorkSchema } from "@beatroom/shared";
import { logger, type Logger } from "../logger.js";
import { roomChannel } from "../rooms/channels.js";
import { applyFinishWork } from "../rooms/mutations.js";
import { canFinishWork } from "../rooms/permissions.js";
import type { RoomManager } from "../rooms/RoomManager.js";
import type { LiveRoom } from "../rooms/types.js";
import type { BeatroomIO, BeatroomSocket } from "../server.js";
import { emitError, withRoom } from "./withRoom.js";

export type FinishHandlerOptions = {
  onRoomDirty?: (room: LiveRoom) => void;
  now?: () => number;
  log?: Logger;
};

/**
 * Registers `finish-work` (plan §2.6, §10.2): parse and trim the name → permission →
 * name the record and lock the room → `work-finished` to the whole room → mark dirty.
 */
export function registerFinishHandlers(
  io: BeatroomIO,
  socket: BeatroomSocket,
  rooms: RoomManager,
  options: FinishHandlerOptions = {},
): void {
  const now = options.now ?? Date.now;
  const log = options.log ?? logger;

  socket.on(
    EVENTS.FINISH_WORK,
    withRoom(
      socket,
      rooms,
      FinishWorkSchema,
      ({ room, user, payload }) => {
        const denied = canFinishWork(room, user);
        if (denied) {
          emitError(socket, denied, "You cannot finish this work");
          return;
        }
        const change = applyFinishWork(room, user.id, payload.name, now());
        io.to(roomChannel(room._id)).emit(EVENTS.WORK_FINISHED, change);
        options.onRoomDirty?.(room);
        log.info(room._id, "Work finished", { by: user.id });
      },
      log,
    ),
  );
}
