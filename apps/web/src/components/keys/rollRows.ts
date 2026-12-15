import { KEYS_SCALE, STEPS, pitchName, type Note } from "@beatroom/shared";

/** Pure helpers for the piano roll (plan §2.4). No React here. */

/** The rows top to bottom: highest pitch first, like a piano roll. */
export const ROLL_PITCHES: readonly number[] = [...KEYS_SCALE].reverse();

/** True for the C at the start of each octave, where the roll draws a divider. */
export function isOctaveStart(pitch: number): boolean {
  return pitch % 12 === 0;
}

/** A row's author per step (null when empty), for one pitch. */
export function rowAuthors(notes: readonly Note[], pitch: number): (string | null)[] {
  const authors = Array<string | null>(STEPS).fill(null);
  for (const note of notes) {
    if (note.pitch === pitch && note.step >= 0 && note.step < STEPS) authors[note.step] = note.by;
  }
  return authors;
}

/** Accessible row name, e.g. "C4". */
export const rowName = pitchName;

/**
 * True when a black key sits between this pitch and the next white key up (C, D, F, G
 * and A). The roll is locked to C major, so black keys are drawn on its keyboard but
 * have no rows of their own.
 */
export function blackKeyAbove(pitch: number): boolean {
  return [0, 2, 5, 7, 9].includes(((pitch % 12) + 12) % 12);
}
