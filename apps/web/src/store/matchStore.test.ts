import { describe, expect, it } from "vitest";
import { INITIAL_MATCH } from "./matchState";
import { createMatchStore, type MatchIntent } from "./matchStore";

function setup() {
  const sent: MatchIntent[] = [];
  const store = createMatchStore({ send: (intent) => sent.push(intent) });
  return { store, sent };
}

describe("matchStore (#41)", () => {
  it("sends choose-side, set-ready and rematch without changing the match", () => {
    const { store, sent } = setup();
    store.getState().chooseSide("B");
    store.getState().setReady(true);
    store.getState().rematch();
    expect(sent).toEqual([
      { kind: "chooseSide", side: "B" },
      { kind: "setReady", ready: true },
      { kind: "rematch" },
    ]);
    const { phase, votes, results, theme } = store.getState();
    expect({ phase, votes, results, theme }).toEqual({
      phase: INITIAL_MATCH.phase,
      votes: INITIAL_MATCH.votes,
      results: null,
      theme: null,
    });
  });

  it("sends one cast-vote and remembers it, but the tally waits for vote-progress", () => {
    const { store, sent } = setup();
    store.getState().receivePhaseChanged({ phase: "voting", endsAt: 30_000 });
    store.getState().castVote("A");
    store.getState().castVote("B");
    expect(sent).toEqual([{ kind: "castVote", side: "A" }]);
    expect(store.getState().myVote).toBe("A");
    expect(store.getState().votes).toEqual({ A: 0, B: 0 });

    store.getState().receiveVoteProgress({ A: 1, B: 0 });
    expect(store.getState().votes).toEqual({ A: 1, B: 0 });
  });

  it("applies the server's events and resets", () => {
    const { store } = setup();
    store.getState().receivePhaseChanged({ phase: "themeDraw", endsAt: 5_000 });
    store.getState().hydrate({ phase: "build", phaseEndsAt: 185_000 });
    expect(store.getState()).toMatchObject({ phase: "build", buildEndsAt: 185_000 });
    store.getState().reset();
    expect(store.getState()).toMatchObject(INITIAL_MATCH);
  });

  it("sends through the sender the socket client registers", () => {
    const { store, sent } = setup();
    const later: MatchIntent[] = [];
    store.getState().setSender((intent) => later.push(intent));
    store.getState().rematch();
    expect(sent).toEqual([]);
    expect(later).toEqual([{ kind: "rematch" }]);
  });
});
