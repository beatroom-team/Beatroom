import type { Grid } from "@beatroom/shared";

/**
 * Seed for the beat review's phrase choice (plan §7): a hash of what the beat sounds like.
 * Steps count as on/off and authors are left out, so the same beat gets the same review
 * whoever made it, on every device and after a reload.
 */
export function beatSeed(grid: Grid, bpm: number): number {
  const drums = grid.tracks.map(
    (t) =>
      `${t.id}${t.muted ? "!" : ""}:${t.pattern.map((s) => (s === null ? "0" : "1")).join("")}`,
  );
  const notes = grid.keys.notes.map((n) => `${n.step}@${n.pitch}`).sort();
  return fnv1a([bpm, ...drums, `keys${grid.keys.muted ? "!" : ""}:${notes.join(",")}`].join("|"));
}

/** FNV-1a: a small, stable 32-bit string hash. */
function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: a small deterministic generator of numbers in [0, 1). */
export function seededRng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}
