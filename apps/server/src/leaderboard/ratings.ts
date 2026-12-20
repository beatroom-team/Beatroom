import { RATING_K, type Side } from "@beatroom/shared";

/** The accounts on each side of a finished match and who won (plan §7, #175). */
export type RatedMatch = {
  accountIds: Record<Side, string[]>;
  winner: Side;
};

/** Every account on a side gets the same change; B's is always −A's. */
export type RatingChange = Record<Side, number>;

const average = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

/** Elo expected score of a side rated `ra` against one rated `rb`. */
export function expectedScore(ra: number, rb: number): number {
  return 1 / (1 + 10 ** ((rb - ra) / 400));
}

/**
 * The Elo change for a match, or null when it is not rated: a side with no account, or an
 * account on both sides. `ratingOf` gives each account's current rating in the match's mode.
 */
export function rateMatch(
  match: RatedMatch,
  ratingOf: (accountId: string) => number,
  k: number = RATING_K,
): RatingChange | null {
  const { A, B } = match.accountIds;
  if (A.length === 0 || B.length === 0) return null;
  if (A.some((id) => B.includes(id))) return null;

  const expectedA = expectedScore(average(A.map(ratingOf)), average(B.map(ratingOf)));
  const scoreA = match.winner === "A" ? 1 : 0;
  // `+ 0` turns a rounded −0 into 0.
  const delta = Math.round(k * (scoreA - expectedA)) + 0;
  return { A: delta, B: -delta + 0 };
}
