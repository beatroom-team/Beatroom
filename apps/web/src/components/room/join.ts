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
