import type { MatchResultsPayload } from "@beatroom/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import type { StoreApi } from "zustand/vanilla";
import { getAudioEngine } from "../../audio";
import { useCursorChannel } from "../../components/cursors";
import { DOCK_PAGE_CLASS } from "../../components/dock";
import type { PresenceUser } from "../../components/presence";
import { MODE_INFO } from "../../components/room/ModePicker";
import { ShareDialog } from "../../components/room/ShareDialog";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { cx } from "../../components/ui/cx";
import { useKeepFocus } from "../../components/ui/useKeepFocus";
import { clockStore, serverNow, type ClockStore } from "../../store/clockStore";
import {
  matchStore,
  selectBuildEndsAt,
  selectMyVote,
  selectPhase,
  selectPhaseEndsAt,
  selectResults,
  selectReveals,
  selectTheme,
  selectVotes,
  useMatchStore,
} from "../../store/matchStore";
import type { RoomUser } from "../../store/roomState";
import { roomStore, useRoomStore, type RoomStore } from "../../store/roomStore";
import {
  selectBpm,
  selectKeys,
  selectTracks,
  selectTransport,
  selectUsers,
} from "../../store/selectors";
import { downloadText } from "../chaos/exportBeat";
import { useEngineStep } from "../jam/useEngineStep";
import { Outcome } from "../outcome/Outcome";
import { exportRoomWav } from "../outcome/exportRoomWav";
import { defaultRecordName, recordFileName, recordToJson } from "../outcome/outcomeRules";
import { BuildPhase } from "./BuildPhase";
import { Lobby } from "./Lobby";
import { SIDES, lobbySides, sideName, type MatchMode, type Side } from "./lobbyRules";
import { Results } from "./Results";
import { Reveal, type RevealSideInfo } from "./Reveal";
import { ThemeDraw } from "./ThemeDraw";
import { Vote } from "./Vote";

export interface MatchViewProps {
  roomCode: string;
  mode: MatchMode;
  me: PresenceUser;
  /** This device's clock; the screens add the clock offset to get server time (plan §8). */
  now?: () => number;
  /** Where the clock offset lives. */
  clock?: StoreApi<ClockStore>;
  /** Theme draw flicker length (ms). */
  shuffleMs?: number;
  /** "And the winner is…" pause on Results. */
  suspenseMs?: number;
}

/** Titles the theme draw flicks through before the drawn one lands. Display only. */
const DECOY_TITLES = ["Lo-fi", "Four on the floor", "Drumless", "Minimal", "Half-time", "Swing"];
const noop = () => {};

const sendPlay = () => roomStore.getState().play();
const sendStop = () => roomStore.getState().stop();
const selectGridA = (s: RoomStore) => s.grids.A;
const selectGridB = (s: RoomStore) => s.grids.B;

/** Nicknames on each side, from the room's users and their seats. */
function sidePlayers(users: readonly RoomUser[]): Record<Side, string[]> {
  const sides = lobbySides(users);
  return { A: sides.A.map((u) => u.nickname), B: sides.B.map((u) => u.nickname) };
}

function Waiting({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="py-16 text-center text-lg text-ink-muted">
      {children}
    </p>
  );
}

/**
 * Duel and Team Battle (#41, plan §2.2, §6.4): the server runs the phases, the timers, the
 * reveal, the votes and the scores; this view renders the match store's phase and sends
 * intents through the stores (guide §6.1). Nothing here is optimistic (guide §6.3), and
 * every deadline is compared with server time: this device's clock plus the offset.
 */
export function MatchView({
  roomCode,
  mode,
  me,
  now = Date.now,
  clock = clockStore,
  shuffleMs = 1200,
  suspenseMs,
}: MatchViewProps) {
  const spectator = me.role === "spectator";
  const serverClock = useCallback(() => serverNow(clock, now), [clock, now]);
  const phase = useMatchStore(selectPhase);
  // Each phase replaces the last one's controls.
  const mainRef = useRef<HTMLElement>(null);
  useKeepFocus(mainRef, phase);
  const phaseEndsAt = useMatchStore(selectPhaseEndsAt);
  const theme = useMatchStore(selectTheme);
  const buildEndsAt = useMatchStore(selectBuildEndsAt);
  const reveals = useMatchStore(selectReveals);
  const votes = useMatchStore(selectVotes);
  const myVote = useMatchStore(selectMyVote);
  const results = useMatchStore(selectResults);
  const users = useRoomStore(selectUsers);
  const gridA = useRoomStore(selectGridA);
  const gridB = useRoomStore(selectGridB);
  const [shareOpen, setShareOpen] = useState(false);
  const transport = useRoomStore(selectTransport);
  const playheadStep = useEngineStep();

  const mySide = spectator ? undefined : users.find((u) => u.id === me.id)?.side;
  const myTracks = useRoomStore(selectTracks(mySide ?? "A"));
  const myKeys = useRoomStore(selectKeys(mySide ?? "A"));
  const teammates = users.filter((u) => u.side === mySide && u.id !== me.id);
  const players = useMemo(() => sidePlayers(users), [users]);
  // Teammates share a grid and see each other's cursors (plan §2.2); opponents never do.
  const teamCursors = useCursorChannel(
    mode === "team" && mySide && phase === "build" ? `room:${roomCode}:side:${mySide}` : null,
  );

  // A player's engine plays their own side's loop during Build (plan §2.2).
  useEffect(() => {
    if (phase === "build" && mySide) getAudioEngine().setActiveGrid(mySide);
  }, [phase, mySide]);

  const colorFor = useCallback(
    (userId: string) => users.find((u) => u.id === userId)?.color ?? "var(--color-ink-subtle)",
    [users],
  );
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

  // The revealed sides: a side shows its grid once its reveal-play has arrived.
  const revealA = reveals.A;
  const revealSides = (): Record<Side, RevealSideInfo> => {
    const entry = (side: Side, grid: typeof gridA): RevealSideInfo => {
      const shown = reveals[side] ? grid : undefined;
      return {
        tracks: shown?.tracks ?? [],
        notes: shown?.keys.notes ?? [],
        players: players[side],
      };
    };
    return { A: entry("A", gridA), B: entry("B", gridB) };
  };
  const buildEnd = buildEndsAt ?? phaseEndsAt;

  return (
    // A player's build is a studio: wide, with room for the dock (BuildPhase draws it).
    <div
      className={cx(
        "mx-auto flex min-h-dvh flex-col gap-6 p-4 md:p-6",
        phase === "build" && mySide ? DOCK_PAGE_CLASS : "max-w-6xl",
      )}
    >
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

      <main
        ref={mainRef}
        tabIndex={-1}
        className="flex flex-1 flex-col justify-center outline-none"
      >
        {phase === "lobby" && (
          <Lobby
            mode={mode}
            users={users}
            meId={me.id}
            onChooseSide={(side) => matchStore.getState().chooseSide(side)}
            onSetReady={(ready) => matchStore.getState().setReady(ready)}
          />
        )}
        {phase === "themeDraw" &&
          (theme && phaseEndsAt !== null ? (
            <ThemeDraw
              theme={theme}
              buildStartsAt={phaseEndsAt}
              now={serverClock}
              decoys={DECOY_TITLES}
              shuffleMs={shuffleMs}
            />
          ) : (
            <Waiting>Drawing a theme…</Waiting>
          ))}
        {phase === "build" &&
          (theme && buildEnd !== null ? (
            <BuildPhase
              mode={mode}
              theme={theme}
              endsAt={buildEnd}
              now={serverClock}
              {...(mySide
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
                    transport: {
                      playing: transport.playing,
                      step: playheadStep,
                      onPlay: sendPlay,
                      onStop: sendStop,
                    },
                  }
                : {})}
            />
          ) : (
            <Waiting>The build is on…</Waiting>
          ))}
        {phase === "reveal" &&
          (revealA ? (
            // The engine plays the reveal (audio/index.ts); this draws it from the same
            // shared startAt in server time.
            <Reveal
              mode={mode}
              sides={revealSides()}
              bpm={revealA.bpm}
              startAt={revealA.startAt}
              loops={revealA.loops}
              now={serverClock}
              colorFor={colorFor}
            />
          ) : (
            <Waiting>Reveal in progress…</Waiting>
          ))}
        {phase === "voting" && (
          <Vote
            mode={mode}
            players={players}
            votes={votes}
            endsAt={phaseEndsAt ?? 0}
            now={serverClock}
            canVote={spectator}
            myVote={myVote}
            onVote={(side) => matchStore.getState().castVote(side)}
          />
        )}
        {phase === "results" &&
          (results ? (
            <MatchResults
              mode={mode}
              results={results}
              players={players}
              votes={votes}
              noSpectators={!users.some((u) => u.role === "spectator")}
              spectator={spectator}
              people={users}
              colorFor={colorFor}
              suspenseMs={suspenseMs}
              now={now}
            />
          ) : (
            <Waiting>Counting the scores…</Waiting>
          ))}
      </main>
    </div>
  );
}

interface MatchResultsProps {
  mode: MatchMode;
  results: MatchResultsPayload;
  players: Record<Side, string[]>;
  votes: { A: number; B: number };
  /** Nobody watched, so Voting was skipped (plan §6.4). */
  noSpectators: boolean;
  spectator: boolean;
  people: readonly RoomUser[];
  colorFor: (userId: string) => string;
  suspenseMs: number | undefined;
  now: () => number;
}

/**
 * Results and the outcome screen (#51, #139, plan §2.5). The loop plays for the whole room
 * from the server's startAt; each screen hears the side it shows (the winner on the scores).
 */
function MatchResults({
  mode,
  results,
  players,
  votes,
  noSpectators,
  spectator,
  people,
  colorFor,
  suspenseMs,
  now,
}: MatchResultsProps) {
  const [view, setView] = useState<"scores" | Side>("scores");
  // Coming back from the records shows the scores at once, without the drumroll again.
  const [seen, setSeen] = useState(false);
  const [day] = useState(() => new Date(now()));
  const bpm = useRoomStore(selectBpm);
  const transport = useRoomStore(selectTransport);
  const grid = useRoomStore((s) => (view === "scores" ? undefined : s.grids[view]));
  const playheadStep = useEngineStep();
  const heard = view === "scores" ? results.winner : view;

  useEffect(() => {
    getAudioEngine().setActiveGrid(heard);
  }, [heard]);

  const show = (next: "scores" | Side) => {
    setSeen(true);
    setView(next);
  };

  if (view === "scores") {
    return (
      <Results
        mode={mode}
        results={results}
        players={players}
        votes={votes}
        noSpectators={noSpectators}
        canRematch={!spectator}
        onRematch={() => matchStore.getState().rematch()}
        onSeeRecords={() => show("A")}
        suspenseMs={seen ? 0 : suspenseMs}
      />
    );
  }

  const record = {
    name: `${defaultRecordName(MODE_INFO[mode].name, day)} · ${sideName(mode, view)}`,
    bpm,
    tracks: grid?.tracks ?? [],
    notes: grid?.keys.notes ?? [],
  };
  return (
    <Outcome
      mode={mode}
      record={record}
      review={results.reviews[view]}
      people={people}
      colorFor={colorFor}
      playheadStep={transport.playing ? playheadStep : null}
      playing={transport.playing}
      canControl={!spectator}
      // Not optimistic: the loop starts and stops on transport-started / -stopped.
      onPlay={spectator ? noop : sendPlay}
      onStop={spectator ? noop : sendStop}
      onExport={() => downloadText(recordFileName(record.name), recordToJson(record))}
      onExportWav={() => exportRoomWav(view)}
      onBack={() => show("scores")}
    >
      <div role="group" aria-label="Records" className="flex justify-center gap-2">
        {SIDES.map((side) => (
          <Button
            key={side}
            size="sm"
            variant={view === side ? "primary" : "secondary"}
            aria-pressed={view === side}
            onClick={() => show(side)}
          >
            {sideName(mode, side)}
          </Button>
        ))}
      </div>
    </Outcome>
  );
}
