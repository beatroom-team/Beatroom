import { describe, expect, it, vi } from "vitest";
import { createHttpProfileApi, ProfileApiError } from "./profileApi";

const profile = {
  username: "kit",
  displayName: "kit",
  color: "#e0805f",
  avatar: { kind: "generated", seed: 7 },
  bio: "",
  createdAt: 1,
  stats: {},
};
const json = (status: number, value: unknown) =>
  Promise.resolve(new Response(JSON.stringify(value), { status }));

describe("createHttpProfileApi (#176)", () => {
  it("fetches a profile by username", async () => {
    const fetchFn = vi.fn((_url: string) => json(200, { profile }));
    await expect(createHttpProfileApi("http://srv/", fetchFn).get("kit")).resolves.toEqual(profile);
    expect(fetchFn.mock.calls[0]?.[0]).toBe("http://srv/api/users/kit");
  });

  it("encodes the username and answers null for a 404", async () => {
    const fetchFn = vi.fn((_url: string) => json(404, { code: "NOT_FOUND" }));
    await expect(createHttpProfileApi("http://srv", fetchFn).get("a/b")).resolves.toBeNull();
    expect(fetchFn.mock.calls[0]?.[0]).toBe("http://srv/api/users/a%2Fb");
  });

  it("throws on an error status, a bad answer or no connection", async () => {
    await expect(
      createHttpProfileApi("http://srv", () => json(500, {})).get("kit"),
    ).rejects.toBeInstanceOf(ProfileApiError);
    await expect(
      createHttpProfileApi("http://srv", () => json(200, { profile: { username: 1 } })).get("kit"),
    ).rejects.toThrow(/unexpected/);
    await expect(
      createHttpProfileApi("http://srv", () => Promise.reject(new TypeError("offline"))).get("kit"),
    ).rejects.toThrow(/Can't reach/);
  });
});

describe("history calls (#176)", () => {
  const page = { items: [], page: 1, hasMore: false };

  it("asks for a page of matches and of records", async () => {
    const fetchFn = vi.fn((_url: string) => json(200, page));
    const api = createHttpProfileApi("http://srv", fetchFn);
    await expect(api.matches("kit", 1)).resolves.toEqual(page);
    await expect(api.records("kit", 1)).resolves.toEqual(page);
    expect(fetchFn.mock.calls.map((c) => c[0])).toEqual([
      "http://srv/api/users/kit/matches?page=1",
      "http://srv/api/users/kit/records?page=1",
    ]);
  });

  it("fetches one match and answers null for a 404", async () => {
    const fetchFn = vi.fn((_url: string) => json(404, { code: "NOT_FOUND" }));
    await expect(createHttpProfileApi("http://srv", fetchFn).match("m 1")).resolves.toBeNull();
    expect(fetchFn.mock.calls[0]?.[0]).toBe("http://srv/api/matches/m%201");
  });

  it("rejects a match without grids", async () => {
    const bad = { match: { id: "m1" } };
    await expect(
      createHttpProfileApi("http://srv", () => json(200, bad)).match("m1"),
    ).rejects.toThrow(/unexpected/);
  });
});
