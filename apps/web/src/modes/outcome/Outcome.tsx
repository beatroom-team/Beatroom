import type { BeatReview } from "@beatroom/shared";
import { useEffect, useMemo, useRef } from "react";
import { Link } from "react-router";
import { Grid, type GridTrack } from "../../components/grid";
import { MODE_INFO } from "../../components/room/ModePicker";
import { PianoRoll } from "../../components/keys";
import { ExportWavButton } from "../../components/studio/ExportWavButton";
import { Avatar } from "../../components/ui/Avatar";
import { Button } from "../../components/ui/Button";
import { cx } from "../../components/ui/cx";
import { useKeepFocus } from "../../components/ui/useKeepFocus";
import type { RoomMode } from "../../net/roomsApi";
import { useCreateRoom } from "../../net/useCreateRoom";
import { BeatReviewPanel } from "./BeatReviewPanel";
import { contributors, recordFileName, type OutcomeRecord, type Person } from "./outcomeRules";
import { Sleeve } from "./Sleeve";
import { designSleeve } from "./sleeveDesign";

export interface OutcomeProps {
  /** The room's mode: named on the record, and the mode "New room" starts. */
  mode: RoomMode;
  record: OutcomeRecord & { tracks: readonly GridTrack[] };
  /** The server's beat review (#141); without one the panel is left out. */
  review?: BeatReview | null | undefined;
  /** Everyone in the room, to name and color the contributors. */
  people: readonly Person[];
  colorFor: (userId: string) => string;
  playheadStep: number | null;
  playing: boolean;
  /** Players can start and stop the loop; spectators just listen. */
  canControl: boolean;
  onPlay: () => void;
  onStop: () => void;
  onExport: () => void;
  /** Renders the record as a WAV file in the browser (#60): the engine's `exportWav`. */
  onExportWav: () => Promise<Blob>;
  /** Face-Off and Tag Team: back to the scores on Results. */
  onBack?: () => void;
  /** Extra controls above the record, e.g. a side switcher. */
  children?: React.ReactNode;
  className?: string;
}

function countLabel(n: number, one: string): string {
  return `${n} ${one}${n === 1 ? "" : "s"}`;
}

/**
 * The outcome screen (#139, plan §2.5): what the room made. The record, who played on it,
 * the final beat read-only, and the loop. Opening it starts the loop through the normal
 * play intent; the server keeps a running loop's start time, so every screen stays in sync.
 */
export function Outcome({
  mode,
  record,
  review,
  people,
  colorFor,
  playheadStep,
  playing,
  canControl,
  onPlay,
  onStop,
  onExport,
  onExportWav,
  onBack,
  children,
  className,
}: OutcomeProps) {
  const modeName = MODE_INFO[mode].name;
  const newRoom = useCreateRoom();
  // Finish work and See the records both go away with the screen they were on (#61).
  const sectionRef = useRef<HTMLElement>(null);
  useKeepFocus(sectionRef);
  const credits = useMemo(
    () => contributors(record.tracks, record.notes, people),
    [record.tracks, record.notes, people],
  );
  // The DJ sleeve (#140): the same beat always gets the same sleeve.
  const sleeve = useMemo(
    () =>
      designSleeve({
        name: record.name,
        tracks: record.tracks,
        notes: record.notes,
        players: people,
      }),
    [record.name, record.tracks, record.notes, people],
  );

  // Start the loop once, when the screen opens. A UI action, not musical timing: the
  // engine schedules the audio from the server's startAt.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !canControl) return;
    started.current = true;
    if (!playing) onPlay();
  }, [canControl, playing, onPlay]);

  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-labelledby="outcome-title"
      className={cx("outline-none flex w-full flex-col gap-6", className)}
    >
      {children}
      <div className="flex flex-col items-center gap-6 rounded-panel bg-surface-900 p-6 shadow-panel md:flex-row md:items-center md:gap-8">
        <Sleeve
          design={sleeve}
          name={record.name}
          caption={`${modeName} · ${record.bpm} BPM`}
          spinning={playing}
        />
        <div className="flex min-w-0 flex-1 flex-col items-center gap-3 text-center md:items-start md:text-left">
          <p className="font-mono text-xs tracking-widest text-ink-subtle uppercase">
            {modeName} · {record.bpm} BPM
          </p>
          <h2
            id="outcome-title"
            className="font-display text-3xl font-bold text-balance md:text-4xl"
          >
            {record.name}
          </h2>
          {credits.length > 0 ? (
            <ul
              aria-label="Played on this record"
              className="flex flex-wrap justify-center gap-3 md:justify-start"
            >
              {credits.map((c) => (
                <li key={c.id} className="flex items-center gap-2 text-sm">
                  <Avatar nickname={c.nickname} color={c.color} avatar={c.avatar} size="sm" />
                  <span>
                    <span className="font-medium">{c.nickname}</span>
                    <span className="text-ink-subtle">
                      {" "}
                      ·{" "}
                      {[
                        c.steps > 0 && countLabel(c.steps, "step"),
                        c.notes > 0 && countLabel(c.notes, "note"),
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-muted">A quiet record: nobody placed a step.</p>
          )}
          <div className="mt-2 flex flex-wrap justify-center gap-2 md:justify-start">
            {canControl ? (
              <Button onClick={playing ? onStop : onPlay}>
                {playing ? "Stop" : "Play the loop"}
              </Button>
            ) : (
              <p className="self-center text-sm text-ink-muted">
                {playing ? "Playing for the room" : "Stopped by the players"}
              </p>
            )}
            <Button variant="secondary" onClick={onExport}>
              Export JSON
            </Button>
            <ExportWavButton fileName={recordFileName(record.name, "wav")} render={onExportWav} />
            {onBack && (
              <Button variant="secondary" onClick={onBack}>
                Back to the scores
              </Button>
            )}
          </div>
        </div>
      </div>

      {review && <BeatReviewPanel review={review} />}

      <section
        aria-labelledby="outcome-beat-title"
        className="flex min-w-0 flex-col gap-3 rounded-panel bg-surface-900 p-4 shadow-panel"
      >
        <h3 id="outcome-beat-title" className="text-sm font-semibold text-ink-muted">
          The final beat
        </h3>
        <Grid
          label={`${record.name}, drums`}
          tracks={record.tracks}
          colorFor={colorFor}
          playheadStep={playheadStep}
          onToggle={() => {}}
          readOnly
        />
        {record.notes.length > 0 && (
          <PianoRoll
            label={`${record.name}, keys`}
            notes={record.notes}
            colorFor={colorFor}
            playheadStep={playheadStep}
            onToggle={() => {}}
            readOnly
          />
        )}
      </section>

      <nav
        aria-label="What next"
        className="flex flex-wrap items-center justify-center gap-4 text-sm"
      >
        {/* One click to the next session in the same mode: a fresh room, then its join screen. */}
        <Button
          variant="secondary"
          disabled={newRoom.creating}
          onClick={() => void newRoom.create(mode)}
        >
          {newRoom.slow
            ? "Waking up the server…"
            : newRoom.creating
              ? "Creating…"
              : `New ${modeName} room`}
        </Button>
        <Link to="/" className="py-1 text-ink-muted underline underline-offset-4 hover:text-ink">
          Home
        </Link>
      </nav>
    </section>
  );
}
