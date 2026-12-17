import { randomUUID } from "node:crypto";
import type { Match, MatchResultsPayload } from "@beatroom/shared";
import mongoose from "mongoose";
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
};

/**
 * Stores finished matches (plan §6.9, §9.2, guide §5.7): one insert per Results phase,
 * failures logged and never retried or thrown, so a live room never crashes on DB errors.
 */
export class MatchArchive {
  private readonly log: Logger;
  private readonly now: () => number;
  private readonly newId: () => string;
  /** Last saved phaseId per match state (the state object is reused across rematches). */
  private readonly savedPhase = new WeakMap<LiveMatchState, number>();

  constructor(
    private readonly repo: MatchRepository,
    options: MatchArchiveOptions = {},
  ) {
    this.log = options.log ?? logger;
    this.now = options.now ?? Date.now;
    this.newId = options.newId ?? randomUUID;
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
    try {
      await this.repo.insert(doc);
      this.log.info(room._id, "Saved finished match", { matchId: doc._id, winner: doc.winner });
      return true;
    } catch (err) {
      this.log.error(room._id, "Failed to save finished match; not retried", err);
      return false;
    }
  }

  /** The most recent finished matches, newest first. Repository errors propagate. */
  recent(): Promise<Match[]> {
    return this.repo.findRecent(RECENT_MATCHES_LIMIT);
  }
}
