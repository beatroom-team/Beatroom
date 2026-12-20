import type { Room } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { createTestAuth } from "../test/authFakes.js";
import { historyMatch as match, MemoryHistoryRepository } from "../test/historyFakes.js";
import { History } from "./History.js";

async function setup(pageSize = 20) {
  const { auth, users } = createTestAuth();
  const kit = await auth.signup({ username: "kit", password: "correct horse" });
  const amy = await auth.signup({ username: "amy", password: "correct horse" });
  if (!kit.ok || !amy.ok) throw new Error("signup failed");
  const repo = new MemoryHistoryRepository(users);
  return { history: new History(users, repo, pageSize), repo, kit: kit.account, amy: amy.account };
}

describe("History.matches (#176)", () => {
  it("lists the player's matches newest first from their side", async () => {
    const { history, repo, kit, amy } = await setup();
    repo.matches.push(
      match("m1", 1_000, [kit.id], [amy.id]),
      match("m2", 2_000, [amy.id], [kit.id]),
      match("other", 3_000, [], []),
    );
    const res = await history.matches("kit", 0);
    expect(res?.items.map((i) => i.id)).toEqual(["m2", "m1"]);
    expect(res?.items[0]).toMatchObject({
      side: "B",
      won: false,
      ratingChange: -16,
      finals: { A: 70, B: 55 },
      themeTitle: "Late-night lo-fi",
      playedAt: 2_000,
      sides: {
        A: { players: ["Kit"], accounts: [{ username: "amy", displayName: "amy" }] },
        B: { accounts: [{ username: "kit", displayName: "kit" }] },
      },
    });
    expect(res?.items[1]).toMatchObject({ side: "A", won: true, ratingChange: 16 });
    expect(JSON.stringify(res)).not.toContain(kit.id);
  });

  it("pages and says when there is more", async () => {
    const { history, repo, kit } = await setup(2);
    for (let i = 0; i < 5; i += 1) repo.matches.push(match(`m${i}`, i, [kit.id], []));
    const first = await history.matches("kit", 0);
    expect(first?.items.map((i) => i.id)).toEqual(["m4", "m3"]);
    expect(first?.hasMore).toBe(true);
    const last = await history.matches("kit", 2);
    expect(last?.items.map((i) => i.id)).toEqual(["m0"]);
    expect(last).toMatchObject({ page: 2, hasMore: false });
  });

  it("shows an unrated match as null and leaves out deleted accounts", async () => {
    const { history, repo, kit } = await setup();
    const m = match("m1", 1, [kit.id], ["gone"]);
    delete m.sides.A.ratingChange;
    repo.matches.push(m);
    const res = await history.matches("kit", 0);
    expect(res?.items[0]?.ratingChange).toBeNull();
    expect(res?.items[0]?.sides.B.accounts).toEqual([]);
  });

  it("is null for an unknown player", async () => {
    const { history } = await setup();
    expect(await history.matches("ghost", 0)).toBeNull();
  });
});

describe("History.records (#176)", () => {
  const room = (code: string, at: number, accountIds: string[]): Room => ({
    _id: code,
    mode: "jam",
    maxPlayers: 4,
    bpm: 100,
    grids: {},
    version: 1,
    finished: { name: `Beat ${code}`, finishedAt: at, by: "u1", accountIds },
    createdAt: new Date(0),
    updatedAt: new Date(0),
  });

  it("lists the records the player helped finish, newest first", async () => {
    const { history, repo, kit, amy } = await setup();
    repo.rooms.push(
      room("aaa111", 1, [kit.id]),
      room("bbb222", 2, [kit.id, amy.id]),
      room("ccc333", 3, [amy.id]),
    );
    expect(await history.records("kit", 0)).toEqual({
      items: [
        { code: "bbb222", name: "Beat bbb222", mode: "jam", finishedAt: 2 },
        { code: "aaa111", name: "Beat aaa111", mode: "jam", finishedAt: 1 },
      ],
      page: 0,
      hasMore: false,
    });
  });

  it("is null for an unknown player", async () => {
    const { history } = await setup();
    expect(await history.records("ghost", 0)).toBeNull();
  });
});

describe("History.match (#176)", () => {
  it("shows a finished match with both grids and accounts by name", async () => {
    const { history, repo, kit, amy } = await setup();
    repo.matches.push(match("m1", 5_000, [kit.id], [amy.id]));
    const detail = await history.match("m1");
    expect(detail).toMatchObject({
      id: "m1",
      winner: "A",
      playedAt: 5_000,
      theme: { title: "Late-night lo-fi", bpm: 90 },
      votes: { A: 2, B: 1 },
      sides: {
        A: { accounts: [{ username: "kit", displayName: "kit" }], ratingChange: 16 },
        B: { accounts: [{ username: "amy", displayName: "amy" }], ratingChange: -16 },
      },
    });
    expect(detail?.sides.A.finalGrid.tracks).toBeDefined();
    expect(JSON.stringify(detail)).not.toContain(kit.id);
  });

  it("is null for an unknown match", async () => {
    const { history } = await setup();
    expect(await history.match("nope")).toBeNull();
  });
});
