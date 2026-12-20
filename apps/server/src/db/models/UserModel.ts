import type { AvatarChoice, RatedMode } from "@beatroom/shared";
import mongoose, { Schema, type Model } from "mongoose";

/** One mode's rating and record (plan §7, §9.4, #175). */
export type ModeStats = { rating: number; wins: number; losses: number; played: number };

/** Account document (plan §9.4). `passwordHash` never leaves the server. */
export type UserDocument = {
  _id: string;
  username: string;
  displayName: string;
  color: string;
  passwordHash: string;
  createdAt: Date;
  /** Plan §2.8; absent means initials. Validated with AvatarChoiceSchema before it is written. */
  avatar?: AvatarChoice;
  bio?: string;
  /** Absent until the account's first rated match in that mode. */
  stats?: Partial<Record<RatedMode, ModeStats>>;
};

const ModeStatsSchema = new Schema<ModeStats>(
  {
    rating: { type: Number, required: true },
    wins: { type: Number, required: true },
    losses: { type: Number, required: true },
    played: { type: Number, required: true },
  },
  { _id: false },
);

const UserSchema = new Schema<UserDocument>(
  {
    _id: { type: String, required: true },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    displayName: { type: String, required: true },
    color: { type: String, required: true },
    passwordHash: { type: String, required: true },
    createdAt: { type: Date, required: true },
    avatar: { type: Schema.Types.Mixed },
    bio: { type: String },
    stats: {
      duel: { type: ModeStatsSchema, default: undefined },
      team: { type: ModeStatsSchema, default: undefined },
    },
  },
  { versionKey: false, collection: "users" },
);

// The leaderboard reads qualified players by rating (plan §7).
UserSchema.index({ "stats.duel.played": 1, "stats.duel.rating": -1 });
UserSchema.index({ "stats.team.played": 1, "stats.team.rating": -1 });

export const UserModel: Model<UserDocument> =
  (mongoose.models.User as Model<UserDocument> | undefined) ??
  mongoose.model<UserDocument>("User", UserSchema);
