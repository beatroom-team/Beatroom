import { MODES, type Room } from "@beatroom/shared";
import mongoose, { Schema, type Model } from "mongoose";
import { GridSchema } from "./gridSchema.js";

const ReviewRatingSchema = new Schema(
  {
    value: { type: Number, min: 1, max: 5, required: true },
    reason: { type: String, required: true },
  },
  { _id: false },
);

/** Beat review (plan §7, §9.1): feedback only. */
const BeatReviewSchema = new Schema(
  {
    text: { type: String, required: true },
    ratings: {
      groove: { type: ReviewRatingSchema, required: true },
      variety: { type: ReviewRatingSchema, required: true },
      melody: { type: ReviewRatingSchema, required: true },
      energy: { type: ReviewRatingSchema, required: true },
    },
  },
  { _id: false },
);

/**
 * Persisted Room schema (plan §9.1, guide §5.7).
 * Intentionally excludes all in-memory-only fields (users, transport, match, chaos, dirty).
 */
const RoomSchema = new Schema<Room>(
  {
    _id: { type: String, required: true },
    mode: { type: String, enum: MODES, required: true },
    maxPlayers: { type: Number, enum: [2, 4], required: true },
    bpm: { type: Number, required: true },
    grids: {
      main: { type: GridSchema, required: false },
      A: { type: GridSchema, required: false },
      B: { type: GridSchema, required: false },
    },
    version: { type: Number, required: true, default: 0 },
    // Set once by finish-work (plan §2.6).
    finished: {
      type: new Schema(
        {
          name: { type: String, required: true },
          finishedAt: { type: Number, required: true },
          by: { type: String, required: true },
          // Missing on records finished before #141.
          review: { type: BeatReviewSchema, required: false },
          accountIds: { type: [String], default: undefined },
        },
        { _id: false },
      ),
      required: false,
    },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  {
    collection: "rooms",
    versionKey: false,
  },
);

// Serves a profile's records (plan §2.8), newest first.
RoomSchema.index({ "finished.accountIds": 1, "finished.finishedAt": -1 });

export const RoomModel: Model<Room> =
  (mongoose.models.Room as Model<Room> | undefined) ?? mongoose.model<Room>("Room", RoomSchema);
