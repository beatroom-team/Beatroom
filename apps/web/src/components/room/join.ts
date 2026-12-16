import { ERROR_CODES } from "@beatroom/shared";

export const NICKNAME_MAX = 20;

export type JoinRole = "player" | "spectator";

/** What join-room will send (plan §10.2): `{ roomCode, nickname, color, role }`. */
export interface JoinIdentity {
  id: string;
  nickname: string;
  color: string;
  role: JoinRole;
}

/** The part of `crypto` the id needs: `randomUUID` only exists in secure contexts. */
export interface CryptoLike {
  getRandomValues(array: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer>;
  randomUUID?: () => string;
}

const hex = (byte: number) => byte.toString(16).padStart(2, "0");

/**
 * A random RFC 4122 version 4 UUID for the local player until the server's id arrives.
 * `crypto.randomUUID()` is missing on a plain-http LAN address (not a secure context, #153),
 * so it falls back to `getRandomValues`, which works everywhere. Never `Math.random`.
 */
export function createClientId(cryptoLike: CryptoLike = globalThis.crypto): string {
  if (typeof cryptoLike.randomUUID === "function") return cryptoLike.randomUUID();
  const bytes = cryptoLike.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40; // version 4
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80; // variant 10xx
  const h = Array.from(bytes, hex).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** An error message for an invalid nickname, or null if it's fine. The server re-validates. */
export function nicknameError(nickname: string): string | null {
  const trimmed = nickname.trim();
  if (trimmed.length === 0) return "Pick a nickname.";
  if (trimmed.length > NICKNAME_MAX) return `Keep it under ${NICKNAME_MAX + 1} characters.`;
  return null;
}

/** A readable message for a refused join-room (plan §10.2 `error`). */
export function joinErrorMessage(error: { code: string; message: string }): string {
  switch (error.code) {
    case ERROR_CODES.ROOM_FULL:
      return "Every player spot is taken. You can still join as a spectator.";
    case ERROR_CODES.ROOM_NOT_FOUND:
      return "That room doesn’t exist or has closed.";
    case ERROR_CODES.INVALID_PAYLOAD:
      return "The server didn’t accept that nickname or color. Try another.";
    default:
      return error.message || "Something went wrong. Try again.";
  }
}
