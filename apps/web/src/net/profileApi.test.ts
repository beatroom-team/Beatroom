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
