import { RATING_START } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { expectedScore, rateMatch } from "./ratings.js";

const flat = () => RATING_START;
const table = (ratings: Record<string, number>) => (id: string) => ratings[id] ?? RATING_START;

describe("expectedScore", () => {
  it("is 0.5 for equal ratings and symmetric", () => {
    expect(expectedScore(1000, 1000)).toBe(0.5);
    expect(expectedScore(1200, 1000) + expectedScore(1000, 1200)).toBeCloseTo(1);
    expect(expectedScore(1400, 1000)).toBeCloseTo(0.909, 3);
  });
});

describe("rateMatch", () => {
  it("gives ±16 between equal new players", () => {
    expect(rateMatch({ accountIds: { A: ["a"], B: ["b"] }, winner: "A" }, flat)).toEqual({
      A: 16,
      B: -16,
    });
    expect(rateMatch({ accountIds: { A: ["a"], B: ["b"] }, winner: "B" }, flat)).toEqual({
      A: -16,
      B: 16,
    });
  });

  it("gives little for beating a weaker side and a lot for an upset", () => {
    const ratings = table({ strong: 1400, weak: 1000 });
    const expected = rateMatch(
      { accountIds: { A: ["strong"], B: ["weak"] }, winner: "A" },
      ratings,
    );
    const upset = rateMatch({ accountIds: { A: ["strong"], B: ["weak"] }, winner: "B" }, ratings);
    expect(expected).toEqual({ A: 3, B: -3 });
    expect(upset).toEqual({ A: -29, B: 29 });
  });

  it("uses each side's average in Tag Team", () => {
    const ratings = table({ a1: 1200, a2: 800, b1: 1000, b2: 1000 });
    expect(
      rateMatch({ accountIds: { A: ["a1", "a2"], B: ["b1", "b2"] }, winner: "A" }, ratings),
    ).toEqual({ A: 16, B: -16 });
  });

  it("rates the accounts of a Tag Team side that also has a guest", () => {
    expect(rateMatch({ accountIds: { A: ["a1"], B: ["b1", "b2"] }, winner: "B" }, flat)).toEqual({
      A: -16,
      B: 16,
    });
  });

  it("does not rate a match against a side with no account", () => {
    expect(rateMatch({ accountIds: { A: ["a"], B: [] }, winner: "A" }, flat)).toBeNull();
    expect(rateMatch({ accountIds: { A: [], B: [] }, winner: "A" }, flat)).toBeNull();
  });

  it("does not rate an account playing on both sides", () => {
    expect(rateMatch({ accountIds: { A: ["a"], B: ["a", "b"] }, winner: "A" }, flat)).toBeNull();
  });

  it("never returns −0", () => {
    const change = rateMatch(
      { accountIds: { A: ["a"], B: ["b"] }, winner: "A" },
      table({ a: 3000 }),
    );
    expect(Object.is(change?.A, -0) || Object.is(change?.B, -0)).toBe(false);
  });
});
