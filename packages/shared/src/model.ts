import {
  DEFAULT_EFFECTS,
  DEFAULT_VOLUME,
  KEYS_TRACK_ID,
  STEPS,
  TRACK_IDS,
  type MIX_TRACK_IDS,
  type GRID_IDS,
  type MODES,
  type PHASES,
  type ROLES,
  type SIDES,
} from "./constants.js";
import type { AvatarChoice } from "./auth.js";

export type Mode = (typeof MODES)[number];
export type MatchMode = "duel" | "team";
export type GridId = (typeof GRID_IDS)[number];
export type Side = (typeof SIDES)[number];
export type Role = (typeof ROLES)[number];
export type TrackId = (typeof TRACK_IDS)[number];
/** A drum track or the keys track: anything that can be mixed, owned or frozen. */
export type MixTrackId = (typeof MIX_TRACK_IDS)[number];
export type Phase = (typeof PHASES)[number];

export type TrackEffects = {
  filterFreq: number;
  reverbWet: number;
  delayWet: number;
};

/** Single instrument row in a 32-step grid (plan §9.1). */
export type Track = {
  id: TrackId;
  /** Public audio sample path, e.g. "/samples/kick.wav". */
  sample: string;
  /** Length STEPS (32); stores the userId who placed each step or null when empty. */
  pattern: (string | null)[];
  /** Volume in dB (-40 to 6). */
  volume: number;
  muted: boolean;
  effects: TrackEffects;
};

/** Partial update sent via set-track (plan §10.2). */
export type TrackPatch = {
  volume?: number;
  muted?: boolean;
  effects?: Partial<TrackEffects>;
};

/** One note in the keys piano roll (plan §9.1). */
export type Note = {
  /** 0 to STEPS - 1. */
  step: number;
  /** MIDI note number on KEYS_SCALE. */
  pitch: number;
  /** userId who placed the note. */
  by: string;
};

/** The melody track: sparse notes plus the same mix as a drum track (plan §2.4, §9.1). */
export type KeysTrack = {
  id: typeof KEYS_TRACK_ID;
  /** At most KEYS_MAX_NOTES_PER_STEP per step, no duplicate (step, pitch). */
  notes: Note[];
  volume: number;
  muted: boolean;
  effects: TrackEffects;
};

export type Grid = {
  /** The six drum and sample tracks. */
  tracks: Track[];
  /** The melody (plan §2.4). */
  keys: KeysTrack;
};

/** Persisted room document (MongoDB `rooms`, plan §9.1). */
export type Room = {
  /** 6-character room code, e.g. "k7x2mq". */
  _id: string;
  mode: Mode;
  maxPlayers: 2 | 4;
  bpm: number;
  /** jam/chaos: { main }; duel/team: { A, B } (filtered per user in snapshots). */
  grids: Partial<Record<GridId, Grid>>;
  version: number;
  finished?: FinishedRecord;
  createdAt: Date;
  updatedAt: Date;
};

/** Public participant info broadcast in presence and room-state snapshots (plan §9.3). */
export type User = {
  id: string;
  nickname: string;
  color: string;
  role: Role;
  side?: Side;
  ready?: boolean;
  /** A signed-in seat's profile picture, copied from the account on join (plan §2.8). */
  avatar?: AvatarChoice;
};

/** Synchronized playback transport state (plan §8, §9.3). */
/** Set once by finish-work (plan §2.6); the room is locked afterwards. */
export type FinishedRecord = {
  name: string;
  /** Server ms. */
  finishedAt: number;
  /** userId of the player who finished it. */
  by: string;
  /** Beat review (plan §7). Missing on records finished before #141. */
  review?: BeatReview;
  /**
   * Server only: the accounts in the room as players when it was finished, for profile
   * records (plan §2.8). Never in snapshots or `work-finished`.
   */
  accountIds?: string[];
};

/** A finished record as clients see it (snapshots, `work-finished`). */
export type PublicFinishedRecord = Omit<FinishedRecord, "accountIds" | "review"> & {
  review: BeatReview;
};

/** The beat review's ratings, in display order (plan §7). */
export const REVIEW_CATEGORIES = ["groove", "variety", "melody", "energy"] as const;
export type ReviewCategory = (typeof REVIEW_CATEGORIES)[number];

export type ReviewRating = {
  value: 1 | 2 | 3 | 4 | 5;
  /** One line built from the numbers behind the rating. */
  reason: string;
};

/** Feedback only (plan §7): never part of Score, never read by scoring. */
export type BeatReview = {
  /** 2–4 sentences. */
  text: string;
  ratings: Record<ReviewCategory, ReviewRating>;
};

export type TransportState = {
  playing: boolean;
  /** Server timestamp in ms when playback started or is scheduled to start; null when stopped. */
  startAt: number | null;
};

/** Round constraint drawn with a challenge theme (plan §9.2). */
export type Constraint =
  | { kind: "maxTracks"; value: number }
  | { kind: "requireStep"; trackId: MixTrackId; steps: number[] }
  | { kind: "forbidTrack"; trackId: MixTrackId };

export type Theme = {
  title: string;
  bpm: number;
  constraints: Constraint[];
};

/** Deterministic algorithmic + spectator vote score breakdown (plan §7, §9.2). */
export type Score = {
  groove: number;
  density: number;
  syncopation: number;
  variety: number;
  theme: number;
  algorithm: number;
  vote: number;
  final: number;
};

export type MatchSideResult = {
  players: string[];
  finalGrid: Grid;
  score: Score;
  /** Account ids of the side's signed-in players, sorted (plan §9.2, #175). Missing on older matches. */
  accountIds?: string[];
  /** The Elo change each account on this side got (plan §7). Absent when the match was not rated. */
  ratingChange?: number;
};

/** Persisted completed match document (MongoDB `matches`, plan §9.2). */
export type Match = {
  _id: string;
  roomCode: string;
  mode: MatchMode;
  theme: Theme;
  sides: {
    A: MatchSideResult;
    B: MatchSideResult;
  };
  votes: { A: number; B: number };
  winner: Side;
  judgeComment: string;
  playedAt: Date;
};

/** Chaos mode random event identifiers (plan §2.3, §6.7). */
export type ChaosEventType = "tempoShift" | "trackSwap" | "freeze" | "mirror" | "muteRoulette";

/** Returns the grid IDs that exist for a given game mode (plan §9.1). */
export function gridIdsForMode(mode: Mode): readonly GridId[] {
  return mode === "duel" || mode === "team" ? (["A", "B"] as const) : (["main"] as const);
}

/** Creates one empty track with default mix/effects and a 32-step null pattern (plan §9.1). */
export function createEmptyTrack(id: TrackId): Track {
  return {
    id,
    sample: `/samples/${id}.wav`,
    pattern: Array<string | null>(STEPS).fill(null),
    volume: DEFAULT_VOLUME,
    muted: false,
    effects: { ...DEFAULT_EFFECTS },
  };
}

/** Creates an empty keys track with default mix/effects and no notes (plan §9.1). */
export function createEmptyKeysTrack(): KeysTrack {
  return {
    id: KEYS_TRACK_ID,
    notes: [],
    volume: DEFAULT_VOLUME,
    muted: false,
    effects: { ...DEFAULT_EFFECTS },
  };
}

/** Creates a fresh empty grid containing all built-in tracks with independent arrays. */
export function createEmptyGrid(): Grid {
  return {
    tracks: TRACK_IDS.map(createEmptyTrack),
    keys: createEmptyKeysTrack(),
  };
}
