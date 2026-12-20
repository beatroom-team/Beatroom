import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { ERROR_CODES, LeaderboardResponseSchema } from "@beatroom/shared";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { Leaderboard } from "../leaderboard/Leaderboard.js";
import { createTestAuth } from "../test/authFakes.js";
import { MemoryRatingStore } from "../test/ratingFakes.js";

let server: Server | undefined;

afterEach(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()) ?? resolve());
  server = undefined;
});

async function start() {
  const { auth } = createTestAuth();
  const signedUp = await auth.signup({ username: "kit", password: "correct horse" });
  if (!signedUp.ok) throw new Error("signup failed");
  const store = new MemoryRatingStore();
  store.seed("ace", {}, "duel", { rating: 1100, played: 5, wins: 4 });
  store.seed(signedUp.account.id, { username: "kit" }, "duel", { rating: 1000, played: 1 });

  server = createServer(createApp({ auth, leaderboard: new Leaderboard(store) }));
  await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const get = (query: string, token?: string) =>
    fetch(`http://127.0.0.1:${port}/api/leaderboard${query}`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
  return { get, token: signedUp.token };
}

describe("GET /api/leaderboard", () => {
  it("lists the mode's ranked players for a guest", async () => {
    const { get } = await start();
    const res = await get("?mode=duel");
    expect(res.status).toBe(200);
    const body = LeaderboardResponseSchema.parse(await res.json());
    expect(body.entries.map((e) => e.username)).toEqual(["ace"]);
    expect(body.me).toBeNull();
  });

  it("adds the signed-in caller's standing", async () => {
    const { get, token } = await start();
    const body = LeaderboardResponseSchema.parse(await (await get("?mode=duel", token)).json());
    expect(body.me).toEqual({ provisional: true, played: 1 });
  });

  it("treats an unknown token as a guest, not a 401", async () => {
    const { get } = await start();
    const res = await get("?mode=duel", "not-a-session");
    expect(res.status).toBe(200);
    expect(((await res.json()) as { me: unknown }).me).toBeNull();
  });

  it.each(["", "?mode=jam", "?mode=duel&limit=0", "?mode=duel&limit=500"])(
    "answers 400 for %j",
    async (query) => {
      const { get } = await start();
      const res = await get(query);
      expect(res.status).toBe(400);
      expect(((await res.json()) as { code: string }).code).toBe(ERROR_CODES.INVALID_PAYLOAD);
    },
  );
});
