/**
 * Results display helpers (#51, plan §7). Scores are computed only on the server
 * (guide §1 rule 8): these helpers label and compare what match-results sends, and never
 * derive a score, a vote share or the winner.
 * TODO(#5): take Score and the match-results payload from @beatroom/shared.
 */
import type { Side } from "./lobbyRules";

/** Plan §9.2 `Score`. */
export interface Score {
  groove: number;
  density: number;
  syncopation: number;
  variety: number;
  theme: number;
  /** Sum of the criteria, out of 100. */
  algorithm: number;
  /** 100 × this side's share of the votes. */
  vote: number;
  /** 0.6 × algorithm + 0.4 × vote (algorithm alone with no spectators). */
  final: number;
}

/** match-results (plan §10.3). */
export interface MatchResults {
  scores: Record<Side, Score>;
  winner: Side;
  judgeComment: string;
}

export type Criterion = "groove" | "density" | "syncopation" | "variety" | "theme";

/** The criteria and their maximum points, in plan §7 order. */
export const CRITERIA: readonly { key: Criterion; label: string; max: number }[] = [
  { key: "groove", label: "Groove", max: 25 },
  { key: "density", label: "Density balance", max: 20 },
  { key: "syncopation", label: "Syncopation", max: 15 },
  { key: "variety", label: "Variety", max: 20 },
  { key: "theme", label: "Theme compliance", max: 20 },
];

/** Scores as shown: whole numbers, never more precise than the eye needs. */
export function formatPoints(value: number): string {
  return String(Math.round(value));
}

/** Which side scored higher on one line of the breakdown, or null on a tie. */
export function leader(scores: Record<Side, Score>, key: keyof Score): Side | null {
  const a = scores.A[key];
  const b = scores.B[key];
  if (a === b) return null;
  return a > b ? "A" : "B";
}
