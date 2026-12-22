import { createEmptyGrid, EVENTS, type MatchResultsPayload } from "@beatroom/shared";
import { roomChannel } from "../rooms/channels.js";
import type { LiveRoom } from "../rooms/types.js";
import {
  buildTemplateJudgeComment,
  JUDGE_TIMEOUT_MS,
  summarizePattern,
  type JudgeCommentGenerator,
  type JudgeCommentInput,
} from "../scoring/judge.js";
import { reviewRecord } from "../scoring/review/reviewBeat.js";
import { computeMatchOutcome } from "../scoring/score.js";
import type { BeatroomIO } from "../server.js";
import { DEFAULT_THEME } from "./lobby.js";
import { resetVotes } from "./VoteCollector.js";

/**
 * Computes authoritative scores for both sides, resolves the optional judge comment and
 * broadcasts `match-results` to the whole room (plan §6.5, §7, §10.3). The scores and
 * winner are final before the judge runs; the judge only supplies text.
 */
export async function emitMatchResults(
  io: BeatroomIO,
  room: LiveRoom,
  generateComment?: JudgeCommentGenerator,
  timeoutMs: number = JUDGE_TIMEOUT_MS,
): Promise<MatchResultsPayload | null> {
  const match = room.match;
  if (!match || !room.grids.A || !room.grids.B) return null;
  const phaseId = match.phaseId;

  const theme = match.theme ?? DEFAULT_THEME;
  const bpm = room.bpm;
  // 1. Final scores and winner. Nothing below may change them.
  const { scores, winner } = computeMatchOutcome(
    room.grids.A,
    room.grids.B,
    theme,
    bpm,
    match.votes,
  );
  // Feedback only (plan §7): read from the final grids, never fed back into the outcome.
  const reviews = {
    A: reviewRecord(room.grids.A, bpm),
    B: reviewRecord(room.grids.B, bpm),
  };
  const summaries = { A: summarizePattern(room.grids.A), B: summarizePattern(room.grids.B) };

  // 2. Comment: template by default, replaced by non-empty generator text in time.
  let judgeComment = buildTemplateJudgeComment(scores, winner, summaries);
  if (generateComment) {
    const generated = await runJudge(
      generateComment,
      {
        // The judge gets copies, so it cannot mutate the final scores.
        scores: structuredClone(scores),
        winner,
        theme: structuredClone(theme),
        bpm,
        summaries,
      },
      timeoutMs,
    );
    if (generated !== null) judgeComment = generated;

    // Stale-room guard: the room may have moved on while the judge was thinking.
    if (room.match !== match || match.phaseId !== phaseId || match.phase !== "results") {
      return null;
    }
  }

  const payload: MatchResultsPayload = { scores, winner, judgeComment, reviews };
  io.to(roomChannel(room._id)).emit(EVENTS.MATCH_RESULTS, payload);
  return payload;
}

/**
 * Runs the judge with a safety-net deadline (in case it ignores its own abort signal).
 * Returns trimmed text, or null on error, timeout or empty output (template is kept).
 */
async function runJudge(
  generateComment: JudgeCommentGenerator,
  input: JudgeCommentInput,
  timeoutMs: number,
): Promise<string | null> {
  let timer: NodeJS.Timeout | undefined;
  try {
    const deadline = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });
    const generated = await Promise.race([
      Promise.resolve().then(() => generateComment(input)),
      deadline,
    ]);
    const text = generated?.trim() ?? "";
    return text.length > 0 ? text : null;
  } catch {
    // Fall back to the deterministic template; never fail or alter scores.
    return null;
  } finally {
    clearTimeout(timer);
  }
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
