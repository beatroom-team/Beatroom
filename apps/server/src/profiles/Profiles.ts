import {
  DEFAULT_AVATAR,
  LEADERBOARD_MIN_PLAYED,
  RATED_MODES,
  type ProfileModeStats,
  type PublicProfile,
} from "@beatroom/shared";
import type { UserRepository } from "../auth/AuthService.js";
import type { ModeStats, UserDocument } from "../db/models/UserModel.js";
import type { RatingStore } from "../leaderboard/RatingStore.js";

/**
 * Public profiles (plan §2.8): what anyone may see about an account. Never the hash, the
 * account id or a session.
 */
export class Profiles {
  constructor(
    private readonly users: UserRepository,
    private readonly ratings: RatingStore,
    private readonly minPlayed: number = LEADERBOARD_MIN_PLAYED,
  ) {}

  /** The profile for a username (already lowercased by UsernameSchema), or null. */
  async byUsername(username: string): Promise<PublicProfile | null> {
    const user = await this.users.findByUsername(username);
    if (!user) return null;

    const stats: PublicProfile["stats"] = {};
    await Promise.all(
      RATED_MODES.map(async (mode) => {
        const modeStats = user.stats?.[mode];
        if (modeStats) stats[mode] = await this.withRank(mode, modeStats);
      }),
    );
    return toPublicProfile(user, stats);
  }

  private async withRank(
    mode: (typeof RATED_MODES)[number],
    s: ModeStats,
  ): Promise<ProfileModeStats> {
    // Same rule as the leaderboard: shared ranks, none while provisional (plan §7).
    const rank =
      s.played < this.minPlayed
        ? null
        : (await this.ratings.countAbove(mode, this.minPlayed, s.rating)) + 1;
    return { rating: s.rating, wins: s.wins, losses: s.losses, played: s.played, rank };
  }
}

function toPublicProfile(user: UserDocument, stats: PublicProfile["stats"]): PublicProfile {
  return {
    username: user.username,
    displayName: user.displayName,
    color: user.color,
    avatar: user.avatar ?? DEFAULT_AVATAR,
    bio: user.bio ?? "",
    createdAt: new Date(user.createdAt).getTime(),
    stats,
  };
}
