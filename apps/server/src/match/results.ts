import {
  createEmptyGrid,
  EVENTS,
  type MatchResultsPayload,
  type Score,
  type Side,
  type Theme,
} from "@beatroom/shared";
import { roomChannel } from "../rooms/channels.js";
import type { LiveRoom } from "../rooms/types.js";
import { computeMatchOutcome } from "../scoring/score.js";
import type { BeatroomIO } from "../server.js";
import { DEFAULT_THEME } from "./lobby.js";
import { resetVotes } from "./VoteCollector.js";

export type JudgeCommentGenerator = (input: {
  scores: Record<Side, Score>;
  winner: Side;
  theme: Theme;
}) => Promise<string> | string;

/** Deterministic template fallback judge comment built from score breakdown (plan §7). */
export function buildTemplateJudgeComment(scores: Record<Side, Score>, winner: Side): string {
  const winScore = scores[winner];
  const strengths: { label: string; ratio: number }[] = [
    { label: "groove", ratio: winScore.groove / 25 },
    { label: "density balance", ratio: winScore.density / 20 },
    { label: "syncopation", ratio: winScore.syncopation / 15 },
    { label: "variety", ratio: winScore.variety / 20 },
    { label: "theme compliance", ratio: winScore.theme / 20 },
  ];
  strengths.sort((a, b) => b.ratio - a.ratio);
  const top = strengths[0]?.label ?? "groove";
  return `Side ${winner} takes the round with standout ${top} (${Math.round(winScore.final)} pts).`;
}

/**
 * Computes authoritative scores for both sides, resolves optional judge commentary,
 * and broadcasts `match-results` to the whole room (plan §6.5, §7, §10.3).
 */
export async function emitMatchResults(
  io: BeatroomIO,
  room: LiveRoom,
  generateComment?: JudgeCommentGenerator,
): Promise<MatchResultsPayload | null> {
  const match = room.match;
  if (!match || !room.grids.A || !room.grids.B) return null;

  const theme = match.theme ?? DEFAULT_THEME;
  const { scores, winner } = computeMatchOutcome(
    room.grids.A,
    room.grids.B,
    theme,
    room.bpm,
    match.votes,
  );

  let judgeComment = buildTemplateJudgeComment(scores, winner);
  if (generateComment) {
    try {
      const generated = await generateComment({ scores, winner, theme });
      if (generated.trim().length > 0) {
        judgeComment = generated.trim();
      }
    } catch {
      // Fall back to deterministic template comment; never fail or alter scores.
    }
  }

  const payload: MatchResultsPayload = { scores, winner, judgeComment };
  io.to(roomChannel(room._id)).emit(EVENTS.MATCH_RESULTS, payload);
  return payload;
}

/**
 * Resets grids, ready flags and votes for a rematch while preserving players' chosen sides.
 */
export function prepareRematch(room: LiveRoom, nowMs: number = Date.now()): void {
  room.grids.A = createEmptyGrid();
  room.grids.B = createEmptyGrid();
  room.version += 1;
  room.dirty = true;
  room.lastActivity = nowMs;
  room.updatedAt = new Date(nowMs);

  for (const user of room.users.values()) {
    if (user.role === "player") {
      user.ready = false;
    }
  }

  if (room.match) {
    room.match.theme = null;
    resetVotes(room);
  }
}
