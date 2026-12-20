import { z } from "zod";
import { AvatarChoiceSchema } from "./auth.js";

// Public profiles (plan §2.8, §10.1, #176).

export const ProfileModeStatsSchema = z.object({
  rating: z.number().int(),
  wins: z.number().int().min(0),
  losses: z.number().int().min(0),
  played: z.number().int().min(0),
  /** Null while the player is provisional (fewer than 3 rated matches). */
  rank: z.number().int().min(1).nullable(),
});
export type ProfileModeStats = z.infer<typeof ProfileModeStatsSchema>;

export const PublicProfileSchema = z.object({
  username: z.string(),
  displayName: z.string(),
  color: z.string(),
  avatar: AvatarChoiceSchema,
  bio: z.string(),
  /** Server time in ms. */
  createdAt: z.number(),
  /** Absent for a mode the player has no rated match in. */
  stats: z.object({
    duel: ProfileModeStatsSchema.optional(),
    team: ProfileModeStatsSchema.optional(),
  }),
});
export type PublicProfile = z.infer<typeof PublicProfileSchema>;

export const ProfileResponseSchema = z.object({ profile: PublicProfileSchema });
export type ProfileResponse = z.infer<typeof ProfileResponseSchema>;
