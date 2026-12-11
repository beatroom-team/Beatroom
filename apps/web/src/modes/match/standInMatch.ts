/**
 * Local stand-in for a match until the match store (#41) and the server's MatchManager
 * run real ones. Practice players fill the other seats so one person can walk through the
 * lobby and the theme draw. TODO(#41): replace with matchStore + choose-side/set-ready.
 */
import { PLAYER_COLORS } from "../../components/ui/tokens";
import {
  SIDES,
  canTakeSide,
  lobbySides,
  seatsPerSide,
  type LobbyUser,
  type MatchMode,
  type Side,
  type Theme,
} from "./lobbyRules";

/** A few themes in the shape of server/src/match/themes.json (guide §8.4). */
export const STAND_IN_THEMES: readonly Theme[] = [
  {
    title: "Lo-fi",
    bpm: 85,
    constraints: [
      { kind: "maxTracks", value: 4 },
      { kind: "requireStep", trackId: "clap", steps: [4, 12] },
    ],
  },
  {
    title: "Four on the floor",
    bpm: 124,
    constraints: [{ kind: "requireStep", trackId: "kick", steps: [0, 4, 8, 12] }],
  },
  {
    title: "Drumless",
    bpm: 100,
    constraints: [
      { kind: "forbidTrack", trackId: "kick" },
      { kind: "forbidTrack", trackId: "snare" },
    ],
  },
  { title: "Minimal", bpm: 118, constraints: [{ kind: "maxTracks", value: 3 }] },
];

export function drawTheme(rng: () => number, themes: readonly Theme[] = STAND_IN_THEMES): Theme {
  return themes[Math.min(themes.length - 1, Math.floor(rng() * themes.length))]!;
}

/** Enough practice players to fill every seat but one. */
export function practicePlayers(mode: MatchMode): LobbyUser[] {
  const count = seatsPerSide(mode) * 2 - 1;
  return Array.from({ length: count }, (_, i) => ({
    id: `practice-${i + 1}`,
    nickname: `Practice ${i + 1}`,
    color: PLAYER_COLORS[(i + 1) % PLAYER_COLORS.length]!,
    role: "player",
  }));
}

/** choose-side as the server would apply it: only into a free seat, and it clears ready. */
export function chooseSide(
  users: LobbyUser[],
  mode: MatchMode,
  userId: string,
  side: Side,
): LobbyUser[] {
  if (!canTakeSide(users, mode, side, userId)) return users;
  return users.map((u) => (u.id === userId ? { ...u, side, ready: false } : u));
}

/** set-ready as the server would apply it: only once you're on a side. */
export function setReady(users: LobbyUser[], userId: string, ready: boolean): LobbyUser[] {
  return users.map((u) => (u.id === userId && u.side ? { ...u, ready } : u));
}

/** Seats unseated practice players in the free seats, ready or not. */
export function seatPractice(users: LobbyUser[], mode: MatchMode, ready: boolean): LobbyUser[] {
  let next = users;
  for (const u of users) {
    if (!u.id.startsWith("practice-") || u.side) continue;
    const side = SIDES.find((s) => lobbySides(next)[s].length < seatsPerSide(mode));
    if (!side) break;
    next = next.map((p) => (p.id === u.id ? { ...p, side, ready } : p));
  }
  return next;
}
