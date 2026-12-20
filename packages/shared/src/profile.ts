import { z } from "zod";
import { AvatarChoiceSchema } from "./auth.js";
import { MODES, SIDES } from "./constants.js";
import type { Grid } from "./model.js";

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

// History and records (plan §2.8, §10.1, #176).

export const HISTORY_PAGE_SIZE = 20;
/** Deep pages are refused: 500 pages of 20 is far past any real history. */
export const HISTORY_PAGE_MAX = 500;

export const HistoryQuerySchema = z.object({
  page: z.coerce.number().int().min(0).max(HISTORY_PAGE_MAX).default(0),
});

/** An account as history shows it: enough to link its profile, never its id. */
export const AccountRefSchema = z.object({ username: z.string(), displayName: z.string() });
export type AccountRef = z.infer<typeof AccountRefSchema>;

const SideRefSchema = z.object({
  /** Nicknames of everyone who played the side. */
  players: z.array(z.string()),
  /** The signed-in players among them. */
  accounts: z.array(AccountRefSchema),
});

export const MatchHistoryItemSchema = z.object({
  id: z.string(),
  mode: z.enum(["duel", "team"]),
  themeTitle: z.string(),
  /** Server time in ms. */
  playedAt: z.number(),
  /** The side this profile's player was on. */
  side: z.enum(SIDES),
  won: z.boolean(),
  finals: z.object({ A: z.number(), B: z.number() }),
  /** This player's rating change; null when the match was not rated. */
  ratingChange: z.number().int().nullable(),
  sides: z.object({ A: SideRefSchema, B: SideRefSchema }),
});
export type MatchHistoryItem = z.infer<typeof MatchHistoryItemSchema>;

export const RecordItemSchema = z.object({
  /** Room code: the record's room opens on its outcome screen. */
  code: z.string(),
  name: z.string(),
  mode: z.enum(MODES),
  finishedAt: z.number(),
});
export type RecordItem = z.infer<typeof RecordItemSchema>;

const page = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), page: z.number().int().min(0), hasMore: z.boolean() });

export const MatchHistoryResponseSchema = page(MatchHistoryItemSchema);
export type MatchHistoryResponse = z.infer<typeof MatchHistoryResponseSchema>;
export const RecordsResponseSchema = page(RecordItemSchema);
export type RecordsResponse = z.infer<typeof RecordsResponseSchema>;

const ScoreSchema = z.object({
  groove: z.number(),
  density: z.number(),
  syncopation: z.number(),
  variety: z.number(),
  theme: z.number(),
  algorithm: z.number(),
  vote: z.number(),
  final: z.number(),
});

const MatchDetailSideSchema = SideRefSchema.extend({
  /** Shown only once the match is over, so it never leaks during a match (plan §2.8). */
  finalGrid: z.custom<Grid>((v) => typeof v === "object" && v !== null && "tracks" in v),
  score: ScoreSchema,
  ratingChange: z.number().int().nullable(),
});

/** `GET /api/matches/:id`: one finished match, read-only (plan §2.8, §9.2). */
export const MatchDetailSchema = z.object({
  id: z.string(),
  mode: z.enum(["duel", "team"]),
  theme: z.object({ title: z.string(), bpm: z.number() }),
  playedAt: z.number(),
  winner: z.enum(SIDES),
  votes: z.object({ A: z.number(), B: z.number() }),
  judgeComment: z.string(),
  sides: z.object({ A: MatchDetailSideSchema, B: MatchDetailSideSchema }),
});
export type MatchDetail = z.infer<typeof MatchDetailSchema>;
export const MatchDetailResponseSchema = z.object({ match: MatchDetailSchema });
