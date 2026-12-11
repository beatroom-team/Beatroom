/**
 * Local stand-in for a match until the match store (#41) and the server's MatchManager
 * run real ones. Practice players fill the other seats so one person can walk through the
 * lobby and the theme draw. TODO(#41): replace with matchStore + choose-side/set-ready.
 */
import { PLAYER_COLORS } from "../../components/ui/tokens";
import type { MatchResults } from "./scoreDisplay";
import { TRACK_IDS, createTrack, type RoomTrack } from "../../store/roomState";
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

/** Practice players for every seat but one, or every seat (for a spectator to watch). */
export function practicePlayers(mode: MatchMode, fillAll = false): LobbyUser[] {
  const count = seatsPerSide(mode) * 2 - (fillAll ? 0 : 1);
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

/**
 * A simple beat for a practice side that follows the theme: required steps first, then
 * kick, snare and hat, skipping forbidden tracks and stopping at maxTracks.
 */
export function practiceBeat(theme: Theme, authorId: string, variant = 0): RoomTrack[] {
  const wanted: [string, number[]][] = theme.constraints.flatMap((c) =>
    c.kind === "requireStep" ? [[c.trackId, c.steps] as [string, number[]]] : [],
  );
  wanted.push(
    ["kick", variant % 2 === 0 ? [0, 8, 10] : [0, 4, 8, 12]],
    ["snare", [4, 12]],
    ["hat", variant % 2 === 0 ? [2, 6, 10, 14] : [0, 2, 4, 6, 8, 10, 12, 14]],
  );
  const forbidden = new Set(
    theme.constraints.flatMap((c) => (c.kind === "forbidTrack" ? [c.trackId] : [])),
  );
  const max = Math.min(
    TRACK_IDS.length,
    ...theme.constraints.flatMap((c) => (c.kind === "maxTracks" ? [c.value] : [])),
  );
  const used = new Map<string, Set<number>>();
  for (const [trackId, steps] of wanted) {
    if (forbidden.has(trackId) || (!used.has(trackId) && used.size >= max)) continue;
    const set = used.get(trackId) ?? new Set<number>();
    steps.forEach((s) => set.add(s));
    used.set(trackId, set);
  }
  return TRACK_IDS.map((id) => {
    const track = createTrack(id);
    const steps = used.get(id);
    return steps
      ? { ...track, pattern: track.pattern.map((_, i) => (steps.has(i) ? authorId : null)) }
      : track;
  });
}

/**
 * A fixed match-results payload for the stand-in. It is a sample, not a score of the
 * beats played: scoring happens only on the server (guide §1 rule 8). Side B wins on
 * votes despite a lower algorithm score, to show how the 60/40 split works.
 */
export const SAMPLE_RESULTS: MatchResults = {
  scores: {
    A: {
      groove: 22,
      density: 16,
      syncopation: 11,
      variety: 15,
      theme: 20,
      algorithm: 84,
      vote: 40,
      final: 66.4,
    },
    B: {
      groove: 18,
      density: 18,
      syncopation: 13,
      variety: 18,
      theme: 10,
      algorithm: 77,
      vote: 60,
      final: 70.2,
    },
  },
  winner: "B",
  judgeComment:
    "Side B's hats danced around the beat and the crowd loved it. Side A nailed the theme but played it safe.",
};
