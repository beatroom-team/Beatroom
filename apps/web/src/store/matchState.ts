/**
 * Match state and its pure rules (#41, guide §6.2): what Duel and Team Battle screens read,
 * built only from the server's challenge events (plan §10.3) and room-state. Nothing here
 * is optimistic (guide §6.3), and no score, winner or vote share is ever computed: they
 * are kept exactly as the server sent them. Times are server ms (plan §8).
 */
import type {
  Constraint,
  MatchResultsPayload,
  MatchStartedPayload,
  Phase,
  PhaseChangedPayload,
  RevealPlayPayload,
  RoomStatePayload,
  Side,
  Theme,
  VoteProgressPayload,
} from "@beatroom/shared";

export interface MatchState {
  phase: Phase;
  /** When the current phase ends (server ms); null for reveal and results. */
  phaseEndsAt: number | null;
  theme: Theme | null;
  /** Players only (match-started); spectators never get them. */
  constraints: Constraint[] | null;
  buildEndsAt: number | null;
  votes: { A: number; B: number };
  /** The side this spectator voted for, to lock the buttons; never counted here. */
  myVote: Side | null;
  /** reveal-play payloads as received, by side. */
  reveals: Partial<Record<Side, RevealPlayPayload>>;
  results: MatchResultsPayload | null;
}

export type RoomMatch = NonNullable<RoomStatePayload["match"]>;

const NO_VOTES = { A: 0, B: 0 } as const;

export const INITIAL_MATCH: MatchState = {
  phase: "lobby",
  phaseEndsAt: null,
  theme: null,
  constraints: null,
  buildEndsAt: null,
  votes: NO_VOTES,
  myVote: null,
  reveals: {},
  results: null,
};

/** match-started: the drawn theme, the players' constraints and when Build ends. */
export function matchStarted(state: MatchState, event: MatchStartedPayload): MatchState {
  return {
    ...state,
    theme: event.theme,
    constraints: event.constraints ?? null,
    buildEndsAt: event.buildEndsAt,
    myVote: null,
    reveals: {},
    results: null,
  };
}

/** phase-changed: the server's phase and deadline; entering a phase drops stale data. */
export function phaseChanged(
  state: MatchState,
  { phase, endsAt }: PhaseChangedPayload,
): MatchState {
  const next = { ...state, phase, phaseEndsAt: endsAt };
  switch (phase) {
    case "lobby":
      return { ...INITIAL_MATCH, phaseEndsAt: endsAt };
    case "reveal":
      return { ...next, reveals: {} };
    case "voting":
      return { ...next, votes: NO_VOTES, myVote: null };
    default:
      return next;
  }
}

/**
 * reveal-play: kept under its side. The server sends phase-changed first, but a payload
 * that arrives in another phase is still kept rather than dropped.
 */
export function revealPlayed(state: MatchState, event: RevealPlayPayload): MatchState {
  return { ...state, reveals: { ...state.reveals, [event.side]: event } };
}

/** vote-progress: the server's totals replace ours. */
export function voteProgress(state: MatchState, { A, B }: VoteProgressPayload): MatchState {
  return { ...state, votes: { A, B } };
}

/** match-results: kept exactly as sent. */
export function matchResults(state: MatchState, event: MatchResultsPayload): MatchState {
  return { ...state, results: event };
}

/**
 * room-state's `match` (join, reconnect, choose-side, set-ready, rematch). It carries no
 * constraints, reveals or results, so those (and myVote) survive only while the phase is
 * unchanged: a lobby snapshot after choose-side must not wipe them. No `match` → initial.
 */
export function hydrateMatch(state: MatchState, match: RoomMatch | undefined): MatchState {
  if (!match) return INITIAL_MATCH;
  const same = match.phase === state.phase;
  const kept = same ? state : INITIAL_MATCH;
  return {
    ...kept,
    phase: match.phase,
    phaseEndsAt: match.phaseEndsAt,
    theme: match.theme ?? null,
    votes: match.votes ? { A: match.votes.A, B: match.votes.B } : kept.votes,
    // room-state has no buildEndsAt; in Build it is the phase deadline.
    buildEndsAt: same ? state.buildEndsAt : match.phase === "build" ? match.phaseEndsAt : null,
  };
}
