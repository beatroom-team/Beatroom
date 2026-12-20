import { describe, expect, it } from "vitest";
import { createLogger } from "../logger.js";
import { RoomManager } from "../rooms/RoomManager.js";
import { createMemoryMatchRepo, finishedDuelRoom, SAMPLE_RESULTS } from "../test/matchFixtures.js";
import { MemoryRatingStore } from "../test/ratingFakes.js";
import { MatchArchive } from "./MatchArchive.js";

// Ratings on archive (plan §7, #175). SAMPLE_RESULTS has side A (Zed) winning.

function setup(options: { failInsert?: boolean } = {}) {
  const { repo, store, setShouldFail } = createMemoryMatchRepo();
  setShouldFail(options.failInsert ?? false);
  const ratings = new MemoryRatingStore();
  ratings.seed("zed");
  ratings.seed("amy");
  const errors: string[] = [];
  const log = createLogger({ stdout: () => {}, stderr: (line) => errors.push(line) });
  let seq = 0;
  const archive = new MatchArchive(repo, { log, now: () => 1, newId: () => `m${++seq}`, ratings });
  return { archive, store, ratings, errors };
}

const signedInDuel = () => finishedDuelRoom(new RoomManager(), { A: "zed", B: "amy" });

describe("MatchArchive ratings", () => {
  it("rates a match between two accounts and stores each side's change", async () => {
    const { archive, store, ratings } = setup();
    expect(await archive.record(signedInDuel(), SAMPLE_RESULTS)).toBe(true);

    expect(store[0]?.sides.A.ratingChange).toBe(16);
    expect(store[0]?.sides.B.ratingChange).toBe(-16);
    expect(await ratings.standingOf("duel", "zed")).toMatchObject({
      rating: 1016,
      wins: 1,
      losses: 0,
      played: 1,
    });
    expect(await ratings.standingOf("duel", "amy")).toMatchObject({
      rating: 984,
      wins: 0,
      losses: 1,
      played: 1,
    });
  });

  it("uses the current ratings", async () => {
    const { archive, store, ratings } = setup();
    ratings.seed("zed", {}, "duel", { rating: 1400, played: 10, wins: 10 });
    await archive.record(signedInDuel(), SAMPLE_RESULTS);
    expect(store[0]?.sides.A.ratingChange).toBe(3);
    expect((await ratings.standingOf("duel", "zed"))?.rating).toBe(1403);
  });

  it("never rates the same Results phase twice", async () => {
    const { archive, ratings } = setup();
    const room = signedInDuel();
    await Promise.all([archive.record(room, SAMPLE_RESULTS), archive.record(room, SAMPLE_RESULTS)]);
    await archive.record(room, SAMPLE_RESULTS);
    expect((await ratings.standingOf("duel", "zed"))?.played).toBe(1);
  });

  it("rates a rematch as a new match", async () => {
    const { archive, ratings } = setup();
    const room = signedInDuel();
    await archive.record(room, SAMPLE_RESULTS);
    room.match!.phaseId += 6;
    await archive.record(room, SAMPLE_RESULTS);
    expect((await ratings.standingOf("duel", "zed"))?.played).toBe(2);
  });

  it("does not rate a match against a guest", async () => {
    const { archive, store, ratings } = setup();
    await archive.record(finishedDuelRoom(new RoomManager(), { A: "zed" }), SAMPLE_RESULTS);
    expect(store).toHaveLength(1);
    expect(store[0]?.sides.A).not.toHaveProperty("ratingChange");
    expect(await ratings.standingOf("duel", "zed")).toBeNull();
  });

  it("does not change ratings when the match can't be saved", async () => {
    const { archive, ratings } = setup({ failInsert: true });
    expect(await archive.record(signedInDuel(), SAMPLE_RESULTS)).toBe(false);
    expect(await ratings.standingOf("duel", "zed")).toBeNull();
  });

  it("saves the match unrated when ratings can't be read", async () => {
    const { archive, store, ratings, errors } = setup();
    ratings.fail = true;
    expect(await archive.record(signedInDuel(), SAMPLE_RESULTS)).toBe(true);
    expect(store[0]?.sides.A).not.toHaveProperty("ratingChange");
    expect(errors.join("\n")).toContain("Failed to read ratings");
  });

  it("keeps the saved match and logs when ratings can't be written", async () => {
    const { archive, store, ratings, errors } = setup();
    const apply = ratings.apply.bind(ratings);
    ratings.apply = () => Promise.reject(new Error("DB offline"));
    expect(await archive.record(signedInDuel(), SAMPLE_RESULTS)).toBe(true);
    expect(store).toHaveLength(1);
    expect(errors.join("\n")).toContain("Failed to update ratings");
    ratings.apply = apply;
  });
});
