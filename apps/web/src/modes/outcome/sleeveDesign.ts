import { KEYS_SCALE, type Note } from "@beatroom/shared";
import { contributors, type OutcomeRecord, type Person } from "./outcomeRules";

/**
 * The DJ sleeve (#140): a record sleeve drawn from the beat itself. A pure function of the
 * name, the pattern and the players, so the same beat always gets the same sleeve, on every
 * screen. No images, no AI. The shapes are drawn by `Sleeve.tsx`.
 */

export interface SleeveInput {
  name: string;
  tracks: OutcomeRecord["tracks"];
  notes: readonly Note[];
  /** Everyone in the room: each step is printed in its author's color. */
  players: readonly Person[];
}

export interface DjLook {
  headwear: "none" | "cap" | "beanie" | "curls";
  eyewear: "none" | "shades" | "visor";
  headphones: "on" | "neck";
  skin: string;
  hair: string;
  /** The main contributor's color. */
  shirt: string;
}

export interface SleeveDesign {
  /** From the name and what was played; picks everything else. */
  seed: number;
  /** "BR-0427": printed on the sleeve's spine. */
  catalog: string;
  background: string;
  /** Text and lines on the sleeve. */
  ink: string;
  /** The record label: the main contributor's color. */
  label: string;
  /** The sun behind the DJ: never the shirt's color, so the DJ stands out. */
  sun: string;
  /** One cell per placed step: row = track, col = step. */
  cells: { row: number; col: number; color: string }[];
  /** One mark per keys note; level 0 = lowest note of the scale, 1 = highest. */
  keys: { col: number; level: number; color: string }[];
  dj: DjLook;
}

/** Dark, warm sleeve colors from the studio palette; cream text passes AA on all. */
export const SLEEVE_TONES = ["#5b3a24", "#3a1f17", "#1f2e28", "#1d1b24", "#3b2d17"] as const;
export const SLEEVE_INK = "#e9dfc9";
const BRASS = "#c9a36b";
const LEFT_COLOR = "#a69f92";
/** Light studio tones for the sun when the second contributor can't give one. */
const SUNS = ["#c9a36b", "#e9dfc9", "#8fb3a0", "#c8674a"] as const;
const SKIN = ["#f1c9a5", "#e0ac7e", "#c68a5c", "#9a6440", "#6b4128"] as const;
const HAIR = ["#1b1410", "#3d2817", "#6b4a2b", "#b98a4e", "#d8d0c4"] as const;
const HEADWEAR = ["none", "cap", "beanie", "curls"] as const;
const EYEWEAR = ["none", "shades", "visor"] as const;
const HEADPHONES = ["on", "neck"] as const;

/** FNV-1a, 32-bit. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: a small seeded generator, so picks never depend on Math.random. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, list: readonly T[]): T {
  return list[Math.floor(rng() * list.length)] as T;
}

export function designSleeve({ name, tracks, notes, players }: SleeveInput): SleeveDesign {
  // What was played, without who: user ids differ between rooms and sessions.
  const played = [
    name,
    ...tracks.map((t) => `${t.id}:${t.pattern.map((by) => (by === null ? 0 : 1)).join("")}`),
    ...notes.map((n) => `${n.step}.${n.pitch}`).sort(),
  ].join("|");
  const seed = hash(played);
  const rng = seeded(seed);

  const colorOf = (id: string) => players.find((p) => p.id === id)?.color ?? LEFT_COLOR;
  const [top, second] = contributors(tracks, notes, players);
  const main = top ? colorOf(top.id) : BRASS;
  const runnerUp = second ? colorOf(second.id) : null;
  const sun =
    runnerUp && runnerUp !== main
      ? runnerUp
      : (SUNS.find((tone) => tone !== main && tone !== BRASS) ?? SUNS[1]);

  const cells = tracks.flatMap((track, row) =>
    track.pattern.flatMap((by, col) => (by === null ? [] : [{ row, col, color: colorOf(by) }])),
  );
  const span = KEYS_SCALE.length - 1;
  const keys = [...notes]
    .sort((a, b) => a.step - b.step || a.pitch - b.pitch)
    .map((n) => {
      const index = KEYS_SCALE.indexOf(n.pitch as (typeof KEYS_SCALE)[number]);
      return { col: n.step, level: Math.max(0, index) / span, color: colorOf(n.by) };
    });

  return {
    seed,
    catalog: `BR-${String(seed % 10_000).padStart(4, "0")}`,
    background: pick(rng, SLEEVE_TONES),
    ink: SLEEVE_INK,
    label: main,
    sun,
    cells,
    keys,
    dj: {
      headwear: pick(rng, HEADWEAR),
      eyewear: pick(rng, EYEWEAR),
      headphones: pick(rng, HEADPHONES),
      skin: pick(rng, SKIN),
      hair: pick(rng, HAIR),
      shirt: main,
    },
  };
}
