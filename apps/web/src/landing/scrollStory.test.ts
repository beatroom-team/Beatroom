import { describe, expect, it } from "vitest";
import {
  chapterAt,
  chapterPhase,
  ease,
  elementPhase,
  FLIGHT,
  flightAt,
  poseAt,
  scrollProgress,
  type Pose,
} from "./scrollStory";

const KEYS: Pose[] = [
  { at: 0, tilt: 0, turn: 0, scale: 1, x: 0, y: 0 },
  { at: 0.5, tilt: 1, turn: -1, scale: 2, x: 4, y: 2 },
  { at: 1, tilt: 0, turn: 1, scale: 1, x: 0, y: 0 },
];

describe("scrollProgress", () => {
  it("runs from 0 at the section's top to 1 at its bottom", () => {
    expect(scrollProgress(100, 4000, 800)).toBe(0);
    expect(scrollProgress(0, 4000, 800)).toBe(0);
    expect(scrollProgress(-1600, 4000, 800)).toBe(0.5);
    expect(scrollProgress(-3200, 4000, 800)).toBe(1);
    expect(scrollProgress(-9000, 4000, 800)).toBe(1);
  });

  it("is 0 when the section is no taller than the viewport", () => {
    expect(scrollProgress(-50, 800, 800)).toBe(0);
  });
});

describe("poseAt", () => {
  it("hits each keyframe exactly", () => {
    expect(poseAt(KEYS, 0)).toEqual({ tilt: 0, turn: 0, scale: 1, x: 0, y: 0 });
    expect(poseAt(KEYS, 0.5)).toEqual({ tilt: 1, turn: -1, scale: 2, x: 4, y: 2 });
    expect(poseAt(KEYS, 1)).toEqual({ tilt: 0, turn: 1, scale: 1, x: 0, y: 0 });
  });

  it("eases between keyframes and clamps outside the range", () => {
    expect(poseAt(KEYS, 0.25).scale).toBeCloseTo(1.5);
    expect(poseAt(KEYS, 0.1).scale).toBeCloseTo(1 + ease(0.2));
    expect(poseAt(KEYS, -1)).toEqual(poseAt(KEYS, 0));
    expect(poseAt(KEYS, 2)).toEqual(poseAt(KEYS, 1));
  });

  it("holds a single pose", () => {
    expect(poseAt([KEYS[1]!], 0.9)).toEqual({ tilt: 1, turn: -1, scale: 2, x: 4, y: 2 });
  });
});

describe("chapters", () => {
  it("splits the story into equal slices", () => {
    expect([0, 0.24, 0.25, 0.6, 0.99, 1].map((p) => chapterAt(p, 4))).toEqual([0, 0, 1, 2, 3, 3]);
  });

  it("shows the current chapter, with the others waiting or gone", () => {
    const at = (p: number) => [0, 1, 2, 3].map((i) => chapterPhase(p, i, 4));
    expect(at(0)).toEqual([0, -1, -1, -1]);
    expect(at(0.375)).toEqual([1, 0, -1, -1]);
    expect(at(1)).toEqual([1, 1, 1, 0]);
  });

  it("never has two chapters on screen at once", () => {
    for (let p = 0; p <= 1; p += 0.005) {
      const onScreen = [0, 1, 2, 3].filter((i) => Math.abs(chapterPhase(p, i, 4)) < 1);
      expect(onScreen.length).toBeLessThanOrEqual(1);
    }
  });

  it("lets a chapter leave before the next arrives", () => {
    expect(chapterPhase(0.2, 0, 4)).toBeCloseTo(0.2);
    expect(chapterPhase(0.2, 1, 4)).toBe(-1);
    expect(chapterPhase(0.3, 0, 4)).toBe(1);
    expect(chapterPhase(0.3, 1, 4)).toBeCloseTo(-0.2);
  });
});

describe("elementPhase", () => {
  it("brings elements in top first and takes them out in the same order", () => {
    const at = (phase: number) => [0, 1, 2].map((k) => elementPhase(phase, k, 3));
    expect(at(0)).toEqual([0, 0, 0]);
    expect(at(-1)).toEqual([-1, -1, -1]);
    expect(at(1)).toEqual([1, 1, 1]);
    const entering = at(-0.5);
    expect(entering[0]!).toBeGreaterThan(entering[2]!);
    const leaving = at(0.5);
    expect(leaving[0]!).toBeGreaterThan(leaving[2]!);
  });
});

describe("flightAt", () => {
  it("rests every key at the very start and end of the story", () => {
    for (const p of [0, 1]) {
      expect([0, 12, 23].map((k) => flightAt(p, k, 24))).toEqual([0, 0, 0]);
    }
  });

  it("keeps the keys flying from the first scroll to the end of the story", () => {
    // The first key leaves as soon as scrolling starts; the last lands as the story ends.
    expect(flightAt(0.02, 0, 24)).toBeGreaterThan(0);
    expect(flightAt(0.98, 23, 24)).toBeGreaterThan(0);
    // In between, every key is in the air.
    for (const p of [0.15, 0.3, 0.5, 0.7, 0.85]) {
      for (const k of [0, 12, 23]) expect(flightAt(p, k, 24)).toBeGreaterThan(0);
    }
  });

  it("takes a middle key all the way out at the window's centre", () => {
    expect(flightAt(FLIGHT.center, 0, 1)).toBe(1);
    expect(flightAt(FLIGHT.center, 12, 25)).toBeCloseTo(1);
  });

  it("sends the keys out left to right and brings them back in the same order", () => {
    const out = FLIGHT.center - FLIGHT.half / 2;
    expect(flightAt(out, 0, 24)).toBeGreaterThan(flightAt(out, 23, 24));
    const back = FLIGHT.center + FLIGHT.half / 2;
    expect(flightAt(back, 0, 24)).toBeLessThan(flightAt(back, 23, 24));
  });

  it("flies out and back symmetrically", () => {
    const d = FLIGHT.half / 2;
    expect(flightAt(FLIGHT.center - d, 0, 1)).toBeCloseTo(flightAt(FLIGHT.center + d, 0, 1));
  });
});
