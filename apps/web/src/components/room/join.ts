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
