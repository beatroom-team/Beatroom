import {
  HISTORY_PAGE_SIZE,
  SIDES,
  type AccountRef,
  type Match,
  type MatchDetail,
  type MatchHistoryItem,
  type MatchHistoryResponse,
  type RecordItem,
  type RecordsResponse,
  type Room,
  type Side,
} from "@beatroom/shared";
import mongoose from "mongoose";
import type { UserRepository } from "../auth/AuthService.js";
import { MatchModel } from "../db/models/MatchModel.js";
import { RoomModel } from "../db/models/RoomModel.js";
import { UserModel } from "../db/models/UserModel.js";

/** An account as history needs it. */
export type AccountName = { id: string } & AccountRef;

/** The reads a profile's history and records need (plan §2.8). Newest first. */
export interface HistoryRepository {
  matchesOf(accountId: string, skip: number, limit: number): Promise<Match[]>;
  matchById(id: string): Promise<Match | null>;
  /** Finished rooms the account played in when they were finished. */
  recordsOf(accountId: string, skip: number, limit: number): Promise<Room[]>;
  accountNames(ids: readonly string[]): Promise<AccountName[]>;
}

const connected = () => mongoose.connection.readyState === mongoose.ConnectionStates.connected;
function assertConnected(): void {
  if (!connected()) throw new Error("MongoDB is not connected");
}

export class MongooseHistoryRepository implements HistoryRepository {
  async matchesOf(accountId: string, skip: number, limit: number): Promise<Match[]> {
    assertConnected();
    return MatchModel.find({
      $or: [{ "sides.A.accountIds": accountId }, { "sides.B.accountIds": accountId }],
    })
      .sort({ playedAt: -1, _id: 1 })
      .skip(skip)
      .limit(limit)
      .lean<Match[]>()
      .exec();
  }

  async matchById(id: string): Promise<Match | null> {
    assertConnected();
    return MatchModel.findById(id).lean<Match>().exec();
  }

  async recordsOf(accountId: string, skip: number, limit: number): Promise<Room[]> {
    assertConnected();
    return RoomModel.find({ "finished.accountIds": accountId })
      .select({ mode: 1, finished: 1 })
      .sort({ "finished.finishedAt": -1, _id: 1 })
      .skip(skip)
      .limit(limit)
      .lean<Room[]>()
      .exec();
  }

  async accountNames(ids: readonly string[]): Promise<AccountName[]> {
    if (ids.length === 0) return [];
    assertConnected();
    const docs = await UserModel.find({ _id: { $in: ids } })
      .select({ username: 1, displayName: 1 })
      .lean<{ _id: string; username: string; displayName: string }[]>()
      .exec();
    return docs.map((d) => ({ id: d._id, username: d.username, displayName: d.displayName }));
  }
}

const sideOf = (match: Match, accountId: string): Side | undefined =>
  SIDES.find((s) => match.sides[s].accountIds?.includes(accountId));

/**
 * A profile's match history, records and the read-only match page (plan §2.8, §10.1).
 * Account ids never leave the server: accounts are shown by username and display name.
 */
export class History {
  constructor(
    private readonly users: UserRepository,
    private readonly repo: HistoryRepository,
    private readonly pageSize: number = HISTORY_PAGE_SIZE,
  ) {}

  /** Null when there is no such player. */
  async matches(username: string, page: number): Promise<MatchHistoryResponse | null> {
    const user = await this.users.findByUsername(username);
    if (!user) return null;
    const found = await this.repo.matchesOf(user._id, page * this.pageSize, this.pageSize + 1);
    const shown = found.slice(0, this.pageSize);
    const names = await this.names(shown);
    const items = shown.flatMap((m): MatchHistoryItem[] => {
      const side = sideOf(m, user._id);
      if (!side) return [];
      return [
        {
          id: m._id,
          mode: m.mode,
          themeTitle: m.theme.title,
          playedAt: new Date(m.playedAt).getTime(),
          side,
          won: m.winner === side,
          finals: { A: m.sides.A.score.final, B: m.sides.B.score.final },
          ratingChange: m.sides[side].ratingChange ?? null,
          sides: {
            A: { players: m.sides.A.players, accounts: refs(m.sides.A.accountIds, names) },
            B: { players: m.sides.B.players, accounts: refs(m.sides.B.accountIds, names) },
          },
        },
      ];
    });
    return { items, page, hasMore: found.length > this.pageSize };
  }

  /** Null when there is no such player. */
  async records(username: string, page: number): Promise<RecordsResponse | null> {
    const user = await this.users.findByUsername(username);
    if (!user) return null;
    const found = await this.repo.recordsOf(user._id, page * this.pageSize, this.pageSize + 1);
    const items = found.slice(0, this.pageSize).flatMap((room): RecordItem[] =>
      room.finished
        ? [
            {
              code: room._id,
              name: room.finished.name,
              mode: room.mode,
              finishedAt: room.finished.finishedAt,
            },
          ]
        : [],
    );
    return { items, page, hasMore: found.length > this.pageSize };
  }

  /** Null when there is no such match. */
  async match(id: string): Promise<MatchDetail | null> {
    const m = await this.repo.matchById(id);
    if (!m) return null;
    const names = await this.names([m]);
    const side = (s: Side) => ({
      players: m.sides[s].players,
      accounts: refs(m.sides[s].accountIds, names),
      finalGrid: m.sides[s].finalGrid,
      score: m.sides[s].score,
      ratingChange: m.sides[s].ratingChange ?? null,
    });
    return {
      id: m._id,
      mode: m.mode,
      theme: { title: m.theme.title, bpm: m.theme.bpm },
      playedAt: new Date(m.playedAt).getTime(),
      winner: m.winner,
      votes: { A: m.votes.A, B: m.votes.B },
      judgeComment: m.judgeComment,
      sides: { A: side("A"), B: side("B") },
    };
  }

  private async names(matches: readonly Match[]): Promise<Map<string, AccountRef>> {
    const ids = new Set(
      matches.flatMap((m) => [...(m.sides.A.accountIds ?? []), ...(m.sides.B.accountIds ?? [])]),
    );
    const found = await this.repo.accountNames([...ids]);
    return new Map(found.map((a) => [a.id, { username: a.username, displayName: a.displayName }]));
  }
}

/** Accounts that no longer exist are left out. */
function refs(ids: readonly string[] | undefined, names: Map<string, AccountRef>): AccountRef[] {
  return (ids ?? []).flatMap((id) => {
    const ref = names.get(id);
    return ref ? [ref] : [];
  });
}
