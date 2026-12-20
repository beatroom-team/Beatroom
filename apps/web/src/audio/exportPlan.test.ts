import { BPM_MAX, BPM_MIN, createEmptyGrid, loopDurationSec } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { EXPORT_SAMPLE_RATE, EXPORT_TAIL_SEC, planExport } from "./exportPlan";

const grid = createEmptyGrid();

describe("planExport", () => {
  it("plays 4 loops (16 s) at 120 BPM, then the tail", () => {
    const plan = planExport({ bpm: 120, grid });
    expect(plan).toMatchObject({ bpm: 120, loops: 4, loopsSec: 16 });
    expect(plan.durationSec).toBeCloseTo(16 + EXPORT_TAIL_SEC, 6);
  });

  it("plays 2 loops at 60 BPM", () => {
    expect(planExport({ bpm: 60, grid })).toMatchObject({ loops: 2, loopsSec: 16 });
  });

  it("plays whole loops lasting at least 15 s at 180 BPM", () => {
    const plan = planExport({ bpm: 180, grid });
    expect(Number.isInteger(plan.loops)).toBe(true);
    expect(plan.loopsSec).toBeGreaterThanOrEqual(15);
    expect(plan.loopsSec - loopDurationSec(180)).toBeLessThan(15);
  });

  it("keeps an explicit loop count and falls back for an invalid one", () => {
    expect(planExport({ bpm: 120, grid, loops: 1 }).loops).toBe(1);
    for (const loops of [0, -2, 1.5, Number.NaN]) {
      expect(planExport({ bpm: 120, grid, loops }).loops).toBe(4);
    }
  });

  it("clamps the tempo to the Transport's range and refuses NaN", () => {
    expect(planExport({ bpm: 500, grid }).bpm).toBe(BPM_MAX);
    expect(planExport({ bpm: 1, grid }).bpm).toBe(BPM_MIN);
    expect(() => planExport({ bpm: Number.NaN, grid })).toThrow("tempo is not a number");
  });

  it("renders a whole number of samples", () => {
    for (const bpm of [60, 97, 120, 133, 180]) {
      const plan = planExport({ bpm, grid });
      expect(Number.isInteger(plan.lengthSamples)).toBe(true);
      expect(plan.durationSec * EXPORT_SAMPLE_RATE).toBe(plan.lengthSamples);
      expect(plan.durationSec).toBeGreaterThanOrEqual(plan.loopsSec + EXPORT_TAIL_SEC);
    }
  });
});
