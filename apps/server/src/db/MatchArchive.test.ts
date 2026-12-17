import type { Match } from "@beatroom/shared";
import { describe, expect, it, vi } from "vitest";
import { createLogger } from "../logger.js";
import { createMemoryMatchRepo, finishedDuelRoom, SAMPLE_RESULTS } from "../test/matchFixtures.js";
import { MatchArchive, RECENT_MATCHES_LIMIT, type MatchRepository } from "./MatchArchive.js";

const silentLog = createLogger({ stdout: () => {}, stderr: () => {} });

function createArchive(repo: MatchRepository, log = silentLog) {
  let seq = 0;
  return new MatchArchive(repo, {
    log,
    now: () => 5_000,
    newId: () => `m${++seq}`,
  });
}

describe("MatchArchive", () => {
  it("inserts one document for a finished match", async () => {
    const { repo, store } = createMemoryMatchRepo();
    const room = finishedDuelRoom();

    expect(await createArchive(repo).record(room, SAMPLE_RESULTS)).toBe(true);

    expect(store).toHaveLength(1);
    expect(store[0]).toMatchObject({
      _id: "m1",
      roomCode: room._id,
      winner: "A",
      playedAt: new Date(5_000),
    });
  });

  it("inserts only once per Results phase, even when calls overlap", async () => {
    const { repo, store } = createMemoryMatchRepo();
    const archive = createArchive(repo);
    const room = finishedDuelRoom();

    const results = await Promise.all([
      archive.record(room, SAMPLE_RESULTS),
      archive.record(room, SAMPLE_RESULTS),
    ]);
    expect(await archive.record(room, SAMPLE_RESULTS)).toBe(false);

    expect(results).toEqual([true, false]);
    expect(store).toHaveLength(1);
  });

  it("inserts a second match after a rematch reaches Results again", async () => {
    const { repo, store } = createMemoryMatchRepo();
    const archive = createArchive(repo);
    const room = finishedDuelRoom();

    await archive.record(room, SAMPLE_RESULTS);
    room.match!.phaseId += 6; // rematch: lobby -> ... -> results on the same match state
    await archive.record(room, SAMPLE_RESULTS);

    expect(store.map((m) => m._id)).toEqual(["m1", "m2"]);
  });

  it("logs one error and resolves false when the insert fails", async () => {
    const { repo, store, setShouldFail } = createMemoryMatchRepo();
    setShouldFail(true);
    const lines: string[] = [];
    const log = createLogger({ stdout: () => {}, stderr: (line) => lines.push(line) });

    await expect(createArchive(repo, log).record(finishedDuelRoom(), SAMPLE_RESULTS)).resolves.toBe(
      false,
    );

    expect(store).toHaveLength(0);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("Failed to save finished match");
  });

  it("returns false without inserting for rooms with nothing to save", async () => {
    const { repo, store } = createMemoryMatchRepo();
    const room = finishedDuelRoom();
    delete room.grids.A;

    expect(await createArchive(repo).record(room, SAMPLE_RESULTS)).toBe(false);
    expect(store).toHaveLength(0);
  });

  it("asks the repository for the 20 most recent matches", async () => {
    const recent: Match[] = [];
    const findRecent = vi.fn(() => Promise.resolve(recent));
    const archive = createArchive({ insert: () => Promise.resolve(), findRecent });

    expect(await archive.recent()).toBe(recent);
    expect(RECENT_MATCHES_LIMIT).toBe(20);
    expect(findRecent).toHaveBeenCalledWith(20);
  });
});
