import { z } from "zod";
import { AvatarChoiceSchema } from "./auth.js";

// Ratings and the leaderboard (plan §7, §10.1, #175).

/** The challenge modes that have a winner and so a rating. */
export const RATED_MODES = ["duel", "team"] as const;
export type RatedMode = (typeof RATED_MODES)[number];

export const RATING_START = 1000;
export const RATING_K = 32;
/** Players with fewer rated matches than this in a mode are provisional and not listed. */
export const LEADERBOARD_MIN_PLAYED = 3;
export const LEADERBOARD_DEFAULT_LIMIT = 50;
export const LEADERBOARD_MAX_LIMIT = 100;

/** Query of `GET /api/leaderboard`. */
export const LeaderboardQuerySchema = z.object({
  mode: z.enum(RATED_MODES),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(LEADERBOARD_MAX_LIMIT)
    .default(LEADERBOARD_DEFAULT_LIMIT),
});
export type LeaderboardQuery = z.infer<typeof LeaderboardQuerySchema>;

export const LeaderboardEntrySchema = z.object({
  rank: z.number().int().min(1),
  username: z.string(),
  displayName: z.string(),
  color: z.string(),
  /** The profile picture (plan §2.8, #176). */
  avatar: AvatarChoiceSchema,
  rating: z.number().int(),
  wins: z.number().int().min(0),
  losses: z.number().int().min(0),
  played: z.number().int().min(0),
});
export type LeaderboardEntry = z.infer<typeof LeaderboardEntrySchema>;

/** The caller's own standing: ranked, still provisional, or a guest (null). */
export const LeaderboardMeSchema = z.union([
  z.object({ rank: z.number().int().min(1), entry: LeaderboardEntrySchema }),
  z.object({ provisional: z.literal(true), played: z.number().int().min(0) }),
  z.null(),
]);
export type LeaderboardMe = z.infer<typeof LeaderboardMeSchema>;

export const LeaderboardResponseSchema = z.object({
  mode: z.enum(RATED_MODES),
  entries: z.array(LeaderboardEntrySchema),
  me: LeaderboardMeSchema,
});
export type LeaderboardResponse = z.infer<typeof LeaderboardResponseSchema>;
