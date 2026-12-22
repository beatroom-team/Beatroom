import {
  BeatReviewSchema,
  createEmptyGrid,
  STEPS,
  type Grid,
  type Theme,
  type TrackId,
} from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { computeMatchOutcome } from "../score.js";
import { ENERGY_LINES, PRAISE, TIPS } from "./phrases.js";
import { rateBeat, rateEnergy, rateGroove, rateMelody, rateVariety } from "./ratings.js";
import { reviewBeat, reviewRecord } from "./reviewBeat.js";
import { seededRng } from "./seed.js";

const ALL_STEPS = Array.from({ length: STEPS }, (_, i) => i);
type NoteAt = readonly [step: number, pitch: number];

function beat(
  steps: Partial<Record<TrackId, readonly number[]>>,
  notes: readonly NoteAt[] = [],
  by = "u1",
): Grid {
  const grid = createEmptyGrid();
  for (const track of grid.tracks) {
    for (const step of steps[track.id] ?? []) track.pattern[step] = by;
  }
  grid.keys.notes = notes.map(([step, pitch]) => ({ step, pitch, by }));
  return grid;
}

const BACKBEAT = { kick: [0, 8], snare: [4, 12] };
const TUNE: readonly NoteAt[] = [
  [0, 60],
  [2, 64],
  [4, 62],
  [8, 65],
  [12, 67],
];

describe("rateGroove (plan §7)", () => {
  it("is 5 when kick and snare lock in with some offbeat movement", () => {
    expect(rateGroove(beat({ ...BACKBEAT, hat: [2, 7] }))).toEqual({
      value: 5,
      reason: "Kick on 1 and 9, snare on 5 and 13, 17% of hits offbeat",
    });
    expect(rateGroove(beat(BACKBEAT)).value).toBe(4);
  });

  it("is 1 for an empty grid and for wall-of-noise spam, and says why", () => {
    expect(rateGroove(createEmptyGrid())).toEqual({ value: 1, reason: "No beat to groove to yet" });
    expect(rateGroove(beat({ kick: ALL_STEPS }))).toEqual({
      value: 1,
      reason: "Kick on 32 of 32 steps, no snare or clap on 5 or 13, 50% of hits offbeat",
    });
  });

  it("does not credit a muted kick", () => {
    const grid = beat({ ...BACKBEAT, clap: [4] });
    grid.tracks.find((t) => t.id === "kick")!.muted = true;
    expect(rateGroove(grid).reason).toMatch(
      /^No kick on the strong beats, snare on 5 and 13, clap on 5/,
    );
  });
});

describe("rateVariety (plan §7)", () => {
  it("rises with the number of distinct patterns", () => {
    const parts = { kick: [0], snare: [4], hat: [2], bass: [1] };
    expect(rateVariety(createEmptyGrid())).toEqual({
      value: 1,
      reason: "None of the 7 tracks active",
    });
    expect(rateVariety(beat({ kick: parts.kick }))).toEqual({
      value: 1,
      reason: "1 of 7 tracks active, 1 different pattern",
    });
    expect(rateVariety(beat({ kick: parts.kick, snare: parts.snare })).value).toBe(2);
    expect(rateVariety(beat({ ...parts, bass: [] })).value).toBe(3);
    expect(rateVariety(beat(parts))).toEqual({
      value: 5,
      reason: "4 of 7 tracks active, 4 different patterns",
    });
  });

  it("is 1 when every track repeats the same pattern", () => {
    expect(rateVariety(beat({ kick: [0], snare: [0], hat: [0], clap: [0] })).value).toBe(1);
  });
});

describe("rateMelody (plan §7)", () => {
  it("is 1 without notes and when the keys are muted", () => {
    expect(rateMelody(beat(BACKBEAT))).toEqual({ value: 1, reason: "No keys notes" });
    const muted = beat({}, TUNE);
    muted.keys.muted = true;
    expect(rateMelody(muted)).toEqual({ value: 1, reason: "Keys are muted" });
  });

  it("is capped at 5 for a melody that moves, has a shape and leaves space", () => {
    expect(rateMelody(beat({}, TUNE))).toEqual({
      value: 5,
      reason: "5 notes over 5 pitches, mostly stepwise",
    });
  });

  it("adds a point for each quality on its own", () => {
    expect(rateMelody(beat({}, [[0, 60]]))).toEqual({ value: 1, reason: "1 note over 1 pitch" });
    // Only the rest between them.
    expect(
      rateMelody(
        beat({}, [
          [0, 60],
          [8, 60],
        ]),
      ),
    ).toEqual({ value: 2, reason: "2 notes over 1 pitch, staying on one note" });
    // Note count only: four repeated notes with one-step gaps.
    expect(
      rateMelody(
        beat({}, [
          [0, 60],
          [2, 60],
          [4, 60],
          [6, 60],
        ]),
      ).value,
    ).toBe(2);
    // Range and a chord: C3 with B4 on one step.
    expect(
      rateMelody(
        beat({}, [
          [0, 48],
          [0, 71],
        ]),
      ).value,
    ).toBe(3);
  });

  it("follows the top note of a chord, and gives no jump point for big leaps", () => {
    const leaps = beat({}, [
      [0, 48],
      [1, 71],
      [2, 48],
      [3, 71],
    ]);
    // Notes and range only.
    expect(rateMelody(leaps)).toEqual({
      value: 3,
      reason: "4 notes over 2 pitches, with big leaps",
    });
  });
});

describe("rateEnergy (plan §7)", () => {
  const full = Object.fromEntries(createEmptyGrid().tracks.map((t) => [t.id, ALL_STEPS])) as Record<
    TrackId,
    number[]
  >;

  it("goes from an empty grid at 60 BPM to a full one at 180 BPM", () => {
    expect(rateEnergy(createEmptyGrid(), 60)).toEqual({
      value: 1,
      reason: "No drum hits at 60 BPM",
    });
    expect(rateEnergy(createEmptyGrid(), 180).value).toBe(3);
    expect(rateEnergy(beat(full), 60).value).toBe(3);
    expect(rateEnergy(beat(full), 180).value).toBe(5);
  });

  it("names the busiest drum track, and hears neither muted tracks nor keys", () => {
    const grid = beat({ hat: ALL_STEPS.slice(0, 28), kick: [0] }, TUNE);
    expect(rateEnergy(grid, 140).reason).toBe("Hi-hat on 28 of 32 steps at 140 BPM");
    grid.tracks.find((t) => t.id === "hat")!.muted = true;
    expect(rateEnergy(grid, 140).reason).toBe("Kick on 1 of 32 steps at 140 BPM");
  });
});

describe("reviewBeat (plan §7)", () => {
  const first = () => 0;

  it("praises the best rating, gives a tip for the weakest and adds an energy line", () => {
    const review = reviewBeat(beat({ ...BACKBEAT, hat: [2, 3, 7] }), 90, first);
    expect(review.text).toBe(
      [PRAISE.groove.high[0], TIPS.melody.low[0], ENERGY_LINES.low[0]].join(" "),
    );
  });

  it("skips the tip when the weakest rating is 4 or higher", () => {
    const strong = beat({ ...BACKBEAT, hat: [2, 3, 7] }, TUNE);
    expect(reviewBeat(strong, 90, first).text).toBe(
      [PRAISE.groove.high[0], ENERGY_LINES.low[0]].join(" "),
    );
  });

  it("breaks ties so the praise and the tip are about different ratings", () => {
    // Groove, Variety and Melody are all 1.
    expect(reviewBeat(createEmptyGrid(), 60, first).text).toBe(
      [PRAISE.groove.low[0], TIPS.melody.low[0], ENERGY_LINES.low[0]].join(" "),
    );
  });

  it("picks other phrases with another rng, but the same ratings", () => {
    const grid = beat(BACKBEAT);
    const a = reviewBeat(grid, 90, first);
    const b = reviewBeat(grid, 90, () => 0.999);
    expect(b.text).not.toBe(a.text);
    expect(b.ratings).toEqual(a.ratings);
  });
});

describe("reviewRecord", () => {
  it("gives the same beat and BPM the same review, whoever made it", () => {
    const mine = beat(BACKBEAT, TUNE, "u1");
    const yours = beat(BACKBEAT, [...TUNE].reverse(), "u2");
    expect(reviewRecord(mine, 96)).toEqual(reviewRecord(mine, 96));
    expect(reviewRecord(yours, 96)).toEqual(reviewRecord(mine, 96));
    expect(() => BeatReviewSchema.parse(reviewRecord(mine, 96))).not.toThrow();
  });

  it("varies the text between beats with the same ratings", () => {
    const texts = new Set(
      Array.from({ length: 20 }, (_, i) => reviewRecord(createEmptyGrid(), 60 + i / 100).text),
    );
    expect(texts.size).toBeGreaterThan(1);
  });

  it("changes no score, winner or grid", () => {
    const a = beat({ ...BACKBEAT, hat: [2, 3, 7] }, TUNE);
    const b = beat({ hat: ALL_STEPS });
    const theme: Theme = { title: "Trap", bpm: 140, constraints: [] };
    const votes = { A: 1, B: 2 };
    const without = computeMatchOutcome(a, b, theme, 140, votes);
    const before = structuredClone([a, b]);
    reviewRecord(a, 140);
    reviewRecord(b, 140);
    expect([a, b]).toEqual(before);
    expect(computeMatchOutcome(a, b, theme, 140, votes)).toEqual(without);
  });
});

describe("seededRng", () => {
  it("stays in [0, 1) and repeats for the same seed", () => {
    const [x, y] = [seededRng(7), seededRng(7)];
    for (let i = 0; i < 1000; i += 1) {
      const value = x();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      expect(y()).toBe(value);
    }
  });
});

describe("phrase bank", () => {
  const lists: [string, readonly string[]][] = [
    ...Object.entries({ ...PRAISE }).flatMap(([category, bands]) =>
      Object.entries(bands).map(([band, list]): [string, readonly string[]] => [
        `praise ${category} ${band}`,
        list,
      ]),
    ),
    ...Object.entries(TIPS).flatMap(([category, bands]) =>
      Object.entries(bands).map(([band, list]): [string, readonly string[]] => [
        `tip ${category} ${band}`,
        list,
      ]),
    ),
    ...Object.entries(ENERGY_LINES).map(([band, list]): [string, readonly string[]] => [
      `energy ${band}`,
      list,
    ]),
  ];

  it.each(lists)("%s: at least 5 different single sentences, no placeholders", (_name, list) => {
    expect(new Set(list).size).toBeGreaterThanOrEqual(5);
    for (const phrase of list) {
      expect(phrase).toMatch(/^[A-Z][^.!?]*[.!?]$/);
      expect(phrase).not.toMatch(/[{}<>$%[\]]|\b(name|nickname|player)\b/i);
    }
  });
});

it("rateBeat rates every category", () => {
  expect(Object.keys(rateBeat(createEmptyGrid(), 120))).toEqual([
    "groove",
    "variety",
    "melody",
    "energy",
  ]);
});
