import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  ERROR_CODES,
  MatchDetailResponseSchema,
  MatchHistoryResponseSchema,
  RecordsResponseSchema,
} from "@beatroom/shared";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { createTestAuth } from "../test/authFakes.js";
import { historyMatch, MemoryHistoryRepository } from "../test/historyFakes.js";

let server: Server | undefined;

afterEach(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()) ?? resolve());
  server = undefined;
});

async function start() {
  const { auth, users } = createTestAuth();
  const kit = await auth.signup({ username: "kit", password: "correct horse" });
  const amy = await auth.signup({ username: "amy", password: "correct horse" });
  if (!kit.ok || !amy.ok) throw new Error("signup failed");
  const history = new MemoryHistoryRepository(users);
  for (let i = 0; i < 21; i += 1) {
    history.matches.push(historyMatch(`m${i}`, i * 1_000, [kit.account.id], [amy.account.id]));
  }
  history.rooms.push({
    _id: "abc123",
    mode: "chaos",
    maxPlayers: 4,
    bpm: 100,
    grids: {},
    version: 3,
    finished: { name: "Night Drive", finishedAt: 9, by: "u1", accountIds: [kit.account.id] },
    createdAt: new Date(0),
    updatedAt: new Date(0),
  });
  server = createServer(createApp({ auth, users, history }));
  await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return (path: string) => fetch(`http://127.0.0.1:${port}/api${path}`);
}

describe("GET /api/users/:username/matches (#176)", () => {
  it("serves 20 a page, newest first", async () => {
    const get = await start();
    const first = MatchHistoryResponseSchema.parse(await (await get("/users/KIT/matches")).json());
    expect(first.items).toHaveLength(20);
    expect(first.items[0]?.id).toBe("m20");
    expect(first).toMatchObject({ page: 0, hasMore: true });
    const second = MatchHistoryResponseSchema.parse(
      await (await get("/users/kit/matches?page=1")).json(),
    );
    expect(second.items.map((i) => i.id)).toEqual(["m0"]);
    expect(second.hasMore).toBe(false);
  });

  it("answers 400 for a bad page and 404 for an unknown player", async () => {
    const get = await start();
    for (const page of ["-1", "1.5", "x", "501"]) {
      const res = await get(`/users/kit/matches?page=${page}`);
      expect(res.status).toBe(400);
    }
    const res = await get("/users/ghost/matches");
    expect(res.status).toBe(404);
    expect(((await res.json()) as { code: string }).code).toBe(ERROR_CODES.NOT_FOUND);
  });
});

describe("GET /api/users/:username/records (#176)", () => {
  it("serves the records the player helped finish", async () => {
    const get = await start();
    const body = RecordsResponseSchema.parse(await (await get("/users/kit/records")).json());
    expect(body).toEqual({
      items: [{ code: "abc123", name: "Night Drive", mode: "chaos", finishedAt: 9 }],
      page: 0,
      hasMore: false,
    });
    const amy = RecordsResponseSchema.parse(await (await get("/users/amy/records")).json());
    expect(amy.items).toEqual([]);
  });
});

describe("GET /api/matches/:id (#176)", () => {
  it("serves a finished match with both sides", async () => {
    const get = await start();
    const res = await get("/matches/m3");
    expect(res.status).toBe(200);
    const { match } = MatchDetailResponseSchema.parse(await res.json());
    expect(match).toMatchObject({ id: "m3", winner: "A", playedAt: 3_000 });
    expect(match.sides.B.accounts).toEqual([{ username: "amy", displayName: "amy" }]);
  });

  it("answers 404 for an unknown or malformed id", async () => {
    const get = await start();
    expect((await get("/matches/nope")).status).toBe(404);
    expect((await get("/matches/a%20b")).status).toBe(404);
  });

  it("keeps /recent working", async () => {
    const get = await start();
    expect((await get("/matches/recent")).status).toBe(200);
  });
});

describe("history after an account is deleted (#196)", () => {
  it("keeps the match for the opponent, with the nickname but no account", async () => {
    const { auth, users } = createTestAuth();
    const kit = await auth.signup({ username: "kit", password: "correct horse" });
    const amy = await auth.signup({ username: "amy", password: "correct horse" });
    if (!kit.ok || !amy.ok) throw new Error("signup failed");
    const history = new MemoryHistoryRepository(users);
    history.matches.push(historyMatch("m1", 1_000, [kit.account.id], [amy.account.id]));
    server = createServer(createApp({ auth, users, history }));
    await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
    const { port } = server.address() as AddressInfo;
    const get = (path: string) => fetch(`http://127.0.0.1:${port}/api${path}`);
    const before = MatchHistoryResponseSchema.parse(await (await get("/users/amy/matches")).json());

    expect(await auth.deleteAccount(kit.account.id, "correct horse")).toEqual({ ok: true });

    const after = MatchHistoryResponseSchema.parse(await (await get("/users/amy/matches")).json());
    expect(after.items).toHaveLength(1);
    const [item] = after.items;
    expect(item).toMatchObject({ id: "m1", finals: before.items[0]?.finals, ratingChange: -16 });
    expect(item?.sides.A).toEqual({ players: ["Kit"], accounts: [] });
    expect(item?.sides.B.accounts).toEqual([{ username: "amy", displayName: "amy" }]);
    expect((await get("/users/kit/matches")).status).toBe(404);

    const { match } = MatchDetailResponseSchema.parse(await (await get("/matches/m1")).json());
    expect(match.sides.A).toMatchObject({ players: ["Kit"], accounts: [], ratingChange: 16 });
  });
});
