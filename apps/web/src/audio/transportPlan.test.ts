import { describe, expect, it } from "vitest";
import { planTransport, type TransportView } from "./transportPlan";

const stopped = (bpm = 120): TransportView => ({
  bpm,
  transport: { playing: false, startAt: null },
});
const playing = (startAt: number, bpm = 120): TransportView => ({
  bpm,
  transport: { playing: true, startAt },
});

describe("planTransport", () => {
  it("starts on stopped → playing", () => {
    expect(planTransport(stopped(), playing(5_300, 110), 5_000)).toEqual({
      kind: "start",
      startAt: 5_300,
      bpm: 110,
    });
  });

  it("stops on playing → stopped", () => {
    expect(planTransport(playing(1_000), stopped(90), 5_000)).toEqual({ kind: "stop", bpm: 90 });
  });

  it("schedules a BPM change at the future bar instead of restarting", () => {
    expect(planTransport(playing(1_000), playing(7_000, 90), 5_000)).toEqual({
      kind: "scheduleBpm",
      bpm: 90,
      atServerMs: 7_000,
    });
  });

  it("restarts at the right position if that bar has already passed", () => {
    expect(planTransport(playing(1_000), playing(7_000, 90), 7_000)).toEqual({
      kind: "start",
      startAt: 7_000,
      bpm: 90,
    });
  });

  it("restarts for a new run at the same tempo", () => {
    expect(planTransport(playing(1_000), playing(9_000), 5_000)).toMatchObject({ kind: "start" });
  });

  it("only sets the BPM while stopped or before the shared start", () => {
    expect(planTransport(stopped(), stopped(140), 5_000)).toEqual({ kind: "setBpm", bpm: 140 });
    expect(planTransport(playing(6_000), playing(6_000, 140), 5_000)).toEqual({
      kind: "setBpm",
      bpm: 140,
    });
  });

  it("does nothing for a repeated transport-started or an unchanged room", () => {
    expect(planTransport(playing(6_000), playing(6_000), 5_000)).toEqual({ kind: "none" });
    expect(planTransport(stopped(), stopped(), 5_000)).toEqual({ kind: "none" });
  });
});
