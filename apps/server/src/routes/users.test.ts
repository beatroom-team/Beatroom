import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { ERROR_CODES, ProfileResponseSchema } from "@beatroom/shared";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { createTestAuth } from "../test/authFakes.js";
import { MemoryRatingStore } from "../test/ratingFakes.js";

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

  const ratings = new MemoryRatingStore();
  ratings.seed("rival", { username: "rival" }, "duel", { rating: 1200, played: 8 });
  // The rating store and the users repo are separate fakes: give kit stats on both.
  ratings.seed(kit.account.id, { username: "kit" }, "duel", { rating: 1100, played: 5, wins: 4 });
  const kitDoc = users.byId.get(kit.account.id)!;
  users.byId.set(kit.account.id, {
    ...kitDoc,
    stats: {
      duel: { rating: 1100, wins: 4, losses: 1, played: 5 },
      team: { rating: 1016, wins: 1, losses: 0, played: 1 },
    },
  });

  server = createServer(createApp({ auth, users, ratings }));
  await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}/api/users`;
  const get = (path: string) => fetch(`${base}${path}`);
  const patch = (body: unknown, token?: string) =>
    fetch(`${base}/me`, {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
  return { get, patch, kit, amy };
}

describe("GET /api/users/:username (#176)", () => {
  it("returns the public profile with a rank per rated mode", async () => {
    const { get } = await start();
    const res = await get("/KIT");
    expect(res.status).toBe(200);
    const raw: unknown = await res.json();
    const { profile } = ProfileResponseSchema.parse(raw);
    expect(profile).toMatchObject({
      username: "kit",
      displayName: "kit",
      avatar: { kind: "initials" },
      bio: "",
      stats: {
        duel: { rating: 1100, wins: 4, losses: 1, played: 5, rank: 2 },
        team: { rating: 1016, played: 1, rank: null },
      },
    });
    const text = JSON.stringify(raw);
    expect(text).not.toContain("passwordHash");
    expect(text).not.toContain("acc_");
  });

  it("answers 404 for an unknown or impossible username", async () => {
    const { get } = await start();
    const res = await get("/nobody");
    expect(res.status).toBe(404);
    expect(((await res.json()) as { code: string }).code).toBe(ERROR_CODES.NOT_FOUND);
    expect((await get("/a%20b")).status).toBe(404);
  });
});

describe("PATCH /api/users/me (#176)", () => {
  it("edits the caller's own profile and shows it publicly", async () => {
    const { get, patch, kit } = await start();
    const res = await patch(
      {
        displayName: " DJ Kit ",
        color: "#a99bd1",
        bio: "Hats on every step.",
        avatar: { kind: "preset", id: "vinyl" },
      },
      kit.token,
    );
    expect(res.status).toBe(200);
    expect(((await res.json()) as { account: unknown }).account).toMatchObject({
      username: "kit",
      displayName: "DJ Kit",
      color: "#a99bd1",
      bio: "Hats on every step.",
      avatar: { kind: "preset", id: "vinyl" },
    });

    const { profile } = ProfileResponseSchema.parse(await (await get("/kit")).json());
    expect(profile.displayName).toBe("DJ Kit");
    expect(profile.avatar).toEqual({ kind: "preset", id: "vinyl" });
  });

  it("only ever edits the caller, whatever the body says", async () => {
    const { get, patch, amy } = await start();
    expect((await patch({ username: "kit", bio: "hacked" }, amy.token)).status).toBe(400);
    const { profile } = ProfileResponseSchema.parse(await (await get("/kit")).json());
    expect(profile.bio).toBe("");
  });

  it("answers 401 without a valid session", async () => {
    const { patch } = await start();
    expect((await patch({ bio: "hi" })).status).toBe(401);
    expect((await patch({ bio: "hi" }, "not-a-session")).status).toBe(401);
  });

  it.each([
    {},
    { displayName: "" },
    { color: "#123456" },
    { bio: "x".repeat(141) },
    { avatar: { kind: "photo", url: "https://example.com/me.png" } },
  ])("answers 400 for %j", async (body) => {
    const { patch, kit } = await start();
    const res = await patch(body, kit.token);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { code: string }).code).toBe(ERROR_CODES.INVALID_PAYLOAD);
  });
});
