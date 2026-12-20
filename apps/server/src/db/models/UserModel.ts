import mongoose, { Schema, type Model } from "mongoose";

/** Account document (plan §9.4). `passwordHash` never leaves the server. */
export type UserDocument = {
  _id: string;
  username: string;
  displayName: string;
  color: string;
  passwordHash: string;
  createdAt: Date;
};

const UserSchema = new Schema<UserDocument>(
  {
    _id: { type: String, required: true },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    displayName: { type: String, required: true },
    color: { type: String, required: true },
    passwordHash: { type: String, required: true },
    createdAt: { type: Date, required: true },
  },
  { versionKey: false, collection: "users" },
);

export const UserModel: Model<UserDocument> =
  (mongoose.models.User as Model<UserDocument> | undefined) ??
  mongoose.model<UserDocument>("User", UserSchema);
