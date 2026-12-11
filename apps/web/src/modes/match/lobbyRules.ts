/**
 * Match lobby and theme helpers (#42, plan §2.2 phases 1–2). Display only: the server
 * decides sides, readiness and when the theme draw starts.
 * TODO(#5): take Side, Theme and Constraint from @beatroom/shared (plan §9.2).
 */
import type { PresenceUser } from "../../components/presence";

export type Side = "A" | "B";
export const SIDES: readonly Side[] = ["A", "B"];

/** A room user as `LiveRoom.users` holds them in a match (plan §9.3). */
export interface LobbyUser extends PresenceUser {
  side?: Side;
  ready?: boolean;
}

export type Constraint =
  | { kind: "maxTracks"; value: number }
  | { kind: "requireStep"; trackId: string; steps: number[] }
  | { kind: "forbidTrack"; trackId: string };

export interface Theme {
  title: string;
  bpm: number;
  constraints: Constraint[];
}

export type MatchMode = "duel" | "team";

/**
 * Side identity (#56): a Duel has sides, Team Battle has teams. Each side keeps one color
 * on every screen so teams are easy to follow. Design tokens; PLACEHOLDER until #8.
 */
export const SIDE_COLOR: Record<Side, string> = {
  A: "var(--color-accent)",
  B: "var(--color-player-2)",
};

/** "Side A" in a Duel, "Team A" in Team Battle; `lower` for mid-sentence use. */
export function sideName(mode: MatchMode, side: Side, lower = false): string {
  const word = mode === "team" ? "Team" : "Side";
  return `${lower ? word.toLowerCase() : word} ${side}`;
}

/** Players per side: 1 in a Duel, 2 in Team Battle. */
export function seatsPerSide(mode: MatchMode): number {
  return mode === "team" ? 2 : 1;
}

export interface LobbySides {
  A: LobbyUser[];
  B: LobbyUser[];
  /** Players who haven't picked a side yet. */
  unseated: LobbyUser[];
  spectators: LobbyUser[];
}

export function lobbySides(users: readonly LobbyUser[]): LobbySides {
  const players = users.filter((u) => u.role === "player");
  return {
    A: players.filter((u) => u.side === "A"),
    B: players.filter((u) => u.side === "B"),
    unseated: players.filter((u) => !u.side),
    spectators: users.filter((u) => u.role === "spectator"),
  };
}

/** Whether `userId` could take a seat on `side` (already being there counts). */
export function canTakeSide(
  users: readonly LobbyUser[],
  mode: MatchMode,
  side: Side,
  userId: string,
): boolean {
  const others = lobbySides(users)[side].filter((u) => u.id !== userId);
  return others.length < seatsPerSide(mode);
}

/** Every seat is taken and everyone seated is ready: the theme draw can start. */
export function allReady(users: readonly LobbyUser[], mode: MatchMode): boolean {
  const sides = lobbySides(users);
  const seats = seatsPerSide(mode);
  return SIDES.every((s) => sides[s].length === seats && sides[s].every((u) => u.ready));
}

/** What the lobby is waiting for, in words; "Everyone's ready" when the draw can start. */
export function lobbyStatus(users: readonly LobbyUser[], mode: MatchMode): string {
  const sides = lobbySides(users);
  const seats = seatsPerSide(mode);
  for (const side of SIDES) {
    const open = seats - sides[side].length;
    if (open > 0)
      return `Waiting for ${open === 1 ? "a player" : `${open} players`} on ${sideName(mode, side, true)}`;
  }
  const waiting = [...sides.A, ...sides.B].filter((u) => !u.ready).map((u) => u.nickname);
  if (waiting.length === 0) return "Everyone's ready";
  const names =
    waiting.length === 1 ? waiting[0] : `${waiting.slice(0, -1).join(", ")} and ${waiting.at(-1)}`;
  return `Waiting for ${names} to get ready`;
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Plain-language constraint, e.g. "Clap on steps 5 and 13". Steps are 0-based in data. */
export function describeConstraint(c: Constraint): string {
  switch (c.kind) {
    case "maxTracks":
      return `Max ${c.value} track${c.value === 1 ? "" : "s"}`;
    case "forbidTrack":
      return `No ${c.trackId}`;
    case "requireStep": {
      const steps = c.steps.map((s) => String(s + 1));
      const list =
        steps.length === 1 ? steps[0] : `${steps.slice(0, -1).join(", ")} and ${steps.at(-1)}`;
      return `${capitalize(c.trackId)} on step${steps.length === 1 ? "" : "s"} ${list}`;
    }
  }
}
