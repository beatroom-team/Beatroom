import { describe, expect, it } from "vitest";
import { MemoryRatingStore } from "../test/ratingFakes.js";
import { Leaderboard, rankStandings } from "./Leaderboard.js";
import type { Standing } from "./RatingStore.js";

const standing = (username: string, rating: number, played = 5, wins = 3): Standing => ({
  accountId: username,
  username,
  displayName: username,
  color: "#e0805f",
  avatar: { kind: "initials" },
  rating,
  wins,
  losses: played - wins,
  played,
});

describe("rankStandings", () => {
  it("shares a rank between equal ratings and skips after them", () => {
    const ranks = rankStandings([
      standing("a", 1100),
      standing("b", 1050),
      standing("c", 1050),
      standing("d", 1000),
    ]).map((e) => e.rank);
    expect(ranks).toEqual([1, 2, 2, 4]);
  });

  it("never exposes the account id", () => {
    expect(rankStandings([standing("a", 1000)])[0]).not.toHaveProperty("accountId");
  });
});

describe("Leaderboard", () => {
  function board() {
    const store = new MemoryRatingStore();
    store.seed("ace", {}, "duel", { rating: 1100, played: 6, wins: 5 });
    store.seed("bee", {}, "duel", { rating: 1050, played: 4, wins: 3 });
    store.seed("cat", {}, "duel", { rating: 1050, played: 9, wins: 6 });
    store.seed("new", {}, "duel", { rating: 1300, played: 2, wins: 2 }); // provisional
    store.seed("tag", {}, "team", { rating: 1200, played: 3, wins: 3 });
    store.seed("guest");
    return { store, leaderboard: new Leaderboard(store) };
  }

  it("lists qualified players of one mode by rating, then wins, then username", async () => {
    const { leaderboard } = board();
    const { entries, mode } = await leaderboard.get("duel", 50);
    expect(mode).toBe("duel");
    expect(entries.map((e) => [e.rank, e.username])).toEqual([
      [1, "ace"],
      [2, "cat"],
      [2, "bee"],
    ]);
  });

  it("honors the limit", async () => {
    const { leaderboard } = board();
    expect((await leaderboard.get("duel", 1)).entries).toHaveLength(1);
  });

  it("keeps modes apart", async () => {
    const { leaderboard } = board();
    expect((await leaderboard.get("team", 50)).entries.map((e) => e.username)).toEqual(["tag"]);
  });

  it("gives a ranked caller their rank, even outside the list", async () => {
    const { leaderboard } = board();
    expect((await leaderboard.get("duel", 1, "bee")).me).toMatchObject({
      rank: 2,
      entry: { username: "bee", rank: 2 },
    });
  });

  it("tells a provisional caller how many matches they have", async () => {
    const { leaderboard } = board();
    expect((await leaderboard.get("duel", 50, "new")).me).toEqual({ provisional: true, played: 2 });
    expect((await leaderboard.get("duel", 50, "guest")).me).toEqual({
      provisional: true,
      played: 0,
    });
  });

  it("gives a guest no standing", async () => {
    const { leaderboard } = board();
    expect((await leaderboard.get("duel", 50)).me).toBeNull();
  });
});
