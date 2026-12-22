import {
  AccountSchema,
  AuthResponseSchema,
  ERROR_CODES,
  MeResponseSchema,
  type Account,
  type AuthResponse,
  type Credentials,
  type UpdateProfile,
} from "@beatroom/shared";
import { z } from "zod";

/** Accounts REST client (plan §10.1). Components use it through the auth store. */
export interface AuthApi {
  signup(credentials: Credentials): Promise<AuthResponse>;
  login(credentials: Credentials): Promise<AuthResponse>;
  logout(token: string): Promise<void>;
  /** The account behind a token, or null if the server no longer knows it (401). */
  me(token: string): Promise<Account | null>;
  /** `PATCH /api/users/me` (plan §2.8): the updated account. */
  updateProfile(token: string, patch: UpdateProfile): Promise<Account>;
  /** `DELETE /api/users/me` (plan §2.7): resolves once the account is gone. */
  deleteAccount(token: string, password: string): Promise<void>;
}

const AccountResponseSchema = z.object({ account: AccountSchema });

/** A refused or failed auth request. `code` is the server's error code, or NETWORK. */
export class AuthApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "AuthApiError";
  }
}

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

/** Sign-in may hit a server waking from sleep (#168), like the rooms requests. */
const TIMEOUT_MS = 70_000;

/** A readable message for a refused sign-in or sign-up. */
export function authErrorMessage(error: unknown): string {
  if (!(error instanceof AuthApiError)) return "Something went wrong. Try again.";
  switch (error.code) {
    case ERROR_CODES.USERNAME_TAKEN:
      return "That username is taken. Try another.";
    case ERROR_CODES.INVALID_CREDENTIALS:
      return "Wrong username or password.";
    case ERROR_CODES.RATE_LIMITED:
      return "Too many attempts. Wait a few minutes and try again.";
    case ERROR_CODES.INVALID_PAYLOAD:
      return "Check the username and password rules.";
    default:
      return error.message;
  }
}

export function createHttpAuthApi(baseUrl: string, fetchFn: FetchFn = fetch): AuthApi {
  const api = `${baseUrl.replace(/\/+$/, "")}/api`;

  /** `path` is under `/api`, e.g. `/auth/login`. */
  async function send(path: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      return await fetchFn(`${api}${path}`, { ...init, signal: controller.signal });
    } catch {
      throw new AuthApiError("NETWORK", "Can't reach the Beatroom server. Check your connection.");
    } finally {
      clearTimeout(timer);
    }
  }

  /** Throws the server's error code for a refusal; `body` is the parsed JSON, if any. */
  function assertOk(response: Response, body: unknown): void {
    if (response.ok) return;
    const code =
      typeof body === "object" && body !== null && "code" in body && typeof body.code === "string"
        ? body.code
        : ERROR_CODES.INTERNAL;
    throw new AuthApiError(code, `The server refused the request (HTTP ${response.status}).`);
  }

  async function parse<T>(response: Response, schema: z.ZodType<T>): Promise<T> {
    const body: unknown = await response.json().catch(() => undefined);
    assertOk(response, body);
    const result = schema.safeParse(body);
    if (!result.success) throw new AuthApiError(ERROR_CODES.INTERNAL, "Unexpected server answer.");
    return result.data;
  }

  const credentialsRequest = (credentials: Credentials): RequestInit => ({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(credentials),
  });
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  return {
    async signup(credentials) {
      return parse(await send("/auth/signup", credentialsRequest(credentials)), AuthResponseSchema);
    },
    async login(credentials) {
      return parse(await send("/auth/login", credentialsRequest(credentials)), AuthResponseSchema);
    },
    async logout(token) {
      await send("/auth/logout", { method: "POST", headers: bearer(token) });
    },
    async updateProfile(token, patch) {
      const response = await send("/users/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...bearer(token) },
        body: JSON.stringify(patch),
      });
      return (await parse(response, AccountResponseSchema)).account;
    },
    async deleteAccount(token, password) {
      const response = await send("/users/me", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", ...bearer(token) },
        body: JSON.stringify({ password }),
      });
      // A 204 has no body; only a refusal is read.
      if (!response.ok) assertOk(response, await response.json().catch(() => undefined));
    },
    async me(token) {
      const response = await send("/auth/me", { headers: bearer(token) });
      if (response.status === 401) return null;
      return (await parse(response, MeResponseSchema)).account;
    },
  };
}
