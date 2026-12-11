import { describe, expect, it } from "vitest";
import { CRITERIA, formatPoints, leader, type Score } from "./scoreDisplay";

const score = (overrides: Partial<Score> = {}): Score => ({
  groove: 20,
  density: 15,
  syncopation: 10,
  variety: 15,
  theme: 20,
  algorithm: 80,
  vote: 50,
  final: 68,
  ...overrides,
});

describe("results helpers", () => {
  it("lists the plan §7 criteria adding up to 100 points", () => {
    expect(CRITERIA.map((c) => c.key)).toEqual([
      "groove",
      "density",
      "syncopation",
      "variety",
      "theme",
    ]);
    expect(CRITERIA.reduce((sum, c) => sum + c.max, 0)).toBe(100);
  });

  it("shows whole points", () => {
    expect(formatPoints(70.2)).toBe("70");
    expect(formatPoints(66.5)).toBe("67");
    expect(formatPoints(0)).toBe("0");
  });

  it("says who led each line, or nobody on a tie", () => {
    const scores = { A: score({ groove: 22 }), B: score({ groove: 18, vote: 60 }) };
    expect(leader(scores, "groove")).toBe("A");
    expect(leader(scores, "vote")).toBe("B");
    expect(leader(scores, "theme")).toBeNull();
  });
});
