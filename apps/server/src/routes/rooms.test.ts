import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { ERROR_CODES } from "@beatroom/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { RoomManager } from "../rooms/RoomManager.js";

describe("Rooms REST endpoints", () => {
  const rooms = new RoomManager();
  const server = createServer(createApp({ rooms }));
  let baseUrl = "";

  beforeAll(async () => {
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("POST /api/rooms creates a room with 201 and GET /api/rooms/:code returns metadata", async () => {
    const createRes = await fetch(`${baseUrl}/api/rooms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode: "duel" }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { code: string };
    expect(created.code).toMatch(/^[a-z0-9]{6}$/);

    rooms.addUser({
      roomCode: created.code,
      socketId: "s1",
      nickname: "Alice",
      color: "#00ffaa",
      role: "player",
    });
    rooms.addUser({
      roomCode: created.code,
      socketId: "s2",
      nickname: "Viewer",
      color: "#ffffff",
      role: "spectator",
    });

    const getRes = await fetch(`${baseUrl}/api/rooms/${created.code}`);
    expect(getRes.status).toBe(200);
    expect(await getRes.json()).toEqual({
      exists: true,
      mode: "duel",
      players: 1,
      spectators: 1,
    });
  });

  it("returns 400 on invalid room mode or invalid room code format", async () => {
    const badPost = await fetch(`${baseUrl}/api/rooms`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode: "invalid" }),
    });
    expect(badPost.status).toBe(400);
    expect(await badPost.json()).toMatchObject({ code: ERROR_CODES.INVALID_PAYLOAD });

    const badGet = await fetch(`${baseUrl}/api/rooms/BAD!`);
    expect(badGet.status).toBe(400);
    expect(await badGet.json()).toMatchObject({ code: ERROR_CODES.INVALID_PAYLOAD });
  });

  it("returns 404 for a valid-format code that does not exist", async () => {
    const res = await fetch(`${baseUrl}/api/rooms/zzz999`);
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ code: ERROR_CODES.ROOM_NOT_FOUND });
  });
});
