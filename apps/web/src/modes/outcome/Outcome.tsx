import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useRef } from "react";
import { Link } from "react-router";
import { Grid, type GridTrack } from "../../components/grid";
import { PianoRoll } from "../../components/keys";
import { Avatar } from "../../components/ui/Avatar";
import { Button } from "../../components/ui/Button";
import { cx } from "../../components/ui/cx";
import { contributors, type OutcomeRecord, type Person } from "./outcomeRules";

export interface OutcomeProps {
  /** The mode's display name, e.g. "Wild Card". */
  modeName: string;
  record: OutcomeRecord & { tracks: readonly GridTrack[] };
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
 * A plain record in the room palette. The DJ sleeve generated from the beat (#140) will
 * replace it; it spins while the loop plays.
 */
function Record({ spinning }: { spinning: boolean }) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      aria-hidden
      className="relative size-40 shrink-0 rounded-full bg-[radial-gradient(circle,#2b2a27_0_18%,#0d0e10_19%_100%)] shadow-[0_12px_30px_-10px_rgb(0_0_0/0.9)] md:size-48"
      animate={spinning && !reduceMotion ? { rotate: 360 } : { rotate: 0 }}
      transition={
        spinning && !reduceMotion
          ? { repeat: Infinity, ease: "linear", duration: 4 }
          : { duration: 0.4 }
      }
    >
      {/* Light catching the vinyl. */}
      <span className="absolute inset-0 rounded-full bg-[conic-gradient(from_30deg,transparent_0deg,rgb(239_232_218/0.10)_40deg,transparent_90deg,transparent_180deg,rgb(239_232_218/0.08)_220deg,transparent_270deg)]" />
      {/* Grooves. */}
      <span className="absolute inset-3 rounded-full border border-white/10" />
      <span className="absolute inset-6 rounded-full border border-white/10" />
      <span className="absolute inset-9 rounded-full border border-white/10" />
      {/* Label: a terracotta center with a brass ring; the name is printed beside it. */}
      <span className="absolute inset-[30%] rounded-full border-[3px] border-brass/80 bg-terra" />
      <span className="absolute top-1/2 left-1/2 size-1.5 -translate-1/2 rounded-full bg-surface-950" />
    </motion.div>
  );
}

/**
 * The outcome screen (#139, plan §2.5): what the room made. The record, who played on it,
 * the final beat read-only, and the loop. Opening it starts the loop through the normal
 * play intent; the server keeps a running loop's start time, so every screen stays in sync.
 */
export function Outcome({
  modeName,
  record,
  people,
  colorFor,
  playheadStep,
  playing,
  canControl,
  onPlay,
  onStop,
  onExport,
  onBack,
  children,
  className,
}: OutcomeProps) {
  const credits = useMemo(
    () => contributors(record.tracks, record.notes, people),
    [record.tracks, record.notes, people],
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
      aria-labelledby="outcome-title"
      className={cx("flex w-full flex-col gap-6", className)}
    >
      {children}
      <div className="flex flex-col items-center gap-6 rounded-panel bg-surface-900 p-6 shadow-panel md:flex-row md:items-center md:gap-8">
        <Record spinning={playing} />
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
                  <Avatar nickname={c.nickname} color={c.color} size="sm" />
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
              Export beat
            </Button>
            {onBack && (
              <Button variant="secondary" onClick={onBack}>
                Back to the scores
              </Button>
            )}
          </div>
        </div>
      </div>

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

      <nav aria-label="What next" className="flex flex-wrap justify-center gap-4 text-sm">
        <Link to="/#start" className="text-ink-muted underline underline-offset-4 hover:text-ink">
          Start a new room
        </Link>
        <Link to="/" className="text-ink-muted underline underline-offset-4 hover:text-ink">
          Home
        </Link>
      </nav>
    </section>
  );
}
