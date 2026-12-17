import { EVENTS, PHASE_DURATIONS_MS, type MatchResultsPayload, type Phase } from "@beatroom/shared";
import { logger, type Logger } from "../logger.js";
import { applyStop } from "../clock/transport.js";
import { roomChannel } from "../rooms/channels.js";
import type { LiveRoom } from "../rooms/types.js";
import type { BeatroomIO } from "../server.js";
import type { JudgeCommentGenerator } from "../scoring/judge.js";
import { emitMatchResults } from "./results.js";
import { startRevealPlayback } from "./reveal.js";
import { transitionPhase, type MatchEvent } from "./stateMachine.js";
import { hasSpectators, resetVotes } from "./VoteCollector.js";

export type MatchPhaseHooks = {
  onPhaseEntered?: (room: LiveRoom, phase: Phase) => void;
  onMatchResults?: (room: LiveRoom, results: MatchResultsPayload) => void;
};

export type MatchManagerOptions = {
  now?: () => number;
  log?: Logger;
  hooks?: MatchPhaseHooks;
  generateJudgeComment?: JudgeCommentGenerator;
};

/**
 * Drives the server-authoritative match state machine and phase timers (plan §6.4, guide §5.4).
 * Guarantees at most one phase timer per room, guarded by phaseId and cleared on every
 * transition or room eviction.
 */
export class MatchManager {
  private readonly now: () => number;
  private readonly log: Logger;
  private hooks: MatchPhaseHooks;
  private readonly generateJudgeComment: JudgeCommentGenerator | undefined;

  constructor(
    private readonly io: BeatroomIO,
    options: MatchManagerOptions = {},
  ) {
    this.now = options.now ?? Date.now;
    this.log = options.log ?? logger;
    this.hooks = options.hooks ?? {};
    this.generateJudgeComment = options.generateJudgeComment;
  }

  setHooks(hooks: MatchPhaseHooks): void {
    this.hooks = { ...this.hooks, ...hooks };
  }

  /** Clears all timers owned by a room's match state (phase, reveal, disconnect grace). */
  clearTimers(room: LiveRoom): void {
    const match = room.match;
    if (!match) return;

    if (match.phaseTimer) {
      clearTimeout(match.phaseTimer);
      match.phaseTimer = null;
    }
    if (match.revealTimer) {
      clearTimeout(match.revealTimer);
      match.revealTimer = null;
    }
    for (const entry of match.disconnectedPlayers.values()) {
      clearTimeout(entry.graceTimer);
    }
    match.disconnectedPlayers.clear();
  }

  /**
   * Attempts a validated state transition. Clears previous phase timers, bumps phaseId,
   * broadcasts `phase-changed { phase, endsAt }`, and schedules the next timed phase if any.
   */
  transition(room: LiveRoom, event: MatchEvent): Phase | null {
    const match = room.match;
    if (!match) return null;

    const next = transitionPhase(match.phase, event);
    if (!next) {
      this.log.warn(room._id, "Rejected forbidden match transition", {
        from: match.phase,
        event,
      });
      return null;
    }

    if (match.phaseTimer) {
      clearTimeout(match.phaseTimer);
      match.phaseTimer = null;
    }
    if (match.revealTimer) {
      clearTimeout(match.revealTimer);
      match.revealTimer = null;
    }

    // Leaving Build ends a side's practice loop, so the reveal owns the audio and Results
    // starts the outcome loop from a fresh startAt; leaving Results ends the outcome loop,
    // so a rematch starts silent (plan §2.2, §2.5).
    const loopPhase = match.phase === "build" || match.phase === "results";
    if (loopPhase && next !== match.phase && room.transport.playing) {
      this.io.to(roomChannel(room._id)).emit(EVENTS.TRANSPORT_STOPPED, applyStop(room));
    }

    match.phase = next;
    match.phaseId += 1;
    const expectedPhaseId = match.phaseId;

    const durationMs = this.durationFor(next);
    match.phaseEndsAt = durationMs !== null ? this.now() + durationMs : null;

    this.io.to(roomChannel(room._id)).emit(EVENTS.PHASE_CHANGED, {
      phase: next,
      endsAt: match.phaseEndsAt,
    });

    this.log.info(room._id, "Match phase changed", { phase: next, endsAt: match.phaseEndsAt });

    if (durationMs !== null) {
      const nextEvent = this.timeoutEventFor(next);
      if (nextEvent) {
        match.phaseTimer = setTimeout(() => {
          // Guard against stale timers firing after a manual/early transition (guide §5.4).
          if (!room.match || room.match.phaseId !== expectedPhaseId) return;
          room.match.phaseTimer = null;
          this.transition(room, nextEvent);
        }, durationMs);
      }
    }

    if (next === "voting") {
      resetVotes(room);
    }

    if (next === "reveal") {
      startRevealPlayback(
        this.io,
        room,
        () => {
          // Nobody can vote without spectators: go straight to the results (plan §6.4).
          this.transition(
            room,
            hasSpectators(room) ? "REVEAL_ENDED" : "REVEAL_ENDED_NO_SPECTATORS",
          );
        },
        this.now,
      );
    }

    if (next === "results") {
      void emitMatchResults(this.io, room, this.generateJudgeComment).then((results) => {
        if (results) {
          this.hooks.onMatchResults?.(room, results);
        }
      });
    }

    this.hooks.onPhaseEntered?.(room, next);
    return next;
  }

  private durationFor(phase: Phase): number | null {
    if (phase === "themeDraw") return PHASE_DURATIONS_MS.themeDraw;
    if (phase === "build") return PHASE_DURATIONS_MS.build;
    if (phase === "voting") return PHASE_DURATIONS_MS.voting;
    return null;
  }

  private timeoutEventFor(phase: Phase): MatchEvent | null {
    if (phase === "themeDraw") return "THEME_DRAW_ENDED";
    if (phase === "build") return "BUILD_ENDED";
    if (phase === "voting") return "VOTING_ENDED";
    return null;
  }
}
