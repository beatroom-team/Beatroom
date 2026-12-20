import { ERROR_CODES, EVENTS, JoinRoomSchema } from "@beatroom/shared";
import { logger, type Logger } from "../logger.js";
import { roomChannel, spectatorsChannel } from "../rooms/channels.js";
import type { RoomManager } from "../rooms/RoomManager.js";
import { buildRoomState, toPublicUser } from "../rooms/snapshot.js";
import type { LiveRoom, LiveUser } from "../rooms/types.js";
import type { BeatroomIO, BeatroomSocket } from "../server.js";
import { emitError } from "./withRoom.js";

export type RoomLifecycleHooks = {
  onUserJoined?: (room: LiveRoom, user: LiveUser, socket: BeatroomSocket) => void;
  onUserLeft?: (room: LiveRoom, user: LiveUser) => void;
};

/**
 * The userId a signed-in socket joins with (plan §2.7): its account id, unless that account is
 * already in the room on another socket (a second tab), which then gets a room-only id.
 */
export function accountUserId(room: LiveRoom, socket: BeatroomSocket): string | undefined {
  const accountId = socket.data.account?.id;
  if (!accountId) return undefined;
  for (const user of room.users.values()) {
    if (user.id === accountId && user.socketId !== socket.id) return undefined;
  }
  return accountId;
}

/**
 * Registers `join-room` and `disconnect` presence handlers (plan §6.2, guide §5.2).
 */
export function registerRoomHandlers(
  io: BeatroomIO,
  socket: BeatroomSocket,
  rooms: RoomManager,
  hooks: RoomLifecycleHooks = {},
  log: Logger = logger,
): void {
  socket.on(EVENTS.JOIN_ROOM, (raw: unknown) => {
    void (async () => {
      const parsed = JoinRoomSchema.safeParse(raw);
      if (!parsed.success) {
        emitError(socket, ERROR_CODES.INVALID_PAYLOAD, "Invalid join-room payload");
        return;
      }

      const { roomCode, nickname, color, role } = parsed.data;

      try {
        const room = await rooms.getOrLoad(roomCode);
        if (!room) {
          emitError(socket, ERROR_CODES.ROOM_NOT_FOUND, `Room ${roomCode} not found`);
          return;
        }

        const added = rooms.addUser({
          roomCode: room._id,
          socketId: socket.id,
          accountId: accountUserId(room, socket),
          nickname,
          color,
          role,
        });

        if (!added.ok) {
          emitError(socket, added.code, added.message);
          return;
        }

        const { user } = added;
        // Plan §2.8: an account's seat shows its profile picture. Never from the payload.
        const account = socket.data.account;
        if (user.accountId && account) user.avatar = account.avatar;
        await socket.join(roomChannel(room._id));
        if (user.role === "spectator") {
          await socket.join(spectatorsChannel(room._id));
        }

        hooks.onUserJoined?.(room, user, socket);

        // Send filtered per-user snapshot to the joining client only.
        socket.emit(EVENTS.ROOM_STATE, buildRoomState(room, user));

        // Notify everyone else in the room about the new user.
        socket.to(roomChannel(room._id)).emit(EVENTS.USER_JOINED, {
          user: toPublicUser(user),
        });

        log.info(room._id, "User joined", { userId: user.id, role: user.role });
      } catch (err) {
        log.error(roomCode, "Failed to join room", err);
        emitError(socket, ERROR_CODES.INTERNAL, "Unable to join room");
      }
    })();
  });

  socket.on("disconnect", () => {
    const removed = rooms.removeUser(socket.id);
    if (!removed) return;

    const { room, user } = removed;
    io.to(roomChannel(room._id)).emit(EVENTS.USER_LEFT, {
      user: toPublicUser(user),
    });

    hooks.onUserLeft?.(room, user);
    log.info(room._id, "User left", { userId: user.id, role: user.role });
  });
}
