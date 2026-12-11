import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import type { PresenceUser } from "../../components/presence";
import { ShareDialog } from "../../components/room/ShareDialog";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import type { RoomTrack } from "../../store/roomState";
import { roomStore, useRoomStore } from "../../store/roomStore";
import { selectTracks } from "../../store/selectors";
import { BuildPhase } from "./BuildPhase";
import { Lobby } from "./Lobby";
import { Reveal, type RevealSideInfo } from "./Reveal";
import { ThemeDraw } from "./ThemeDraw";
import {
  allReady,
  lobbySides,
  type LobbyUser,
  type MatchMode,
  type Side,
  type Theme,
} from "./lobbyRules";
import {
  STAND_IN_THEMES,
  chooseSide,
  drawTheme,
  practiceBeat,
  practicePlayers,
  seatPractice,
  setReady,
} from "./standInMatch";

export interface MatchViewProps {
  roomCode: string;
  mode: MatchMode;
  me: PresenceUser;
  now?: () => number;
  rng?: () => number;
  /** Theme draw flicker length (ms). */
  shuffleMs?: number;
  /** Countdown from the theme reveal to the build phase (plan §6.4: 5 s). */
  countdownMs?: number;
  /** Build phase length (plan §2.2: 3 min). */
  buildMs?: number;
  /** How long the locked grids show before the reveal starts counting in. */
  lockedMs?: number;
  /** Spectator stand-in: how long until the practice players get ready. */
  practiceReadyMs?: number;
}

type Stage =
  | { phase: "lobby" }
  | { phase: "themeDraw"; theme: Theme; buildStartsAt: number }
  | { phase: "build"; theme: Theme; buildEndsAt: number }
  | { phase: "reveal"; theme: Theme; startAt: number; sides: Record<Side, RevealSideInfo> }
  | { phase: "voting"; theme: Theme };

const DECOYS = STAND_IN_THEMES.map((t) => t.title);
const REVEAL_LEAD_MS = 2000;

const unseatPractice = (users: LobbyUser[]) =>
  users.map((u) => (u.id.startsWith("practice-") ? { ...u, side: undefined, ready: false } : u));

/**
 * Duel and Team Battle (#42, #43): lobby → theme draw → build → reveal, run by a local
 * stand-in with practice players. TODO(#41): read phase, users, theme and reveal-play
 * from the match store and emit choose-side / set-ready; the server runs the timers.
 */
export function MatchView({
  roomCode,
  mode,
  me,
  now = Date.now,
  rng = Math.random,
  shuffleMs = 1200,
  countdownMs = 5000,
  buildMs = 180_000,
  lockedMs = 2000,
  practiceReadyMs = 3000,
}: MatchViewProps) {
  const spectator = me.role === "spectator";
  const [users, setUsers] = useState<LobbyUser[]>(() =>
    spectator
      ? seatPractice([me, ...practicePlayers(mode, true)], mode, false)
      : [me, ...practicePlayers(mode)],
  );
  const [stage, setStage] = useState<Stage>({ phase: "lobby" });
  const [shareOpen, setShareOpen] = useState(false);
  const mySide = users.find((u) => u.id === me.id)?.side;
  const myTracks = useRoomStore(selectTracks(mySide ?? "A"));

  const colorFor = useCallback(
    (userId: string) => users.find((u) => u.id === userId)?.color ?? "var(--color-ink-subtle)",
    [users],
  );

  const update = (next: LobbyUser[]) => {
    setUsers(next);
    if (allReady(next, mode)) {
      const theme = drawTheme(rng);
      // TODO(#24): the server resets the side grids and sets the theme BPM.
      roomStore.getState().enterRoom({ code: roomCode, mode, users: [me], bpm: theme.bpm });
      setStage({
        phase: "themeDraw",
        theme,
        // The 5 s countdown starts once the flicker ends and the theme is shown.
        buildStartsAt: now() + shuffleMs + countdownMs,
      });
    }
  };

  // Spectator stand-in: the practice players get ready on their own.
  useEffect(() => {
    if (!spectator || stage.phase !== "lobby") return;
    const timer = setTimeout(
      () => update(users.map((u) => (u.side ? { ...u, ready: true } : u))),
      practiceReadyMs,
    );
    return () => clearTimeout(timer);
  });

  const revealSides = (): Record<Side, RevealSideInfo> => {
    const sides = lobbySides(users);
    const theme = stage.phase === "build" ? stage.theme : STAND_IN_THEMES[0]!;
    const entry = (side: Side, variant: number): RevealSideInfo => {
      const author = sides[side][0]?.id ?? `practice-${side}`;
      const tracks: readonly RoomTrack[] =
        side === mySide && !spectator
          ? (roomStore.getState().grids[side]?.tracks ?? [])
          : practiceBeat(theme, author, variant);
      return { tracks, players: sides[side].map((u) => u.nickname) };
    };
    return { A: entry("A", 0), B: entry("B", 1) };
  };
  // The reveal timer reads the grids as they are when it fires, not when it was set.
  const latestRevealSides = useRef(revealSides);
  useEffect(() => {
    latestRevealSides.current = revealSides;
  });

  // Stand-ins for the server's phase timers (plan §6.4).
  useEffect(() => {
    let at: number;
    let next: () => Stage;
    if (stage.phase === "themeDraw") {
      at = stage.buildStartsAt;
      next = () => ({
        phase: "build",
        theme: stage.theme,
        buildEndsAt: stage.buildStartsAt + buildMs,
      });
    } else if (stage.phase === "build") {
      at = stage.buildEndsAt + lockedMs;
      next = () => ({
        phase: "reveal",
        theme: stage.theme,
        startAt: now() + REVEAL_LEAD_MS,
        sides: latestRevealSides.current(),
      });
    } else return;
    const timer = setTimeout(() => setStage(next()), Math.max(0, at - now()));
    return () => clearTimeout(timer);
  }, [stage, now, buildMs, lockedMs]);

  const onRevealDone = useCallback(
    () => setStage((s) => (s.phase === "reveal" ? { phase: "voting", theme: s.theme } : s)),
    [],
  );

  const onChooseSide = (side: Side) =>
    update(seatPractice(chooseSide(unseatPractice(users), mode, me.id, side), mode, true));
  const onSetReady = (ready: boolean) => update(setReady(users, me.id, ready));
  const onToggle = useCallback(
    (trackId: string, step: number) => {
      if (mySide) roomStore.getState().toggleStep(mySide, trackId, step, me.id);
    },
    [mySide, me.id],
  );
  const backToLobby = () => {
    setUsers((list) =>
      spectator ? list.map((u) => ({ ...u, ready: false })) : setReady(list, me.id, false),
    );
    setStage({ phase: "lobby" });
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col gap-6 p-4 md:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link to="/" className="rounded font-display text-xl font-bold">
            Beatroom
          </Link>
          <Badge tone="accent">{mode === "team" ? "Team Battle" : "Duel"}</Badge>
          <span className="font-mono text-sm text-ink-muted">{roomCode}</span>
          {spectator && <Badge>Spectator</Badge>}
        </div>
        <Button variant="secondary" size="sm" onClick={() => setShareOpen(true)}>
          Share
        </Button>
      </header>
      <ShareDialog open={shareOpen} onClose={() => setShareOpen(false)} roomCode={roomCode} />

      {stage.phase === "lobby" && (
        <p className="text-center text-sm text-ink-subtle">
          Practice players fill the {spectator ? "" : "other "}seats until matches run on the
          server.
        </p>
      )}

      <main className="flex flex-1 flex-col justify-center">
        {stage.phase === "lobby" && (
          <Lobby
            mode={mode}
            users={users}
            meId={me.id}
            onChooseSide={onChooseSide}
            onSetReady={onSetReady}
          />
        )}
        {stage.phase === "themeDraw" && (
          <ThemeDraw
            theme={stage.theme}
            buildStartsAt={stage.buildStartsAt}
            now={now}
            decoys={DECOYS}
            shuffleMs={shuffleMs}
          />
        )}
        {stage.phase === "build" && (
          <div className="flex flex-col gap-3">
            <BuildPhase
              theme={stage.theme}
              endsAt={stage.buildEndsAt}
              now={now}
              {...(!spectator && mySide
                ? { side: mySide, tracks: myTracks, colorFor, onToggle }
                : {})}
            />
            {stage.buildEndsAt > now() && (
              <Button
                variant="ghost"
                size="sm"
                className="self-center"
                onClick={() => setStage({ ...stage, buildEndsAt: now() })}
              >
                End the build now (practice only)
              </Button>
            )}
          </div>
        )}
        {stage.phase === "reveal" && (
          <Reveal
            sides={stage.sides}
            bpm={stage.theme.bpm}
            startAt={stage.startAt}
            now={now}
            colorFor={colorFor}
            onDone={onRevealDone}
          />
        )}
        {stage.phase === "voting" && (
          <section className="mx-auto flex max-w-md flex-col items-center gap-4 text-center">
            <h2 className="font-display text-2xl font-semibold">Voting comes next</h2>
            <p className="text-ink-muted">
              Spectator voting (#50) and the results (#51) arrive with their own issues.
            </p>
            <Button variant="secondary" onClick={backToLobby}>
              Back to lobby
            </Button>
          </section>
        )}
      </main>
    </div>
  );
}
