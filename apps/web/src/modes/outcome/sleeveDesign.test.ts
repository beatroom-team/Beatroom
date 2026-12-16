import type { Note } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { SLEEVE_INK, SLEEVE_TONES, designSleeve, type SleeveInput } from "./sleeveDesign";

const empty = () => Array<string | null>(16).fill(null);

function input(overrides: Partial<SleeveInput> = {}): SleeveInput {
  const kick = empty();
  kick[0] = "ana";
  kick[8] = "ana";
  const hat = empty();
  hat[2] = "ben";
  return {
    name: "Night Drive",
    tracks: [
      { id: "kick", pattern: kick },
      { id: "hat", pattern: hat },
    ],
    notes: [{ step: 4, pitch: 60, by: "ben" }] satisfies Note[],
    players: [
      { id: "ana", nickname: "Ana", color: "#e0805f" },
      { id: "ben", nickname: "Ben", color: "#7fb7a4" },
    ],
    ...overrides,
  };
}

/** WCAG relative luminance of a #rrggbb color. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

describe("designSleeve", () => {
  it("gives the same beat the same sleeve every time", () => {
    expect(designSleeve(input())).toEqual(designSleeve(input()));
  });

  it("gives a different beat or name a different sleeve", () => {
    const base = designSleeve(input());
    const kick = empty();
    kick[4] = "ana";
    const otherBeat = designSleeve(input({ tracks: [{ id: "kick", pattern: kick }] }));
    const otherName = designSleeve(input({ name: "Morning Drive" }));
    expect(otherBeat.seed).not.toBe(base.seed);
    expect(otherName.seed).not.toBe(base.seed);
  });

  it("depends on what was played, not on who the server says placed it", () => {
    const a = designSleeve(input());
    const swapped = input();
    const renamed = designSleeve({
      ...swapped,
      tracks: swapped.tracks.map((t) => ({
        ...t,
        pattern: t.pattern.map((by) => (by ? "someone" : null)),
      })),
    });
    expect(renamed.seed).toBe(a.seed);
    expect(renamed.catalog).toBe(a.catalog);
  });

  it("prints the beat on the sleeve, each step in its author's color", () => {
    const { cells, keys } = designSleeve(input());
    expect(cells).toEqual([
      { row: 0, col: 0, color: "#e0805f" },
      { row: 0, col: 8, color: "#e0805f" },
      { row: 1, col: 2, color: "#7fb7a4" },
    ]);
    // C4 (60) is the 8th note of KEYS_SCALE: high rows are high notes.
    expect(keys).toEqual([{ col: 4, level: 7 / 13, color: "#7fb7a4" }]);
  });

  it("colors steps from people who left in a neutral tone", () => {
    const { cells } = designSleeve(input({ players: [] }));
    expect(new Set(cells.map((c) => c.color))).toEqual(new Set(["#a69f92"]));
  });

  it("dresses the DJ in the main contributor's color and lights the label with it", () => {
    const sleeve = designSleeve(input());
    // Ana placed 2 steps, Ben 1 step and 1 note: a tie goes to the name first in order.
    expect(sleeve.dj.shirt).toBe("#e0805f");
    expect(sleeve.label).toBe("#e0805f");
    // The sun behind the DJ is the runner-up's color, so the shirt stands out.
    expect(sleeve.sun).toBe("#7fb7a4");
  });

  it("never puts the DJ in front of a sun of their own shirt's color", () => {
    const solo = designSleeve(
      input({ players: [{ id: "ana", nickname: "Ana", color: "#e0805f" }] }),
    );
    expect(solo.sun).not.toBe(solo.dj.shirt);
    const empty = designSleeve(input({ tracks: [], notes: [] }));
    expect(empty.sun).not.toBe(empty.dj.shirt);
  });

  it("falls back to brass for an empty beat", () => {
    const sleeve = designSleeve(input({ tracks: [], notes: [] }));
    expect(sleeve.cells).toEqual([]);
    expect(sleeve.label).toBe("#c9a36b");
  });

  it("has a catalog number like BR-0427", () => {
    expect(designSleeve(input()).catalog).toMatch(/^BR-\d{4}$/);
  });

  it("only picks from its parts lists", () => {
    for (let i = 0; i < 40; i++) {
      const sleeve = designSleeve(input({ name: `Take ${i}` }));
      expect(SLEEVE_TONES).toContain(sleeve.background);
      expect(["none", "cap", "beanie", "curls"]).toContain(sleeve.dj.headwear);
      expect(["none", "shades", "visor"]).toContain(sleeve.dj.eyewear);
      expect(["on", "neck"]).toContain(sleeve.dj.headphones);
    }
  });

  it("keeps the printed text readable on every sleeve color (WCAG AA)", () => {
    for (const tone of SLEEVE_TONES) {
      expect(contrast(SLEEVE_INK, tone), tone).toBeGreaterThanOrEqual(4.5);
    }
  });
});
