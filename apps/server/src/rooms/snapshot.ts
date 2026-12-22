import {
  createEmptyGrid,
  EVENTS,
  type Grid,
  type GridId,
  type RoomStatePayload,
  type User,
} from "@beatroom/shared";
import { reviewRecord } from "../scoring/review/reviewBeat.js";
import type { BeatroomIO } from "../server.js";
import type { LiveRoom, LiveUser } from "./types.js";

/** Strips server-only socketId before broadcasting a user to clients. */
export function toPublicUser(user: LiveUser): User {
  const pub: User = {
    id: user.id,
    nickname: user.nickname,
    color: user.color,
    role: user.role,
  };
  if (user.side !== undefined) pub.side = user.side;
  if (user.ready !== undefined) pub.ready = user.ready;
  if (user.avatar !== undefined) pub.avatar = user.avatar;
  return pub;
}

function visibleGridsFor(room: LiveRoom, user: LiveUser): Partial<Record<GridId, Grid>> {
  if (room.mode === "jam" || room.mode === "chaos") {
    return room.grids.main ? { main: room.grids.main } : {};
  }

  // Competitive modes (duel, team): NEVER expose opponent grid before Reveal (guide §1 rule 5).
  const phase = room.match?.phase ?? "lobby";
  const revealed = phase === "reveal" || phase === "voting" || phase === "results";
  if (revealed) {
    const out: Partial<Record<GridId, Grid>> = {};
    if (room.grids.A) out.A = room.grids.A;
    if (room.grids.B) out.B = room.grids.B;
    return out;
  }

  if (user.role === "player" && user.side) {
    const ownGrid = room.grids[user.side];
    return ownGrid ? { [user.side]: ownGrid } : {};
  }

  // Spectators and unassigned lobby players see no private grids before Reveal.
  return {};
}

/**
 * Builds a per-user filtered room-state snapshot (plan §6.2, guide §5.2).
 * Never emits raw LiveRoom objects.
 */
export function buildRoomState(room: LiveRoom, user: LiveUser): RoomStatePayload {
  const snapshot: RoomStatePayload = {
    code: room._id,
    mode: room.mode,
    maxPlayers: room.maxPlayers,
    bpm: room.bpm,
    grids: visibleGridsFor(room, user),
    transport: { ...room.transport },
    users: Array.from(room.users.values(), toPublicUser),
    version: room.version,
    selfId: user.id,
  };

  if (room.match) {
    snapshot.match = {
      phase: room.match.phase,
      phaseEndsAt: room.match.phaseEndsAt,
      ...(room.match.theme ? { theme: room.match.theme } : {}),
      votes: { ...room.match.votes },
    };
  }

  if (room.finished) {
    // Never the server-only accountIds (plan §2.8).
    const { name, finishedAt, by } = room.finished;
    // Records finished before #141 have no stored review; the same beat gives the same one.
    const review =
      room.finished.review ?? reviewRecord(room.grids.main ?? createEmptyGrid(), room.bpm);
    snapshot.finished = { name, finishedAt, by, review };
  }

  if (room.chaos) {
    snapshot.chaos = {
      ownership: { ...room.chaos.ownership },
      frozen: { ...room.chaos.frozen },
      roundEndsAt: room.chaos.roundEndsAt,
    };
  }

  return snapshot;
}

/** Sends each connected member in a room their own filtered room-state snapshot (no leaks). */
export function broadcastFilteredSnapshots(io: BeatroomIO, room: LiveRoom): void {
  for (const [socketId, member] of room.users.entries()) {
    io.to(socketId).emit(EVENTS.ROOM_STATE, buildRoomState(room, member));
  }
}
