import { describe, expect, it } from "vitest";
import {
  audioTimeToServerMs,
  expectedStepServerMs,
  measureStep,
  readLatencies,
  withinTarget,
  type StartRecord,
} from "./syncStats";

// At 120 BPM a 16-step loop is 2 000 ms, a step 125 ms.
const START: StartRecord = {
  startAtMs: 50_000,
  offsetMs: 300,
  bpm: 120,
  plannedToneSec: 10.2,
  plannedServerMs: 50_000,
  lateJoin: false,
  positionSec: 0,
};

describe("audioTimeToServerMs", () => {
  it("converts an audio time to server ms with the offset", () => {
    // Local now 1 000 ms, Tone now 10 s: Tone 10.25 s is local 1 250 ms, server +300.
    expect(audioTimeToServerMs(10.25, 10, 1_000, 300)).toBeCloseTo(1_550);
    expect(audioTimeToServerMs(10.25, 10, 1_000, -400)).toBeCloseTo(850);
  });
});

describe("expectedStepServerMs", () => {
  it("puts step 0 of a normal start on startAt", () => {
    expect(expectedStepServerMs(50_000, 120, 0, 50_004)).toBe(50_000);
    expect(expectedStepServerMs(50_000, 120, 0, 49_990)).toBe(50_000);
  });

  it("finds the grid line of a late join's step in the right loop", () => {
    // Joined 5.1 s in: the first step played is step 9 of the second 4 s loop.
    expect(expectedStepServerMs(50_000, 120, 9, 55_126)).toBe(55_125);
    expect(expectedStepServerMs(50_000, 90, 4, 50_000 + 5_333 + 666)).toBeCloseTo(56_000);
  });
});

describe("measureStep", () => {
  it("gives a signed error: positive when late, negative when early", () => {
    expect(measureStep(START, 0, 50_007.5)).toEqual({
      step: 0,
      actualServerMs: 50_007.5,
      expectedServerMs: 50_000,
      errorMs: 7.5,
    });
    expect(measureStep(START, 9, 55_122)?.errorMs).toBeCloseTo(-3);
  });

  it("is null when the times are not finite", () => {
    expect(measureStep({ ...START, startAtMs: Number.NaN }, 0, 1)).toBeNull();
    expect(measureStep(START, 0, Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("withinTarget", () => {
  it("passes under 20 ms either way", () => {
    expect(withinTarget(19.9)).toBe(true);
    expect(withinTarget(-19.9)).toBe(true);
    expect(withinTarget(20)).toBe(false);
    expect(withinTarget(-25)).toBe(false);
  });
});

describe("readLatencies", () => {
  it("reads baseLatency and outputLatency when present", () => {
    expect(readLatencies({ baseLatency: 0.005, outputLatency: 0.02 })).toEqual({
      baseLatencySec: 0.005,
      outputLatencySec: 0.02,
    });
  });

  it("reports missing or invalid fields as unavailable", () => {
    expect(readLatencies({ baseLatency: 0.01 })).toEqual({
      baseLatencySec: 0.01,
      outputLatencySec: null,
    });
    expect(readLatencies({ baseLatency: "x", outputLatency: Number.NaN })).toEqual({
      baseLatencySec: null,
      outputLatencySec: null,
    });
    expect(readLatencies(undefined)).toEqual({ baseLatencySec: null, outputLatencySec: null });
  });
});
