/**
 * Voting helpers (#50, plan §2.2 phase 5). Display only: the server's vote collector
 * enforces one vote per spectator and closes voting (plan §4, guide §1 rule 4).
 */
import type { Side } from "./lobbyRules";

export type VoteCounts = Record<Side, number>;

export interface VoteShares {
  total: number;
  /** Whole percentages that add up to 100, or both 0 with no votes yet. */
  A: number;
  B: number;
}

export function voteShares(votes: VoteCounts): VoteShares {
  const total = votes.A + votes.B;
  if (total === 0) return { total, A: 0, B: 0 };
  const A = Math.round((votes.A / total) * 100);
  return { total, A, B: 100 - A };
}

/** "No votes yet", "1 vote", "12 votes". */
export function votesLabel(count: number): string {
  if (count === 0) return "No votes yet";
  return `${count} vote${count === 1 ? "" : "s"}`;
}

/**
 * Plan §6.4: voting closes when its timer ends or every spectator has voted.
 * `spectators` counts who may vote; with none, only the timer closes it.
 */
export function votingClosed(votes: VoteCounts, spectators: number, timeUp: boolean): boolean {
  return timeUp || (spectators > 0 && votes.A + votes.B >= spectators);
}
