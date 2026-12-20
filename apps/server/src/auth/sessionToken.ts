import { createHash, randomBytes } from "node:crypto";

/** Sessions last 30 days after sign-in (plan §2.7). */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** A new random session token: 32 bytes, base64url. Only the client ever holds it. */
export function newSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

/** What the server stores instead of the token (plan §9.4). */
export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** The token from an `Authorization: Bearer <token>` header, or undefined. */
export function bearerToken(header: string | undefined): string | undefined {
  const match = /^Bearer ([\w-]{1,256})$/.exec(header?.trim() ?? "");
  return match?.[1];
}
