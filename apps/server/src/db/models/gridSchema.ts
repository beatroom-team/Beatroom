import { KEYS_TRACK_ID, TRACK_IDS } from "@beatroom/shared";
import { Schema } from "mongoose";

/** Grid sub-schemas shared by the Room (plan §9.1) and Match (plan §9.2) models. */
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

export const GridSchema = new Schema(
  {
    tracks: { type: [TrackSchema], required: true },
    // Optional so rooms saved before the keys track still load; hydration fills it in.
    keys: { type: KeysTrackSchema, required: false },
  },
  { _id: false },
);
