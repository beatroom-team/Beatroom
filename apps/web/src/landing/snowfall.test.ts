import { describe, expect, it } from "vitest";
import { MAX_STEP_MS, flakeCount, isSnowSeason, makeFlakes, stepFlakes } from "./snowfall";

/** A fixed sequence, so every run makes the same snow. */
function seq(...values: number[]) {
  let i = 0;
  return () => values[i++ % values.length]!;
}

describe("snow", () => {
  it("falls in December and January only", () => {
    expect(isSnowSeason(new Date(2026, 11, 16))).toBe(true);
    expect(isSnowSeason(new Date(2027, 0, 31))).toBe(true);
    expect(isSnowSeason(new Date(2027, 1, 1))).toBe(false);
    expect(isSnowSeason(new Date(2026, 10, 30))).toBe(false);
    expect(isSnowSeason(new Date(2026, 6, 4))).toBe(false);
  });

  it("scales the number of flakes with the screen, within limits", () => {
    expect(flakeCount(375, 812)).toBe(30);
    expect(flakeCount(1280, 800)).toBe(73);
    expect(flakeCount(3840, 2160)).toBe(160);
  });

  it("makes the same flakes from the same rng, closer ones bigger and faster", () => {
    const a = makeFlakes(2, 100, 100, seq(0.1, 0.5, 0.5, 0.2, 0.9, 0.5, 0.5, 0.2));
    const b = makeFlakes(2, 100, 100, seq(0.1, 0.5, 0.5, 0.2, 0.9, 0.5, 0.5, 0.2));
    expect(a).toEqual(b);
    const [far, near] = a as [(typeof a)[0], (typeof a)[0]];
    expect(near.r).toBeGreaterThan(far.r);
    expect(near.speed).toBeGreaterThan(far.speed);
    expect(near.alpha).toBeGreaterThan(far.alpha);
  });

  it("moves flakes down by their speed", () => {
    const [flake] = makeFlakes(1, 100, 100, seq(0.5));
    const y = flake!.y;
    stepFlakes([flake!], 40, 0, 100, 100, seq(0.5));
    expect(flake!.y).toBeCloseTo(y + flake!.speed * 0.04);
  });

  it("caps one step, so a tab coming back doesn't jump the snow", () => {
    const [flake] = makeFlakes(1, 100, 1000, seq(0.5));
    const y = flake!.y;
    stepFlakes([flake!], 10_000, 0, 100, 1000, seq(0.5));
    expect(flake!.y).toBeCloseTo(y + flake!.speed * (MAX_STEP_MS / 1000));
  });

  it("brings a flake that left the bottom back in at the top, somewhere new", () => {
    const [flake] = makeFlakes(1, 100, 100, seq(0.5));
    flake!.y = 100 + flake!.r + 1;
    stepFlakes([flake!], 16, 0, 100, 100, seq(0.25));
    expect(flake!.y).toBe(-flake!.r);
    expect(flake!.x).toBe(25);
  });

  it("wraps flakes that drift off one side onto the other", () => {
    const [flake] = makeFlakes(1, 100, 100, seq(0.5));
    flake!.x = -flake!.r - 5;
    stepFlakes([flake!], 0, 0, 100, 100, seq(0.5));
    expect(flake!.x).toBeGreaterThan(90);
  });
});
