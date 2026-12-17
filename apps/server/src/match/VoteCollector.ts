import { ERROR_CODES, type ErrorCode, type Side } from "@beatroom/shared";
import type { LiveRoom, LiveUser } from "../rooms/types.js";

export type CastVoteResult =
  | {
      ok: true;
      votes: { A: number; B: number };
      allSpectatorsVoted: boolean;
    }
  | {
      ok: false;
      code: ErrorCode;
      message: string;
    };

/**
 * Pure spectator vote collector (plan §2.2, §6.5, §10.3):
 * - Only spectators may vote, and only during the `voting` phase
 * - One vote per spectator per match (`ALREADY_VOTED` on repeat)
 * - Reports when all currently connected spectators have cast a vote
 */
export function castSpectatorVote(room: LiveRoom, user: LiveUser, side: Side): CastVoteResult {
  if (!room.match || room.match.phase !== "voting") {
    return {
      ok: false,
      code: ERROR_CODES.WRONG_PHASE,
      message: "Voting is only open during the Voting phase",
    };
  }

  if (user.role !== "spectator") {
    return {
      ok: false,
      code: ERROR_CODES.NOT_ALLOWED,
      message: "Players cannot vote in a match",
    };
  }

  if (room.match.votedBy.has(user.id)) {
    return {
      ok: false,
      code: ERROR_CODES.ALREADY_VOTED,
      message: "You have already voted in this match",
    };
  }

  room.match.votedBy.add(user.id);
  room.match.votes[side] += 1;

  const connectedSpectators = Array.from(room.users.values()).filter((u) => u.role === "spectator");
  const allSpectatorsVoted =
    connectedSpectators.length > 0 &&
    connectedSpectators.every((spec) => room.match!.votedBy.has(spec.id));

  return {
    ok: true,
    votes: { ...room.match.votes },
    allSpectatorsVoted,
  };
}

/** Whether anyone in the room may vote; with no spectators the match skips Voting (plan §6.4). */
export function hasSpectators(room: LiveRoom): boolean {
  for (const user of room.users.values()) {
    if (user.role === "spectator") return true;
  }
  return false;
}

/** Clears vote totals and voter registry at the start of a new Voting phase or rematch. */
export function resetVotes(room: LiveRoom): void {
  if (!room.match) return;
  room.match.votes = { A: 0, B: 0 };
  room.match.votedBy.clear();
}
