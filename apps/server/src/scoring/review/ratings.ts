import {
  KEYS_SCALE,
  notesAt,
  STEPS,
  type BeatReview,
  type Grid,
  type ReviewRating,
  type TrackId,
} from "@beatroom/shared";
import { SCORING_CONFIG } from "../config.js";
import { scoreGroove } from "../criteria/groove.js";
import { activeTracksOf, isStepOn, scoredTracksOf } from "../criteria/helpers.js";
import { scoreSyncopation } from "../criteria/syncopation.js";
import { scoreVariety } from "../criteria/variety.js";

/**
 * The beat review's four ratings and their reasons (plan §7). Pure, and feedback only:
 * they read the scoring criteria, and no score ever reads them.
 */

/** Melody thresholds (plan §7). */
const MELODY = {
  notes: { min: 4, max: 24 },
  distinctPitches: 3,
  rangeScaleSteps: 4,
  averageJump: { min: 1, max: 3 },
  /** Empty steps between two notes that count as leaving space. */
  restSteps: 2,
} as const;

const ENERGY = { hitsWeight: 0.6, tempoWeight: 0.4, slowestBpm: 60, bpmSpan: 120 } as const;

const TRACK_NAMES: Record<TrackId, string> = {
  kick: "Kick",
  snare: "Snare",
  hat: "Hi-hat",
  clap: "Clap",
  bass: "Bass",
  synth: "Synth",
};

/** Turns a 0–1 share into a 1–5 rating. */
function toRating(share: number): ReviewRating["value"] {
  const value = 1 + Math.round(4 * Math.min(1, Math.max(0, share)));
  return value as ReviewRating["value"];
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "1", "1 and 9", "1, 5 and 9". */
function listOf(items: readonly (string | number)[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const hitsOf = (pattern: readonly (string | null)[]) => pattern.filter((s) => s !== null).length;

export function rateGroove(grid: Grid): ReviewRating {
  const { weights, groove } = SCORING_CONFIG;
  const share =
    (scoreGroove(grid) + scoreSyncopation(grid)) / (weights.groove + weights.syncopation);

  const tracks = scoredTracksOf(grid);
  // The first bar's strong beats, as the groove criterion reads them; steps shown from 1.
  const describe = (id: "kick" | "snare" | "clap", beats: readonly number[]): string | null => {
    const track = tracks.find((t) => t.id === id);
    if (!track || track.muted) return null;
    const hits = hitsOf(track.pattern);
    if (hits / STEPS > groove.maxTrackDensity) return `${id} on ${hits} of ${STEPS} steps`;
    const on = beats.filter((i) => isStepOn(track, i)).map((i) => i + 1);
    return on.length > 0 ? `${id} on ${listOf(on)}` : null;
  };

  const active = activeTracksOf(grid);
  if (active.length === 0) return { value: toRating(share), reason: "No beat to groove to yet" };

  const kick = describe("kick", groove.downbeats) ?? "no kick on the strong beats";
  const backbeat =
    [describe("snare", groove.backbeats), describe("clap", groove.backbeats)]
      .filter((part) => part !== null)
      .join(", ") || "no snare or clap on 5 or 13";
  const total = active.reduce((sum, t) => sum + hitsOf(t.pattern), 0);
  const offbeat = active.reduce(
    (sum, t) => sum + t.pattern.filter((s, i) => s !== null && i % 2 === 1).length,
    0,
  );
  const percent = Math.round((100 * offbeat) / total);
  return {
    value: toRating(share),
    reason: capitalize(`${kick}, ${backbeat}, ${percent}% of hits offbeat`),
  };
}

export function rateVariety(grid: Grid): ReviewRating {
  const active = activeTracksOf(grid);
  const patterns = new Set(
    active.map((t) => t.pattern.map((s) => (s === null ? "0" : "1")).join("")),
  ).size;
  const total = scoredTracksOf(grid).length;
  const rated = toRating(scoreVariety(grid) / SCORING_CONFIG.weights.variety);
  return {
    // The criterion gives a lone track full "all distinct" points, so cap by distinct patterns:
    // one pattern is a 1 (plan §7), and four or more keep the criterion's rating.
    value: Math.max(1, patterns < 4 ? Math.min(rated, patterns) : rated) as ReviewRating["value"],
    reason:
      active.length === 0
        ? `None of the ${total} tracks active`
        : `${active.length} of ${total} tracks active, ${plural(patterns, "different pattern")}`,
  };
}

export function rateMelody(grid: Grid): ReviewRating {
  const { notes, muted } = grid.keys;
  if (notes.length === 0) return { value: 1, reason: "No keys notes" };
  // Like every criterion, a muted track counts as silent.
  if (muted) return { value: 1, reason: "Keys are muted" };

  const steps = [...new Set(notes.map((n) => n.step))].sort((a, b) => a - b);
  const scaleIndex = (pitch: number) => (KEYS_SCALE as readonly number[]).indexOf(pitch);
  // The melody line is the top note of each step; chords below it don't count as jumps.
  const line = steps.map((step) => scaleIndex(notesAt(notes, step).at(-1)!.pitch));
  const jumps = line.slice(1).map((index, i) => Math.abs(index - line[i]!));
  const averageJump =
    jumps.length > 0 ? jumps.reduce((sum, jump) => sum + jump, 0) / jumps.length : null;

  const indexes = notes.map((n) => scaleIndex(n.pitch));
  const range = Math.max(...indexes) - Math.min(...indexes);
  const pitches = new Set(indexes).size;
  const hasChord = steps.length < notes.length;
  const hasRest = steps.some((step, i) => i > 0 && step - steps[i - 1]! - 1 >= MELODY.restSteps);

  const points = [
    notes.length >= MELODY.notes.min && notes.length <= MELODY.notes.max,
    pitches >= MELODY.distinctPitches,
    range >= MELODY.rangeScaleSteps,
    averageJump !== null &&
      averageJump >= MELODY.averageJump.min &&
      averageJump <= MELODY.averageJump.max,
    hasChord || hasRest,
  ].filter(Boolean).length;

  let motion = "";
  if (averageJump !== null) {
    if (averageJump === 0) motion = ", staying on one note";
    else if (averageJump < MELODY.averageJump.min) motion = ", barely moving";
    else if (averageJump <= 2) motion = ", mostly stepwise";
    else if (averageJump <= MELODY.averageJump.max) motion = ", with small leaps";
    else motion = ", with big leaps";
  }
  return {
    value: Math.min(5, 1 + points) as ReviewRating["value"],
    reason: `${plural(notes.length, "note")} over ${plural(pitches, "pitch", "pitches")}${motion}`,
  };
}

/** A level, not a grade: a 1 is not worse than a 5. */
export function rateEnergy(grid: Grid, bpm: number): ReviewRating {
  const hits = grid.tracks.map((t) => (t.muted ? 0 : hitsOf(t.pattern)));
  const total = hits.reduce((sum, n) => sum + n, 0);
  const hitsPerStep = total / (STEPS * grid.tracks.length);
  const tempo = (bpm - ENERGY.slowestBpm) / ENERGY.bpmSpan;
  const value = toRating(ENERGY.hitsWeight * hitsPerStep + ENERGY.tempoWeight * tempo);
  if (total === 0) return { value, reason: `No drum hits at ${bpm} BPM` };

  const busiest = Math.max(...hits);
  const track = grid.tracks[hits.indexOf(busiest)]!;
  return {
    value,
    reason: `${TRACK_NAMES[track.id]} on ${busiest} of ${STEPS} steps at ${bpm} BPM`,
  };
}

export function rateBeat(grid: Grid, bpm: number): BeatReview["ratings"] {
  return {
    groove: rateGroove(grid),
    variety: rateVariety(grid),
    melody: rateMelody(grid),
    energy: rateEnergy(grid, bpm),
  };
}
