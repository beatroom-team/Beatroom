import {
  CastVoteSchema,
  ChooseSideSchema,
  ERROR_CODES,
  EVENTS,
  PHASE_DURATIONS_MS,
  RematchSchema,
  SetReadySchema,
  type Theme,
} from "@beatroom/shared";
import { logger, type Logger } from "../logger.js";
import { areAllPlayersReady, canChooseSide, canSetReady, DEFAULT_THEME } from "../match/lobby.js";
import type { MatchManager } from "../match/MatchManager.js";
import { prepareRematch } from "../match/results.js";
import { castSpectatorVote } from "../match/VoteCollector.js";
import { roomChannel, sideChannel, spectatorsChannel } from "../rooms/channels.js";
import type { RoomManager } from "../rooms/RoomManager.js";
import { buildRoomState } from "../rooms/snapshot.js";
import type { LiveRoom } from "../rooms/types.js";
import type { BeatroomIO, BeatroomSocket } from "../server.js";
import { emitError, withRoom } from "./withRoom.js";

export type MatchHandlerOptions = {
  matchManager: MatchManager;
  drawTheme?: () => Theme;
  now?: () => number;
  log?: Logger;
};

/** Sends each connected member in a room their own filtered room-state snapshot (no leaks). */
export function broadcastFilteredSnapshots(io: BeatroomIO, room: LiveRoom): void {
  for (const [socketId, member] of room.users.entries()) {
    io.to(socketId).emit(EVENTS.ROOM_STATE, buildRoomState(room, member));
  }
}

/**
 * Registers competitive lobby & voting handlers (`choose-side`, `set-ready`, `cast-vote`)
 * with private side channel membership and filtered snapshots (plan §4.1, §6.5, §10.3).
 */
export function registerMatchHandlers(
  io: BeatroomIO,
  socket: BeatroomSocket,
  rooms: RoomManager,
  options: MatchHandlerOptions,
): void {
  const { matchManager } = options;
  const drawTheme = options.drawTheme ?? (() => DEFAULT_THEME);
  const now = options.now ?? Date.now;
  const log = options.log ?? logger;

  socket.on(
    EVENTS.CHOOSE_SIDE,
    withRoom(
      socket,
      rooms,
      ChooseSideSchema,
      ({ room, user, payload }) => {
        const denied = canChooseSide(room, user, payload.side);
        if (denied) {
          emitError(socket, denied, "Cannot choose that side right now");
          return;
        }

        const prevSide = user.side;
        if (prevSide && prevSide !== payload.side) {
          void socket.leave(sideChannel(room._id, prevSide));
        }

        user.side = payload.side;
        user.ready = false;
        void socket.join(sideChannel(room._id, payload.side));

        broadcastFilteredSnapshots(io, room);
        log.info(room._id, "Player chose side", { userId: user.id, side: payload.side });
      },
      log,
    ),
  );

  socket.on(
    EVENTS.SET_READY,
    withRoom(
      socket,
      rooms,
      SetReadySchema,
      ({ room, user, payload }) => {
        const denied = canSetReady(room, user);
        if (denied) {
          emitError(socket, denied, "Cannot change ready state right now");
          return;
        }

        user.ready = payload.ready;
        broadcastFilteredSnapshots(io, room);

        if (payload.ready && areAllPlayersReady(room) && room.match) {
          const theme = drawTheme();
          room.match.theme = theme;
          room.bpm = theme.bpm;
          const buildEndsAt = now() + PHASE_DURATIONS_MS.themeDraw + PHASE_DURATIONS_MS.build;

          // Players get the constraints, spectators do not (plan §6.4). Every ready player
          // has a side, and choose-side is the only way to get one, so it is in its channel.
          const forPlayers = { theme, constraints: theme.constraints, buildEndsAt };
          io.to(sideChannel(room._id, "A")).emit(EVENTS.MATCH_STARTED, forPlayers);
          io.to(sideChannel(room._id, "B")).emit(EVENTS.MATCH_STARTED, forPlayers);
          io.to(spectatorsChannel(room._id)).emit(EVENTS.MATCH_STARTED, { theme, buildEndsAt });

          matchManager.transition(room, "ALL_READY");
        }
      },
      log,
    ),
  );

  socket.on(
    EVENTS.CAST_VOTE,
    withRoom(
      socket,
      rooms,
      CastVoteSchema,
      ({ room, user, payload }) => {
        const result = castSpectatorVote(room, user, payload.side);
        if (!result.ok) {
          emitError(socket, result.code, result.message);
          return;
        }

        io.to(roomChannel(room._id)).emit(EVENTS.VOTE_PROGRESS, result.votes);
        log.info(room._id, "Spectator vote recorded", { userId: user.id, side: payload.side });

        if (result.allSpectatorsVoted) {
          matchManager.transition(room, "VOTING_ENDED");
        }
      },
      log,
    ),
  );

  socket.on(
    EVENTS.REMATCH,
    withRoom(
      socket,
      rooms,
      RematchSchema,
      ({ room, user }) => {
        if (user.role !== "player") {
          emitError(socket, ERROR_CODES.NOT_ALLOWED, "Only players can request a rematch");
          return;
        }
        if (!room.match || room.match.phase !== "results") {
          emitError(socket, ERROR_CODES.WRONG_PHASE, "Rematch is only available after Results");
          return;
        }

        prepareRematch(room, now());
        matchManager.transition(room, "REMATCH");
        broadcastFilteredSnapshots(io, room);
        log.info(room._id, "Rematch started; returned to lobby", { by: user.id });
      },
      log,
    ),
  );
}
