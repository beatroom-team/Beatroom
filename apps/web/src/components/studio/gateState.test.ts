import { describe, expect, it } from "vitest";
import {
  errorMessage,
  gateReducer,
  initialGateState,
  type GateEvent,
  type GateState,
} from "./gateState";

function run(events: GateEvent[], from: GateState = initialGateState): GateState {
  return events.reduce(gateReducer, from);
}

describe("gateReducer", () => {
  it("goes idle → unlocking → loading → ready", () => {
    expect(run([{ type: "enter" }])).toEqual({ status: "unlocking" });
    expect(run([{ type: "enter" }, { type: "unlocked" }])).toEqual({
      status: "loading",
      progress: 0,
    });
    expect(run([{ type: "enter" }, { type: "unlocked" }, { type: "loaded" }])).toEqual({
      status: "ready",
    });
  });

  it("tracks progress, clamped and never backwards", () => {
    const loading = run([{ type: "enter" }, { type: "unlocked" }]);
    expect(gateReducer(loading, { type: "progress", fraction: 0.4 })).toEqual({
      status: "loading",
      progress: 0.4,
    });
    expect(
      run(
        [
          { type: "progress", fraction: 0.6 },
          { type: "progress", fraction: 0.3 },
        ],
        loading,
      ),
    ).toEqual({ status: "loading", progress: 0.6 });
    expect(gateReducer(loading, { type: "progress", fraction: 7 })).toEqual({
      status: "loading",
      progress: 1,
    });
  });

  it("ignores a second enter while starting (double click)", () => {
    const unlocking = run([{ type: "enter" }]);
    expect(gateReducer(unlocking, { type: "enter" })).toBe(unlocking);
  });

  it("fails from unlocking or loading, and retries from error", () => {
    const failed = run([{ type: "enter" }, { type: "failed", message: "blocked" }]);
    expect(failed).toEqual({ status: "error", message: "blocked" });
    expect(gateReducer(failed, { type: "enter" })).toEqual({ status: "unlocking" });

    const failedLoading = run([
      { type: "enter" },
      { type: "unlocked" },
      { type: "failed", message: "404" },
    ]);
    expect(failedLoading).toEqual({ status: "error", message: "404" });
  });

  it("ignores events that don't fit the state", () => {
    expect(gateReducer(initialGateState, { type: "loaded" })).toBe(initialGateState);
    expect(gateReducer(initialGateState, { type: "unlocked" })).toBe(initialGateState);
    const ready: GateState = { status: "ready" };
    expect(gateReducer(ready, { type: "failed", message: "late" })).toBe(ready);
  });
});

describe("errorMessage", () => {
  it("uses the error's message, with a fallback", () => {
    expect(errorMessage(new Error("Samples failed"))).toBe("Samples failed");
    expect(errorMessage("nope")).toMatch(/starting the audio/);
    expect(errorMessage(new Error(""))).toMatch(/starting the audio/);
  });
});
