import { SIDES, type Match } from "@beatroom/shared";
import mongoose, { Schema, type Model } from "mongoose";
import { GridSchema } from "./gridSchema.js";

const ScoreSchema = new Schema(
  {
    groove: { type: Number, required: true },
    density: { type: Number, required: true },
    syncopation: { type: Number, required: true },
    variety: { type: Number, required: true },
    theme: { type: Number, required: true },
    algorithm: { type: Number, required: true },
    vote: { type: Number, required: true },
    final: { type: Number, required: true },
  },
  { _id: false },
);

const MatchSideSchema = new Schema(
  {
    players: { type: [String], required: true },
    finalGrid: { type: GridSchema, required: true },
    score: { type: ScoreSchema, required: true },
    // #175: absent on matches saved before accounts existed.
    accountIds: { type: [String], default: undefined },
    ratingChange: { type: Number },
  },
  { _id: false },
);

const ThemeSchema = new Schema(
  {
    title: { type: String, required: true },
    bpm: { type: Number, required: true },
    constraints: { type: [Schema.Types.Mixed], required: true },
  },
  { _id: false },
);

/**
 * Finished match document (plan §9.2, guide §5.7), inserted once per Results phase.
 */
const MatchSchema = new Schema<Match>(
  {
    _id: { type: String, required: true },
    roomCode: { type: String, required: true },
    mode: { type: String, enum: ["duel", "team"], required: true },
    theme: { type: ThemeSchema, required: true },
    sides: {
      A: { type: MatchSideSchema, required: true },
      B: { type: MatchSideSchema, required: true },
    },
    votes: {
      A: { type: Number, required: true },
      B: { type: Number, required: true },
    },
    winner: { type: String, enum: SIDES, required: true },
    judgeComment: { type: String, required: true },
    playedAt: { type: Date, required: true },
  },
  {
    collection: "matches",
    versionKey: false,
  },
);

// Serves GET /api/matches/recent (newest first).
MatchSchema.index({ playedAt: -1 });
// Serve a profile's match history (plan §2.8): one index per side for the $or.
MatchSchema.index({ "sides.A.accountIds": 1, playedAt: -1 });
MatchSchema.index({ "sides.B.accountIds": 1, playedAt: -1 });

export const MatchModel: Model<Match> =
  (mongoose.models.Match as Model<Match> | undefined) ??
  mongoose.model<Match>("Match", MatchSchema);
