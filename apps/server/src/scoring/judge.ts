import Anthropic from "@anthropic-ai/sdk";
import {
  STEPS,
  type Grid,
  type Score,
  type Side,
  type Theme,
  type TrackId,
} from "@beatroom/shared";
import type { ServerConfig } from "../config.js";
import type { Logger } from "../logger.js";
import { SCORING_CONFIG } from "./config.js";

/**
 * AI judge comment (plan §7, guide §5.6). Everything here is pure except the one injected
 * LLM call. The comment is generated after the score is final and can never change it.
 */

/** Claude model used for the optional judge comment (plan §5). One-line change to swap. */
export const JUDGE_MODEL = "claude-opus-5-5";

/** Hard deadline for the LLM call; results never wait longer (plan §7, §15). */
export const JUDGE_TIMEOUT_MS = 3000;

/** Upper bound for a comment shown on the Results screen. */
export const JUDGE_MAX_CHARS = 280;

/** Anonymous summary of one side's beat: no user ids, names or room code (plan §7). */
export type PatternSummary = {
  /** Drum tracks with at least one hit, in track order. Steps are 1-based (1–32). */
  drums: { track: TrackId; hits: number; steps: number[]; muted: boolean }[];
  keys: { notes: number; distinctPitches: number; muted: boolean };
};

export type JudgeCommentInput = {
  scores: Record<Side, Score>;
  winner: Side;
  theme: Theme;
  bpm: number;
  summaries: Record<Side, PatternSummary>;
};

export type JudgeCommentGenerator = (input: JudgeCommentInput) => Promise<string> | string;

/** Builds a privacy-safe pattern summary for one side: counts and step numbers only. */
export function summarizePattern(grid: Grid): PatternSummary {
  const drums: PatternSummary["drums"] = [];
  for (const track of grid.tracks) {
    const steps: number[] = [];
    track.pattern.forEach((cell, index) => {
      if (cell !== null) steps.push(index + 1);
    });
    if (steps.length > 0) {
      drums.push({ track: track.id, hits: steps.length, steps, muted: track.muted });
    }
  }
  return {
    drums,
    keys: {
      notes: grid.keys.notes.length,
      distinctPitches: new Set(grid.keys.notes.map((note) => note.pitch)).size,
      muted: grid.keys.muted,
    },
  };
}

type Criterion = "groove" | "density" | "syncopation" | "variety" | "theme";

/** Fixed order: ties in ratio resolve to the earlier criterion. */
const CRITERIA: readonly Criterion[] = ["groove", "density", "syncopation", "variety", "theme"];

const CRITERION_LABELS: Record<Criterion, string> = {
  groove: "groove",
  density: "density balance",
  syncopation: "syncopation",
  variety: "variety",
  theme: "theme compliance",
};

/** A loser's criterion only earns a clause when it is clearly weak (under half its points). */
const WEAK_RATIO = 0.5;

function ratios(score: Score): { criterion: Criterion; ratio: number }[] {
  return CRITERIA.map((criterion) => ({
    criterion,
    ratio: score[criterion] / SCORING_CONFIG.weights[criterion],
  }));
}

function strongest(score: Score): Criterion {
  let best = ratios(score)[0]!;
  for (const entry of ratios(score)) {
    if (entry.ratio > best.ratio) best = entry;
  }
  return best.criterion;
}

function weakest(score: Score): { criterion: Criterion; ratio: number } {
  let worst = ratios(score)[0]!;
  for (const entry of ratios(score)) {
    if (entry.ratio < worst.ratio) worst = entry;
  }
  return worst;
}

function loserClause(side: Side, criterion: Criterion, summary?: PatternSummary): string {
  const hat = summary?.drums.find((drum) => drum.track === "hat");
  switch (criterion) {
    case "groove":
      return `Side ${side}'s kick and snare never quite locked in`;
    case "density":
      return hat && hat.hits >= 14
        ? `Side ${side}'s hi-hats never took a breath`
        : `Side ${side}'s mix was either too busy or too empty`;
    case "syncopation":
      return `Side ${side} stayed a little too square on the beat`;
    case "variety":
      return `Side ${side} could have brought more instruments to the party`;
    case "theme":
      return `Side ${side} drifted away from the theme`;
  }
}

/**
 * Deterministic template judge comment built only from the score breakdown (plan §7).
 * Used when there is no LLM key, or the LLM fails, times out, refuses or returns nothing.
 */
export function buildTemplateJudgeComment(
  scores: Record<Side, Score>,
  winner: Side,
  summaries?: Partial<Record<Side, PatternSummary>>,
): string {
  const loser: Side = winner === "A" ? "B" : "A";
  const top = CRITERION_LABELS[strongest(scores[winner])];
  const points = Math.round(scores[winner].final);
  const head = `Side ${winner} takes the round with standout ${top} (${points} pts)`;

  const low = weakest(scores[loser]);
  if (low.ratio >= WEAK_RATIO) return `${head}.`;
  return `${head}, while ${loserClause(loser, low.criterion, summaries?.[loser])}.`;
}

function describeSummary(summary: PatternSummary): string {
  const drums =
    summary.drums.length === 0
      ? "no drum hits"
      : summary.drums
          .map(
            (drum) =>
              `${drum.track}: ${drum.hits} hits on steps ${drum.steps.join(", ")}${drum.muted ? " (muted)" : ""}`,
          )
          .join("; ");
  const keys = `keys: ${summary.keys.notes} notes, ${summary.keys.distinctPitches} distinct pitches${summary.keys.muted ? " (muted)" : ""}`;
  return `${drums}; ${keys}`;
}

function describeScore(score: Score): string {
  return CRITERIA.map(
    (criterion) => `${criterion} ${score[criterion]}/${SCORING_CONFIG.weights[criterion]}`,
  )
    .concat([
      `algorithm ${score.algorithm}/100`,
      `vote ${score.vote}/100`,
      `final ${score.final}/100`,
    ])
    .join(", ");
}

/** Builds the system and user text for the LLM. Only server data; no user-written text. */
export function buildJudgePrompt(input: JudgeCommentInput): { system: string; user: string } {
  const system = [
    "You are a playful judge at a beat-making battle between Side A and Side B.",
    `Write 1-2 short sentences, at most about 240 characters, commenting on the result.`,
    "Plain text only: no emoji, no markdown, no quotes around the comment.",
    "Be fun and kind; never insult anyone.",
    "Do not invent numbers that are not in the data.",
    "The winner and the scores are final. Do not name a different winner and do not suggest changing any score; you only comment.",
  ].join(" ");

  const user = [
    `Theme: ${input.theme.title}`,
    `Tempo: ${input.bpm} BPM (a ${STEPS}-step loop, two bars of sixteenth notes)`,
    `Winner: Side ${input.winner}`,
    `Side A score: ${describeScore(input.scores.A)}`,
    `Side B score: ${describeScore(input.scores.B)}`,
    `Side A pattern: ${describeSummary(input.summaries.A)}`,
    `Side B pattern: ${describeSummary(input.summaries.B)}`,
  ].join("\n");

  return { system, user };
}

/** Collapses whitespace to one line and caps the length on a word boundary. */
export function cleanJudgeComment(text: string, maxChars: number = JUDGE_MAX_CHARS): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  if (oneLine.length <= maxChars) return oneLine;
  const cut = oneLine.slice(0, maxChars - 1);
  // Keep the cut whole when it already ends on a word boundary.
  const lastSpace = oneLine[maxChars - 1] === " " ? cut.length : cut.lastIndexOf(" ");
  const base = lastSpace > 0 ? cut.slice(0, lastSpace) : cut;
  return `${base.replace(/[\s,;:.-]+$/, "")}…`;
}

export type JudgePrompt = { system: string; user: string };

/** One LLM completion. Must honour `signal`. */
export type JudgeComplete = (prompt: JudgePrompt, signal: AbortSignal) => Promise<string>;

/** The only part of the Anthropic client the judge uses (injectable for tests). */
export type JudgeMessagesClient = {
  messages: {
    create(
      body: Anthropic.MessageCreateParamsNonStreaming,
      options?: Anthropic.RequestOptions,
    ): PromiseLike<Anthropic.Message>;
  };
};

/** Error with a short, key-free reason that is safe to log. */
export class JudgeError extends Error {
  constructor(readonly reason: string) {
    super(`judge comment failed: ${reason}`);
    this.name = "JudgeError";
  }
}

/** Default completion: one Claude Messages API request, no retries, abortable. */
export function createAnthropicComplete(client: JudgeMessagesClient): JudgeComplete {
  return async (prompt, signal) => {
    const response = await client.messages.create(
      {
        model: JUDGE_MODEL,
        max_tokens: 1024,
        output_config: { effort: "low" },
        system: prompt.system,
        messages: [{ role: "user", content: prompt.user }],
      },
      // A retry would blow the 3 s budget; the template covers failures.
      { signal, maxRetries: 0 },
    );
    if (response.stop_reason !== "end_turn") {
      throw new JudgeError(`stop_reason ${response.stop_reason ?? "null"}`);
    }
    return response.content.map((block) => (block.type === "text" ? block.text : "")).join(" ");
  };
}

function failureReason(err: unknown, signal: AbortSignal): string {
  if (signal.aborted) return "timeout";
  if (err instanceof JudgeError) return err.reason;
  if (err instanceof Anthropic.APIError && typeof err.status === "number") {
    return `http ${err.status}`;
  }
  if (err instanceof Anthropic.APIConnectionError) return "connection error";
  return "unexpected error";
}

export type LlmJudgeOptions = {
  apiKey: string;
  log: Logger;
  timeoutMs?: number;
  /** Override the completion (tests). Defaults to the Anthropic SDK call. */
  complete?: JudgeComplete;
  /** Override the SDK client used by the default completion (tests). */
  client?: JudgeMessagesClient;
};

/**
 * Creates a judge comment generator backed by an LLM. Each call is aborted after
 * `timeoutMs`; any failure logs one key-free warn line and rethrows so the caller
 * falls back to the template.
 */
export function createLlmJudge(options: LlmJudgeOptions): JudgeCommentGenerator {
  const timeoutMs = options.timeoutMs ?? JUDGE_TIMEOUT_MS;
  let complete = options.complete;

  return async (input) => {
    // Lazily create the SDK client once, with the configured key only.
    complete ??= createAnthropicComplete(
      options.client ?? new Anthropic({ apiKey: options.apiKey }),
    );
    const controller = new AbortController();
    // Server-side deadline (not musical timing).
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const raw = await Promise.race([
        complete(buildJudgePrompt(input), controller.signal),
        new Promise<never>((_, reject) => {
          controller.signal.addEventListener("abort", () => reject(new JudgeError("timeout")), {
            once: true,
          });
        }),
      ]);
      const comment = cleanJudgeComment(raw);
      if (comment.length === 0) throw new JudgeError("empty");
      return comment;
    } catch (err) {
      options.log.warn("judge", "AI judge comment failed, using template", {
        reason: failureReason(err, controller.signal),
      });
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };
}

/** Returns an LLM judge when `LLM_API_KEY` is set, otherwise undefined (template only). */
export function createJudgeFromConfig(
  config: Pick<ServerConfig, "llmApiKey">,
  log: Logger,
): JudgeCommentGenerator | undefined {
  if (!config.llmApiKey) return undefined;
  return createLlmJudge({ apiKey: config.llmApiKey, log });
}
