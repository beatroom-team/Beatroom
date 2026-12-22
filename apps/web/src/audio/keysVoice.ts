/**
 * The keys track's voice (plan §2.4): a multi-sampled Salamander Grand Piano (Yamaha C5)
 * `Tone.Sampler` covering C3–B4 with one real recording every minor third (at most 1
 * semitone of pitch-shift per note). Plain settings kept here so they are easy to tune.
 */

/** Multi-sample Salamander Grand Piano notes spanning Beatroom's C3–B4 piano roll. */
export const KEYS_PIANO_URLS: Readonly<Record<string, string>> = {
  C3: "/samples/piano/C3.mp3",
  "D#3": "/samples/piano/Ds3.mp3",
  "F#3": "/samples/piano/Fs3.mp3",
  A3: "/samples/piano/A3.mp3",
  C4: "/samples/piano/C4.mp3",
  "D#4": "/samples/piano/Ds4.mp3",
  "F#4": "/samples/piano/Fs4.mp3",
  A4: "/samples/piano/A4.mp3",
  C5: "/samples/piano/C5.mp3",
};

/** How long each keys note rings, in Tone notation: an eighth note. */
export const KEYS_NOTE_DURATION = "8n";

/** Preview notes from a click in the piano roll: short, so quick clicks don't pile up. */
export const KEYS_PREVIEW_SEC = 0.35;

/** Velocity of keys notes, 0–1; 3-note chords stay rich and clean with the master bus. */
export const KEYS_VELOCITY = 0.9;

/** Sampler voice level in dB so real piano chords sit right alongside the kick & snare. */
export const KEYS_VOICE_DB = -3;

/** Instant hammer attack (0 s) and crisp damper release (180 ms) so staccato chords stay tight. */
export const KEYS_ATTACK_SEC = 0;
export const KEYS_RELEASE_SEC = 0.18;

/** Master bus glue compression + safety brickwall limiter (zero UI changes). */
export const MASTER_COMPRESSOR_OPTIONS = {
  threshold: -14,
  ratio: 3,
  attack: 0.01,
  release: 0.15,
  knee: 6,
} as const;
export const MASTER_LIMITER_DB = -1;
