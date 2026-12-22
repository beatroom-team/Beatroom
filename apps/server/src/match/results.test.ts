import { EVENTS } from "@beatroom/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RoomManager } from "../rooms/RoomManager.js";
import type { LiveRoom } from "../rooms/types.js";
import {
  buildTemplateJudgeComment,
  JUDGE_TIMEOUT_MS,
  type JudgeCommentGenerator,
  type JudgeCommentInput,
} from "../scoring/judge.js";
import { reviewRecord } from "../scoring/review/reviewBeat.js";
import { computeMatchOutcome } from "../scoring/score.js";
import type { BeatroomIO } from "../server.js";
import { DEFAULT_THEME } from "./lobby.js";
import { emitMatchResults } from "./results.js";

const PLAYER_IDS = ["user-secret-a", "user-secret-b"];

function createMockIO() {
  const emitted: { channel: string; event: string; payload: unknown }[] = [];
  const io = {
    to(channel: string) {
      return {
        emit(event: string, payload: unknown) {
          emitted.push({ channel, event, payload });
        },
      };
    },
  } as unknown as BeatroomIO;
  return { io, emitted };
}

/** A duel room in Results with two different beats and a few votes. */
function resultsRoom(): LiveRoom {
  const room = new RoomManager().createRoom("duel");
  const a = room.grids.A!;
  const b = room.grids.B!;
  for (const step of [0, 4, 8, 12])
    a.tracks.find((t) => t.id === "kick")!.pattern[step] = PLAYER_IDS[0]!;
  for (const step of [4, 12])
    a.tracks.find((t) => t.id === "snare")!.pattern[step] = PLAYER_IDS[0]!;
  for (let step = 0; step < 16; step += 1) {
    b.tracks.find((t) => t.id === "hat")!.pattern[step] = PLAYER_IDS[1]!;
  }
  room.match!.phase = "results";
  room.match!.votes = { A: 2, B: 1 };
  return room;
}

function expectedOutcome(room: LiveRoom) {
  return computeMatchOutcome(
    room.grids.A!,
    room.grids.B!,
    room.match!.theme ?? DEFAULT_THEME,
    room.bpm,
    room.match!.votes,
  );
}

async function run(room: LiveRoom, generator?: JudgeCommentGenerator) {
  const { io, emitted } = createMockIO();
  const result = await emitMatchResults(io, room, generator);
  return { result, emitted };
}

describe("emitMatchResults", () => {
  it("emits the template comment when there is no generator", async () => {
    const room = resultsRoom();
    const { result, emitted } = await run(room);
    const { scores, winner } = expectedOutcome(room);

    expect(result).toEqual({
      scores,
      winner,
      judgeComment: buildTemplateJudgeComment(scores, winner, {}),
      reviews: {
        A: reviewRecord(room.grids.A!, room.bpm),
        B: reviewRecord(room.grids.B!, room.bpm),
      },
    });
    expect(result!.judgeComment).toMatch(/^Side A takes the round/);
    expect(emitted).toEqual([
      { channel: `room:${room._id}`, event: EVENTS.MATCH_RESULTS, payload: result },
    ]);
  });

  it("uses the generator's trimmed text as the judge comment", async () => {
    const { result } = await run(resultsRoom(), () => Promise.resolve("  Side A swung harder.  "));
    expect(result!.judgeComment).toBe("Side A swung harder.");
  });

  const failingJudges: [string, JudgeCommentGenerator][] = [
    ["throws", () => Promise.reject(new Error("down"))],
    [
      "throws synchronously",
      () => {
        throw new Error("sync");
      },
    ],
    ["returns blank text", () => "   "],
  ];

  it.each(failingJudges)(
    "falls back to the template when the generator %s",
    async (_label, generator) => {
      const room = resultsRoom();
      const template = (await run(room)).result!.judgeComment;
      const { result, emitted } = await run(room, generator);
      expect(result!.judgeComment).toBe(template);
      expect(emitted).toHaveLength(1);
    },
  );

  describe("with fake timers", () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("emits the template after 3 s when the generator never resolves", async () => {
      const room = resultsRoom();
      const { io, emitted } = createMockIO();
      const pending = emitMatchResults(io, room, () => new Promise<string>(() => {}));

      await vi.advanceTimersByTimeAsync(JUDGE_TIMEOUT_MS - 1);
      expect(emitted).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(1);
      const result = await pending;
      expect(result!.judgeComment).toMatch(/^Side A takes the round/);
      expect(emitted).toHaveLength(1);
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  it("never lets the judge change scores or winner", async () => {
    const room = resultsRoom();
    const baseline = (await run(room)).result!;
    const seen: JudgeCommentInput[] = [];

    const succeeding: JudgeCommentGenerator = (input) => {
      seen.push(structuredClone(input));
      // A misbehaving judge tries to rewrite the result.
      input.scores.A.final = 0;
      input.scores.B.final = 100;
      input.winner = "B";
      return "Side B was robbed!";
    };
    const throwing: JudgeCommentGenerator = (input) => {
      input.scores.A.groove = -1;
      throw new Error("nope");
    };

    for (const generator of [succeeding, throwing]) {
      const { result } = await run(room, generator);
      expect(result!.scores).toEqual(baseline.scores);
      expect(result!.winner).toBe(baseline.winner);
    }
    // The generator received the already-final scores and winner.
    expect(seen[0]!.scores).toEqual(baseline.scores);
    expect(seen[0]!.winner).toBe(baseline.winner);
  });

  it("sends the generator no user ids", async () => {
    const room = resultsRoom();
    let captured = "";
    await run(room, (input) => {
      captured = JSON.stringify(input);
      return "ok";
    });
    expect(captured).toContain("kick");
    for (const id of PLAYER_IDS) expect(captured).not.toContain(id);
    for (const userId of room.users.keys()) expect(captured).not.toContain(userId);
    expect(captured).not.toContain(room._id);
  });

  const staleRoomChanges: [string, (room: LiveRoom) => void][] = [
    [
      "the phase left Results",
      (room) => {
        room.match!.phase = "lobby";
      },
    ],
    [
      "the match was replaced",
      (room) => {
        room.match = { ...room.match!, phase: "results" };
      },
    ],
    [
      "a new Results phase started",
      (room) => {
        room.match!.phaseId += 1;
      },
    ],
  ];

  it.each(staleRoomChanges)(
    "emits nothing when %s during the judge call",
    async (_label, mutate) => {
      const room = resultsRoom();
      const { result, emitted } = await run(room, () => {
        mutate(room);
        return "late comment";
      });
      expect(result).toBeNull();
      expect(emitted).toHaveLength(0);
    },
  );

  it("returns null without grids or match", async () => {
    const room = resultsRoom();
    delete room.match;
    const { result, emitted } = await run(room);
    expect(result).toBeNull();
    expect(emitted).toHaveLength(0);
  });
});
