import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { getAudioEngine } from "../../audio";
import type { PresenceUser } from "../../components/presence";
import { ShareDialog } from "../../components/room/ShareDialog";
import { MODE_INFO } from "../../components/room/ModePicker";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import type { RoomTrack } from "../../store/roomState";
import { roomStore, useRoomStore } from "../../store/roomStore";
import { selectKeys, selectTracks } from "../../store/selectors";
import { useCursorChannel } from "../../components/cursors";
import { downloadText } from "../chaos/exportBeat";
import { useVisualPlayhead } from "../jam/useVisualPlayhead";
import { Outcome } from "../outcome/Outcome";
import { defaultRecordName, recordFileName, recordToJson } from "../outcome/outcomeRules";
import { BuildPhase } from "./BuildPhase";
import { Lobby } from "./Lobby";
import { Reveal, type RevealSideInfo } from "./Reveal";
import { Results } from "./Results";
import { ThemeDraw } from "./ThemeDraw";
import { Vote } from "./Vote";
import { votingClosed, type VoteCounts } from "./voting";
import {
  SIDES,
  allReady,
  lobbySides,
  sideName,
  type LobbyUser,
  type MatchMode,
  type Side,
  type Theme,
} from "./lobbyRules";
import {
  SAMPLE_RESULTS,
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
  /** Build length when watching: spectators have no skip button, so keep it short. */
  spectatorBuildMs?: number;
  /** Voting length (plan §2.2: 30 s). */
  votingMs?: number;
  /** Stand-in: time between practice votes. */
  practiceVoteMs?: number;
  /** Team Battle stand-in: time between a practice teammate's steps on your grid. */
  practiceTeammateMs?: number;
  /** Pause on the final tally before the results. */
  closedMs?: number;
}

type Stage =
  | { phase: "lobby" }
  | { phase: "themeDraw"; theme: Theme; buildStartsAt: number }
  | { phase: "build"; theme: Theme; buildEndsAt: number }
  | { phase: "reveal"; theme: Theme; startAt: number; sides: Record<Side, RevealSideInfo> }
  | {
      phase: "voting";
      theme: Theme;
      players: Record<Side, string[]>;
      /** Both sides' beats, kept for the outcome screen (#139). */
      sides: Record<Side, RevealSideInfo>;
      endsAt: number;
      votes: VoteCounts;
      myVote: Side | null;
    }
  | {
      phase: "results";
      players: Record<Side, string[]>;
      votes: VoteCounts;
      sides: Record<Side, RevealSideInfo>;
      bpm: number;
      /** The scores, or one side's record on the outcome screen (plan §2.5). */
      view: "scores" | Side;
    };

const DECOYS = STAND_IN_THEMES.map((t) => t.title);
const REVEAL_LEAD_MS = 2000;
/** Stand-in jury: practice spectators whose votes trickle in. */
const PRACTICE_VOTERS = 5;

const unseatPractice = (users: LobbyUser[]) =>
  users.map((u) => (u.id.startsWith("practice-") ? { ...u, side: undefined, ready: false } : u));

/**
 * Duel and Team Battle (#42, #43, #50, #51): lobby → theme draw → build → reveal →
 * voting → results, run by a local stand-in with practice players. TODO(#41): read
 * phase, users, theme, reveal-play and match-results from the match store and emit
 * choose-side / set-ready / rematch; the server runs the timers and the scoring.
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
  spectatorBuildMs = 20_000,
  votingMs = 30_000,
  practiceVoteMs = 2500,
  practiceTeammateMs = 4000,
  closedMs = 2000,
}: MatchViewProps) {
  const spectator = me.role === "spectator";
  const buildLength = spectator ? spectatorBuildMs : buildMs;
  const voters = PRACTICE_VOTERS + (spectator ? 1 : 0);
  const [users, setUsers] = useState<LobbyUser[]>(() =>
    spectator
      ? seatPractice([me, ...practicePlayers(mode, true)], mode, false)
      : [me, ...practicePlayers(mode)],
  );
  const [stage, setStage] = useState<Stage>({ phase: "lobby" });
  const [shareOpen, setShareOpen] = useState(false);
  const mySide = users.find((u) => u.id === me.id)?.side;
  const myTracks = useRoomStore(selectTracks(mySide ?? "A"));
  const myKeys = useRoomStore(selectKeys(mySide ?? "A"));
  const teammates = users.filter((u) => u.side === mySide && u.id !== me.id);
  // Teammates share a grid and see each other's cursors (plan §2.2); opponents never do.
  const teamCursors = useCursorChannel(
    mode === "team" && mySide && !spectator && stage.phase === "build"
      ? `room:${roomCode}:side:${mySide}`
      : null,
  );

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
      const own = side === mySide && !spectator;
      const grid = roomStore.getState().grids[side];
      const tracks: readonly RoomTrack[] = own
        ? (grid?.tracks ?? [])
        : practiceBeat(theme, author, variant);
      // Practice sides play drums only; your own side reveals its keys too.
      const notes = own ? (grid?.keys.notes ?? []) : [];
      return { tracks, notes, players: sides[side].map((u) => u.nickname) };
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
        buildEndsAt: stage.buildStartsAt + buildLength,
      });
    } else if (stage.phase === "build") {
      at = stage.buildEndsAt + lockedMs;
      next = () => ({
        phase: "reveal",
        theme: stage.theme,
        startAt: now() + REVEAL_LEAD_MS,
        sides: latestRevealSides.current(),
      });
    } else if (stage.phase === "voting") {
      const closed = votingClosed(stage.votes, voters, false);
      at = closed ? now() + closedMs : stage.endsAt;
      next = () => ({
        phase: "results",
        players: stage.players,
        votes: stage.votes,
        sides: stage.sides,
        bpm: stage.theme.bpm,
        view: "scores",
      });
    } else return;
    const timer = setTimeout(() => setStage(next()), Math.max(0, at - now()));
    return () => clearTimeout(timer);
  }, [stage, now, buildLength, lockedMs, voters, closedMs]);

  // Stand-in for other spectators' cast-vote: one practice vote every few seconds.
  useEffect(() => {
    if (stage.phase !== "voting") return;
    const practiceCast = stage.votes.A + stage.votes.B - (stage.myVote ? 1 : 0);
    if (practiceCast >= PRACTICE_VOTERS || stage.endsAt <= now()) return;
    const timer = setTimeout(() => {
      const side: Side = rng() < 0.5 ? "A" : "B";
      setStage((s) =>
        s.phase === "voting" ? { ...s, votes: { ...s.votes, [side]: s.votes[side] + 1 } } : s,
      );
    }, practiceVoteMs);
    return () => clearTimeout(timer);
  }, [stage, now, rng, practiceVoteMs]);

  // Team Battle stand-in: a practice teammate builds on your shared grid (plan §2.2).
  // TODO(#24/#55): teammates' step-changed events arrive on the side channel instead.
  const helperId = teammates.find((u) => u.id.startsWith("practice-"))?.id;
  useEffect(() => {
    if (stage.phase !== "build" || !helperId || !mySide || spectator) return;
    const timer = setInterval(() => {
      if (now() >= stage.buildEndsAt) return;
      const grid = roomStore.getState().grids[mySide]?.tracks ?? [];
      const plan = practiceBeat(stage.theme, helperId);
      for (const track of plan) {
        const step = track.pattern.findIndex(
          (by, i) => by && !grid.find((t) => t.id === track.id)?.pattern[i],
        );
        if (step >= 0) {
          roomStore.getState().toggleStep(mySide, track.id, step, helperId);
          return;
        }
      }
    }, practiceTeammateMs);
    return () => clearInterval(timer);
  }, [stage, helperId, mySide, spectator, now, practiceTeammateMs]);

  const onRevealDone = useCallback(
    () =>
      setStage((s) =>
        s.phase === "reveal"
          ? {
              phase: "voting",
              theme: s.theme,
              players: { A: [...s.sides.A.players], B: [...s.sides.B.players] },
              sides: s.sides,
              endsAt: now() + votingMs,
              votes: { A: 0, B: 0 },
              myVote: null,
            }
          : s,
      ),
    [now, votingMs],
  );

  // cast-vote as the vote collector would apply it: spectators only, once, while open.
  const onVote = (side: Side) =>
    setStage((s) =>
      s.phase === "voting" && spectator && !s.myVote && s.endsAt > now()
        ? { ...s, myVote: side, votes: { ...s.votes, [side]: s.votes[side] + 1 } }
        : s,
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
  const onToggleNote = useCallback(
    (step: number, pitch: number) => {
      if (mySide) roomStore.getState().toggleNote(mySide, step, pitch, me.id);
    },
    [mySide, me.id],
  );
  const onPreviewNote = useCallback((pitch: number) => getAudioEngine().previewNote(pitch), []);
  // The outcome loop (#139). TODO(#41): send the play/stop intents (the server allows them
  // in Results and plays them to the whole room) and point the engine at the side with
  // setActiveGrid; until matches have audio, the loop is drawn only, like the Reveal.
  const [recordPlaying, setRecordPlaying] = useState(false);
  const recordStep = useVisualPlayhead(
    recordPlaying && stage.phase === "results",
    stage.phase === "results" ? stage.bpm : 120,
  );
  const [recordDay] = useState(() => new Date(now()));
  const recordName = (side: Side) =>
    `${defaultRecordName(MODE_INFO[mode].name, recordDay)} · ${sideName(mode, side)}`;
  // Coming back from the records shows the scores at once, without the drumroll again.
  const [resultsSeen, setResultsSeen] = useState(false);
  const showView = (view: "scores" | Side) => {
    setResultsSeen(true);
    setStage((s) => (s.phase === "results" ? { ...s, view } : s));
  };
  // The side whose record the outcome screen shows, and that record.
  const outcome =
    stage.phase === "results" && stage.view !== "scores"
      ? {
          side: stage.view,
          record: {
            name: recordName(stage.view),
            bpm: stage.bpm,
            tracks: stage.sides[stage.view].tracks,
            notes: stage.sides[stage.view].notes ?? [],
          },
        }
      : null;

  const backToLobby = () => {
    setRecordPlaying(false);
    setResultsSeen(false);
    setUsers((list) =>
      spectator ? list.map((u) => ({ ...u, ready: false })) : setReady(list, me.id, false),
    );
    setStage({ phase: "lobby" });
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col gap-6 p-4 md:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="sr-only">{`${MODE_INFO[mode].name} room ${roomCode}`}</h1>
        <div className="flex flex-wrap items-center gap-3">
          <Link to="/" className="rounded font-display text-xl font-bold">
            Beatroom
          </Link>
          <Badge tone="accent">{MODE_INFO[mode].name}</Badge>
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
              mode={mode}
              theme={stage.theme}
              endsAt={stage.buildEndsAt}
              now={now}
              {...(!spectator && mySide
                ? {
                    side: mySide,
                    tracks: myTracks,
                    colorFor,
                    onToggle,
                    notes: myKeys?.notes ?? [],
                    keysMuted: myKeys?.muted ?? false,
                    onToggleNote,
                    onPreviewNote,
                    teammates: teammates.map((u) => u.nickname),
                    cursorChannel: teamCursors,
                    me,
                  }
                : {})}
            />
            {!spectator && stage.buildEndsAt > now() && (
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
            mode={mode}
            sides={stage.sides}
            bpm={stage.theme.bpm}
            startAt={stage.startAt}
            now={now}
            colorFor={colorFor}
            onDone={onRevealDone}
          />
        )}
        {stage.phase === "voting" && (
          <Vote
            mode={mode}
            players={stage.players}
            votes={stage.votes}
            endsAt={stage.endsAt}
            now={now}
            canVote={spectator}
            myVote={stage.myVote}
            onVote={onVote}
          />
        )}
        {stage.phase === "results" && stage.view === "scores" && (
          // TODO(#41): match-results from the server instead of the sample payload.
          <Results
            mode={mode}
            results={SAMPLE_RESULTS}
            players={stage.players}
            votes={stage.votes}
            canRematch={!spectator}
            onRematch={backToLobby}
            onSeeRecords={() => showView("A")}
            suspenseMs={resultsSeen ? 0 : undefined}
            sample
          />
        )}
        {outcome && (
          <Outcome
            modeName={MODE_INFO[mode].name}
            record={outcome.record}
            people={users}
            colorFor={colorFor}
            playheadStep={recordStep}
            playing={recordPlaying}
            canControl={!spectator}
            onPlay={() => setRecordPlaying(true)}
            onStop={() => setRecordPlaying(false)}
            onExport={() =>
              downloadText(recordFileName(outcome.record.name), recordToJson(outcome.record))
            }
            onBack={() => showView("scores")}
          >
            <div role="group" aria-label="Records" className="flex justify-center gap-2">
              {SIDES.map((side) => (
                <Button
                  key={side}
                  size="sm"
                  variant={outcome.side === side ? "primary" : "secondary"}
                  aria-pressed={outcome.side === side}
                  onClick={() => showView(side)}
                >
                  {sideName(mode, side)}
                </Button>
              ))}
            </div>
          </Outcome>
        )}
      </main>
    </div>
  );
}
