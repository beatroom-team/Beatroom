import { describe, expect, it } from "vitest";
import { planRevealStart, revealDurationSec, revealStepAt, stepsBetween } from "./revealPlan";
import { LATE_JOIN_LEAD_SEC, MIN_START_LEAD_SEC } from "./sequencer";

const NOW = 10_000;
/** 120 BPM: a 2 s loop, 0.125 s steps. */
const base = { nowMs: NOW, offsetMs: 0, bpm: 120, loops: 2 };

describe("planRevealStart", () => {
  it("starts in the future at the shared moment, minus the clock offset", () => {
    expect(planRevealStart({ ...base, startAtMs: NOW + 300 })).toEqual({
      kind: "future",
      delaySec: 0.3,
    });
    // Server 250 ms ahead: the shared moment is 250 ms sooner on this clock.
    const ahead = planRevealStart({ ...base, offsetMs: 250, startAtMs: NOW + 300 });
    expect(ahead.kind).toBe("future");
    expect(ahead.kind === "future" && ahead.delaySec).toBeCloseTo(0.05);
    const behind = planRevealStart({ ...base, offsetMs: -250, startAtMs: NOW + 300 });
    expect(behind.kind === "future" && behind.delaySec).toBeCloseTo(0.55);
  });

  it("joins late inside loop 1 when the start just passed", () => {
    const plan = planRevealStart({ ...base, startAtMs: NOW - 500 });
    expect(plan.kind).toBe("late");
    expect(plan.kind === "late" && plan.leadSec).toBe(LATE_JOIN_LEAD_SEC);
    expect(plan.kind === "late" && plan.positionSec).toBeCloseTo(0.5 + LATE_JOIN_LEAD_SEC);
  });

  it("joins late inside loop 2, past one loop", () => {
    const plan = planRevealStart({ ...base, startAtMs: NOW - 2_500 });
    expect(plan.kind === "late" && plan.positionSec).toBeCloseTo(2.5 + LATE_JOIN_LEAD_SEC);
  });

  it("treats a moment under the minimum lead as a late join, like startAt", () => {
    const plan = planRevealStart({ ...base, startAtMs: NOW + (MIN_START_LEAD_SEC * 1000) / 2 });
    expect(plan.kind).toBe("late");
  });

  it("is over exactly at the end and after it", () => {
    const total = revealDurationSec(120, 2) * 1000;
    expect(total).toBe(4_000);
    expect(planRevealStart({ ...base, startAtMs: NOW - total })).toEqual({ kind: "over" });
    expect(planRevealStart({ ...base, startAtMs: NOW - total - 1 })).toEqual({ kind: "over" });
    // Over by the time the late join would start.
    const atLead = NOW - total + LATE_JOIN_LEAD_SEC * 1000;
    expect(planRevealStart({ ...base, startAtMs: atLead })).toEqual({ kind: "over" });
  });

  it("starts just ahead for non-finite input, like startAt", () => {
    for (const startAtMs of [Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(planRevealStart({ ...base, startAtMs })).toEqual({
        kind: "future",
        delaySec: MIN_START_LEAD_SEC,
      });
    }
    expect(planRevealStart({ ...base, startAtMs: NOW, offsetMs: Number.NaN }).kind).toBe("future");
  });
});

describe("revealStepAt", () => {
  const step = 0.125;

  it("maps offsets to the 1-based loop and the step", () => {
    expect(revealStepAt(0, 120, 2)).toEqual({ loop: 1, step: 0 });
    expect(revealStepAt(15 * step, 120, 2)).toEqual({ loop: 1, step: 15 });
    expect(revealStepAt(16 * step, 120, 2)).toEqual({ loop: 2, step: 0 });
    expect(revealStepAt(31 * step, 120, 2)).toEqual({ loop: 2, step: 15 });
  });

  it("is null just outside the window, with half a step of float tolerance", () => {
    expect(revealStepAt(-step, 120, 2)).toBeNull();
    expect(revealStepAt(32 * step, 120, 2)).toBeNull();
    expect(revealStepAt(32 * step - 1e-9, 120, 2)).toBeNull(); // the next side's first step
    expect(revealStepAt(-1e-9, 120, 2)).toEqual({ loop: 1, step: 0 });
    expect(revealStepAt(16 * step, 120, 1)).toBeNull();
  });

  it("is null for non-finite input", () => {
    expect(revealStepAt(Number.NaN, 120, 2)).toBeNull();
    expect(revealStepAt(Number.POSITIVE_INFINITY, 120, 2)).toBeNull();
  });
});

describe("stepsBetween", () => {
  it("counts whole steps between two step boundaries", () => {
    expect(stepsBetween(10, 14, 120)).toBe(32);
    expect(stepsBetween(10, 10.125 + 1e-6, 120)).toBe(1);
  });

  it("is null when the second time is not on a step boundary", () => {
    expect(stepsBetween(10, 10.06, 120)).toBeNull();
    expect(stepsBetween(10, Number.NaN, 120)).toBeNull();
  });
});
