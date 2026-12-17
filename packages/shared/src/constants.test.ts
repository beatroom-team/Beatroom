import { describe, expect, it } from "vitest";
import {
  BPM_MAX,
  BPM_MIN,
  DEFAULT_BPM,
  DEFAULT_EFFECTS,
  DEFAULT_VOLUME,
  FILTER_MAX_HZ,
  FILTER_MIN_HZ,
  KEYS_MAX_NOTES_PER_STEP,
  KEYS_TRACK_ID,
  MAX_PLAYERS,
  MIX_TRACK_IDS,
  PHASE_DURATIONS_MS,
  STEPS,
  STEPS_PER_BAR,
  TRACK_IDS,
  VOLUME_MAX,
  VOLUME_MIN,
  WET_MAX,
  WET_MIN,
} from "./constants.js";

describe("constants", () => {
  it("uses a 32-step (two-bar) grid and valid BPM bounds", () => {
    expect(STEPS).toBe(32);
    expect(STEPS_PER_BAR).toBe(16);
    expect(BPM_MIN).toBe(60);
    expect(BPM_MAX).toBe(180);
    expect(DEFAULT_BPM).toBeGreaterThanOrEqual(BPM_MIN);
    expect(DEFAULT_BPM).toBeLessThanOrEqual(BPM_MAX);
  });

  it("sets the track mix ranges per plan §9.1, with defaults inside them", () => {
    expect([VOLUME_MIN, VOLUME_MAX]).toEqual([-40, 6]);
    expect([FILTER_MIN_HZ, FILTER_MAX_HZ]).toEqual([80, 18_000]);
    expect([WET_MIN, WET_MAX]).toEqual([0, 1]);
    expect(DEFAULT_VOLUME).toBeGreaterThanOrEqual(VOLUME_MIN);
    expect(DEFAULT_VOLUME).toBeLessThanOrEqual(VOLUME_MAX);
    expect(DEFAULT_EFFECTS.filterFreq).toBeGreaterThanOrEqual(FILTER_MIN_HZ);
    expect(DEFAULT_EFFECTS.filterFreq).toBeLessThanOrEqual(FILTER_MAX_HZ);
    for (const wet of [DEFAULT_EFFECTS.reverbWet, DEFAULT_EFFECTS.delayWet]) {
      expect(wet).toBeGreaterThanOrEqual(WET_MIN);
      expect(wet).toBeLessThanOrEqual(WET_MAX);
    }
  });

  it("defines the six built-in tracks in plan §9.1 order", () => {
    expect(TRACK_IDS).toEqual(["kick", "snare", "hat", "clap", "bass", "synth"]);
  });

  it("adds keys after the drum tracks for mixing, ownership and freezes (plan §9.1)", () => {
    expect(MIX_TRACK_IDS).toEqual([...TRACK_IDS, KEYS_TRACK_ID]);
    expect(KEYS_TRACK_ID).toBe("keys");
    expect(KEYS_MAX_NOTES_PER_STEP).toBe(3);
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
