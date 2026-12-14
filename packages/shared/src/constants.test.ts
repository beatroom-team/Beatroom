import { describe, expect, it } from "vitest";
import {
  BPM_MAX,
  BPM_MIN,
  DEFAULT_BPM,
  MAX_PLAYERS,
  PHASE_DURATIONS_MS,
  STEPS,
  TRACK_IDS,
} from "./constants.js";

describe("constants", () => {
  it("uses a 16-step grid and valid BPM bounds", () => {
    expect(STEPS).toBe(16);
    expect(BPM_MIN).toBe(60);
    expect(BPM_MAX).toBe(180);
    expect(DEFAULT_BPM).toBeGreaterThanOrEqual(BPM_MIN);
    expect(DEFAULT_BPM).toBeLessThanOrEqual(BPM_MAX);
  });

  it("defines the six built-in tracks in plan §9.1 order", () => {
    expect(TRACK_IDS).toEqual(["kick", "snare", "hat", "clap", "bass", "synth"]);
  });

  it("sets player slot limits per mode per plan §2", () => {
    expect(MAX_PLAYERS).toEqual({ jam: 2, duel: 2, team: 4, chaos: 4 });
  });

  it("sets match phase durations per plan §6.4", () => {
    expect(PHASE_DURATIONS_MS).toEqual({
      themeDraw: 5_000,
      build: 180_000,
      voting: 30_000,
    });
  });
});
