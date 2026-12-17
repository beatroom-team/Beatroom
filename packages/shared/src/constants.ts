/** Steps in one loop: two bars of sixteenth notes (plan §2, §9.1). */
export const STEPS = 32;
/** Sixteenth-note steps in one 4/4 bar. */
export const STEPS_PER_BAR = 16;

/** Allowed tempo range in BPM (plan §9.1). */
export const BPM_MIN = 60;
export const BPM_MAX = 180;
export const DEFAULT_BPM = 120;

/** Track volume range in dB (plan §9.1). */
export const VOLUME_MIN = -40;
export const VOLUME_MAX = 6;
export const DEFAULT_VOLUME = 0;

/** Per-track effect ranges (plan §9.1): low-pass cutoff in Hz, reverb/delay send level 0–1. */
export const FILTER_MIN_HZ = 80;
export const FILTER_MAX_HZ = 18_000;
export const WET_MIN = 0;
export const WET_MAX = 1;

/** Default per-track effect settings (plan §9.1). */
export const DEFAULT_EFFECTS = {
  filterFreq: 18_000,
  reverbWet: 0,
  delayWet: 0,
} as const;

/** All supported game modes (plan §2, §9.1). */
export const MODES = ["jam", "duel", "team", "chaos"] as const;

/** Grid identifiers (plan §9.1): jam/chaos use "main"; duel/team use "A" and "B". */
export const GRID_IDS = ["main", "A", "B"] as const;

/** Competitive sides in Duel and Team Battle (plan §2.2, §9.1). */
export const SIDES = ["A", "B"] as const;

/** Room participant roles (plan §2, §9.3). */
export const ROLES = ["player", "spectator"] as const;

/** Built-in track identifiers in order (plan §9.1). */
export const TRACK_IDS = ["kick", "snare", "hat", "clap", "bass", "synth"] as const;

/** Match state machine phases (plan §6.4, §9.3). */
export const PHASES = ["lobby", "themeDraw", "build", "reveal", "voting", "results"] as const;

/** Maximum player slots per mode; spectators are unlimited (plan §2, §9.1). */
export const MAX_PLAYERS = {
  jam: 2,
  duel: 2,
  team: 4,
  chaos: 4,
} as const satisfies Record<(typeof MODES)[number], 2 | 4>;

/** Fixed server-driven match phase durations in milliseconds (plan §2.2, §6.4). */
export const PHASE_DURATIONS_MS = {
  themeDraw: 5_000,
  build: 180_000,
  voting: 30_000,
} as const;

/** Fewest loops each side plays during Reveal (plan §2.2, §6.5). */
export const REVEAL_LOOPS = 2;

/** Each side plays whole loops for at least this long during Reveal (plan §2.2, §6.5). */
export const REVEAL_MIN_SIDE_MS = 15_000;

/** Grace period before a mid-match disconnect triggers forfeit/reset (plan §6.4, §15). */
export const RECONNECT_GRACE_MS = 30_000;

/** Chaos mode timing parameters in milliseconds (plan §2.3, §6.7). */
export const CHAOS_ROUND_MS = 300_000;
export const CHAOS_EVENT_MIN_MS = 25_000;
export const CHAOS_EVENT_MAX_MS = 35_000;
export const CHAOS_EFFECT_DURATION_MS = 10_000;

/** Lead time added to serverNow when scheduling synchronized playback (plan §6.6). */
export const PLAY_SCHEDULE_LEAD_MS = 300;

/** Persistence debounce and idle eviction intervals in milliseconds (plan §6.9). */
export const PERSIST_DEBOUNCE_MS = 3_000;
export const ROOM_IDLE_EVICT_MS = 600_000;

/** Length of generated lowercase alphanumeric room codes (guide §5.3). */
export const ROOM_CODE_LENGTH = 6;

/** Track id of the melody track that sits next to the drum tracks (plan §2.4, §9.1). */
export const KEYS_TRACK_ID = "keys";

/** Every track a player can mix, own or freeze: the drum tracks plus keys (plan §9.1). */
export const MIX_TRACK_IDS = [...TRACK_IDS, KEYS_TRACK_ID] as const;

/** The keys scale: C major from C3 to B4, as MIDI note numbers, low to high (plan §2.4). */
export const KEYS_SCALE = [48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69, 71] as const;

/** At most this many keys notes on one step, so chords stay simple (plan §2.4). */
export const KEYS_MAX_NOTES_PER_STEP = 3;
