import { describe, expect, it, vi } from "vitest";
import {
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
    expect(fetchFn).toHaveBeenCalledWith("http://server:3001/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "duel" }),
    });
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
    expect(fetchFn).toHaveBeenCalledWith("http://server:3001/api/rooms/k7x2mq", undefined);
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
