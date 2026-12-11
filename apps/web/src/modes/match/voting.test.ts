import { describe, expect, it } from "vitest";
import { voteShares, votesLabel, votingClosed } from "./voting";

describe("voting helpers", () => {
  it("splits votes into whole percentages that add up to 100", () => {
    expect(voteShares({ A: 0, B: 0 })).toEqual({ total: 0, A: 0, B: 0 });
    expect(voteShares({ A: 3, B: 1 })).toEqual({ total: 4, A: 75, B: 25 });
    expect(voteShares({ A: 1, B: 2 })).toEqual({ total: 3, A: 33, B: 67 });
    expect(voteShares({ A: 2, B: 0 })).toEqual({ total: 2, A: 100, B: 0 });
  });

  it("labels the vote count", () => {
    expect(votesLabel(0)).toBe("No votes yet");
    expect(votesLabel(1)).toBe("1 vote");
    expect(votesLabel(12)).toBe("12 votes");
  });

  it("closes at time up or once every spectator voted", () => {
    expect(votingClosed({ A: 1, B: 1 }, 3, false)).toBe(false);
    expect(votingClosed({ A: 2, B: 1 }, 3, false)).toBe(true);
    expect(votingClosed({ A: 0, B: 0 }, 0, false)).toBe(false);
    expect(votingClosed({ A: 0, B: 0 }, 3, true)).toBe(true);
  });
});
