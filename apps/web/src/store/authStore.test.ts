import { describe, expect, it, vi } from "vitest";
import { AuthApiError } from "../net/authApi";
import { readToken, writeToken } from "../net/tokenStorage";
import { memoryStorage } from "../test/memoryStorage";
import { createAuthStore, createLocalAuthApi } from "./authStore";

const creds = { username: "kit", password: "correct horse" };

describe("authStore", () => {
  it("starts as a guest with no stored token", () => {
    const store = createAuthStore(createLocalAuthApi(), memoryStorage());
    expect(store.getState().status).toBe("guest");
  });

  it("signs up, stores the token and signs out", async () => {
    const api = createLocalAuthApi();
    const storage = memoryStorage();
    const store = createAuthStore(api, storage);

    await store.getState().signUp(creds);
    expect(store.getState()).toMatchObject({ status: "signed-in", account: { username: "kit" } });
    const token = readToken(storage);
    expect(token).toBeTruthy();

    const logout = vi.spyOn(api, "logout");
    await store.getState().signOut();
    expect(store.getState()).toMatchObject({ status: "guest", account: null });
    expect(readToken(storage)).toBeUndefined();
    expect(logout).toHaveBeenCalledWith(token);
  });

  it("leaves state and storage alone when sign-in is refused", async () => {
    const storage = memoryStorage();
    const store = createAuthStore(createLocalAuthApi(), storage);
    await expect(store.getState().signIn(creds)).rejects.toBeInstanceOf(AuthApiError);
    expect(store.getState().status).toBe("guest");
    expect(readToken(storage)).toBeUndefined();
  });

  it("restores a stored session that the server still knows", async () => {
    const api = createLocalAuthApi();
    const storage = memoryStorage();
    await createAuthStore(api, storage).getState().signUp(creds);

    const store = createAuthStore(api, storage); // a reload
    expect(store.getState().status).toBe("checking");
    await store.getState().restore();
    expect(store.getState()).toMatchObject({ status: "signed-in", account: { username: "kit" } });
  });

  it("forgets a stored token the server rejects", async () => {
    const storage = memoryStorage();
    writeToken("stale", storage);
    const store = createAuthStore(createLocalAuthApi(), storage);
    await store.getState().restore();
    expect(store.getState().status).toBe("guest");
    expect(readToken(storage)).toBeUndefined();
  });

  it("keeps the token but plays as a guest when the server is unreachable", async () => {
    const storage = memoryStorage();
    writeToken("t1", storage);
    const api = {
      ...createLocalAuthApi(),
      me: () => Promise.reject(new AuthApiError("NETWORK", "x")),
    };
    const store = createAuthStore(api, storage);
    await store.getState().restore();
    expect(store.getState().status).toBe("guest");
    expect(readToken(storage)).toBe("t1");
  });

  it("signs out locally even when the server can't be reached", async () => {
    const storage = memoryStorage();
    const api = createLocalAuthApi();
    const store = createAuthStore(
      { ...api, logout: () => Promise.reject(new AuthApiError("NETWORK", "x")) },
      storage,
    );
    await store.getState().signUp(creds);
    await expect(store.getState().signOut()).resolves.toBeUndefined();
    expect(store.getState().status).toBe("guest");
    expect(readToken(storage)).toBeUndefined();
  });
});

describe("authStore.deleteAccount (#196)", () => {
  it("clears the token and the account once the server confirms", async () => {
    const api = createLocalAuthApi();
    const storage = memoryStorage();
    const store = createAuthStore(api, storage);
    await store.getState().signUp(creds);
    const token = readToken(storage);

    await store.getState().deleteAccount("correct horse");
    expect(store.getState()).toMatchObject({ status: "guest", account: null });
    expect(readToken(storage)).toBeUndefined();
    expect(api.accounts.has("kit")).toBe(false);
    expect(await api.me(token ?? "")).toBeNull();
  });

  it("keeps the token and the account when the server refuses", async () => {
    const api = createLocalAuthApi();
    const storage = memoryStorage();
    const store = createAuthStore(api, storage);
    await store.getState().signUp(creds);
    const token = readToken(storage);

    await expect(store.getState().deleteAccount("wrong horse")).rejects.toMatchObject({
      code: "INVALID_CREDENTIALS",
    });
    expect(store.getState()).toMatchObject({ status: "signed-in", account: { username: "kit" } });
    expect(readToken(storage)).toBe(token);
    expect(api.accounts.has("kit")).toBe(true);
  });

  it("refuses without a token and asks nothing of the server", async () => {
    const api = createLocalAuthApi();
    const remove = vi.spyOn(api, "deleteAccount");
    const store = createAuthStore(api, memoryStorage());
    await expect(store.getState().deleteAccount("correct horse")).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    expect(remove).not.toHaveBeenCalled();
  });
});
