import {
  ClockPingSchema,
  ERROR_CODES,
  EVENTS,
  PlaySchema,
  SetBpmSchema,
  StopSchema,
} from "@beatroom/shared";
import { applyPlay, applySetBpm, applyStop } from "../clock/transport.js";
import { logger, type Logger } from "../logger.js";
import { roomChannel, sideChannel } from "../rooms/channels.js";
import { canChangeBpm, canControlTransport } from "../rooms/permissions.js";
import type { RoomManager } from "../rooms/RoomManager.js";
import type { LiveRoom, LiveUser } from "../rooms/types.js";
import type { BeatroomIO, BeatroomSocket } from "../server.js";
import { emitError, withRoom } from "./withRoom.js";

export type TransportHandlerOptions = {
  onRoomDirty?: (room: LiveRoom) => void;
  now?: () => number;
  log?: Logger;
};

/**
 * Where transport-started / transport-stopped go (plan §10.2 "room or side"): in Duel and
 * Team Battle the transport is the player's side's during Build; otherwise, including the
 * outcome loop in Results (plan §2.5), the room. Null if a match player has no side during
 * Build, so nothing is broadcast to the whole room.
 */
function transportChannel(room: LiveRoom, user: LiveUser): string | null {
  if (room.mode !== "duel" && room.mode !== "team") return roomChannel(room._id);
  if (room.match?.phase === "results") return roomChannel(room._id);
  return user.side ? sideChannel(room._id, user.side) : null;
}

/**
 * Registers `clock-ping`, `play`, `stop` and `set-bpm` (plan §6.6, §8, §10.2; guide §5.5).
 */
export function registerTransportHandlers(
  io: BeatroomIO,
  socket: BeatroomSocket,
  rooms: RoomManager,
  options: TransportHandlerOptions = {},
): void {
  const now = options.now ?? Date.now;
  const log = options.log ?? logger;

  // Reply at once and do nothing else (guide §5.5). No room needed: clients sync before
  // and after joining.
  socket.on(EVENTS.CLOCK_PING, (raw: unknown) => {
    const parsed = ClockPingSchema.safeParse(raw);
    if (!parsed.success) {
      emitError(socket, ERROR_CODES.INVALID_PAYLOAD, "Invalid clock-ping payload");
      return;
    }
    socket.emit(EVENTS.CLOCK_PONG, { t0: parsed.data.t0, serverTime: now() });
  });

  /** Permission check and channel lookup shared by play/stop/set-bpm. */
  const allowed = (
    room: LiveRoom,
    user: LiveUser,
    check: typeof canControlTransport = canControlTransport,
  ): string | null => {
    const denied = check(room, user);
    if (denied) {
      emitError(socket, denied, "You cannot control playback right now");
      return null;
    }
    const channel = transportChannel(room, user);
    if (!channel) emitError(socket, ERROR_CODES.NOT_ALLOWED, "Choose a side first");
    return channel;
  };

  socket.on(
    EVENTS.PLAY,
    withRoom(
      socket,
      rooms,
      PlaySchema,
      ({ room, user }) => {
        const channel = allowed(room, user);
        if (!channel) return;
        io.to(channel).emit(EVENTS.TRANSPORT_STARTED, applyPlay(room, now()));
      },
      log,
    ),
  );

  socket.on(
    EVENTS.STOP,
    withRoom(
      socket,
      rooms,
      StopSchema,
      ({ room, user }) => {
        const channel = allowed(room, user);
        if (!channel) return;
        io.to(channel).emit(EVENTS.TRANSPORT_STOPPED, applyStop(room));
      },
      log,
    ),
  );

  socket.on(
    EVENTS.SET_BPM,
    withRoom(
      socket,
      rooms,
      SetBpmSchema,
      ({ room, user, payload }) => {
        if (!allowed(room, user, canChangeBpm)) return;
        const change = applySetBpm(room, payload.bpm, now());
        if (!change) return;
        // bpm-changed goes to the whole room (plan §10.2).
        io.to(roomChannel(room._id)).emit(EVENTS.BPM_CHANGED, change);
        options.onRoomDirty?.(room);
      },
      log,
    ),
  );
}
