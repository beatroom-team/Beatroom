import { describe, expect, it } from "vitest";
import {
  LEADERBOARD_DEFAULT_LIMIT,
  LeaderboardMeSchema,
  LeaderboardQuerySchema,
} from "./leaderboard.js";

describe("LeaderboardQuerySchema", () => {
  it("accepts the rated modes and defaults the limit", () => {
    expect(LeaderboardQuerySchema.parse({ mode: "duel" })).toEqual({
      mode: "duel",
      limit: LEADERBOARD_DEFAULT_LIMIT,
    });
    expect(LeaderboardQuerySchema.parse({ mode: "team", limit: "10" }).limit).toBe(10);
  });

  it.each([
    { mode: "jam" },
    { mode: "chaos" },
    {},
    { mode: "duel", limit: "0" },
    { mode: "duel", limit: "101" },
    { mode: "duel", limit: "2.5" },
  ])("rejects %j", (query) => {
    expect(LeaderboardQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe("LeaderboardMeSchema", () => {
  it("accepts a rank, a provisional player or a guest", () => {
    const entry = {
      rank: 2,
      username: "kit",
      displayName: "kit",
      color: "#e0805f",
      avatar: { kind: "initials" as const },
      rating: 1016,
      wins: 3,
      losses: 1,
      played: 4,
    };
    expect(LeaderboardMeSchema.safeParse({ rank: 2, entry }).success).toBe(true);
    expect(LeaderboardMeSchema.safeParse({ provisional: true, played: 1 }).success).toBe(true);
    expect(LeaderboardMeSchema.safeParse(null).success).toBe(true);
  });
});
