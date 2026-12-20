import { RATING_START, type RatedMode } from "@beatroom/shared";
import type { RatingStore, RatingUpdate, Standing } from "../leaderboard/RatingStore.js";

type Profile = Pick<Standing, "username" | "displayName" | "color" | "avatar">;

/** In-memory RatingStore with the same ordering and rules as the MongoDB one (guide §9). */
export class MemoryRatingStore implements RatingStore {
  readonly profiles = new Map<string, Profile>();
  readonly stats = new Map<string, Standing>(); // key: `${mode}:${accountId}`
  fail = false;

  /** Adds an account; with `stats`, also its standing in `mode`. */
  seed(accountId: string, profile?: Partial<Profile>, mode?: RatedMode, stats?: Partial<Standing>) {
    const full: Profile = {
      username: profile?.username ?? accountId,
      displayName: profile?.displayName ?? profile?.username ?? accountId,
      color: profile?.color ?? "#e0805f",
      avatar: profile?.avatar ?? { kind: "initials" },
    };
    this.profiles.set(accountId, full);
    if (mode) {
      this.stats.set(`${mode}:${accountId}`, {
        accountId,
        ...full,
        rating: RATING_START,
        wins: 0,
        losses: 0,
        played: 0,
        ...stats,
      });
    }
  }

  private check() {
    if (this.fail) return Promise.reject(new Error("DB offline"));
    return Promise.resolve();
  }

  async ratingsOf(mode: RatedMode, accountIds: string[]) {
    await this.check();
    const ratings = new Map<string, number>();
    for (const id of accountIds) {
      const s = this.stats.get(`${mode}:${id}`);
      if (s) ratings.set(id, s.rating);
    }
    return ratings;
  }

  async apply(mode: RatedMode, updates: RatingUpdate[]) {
    await this.check();
    for (const { accountId, delta, won } of updates) {
      const profile = this.profiles.get(accountId);
      if (!profile) continue; // like an update that matches no document
      const key = `${mode}:${accountId}`;
      const s = this.stats.get(key) ?? {
        accountId,
        ...profile,
        rating: RATING_START,
        wins: 0,
        losses: 0,
        played: 0,
      };
      this.stats.set(key, {
        ...s,
        rating: s.rating + delta,
        wins: s.wins + (won ? 1 : 0),
        losses: s.losses + (won ? 0 : 1),
        played: s.played + 1,
      });
    }
  }

  private qualified(mode: RatedMode, minPlayed: number) {
    return [...this.stats.entries()]
      .filter(([key, s]) => key.startsWith(`${mode}:`) && s.played >= minPlayed)
      .map(([, s]) => s);
  }

  async top(mode: RatedMode, minPlayed: number, limit: number) {
    await this.check();
    return this.qualified(mode, minPlayed)
      .sort(
        (a, b) => b.rating - a.rating || b.wins - a.wins || a.username.localeCompare(b.username),
      )
      .slice(0, limit)
      .map((s) => ({ ...s }));
  }

  async standingOf(mode: RatedMode, accountId: string) {
    await this.check();
    const s = this.stats.get(`${mode}:${accountId}`);
    return s ? { ...s } : null;
  }

  async countAbove(mode: RatedMode, minPlayed: number, rating: number) {
    await this.check();
    return this.qualified(mode, minPlayed).filter((s) => s.rating > rating).length;
  }
}
