import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { PresenceUser } from "../../components/presence";
import { ShareDialog } from "../../components/room/ShareDialog";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Lobby } from "./Lobby";
import { ThemeDraw } from "./ThemeDraw";
import { allReady, type LobbyUser, type MatchMode, type Side, type Theme } from "./lobbyRules";
import {
  STAND_IN_THEMES,
  chooseSide,
  drawTheme,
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
  /** Countdown from the reveal to the build phase (plan §6.4: 5 s). */
  countdownMs?: number;
}

type Stage =
  { phase: "lobby" } | { phase: "themeDraw" | "build"; theme: Theme; buildStartsAt: number };

const DECOYS = STAND_IN_THEMES.map((t) => t.title);

const unseatPractice = (users: LobbyUser[]) =>
  users.map((u) => (u.id.startsWith("practice-") ? { ...u, side: undefined, ready: false } : u));

/**
 * Duel and Team Battle (#42): the lobby and theme draw, run by a local stand-in.
 * TODO(#41): read phase, users and theme from the match store and emit
 * choose-side / set-ready instead; the server runs the timers.
 */
export function MatchView({
  roomCode,
  mode,
  me,
  now = Date.now,
  rng = Math.random,
  shuffleMs = 1200,
  countdownMs = 5000,
}: MatchViewProps) {
  const spectator = me.role === "spectator";
  const [users, setUsers] = useState<LobbyUser[]>(() => {
    const everyone = [me, ...practicePlayers(mode)];
    return spectator ? seatPractice(everyone, mode, false) : everyone;
  });
  const [stage, setStage] = useState<Stage>({ phase: "lobby" });
  const [shareOpen, setShareOpen] = useState(false);

  const update = (next: LobbyUser[]) => {
    setUsers(next);
    if (allReady(next, mode)) {
      setStage({
        phase: "themeDraw",
        theme: drawTheme(rng),
        // The 5 s countdown starts once the flicker ends and the theme is shown.
        buildStartsAt: now() + shuffleMs + countdownMs,
      });
    }
  };

  // Stand-in for the server's phase timer (plan §6.4: ThemeDraw → Build).
  useEffect(() => {
    if (stage.phase !== "themeDraw") return;
    const timer = setTimeout(
      () => setStage({ ...stage, phase: "build" }),
      Math.max(0, stage.buildStartsAt - now()),
    );
    return () => clearTimeout(timer);
  }, [stage, now]);

  const onChooseSide = (side: Side) =>
    update(seatPractice(chooseSide(unseatPractice(users), mode, me.id, side), mode, true));
  const onSetReady = (ready: boolean) => update(setReady(users, me.id, ready));
  const backToLobby = () => {
    setUsers((list) => setReady(list, me.id, false));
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

      {!spectator && stage.phase === "lobby" && (
        <p className="text-center text-sm text-ink-subtle">
          Practice players fill the other seats until matches run on the server.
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
          <section className="mx-auto flex max-w-md flex-col items-center gap-4 text-center">
            <h2 className="font-display text-2xl font-semibold">Build: {stage.theme.title}</h2>
            <p className="text-ink-muted">The build phase arrives with its own issue (#43).</p>
            <Button variant="secondary" onClick={backToLobby}>
              Back to lobby
            </Button>
          </section>
        )}
      </main>
    </div>
  );
}
