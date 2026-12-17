import type { Phase } from "@beatroom/shared";

export type MatchEvent =
  | "ALL_READY"
  | "THEME_DRAW_ENDED"
  | "BUILD_ENDED"
  | "REVEAL_ENDED"
  /** Reveal ended with no spectator in the room: nobody can vote (plan §6.4). */
  | "REVEAL_ENDED_NO_SPECTATORS"
  | "VOTING_ENDED"
  | "REMATCH"
  | "DISCONNECT_TIMEOUT";

const TRANSITIONS: Record<Phase, Partial<Record<MatchEvent, Phase>>> = {
  lobby: {
    ALL_READY: "themeDraw",
  },
  themeDraw: {
    THEME_DRAW_ENDED: "build",
  },
  build: {
    BUILD_ENDED: "reveal",
    DISCONNECT_TIMEOUT: "lobby",
  },
  reveal: {
    REVEAL_ENDED: "voting",
    REVEAL_ENDED_NO_SPECTATORS: "results",
  },
  voting: {
    VOTING_ENDED: "results",
  },
  results: {
    REMATCH: "lobby",
  },
};

/**
 * Pure state machine transition function for Duel and Team Battle (plan §6.4, guide §5.4).
 * Returns the next Phase if the edge is allowed, or `null` if forbidden.
 */
export function transitionPhase(current: Phase, event: MatchEvent): Phase | null {
  return TRANSITIONS[current][event] ?? null;
}
