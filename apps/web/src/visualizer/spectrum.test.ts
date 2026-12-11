import { describe, expect, it } from "vitest";
import {
  MAX_DB,
  MIN_DB,
  barRects,
  binsToBars,
  canvasPixels,
  createFakeSpectrum,
  normalizeDb,
  smoothBars,
} from "./spectrum";

describe("normalizeDb", () => {
  it("maps the range to 0..1 and clamps", () => {
    expect(normalizeDb(MIN_DB)).toBe(0);
    expect(normalizeDb(MAX_DB)).toBe(1);
    expect(normalizeDb((MIN_DB + MAX_DB) / 2)).toBeCloseTo(0.5);
    expect(normalizeDb(-200)).toBe(0);
    expect(normalizeDb(0)).toBe(1);
  });

  it("treats silence and NaN as 0", () => {
    expect(normalizeDb(-Infinity)).toBe(0);
    expect(normalizeDb(Number.NaN)).toBe(0);
  });
});

describe("binsToBars", () => {
  it("groups bins on a log scale, taking each bar's peak", () => {
    const values = new Float32Array(64).fill(-Infinity);
    values[1] = MAX_DB; // lowest bar
    values[60] = (MIN_DB + MAX_DB) / 2; // highest bar
    const bars = binsToBars(values, 8);
    expect(bars).toHaveLength(8);
    expect(bars[0]).toBe(1);
    expect(bars[7]).toBeCloseTo(0.5);
    expect(Array.from(bars.slice(1, 7))).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it("covers every bin from 1 up exactly once", () => {
    // Each bin set loud in turn must light exactly one bar.
    for (let bin = 1; bin < 32; bin++) {
      const values = new Float32Array(32).fill(-Infinity);
      values[bin] = MAX_DB;
      expect(Array.from(binsToBars(values, 6)).filter((v) => v > 0)).toHaveLength(1);
    }
  });

  it("reuses the output array and handles empty input", () => {
    const out = new Float32Array(4).fill(9);
    expect(binsToBars(new Float32Array(0), 4, out)).toBe(out);
    expect(Array.from(out)).toEqual([0, 0, 0, 0]);
  });
});

describe("smoothBars", () => {
  it("rises fast and falls slowly", () => {
    const current = new Float32Array([0, 1]);
    smoothBars(current, new Float32Array([1, 0]), 0.5, 0.1);
    expect(current[0]).toBeCloseTo(0.5);
    expect(current[1]).toBeCloseTo(0.9);
  });
});

describe("canvasPixels", () => {
  it("scales by DPR, capped, and never below 1x", () => {
    expect(canvasPixels(300, 60, 2)).toEqual({ width: 600, height: 120, scale: 2 });
    expect(canvasPixels(300, 60, 3)).toEqual({ width: 600, height: 120, scale: 2 });
    expect(canvasPixels(300, 60, 0.5)).toEqual({ width: 300, height: 60, scale: 1 });
    expect(canvasPixels(0, 0, 1)).toEqual({ width: 1, height: 1, scale: 1 });
  });
});

describe("barRects", () => {
  it("lays bars out bottom-aligned with gaps", () => {
    const rects = barRects(new Float32Array([1, 0.5, 0]), 100, 50, 5, 2);
    expect(rects.map((r) => r.x)).toEqual([0, 35, 70]);
    expect(rects[0]).toMatchObject({ w: 30, y: 0, h: 50 });
    expect(rects[1]).toMatchObject({ y: 25, h: 25 });
    expect(rects[2]).toMatchObject({ y: 48, h: 2 });
    expect(barRects(new Float32Array(0), 100, 50, 5)).toEqual([]);
  });
});

describe("createFakeSpectrum", () => {
  it("is silent while stopped", () => {
    const source = createFakeSpectrum({ size: 8, transport: () => ({ bpm: 120, startAt: null }) });
    expect(Array.from(source.getValue()).every((v) => v === -Infinity)).toBe(true);
  });

  it("pulses the low end on the beat", () => {
    let t = 0;
    const source = createFakeSpectrum({
      size: 32,
      transport: () => ({ bpm: 120, startAt: 0 }),
      now: () => t,
    });
    const lowAt = (ms: number) => {
      t = ms;
      return source.getValue()[0]!;
    };
    const onBeat = lowAt(500);
    const offBeat = lowAt(900);
    expect(onBeat).toBeGreaterThan(offBeat);
    expect(onBeat).toBeLessThanOrEqual(MAX_DB);
    expect(offBeat).toBeGreaterThanOrEqual(MIN_DB);
  });
});
