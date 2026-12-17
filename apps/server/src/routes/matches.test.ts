import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { buildMatchDocument } from "../db/matchDocument.js";
import { MatchArchive } from "../db/MatchArchive.js";
import { createLogger } from "../logger.js";
import { createMemoryMatchRepo, finishedDuelRoom, SAMPLE_RESULTS } from "../test/matchFixtures.js";

describe("Matches REST endpoints", () => {
  const memory = createMemoryMatchRepo();
  const archive = new MatchArchive(memory.repo, {
    log: createLogger({ stdout: () => {}, stderr: () => {} }),
  });
  const server = createServer(createApp({ matchArchive: archive }));
  let baseUrl = "";

  beforeAll(async () => {
    // 25 matches played one second apart, stored out of order ((n * 7) % 25 visits 0..24).
    const room = finishedDuelRoom();
    for (let n = 0; n < 25; n += 1) {
      const i = (n * 7) % 25;
      memory.store.push(
        buildMatchDocument(room, SAMPLE_RESULTS, { id: `m${i}`, playedAt: new Date(i * 1_000) })!,
      );
    }

    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("GET /api/matches/recent returns the 20 newest matches, newest first", async () => {
    expect(memory.store).toHaveLength(25);

    const res = await fetch(`${baseUrl}/api/matches/recent`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");

    const body = (await res.json()) as { _id: string; playedAt: string; roomCode: string }[];
    expect(body).toHaveLength(20);
    expect(body.map((m) => m._id)).toEqual(Array.from({ length: 20 }, (_, n) => `m${24 - n}`));
    expect(body[0]).toMatchObject({
      playedAt: new Date(24_000).toISOString(),
      winner: "A",
      sides: { A: { players: ["Zed"] }, B: { players: ["Amy"] } },
    });
  });

  it("returns 500 JSON when the repository fails", async () => {
    memory.setShouldFail(true);
    try {
      const res = await fetch(`${baseUrl}/api/matches/recent`);
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ code: "INTERNAL", message: "Internal server error" });
    } finally {
      memory.setShouldFail(false);
    }
  });
});
