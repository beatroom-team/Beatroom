import {
  createEmptyGrid,
  type Match,
  type MatchResultsPayload,
  type Score,
  type Side,
} from "@beatroom/shared";
import type { MatchRepository } from "../db/MatchArchive.js";
import { RoomManager } from "../rooms/RoomManager.js";
import type { LiveRoom } from "../rooms/types.js";
import { reviewRecord } from "../scoring/review/reviewBeat.js";

/** A score with every criterion set to `value`. */
export function scoreOf(value: number): Score {
  return {
    groove: value,
    density: value,
    syncopation: value,
    variety: value,
    theme: value,
    algorithm: value,
    vote: value,
    final: value,
  };
}

export const SAMPLE_RESULTS: MatchResultsPayload = {
  scores: { A: scoreOf(70), B: scoreOf(55) },
  winner: "A",
  judgeComment: "A kept the groove.",
  reviews: { A: reviewRecord(createEmptyGrid(), 120), B: reviewRecord(createEmptyGrid(), 120) },
};

/**
 * A duel room in Results with players Zed (A) and Amy (B), spectator Sam, a theme,
 * a kick on step 0 of grid A and votes 2-1.
 */
export function finishedDuelRoom(
  rooms: RoomManager = new RoomManager(),
  /** Account ids for the players on A (Zed) and B (Amy); guests when left out (#175). */
  accounts: Partial<Record<Side, string>> = {},
): LiveRoom {
  const room = rooms.createRoom("duel");
  const join = (socketId: string, nickname: string, role: "player" | "spectator", side?: Side) => {
    const accountId = side ? accounts[side] : undefined;
    const res = rooms.addUser({
      roomCode: room._id,
      socketId,
      nickname,
      color: "#fff",
      role,
      ...(accountId ? { accountId } : {}),
    });
    if (!res.ok) throw new Error(res.message);
    if (side) res.user.side = side;
  };
  join("s1", "Zed", "player", "A");
  join("s2", "Amy", "player", "B");
  join("s3", "Sam", "spectator");

  room.grids.A!.tracks.find((t) => t.id === "kick")!.pattern[0] = "u_1";
  room.match!.theme = {
    title: "Trap",
    bpm: 140,
    constraints: [{ kind: "forbidTrack", trackId: "clap" }],
  };
  room.match!.votes = { A: 2, B: 1 };
  room.match!.phase = "results";
  room.match!.phaseId = 7;
  return room;
}

/** In-memory MatchRepository honoring `limit` and newest-first order (no real DB). */
export function createMemoryMatchRepo() {
  const store: Match[] = [];
  let fail = false;
  const repo: MatchRepository = {
    insert(match) {
      if (fail) return Promise.reject(new Error("DB offline"));
      store.push(structuredClone(match));
      return Promise.resolve();
    },
    findRecent(limit) {
      if (fail) return Promise.reject(new Error("DB offline"));
      const sorted = [...store].sort((a, b) => b.playedAt.getTime() - a.playedAt.getTime());
      return Promise.resolve(structuredClone(sorted.slice(0, limit)));
    },
  };
  return {
    repo,
    store,
    setShouldFail: (value: boolean) => {
      fail = value;
    },
  };
}
