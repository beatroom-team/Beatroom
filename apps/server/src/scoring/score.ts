import type { Grid, Score, Side, Theme } from "@beatroom/shared";
import { SCORING_CONFIG } from "./config.js";
import { scoreDensity } from "./criteria/density.js";
import { scoreGroove } from "./criteria/groove.js";
import { roundScore } from "./criteria/helpers.js";
import { scoreSyncopation } from "./criteria/syncopation.js";
import { scoreTheme } from "./criteria/theme.js";
import { scoreVariety } from "./criteria/variety.js";

export type AlgorithmicBreakdown = {
  groove: number;
  density: number;
  syncopation: number;
  variety: number;
  theme: number;
  algorithm: number;
};

/** Computes the deterministic 0–100 algorithmic score and breakdown for one side (plan §7). */
export function scoreSide(grid: Grid, theme: Theme, bpm: number): AlgorithmicBreakdown {
  const groove = scoreGroove(grid);
  const density = scoreDensity(grid);
  const syncopation = scoreSyncopation(grid);
  const variety = scoreVariety(grid);
  const themeScore = scoreTheme(grid, theme, bpm);
  const algorithm = roundScore(groove + density + syncopation + variety + themeScore);

  return {
    groove,
    density,
    syncopation,
    variety,
    theme: themeScore,
    algorithm,
  };
}

/**
 * Combines algorithmic score (60%) and spectator vote share (40%) (plan §7).
 * When there are no spectator votes, `final = algorithm`.
 */
export function finalScore(
  breakdown: AlgorithmicBreakdown,
  votesForSide: number,
  totalVotes: number,
): Score {
  if (totalVotes <= 0) {
    return {
      ...breakdown,
      vote: 0,
      final: breakdown.algorithm,
    };
  }

  const vote = roundScore((100 * votesForSide) / totalVotes);
  const final = roundScore(
    SCORING_CONFIG.blend.algorithm * breakdown.algorithm + SCORING_CONFIG.blend.vote * vote,
  );

  return {
    ...breakdown,
    vote,
    final,
  };
}

/**
 * Determines the match winner from final scores and tie-breakers (plan §7):
 * 1. Higher final score
 * 2. More spectator votes
 * 3. Higher groove score
 * 4. Deterministic fallback ("A")
 */
export function pickWinner(scoreA: Score, scoreB: Score, votes: { A: number; B: number }): Side {
  if (scoreA.final !== scoreB.final) {
    return scoreA.final > scoreB.final ? "A" : "B";
  }
  if (votes.A !== votes.B) {
    return votes.A > votes.B ? "A" : "B";
  }
  if (scoreA.groove !== scoreB.groove) {
    return scoreA.groove > scoreB.groove ? "A" : "B";
  }
  return "A";
}

/** Scores both sides and computes the deterministic winner. */
export function computeMatchOutcome(
  gridA: Grid,
  gridB: Grid,
  theme: Theme,
  bpm: number,
  votes: { A: number; B: number },
): { scores: Record<Side, Score>; winner: Side } {
  const algoA = scoreSide(gridA, theme, bpm);
  const algoB = scoreSide(gridB, theme, bpm);
  const totalVotes = votes.A + votes.B;

  const scoreA = finalScore(algoA, votes.A, totalVotes);
  const scoreB = finalScore(algoB, votes.B, totalVotes);

  return {
    scores: { A: scoreA, B: scoreB },
    winner: pickWinner(scoreA, scoreB, votes),
  };
}
