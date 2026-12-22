import type { Account, Credentials, UpdateProfile } from "@beatroom/shared";
import { createStore, type StoreApi } from "zustand/vanilla";
import { AuthApiError, type AuthApi } from "../net/authApi";
import { readToken, writeToken, type TokenStorage } from "../net/tokenStorage";

/**
 * Who is signed in on this device (plan §2.7). `checking` while a stored token is being
 * confirmed with the server; a guest is anyone without a confirmed account.
 */
export type AuthStatus = "checking" | "guest" | "signed-in";

export interface AuthState {
  status: AuthStatus;
  account: Account | null;
}

export type AuthStore = AuthState & {
  /** Confirms the stored token with `GET /api/auth/me`. */
  restore: () => Promise<void>;
  signUp: (credentials: Credentials) => Promise<void>;
  signIn: (credentials: Credentials) => Promise<void>;
  signOut: () => Promise<void>;
  /** Saves profile edits (plan §2.8) and keeps the new account. Throws AuthApiError. */
  updateProfile: (patch: UpdateProfile) => Promise<void>;
  /**
   * Deletes the account for good (plan §2.7), then signs out here. Throws AuthApiError and
   * keeps the token and the account when the server refuses.
   */
  deleteAccount: (password: string) => Promise<void>;
};

export function createAuthStore(api: AuthApi, storage?: TokenStorage): StoreApi<AuthStore> {
  const token = () => readToken(storage);

  return createStore<AuthStore>()((set) => {
    const start = ({ token: t, account }: { token: string; account: Account }) => {
      writeToken(t, storage);
      set({ status: "signed-in", account });
    };

    return {
      status: token() ? "checking" : "guest",
      account: null,

      async restore() {
        const t = token();
        if (!t) {
          set({ status: "guest", account: null });
          return;
        }
        set({ status: "checking" });
        try {
          const account = await api.me(t);
          if (account) {
            set({ status: "signed-in", account });
            return;
          }
          writeToken(undefined, storage); // the server no longer knows this session
        } catch {
          // Server unreachable: keep the token and try again next visit; play as a guest now.
        }
        set({ status: "guest", account: null });
      },

      async signUp(credentials) {
        start(await api.signup(credentials));
      },

      async signIn(credentials) {
        start(await api.login(credentials));
      },

      async updateProfile(patch) {
        const t = token();
        if (!t) throw new AuthApiError("UNAUTHORIZED", "Sign in to edit your profile.");
        const account = await api.updateProfile(t, patch);
        set({ status: "signed-in", account });
      },

      async deleteAccount(password) {
        const t = token();
        if (!t) throw new AuthApiError("UNAUTHORIZED", "Sign in to delete your account.");
        await api.deleteAccount(t, password);
        writeToken(undefined, storage);
        set({ status: "guest", account: null });
      },

      async signOut() {
        const t = token();
        writeToken(undefined, storage);
        set({ status: "guest", account: null });
        if (!t) return;
        try {
          await api.logout(t);
        } catch (err) {
          // Signed out on this device either way; the server session expires on its own.
          if (!(err instanceof AuthApiError)) throw err;
        }
      },
    };
  });
}

/**
 * In-memory auth API for tests and stand-ins: accounts live only in this tab. Usernames
 * arrive parsed (lowercase), like on the server.
 */
export function createLocalAuthApi(): AuthApi & { accounts: Map<string, string> } {
  const accounts = new Map<string, string>(); // username -> password
  const sessions = new Map<string, Account>();
  let seq = 0;
  const account = (username: string): Account => ({
    id: `acc_${username}`,
    username,
    displayName: username,
    color: "#7fb7a4",
    createdAt: 0,
    avatar: { kind: "initials" },
    bio: "",
  });
  const session = (username: string) => {
    const t = `token_${++seq}`;
    sessions.set(t, account(username));
    return { token: t, account: account(username) };
  };
  return {
    accounts,
    signup({ username, password }) {
      if (accounts.has(username)) {
        return Promise.reject(new AuthApiError("USERNAME_TAKEN", "taken"));
      }
      accounts.set(username, password);
      return Promise.resolve(session(username));
    },
    login({ username, password }) {
      if (accounts.get(username) !== password) {
        return Promise.reject(new AuthApiError("INVALID_CREDENTIALS", "wrong"));
      }
      return Promise.resolve(session(username));
    },
    logout(t) {
      sessions.delete(t);
      return Promise.resolve();
    },
    me(t) {
      return Promise.resolve(sessions.get(t) ?? null);
    },
    updateProfile(t, patch) {
      const current = sessions.get(t);
      if (!current) return Promise.reject(new AuthApiError("UNAUTHORIZED", "signed out"));
      const next = { ...current, ...patch };
      sessions.set(t, next);
      return Promise.resolve(next);
    },
    deleteAccount(t, password) {
      const current = sessions.get(t);
      if (!current) return Promise.reject(new AuthApiError("UNAUTHORIZED", "signed out"));
      if (accounts.get(current.username) !== password) {
        return Promise.reject(new AuthApiError("INVALID_CREDENTIALS", "wrong"));
      }
      accounts.delete(current.username);
      for (const [key, a] of sessions) if (a.username === current.username) sessions.delete(key);
      return Promise.resolve();
    },
  };
}
