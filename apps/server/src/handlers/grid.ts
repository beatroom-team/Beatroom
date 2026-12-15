import {
  ERROR_CODES,
  EVENTS,
  KEYS_TRACK_ID,
  SetNoteSchema,
  SetTrackSchema,
  ToggleStepSchema,
} from "@beatroom/shared";
import { logger, type Logger } from "../logger.js";
import { channelForGrid } from "../rooms/channels.js";
import { applySetNote, applySetTrack, applyToggleStep } from "../rooms/mutations.js";
import { canEditTrack } from "../rooms/permissions.js";
import type { RoomManager } from "../rooms/RoomManager.js";
import type { LiveRoom } from "../rooms/types.js";
import type { BeatroomIO, BeatroomSocket } from "../server.js";
import { emitError, withRoom } from "./withRoom.js";

export type GridHandlerOptions = {
  onRoomDirty?: (room: LiveRoom) => void;
  now?: () => number;
  log?: Logger;
};

/**
 * Registers authoritative `toggle-step`, `set-note` and `set-track` handlers (plan §5.3, §6.3,
 * guide §5.2).
 */
export function registerGridHandlers(
  io: BeatroomIO,
  socket: BeatroomSocket,
  rooms: RoomManager,
  options: GridHandlerOptions = {},
): void {
  const now = options.now ?? Date.now;
  const log = options.log ?? logger;

  socket.on(
    EVENTS.TOGGLE_STEP,
    withRoom(
      socket,
      rooms,
      ToggleStepSchema,
      ({ room, user, payload }) => {
        const denied = canEditTrack(room, user, payload.gridId, payload.trackId, now());
        if (denied) {
          emitError(socket, denied, "You cannot edit this track right now");
          return;
        }

        const change = applyToggleStep(room, user.id, payload, now());
        io.to(channelForGrid(room, payload.gridId)).emit(EVENTS.STEP_CHANGED, change);
        options.onRoomDirty?.(room);
      },
      log,
    ),
  );

  socket.on(
    EVENTS.SET_NOTE,
    withRoom(
      socket,
      rooms,
      SetNoteSchema,
      ({ room, user, payload }) => {
        const denied = canEditTrack(room, user, payload.gridId, KEYS_TRACK_ID, now());
        if (denied) {
          emitError(socket, denied, "You cannot edit the keys right now");
          return;
        }

        const change = applySetNote(room, user.id, payload, now());
        if (!change) {
          emitError(socket, ERROR_CODES.STEP_FULL, "That step already has three notes");
          return;
        }
        io.to(channelForGrid(room, payload.gridId)).emit(EVENTS.NOTE_CHANGED, change);
        options.onRoomDirty?.(room);
      },
      log,
    ),
  );

  socket.on(
    EVENTS.SET_TRACK,
    withRoom(
      socket,
      rooms,
      SetTrackSchema,
      ({ room, user, payload }) => {
        const denied = canEditTrack(room, user, payload.gridId, payload.trackId, now());
        if (denied) {
          emitError(socket, denied, "You cannot edit this track right now");
          return;
        }

        const change = applySetTrack(room, user.id, payload, now());
        io.to(channelForGrid(room, payload.gridId)).emit(EVENTS.TRACK_CHANGED, change);
        options.onRoomDirty?.(room);
      },
      log,
    ),
  );
}
