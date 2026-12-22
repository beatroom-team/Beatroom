import { ERROR_CODES } from "@beatroom/shared";
import { describe, expect, it, vi } from "vitest";
import { createTestAuth } from "../test/authFakes.js";
import { hashSessionToken, SESSION_TTL_MS } from "./sessionToken.js";

const creds = { username: "kit", password: "correct horse" };

describe("AuthService.signup", () => {
  it("creates an account with defaults and starts a session", async () => {
    const { auth, users, sessions } = createTestAuth({ now: () => 1_000 });
    const result = await auth.signup(creds);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const { color, ...rest } = result.account;
    expect(rest).toEqual({
      id: "acc_1",
      username: "kit",
      displayName: "kit",
      createdAt: 1_000,
      avatar: { kind: "initials" },
      bio: "",
    });
    expect(color).toMatch(/^#[0-9a-f]{6}$/);
    expect(result.account).not.toHaveProperty("passwordHash");
    expect(users.byId.get("acc_1")?.passwordHash).not.toContain("correct horse");

    // Only the token's hash is stored, with a 30-day expiry.
    expect(sessions.byId.has(result.token)).toBe(false);
    const stored = sessions.byId.get(hashSessionToken(result.token));
    expect(stored?.userId).toBe("acc_1");
    expect(stored?.expiresAt.getTime()).toBe(1_000 + SESSION_TTL_MS);
  });

  it("refuses a taken username", async () => {
    const { auth } = createTestAuth();
    await auth.signup(creds);
    expect(await auth.signup({ ...creds, password: "another one" })).toEqual({
      ok: false,
      code: ERROR_CODES.USERNAME_TAKEN,
    });
  });

  it("refuses when the insert loses a race for the name", async () => {
    const { auth, users } = createTestAuth();
    users.insert = () => Promise.resolve(false);
    expect(await auth.signup(creds)).toEqual({ ok: false, code: ERROR_CODES.USERNAME_TAKEN });
  });
});

describe("AuthService.login", () => {
  it("signs in with the right password", async () => {
    const { auth } = createTestAuth();
    await auth.signup(creds);
    const result = await auth.login(creds);
    expect(result.ok && result.account.username).toBe("kit");
  });

  it("gives the same answer for a wrong password and an unknown user", async () => {
    const { auth } = createTestAuth();
    await auth.signup(creds);
    const wrong = await auth.login({ ...creds, password: "wrong horse" });
    const unknown = await auth.login({ username: "nobody", password: "correct horse" });
    expect(wrong).toEqual({ ok: false, code: ERROR_CODES.INVALID_CREDENTIALS });
    expect(unknown).toEqual(wrong);
  });
});

describe("AuthService sessions", () => {
  it("resolves a live session and forgets it after logout", async () => {
    const { auth } = createTestAuth();
    const result = await auth.signup(creds);
    if (!result.ok) throw new Error("signup failed");

    expect((await auth.resolve(result.token))?.id).toBe("acc_1");
    await auth.logout(result.token);
    expect(await auth.resolve(result.token)).toBeNull();
    // Logging out twice is fine.
    await expect(auth.logout(result.token)).resolves.toBeUndefined();
  });

  it("rejects an unknown token", async () => {
    const { auth } = createTestAuth();
    expect(await auth.resolve("nope")).toBeNull();
  });

  it("expires sessions after 30 days and deletes them", async () => {
    let now = 0;
    const { auth, sessions } = createTestAuth({ now: () => now });
    const result = await auth.signup(creds);
    if (!result.ok) throw new Error("signup failed");

    now = SESSION_TTL_MS - 1;
    expect(await auth.resolve(result.token)).not.toBeNull();
    now = SESSION_TTL_MS;
    expect(await auth.resolve(result.token)).toBeNull();
    expect(sessions.byId.size).toBe(0);
  });

  it("returns null when the account behind a session is gone", async () => {
    const { auth, users } = createTestAuth();
    const result = await auth.signup(creds);
    if (!result.ok) throw new Error("signup failed");
    users.byId.clear();
    expect(await auth.resolve(result.token)).toBeNull();
  });
});

describe("AuthService.updateProfile (#176)", () => {
  it("changes the given fields and keeps the rest", async () => {
    const { auth } = createTestAuth();
    const result = await auth.signup(creds);
    if (!result.ok) throw new Error("signup failed");
    const updated = await auth.updateProfile(result.account.id, {
      avatar: { kind: "generated", seed: 42 },
    });
    expect(updated).toMatchObject({
      username: "kit",
      displayName: "kit",
      avatar: { kind: "generated", seed: 42 },
    });
    expect((await auth.resolve(result.token))?.avatar).toEqual({ kind: "generated", seed: 42 });
  });

  it("returns null for an account that is gone", async () => {
    const { auth } = createTestAuth();
    expect(await auth.updateProfile("missing", { bio: "hi" })).toBeNull();
  });
});

describe("AuthService.deleteAccount (#196)", () => {
  it("deletes the user and all its sessions, and leaves other accounts alone", async () => {
    const { auth, users, sessions } = createTestAuth();
    const first = await auth.signup(creds);
    const amy = await auth.signup({ username: "amy", password: "correct horse" });
    const second = await auth.login(creds);
    if (!first.ok || !amy.ok || !second.ok) throw new Error("setup failed");

    expect(await auth.deleteAccount(first.account.id, "correct horse")).toEqual({ ok: true });
    expect(users.byId.has(first.account.id)).toBe(false);
    expect(await auth.resolve(first.token)).toBeNull();
    expect(await auth.resolve(second.token)).toBeNull();
    expect([...sessions.byId.values()].map((s) => s.userId)).toEqual([amy.account.id]);
    expect((await auth.resolve(amy.token))?.username).toBe("amy");
  });

  it("deletes nothing with a wrong password", async () => {
    const { auth, users, sessions } = createTestAuth();
    const kit = await auth.signup(creds);
    if (!kit.ok) throw new Error("signup failed");
    expect(await auth.deleteAccount(kit.account.id, "wrong horse")).toEqual({
      ok: false,
      code: ERROR_CODES.INVALID_CREDENTIALS,
    });
    expect(users.byId.size).toBe(1);
    expect(sessions.byId.size).toBe(1);
  });

  it("answers UNAUTHORIZED for an unknown account", async () => {
    const { auth } = createTestAuth();
    expect(await auth.deleteAccount("missing", "correct horse")).toEqual({
      ok: false,
      code: ERROR_CODES.UNAUTHORIZED,
    });
  });

  it("still succeeds when a parallel request deleted the user first", async () => {
    const { auth, users } = createTestAuth();
    const kit = await auth.signup(creds);
    if (!kit.ok) throw new Error("signup failed");
    users.delete = () => Promise.resolve(false);
    expect(await auth.deleteAccount(kit.account.id, "correct horse")).toEqual({ ok: true });
  });

  it("still succeeds and logs when the sessions can't be deleted", async () => {
    const error = vi.fn();
    const { auth, users, sessions } = createTestAuth({
      log: { info: vi.fn(), warn: vi.fn(), error },
    });
    const kit = await auth.signup(creds);
    if (!kit.ok) throw new Error("signup failed");
    sessions.deleteByUser = () => Promise.reject(new Error("db down"));

    expect(await auth.deleteAccount(kit.account.id, "correct horse")).toEqual({ ok: true });
    expect(users.byId.size).toBe(0);
    expect(sessions.byId.size).toBe(1); // left for the TTL index
    expect(await auth.resolve(kit.token)).toBeNull();
    expect(error).toHaveBeenCalledOnce();
    expect(JSON.stringify(error.mock.calls)).not.toContain(kit.token);
    expect(JSON.stringify(error.mock.calls)).not.toContain("correct horse");
  });

  it("changes nothing when deleting the user fails", async () => {
    const { auth, users, sessions } = createTestAuth();
    const kit = await auth.signup(creds);
    if (!kit.ok) throw new Error("signup failed");
    users.delete = () => Promise.reject(new Error("db down"));
    await expect(auth.deleteAccount(kit.account.id, "correct horse")).rejects.toThrow("db down");
    expect(sessions.byId.size).toBe(1);
  });

  it("frees the username for a new account with a new id", async () => {
    const { auth } = createTestAuth();
    const old = await auth.signup(creds);
    if (!old.ok) throw new Error("signup failed");
    await auth.deleteAccount(old.account.id, "correct horse");
    const again = await auth.signup({ ...creds, password: "new password" });
    expect(again.ok && again.account.username).toBe("kit");
    expect(again.ok && again.account.id).not.toBe(old.account.id);
  });
});
