import { RECONNECT_GRACE_MS } from "@beatroom/shared";
import { broadcastFilteredSnapshots } from "../handlers/match.js";
import { logger, type Logger } from "../logger.js";
import { sideChannel } from "../rooms/channels.js";
import { toPublicUser } from "../rooms/snapshot.js";
import type { LiveRoom, LiveUser } from "../rooms/types.js";
import type { BeatroomIO, BeatroomSocket } from "../server.js";
import type { MatchManager } from "./MatchManager.js";
import { prepareRematch } from "./results.js";

/**
 * Starts a 30 s reconnect grace timer when a player with a side disconnects during Build
 * (plan §6.4, §15). If they do not return in time, the match resets cleanly to Lobby.
 */
export function handlePlayerDisconnectDuringMatch(
  io: BeatroomIO,
  matchManager: MatchManager,
  room: LiveRoom,
  user: LiveUser,
  options: { graceMs?: number; now?: () => number; log?: Logger } = {},
): boolean {
  const match = room.match;
  if (!match || match.phase !== "build" || user.role !== "player" || !user.side) {
    return false;
  }

  const graceMs = options.graceMs ?? RECONNECT_GRACE_MS;
  const now = options.now ?? Date.now;
  const log = options.log ?? logger;
  const expectedPhaseId = match.phaseId;
  const side = user.side;
  const key = user.nickname;

  const existing = match.disconnectedPlayers.get(key);
  if (existing) {
    clearTimeout(existing.graceTimer);
  }

  const graceTimer = setTimeout(() => {
    if (!room.match || room.match.phaseId !== expectedPhaseId) return;
    room.match.disconnectedPlayers.delete(key);

    log.warn(room._id, "Reconnect grace expired during Build; returning match to Lobby", {
      nickname: key,
      side,
    });

    prepareRematch(room, now());
    matchManager.transition(room, "DISCONNECT_TIMEOUT");
    broadcastFilteredSnapshots(io, room);
  }, graceMs);

  match.disconnectedPlayers.set(key, {
    user: toPublicUser(user),
    side,
    graceTimer,
  });

  log.info(room._id, "Started mid-match reconnect grace timer", {
    nickname: key,
    side,
    graceMs,
  });
  return true;
}

/**
 * Restores a reconnecting player's original side and side-channel membership if they rejoin
 * before the 30 s grace timer expires.
 */
export function tryRestoreDisconnectedPlayer(
  room: LiveRoom,
  user: LiveUser,
  socket?: BeatroomSocket,
  log: Logger = logger,
): boolean {
  const match = room.match;
  if (!match || user.role !== "player") return false;

  const entry = match.disconnectedPlayers.get(user.nickname);
  if (!entry) return false;

  clearTimeout(entry.graceTimer);
  match.disconnectedPlayers.delete(user.nickname);

  user.id = entry.user.id;
  user.side = entry.side;
  user.ready = true;
  if (socket) {
    void socket.join(sideChannel(room._id, entry.side));
  }

  log.info(room._id, "Player reconnected within grace window; restored side", {
    userId: user.id,
    side: entry.side,
  });
  return true;
}
