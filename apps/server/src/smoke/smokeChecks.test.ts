import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestAuth } from "../test/authFakes.js";
import { createMemoryMatchRepo } from "../test/matchFixtures.js";
import { MemoryRatingStore } from "../test/ratingFakes.js";
import { startTestServer } from "../test/socketTestUtils.js";
import { parseSmokeArgs } from "./args.js";
import { joinRoomOverSocket } from "./joinRoom.js";
import { runSmokeChecks, type SmokeOptions, type SmokeResult } from "./smokeChecks.js";

const SERVER = "https://server.example";
const ORIGIN = "https://web.example";
const SECRET = "mongodb+srv://user:hunter2@db.example";

type Route = (req: Request) => Response | Promise<Response>;

const corsHeaders = (req: Request): Record<string, string> =>
  req.headers.get("origin") === ORIGIN ? { "access-control-allow-origin": ORIGIN } : {};

/** A healthy server as a small router over "METHOD /path"; tests override single routes. */
function fakeFetch(overrides: Record<string, Route> = {}) {
  const routes: Record<string, Route> = {
    "GET /api/health": (req) =>
      Response.json({ status: "ok", db: "connected" }, { headers: corsHeaders(req) }),
    "OPTIONS /api/rooms": (req) => new Response(null, { status: 204, headers: corsHeaders(req) }),
    "POST /api/rooms": () => Response.json({ code: "k7x2mq" }, { status: 201 }),
    "GET /api/rooms/k7x2mq": () => Response.json({ exists: true, mode: "jam" }),
    "GET /api/matches/recent": () => Response.json([{}, {}]),
    ...overrides,
  };
  return vi.fn<typeof fetch>(async (input, init) => {
    const req = new Request(input, init);
    const route = routes[`${req.method} ${new URL(req.url).pathname}`];
    return route ? route(req) : new Response(null, { status: 404 });
  });
}

function run(routes: Record<string, Route> = {}, opts: Partial<SmokeOptions> = {}) {
  return runSmokeChecks({
    serverUrl: SERVER,
    webOrigin: ORIGIN,
    fetch: fakeFetch(routes),
    joinRoom: () => Promise.resolve("room-state"),
    now: () => 0,
    ...opts,
  });
}

const failedNames = (results: SmokeResult[]) => results.filter((r) => !r.ok).map((r) => r.name);

describe("runSmokeChecks", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("passes every check against a healthy server", async () => {
    const results = await run();
    expect(failedNames(results)).toEqual([]);
    expect(results.map((r) => r.name)).toEqual([
      "health",
      "cors: web origin allowed",
      "cors: other origins refused",
      "create room",
      "look up room",
      "socket join",
      "recent matches",
    ]);
    expect(results.at(-1)?.detail).toBe("2 match(es)");
  });

  it("notes a cold start when the first answer is slow", async () => {
    let time = 0;
    const results = await run(
      {
        "GET /api/health": () => {
          time += 30_000;
          return Response.json({ status: "ok", db: "connected" });
        },
      },
      { now: () => time },
    );
    expect(results[0]).toMatchObject({ ok: true, ms: 30_000 });
    expect(results[0]?.detail).toContain("cold start");
  });

  it("fails health and skips the rest when the database stays disconnected", async () => {
    vi.useFakeTimers();
    const pending = run({
      "GET /api/health": () => Response.json({ status: "ok", db: "disconnected" }),
    });
    await vi.runAllTimersAsync();
    const results = await pending;
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ name: "health", ok: false });
    expect(results[0]?.detail).toContain("db disconnected");
  });

  it("waits for a database that connects just after the server wakes up", async () => {
    vi.useFakeTimers();
    let calls = 0;
    const pending = run({
      "GET /api/health": (req) =>
        Response.json(
          { status: "ok", db: ++calls > 2 ? "connected" : "disconnected" },
          { headers: corsHeaders(req) },
        ),
    });
    await vi.runAllTimersAsync();
    expect(failedNames(await pending)).toEqual([]);
  });

  it("fails the CORS check when another origin is allowed", async () => {
    const results = await run({
      "OPTIONS /api/rooms": () =>
        new Response(null, { headers: { "access-control-allow-origin": `${ORIGIN}/` } }),
    });
    expect(failedNames(results)).toEqual(["cors: web origin allowed"]);
  });

  it("fails when the server answers an unknown origin with a wildcard", async () => {
    const results = await run({
      "GET /api/health": () =>
        Response.json(
          { status: "ok", db: "connected" },
          { headers: { "access-control-allow-origin": "*" } },
        ),
    });
    expect(failedNames(results)).toEqual(["cors: other origins refused"]);
  });

  it("fails the room checks but still reads recent matches when creating a room fails", async () => {
    const joinRoom = vi.fn(() => Promise.resolve("room-state"));
    const results = await run(
      { "POST /api/rooms": () => new Response(null, { status: 500 }) },
      { joinRoom },
    );
    expect(failedNames(results)).toEqual(["create room", "look up room", "socket join"]);
    expect(results.at(-1)).toMatchObject({ name: "recent matches", ok: true });
    expect(joinRoom).not.toHaveBeenCalled();
  });

  it("fails the socket check when the join never answers", async () => {
    vi.useFakeTimers();
    const pending = run({}, { joinRoom: () => new Promise<string>(() => {}) });
    await vi.runAllTimersAsync();
    const results = await pending;
    expect(failedNames(results)).toEqual(["socket join"]);
    expect(results.find((r) => r.name === "socket join")?.detail).toBe("timed out after 10 s");
  });

  it("never prints response bodies or raw error messages", async () => {
    const results = await run(
      {
        "POST /api/rooms": () => new Response(SECRET, { status: 201 }),
        "GET /api/matches/recent": () => Promise.reject(new Error(SECRET)),
      },
      { joinRoom: () => Promise.reject(new Error(SECRET)) },
    );
    expect(failedNames(results)).toHaveLength(4);
    expect(JSON.stringify(results)).not.toContain("hunter2");
  });

  it("passes against a real in-process server over a real socket", async () => {
    const server = await startTestServer({
      clientOrigins: ["http://localhost:5173", ORIGIN],
      auth: createTestAuth().auth,
      matchRepo: createMemoryMatchRepo().repo,
      ratings: new MemoryRatingStore(),
      roomRepo: { upsert: () => Promise.resolve(), findById: () => Promise.resolve(null) },
      isDbConnected: () => true,
    });
    try {
      const results = await runSmokeChecks({
        serverUrl: server.baseUrl,
        webOrigin: ORIGIN,
        fetch,
        joinRoom: joinRoomOverSocket,
        now: () => performance.now(),
      });
      expect(results).toHaveLength(7);
      expect(results.filter((r) => !r.ok)).toEqual([]);
      expect(await joinRoomOverSocket(server.baseUrl, ORIGIN, "zzzzzz")).toContain(
        "ROOM_NOT_FOUND",
      );
    } finally {
      await server.close();
    }
  });
});

describe("parseSmokeArgs", () => {
  it("reads the flags, normalizes them and prefers them over the env fallbacks", () => {
    const env = { SMOKE_SERVER_URL: "https://env.example", SMOKE_WEB_ORIGIN: `${ORIGIN}/` };
    expect(parseSmokeArgs(["--server", `${SERVER}/`], env)).toEqual({
      serverUrl: SERVER,
      webOrigin: ORIGIN,
    });
  });

  it("rejects missing and invalid values by flag name", () => {
    expect(() => parseSmokeArgs(["--server", SERVER], {})).toThrow("Missing --origin");
    expect(() => parseSmokeArgs(["--server", "server.example", "--origin", ORIGIN], {})).toThrow(
      "Invalid --server",
    );
  });
});
