import { STEPS, type Note } from "@beatroom/shared";
import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { Grid, type GridTrack } from "../../components/grid";
import { PianoRoll } from "../../components/keys";
import { cx } from "../../components/ui/cx";
import { revealMoment, revealSlots, type RevealMoment } from "./buildReveal";
import { SIDES, SIDE_COLOR, sideName, type MatchMode, type Side } from "./lobbyRules";
import { SideTag } from "./sideIdentity";

export interface RevealSideInfo {
  tracks: readonly GridTrack[];
  /** The side's keys notes (plan §2.4); the roll shows only when there are some. */
  notes?: readonly Note[];
  /** Nicknames on that side. */
  players: readonly string[];
}

export interface RevealProps {
  /** Duel sides or Team Battle teams (#56); only changes names. */
  mode?: MatchMode;
  sides: Record<Side, RevealSideInfo>;
  bpm: number;
  /** Server ms when side A's first loop starts (reveal-play, plan §10.3). */
  startAt: number;
  loops?: number;
  now: () => number;
  colorFor: (userId: string) => string;
  /** Called once after the last loop. */
  onDone?: () => void;
}

const noop = () => {};
const sameMoment = (a: RevealMoment, b: RevealMoment) =>
  a.state === b.state &&
  (a.state !== "playing" ||
    (b.state === "playing" && a.side === b.side && a.loop === b.loop && a.step === b.step)) &&
  (a.state !== "waiting" ||
    (b.state === "waiting" && Math.ceil(a.startsIn / 1000) === Math.ceil(b.startsIn / 1000)));

/**
 * Reveal (#43, plan §2.2 phase 4): each side's loop plays for everyone, 2 loops each.
 * Every screen derives the moment from the shared startAt in server time, so players and
 * spectators see the same side, loop and step. The audio plays separately: the engine
 * follows the match store's reveal-play payloads (#41, `AudioEngine.playReveal`, #40).
 */
export function Reveal({
  sides,
  bpm,
  startAt,
  loops = 2,
  now,
  colorFor,
  onDone,
  mode = "duel",
}: RevealProps) {
  const slots = useMemo(() => revealSlots(startAt, bpm, loops), [startAt, bpm, loops]);
  const [moment, setMoment] = useState(() => revealMoment(slots, bpm, loops, now()));

  useEffect(() => {
    let frame = requestAnimationFrame(function tick() {
      const next = revealMoment(slots, bpm, loops, now());
      // Only re-render when the side, loop, step or waiting second changes.
      setMoment((prev) => (sameMoment(prev, next) ? prev : next));
      if (next.state !== "done") frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [slots, bpm, loops, now]);

  const done = moment.state === "done";
  useEffect(() => {
    if (done) (onDone ?? noop)();
  }, [done, onDone]);

  const playing = moment.state === "playing" ? moment : null;
  const playedSides = new Set<Side>(
    done ? SIDES : playing ? SIDES.slice(0, SIDES.indexOf(playing.side) + 1) : [],
  );
  const playingSide = playing?.side;
  const reduceMotion = useReducedMotion() ?? false;
  const panels = useRef<Partial<Record<Side, HTMLElement | null>>>({});

  // The grids are stacked: on a phone, or with keys, side B starts below the fold. Bring
  // the side that starts playing into view unless its top half already is (#61).
  useEffect(() => {
    const panel = playingSide && panels.current[playingSide];
    if (!panel) return;
    const { top, bottom } = panel.getBoundingClientRect();
    if (top >= 0 && (top + bottom) / 2 <= window.innerHeight) return;
    panel.scrollIntoView({ block: "start", behavior: reduceMotion ? "auto" : "smooth" });
  }, [playingSide, reduceMotion]);

  // Said once per change; the visible heading counts down every second.
  const announcement = playing
    ? `${sideName(mode, playing.side)} is playing`
    : moment.state === "waiting"
      ? `${sideName(mode, moment.next)} plays next`
      : "Both beats played";
  const totalSteps = loops * STEPS;
  const stepsIn = playing ? (playing.loop - 1) * STEPS + playing.step + 1 : 0;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col items-center gap-2 text-center">
        <p className="text-xs font-medium tracking-widest text-ink-subtle uppercase">Reveal</p>
        <p role="status" className="sr-only">
          {announcement}
        </p>
        <h2 className="font-display text-3xl font-bold">
          {moment.state === "waiting" &&
            `${sideName(mode, moment.next)} plays in ${Math.ceil(moment.startsIn / 1000)}…`}
          {playing && `${sideName(mode, playing.side)} is playing`}
          {done && "Both beats played"}
        </h2>
        {playing && (
          <div className="flex w-full max-w-sm flex-col gap-1">
            <p className="text-sm text-ink-muted">
              Loop {playing.loop} of {loops}
            </p>
            <div
              role="progressbar"
              aria-label={`${sideName(mode, playing.side)} progress`}
              aria-valuemin={0}
              aria-valuemax={totalSteps}
              aria-valuenow={stepsIn}
              className="h-1.5 overflow-hidden rounded-full bg-surface-700"
            >
              <div
                className="h-full"
                style={{
                  width: `${(stepsIn / totalSteps) * 100}%`,
                  background: SIDE_COLOR[playing.side],
                }}
              />
            </div>
          </div>
        )}
      </header>

      <div className="flex flex-col gap-4">
        {SIDES.map((side) => {
          const active = playing?.side === side;
          const shown = playedSides.has(side);
          const beat = active ? Math.floor(((playing.loop - 1) * STEPS + playing.step) / 4) : -1;
          return (
            <section
              key={side}
              ref={(element) => {
                panels.current[side] = element;
              }}
              aria-label={sideName(mode, side)}
              aria-current={active ? "true" : undefined}
              className={cx(
                "relative flex min-w-0 scroll-mt-4 flex-col gap-3 overflow-x-auto rounded-panel bg-surface-900 p-4 shadow-panel transition-opacity duration-300",
                active ? "ring-2 ring-accent" : "opacity-80",
              )}
            >
              {/* The beat flash is off with reduced motion; the ring still marks the side. */}
              {active && !reduceMotion && (
                <motion.span
                  key={beat}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-panel ring-4 ring-accent/60 ring-inset"
                  initial={{ opacity: 1 }}
                  animate={{ opacity: 0 }}
                  transition={{ duration: 0.25, ease: "easeOut" }}
                />
              )}
              <h3 className="flex items-baseline justify-between gap-2">
                <SideTag mode={mode} side={side} className="font-display text-lg font-semibold" />
                <span className="truncate text-sm text-ink-muted">
                  {sides[side].players.join(" & ")}
                </span>
              </h3>
              {shown ? (
                <>
                  <Grid
                    label={`${sideName(mode, side)} beat`}
                    tracks={sides[side].tracks}
                    colorFor={colorFor}
                    playheadStep={active ? playing.step : null}
                    onToggle={noop}
                    readOnly
                    followPlayhead
                  />
                  {(sides[side].notes?.length ?? 0) > 0 && (
                    <PianoRoll
                      label={`${sideName(mode, side)} keys`}
                      notes={sides[side].notes ?? []}
                      colorFor={colorFor}
                      playheadStep={active ? playing.step : null}
                      onToggle={noop}
                      readOnly
                      followPlayhead
                    />
                  )}
                </>
              ) : (
                <p className="py-10 text-center text-ink-subtle">Up next</p>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
