import type {
  MatchResultsPayload,
  MatchStartedPayload,
  PhaseChangedPayload,
  RevealPlayPayload,
  Side,
  VoteProgressPayload,
} from "@beatroom/shared";
import { useStore } from "zustand";
import { createStore, type StoreApi } from "zustand/vanilla";
import {
  INITIAL_MATCH,
  hydrateMatch,
  matchResults,
  matchStarted,
  phaseChanged,
  revealPlayed,
  voteProgress,
  type MatchState,
  type RoomMatch,
} from "./matchState";

/** Challenge intents (plan §10.3); the socket client emits them with the EVENTS constants. */
export type MatchIntent =
  | { kind: "chooseSide"; side: Side }
  | { kind: "setReady"; ready: boolean }
  | { kind: "castVote"; side: Side }
  | { kind: "rematch" };

export interface MatchActions {
  receiveMatchStarted: (event: MatchStartedPayload) => void;
  receivePhaseChanged: (event: PhaseChangedPayload) => void;
  receiveRevealPlay: (event: RevealPlayPayload) => void;
  receiveVoteProgress: (event: VoteProgressPayload) => void;
  receiveMatchResults: (event: MatchResultsPayload) => void;
  /** room-state's `match`; undefined outside Duel and Team Battle. */
  hydrate: (match: RoomMatch | undefined) => void;
  /** Back to the initial state: before a join, after leaving. */
  reset: () => void;
  chooseSide: (side: Side) => void;
  setReady: (ready: boolean) => void;
  castVote: (side: Side) => void;
  rematch: () => void;
  /** Where intents go from now on: the socket client registers itself. */
  setSender: (send: (intent: MatchIntent) => void) => void;
}

export type MatchStore = MatchState & MatchActions;

export interface MatchStoreDeps {
  send?: (intent: MatchIntent) => void;
}

/**
 * The match store (#41, guide §6.2): phase, theme, deadlines, reveals, votes and results,
 * changed only by the server's challenge events (guide §6.3: nothing in a match is
 * optimistic). Intents only go out; the phase, the seats, the tallies and the scores
 * change when the server answers.
 */
export function createMatchStore({
  send: initialSend = () => {},
}: MatchStoreDeps = {}): StoreApi<MatchStore> {
  let send = initialSend;
  return createStore<MatchStore>()((set, get) => ({
    ...INITIAL_MATCH,
    receiveMatchStarted: (event) => set((s) => matchStarted(s, event)),
    receivePhaseChanged: (event) => set((s) => phaseChanged(s, event)),
    receiveRevealPlay: (event) => set((s) => revealPlayed(s, event)),
    receiveVoteProgress: (event) => set((s) => voteProgress(s, event)),
    receiveMatchResults: (event) => set((s) => matchResults(s, event)),
    hydrate: (match) => set((s) => hydrateMatch(s, match)),
    reset: () => set(INITIAL_MATCH),
    chooseSide: (side) => send({ kind: "chooseSide", side }),
    setReady: (ready) => send({ kind: "setReady", ready }),
    castVote: (side) => {
      if (get().myVote !== null) return;
      // Only locks this spectator's buttons after one click, like a submit button. It is
      // not an optimistic tally: the counts change only from vote-progress, and the
      // server alone decides whether the vote counts (one per spectator, while open).
      set({ myVote: side });
      send({ kind: "castVote", side });
    },
    rematch: () => send({ kind: "rematch" }),
    setSender: (next) => {
      send = next;
    },
  }));
}

/** The app's match store. The audio follows it outside React (audio/index.ts). */
export const matchStore = createMatchStore();

/** React hook: always pass a narrow selector. */
export function useMatchStore<T>(selector: (state: MatchStore) => T): T {
  return useStore(matchStore, selector);
}

export const selectPhase = (s: MatchStore) => s.phase;
export const selectPhaseEndsAt = (s: MatchStore) => s.phaseEndsAt;
export const selectTheme = (s: MatchStore) => s.theme;
export const selectConstraints = (s: MatchStore) => s.constraints;
export const selectBuildEndsAt = (s: MatchStore) => s.buildEndsAt;
export const selectVotes = (s: MatchStore) => s.votes;
export const selectMyVote = (s: MatchStore) => s.myVote;
export const selectReveals = (s: MatchStore) => s.reveals;
export const selectResults = (s: MatchStore) => s.results;
