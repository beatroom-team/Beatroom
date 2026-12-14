import { createEmptyGrid, type Grid, type Theme, type TrackId } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { computeMatchOutcome, finalScore, pickWinner, scoreSide } from "./score.js";

function withSteps(entries: Partial<Record<TrackId, number[]>>): Grid {
  const grid = createEmptyGrid();
  for (const [trackId, steps] of Object.entries(entries)) {
    const track = grid.tracks.find((t) => t.id === trackId);
    if (!track || !steps) continue;
    for (const s of steps) {
      track.pattern[s] = "u_1";
    }
  }
  return grid;
}

const SAMPLE_THEME: Theme = {
  title: "Lo-fi",
  bpm: 85,
  constraints: [{ kind: "maxTracks", value: 4 }],
};

describe("score combiner and tie-breakers (#45, plan §7)", () => {
  it("sums all 5 criteria deterministically in scoreSide", () => {
    const grid = withSteps({
      kick: [0, 8, 10],
      snare: [4, 12],
      hat: [0, 2, 4, 6, 8, 10, 12, 14],
      bass: [0, 3, 7, 11],
    });
    const a = scoreSide(grid, SAMPLE_THEME, 85);
    const b = scoreSide(grid, SAMPLE_THEME, 85);
    expect(a).toEqual(b);
    expect(a.algorithm).toBeCloseTo(a.groove + a.density + a.syncopation + a.variety + a.theme, 2);
    expect(a.algorithm).toBeGreaterThan(80);
  });

  it("applies 60/40 algorithm/vote split when spectators vote", () => {
    const breakdown = {
      groove: 20,
      density: 20,
      syncopation: 10,
      variety: 15,
      theme: 15,
      algorithm: 80,
    };
    // 3 of 4 votes => voteScore = 75 => 0.6*80 + 0.4*75 = 48 + 30 = 78
    const result = finalScore(breakdown, 3, 4);
    expect(result.vote).toBe(75);
    expect(result.final).toBe(78);
  });

  it("uses algorithm score alone when totalVotes is 0", () => {
    const breakdown = {
      groove: 25,
      density: 15,
      syncopation: 15,
      variety: 10,
      theme: 20,
      algorithm: 85,
    };
    const result = finalScore(breakdown, 0, 0);
    expect(result.vote).toBe(0);
    expect(result.final).toBe(85);
  });

  it("breaks ties by more votes first, then higher groove", () => {
    const base = {
      groove: 20,
      density: 15,
      syncopation: 10,
      variety: 15,
      theme: 20,
      algorithm: 80,
      vote: 50,
      final: 68,
    };

    // Tied final -> more votes wins (B has 3 vs A has 1)
    expect(pickWinner({ ...base }, { ...base }, { A: 1, B: 3 })).toBe("B");

    // Tied final and tied votes -> higher groove wins
    expect(pickWinner({ ...base, groove: 18 }, { ...base, groove: 25 }, { A: 2, B: 2 })).toBe("B");
    expect(pickWinner({ ...base, groove: 25 }, { ...base, groove: 18 }, { A: 2, B: 2 })).toBe("A");
  });

  it("computes full match outcome for both sides", () => {
    const strong = withSteps({
      kick: [0, 8, 10],
      snare: [4, 12],
      hat: [0, 1, 4, 5, 8, 9, 12, 13],
      bass: [0, 3, 10],
    });
    const empty = createEmptyGrid();

    const outcome = computeMatchOutcome(strong, empty, SAMPLE_THEME, 85, { A: 2, B: 0 });
    expect(outcome.winner).toBe("A");
    expect(outcome.scores.A.final).toBeGreaterThan(outcome.scores.B.final);
  });
});
