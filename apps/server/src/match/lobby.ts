import { ERROR_CODES, type ErrorCode, type Side, type Theme } from "@beatroom/shared";
import type { LiveRoom, LiveUser } from "../rooms/types.js";

/**
 * The Lo-fi theme from themes.json, kept as a fallback: results use it when a match has no
 * theme, and the match handlers use it when no `drawTheme` is injected. The server draws
 * from the validated pool in match/themes.ts (#38).
 */
export const DEFAULT_THEME: Theme = {
  title: "Lo-fi",
  bpm: 85,
  constraints: [
    { kind: "maxTracks", value: 4 },
    { kind: "requireStep", trackId: "clap", steps: [4, 12] },
  ],
};

export function seatsPerSide(room: LiveRoom): number {
  return room.maxPlayers / 2;
}

export function countPlayersOnSide(room: LiveRoom, side: Side): number {
  let count = 0;
  for (const user of room.users.values()) {
    if (user.role === "player" && user.side === side) {
      count += 1;
    }
  }
  return count;
}

/** Pure permission + slot check for choosing a competitive side in Lobby. */
export function canChooseSide(room: LiveRoom, user: LiveUser, side: Side): ErrorCode | null {
  if (room.mode !== "duel" && room.mode !== "team") {
    return ERROR_CODES.NOT_ALLOWED;
  }
  if (user.role !== "player") {
    return ERROR_CODES.NOT_ALLOWED;
  }
  if ((room.match?.phase ?? "lobby") !== "lobby") {
    return ERROR_CODES.WRONG_PHASE;
  }
  if (user.side === side) {
    return null;
  }
  if (countPlayersOnSide(room, side) >= seatsPerSide(room)) {
    return ERROR_CODES.SIDE_FULL;
  }
  return null;
}

/** Pure permission check for toggling ready state in Lobby. */
export function canSetReady(room: LiveRoom, user: LiveUser): ErrorCode | null {
  if (room.mode !== "duel" && room.mode !== "team") {
    return ERROR_CODES.NOT_ALLOWED;
  }
  if (user.role !== "player") {
    return ERROR_CODES.NOT_ALLOWED;
  }
  if ((room.match?.phase ?? "lobby") !== "lobby") {
    return ERROR_CODES.WRONG_PHASE;
  }
  if (!user.side) {
    return ERROR_CODES.NOT_ALLOWED;
  }
  return null;
}

/** Returns true when every player slot on both sides is filled and marked ready. */
export function areAllPlayersReady(room: LiveRoom): boolean {
  if (room.mode !== "duel" && room.mode !== "team") return false;
  const requiredPerSide = seatsPerSide(room);
  let readyA = 0;
  let readyB = 0;

  for (const user of room.users.values()) {
    if (user.role !== "player") continue;
    if (user.side === "A" && user.ready) readyA += 1;
    if (user.side === "B" && user.ready) readyB += 1;
  }

  return readyA === requiredPerSide && readyB === requiredPerSide;
}
