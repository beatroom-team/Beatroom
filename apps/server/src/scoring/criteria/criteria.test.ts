import {
  createEmptyGrid,
  STEPS,
  STEPS_PER_BAR,
  type Grid,
  type Theme,
  type TrackId,
} from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { scoreDensity } from "./density.js";
import { scoreGroove } from "./groove.js";
import { scoreSyncopation } from "./syncopation.js";
import { scoreTheme } from "./theme.js";
import { scoreVariety } from "./variety.js";

function withSteps(entries: Partial<Record<TrackId, number[]>>): Grid {
  const grid = createEmptyGrid();
  for (const [trackId, steps] of Object.entries(entries)) {
    const track = grid.tracks.find((t) => t.id === trackId);
    if (!track || !steps) continue;
    for (const s of steps) {
      track.pattern[s] = "u_1";
    }
  }
  return grid;
}

/** The same one-bar steps in both bars of the 32-step loop. */
const bothBars = (steps: number[]): number[] => [...steps, ...steps.map((s) => s + STEPS_PER_BAR)];

describe("scoring criteria (#44, plan §7)", () => {
  describe("scoreGroove", () => {
    it("gives full 25 pts for kick on 1 + strong beat and snare/clap on 5 or 13", () => {
      const grid = withSteps({ kick: [0, 8], snare: [4, 12] });
      expect(scoreGroove(grid)).toBe(25);

      const clapBackbeat = withSteps({ kick: [0, 4], clap: [12] });
      expect(scoreGroove(clapBackbeat)).toBe(25);
    });

    it("gives 0 for an empty grid and partial points when only half holds", () => {
      expect(scoreGroove(createEmptyGrid())).toBe(0);
      expect(scoreGroove(withSteps({ kick: [0] }))).toBe(6.25);
      expect(scoreGroove(withSteps({ snare: [4] }))).toBe(12.5);
    });

    it("rejects wall-of-noise spam (>50% density) and four-on-the-floor snare copies", () => {
      const allSteps = Array.from({ length: STEPS }, (_, i) => i);
      expect(scoreGroove(withSteps({ kick: allSteps, snare: allSteps, clap: allSteps }))).toBe(0);

      // Snare stomping identically on all 4 downbeats [0, 4, 8, 12] earns no backbeat points
      expect(
        scoreGroove(withSteps({ kick: bothBars([0, 4, 8, 12]), snare: bothBars([0, 4, 8, 12]) })),
      ).toBe(12.5);
    });
  });

  describe("scoreDensity", () => {
    it("gives full 20 pts when all active tracks are in healthy density ranges", () => {
      // kick: 8/32 = 25% (15-40%), snare: 4/32 = 12.5% (10-25%), hat: 16/32 = 50% (25-75%)
      const grid = withSteps({
        kick: bothBars([0, 4, 8, 12]),
        snare: bothBars([4, 12]),
        hat: bothBars([0, 2, 4, 6, 8, 10, 12, 14]),
      });
      expect(scoreDensity(grid)).toBe(20);
    });

    it("gives 0 for empty grid or all-overcrowded tracks", () => {
      expect(scoreDensity(createEmptyGrid())).toBe(0);
      const allSteps = Array.from({ length: STEPS }, (_, i) => i);
      expect(scoreDensity(withSteps({ kick: allSteps, snare: allSteps }))).toBe(0);
    });
  });

  describe("scoreSyncopation", () => {
    it("gives full 15 pts inside the tuned 18%-45% offbeat band", () => {
      // 10 notes total, 2 on odd indices => 20% (inside 18-45%)
      const at20 = withSteps({ kick: [0, 2, 4, 6, 8, 10, 12, 14, 1, 3] });
      expect(scoreSyncopation(at20)).toBe(15);

      // 9 notes total, 4 on odd indices => 44.4% (inside 18-45%)
      const at44 = withSteps({ kick: [0, 2, 4, 6, 8, 1, 3, 5, 7] });
      expect(scoreSyncopation(at44)).toBe(15);
    });

    it("gives 0 for empty, all on-beat, or solid 16th-note spam (>75% density) and scales outside 18%-45%", () => {
      expect(scoreSyncopation(createEmptyGrid())).toBe(0);
      expect(scoreSyncopation(withSteps({ kick: [0, 4, 8, 12] }))).toBe(0);
      // 10% offbeat => linear falloff below 18%
      expect(
        scoreSyncopation(withSteps({ kick: [0, 2, 4, 6, 8, 10, 12, 14, 1, 0], snare: [0] })),
      ).toBeGreaterThan(0);
      // 100% offbeat => 0
      expect(scoreSyncopation(withSteps({ kick: [1, 3, 5, 7] }))).toBe(0);
      // Solid 32-step wall-of-noise spam (>75% density) is excluded from syncopation
      const allSteps = Array.from({ length: STEPS }, (_, i) => i);
      expect(scoreSyncopation(withSteps({ kick: allSteps, hat: allSteps }))).toBe(0);
    });
  });

  describe("scoreVariety", () => {
    it("gives full 20 pts for 4+ active tracks with distinct patterns", () => {
      const grid = withSteps({
        kick: [0, 8],
        snare: [4, 12],
        hat: [0, 2, 4, 6, 8, 10, 12, 14],
        bass: [0, 3, 10],
      });
      expect(scoreVariety(grid)).toBe(20);
    });

    it("gives 0 for empty grid and penalizes identical duplicate patterns", () => {
      expect(scoreVariety(createEmptyGrid())).toBe(0);
      const duplicate = withSteps({
        kick: [0, 4],
        snare: [0, 4],
        hat: [0, 4],
        clap: [0, 4],
      });
      // 1 unique pattern / 4 target (2.5 pts) + 1/4 distinct (2.5 pts) = 5
      expect(scoreVariety(duplicate)).toBe(5);
    });
  });

  describe("scoreTheme", () => {
    const theme: Theme = {
      title: "Lo-fi",
      bpm: 85,
      constraints: [
        { kind: "maxTracks", value: 3 },
        { kind: "requireStep", trackId: "clap", steps: [4, 12] },
        { kind: "forbidTrack", trackId: "synth" },
      ],
    };

    it("gives full 20 pts when BPM and every constraint are satisfied", () => {
      const grid = withSteps({ kick: [0, 8], clap: [4, 12], hat: [2, 6, 10, 14] });
      expect(scoreTheme(grid, theme, 85)).toBe(20);
    });

    it("gives 0 when BPM and all constraints fail, and fractional points for partial compliance", () => {
      const failsAll = withSteps({
        kick: [0],
        snare: [0],
        hat: [0],
        synth: [0],
      });
      expect(scoreTheme(failsAll, theme, 120)).toBe(0);

      // Satisfies 2 of 4 checks (BPM + forbidTrack, fails maxTracks & requireStep)
      const half = withSteps({ kick: [0], snare: [0], hat: [0], bass: [0] });
      expect(scoreTheme(half, theme, 85)).toBe(10);
    });
  });
});

describe("keys in the score (plan §7)", () => {
  const withKeys = (grid: Grid, steps: number[], pitch = 60): Grid => {
    grid.keys.notes = steps.map((step) => ({ step, pitch, by: "u_1" }));
    return grid;
  };

  it("counts keys as an active track for density (others range) and variety", () => {
    const drums = withSteps({ kick: bothBars([0, 4, 8, 12]) });
    // kick 25% healthy, one active track, one distinct pattern.
    expect(scoreDensity(drums)).toBe(20);
    expect(scoreVariety(drums)).toBe(12.5);

    // Keys on 8 of 32 steps (25%, healthy) with a pattern of its own.
    const withMelody = withKeys(
      withSteps({ kick: bothBars([0, 4, 8, 12]) }),
      bothBars([1, 3, 6, 10]),
    );
    expect(scoreDensity(withMelody)).toBe(20);
    expect(scoreVariety(withMelody)).toBe(15);

    // Keys on every step (100%) is outside "others" 10–50%.
    const busy = withKeys(withSteps({ kick: bothBars([0, 4, 8, 12]) }), [...Array(STEPS).keys()]);
    expect(scoreDensity(busy)).toBe(10);
  });

  it("counts a chord step once and ignores muted keys", () => {
    const chord = withSteps({});
    chord.keys.notes = [
      { step: 1, pitch: 60, by: "u_1" },
      { step: 1, pitch: 64, by: "u_1" },
      { step: 1, pitch: 67, by: "u_1" },
    ];
    // One played step, on an offbeat: 100% offbeat ratio.
    expect(scoreSyncopation(chord)).toBe(0);
    chord.keys.notes.push({ step: 0, pitch: 60, by: "u_1" }, { step: 2, pitch: 60, by: "u_1" });
    // Steps 0, 1, 2: one offbeat of three (33%), inside 20–50%.
    expect(scoreSyncopation(chord)).toBe(15);

    chord.keys.muted = true;
    expect(scoreSyncopation(chord)).toBe(0);
    expect(scoreVariety(chord)).toBe(0);
  });

  it("leaves groove to the drums", () => {
    const grid = withKeys(withSteps({}), [0, 4, 8, 12]);
    expect(scoreGroove(grid)).toBe(0);
  });

  it("lets theme constraints name keys and counts it toward maxTracks", () => {
    const theme: Theme = {
      title: "Melodic",
      bpm: 100,
      constraints: [
        { kind: "requireStep", trackId: "keys", steps: [0, 8] },
        { kind: "maxTracks", value: 1 },
      ],
    };
    const ok = withKeys(withSteps({}), [0, 8]);
    expect(scoreTheme(ok, theme, 100)).toBe(20);

    const tooMany = withKeys(withSteps({ kick: [0] }), [0, 8]);
    expect(scoreTheme(tooMany, theme, 100)).toBeCloseTo(13.33);

    const forbid: Theme = {
      title: "Drums only",
      bpm: 100,
      constraints: [{ kind: "forbidTrack", trackId: "keys" }],
    };
    expect(scoreTheme(withKeys(withSteps({}), [3]), forbid, 100)).toBe(10);
    expect(scoreTheme(withSteps({}), forbid, 100)).toBe(20);
  });
});
