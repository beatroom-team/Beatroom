import Anthropic from "@anthropic-ai/sdk";
import { createEmptyGrid, type Grid, type Score, type Side, type TrackId } from "@beatroom/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createLogger } from "../logger.js";
import {
  buildJudgePrompt,
  buildTemplateJudgeComment,
  cleanJudgeComment,
  createAnthropicComplete,
  createJudgeFromConfig,
  createLlmJudge,
  JUDGE_MODEL,
  JUDGE_TIMEOUT_MS,
  summarizePattern,
  type JudgeCommentInput,
  type JudgeMessagesClient,
} from "./judge.js";

const SECRET_IDS = ["user-secret-1", "user-secret-2"];
const FAKE_KEY = "test-key-not-real-123";

function gridWith(hits: Partial<Record<TrackId, number[]>>, notes: number[] = []): Grid {
  const grid = createEmptyGrid();
  for (const track of grid.tracks) {
    for (const step of hits[track.id] ?? []) track.pattern[step] = SECRET_IDS[step % 2]!;
  }
  grid.keys.notes = notes.map((pitch, i) => ({ step: i, pitch, by: SECRET_IDS[0]! }));
  return grid;
}

function score(partial: Partial<Score>): Score {
  return {
    groove: 20,
    density: 15,
    syncopation: 10,
    variety: 15,
    theme: 15,
    algorithm: 75,
    vote: 50,
    final: 65,
    ...partial,
  };
}

function captureLog() {
  const lines: string[] = [];
  const log = createLogger({ stdout: (l) => lines.push(l), stderr: (l) => lines.push(l) });
  return { log, lines };
}

function input(): JudgeCommentInput {
  return {
    scores: { A: score({ final: 78 }), B: score({ final: 60 }) },
    winner: "A",
    theme: { title: "Late Night Drive", bpm: 92, constraints: [] },
    bpm: 92,
    summaries: {
      A: summarizePattern(gridWith({ kick: [0, 4, 8, 12] }, [60, 62])),
      B: summarizePattern(gridWith({ hat: [...Array(16).keys()] })),
    },
  };
}

describe("summarizePattern", () => {
  it("lists active drum tracks with hit counts and 1-based steps, plus keys counts", () => {
    const grid = gridWith({ kick: [0, 4, 8, 12], snare: [4, 12] }, [60, 64, 60]);
    grid.tracks.find((t) => t.id === "snare")!.muted = true;

    expect(summarizePattern(grid)).toEqual({
      drums: [
        { track: "kick", hits: 4, steps: [1, 5, 9, 13], muted: false },
        { track: "snare", hits: 2, steps: [5, 13], muted: true },
      ],
      keys: { notes: 3, distinctPitches: 2, muted: false },
    });
  });

  it("never contains user ids", () => {
    const summary = summarizePattern(gridWith({ kick: [0, 1], hat: [2, 3] }, [60]));
    const text = JSON.stringify(summary);
    for (const id of SECRET_IDS) expect(text).not.toContain(id);
  });
});

describe("buildTemplateJudgeComment", () => {
  it("names the winner's strongest criterion by ratio to its max points", () => {
    // syncopation 15/15 = 1.0 beats groove 20/25 = 0.8
    const scores = { A: score({ syncopation: 15, final: 78.4 }), B: score({}) };
    expect(buildTemplateJudgeComment(scores, "A")).toBe(
      "Side A takes the round with standout syncopation (78 pts).",
    );
  });

  it("adds a playful clause about the loser's clearly weakest criterion", () => {
    const scores = { A: score({}), B: score({ variety: 4 }) };
    expect(buildTemplateJudgeComment(scores, "A")).toBe(
      "Side A takes the round with standout groove (65 pts), while Side B could have brought more instruments to the party.",
    );
  });

  it("uses the pattern summary for the hi-hat line when density is the weak spot", () => {
    const scores = { A: score({}), B: score({ density: 2 }) };
    const summaries = input().summaries;
    expect(buildTemplateJudgeComment(scores, "A", summaries)).toBe(
      "Side A takes the round with standout groove (65 pts), while Side B's hi-hats never took a breath.",
    );
  });

  it("resolves ratio ties in fixed criterion order and is deterministic", () => {
    // Every criterion at full points: groove wins the tie for the winner.
    const full = score({ groove: 25, density: 20, syncopation: 15, variety: 20, theme: 20 });
    // Loser: every criterion at 0: groove is the weakest by tie order.
    const zero = score({ groove: 0, density: 0, syncopation: 0, variety: 0, theme: 0, final: 0 });
    const scores: Record<Side, Score> = { A: zero, B: full };
    const first = buildTemplateJudgeComment(scores, "B");
    expect(first).toBe(
      "Side B takes the round with standout groove (65 pts), while Side A's kick and snare never quite locked in.",
    );
    expect(buildTemplateJudgeComment(scores, "B")).toBe(first);
  });
});

describe("buildJudgePrompt", () => {
  it("contains theme, bpm, winner, both breakdowns and summaries, and no user ids", () => {
    const { system, user } = buildJudgePrompt(input());
    expect(system).toMatch(/1-2 short sentences/);
    expect(system).toMatch(/never insult/);
    expect(system).toMatch(/Do not name a different winner/);
    expect(user).toContain("Theme: Late Night Drive");
    expect(user).toContain("92 BPM");
    expect(user).toContain("Winner: Side A");
    expect(user).toContain("Side A score: groove 20/25");
    expect(user).toContain("final 78/100");
    expect(user).toContain("Side B score:");
    expect(user).toContain("kick: 4 hits on steps 1, 5, 9, 13");
    expect(user).toContain("hat: 16 hits");
    for (const id of SECRET_IDS) {
      expect(system + user).not.toContain(id);
    }
  });
});

describe("cleanJudgeComment", () => {
  it("collapses whitespace and caps the length on a word boundary", () => {
    expect(cleanJudgeComment("  Big \n\n groove,\t big fun.  ")).toBe("Big groove, big fun.");
    const capped = cleanJudgeComment("word ".repeat(100), 30);
    expect(capped.length).toBeLessThanOrEqual(30);
    expect(capped).toBe("word word word word word word…");
  });
});

describe("createLlmJudge", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns the cleaned one-line comment and clears its timer", async () => {
    const { log, lines } = captureLog();
    const complete = vi.fn().mockResolvedValue("  Side A   grooved.\n\nSide B  hustled. ");
    const judge = createLlmJudge({ apiKey: FAKE_KEY, log, complete });

    await expect(judge(input())).resolves.toBe("Side A grooved. Side B hustled.");
    expect(complete).toHaveBeenCalledTimes(1);
    const [prompt, signal] = complete.mock.calls[0] as [unknown, AbortSignal];
    expect(prompt).toEqual(buildJudgePrompt(input()));
    expect(signal.aborted).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(JUDGE_TIMEOUT_MS);
    expect(signal.aborted).toBe(false);
    expect(lines).toHaveLength(0);
  });

  it("throws on empty text and logs one warn line", async () => {
    const { log, lines } = captureLog();
    const judge = createLlmJudge({
      apiKey: FAKE_KEY,
      log,
      complete: () => Promise.resolve(" \n "),
    });

    await expect(judge(input())).rejects.toThrow(/empty/);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toMatchObject({ level: "warn", room: "judge", reason: "empty" });
  });

  it("rethrows failures and logs the reason without the key or the prompt", async () => {
    const { log, lines } = captureLog();
    const judge = createLlmJudge({
      apiKey: FAKE_KEY,
      log,
      complete: () => Promise.reject(new Error(`boom with ${FAKE_KEY}`)),
    });

    await expect(judge(input())).rejects.toThrow(/boom/);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0]!)).toMatchObject({ level: "warn", reason: "unexpected error" });
    expect(lines[0]).not.toContain(FAKE_KEY);
    expect(lines[0]).not.toContain("Late Night Drive");
  });

  it("aborts a hanging completion at exactly 3000 ms", async () => {
    const { log, lines } = captureLog();
    let seen: AbortSignal | undefined;
    const judge = createLlmJudge({
      apiKey: FAKE_KEY,
      log,
      complete: (_prompt, signal) => {
        seen = signal;
        return new Promise<string>(() => {});
      },
    });

    const pending = judge(input());
    const settled = expect(pending).rejects.toThrow(/timeout/);
    await vi.advanceTimersByTimeAsync(JUDGE_TIMEOUT_MS - 1);
    expect(seen?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(seen?.aborted).toBe(true);
    await settled;
    expect(JSON.parse(lines[0]!)).toMatchObject({ reason: "timeout" });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("createAnthropicComplete (fake client, no network)", () => {
  function fakeClient(message: Partial<Anthropic.Message>) {
    const create = vi.fn().mockResolvedValue({
      stop_reason: "end_turn",
      content: [{ type: "text", text: "Nice beat." }],
      ...message,
    });
    const client: JudgeMessagesClient = { messages: { create } };
    return { client, create };
  }

  it("sends the expected request shape with no retries and the abort signal", async () => {
    const { client, create } = fakeClient({});
    const signal = new AbortController().signal;
    const prompt = buildJudgePrompt(input());

    await expect(createAnthropicComplete(client)(prompt, signal)).resolves.toBe("Nice beat.");
    const [body, options] = create.mock.calls[0] as [Record<string, unknown>, unknown];
    expect(body).toEqual({
      model: JUDGE_MODEL,
      max_tokens: 1024,
      output_config: { effort: "low" },
      system: prompt.system,
      messages: [{ role: "user", content: prompt.user }],
    });
    for (const field of ["thinking", "temperature", "top_p", "top_k"]) {
      expect(body).not.toHaveProperty(field);
    }
    expect(options).toEqual({ signal, maxRetries: 0 });
  });

  it.each(["refusal", "max_tokens"] as const)("throws on stop_reason %s", async (stopReason) => {
    const { client } = fakeClient({ stop_reason: stopReason });
    await expect(
      createAnthropicComplete(client)(buildJudgePrompt(input()), new AbortController().signal),
    ).rejects.toThrow(stopReason);
  });

  it("reports the HTTP status of SDK errors in the warn line", async () => {
    const { log, lines } = captureLog();
    const create = vi
      .fn()
      .mockRejectedValue(
        new Anthropic.AuthenticationError(401, undefined, "invalid x-api-key", new Headers()),
      );
    const judge = createLlmJudge({ apiKey: FAKE_KEY, log, client: { messages: { create } } });

    await expect(judge(input())).rejects.toThrow();
    expect(JSON.parse(lines[0]!)).toMatchObject({ reason: "http 401" });
    expect(lines[0]).not.toContain(FAKE_KEY);
  });
});

describe("createJudgeFromConfig", () => {
  const { log } = captureLog();

  it("returns undefined without a key", () => {
    expect(createJudgeFromConfig({ llmApiKey: undefined }, log)).toBeUndefined();
  });

  it("returns a generator with a key (without calling it)", () => {
    expect(createJudgeFromConfig({ llmApiKey: FAKE_KEY }, log)).toBeTypeOf("function");
  });
});
