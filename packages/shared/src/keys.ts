import { KEYS_MAX_NOTES_PER_STEP, KEYS_SCALE, STEPS } from "./constants.js";
import type { Note } from "./model.js";

/** Pure helpers for the keys piano roll (plan §2.4). No DOM, Node or Tone.js. */

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;

/** Whether `pitch` is a row of the keys piano roll. */
export function isScalePitch(pitch: number): boolean {
  return (KEYS_SCALE as readonly number[]).includes(pitch);
}

/** The nearest scale pitch to `pitch` (ties go to the lower note), clamped to the range. */
export function snapToScale(pitch: number): number {
  let best: number = KEYS_SCALE[0];
  for (const candidate of KEYS_SCALE) {
    if (Math.abs(candidate - pitch) < Math.abs(best - pitch)) best = candidate;
  }
  return best;
}

/** Scientific pitch name for a MIDI note, e.g. 60 → "C4". */
export function pitchName(pitch: number): string {
  const name = NOTE_NAMES[((pitch % 12) + 12) % 12]!;
  return `${name}${Math.floor(pitch / 12) - 1}`;
}

/** The notes on one step, low to high. */
export function notesAt(notes: readonly Note[], step: number): Note[] {
  return notes.filter((n) => n.step === step).sort((a, b) => a.pitch - b.pitch);
}

/** Whether a note sits at (step, pitch). */
export function hasNote(notes: readonly Note[], step: number, pitch: number): boolean {
  return notes.some((n) => n.step === step && n.pitch === pitch);
}

export type NoteEdit = { step: number; pitch: number; on: boolean; by: string };

/**
 * Result of turning a note on or off: `changed` with the new notes, `unchanged` when the
 * note was already in that state, or `full` when the step already holds the most notes.
 */
export type SetNoteResult =
  { kind: "changed"; notes: Note[] } | { kind: "unchanged" } | { kind: "full" };

/** Turns one note on or off without mutating `notes`. Turning a note on records its author. */
export function setNote(notes: readonly Note[], { step, pitch, on, by }: NoteEdit): SetNoteResult {
  const exists = hasNote(notes, step, pitch);
  if (on === exists) return { kind: "unchanged" };
  if (!on) {
    return { kind: "changed", notes: notes.filter((n) => !(n.step === step && n.pitch === pitch)) };
  }
  if (notesAt(notes, step).length >= KEYS_MAX_NOTES_PER_STEP) return { kind: "full" };
  return { kind: "changed", notes: [...notes, { step, pitch, by }] };
}

/** The melody played backwards: a note on step s moves to 15 - s (Chaos Mirror, plan §2.4). */
export function mirrorNotes(notes: readonly Note[]): Note[] {
  return notes.map((n) => ({ ...n, step: STEPS - 1 - n.step }));
}

/**
 * Step occupancy like a drum pattern: for each of the 16 steps, the author of its lowest
 * note or null. Used to score keys like any other track (plan §7).
 */
export function keysPattern(notes: readonly Note[]): (string | null)[] {
  return Array.from({ length: STEPS }, (_, step) => notesAt(notes, step)[0]?.by ?? null);
}
