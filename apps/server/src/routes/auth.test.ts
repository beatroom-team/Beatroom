import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { ERROR_CODES } from "@beatroom/shared";
import { afterEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import type { AuthService } from "../auth/AuthService.js";
import { createTestAuth } from "../test/authFakes.js";
import { createAuthRateLimits } from "./auth.js";

let server: Server | undefined;

async function start(auth: AuthService = createTestAuth().auth) {
  server = createServer(createApp({ auth, authLimits: createAuthRateLimits(() => 0) }));
  await new Promise<void>((resolve) => server?.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}/api/auth`;
  const post = (path: string, body?: unknown, token?: string) =>
    fetch(`${base}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const me = (token?: string) =>
    fetch(`${base}/me`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  return { post, me };
}

afterEach(async () => {
  await new Promise<void>((resolve) => server?.close(() => resolve()) ?? resolve());
  server = undefined;
});

const creds = { username: "Kit", password: "correct horse" };

describe("auth REST endpoints", () => {
  it("signs up, reads /me, logs out", async () => {
    const { post, me } = await start();
    const res = await post("/signup", creds);
    expect(res.status).toBe(201);
    const body = (await res.json()) as { token: string; account: Record<string, unknown> };
    expect(body.account.username).toBe("kit");
    expect(body.account).not.toHaveProperty("passwordHash");

    const meRes = await me(body.token);
    expect(meRes.status).toBe(200);
    expect(((await meRes.json()) as { account: { id: string } }).account.id).toBe(body.account.id);

    expect((await post("/logout", undefined, body.token)).status).toBe(204);
    expect((await me(body.token)).status).toBe(401);
    // Logging out again (or with no token) is still 204.
    expect((await post("/logout", undefined, body.token)).status).toBe(204);
    expect((await post("/logout")).status).toBe(204);
  });

  it("answers 409 for a taken username, case-insensitively", async () => {
    const { post } = await start();
    await post("/signup", creds);
    const res = await post("/signup", { username: "KIT", password: "other password" });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { code: string }).code).toBe(ERROR_CODES.USERNAME_TAKEN);
  });

  it("answers 400 for a sign-up that breaks the rules", async () => {
    const { post } = await start();
    expect((await post("/signup", { username: "a b", password: "correct horse" })).status).toBe(
      400,
    );
    expect((await post("/signup", { username: "kit", password: "short" })).status).toBe(400);
    expect((await post("/signup", {})).status).toBe(400);
  });

  it("signs in and gives one 401 for a wrong password and an unknown user", async () => {
    const { post } = await start();
    await post("/signup", creds);

    const ok = await post("/login", { username: "KIT", password: creds.password });
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { token: string }).token).toBeTruthy();

    const wrong = await post("/login", { ...creds, password: "wrong horse" });
    const unknown = await post("/login", { username: "nobody", password: creds.password });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(await wrong.json()).toEqual(await unknown.json());
  });

  it("answers 401 on /me without a valid token", async () => {
    const { me } = await start();
    const res = await me();
    expect(res.status).toBe(401);
    expect(((await res.json()) as { code: string }).code).toBe(ERROR_CODES.UNAUTHORIZED);
    expect((await me("not-a-session")).status).toBe(401);
  });

  it("rate-limits sign-in per username after 5 attempts", async () => {
    const { post } = await start();
    await post("/signup", creds);
    for (let i = 0; i < 5; i += 1) {
      expect((await post("/login", { ...creds, password: "wrong horse" })).status).toBe(401);
    }
    const blocked = await post("/login", creds);
    expect(blocked.status).toBe(429);
    expect(((await blocked.json()) as { code: string }).code).toBe(ERROR_CODES.RATE_LIMITED);
  });

  it("rate-limits sign-in per IP after 10 attempts across usernames", async () => {
    const { post } = await start();
    for (let i = 0; i < 10; i += 1) {
      expect((await post("/login", { username: `user${i}`, password: "wrong horse" })).status).toBe(
        401,
      );
    }
    expect((await post("/login", { username: "fresh", password: "wrong horse" })).status).toBe(429);
  });

  it("rate-limits sign-up per IP after 5 attempts", async () => {
    const { post } = await start();
    for (let i = 0; i < 5; i += 1) {
      expect(
        (await post("/signup", { username: `user${i}`, password: "correct horse" })).status,
      ).toBe(201);
    }
    expect((await post("/signup", { username: "user9", password: "correct horse" })).status).toBe(
      429,
    );
  });
});
