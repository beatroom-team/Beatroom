import { describe, expect, it, vi } from "vitest";
import { createHttpLeaderboardApi, LeaderboardApiError } from "./leaderboardApi";

const body = { mode: "duel", entries: [], me: null };
const json = (status: number, value: unknown) =>
  Promise.resolve(new Response(JSON.stringify(value), { status }));

describe("createHttpLeaderboardApi", () => {
  it("asks for the mode and sends the session token when there is one", async () => {
    const fetchFn = vi.fn((_url: string, _init?: RequestInit) => json(200, body));
    const api = createHttpLeaderboardApi("http://srv/", fetchFn, () => "t1");
    await expect(api.get("duel")).resolves.toEqual(body);
    expect(fetchFn.mock.calls[0]?.[0]).toBe("http://srv/api/leaderboard?mode=duel");
    expect(fetchFn.mock.calls[0]?.[1]?.headers).toEqual({ Authorization: "Bearer t1" });
  });

  it("sends no Authorization header for a guest", async () => {
    const fetchFn = vi.fn((_url: string, _init?: RequestInit) => json(200, body));
    await createHttpLeaderboardApi("http://srv", fetchFn, () => undefined).get("team");
    expect(fetchFn.mock.calls[0]?.[1]?.headers).toEqual({});
  });

  it("throws on an error status, a bad answer or no connection", async () => {
    const none = () => undefined;
    await expect(
      createHttpLeaderboardApi("http://srv", () => json(500, {}), none).get("duel"),
    ).rejects.toBeInstanceOf(LeaderboardApiError);
    await expect(
      createHttpLeaderboardApi("http://srv", () => json(200, { mode: "jam" }), none).get("duel"),
    ).rejects.toThrow(/unexpected/);
    await expect(
      createHttpLeaderboardApi(
        "http://srv",
        () => Promise.reject(new TypeError("offline")),
        none,
      ).get("duel"),
    ).rejects.toThrow(/Can't reach/);
  });
});
