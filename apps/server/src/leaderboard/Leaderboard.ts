import {
  LEADERBOARD_MIN_PLAYED,
  type LeaderboardEntry,
  type LeaderboardMe,
  type LeaderboardResponse,
  type RatedMode,
} from "@beatroom/shared";
import type { RatingStore, Standing } from "./RatingStore.js";

function toEntry(standing: Standing, rank: number): LeaderboardEntry {
  return {
    rank,
    username: standing.username,
    displayName: standing.displayName,
    color: standing.color,
    avatar: standing.avatar,
    rating: standing.rating,
    wins: standing.wins,
    losses: standing.losses,
    played: standing.played,
  };
}

/**
 * Ranks standings that are already sorted best first (plan §7): equal ratings share a rank,
 * and the next rating's rank skips past them (1, 2, 2, 4).
 */
export function rankStandings(sorted: Standing[]): LeaderboardEntry[] {
  let rank = 0;
  return sorted.map((standing, i) => {
    if (i === 0 || standing.rating !== sorted[i - 1]?.rating) rank = i + 1;
    return toEntry(standing, rank);
  });
}

/** The leaderboard and a caller's own standing (plan §7, §10.1). */
export class Leaderboard {
  constructor(
    private readonly store: RatingStore,
    private readonly minPlayed: number = LEADERBOARD_MIN_PLAYED,
  ) {}

  async get(mode: RatedMode, limit: number, accountId?: string): Promise<LeaderboardResponse> {
    const [top, me] = await Promise.all([
      this.store.top(mode, this.minPlayed, limit),
      accountId ? this.standingOf(mode, accountId) : Promise.resolve(null),
    ]);
    return { mode, entries: rankStandings(top), me };
  }

  private async standingOf(mode: RatedMode, accountId: string): Promise<LeaderboardMe> {
    const standing = await this.store.standingOf(mode, accountId);
    if (!standing || standing.played < this.minPlayed) {
      return { provisional: true, played: standing?.played ?? 0 };
    }
    const above = await this.store.countAbove(mode, this.minPlayed, standing.rating);
    return { rank: above + 1, entry: toEntry(standing, above + 1) };
  }
}
