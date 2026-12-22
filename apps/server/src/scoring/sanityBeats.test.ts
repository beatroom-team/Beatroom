import { isScalePitch, STEPS } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { evaluateSanityBeats, formatBeatPattern, SANITY_BEATS } from "./sanityBeats.js";

describe("scoring sanity beat set (#63)", () => {
  it("evaluates all 10 varied beats deterministically against the theme pool", () => {
    const first = evaluateSanityBeats();
    const second = evaluateSanityBeats();

    expect(first).toHaveLength(10);
    expect(first.map((r) => r.score)).toEqual(second.map((r) => r.score));

    // Ranks are 1..10 without gaps
    expect(first.map((r) => r.algoRank).sort((a, b) => a - b)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
  });

  it("matches classmate ranking order on beats 1–5 and penalizes robotic, spam and broken beats", () => {
    const results = evaluateSanityBeats();
    const byId = new Map(results.map((r) => [r.spec.id, r]));

    const house = byId.get(1)!;
    const boomBap = byId.get(2)!;
    const lofi = byId.get(3)!;
    const reggaeton = byId.get(4)!;
    const trap = byId.get(5)!;
    const robot = byId.get(7)!;
    const offTheme = byId.get(8)!;
    const spam = byId.get(9)!;
    const broken = byId.get(10)!;

    // Exact 5-for-5 match with classmate ratings: #3 (72.5) > #1 (47.5) > #2 (30) > #4 (20) > #5 (disliked)
    expect(lofi.score.algorithm).toBeGreaterThan(house.score.algorithm);
    expect(house.score.algorithm).toBeGreaterThan(boomBap.score.algorithm);
    expect(boomBap.score.algorithm).toBeGreaterThan(reggaeton.score.algorithm);
    expect(reggaeton.score.algorithm).toBeGreaterThan(trap.score.algorithm);

    // Listenable beat (#8) and even disliked genre beat (#5) beat copy-paste robot (#7)
    expect(offTheme.score.algorithm).toBeGreaterThan(robot.score.algorithm);
    expect(trap.score.algorithm).toBeGreaterThan(robot.score.algorithm);
    expect(robot.score.algorithm).toBeLessThan(60);

    // Wall-of-noise spam (#9) and broken sparse (#10) both fall to the bottom (<= 25)
    expect(spam.score.algorithm).toBeLessThanOrEqual(25);
    expect(broken.score.algorithm).toBeLessThanOrEqual(25);
  });

  it("uses valid 32-step indices and KEYS_SCALE pitches and formats readable grids", () => {
    for (const beat of SANITY_BEATS) {
      for (const steps of Object.values(beat.tracks)) {
        for (const step of steps ?? []) {
          expect(step).toBeGreaterThanOrEqual(0);
          expect(step).toBeLessThan(STEPS);
        }
      }
      for (const note of beat.keys ?? []) {
        expect(note.step).toBeGreaterThanOrEqual(0);
        expect(note.step).toBeLessThan(STEPS);
        expect(isScalePitch(note.pitch)).toBe(true);
      }
      const formatted = formatBeatPattern(beat);
      expect(formatted).toContain(beat.name);
      expect(formatted).toContain(`${beat.bpm} BPM`);
    }
  });
});
