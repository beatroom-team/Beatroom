import { z } from "zod";
import {
  BPM_MAX,
  BPM_MIN,
  FILTER_MAX_HZ,
  FILTER_MIN_HZ,
  GRID_IDS,
  KEYS_SCALE,
  MIX_TRACK_IDS,
  MODES,
  ROLES,
  ROOM_CODE_LENGTH,
  SIDES,
  STEPS,
  TRACK_IDS,
  VOLUME_MAX,
  VOLUME_MIN,
  WET_MAX,
  WET_MIN,
} from "./constants.js";
import type { BeatReview } from "./model.js";

const ROOM_CODE_REGEX = new RegExp(`^[a-z0-9]{${ROOM_CODE_LENGTH}}$`);
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

// Primitive enum and identifier schemas (plan §9, §10; guide §4.2)
export const ModeSchema = z.enum(MODES);
export const GridIdSchema = z.enum(GRID_IDS);
export const SideSchema = z.enum(SIDES);
export const RoleSchema = z.enum(ROLES);
export const TrackIdSchema = z.enum(TRACK_IDS);
export const MixTrackIdSchema = z.enum(MIX_TRACK_IDS);
export const RoomCodeSchema = z
  .string()
  .regex(ROOM_CODE_REGEX, `Room code must be ${ROOM_CODE_LENGTH} lowercase alphanumeric chars`);

// REST payload schemas (plan §10.1)
export const CreateRoomSchema = z.object({
  mode: ModeSchema,
});
export type CreateRoomPayload = z.infer<typeof CreateRoomSchema>;

export const RoomCodeParamSchema = z.object({
  code: RoomCodeSchema,
});
export type RoomCodeParam = z.infer<typeof RoomCodeParamSchema>;

// Socket C -> S payload schemas — all modes (plan §10.2)
export const JoinRoomSchema = z.object({
  roomCode: RoomCodeSchema,
  nickname: z.string().trim().min(1).max(24),
  color: z.string().regex(HEX_COLOR_REGEX, "Color must be a 6-digit hex code"),
  role: RoleSchema,
});
export type JoinRoomPayload = z.infer<typeof JoinRoomSchema>;

export const ToggleStepSchema = z.object({
  gridId: GridIdSchema,
  trackId: TrackIdSchema,
  step: z
    .number()
    .int()
    .min(0)
    .max(STEPS - 1),
  value: z.boolean(),
});
export type ToggleStepPayload = z.infer<typeof ToggleStepSchema>;

export const SetNoteSchema = z.object({
  gridId: GridIdSchema,
  step: z
    .number()
    .int()
    .min(0)
    .max(STEPS - 1),
  pitch: z
    .number()
    .int()
    .refine(
      (pitch) => (KEYS_SCALE as readonly number[]).includes(pitch),
      "Pitch must be a C major note from C3 to B4",
    ),
  on: z.boolean(),
});
export type SetNotePayload = z.infer<typeof SetNoteSchema>;

export const SetBpmSchema = z.object({
  bpm: z.number().int().min(BPM_MIN).max(BPM_MAX),
});
export type SetBpmPayload = z.infer<typeof SetBpmSchema>;

export const TrackEffectsPatchSchema = z
  .object({
    filterFreq: z.number().min(FILTER_MIN_HZ).max(FILTER_MAX_HZ).optional(),
    reverbWet: z.number().min(WET_MIN).max(WET_MAX).optional(),
    delayWet: z.number().min(WET_MIN).max(WET_MAX).optional(),
  })
  .strict();

export const TrackPatchSchema = z
  .object({
    volume: z.number().min(VOLUME_MIN).max(VOLUME_MAX).optional(),
    muted: z.boolean().optional(),
    effects: TrackEffectsPatchSchema.optional(),
  })
  .strict()
  .refine(
    (patch) =>
      patch.volume !== undefined ||
      patch.muted !== undefined ||
      (patch.effects !== undefined && Object.keys(patch.effects).length > 0),
    "Track patch must include at least one property to update",
  );
export type TrackPatchInput = z.infer<typeof TrackPatchSchema>;

export const SetTrackSchema = z.object({
  gridId: GridIdSchema,
  trackId: MixTrackIdSchema,
  patch: TrackPatchSchema,
});
export type SetTrackPayload = z.infer<typeof SetTrackSchema>;

export const PlaySchema = z.object({});
export type PlayPayload = z.infer<typeof PlaySchema>;

export const StopSchema = z.object({});
export type StopPayload = z.infer<typeof StopSchema>;

export const ClockPingSchema = z.object({
  t0: z.number().finite(),
});
export type ClockPingPayload = z.infer<typeof ClockPingSchema>;

export const CURSOR_AREAS = ["grid", "keys"] as const;
export type CursorArea = (typeof CURSOR_AREAS)[number];

export const CursorMoveSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  /** Which box x and y are fractions of; missing means the drum grid (plan §2.4). */
  area: z.enum(CURSOR_AREAS).optional(),
  /** The hovered piano roll row, only over the keys. */
  pitch: z
    .number()
    .int()
    .refine((p) => (KEYS_SCALE as readonly number[]).includes(p), "Not a keys scale pitch")
    .optional(),
});
export type CursorMovePayload = z.infer<typeof CursorMoveSchema>;

// Socket C -> S payload schemas — challenge modes (plan §10.3)
export const ChooseSideSchema = z.object({
  side: SideSchema,
});
export type ChooseSidePayload = z.infer<typeof ChooseSideSchema>;

export const SetReadySchema = z.object({
  ready: z.boolean(),
});
export type SetReadyPayload = z.infer<typeof SetReadySchema>;

export const CastVoteSchema = z.object({
  side: SideSchema,
});
export type CastVotePayload = z.infer<typeof CastVoteSchema>;

export const RematchSchema = z.object({});
export type RematchPayload = z.infer<typeof RematchSchema>;

// Theme pool schemas (plan §2 "Theme draw", §7, §9.2; guide §8.4)

/** Longest theme title, after trimming. */
export const THEME_TITLE_MAX = 40;
/** Most constraints one theme may set. */
export const THEME_CONSTRAINTS_MAX = 6;
/** Smallest theme pool the server accepts. */
export const THEME_POOL_MIN = 10;

const StepIndexSchema = z
  .number()
  .int()
  .min(0)
  .max(STEPS - 1);

export const ConstraintSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("maxTracks"),
      value: z.number().int().min(1).max(MIX_TRACK_IDS.length),
    })
    .strict(),
  z
    .object({
      kind: z.literal("requireStep"),
      trackId: MixTrackIdSchema,
      steps: z
        .array(StepIndexSchema)
        .min(1)
        .refine((steps) => new Set(steps).size === steps.length, "Steps must be unique"),
    })
    .strict(),
  z
    .object({
      kind: z.literal("forbidTrack"),
      trackId: MixTrackIdSchema,
    })
    .strict(),
]);

export const ThemeSchema = z
  .object({
    title: z.string().trim().min(1).max(THEME_TITLE_MAX),
    bpm: z.number().int().min(BPM_MIN).max(BPM_MAX),
    constraints: z.array(ConstraintSchema).min(1).max(THEME_CONSTRAINTS_MAX),
  })
  .strict()
  .superRefine((theme, ctx) => {
    // Reject themes nobody can satisfy in full (plan §7 "Theme compliance").
    const required = new Set<string>();
    const forbidden = new Set<string>();
    let maxTracks: { value: number; index: number } | null = null;

    for (const [index, constraint] of theme.constraints.entries()) {
      const path = ["constraints", index];
      if (constraint.kind === "requireStep") {
        required.add(constraint.trackId);
      } else if (constraint.kind === "forbidTrack") {
        if (forbidden.has(constraint.trackId)) {
          ctx.addIssue({ code: "custom", path, message: `${constraint.trackId} forbidden twice` });
        }
        forbidden.add(constraint.trackId);
      } else if (maxTracks) {
        ctx.addIssue({ code: "custom", path, message: "Only one maxTracks constraint allowed" });
      } else {
        maxTracks = { value: constraint.value, index };
      }
    }

    for (const trackId of required) {
      if (forbidden.has(trackId)) {
        ctx.addIssue({
          code: "custom",
          path: ["constraints"],
          message: `${trackId} is both required and forbidden`,
        });
      }
    }

    if (maxTracks && maxTracks.value < required.size) {
      ctx.addIssue({
        code: "custom",
        path: ["constraints", maxTracks.index],
        message: `maxTracks ${maxTracks.value} is below the ${required.size} required tracks`,
      });
    }
  });

export const ThemePoolSchema = z
  .array(ThemeSchema)
  .min(THEME_POOL_MIN)
  .superRefine((pool, ctx) => {
    const seen = new Set<string>();
    pool.forEach((theme, index) => {
      const key = theme.title.toLowerCase();
      if (seen.has(key)) {
        ctx.addIssue({
          code: "custom",
          path: [index, "title"],
          message: `Duplicate title "${theme.title}"`,
        });
      }
      seen.add(key);
    });
  });

/** Longest record name, after trimming and collapsing spaces (plan §2.6). */
export const RECORD_NAME_MAX = 60;

export const FinishWorkSchema = z.object({
  name: z
    .string()
    .transform((name) => name.replace(/\s+/g, " ").trim())
    .pipe(
      z
        .string()
        .min(1, "Name the record")
        .max(RECORD_NAME_MAX, `At most ${RECORD_NAME_MAX} characters`)
        // Control characters (U+0000–U+001F and DEL) never belong in a name people read.
        .refine(
          (name) => [...name].every((c) => (c.codePointAt(0) ?? 0) > 0x1f && c !== "\u007f"),
          "No control characters",
        ),
    ),
});
export type FinishWorkPayload = z.infer<typeof FinishWorkSchema>;

const ReviewRatingSchema = z.object({
  value: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  reason: z.string().min(1),
});

/** Server -> client beat review (plan §7, §9.1). */
export const BeatReviewSchema = z.object({
  text: z.string().min(1),
  ratings: z.object({
    groove: ReviewRatingSchema,
    variety: ReviewRatingSchema,
    melody: ReviewRatingSchema,
    energy: ReviewRatingSchema,
  }),
}) satisfies z.ZodType<BeatReview>;
