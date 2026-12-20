import { DEFAULT_AVATAR, RATING_START, type AvatarChoice, type RatedMode } from "@beatroom/shared";
import mongoose from "mongoose";
import { UserModel, type ModeStats, type UserDocument } from "../db/models/UserModel.js";

/** One account's standing in a mode (plan §7). */
export type Standing = ModeStats & {
  accountId: string;
  username: string;
  displayName: string;
  color: string;
  avatar: AvatarChoice;
};

export type RatingUpdate = { accountId: string; delta: number; won: boolean };

/** Ratings live on the account documents (plan §9.4). */
export interface RatingStore {
  /** Current ratings; accounts with no rated match in the mode are left out (they start at 1000). */
  ratingsOf(mode: RatedMode, accountIds: string[]): Promise<Map<string, number>>;
  /** Applies the changes, each atomically on its account, so two matches at once can't clash. */
  apply(mode: RatedMode, updates: RatingUpdate[]): Promise<void>;
  /** Accounts with at least `minPlayed` matches: rating, then wins, high first; then username. */
  top(mode: RatedMode, minPlayed: number, limit: number): Promise<Standing[]>;
  /** One account's standing, or null if it has no rated match in the mode (or doesn't exist). */
  standingOf(mode: RatedMode, accountId: string): Promise<Standing | null>;
  /** How many accounts with at least `minPlayed` matches are rated above `rating`. */
  countAbove(mode: RatedMode, minPlayed: number, rating: number): Promise<number>;
}

function connected(): boolean {
  return mongoose.connection.readyState === mongoose.ConnectionStates.connected;
}

export function toStanding(user: UserDocument, mode: RatedMode): Standing | null {
  const stats = user.stats?.[mode];
  if (!stats) return null;
  return {
    accountId: user._id,
    username: user.username,
    displayName: user.displayName,
    color: user.color,
    avatar: user.avatar ?? DEFAULT_AVATAR,
    rating: stats.rating,
    wins: stats.wins,
    losses: stats.losses,
    played: stats.played,
  };
}

/** `field ?? start` inside an update pipeline. */
const orStart = (field: string, start: number) => ({ $ifNull: ["$" + field, start] });

/** Default store on the `users` collection. Reads give nothing while disconnected; writes throw. */
export class MongooseRatingStore implements RatingStore {
  async ratingsOf(mode: RatedMode, accountIds: string[]): Promise<Map<string, number>> {
    const ratings = new Map<string, number>();
    if (!connected() || accountIds.length === 0) return ratings;
    const users = await UserModel.find({ _id: { $in: accountIds } })
      .lean<UserDocument[]>()
      .exec();
    for (const user of users) {
      const rating = user.stats?.[mode]?.rating;
      if (rating !== undefined) ratings.set(user._id, rating);
    }
    return ratings;
  }

  async apply(mode: RatedMode, updates: RatingUpdate[]): Promise<void> {
    if (updates.length === 0) return;
    if (!connected()) throw new Error("MongoDB is not connected");
    const base = `stats.${mode}`;
    // An update pipeline, so a missing rating starts at 1000 in the same atomic write.
    await UserModel.bulkWrite(
      updates.map(({ accountId, delta, won }) => ({
        updateOne: {
          filter: { _id: accountId },
          update: [
            {
              $set: {
                [`${base}.rating`]: { $add: [orStart(`${base}.rating`, RATING_START), delta] },
                [`${base}.wins`]: { $add: [orStart(`${base}.wins`, 0), won ? 1 : 0] },
                [`${base}.losses`]: { $add: [orStart(`${base}.losses`, 0), won ? 0 : 1] },
                [`${base}.played`]: { $add: [orStart(`${base}.played`, 0), 1] },
              },
            },
          ],
        },
      })),
      { ordered: false },
    );
  }

  async top(mode: RatedMode, minPlayed: number, limit: number): Promise<Standing[]> {
    if (!connected()) return [];
    const users = await UserModel.find({ [`stats.${mode}.played`]: { $gte: minPlayed } })
      .sort({ [`stats.${mode}.rating`]: -1, [`stats.${mode}.wins`]: -1, username: 1 })
      .limit(limit)
      .lean<UserDocument[]>()
      .exec();
    return users.flatMap((u) => toStanding(u, mode) ?? []);
  }

  async standingOf(mode: RatedMode, accountId: string): Promise<Standing | null> {
    if (!connected()) return null;
    const user = await UserModel.findById(accountId).lean<UserDocument>().exec();
    return user ? toStanding(user, mode) : null;
  }

  async countAbove(mode: RatedMode, minPlayed: number, rating: number): Promise<number> {
    if (!connected()) return 0;
    return UserModel.countDocuments({
      [`stats.${mode}.played`]: { $gte: minPlayed },
      [`stats.${mode}.rating`]: { $gt: rating },
    }).exec();
  }
}
