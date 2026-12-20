import type { AvatarChoice } from "@beatroom/shared";

/**
 * Presence (#26). Users as the room store will hold them (plan §9.3 `LiveRoom.users`).
 * TODO(#5/#19): use the shared user type.
 */
export interface PresenceUser {
  id: string;
  nickname: string;
  color: string;
  role: "player" | "spectator";
  /** A signed-in seat's profile picture (plan §2.8). */
  avatar?: AvatarChoice;
}

/** Socket connection states from #24. */
export type ConnectionStatus = "connecting" | "connected" | "reconnecting";

/** Players (me first, then in join order) and spectators, from the room's user list. */
export function splitPresence(
  users: readonly PresenceUser[],
  meId: string,
): { players: PresenceUser[]; spectators: PresenceUser[] } {
  const players = users.filter((u) => u.role === "player");
  const mine = players.findIndex((u) => u.id === meId);
  if (mine > 0) players.unshift(...players.splice(mine, 1));
  return { players, spectators: users.filter((u) => u.role === "spectator") };
}

/** "No one watching", "1 watching", "12 watching". */
export function watchingLabel(count: number): string {
  return count === 0 ? "No one watching" : `${count} watching`;
}

/**
 * Accessible description of the spectators: "Spectators: Ana, Ben and 3 more".
 * Long lists are cut so screen readers don't read 40 names.
 */
export function spectatorSummary(spectators: readonly PresenceUser[], maxNames = 5): string {
  if (spectators.length === 0) return "No spectators";
  const names = spectators.slice(0, maxNames).map((s) => s.nickname);
  const rest = spectators.length - names.length;
  return `Spectators: ${names.join(", ")}${rest > 0 ? ` and ${rest} more` : ""}`;
}
