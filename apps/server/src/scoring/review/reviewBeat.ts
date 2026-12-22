import type { BeatReview, Grid, ReviewRating } from "@beatroom/shared";
import { ENERGY_LINES, PRAISE, TIPS, type Band, type GradedCategory } from "./phrases.js";
import { rateBeat } from "./ratings.js";
import { beatSeed, seededRng } from "./seed.js";

/** Ties for the best rating go to the first of these (plan §7). */
const GRADED: readonly GradedCategory[] = ["groove", "variety", "melody"];

function bandOf(value: ReviewRating["value"]): Band {
  if (value <= 2) return "low";
  return value === 3 ? "mid" : "high";
}

function pick(rng: () => number, phrases: readonly string[]): string {
  return phrases[Math.floor(rng() * phrases.length)]!;
}

/**
 * Reviews a finished beat (plan §7, #141): four ratings with reasons, and 2–3 sentences:
 * praise for the best rating, a tip for the weakest unless it is 4 or higher, and a line
 * about the energy. An algorithm, not an AI. Feedback only: nothing reads it back.
 */
export function reviewBeat(grid: Grid, bpm: number, rng: () => number): BeatReview {
  const ratings = rateBeat(grid, bpm);
  let best = GRADED[0]!;
  let weakest = GRADED[0]!;
  for (const category of GRADED) {
    if (ratings[category].value > ratings[best].value) best = category;
    // `<=`: ties go to the last one, so the praise and the tip never share a category.
    if (ratings[category].value <= ratings[weakest].value) weakest = category;
  }

  const sentences = [pick(rng, PRAISE[best][bandOf(ratings[best].value)])];
  const tipBand = bandOf(ratings[weakest].value);
  if (tipBand !== "high") sentences.push(pick(rng, TIPS[weakest][tipBand]));
  sentences.push(pick(rng, ENERGY_LINES[bandOf(ratings.energy.value)]));
  return { text: sentences.join(" "), ratings };
}

/** The review of a record: seeded by the beat itself, so the same beat always gets the same one. */
export function reviewRecord(grid: Grid, bpm: number): BeatReview {
  return reviewBeat(grid, bpm, seededRng(beatSeed(grid, bpm)));
}
