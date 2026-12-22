import { ERROR_CODES } from "@beatroom/shared";
import { describe, expect, it, vi } from "vitest";
import { AuthApiError, authErrorMessage, createHttpAuthApi } from "./authApi";

const account = {
  id: "a1",
  username: "kit",
  displayName: "kit",
  color: "#e0805f",
  createdAt: 1,
  avatar: { kind: "initials" as const },
  bio: "",
};
const json = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

describe("createHttpAuthApi", () => {
  it("posts credentials to /api/auth/login and returns token and account", async () => {
    const fetchFn = vi.fn(() => json(200, { token: "t1", account }));
    const api = createHttpAuthApi("http://srv/", fetchFn);
    await expect(api.login({ username: "kit", password: "correct horse" })).resolves.toEqual({
      token: "t1",
      account,
    });
    expect(fetchFn).toHaveBeenCalledWith(
      "http://srv/api/auth/login",
      expect.objectContaining({
        method: "POST",
        body: '{"username":"kit","password":"correct horse"}',
      }),
    );
  });

  it("throws the server's error code on a refusal", async () => {
    const api = createHttpAuthApi("http://srv", () => json(409, { code: "USERNAME_TAKEN" }));
    await expect(api.signup({ username: "kit", password: "correct horse" })).rejects.toMatchObject({
      code: ERROR_CODES.USERNAME_TAKEN,
    });
  });

  it("sends the token as a Bearer header and maps 401 on /me to null", async () => {
    const fetchFn = vi.fn((_url: string, _init?: RequestInit) =>
      json(401, { code: "UNAUTHORIZED" }),
    );
    const api = createHttpAuthApi("http://srv", fetchFn);
    await expect(api.me("t1")).resolves.toBeNull();
    expect(fetchFn.mock.calls[0]?.[1]?.headers).toEqual({ Authorization: "Bearer t1" });
  });

  it("returns the account from /me", async () => {
    const api = createHttpAuthApi("http://srv", () => json(200, { account }));
    await expect(api.me("t1")).resolves.toEqual(account);
  });

  it("reports an unreachable server as NETWORK", async () => {
    const api = createHttpAuthApi("http://srv", () => Promise.reject(new TypeError("offline")));
    await expect(api.me("t1")).rejects.toMatchObject({ code: "NETWORK" });
  });

  it("rejects an answer that doesn't match the schema", async () => {
    const api = createHttpAuthApi("http://srv", () => json(200, { token: "t1" }));
    await expect(api.login({ username: "kit", password: "correct horse" })).rejects.toBeInstanceOf(
      AuthApiError,
    );
  });
});

describe("authErrorMessage", () => {
  it.each([
    [ERROR_CODES.USERNAME_TAKEN, /taken/],
    [ERROR_CODES.INVALID_CREDENTIALS, /Wrong username or password/],
    [ERROR_CODES.RATE_LIMITED, /Too many attempts/],
  ])("explains %s", (code, message) => {
    expect(authErrorMessage(new AuthApiError(code, "x"))).toMatch(message);
  });

  it("has a fallback for anything else", () => {
    expect(authErrorMessage(new Error("boom"))).toMatch(/Something went wrong/);
  });
});

describe("updateProfile (#176)", () => {
  it("PATCHes /api/users/me with the token and returns the account", async () => {
    const fetchFn = vi.fn((_url: string, _init?: RequestInit) =>
      Promise.resolve(new Response(JSON.stringify({ account }), { status: 200 })),
    );
    const api = createHttpAuthApi("http://srv/", fetchFn);
    await expect(api.updateProfile("t1", { bio: "hi" })).resolves.toEqual(account);
    expect(fetchFn.mock.calls[0]?.[0]).toBe("http://srv/api/users/me");
    const init = fetchFn.mock.calls[0]?.[1];
    expect(init?.method).toBe("PATCH");
    expect(init?.body).toBe(JSON.stringify({ bio: "hi" }));
    expect(init?.headers).toMatchObject({ Authorization: "Bearer t1" });
  });
});

describe("deleteAccount (#196)", () => {
  it("DELETEs /api/users/me with the token and the password, and resolves on 204", async () => {
    const fetchFn = vi.fn((_url: string, _init?: RequestInit) =>
      Promise.resolve(new Response(null, { status: 204 })),
    );
    const api = createHttpAuthApi("http://srv/", fetchFn);
    await expect(api.deleteAccount("t1", "correct horse")).resolves.toBeUndefined();
    expect(fetchFn.mock.calls[0]?.[0]).toBe("http://srv/api/users/me");
    const init = fetchFn.mock.calls[0]?.[1];
    expect(init?.method).toBe("DELETE");
    expect(init?.body).toBe(JSON.stringify({ password: "correct horse" }));
    expect(init?.headers).toMatchObject({
      Authorization: "Bearer t1",
      "Content-Type": "application/json",
    });
  });

  it("maps a 403 to INVALID_CREDENTIALS", async () => {
    const api = createHttpAuthApi("http://srv", () => json(403, { code: "INVALID_CREDENTIALS" }));
    await expect(api.deleteAccount("t1", "wrong")).rejects.toMatchObject({
      name: "AuthApiError",
      code: ERROR_CODES.INVALID_CREDENTIALS,
    });
  });

  it("reports a refusal without a JSON body as INTERNAL", async () => {
    const api = createHttpAuthApi("http://srv", () =>
      Promise.resolve(new Response("oops", { status: 502 })),
    );
    await expect(api.deleteAccount("t1", "pw")).rejects.toMatchObject({
      code: ERROR_CODES.INTERNAL,
    });
  });
});
