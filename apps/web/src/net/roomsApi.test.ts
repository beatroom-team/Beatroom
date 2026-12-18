import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ROOMS_REQUEST_TIMEOUT_MS,
  RoomsApiError,
  createHttpRoomsApi,
  createLocalRoomsApi,
  isRoomFull,
  type RoomInfo,
} from "./roomsApi";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("createHttpRoomsApi", () => {
  it("POSTs the mode and returns the code on 201", async () => {
    const fetchFn = vi.fn(() => Promise.resolve(json(201, { code: "k7x2mq" })));
    const api = createHttpRoomsApi("http://server:3001/", fetchFn);

    await expect(api.createRoom("duel")).resolves.toEqual({ code: "k7x2mq" });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://server:3001/api/rooms");
    expect(init).toMatchObject({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "duel" }),
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("GETs room metadata", async () => {
    const fetchFn = vi.fn(() =>
      Promise.resolve(json(200, { exists: true, mode: "jam", players: 1, spectators: 3 })),
    );
    const api = createHttpRoomsApi("http://server:3001", fetchFn);

    await expect(api.getRoom("k7x2mq")).resolves.toEqual({
      code: "k7x2mq",
      mode: "jam",
      players: 1,
      spectators: 3,
    });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://server:3001/api/rooms/k7x2mq");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("returns null for unknown rooms", async () => {
    const api = createHttpRoomsApi("http://s", () => Promise.resolve(json(404, {})));
    await expect(api.getRoom("zzzzzz")).resolves.toBeNull();
  });

  it("explains network failures, bad statuses and bad bodies", async () => {
    const offline = createHttpRoomsApi("http://s", () => Promise.reject(new TypeError("fetch")));
    await expect(offline.getRoom("k7x2mq")).rejects.toThrow(/Can't reach/);

    const broken = createHttpRoomsApi("http://s", () => Promise.resolve(json(500, {})));
    await expect(broken.createRoom("jam")).rejects.toBeInstanceOf(RoomsApiError);
    await expect(broken.getRoom("k7x2mq")).rejects.toThrow(/HTTP 500/);

    const weird = createHttpRoomsApi("http://s", () =>
      Promise.resolve(json(200, { exists: true, mode: "rave" })),
    );
    await expect(weird.getRoom("k7x2mq")).rejects.toThrow(/unexpected response/);
  });

  describe("wake (#168)", () => {
    it("pings the health endpoint once, without caching", () => {
      const fetchFn = vi.fn(() => Promise.resolve(json(200, { status: "ok" })));
      createHttpRoomsApi("http://server:3001/", fetchFn).wake?.();
      expect(fetchFn).toHaveBeenCalledExactlyOnceWith("http://server:3001/api/health", {
        cache: "no-store",
      });
    });

    it("swallows a failed ping: waking is best effort", async () => {
      const failing = vi.fn(() => Promise.reject(new TypeError("fetch")));
      const api = createHttpRoomsApi("http://s", failing);
      expect(() => api.wake?.()).not.toThrow();
      // Let the rejection settle: an unhandled one would fail the run.
      await Promise.resolve();
      expect(failing).toHaveBeenCalledOnce();
    });
  });

  describe("timeout (#169)", () => {
    /** A server that never answers: the request ends only when its signal aborts. */
    const hangingFetch = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("The operation was aborted.", "AbortError"));
          });
        }),
    );

    afterEach(() => {
      vi.useRealTimers();
    });

    it("gives up on a request the server never answers, with its own message", async () => {
      vi.useFakeTimers();
      const api = createHttpRoomsApi("http://s", hangingFetch, 1_000);
      const created = api.createRoom("jam");
      const settled = expect(created).rejects.toThrow(/took too long/);

      await vi.advanceTimersByTimeAsync(999);
      expect(hangingFetch.mock.calls.at(-1)?.[1]?.signal?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await settled;
      await expect(created).rejects.toBeInstanceOf(RoomsApiError);
    });

    it("waits out a server cold start by default", () => {
      expect(ROOMS_REQUEST_TIMEOUT_MS).toBeGreaterThan(60_000);
    });

    it("clears the timer once the server answers", async () => {
      vi.useFakeTimers();
      const api = createHttpRoomsApi("http://s", () =>
        Promise.resolve(json(201, { code: "k7x2mq" })),
      );
      await expect(api.createRoom("jam")).resolves.toEqual({ code: "k7x2mq" });
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});

describe("createLocalRoomsApi", () => {
  it("creates codes with the injected rng and remembers the mode", async () => {
    const api = createLocalRoomsApi(() => 0);
    await expect(api.createRoom("chaos")).resolves.toEqual({ code: "aaaaaa" });
    await expect(api.getRoom("aaaaaa")).resolves.toMatchObject({ mode: "chaos", players: 0 });
  });

  it("opens any other code as an empty Jam room", async () => {
    await expect(createLocalRoomsApi().getRoom("k7x2mq")).resolves.toEqual({
      code: "k7x2mq",
      mode: "jam",
      players: 0,
      spectators: 0,
    });
  });
});

describe("isRoomFull", () => {
  const room = (mode: RoomInfo["mode"], players: number): RoomInfo => ({
    code: "k7x2mq",
    mode,
    players,
    spectators: 0,
  });

  it("uses the player slots per mode", () => {
    expect(isRoomFull(room("jam", 1))).toBe(false);
    expect(isRoomFull(room("jam", 2))).toBe(true);
    expect(isRoomFull(room("team", 3))).toBe(false);
    expect(isRoomFull(room("chaos", 4))).toBe(true);
  });
});
