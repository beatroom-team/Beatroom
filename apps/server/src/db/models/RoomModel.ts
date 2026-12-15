import { KEYS_TRACK_ID, MODES, TRACK_IDS, type Room } from "@beatroom/shared";
import mongoose, { Schema, type Model } from "mongoose";

const TrackEffectsSchema = new Schema(
  {
    filterFreq: { type: Number, required: true },
    reverbWet: { type: Number, required: true },
    delayWet: { type: Number, required: true },
  },
  { _id: false },
);

const TrackSchema = new Schema(
  {
    id: { type: String, enum: TRACK_IDS, required: true },
    sample: { type: String, required: true },
    pattern: { type: [Schema.Types.Mixed], required: true },
    volume: { type: Number, required: true },
    muted: { type: Boolean, required: true },
    effects: { type: TrackEffectsSchema, required: true },
  },
  { _id: false },
);

const NoteSchema = new Schema(
  {
    step: { type: Number, required: true },
    pitch: { type: Number, required: true },
    by: { type: String, required: true },
  },
  { _id: false },
);

const KeysTrackSchema = new Schema(
  {
    id: { type: String, enum: [KEYS_TRACK_ID], required: true },
    notes: { type: [NoteSchema], required: true },
    volume: { type: Number, required: true },
    muted: { type: Boolean, required: true },
    effects: { type: TrackEffectsSchema, required: true },
  },
  { _id: false },
);

const GridSchema = new Schema(
  {
    tracks: { type: [TrackSchema], required: true },
    // Optional so rooms saved before the keys track still load; hydration fills it in.
    keys: { type: KeysTrackSchema, required: false },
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

export const RoomModel: Model<Room> =
  (mongoose.models.Room as Model<Room> | undefined) ?? mongoose.model<Room>("Room", RoomSchema);
