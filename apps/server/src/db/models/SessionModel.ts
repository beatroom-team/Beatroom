import mongoose, { Schema, type Model } from "mongoose";

/** Session document (plan §9.4): keyed by the token's SHA-256, never the token itself. */
export type SessionDocument = {
  _id: string;
  userId: string;
  createdAt: Date;
  expiresAt: Date;
};

const SessionSchema = new Schema<SessionDocument>(
  {
    _id: { type: String, required: true },
    userId: { type: String, required: true, index: true },
    createdAt: { type: Date, required: true },
    // TTL index: MongoDB removes a session soon after it expires.
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { versionKey: false, collection: "sessions" },
);

export const SessionModel: Model<SessionDocument> =
  (mongoose.models.Session as Model<SessionDocument> | undefined) ??
  mongoose.model<SessionDocument>("Session", SessionSchema);
