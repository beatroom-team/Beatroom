import type { AvatarPreset } from "@beatroom/shared";

/**
 * How profile pictures are drawn (plan §2.8, #176): pure data, so the same choice always
 * draws the same picture and tests can check it. `Avatar.tsx` turns it into SVG.
 */

/** One SVG element on a 24×24 canvas, stroked in the avatar's ink unless `fill` is set. */
export type GlyphShape =
  | { kind: "circle"; cx: number; cy: number; r: number; fill?: boolean }
  | {
      kind: "rect";
      x: number;
      y: number;
      width: number;
      height: number;
      rx?: number;
      fill?: boolean;
    }
  | { kind: "path"; d: string };

/** The 8 studio glyphs. Kept simple so they read at 28 px. */
export const PRESET_GLYPHS: Record<AvatarPreset, readonly GlyphShape[]> = {
  kick: [
    { kind: "circle", cx: 12, cy: 12, r: 7.5 },
    { kind: "circle", cx: 12, cy: 12, r: 3 },
  ],
  headphones: [
    { kind: "path", d: "M5 15v-3a7 7 0 0 1 14 0v3" },
    { kind: "rect", x: 3.5, y: 13.5, width: 4, height: 6, rx: 1.5, fill: true },
    { kind: "rect", x: 16.5, y: 13.5, width: 4, height: 6, rx: 1.5, fill: true },
  ],
  vinyl: [
    { kind: "circle", cx: 12, cy: 12, r: 8 },
    { kind: "path", d: "M12 6.5a5.5 5.5 0 0 1 5.5 5.5" },
    { kind: "circle", cx: 12, cy: 12, r: 2.2, fill: true },
  ],
  cassette: [
    { kind: "rect", x: 3.5, y: 6.5, width: 17, height: 11, rx: 2 },
    { kind: "circle", cx: 9, cy: 12, r: 1.8 },
    { kind: "circle", cx: 15, cy: 12, r: 1.8 },
    { kind: "path", d: "M7.5 17.5l1.5-2.5h6l1.5 2.5" },
  ],
  keys: [
    { kind: "rect", x: 3.5, y: 6, width: 17, height: 12, rx: 1.5 },
    { kind: "path", d: "M9.2 12v6M14.8 12v6" },
    { kind: "rect", x: 7.6, y: 6, width: 3.2, height: 6, fill: true },
    { kind: "rect", x: 13.2, y: 6, width: 3.2, height: 6, fill: true },
  ],
  mic: [
    { kind: "rect", x: 9, y: 3.5, width: 6, height: 10, rx: 3 },
    { kind: "path", d: "M6 11a6 6 0 0 0 12 0M12 17v3.5M9 20.5h6" },
  ],
  speaker: [
    { kind: "rect", x: 6, y: 3, width: 12, height: 18, rx: 2 },
    { kind: "circle", cx: 12, cy: 14.5, r: 3.5 },
    { kind: "circle", cx: 12, cy: 7.5, r: 1.3, fill: true },
  ],
  wave: [{ kind: "path", d: "M3 12l3-4 3 8 3-11 3 13 3-9 3 3" }],
};

/** A small deterministic generator (mulberry32), so a seed always draws the same pattern. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const GENERATED_SIZE = 5;

/**
 * The cells of a generated picture: a 5×5 grid mirrored left to right, so it reads as a
 * face or a badge. `cells[row][col]` is true where the player color goes. Never empty.
 */
export function generatedCells(seed: number): boolean[][] {
  const next = mulberry32(seed);
  const half = Math.ceil(GENERATED_SIZE / 2);
  const cells = Array.from({ length: GENERATED_SIZE }, () => {
    const left = Array.from({ length: half }, () => next() < 0.5);
    return [...left, ...left.slice(0, GENERATED_SIZE - half).reverse()];
  });
  const on = cells.flat().filter(Boolean).length;
  if (on < 3) {
    // Too sparse to read: light the middle column.
    for (const row of cells) row[half - 1] = true;
  }
  return cells;
}

/** A new random seed for "Shuffle". The picture is chosen in the browser, then saved. */
export function randomAvatarSeed(rng: () => number = Math.random): number {
  return Math.floor(rng() * 2 ** 31) % (2 ** 31 - 1);
}
