import type { Match, MatchResultsPayload, Side } from "@beatroom/shared";
import { DEFAULT_THEME } from "../match/lobby.js";
import type { LiveRoom } from "../rooms/types.js";

/** Nicknames of the players on a side who are still in the room, sorted for determinism. */
function playersOnSide(room: LiveRoom, side: Side): string[] {
  const names: string[] = [];
  for (const user of room.users.values()) {
    if (user.role === "player" && user.side === side) names.push(user.nickname);
  }
  return names.sort();
}

/** Account ids of the signed-in players on a side still in the room, sorted (plan §9.2). */
function accountsOnSide(room: LiveRoom, side: Side): string[] {
  const ids: string[] = [];
  for (const user of room.users.values()) {
    if (user.role === "player" && user.side === side && user.accountId) ids.push(user.accountId);
  }
  return ids.sort();
}

/**
 * Builds the plain Match document (plan §9.2) saved when a match reaches Results.
 * Scores, winner and judge comment come only from the already-emitted results payload.
 * Returns null when there is nothing to save (not a match mode, no match state, no grids).
 */
export function buildMatchDocument(
  room: LiveRoom,
  results: MatchResultsPayload,
  opts: { id: string; playedAt: Date },
): Match | null {
  if (room.mode !== "duel" && room.mode !== "team") return null;
  const match = room.match;
  const { A: gridA, B: gridB } = room.grids;
  if (!match || !gridA || !gridB) return null;

  return {
    _id: opts.id,
    roomCode: room._id,
    mode: room.mode,
    theme: structuredClone(match.theme ?? DEFAULT_THEME),
    sides: {
      A: {
        players: playersOnSide(room, "A"),
        accountIds: accountsOnSide(room, "A"),
        finalGrid: structuredClone(gridA),
        score: { ...results.scores.A },
      },
      B: {
        players: playersOnSide(room, "B"),
        accountIds: accountsOnSide(room, "B"),
        finalGrid: structuredClone(gridB),
        score: { ...results.scores.B },
      },
    },
    votes: { A: match.votes.A, B: match.votes.B },
    winner: results.winner,
    judgeComment: results.judgeComment,
    playedAt: opts.playedAt,
  };
}
