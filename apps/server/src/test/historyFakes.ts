import { createEmptyGrid, type Match, type Room, type Score } from "@beatroom/shared";
import type { AccountName, HistoryRepository } from "../profiles/History.js";
import type { MemoryUserRepository } from "./authFakes.js";

/** In-memory HistoryRepository over a list of matches and rooms (tests only). */
export class MemoryHistoryRepository implements HistoryRepository {
  readonly matches: Match[] = [];
  readonly rooms: Room[] = [];

  constructor(private readonly users: MemoryUserRepository) {}

  matchesOf(accountId: string, skip: number, limit: number): Promise<Match[]> {
    const mine = this.matches
      .filter((m) =>
        [m.sides.A.accountIds, m.sides.B.accountIds].some((ids) => ids?.includes(accountId)),
      )
      .sort((a, b) => new Date(b.playedAt).getTime() - new Date(a.playedAt).getTime());
    return Promise.resolve(mine.slice(skip, skip + limit));
  }

  matchById(id: string): Promise<Match | null> {
    return Promise.resolve(this.matches.find((m) => m._id === id) ?? null);
  }

  recordsOf(accountId: string, skip: number, limit: number): Promise<Room[]> {
    const mine = this.rooms
      .filter((r) => r.finished?.accountIds?.includes(accountId))
      .sort((a, b) => (b.finished?.finishedAt ?? 0) - (a.finished?.finishedAt ?? 0));
    return Promise.resolve(mine.slice(skip, skip + limit));
  }

  accountNames(ids: readonly string[]): Promise<AccountName[]> {
    return Promise.resolve(
      ids.flatMap((id) => {
        const u = this.users.byId.get(id);
        return u ? [{ id, username: u.username, displayName: u.displayName }] : [];
      }),
    );
  }
}

const score = (final: number): Score => ({
  groove: 1,
  density: 1,
  syncopation: 1,
  variety: 1,
  theme: 1,
  algorithm: 1,
  vote: 1,
  final,
});

/** A finished duel between two lists of account ids (tests only). */
export function historyMatch(
  id: string,
  playedAt: number,
  a: string[],
  b: string[],
  over: Partial<Match> = {},
): Match {
  return {
    _id: id,
    roomCode: "abc123",
    mode: "duel",
    theme: { title: "Late-night lo-fi", bpm: 90, constraints: [{ kind: "maxTracks", value: 4 }] },
    sides: {
      A: {
        players: ["Kit"],
        accountIds: a,
        finalGrid: createEmptyGrid(),
        score: score(70),
        ratingChange: 16,
      },
      B: {
        players: ["Amy"],
        accountIds: b,
        finalGrid: createEmptyGrid(),
        score: score(55),
        ratingChange: -16,
      },
    },
    votes: { A: 2, B: 1 },
    winner: "A",
    judgeComment: "Tight hats.",
    playedAt: new Date(playedAt),
    ...over,
  };
}
