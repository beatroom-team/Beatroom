/** Where the session token is kept on this device (plan §2.7). */
export const AUTH_TOKEN_KEY = "beatroom:session";

export type TokenStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const browserTokenStorage = (): TokenStorage | undefined =>
  typeof window === "undefined" ? undefined : window.localStorage;

/** The stored token, or undefined. Storage errors (private mode) mean signed out. */
export function readToken(
  storage: TokenStorage | undefined = browserTokenStorage(),
): string | undefined {
  try {
    return storage?.getItem(AUTH_TOKEN_KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

export function writeToken(
  token: string | undefined,
  storage: TokenStorage | undefined = browserTokenStorage(),
): void {
  try {
    if (token) storage?.setItem(AUTH_TOKEN_KEY, token);
    else storage?.removeItem(AUTH_TOKEN_KEY);
  } catch {
    // Not remembered: the session lasts until this tab closes.
  }
}
