import type { ErrorCode } from "./errors.js";
import type {
  BeatReview,
  ChaosEventType,
  Constraint,
  PublicFinishedRecord,
  Grid,
  GridId,
  MixTrackId,
  Mode,
  Phase,
  Score,
  Side,
  Theme,
  TrackId,
  TrackPatch,
  TransportState,
  User,
} from "./model.js";
import type {
  CastVotePayload,
  ChooseSidePayload,
  ClockPingPayload,
  CursorArea,
  FinishWorkPayload,
  CursorMovePayload,
  JoinRoomPayload,
  PlayPayload,
  RematchPayload,
  SetBpmPayload,
  SetReadyPayload,
  SetNotePayload,
  SetTrackPayload,
  StopPayload,
  ToggleStepPayload,
} from "./schemas.js";

/**
 * Single source of truth for all Socket.io event names (plan §10.2–§10.4, guide §4.1).
 * Never type event names as inline string literals in app code.
 */
export const EVENTS = {
  // All modes (plan §10.2)
  JOIN_ROOM: "join-room",
  ROOM_STATE: "room-state",
  USER_JOINED: "user-joined",
  USER_LEFT: "user-left",
  TOGGLE_STEP: "toggle-step",
  STEP_CHANGED: "step-changed",
  SET_NOTE: "set-note",
  NOTE_CHANGED: "note-changed",
  SET_BPM: "set-bpm",
  BPM_CHANGED: "bpm-changed",
  SET_TRACK: "set-track",
  TRACK_CHANGED: "track-changed",
  PLAY: "play",
  STOP: "stop",
  TRANSPORT_STARTED: "transport-started",
  TRANSPORT_STOPPED: "transport-stopped",
  CLOCK_PING: "clock-ping",
  CLOCK_PONG: "clock-pong",
  CURSOR_MOVE: "cursor-move",
  CURSOR_MOVED: "cursor-moved",
  FINISH_WORK: "finish-work",
  WORK_FINISHED: "work-finished",
  ERROR: "error",

  // Challenge modes (plan §10.3)
  CHOOSE_SIDE: "choose-side",
  SET_READY: "set-ready",
  MATCH_STARTED: "match-started",
  PHASE_CHANGED: "phase-changed",
  REVEAL_PLAY: "reveal-play",
  CAST_VOTE: "cast-vote",
  VOTE_PROGRESS: "vote-progress",
  MATCH_RESULTS: "match-results",
  REMATCH: "rematch",

  // Chaos mode (plan §10.4)
  CHAOS_STARTED: "chaos-started",
  CHAOS_EVENT: "chaos-event",
  OWNERSHIP_CHANGED: "ownership-changed",
  CHAOS_ENDED: "chaos-ended",
} as const;

export type EventName = (typeof EVENTS)[keyof typeof EVENTS];

// Server -> Client payload types (plan §10.2–§10.4)
export type RoomStatePayload = {
  code: string;
  mode: Mode;
  maxPlayers: 2 | 4;
  bpm: number;
  /** Filtered per user: opponent grid is omitted before Reveal (guide §1 rule 5). */
  grids: Partial<Record<GridId, Grid>>;
  transport: TransportState;
  users: User[];
  version: number;
  selfId: string;
  /** Present once the work is finished (plan §2.6), so late joiners land on the outcome screen. */
  finished?: PublicFinishedRecord;
  match?: {
    phase: Phase;
    phaseEndsAt: number | null;
    theme?: Theme;
    votes?: { A: number; B: number };
  };
  chaos?: {
    ownership: Record<string, MixTrackId[]>;
    frozen: Partial<Record<MixTrackId, number>>;
    roundEndsAt: number;
  };
};

export type UserPresencePayload = {
  user: User;
};

export type StepChangedPayload = {
  gridId: GridId;
  trackId: TrackId;
  step: number;
  value: boolean;
  version: number;
  by: string;
};

export type NoteChangedPayload = {
  gridId: GridId;
  step: number;
  pitch: number;
  on: boolean;
  version: number;
  by: string;
};

export type BpmChangedPayload = {
  bpm: number;
  startAt: number | null;
  version: number;
};

export type TrackChangedPayload = {
  gridId: GridId;
  trackId: MixTrackId;
  patch: TrackPatch;
  version: number;
  by: string;
};

export type TransportStartedPayload = {
  startAt: number;
  bpm: number;
};

export type TransportStoppedPayload = Record<string, never>;

export type ClockPongPayload = {
  t0: number;
  serverTime: number;
};

/** work-finished (plan §2.6): the record is named and the room is locked. */
export type WorkFinishedPayload = PublicFinishedRecord & { version: number };

export type CursorMovedPayload = {
  userId: string;
  x: number;
  y: number;
  area?: CursorArea;
  pitch?: number;
};

export type ErrorPayload = {
  code: ErrorCode;
  message: string;
};

export type MatchStartedPayload = {
  theme: Theme;
  /** The round's constraints for the players; omitted for spectators (plan §6.4). */
  constraints?: Constraint[];
  buildEndsAt: number;
};

export type PhaseChangedPayload = {
  phase: Phase;
  endsAt: number | null;
};

export type RevealPlayPayload = {
  side: Side;
  grid: Grid;
  bpm: number;
  startAt: number;
  loops: number;
};

export type VoteProgressPayload = {
  A: number;
  B: number;
};

export type MatchResultsPayload = {
  scores: Record<Side, Score>;
  winner: Side;
  judgeComment: string;
  /** Feedback only (plan §7): computed after the scores are final. */
  reviews: Record<Side, BeatReview>;
};

export type ChaosStartedPayload = {
  ownership: Record<string, MixTrackId[]>;
  roundEndsAt: number;
};

export type ChaosEventPayload = {
  type: ChaosEventType;
  params: { trackId?: MixTrackId; bpmDelta?: number };
  endsAt: number | null;
};

export type OwnershipChangedPayload = {
  ownership: Record<string, MixTrackId[]>;
};

export type ChaosEndedPayload = {
  finalGrid: Grid;
  /** Feedback only (plan §7). */
  review: BeatReview;
};

/** Typed Socket.io Client -> Server contract (guide §4.3). */
export interface ClientToServerEvents {
  [EVENTS.JOIN_ROOM]: (payload: JoinRoomPayload) => void;
  [EVENTS.TOGGLE_STEP]: (payload: ToggleStepPayload) => void;
  [EVENTS.SET_NOTE]: (payload: SetNotePayload) => void;
  [EVENTS.SET_BPM]: (payload: SetBpmPayload) => void;
  [EVENTS.SET_TRACK]: (payload: SetTrackPayload) => void;
  [EVENTS.PLAY]: (payload: PlayPayload) => void;
  [EVENTS.STOP]: (payload: StopPayload) => void;
  [EVENTS.CLOCK_PING]: (payload: ClockPingPayload) => void;
  [EVENTS.CURSOR_MOVE]: (payload: CursorMovePayload) => void;
  [EVENTS.FINISH_WORK]: (payload: FinishWorkPayload) => void;
  [EVENTS.CHOOSE_SIDE]: (payload: ChooseSidePayload) => void;
  [EVENTS.SET_READY]: (payload: SetReadyPayload) => void;
  [EVENTS.CAST_VOTE]: (payload: CastVotePayload) => void;
  [EVENTS.REMATCH]: (payload: RematchPayload) => void;
}

/** Typed Socket.io Server -> Client contract (guide §4.3). */
export interface ServerToClientEvents {
  [EVENTS.ROOM_STATE]: (payload: RoomStatePayload) => void;
  [EVENTS.USER_JOINED]: (payload: UserPresencePayload) => void;
  [EVENTS.USER_LEFT]: (payload: UserPresencePayload) => void;
  [EVENTS.STEP_CHANGED]: (payload: StepChangedPayload) => void;
  [EVENTS.NOTE_CHANGED]: (payload: NoteChangedPayload) => void;
  [EVENTS.BPM_CHANGED]: (payload: BpmChangedPayload) => void;
  [EVENTS.TRACK_CHANGED]: (payload: TrackChangedPayload) => void;
  [EVENTS.TRANSPORT_STARTED]: (payload: TransportStartedPayload) => void;
  [EVENTS.TRANSPORT_STOPPED]: (payload: TransportStoppedPayload) => void;
  [EVENTS.CLOCK_PONG]: (payload: ClockPongPayload) => void;
  [EVENTS.CURSOR_MOVED]: (payload: CursorMovedPayload) => void;
  [EVENTS.WORK_FINISHED]: (payload: WorkFinishedPayload) => void;
  [EVENTS.ERROR]: (payload: ErrorPayload) => void;
  [EVENTS.MATCH_STARTED]: (payload: MatchStartedPayload) => void;
  [EVENTS.PHASE_CHANGED]: (payload: PhaseChangedPayload) => void;
  [EVENTS.REVEAL_PLAY]: (payload: RevealPlayPayload) => void;
  [EVENTS.VOTE_PROGRESS]: (payload: VoteProgressPayload) => void;
  [EVENTS.MATCH_RESULTS]: (payload: MatchResultsPayload) => void;
  [EVENTS.CHAOS_STARTED]: (payload: ChaosStartedPayload) => void;
  [EVENTS.CHAOS_EVENT]: (payload: ChaosEventPayload) => void;
  [EVENTS.OWNERSHIP_CHANGED]: (payload: OwnershipChangedPayload) => void;
  [EVENTS.CHAOS_ENDED]: (payload: ChaosEndedPayload) => void;
}
