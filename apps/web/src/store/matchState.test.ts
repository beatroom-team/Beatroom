import { createEmptyGrid, type MatchResultsPayload, type Theme } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { reviewOf } from "../test/reviewFixture";
import {
  INITIAL_MATCH,
  hydrateMatch,
  matchResults,
  matchStarted,
  phaseChanged,
  revealPlayed,
  voteProgress,
  type MatchState,
} from "./matchState";

const THEME: Theme = {
  title: "Lo-fi",
  bpm: 85,
  constraints: [{ kind: "maxTracks", value: 4 }],
};
const RESULTS: MatchResultsPayload = {
  scores: {
    A: {
      groove: 20,
      density: 15,
      syncopation: 10,
      variety: 15,
      theme: 20,
      algorithm: 80,
      vote: 25,
      final: 58,
    },
    B: {
      groove: 18,
      density: 18,
      syncopation: 12,
      variety: 16,
      theme: 10,
      algorithm: 74,
      vote: 75,
      final: 74.4,
    },
  },
  winner: "B",
  judgeComment: "B swung harder.",
  reviews: { A: reviewOf("Side A review."), B: reviewOf("Side B review.") },
};
const revealA = { side: "A" as const, grid: createEmptyGrid(), bpm: 85, startAt: 9_000, loops: 2 };

/** A match in Results with everything filled in. */
const finished: MatchState = {
  phase: "results",
  phaseEndsAt: null,
  theme: THEME,
  constraints: THEME.constraints,
  buildEndsAt: 5_000,
  votes: { A: 1, B: 3 },
  myVote: "B",
  reveals: { A: revealA },
  results: RESULTS,
};

describe("match rules (#41)", () => {
  it("starts in the lobby with nothing drawn", () => {
    expect(INITIAL_MATCH).toEqual({
      phase: "lobby",
      phaseEndsAt: null,
      theme: null,
      constraints: null,
      buildEndsAt: null,
      votes: { A: 0, B: 0 },
      myVote: null,
      reveals: {},
      results: null,
    });
  });

  it("match-started sets the theme, constraints and build end, and drops the last match", () => {
    const next = matchStarted(finished, {
      theme: THEME,
      constraints: THEME.constraints,
      buildEndsAt: 190_000,
    });
    expect(next).toMatchObject({
      theme: THEME,
      constraints: THEME.constraints,
      buildEndsAt: 190_000,
      myVote: null,
      reveals: {},
      results: null,
    });
    // Spectators get no constraints.
    expect(matchStarted(INITIAL_MATCH, { theme: THEME, buildEndsAt: 1 }).constraints).toBeNull();
  });

  it("phase-changed sets the phase and its deadline", () => {
    const next = phaseChanged(INITIAL_MATCH, { phase: "themeDraw", endsAt: 5_000 });
    expect(next).toMatchObject({ phase: "themeDraw", phaseEndsAt: 5_000 });
  });

  it("entering the lobby clears the whole match", () => {
    expect(phaseChanged(finished, { phase: "lobby", endsAt: null })).toEqual(INITIAL_MATCH);
  });

  it("entering the reveal clears old reveals; entering voting resets votes and myVote", () => {
    const building = { ...finished, phase: "build" as const };
    expect(phaseChanged(building, { phase: "reveal", endsAt: null }).reveals).toEqual({});
    const voting = phaseChanged(finished, { phase: "voting", endsAt: 40_000 });
    expect(voting).toMatchObject({ votes: { A: 0, B: 0 }, myVote: null, reveals: { A: revealA } });
  });

  it("reveal-play keeps each payload by side, even out of phase, without throwing", () => {
    const withA = revealPlayed(INITIAL_MATCH, revealA);
    expect(withA.reveals.A).toBe(revealA);
    const revealB = { ...revealA, side: "B" as const, startAt: 14_000 };
    expect(revealPlayed(withA, revealB).reveals).toEqual({ A: revealA, B: revealB });
  });

  it("vote-progress replaces the totals; match-results is kept as sent", () => {
    expect(voteProgress(INITIAL_MATCH, { A: 2, B: 5 }).votes).toEqual({ A: 2, B: 5 });
    expect(matchResults(INITIAL_MATCH, RESULTS).results).toBe(RESULTS);
  });

  describe("hydrate from room-state", () => {
    it("resets to the initial state when the room has no match", () => {
      expect(hydrateMatch(finished, undefined)).toBe(INITIAL_MATCH);
    });

    it("keeps reveals, results, constraints and myVote when the phase is unchanged", () => {
      const next = hydrateMatch(finished, {
        phase: "results",
        phaseEndsAt: null,
        theme: THEME,
        votes: { A: 1, B: 3 },
      });
      expect(next).toEqual(finished);
    });

    it("a lobby snapshot after choose-side keeps the lobby as it was", () => {
      const next = hydrateMatch(INITIAL_MATCH, {
        phase: "lobby",
        phaseEndsAt: null,
        votes: { A: 0, B: 0 },
      });
      expect(next).toEqual(INITIAL_MATCH);
    });

    it("lands a late joiner on the server's phase, deadline, theme and votes", () => {
      const build = hydrateMatch(INITIAL_MATCH, {
        phase: "build",
        phaseEndsAt: 190_000,
        theme: THEME,
        votes: { A: 0, B: 0 },
      });
      expect(build).toMatchObject({
        phase: "build",
        phaseEndsAt: 190_000,
        buildEndsAt: 190_000,
        theme: THEME,
        constraints: null,
      });
      const voting = hydrateMatch(INITIAL_MATCH, {
        phase: "voting",
        phaseEndsAt: 40_000,
        theme: THEME,
        votes: { A: 2, B: 1 },
      });
      expect(voting).toMatchObject({ phase: "voting", votes: { A: 2, B: 1 }, buildEndsAt: null });
    });

    it("a rematch snapshot in another phase drops the old match's data", () => {
      const next = hydrateMatch(finished, { phase: "lobby", phaseEndsAt: null });
      expect(next).toEqual(INITIAL_MATCH);
    });
  });
});
