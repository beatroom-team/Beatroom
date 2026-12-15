/**
 * The keys track's voice (plan §2.4): a soft synth piano, no samples. Plain settings for
 * `Tone.PolySynth(Tone.Synth, …)`, kept here so they are easy to tune and test.
 */

/** How long each keys note rings, in Tone notation: an eighth, so steps slightly overlap. */
export const KEYS_NOTE_DURATION = "8n";

/** Preview notes from a click in the piano roll: short, so quick clicks don't pile up. */
export const KEYS_PREVIEW_SEC = 0.35;

/** Velocity of keys notes, 0–1; chords of three stay below clipping with the voice gain. */
export const KEYS_VELOCITY = 0.7;

/** PolySynth voice level in dB, below the drums so melody sits behind the beat by default. */
export const KEYS_VOICE_DB = -10;

/** Triangle with a fast attack and a decaying tail: close enough to an electric piano. */
export const KEYS_SYNTH_OPTIONS = {
  oscillator: { type: "triangle" },
  envelope: { attack: 0.005, decay: 0.35, sustain: 0.2, release: 0.8 },
} as const;
