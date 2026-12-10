/** Room codes are 6 lowercase alphanumeric characters, e.g. "k7x2mq" (#21, plan §9.1). */
export const ROOM_CODE_LENGTH = 6;
const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const CODE_RE = /^[a-z0-9]{6}$/;

export function isRoomCode(value: string): boolean {
  return CODE_RE.test(value);
}

/**
 * Reads a room code from what a user typed or pasted: a bare code ("K7X2MQ", " k7x2mq "),
 * a path ("/room/k7x2mq") or a full share link. Returns null if there is no valid code.
 */
export function parseRoomCode(input: string): string | null {
  const text = input.trim();
  const fromLink = /\/room\/([^/?#\s]+)/i.exec(text)?.[1];
  const candidate = (fromLink ?? text).toLowerCase();
  return isRoomCode(candidate) ? candidate : null;
}

/** A random room code. The server generates the real ones (#21); this is for the local stand-in. */
export function generateRoomCode(rng: () => number = Math.random): string {
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ALPHABET[Math.floor(rng() * ALPHABET.length)] ?? "a";
  }
  return code;
}

/** The shareable link for a room on this origin. */
export function roomLink(code: string, origin: string): string {
  return `${origin}/room/${code}`;
}
