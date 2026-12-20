import { randomUUID } from "node:crypto";
import { RATING_START, SIDES, type Match, type MatchResultsPayload } from "@beatroom/shared";
import mongoose from "mongoose";
import type { RatingStore, RatingUpdate } from "../leaderboard/RatingStore.js";
import { rateMatch } from "../leaderboard/ratings.js";
import { logger, type Logger } from "../logger.js";
import type { LiveMatchState, LiveRoom } from "../rooms/types.js";
import { buildMatchDocument } from "./matchDocument.js";
import { MatchModel } from "./models/MatchModel.js";

/** How many matches `GET /api/matches/recent` returns (plan §10.1). */
export const RECENT_MATCHES_LIMIT = 20;

export interface MatchRepository {
  insert(match: Match): Promise<void>;
  findRecent(limit: number): Promise<Match[]>;
}

/** Default Mongoose-backed MatchRepository; refuses writes and reads nothing while disconnected. */
export class MongooseMatchRepository implements MatchRepository {
  async insert(match: Match): Promise<void> {
    if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected) {
      throw new Error("MongoDB is not connected");
    }
    await MatchModel.create(match);
  }

  async findRecent(limit: number): Promise<Match[]> {
    if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected) {
      return [];
    }
    return MatchModel.find().sort({ playedAt: -1 }).limit(limit).lean<Match[]>().exec();
  }
}

export type MatchArchiveOptions = {
  log?: Logger;
  now?: () => number;
  newId?: () => string;
  /** Where ratings live (plan §7, #175). Omitted: matches are saved but never rated. */
  ratings?: RatingStore;
};

/**
 * Stores finished matches (plan §6.9, §9.2, guide §5.7): one insert per Results phase,
 * failures logged and never retried or thrown, so a live room never crashes on DB errors.
 */
export class MatchArchive {
  private readonly log: Logger;
  private readonly now: () => number;
  private readonly newId: () => string;
  private readonly ratings: RatingStore | undefined;
  /** Last saved phaseId per match state (the state object is reused across rematches). */
  private readonly savedPhase = new WeakMap<LiveMatchState, number>();

  constructor(
    private readonly repo: MatchRepository,
    options: MatchArchiveOptions = {},
  ) {
    this.log = options.log ?? logger;
    this.now = options.now ?? Date.now;
    this.newId = options.newId ?? randomUUID;
    this.ratings = options.ratings;
  }

  /** Inserts the finished match once per Results phase. Resolves true only when it saved. */
  async record(room: LiveRoom, results: MatchResultsPayload): Promise<boolean> {
    const match = room.match;
    if (!match || this.savedPhase.get(match) === match.phaseId) return false;

    const doc = buildMatchDocument(room, results, {
      id: this.newId(),
      playedAt: new Date(this.now()),
    });
    if (!doc) return false;

    // Mark before awaiting so an overlapping call cannot insert the same match twice.
    this.savedPhase.set(match, match.phaseId);
    const updates = await this.rate(room._id, doc);
    try {
      await this.repo.insert(doc);
      this.log.info(room._id, "Saved finished match", { matchId: doc._id, winner: doc.winner });
    } catch (err) {
      this.log.error(room._id, "Failed to save finished match; not retried", err);
      return false;
    }
    // Ratings change only once the match is saved, so a rating never points at a lost match.
    if (updates.length > 0) {
      try {
        await this.ratings?.apply(doc.mode, updates);
      } catch (err) {
        this.log.error(room._id, "Failed to update ratings; not retried", err);
      }
    }
    return true;
  }

  /**
   * Rates the match (plan §7): writes each side's `ratingChange` on the document and returns
   * the per-account updates. Nothing when it isn't rated or the ratings can't be read.
   */
  private async rate(roomCode: string, doc: Match): Promise<RatingUpdate[]> {
    if (!this.ratings) return [];
    const accountIds = { A: doc.sides.A.accountIds ?? [], B: doc.sides.B.accountIds ?? [] };
    let current: Map<string, number>;
    try {
      current = await this.ratings.ratingsOf(doc.mode, [...accountIds.A, ...accountIds.B]);
    } catch (err) {
      this.log.error(roomCode, "Failed to read ratings; match saved unrated", err);
      return [];
    }
    const change = rateMatch(
      { accountIds, winner: doc.winner },
      (id) => current.get(id) ?? RATING_START,
    );
    if (!change) return [];
    return SIDES.flatMap((side) => {
      doc.sides[side].ratingChange = change[side];
      return accountIds[side].map((accountId) => ({
        accountId,
        delta: change[side],
        won: doc.winner === side,
      }));
    });
  }

  /** The most recent finished matches, newest first. Repository errors propagate. */
  recent(): Promise<Match[]> {
    return this.repo.findRecent(RECENT_MATCHES_LIMIT);
  }
}
