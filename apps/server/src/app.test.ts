import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.js";

describe("Express app", () => {
  const server = createServer(createApp());
  let baseUrl = "";

  beforeAll(async () => {
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => {
        const address = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("responds 200 OK on GET /api/health without exposing x-powered-by", async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-powered-by")).toBeNull();

    const body = (await res.json()) as {
      status: string;
      service: string;
      db: string;
      timestamp: string;
    };
    expect(body.status).toBe("ok");
    expect(body.service).toBe("beatroom-server");
    // No database in tests: the default check reads the Mongoose connection state.
    expect(body.db).toBe("disconnected");
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
  });

  it.each([
    [true, "connected"],
    [false, "disconnected"],
  ])("reports the database in /api/health, always with 200 (connected: %s)", async (up, db) => {
    const healthServer = createServer(createApp({ isDbConnected: () => up }));
    await new Promise<void>((resolve) => healthServer.listen(0, "127.0.0.1", resolve));
    try {
      const { port } = healthServer.address() as AddressInfo;
      const res = await fetch(`http://127.0.0.1:${port}/api/health`);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        status: "ok",
        service: "beatroom-server",
        db,
        timestamp: expect.any(String) as string,
      });
    } finally {
      await new Promise((resolve) => healthServer.close(resolve));
    }
  });

  it("returns 404 JSON for unknown routes", async () => {
    const res = await fetch(`${baseUrl}/api/does-not-exist`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      code: "NOT_FOUND",
      message: "Route not found",
    });
  });

  it("returns 400 JSON when given a malformed JSON body", async () => {
    const res = await fetch(`${baseUrl}/api/health`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{bad-json",
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      code: "INVALID_JSON",
      message: "Malformed JSON request body",
    });
  });
});
