import { BPM_MAX, BPM_MIN, STEPS, TRACK_IDS } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import {
  MIN_START_LEAD_SEC,
  STEP_INDICES,
  clampTransportBpm,
  midiToHz,
  pitchesToPlay,
  sampleUrls,
  startDelaySec,
  tracksToTrigger,
  type SequencerGrid,
} from "./sequencer";

function gridWith(patterns: Record<string, (string | null)[]>): SequencerGrid {
  return { tracks: Object.entries(patterns).map(([id, pattern]) => ({ id, pattern })) };
}

const empty = (): (string | null)[] => Array<string | null>(STEPS).fill(null);

describe("sampleUrls", () => {
  it("maps every track id to its public sample", () => {
    const urls = sampleUrls();
    expect([...urls.keys()]).toEqual([...TRACK_IDS]);
    expect(urls.get("kick")).toBe("/samples/kick.wav");
    expect(urls.get("synth")).toBe("/samples/synth.wav");
  });
});

describe("STEP_INDICES", () => {
  it("walks the 32 steps in order", () => {
    expect(STEPS).toBe(32);
    expect(STEP_INDICES).toEqual(Array.from({ length: 32 }, (_, i) => i));
  });
});

describe("tracksToTrigger", () => {
  it("returns nothing for an empty grid", () => {
    const grid = gridWith({ kick: empty(), snare: empty() });
    expect(tracksToTrigger(grid, 0)).toEqual([]);
  });

  it("returns the tracks whose step is on, whoever made it", () => {
    const kick = empty();
    kick[4] = "arda";
    const hat = empty();
    hat[4] = "emir";
    expect(tracksToTrigger(gridWith({ kick, snare: empty(), hat }), 4)).toEqual(["kick", "hat"]);
    expect(tracksToTrigger(gridWith({ kick, snare: empty(), hat }), 5)).toEqual([]);
  });

  it("returns every track when all steps are on", () => {
    const full = Object.fromEntries(
      TRACK_IDS.map((id) => [id, Array<string | null>(STEPS).fill("me")]),
    );
    for (const step of STEP_INDICES) {
      expect(tracksToTrigger(gridWith(full), step)).toEqual([...TRACK_IDS]);
    }
  });

  it("returns nothing for a missing grid or a step outside the pattern", () => {
    expect(tracksToTrigger(undefined, 0)).toEqual([]);
    expect(tracksToTrigger(gridWith({ kick: ["me"] }), 3)).toEqual([]);
  });
});

describe("startDelaySec", () => {
  it("converts the time until the start into seconds", () => {
    expect(startDelaySec(1_300, 1_000)).toBeCloseTo(0.3);
  });

  it("clamps a start in the past or right now to the minimum lead", () => {
    expect(startDelaySec(1_000, 1_000)).toBe(MIN_START_LEAD_SEC);
    expect(startDelaySec(500, 1_000)).toBe(MIN_START_LEAD_SEC);
    expect(startDelaySec(1_010, 1_000)).toBe(MIN_START_LEAD_SEC);
  });

  it("never returns a negative or non-finite delay", () => {
    expect(startDelaySec(Number.NaN, 1_000)).toBe(MIN_START_LEAD_SEC);
    expect(startDelaySec(0, 1_000, 0)).toBe(0);
  });
});

describe("clampTransportBpm", () => {
  it("keeps tempos inside the range", () => {
    expect(clampTransportBpm(95)).toBe(95);
  });

  it("clamps to BPM_MIN..BPM_MAX", () => {
    expect(clampTransportBpm(10)).toBe(BPM_MIN);
    expect(clampTransportBpm(400)).toBe(BPM_MAX);
  });

  it("rejects values that are not finite numbers", () => {
    expect(clampTransportBpm(Number.NaN)).toBeNull();
    expect(clampTransportBpm(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("keys helpers (#121)", () => {
  it("pitchesToPlay lists a step's pitches low to high, once each", () => {
    const grid = {
      tracks: [],
      keys: {
        notes: [
          { step: 2, pitch: 67 },
          { step: 2, pitch: 60 },
          { step: 2, pitch: 60 },
          { step: 5, pitch: 62 },
        ],
      },
    };
    expect(pitchesToPlay(grid, 2)).toEqual([60, 67]);
    expect(pitchesToPlay(grid, 3)).toEqual([]);
    expect(pitchesToPlay({ tracks: [] }, 2)).toEqual([]);
    expect(pitchesToPlay(undefined, 2)).toEqual([]);
  });

  it("midiToHz uses A4 = 440 Hz and doubles per octave", () => {
    expect(midiToHz(69)).toBe(440);
    expect(midiToHz(81)).toBe(880);
    expect(midiToHz(60)).toBeCloseTo(261.63, 2);
  });
});
