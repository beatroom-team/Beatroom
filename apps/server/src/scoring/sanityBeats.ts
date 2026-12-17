import {
  createEmptyGrid,
  STEPS,
  STEPS_PER_BAR,
  type Grid,
  type Theme,
  type TrackId,
} from "@beatroom/shared";
import { THEME_POOL } from "../match/themes.js";
import { scoreSide, type AlgorithmicBreakdown } from "./score.js";

export type SanityBeatSpec = {
  id: number;
  name: string;
  styleNote: string;
  themeTitle: string;
  bpm: number;
  tracks: Partial<Record<TrackId, readonly number[]>>;
  /** Optional piano-roll notes ({ step, pitch } using C-major/A-minor KEYS_SCALE MIDI pitches). */
  keys?: readonly { step: number; pitch: number }[];
  /** Recorded listener feedback from our Issue #63 listening tests. */
  classmateFeedback?: string;
};

export type SanityBeatResult = {
  spec: SanityBeatSpec;
  theme: Theme;
  grid: Grid;
  score: AlgorithmicBreakdown;
  algoRank: number;
};

/** Repeats a one-bar (16-step) drum pattern across both bars of the 32-step grid. */
const bothBars = (steps: readonly number[]): number[] => [
  ...steps,
  ...steps.map((s) => s + STEPS_PER_BAR),
];

/** Repeats one-bar piano-roll notes across both bars of the 32-step grid. */
const bothBarKeys = (
  notes: readonly { step: number; pitch: number }[],
): { step: number; pitch: number }[] => [
  ...notes,
  ...notes.map((n) => ({ step: n.step + STEPS_PER_BAR, pitch: n.pitch })),
];

/** Expands a chord (array of MIDI pitches) onto every given step. */
const chordOn = (
  steps: readonly number[],
  pitches: readonly number[],
): { step: number; pitch: number }[] =>
  steps.flatMap((step) => pitches.map((pitch) => ({ step, pitch })));

/**
 * 10 varied 32-step (2-bar) beats for the Issue #63 classmate scoring sanity test (plan §13).
 * Pairs real classmate listening ratings (beats 1–5, 7–8), our live 2-bar West Coast piano
 * groove session (beat 6), and synthetic spam/broken edge cases (beats 9–10).
 */
export const SANITY_BEATS: readonly SanityBeatSpec[] = [
  {
    id: 1,
    name: "Classic House Groove",
    styleNote: "Tight 4-on-the-floor kick, offbeat hats, syncopated bass & C-major/A-minor keys",
    themeTitle: "House",
    bpm: 124,
    tracks: {
      kick: bothBars([0, 4, 8, 12]),
      clap: bothBars([4, 12]),
      hat: bothBars([2, 6, 7, 10, 14, 15]),
      bass: bothBars([0, 3, 6, 10, 14]),
    },
    keys: bothBarKeys([
      { step: 0, pitch: 60 },
      { step: 6, pitch: 64 },
      { step: 10, pitch: 67 },
    ]),
    classmateFeedback: "47.5/100 (45, 50) — wanted lower BPM / more energy",
  },
  {
    id: 2,
    name: "Golden Era Boom Bap",
    styleNote: "Punchy hip-hop groove with ghost hats and warm bass, no synth",
    themeTitle: "Boom bap",
    bpm: 90,
    tracks: {
      kick: bothBars([0, 7, 10]),
      snare: bothBars([4, 12]),
      hat: bothBars([0, 2, 4, 6, 8, 10, 12, 14, 15]),
      bass: bothBars([0, 3, 10, 13]),
    },
    classmateFeedback: "30/100 (30, 30)",
  },
  {
    id: 3,
    name: "Chill Lo-Fi Study",
    styleNote: "Laid-back 85 BPM pocket, clap backbeat, melodic A-minor keys (4 tracks)",
    themeTitle: "Lo-fi",
    bpm: 85,
    tracks: {
      kick: bothBars([0, 8, 11]),
      clap: bothBars([4, 12]),
      hat: bothBars([0, 2, 4, 7, 8, 10, 12, 14]),
    },
    keys: bothBarKeys([
      { step: 0, pitch: 60 },
      { step: 3, pitch: 64 },
      { step: 6, pitch: 67 },
      { step: 10, pitch: 65 },
      { step: 12, pitch: 60 },
    ]),
    classmateFeedback: "72.5/100 (75, 70) — classmates' favorite",
  },
  {
    id: 4,
    name: "Reggaeton Dembow",
    styleNote: "Classic dembow snare on steps 4/7/12/15 (tests non-backbeat groove)",
    themeTitle: "Reggaeton",
    bpm: 95,
    tracks: {
      kick: bothBars([0, 4, 8, 12]),
      snare: bothBars([3, 6, 11, 14]),
      hat: bothBars([0, 2, 4, 6, 8, 10, 12, 14]),
      bass: bothBars([0, 3, 8, 11]),
    },
    keys: bothBarKeys([
      { step: 0, pitch: 60 },
      { step: 6, pitch: 64 },
      { step: 14, pitch: 67 },
    ]),
    classmateFeedback: "20/100 (20, 20)",
  },
  {
    id: 5,
    name: "Trap 808 Half-Time",
    styleNote: "140 BPM half-time clap on step 9, rolling hi-hat fills, 808 bass",
    themeTitle: "Trap",
    bpm: 140,
    tracks: {
      kick: bothBars([0, 6, 10]),
      clap: bothBars([8]),
      hat: bothBars([0, 2, 4, 6, 8, 10, 11, 12, 13, 14, 15]),
      bass: bothBars([0, 6, 10]),
    },
    keys: bothBarKeys([
      { step: 0, pitch: 57 },
      { step: 4, pitch: 60 },
      { step: 12, pitch: 64 },
    ]),
    classmateFeedback: "Disliked (<20)",
  },
  {
    id: 6,
    name: "West Coast Piano Groove",
    styleNote:
      "True 2-bar (32-step) A-minor piano riff (C4+E4+A4 -> B3+E4+A4 -> B3+E4+G4) + West Coast drums",
    themeTitle: "Boom bap",
    bpm: 90,
    tracks: {
      kick: [0, 7, 10, 16, 23, 26, 31],
      snare: [4, 12, 20, 28],
      hat: bothBars([0, 2, 4, 6, 8, 10, 12, 14, 15]),
    },
    keys: [
      ...chordOn([0, 2, 4, 6, 8, 10, 12, 14], [60, 64, 69]),
      ...chordOn([16, 18, 20], [59, 64, 69]),
      ...chordOn([22, 24, 26, 28, 30], [59, 64, 67]),
    ],
    classmateFeedback: "Tested live on 32-step studio (~75–80/100)",
  },
  {
    id: 7,
    name: "Copy-Paste Robot",
    styleNote: "Stiff: 4 tracks playing the exact same 4-on-the-floor hits, zero offbeats",
    themeTitle: "Synthwave",
    bpm: 110,
    tracks: {
      kick: bothBars([0, 4, 8, 12]),
      snare: bothBars([0, 4, 8, 12]),
      hat: bothBars([0, 4, 8, 12]),
      synth: bothBars([0, 4, 8, 12]),
    },
    classmateFeedback: "Strongly disliked ('wtf is this')",
  },
  {
    id: 8,
    name: "Off-Theme Speedrun",
    styleNote:
      "Groovy pattern, but completely ignores the Lo-fi theme (wrong BPM, 6 tracks, no clap)",
    themeTitle: "Lo-fi",
    bpm: 150,
    tracks: {
      kick: bothBars([0, 4, 8, 12]),
      snare: bothBars([4, 12]),
      hat: bothBars([0, 1, 4, 5, 8, 9, 12, 13]),
      bass: bothBars([0, 3, 8, 11]),
      synth: bothBars([2, 6, 10, 14]),
    },
    keys: bothBarKeys([
      { step: 0, pitch: 60 },
      { step: 8, pitch: 67 },
    ]),
    classmateFeedback: "Listenable (~45/100, off-theme)",
  },
  {
    id: 9,
    name: "Wall of Noise (Spam)",
    styleNote: "Every single step turned on across all 6 tracks — overcrowded 32-step chaos",
    themeTitle: "House",
    bpm: 124,
    tracks: {
      kick: Array.from({ length: STEPS }, (_, i) => i),
      snare: Array.from({ length: STEPS }, (_, i) => i),
      hat: Array.from({ length: STEPS }, (_, i) => i),
      clap: Array.from({ length: STEPS }, (_, i) => i),
      bass: Array.from({ length: STEPS }, (_, i) => i),
      synth: Array.from({ length: STEPS }, (_, i) => i),
    },
    classmateFeedback: "Synthetic spam stress test (~0/100)",
  },
  {
    id: 10,
    name: "Broken Sparse Offbeat",
    styleNote: "Only two random hits, no kick/snare groove, violates forbidTrack: synth",
    themeTitle: "Boom bap",
    bpm: 90,
    tracks: {
      clap: [1],
      synth: [5],
    },
    classmateFeedback: "Synthetic broken stress test (~5/100)",
  },
];

/** Builds a 32-step Grid from a SanityBeatSpec so it can be passed directly to `scoreSide()`. */
export function buildGridFromSpec(spec: SanityBeatSpec): Grid {
  const grid = createEmptyGrid();
  for (const [trackId, steps] of Object.entries(spec.tracks)) {
    const track = grid.tracks.find((t) => t.id === trackId);
    if (!track || !steps) continue;
    for (const step of steps) {
      if (step >= 0 && step < STEPS) {
        track.pattern[step] = "sanity-author";
      }
    }
  }
  if (spec.keys) {
    grid.keys.notes = spec.keys.map((n) => ({
      step: n.step,
      pitch: n.pitch,
      by: "sanity-author",
    }));
  }
  return grid;
}

/** Evaluates all 10 sanity beats with `scoreSide()` and assigns algorithm ranks (1 = highest). */
export function evaluateSanityBeats(
  specs: readonly SanityBeatSpec[] = SANITY_BEATS,
  themes: readonly Theme[] = THEME_POOL,
): SanityBeatResult[] {
  const byTitle = new Map(themes.map((t) => [t.title, t]));

  const raw = specs.map((spec) => {
    const theme = byTitle.get(spec.themeTitle);
    if (!theme) {
      throw new Error(`Unknown theme "${spec.themeTitle}" in sanity beat #${spec.id}`);
    }
    const grid = buildGridFromSpec(spec);
    const score = scoreSide(grid, theme, spec.bpm);
    return { spec, theme, grid, score, algoRank: 0 };
  });

  const sorted = [...raw].sort((a, b) => b.score.algorithm - a.score.algorithm);
  for (let i = 0; i < sorted.length; i += 1) {
    sorted[i]!.algoRank = i + 1;
  }

  return raw;
}

/** Formats one beat's 32-step pattern (Bar 1 + Bar 2) into a readable text grid. */
export function formatBeatPattern(spec: SanityBeatSpec): string {
  const formatBar = (set: ReadonlySet<number>, offset: number, mark: string): string => {
    const cells = Array.from({ length: STEPS_PER_BAR }, (_, i) =>
      set.has(offset + i) ? mark : ".",
    );
    return [
      cells.slice(0, 4).join(" "),
      cells.slice(4, 8).join(" "),
      cells.slice(8, 12).join(" "),
      cells.slice(12, 16).join(" "),
    ].join(" | ");
  };

  const lines: string[] = [
    `#${spec.id} ${spec.name} (${spec.themeTitle}, ${spec.bpm} BPM) — ${spec.styleNote}`,
    `  bar1  1 2 3 4 | 5 6 7 8 | 9 . . . | 13 . . 16   ||   bar2  17 . . . | 21 . . . | 25 . . . | 29 . . 32`,
  ];

  for (const [trackId, steps] of Object.entries(spec.tracks)) {
    if (!steps || steps.length === 0) continue;
    const set = new Set(steps);
    lines.push(
      `  ${trackId.padEnd(5)} ${formatBar(set, 0, "X")}   ||   ${formatBar(set, STEPS_PER_BAR, "X")}`,
    );
  }

  if (spec.keys && spec.keys.length > 0) {
    const set = new Set(spec.keys.map((n) => n.step));
    lines.push(`  keys  ${formatBar(set, 0, "K")}   ||   ${formatBar(set, STEPS_PER_BAR, "K")}`);
  }

  return lines.join("\n");
}
