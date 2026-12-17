import type { Note } from "@beatroom/shared";
import { useEffect, useId, useState } from "react";
import { LiveCursors, type CursorChannel } from "../../components/cursors";
import {
  BUILD_DOCK_TOOLS,
  DOCK_POSITION_CLASS,
  ShortcutsPanel,
  StudioDock,
  StudioToolPanel,
  toggleTool,
  type DockToolId,
} from "../../components/dock";
import { Grid, type GridTrack } from "../../components/grid";
import { PianoRoll, pitchUnder } from "../../components/keys";
import { Button } from "../../components/ui/Button";
import { Countdown } from "../../components/ui/Countdown";
import { cx } from "../../components/ui/cx";
import { constraintChecklist } from "./buildReveal";
import { describeConstraint, sideName, type MatchMode, type Side, type Theme } from "./lobbyRules";
import { SideTag } from "./sideIdentity";

/** True from `endsAt` on (server ms), re-rendering once when that moment passes. */
export function useTimeUp(endsAt: number, now: () => number): boolean {
  const [up, setUp] = useState(() => now() >= endsAt);
  useEffect(() => {
    const left = endsAt - now();
    setUp(left <= 0);
    if (left <= 0) return;
    const timer = setTimeout(() => setUp(true), left);
    return () => clearTimeout(timer);
  }, [endsAt, now]);
  return up;
}

export interface BuildPhaseProps {
  /** Duel sides or Team Battle teams (#56); only changes names. */
  mode?: MatchMode;
  theme: Theme;
  /** Server ms when the build ends and grids lock (plan §6.4: 3 min). */
  endsAt: number;
  now: () => number;
  /** The viewer's side; spectators have none and never see a grid before the reveal. */
  side?: Side;
  /** The viewer's own side grid. */
  tracks?: readonly GridTrack[];
  colorFor?: (userId: string) => string;
  onToggle?: (trackId: string, step: number) => void;
  /** The viewer's own side keys notes (plan §2.4); the Keys section shows only with these. */
  notes?: readonly Note[];
  keysMuted?: boolean;
  onToggleNote?: (step: number, pitch: number) => void;
  onPreviewNote?: (pitch: number) => void;
  /** Teammates sharing this grid in Team Battle (plan §2.2). */
  teammates?: readonly string[];
  /** Team Battle: teammates' live cursors on the side channel (#34). */
  cursorChannel?: CursorChannel | null;
  me?: { id: string; nickname: string; color: string };
  /**
   * Hear your side's beat (plan §2.2): play/stop go to the server, which starts the
   * transport for your side only. `playing` and `step` come back from the room and engine.
   */
  transport?: { playing: boolean; step: number | null; onPlay: () => void; onStop: () => void };
}

/** The theme's constraints: a live checklist against your grid, or plain text for spectators. */
function ConstraintList({ theme, tracks }: { theme: Theme; tracks?: readonly GridTrack[] }) {
  const checklist = tracks ? constraintChecklist(theme, tracks) : null;
  if (theme.constraints.length === 0) {
    return <p className="text-sm text-ink-subtle">None this round.</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {checklist
        ? checklist.map((item) => (
            <li key={item.label} className="flex items-center gap-2 text-sm">
              <span
                aria-hidden="true"
                className={cx(
                  "grid size-5 place-items-center rounded-full text-xs",
                  item.met ? "bg-success/20 text-success" : "bg-surface-700 text-ink-subtle",
                )}
              >
                {item.met ? "✓" : "•"}
              </span>
              <span className={item.met ? "text-ink" : "text-ink-muted"}>{item.label}</span>
              <span className="sr-only">{item.met ? "(met)" : "(not met yet)"}</span>
            </li>
          ))
        : theme.constraints.map((c, i) => (
            <li key={i} className="text-sm text-ink-muted">
              {describeConstraint(c)}
            </li>
          ))}
    </ul>
  );
}

/**
 * Build phase (#43, plan §2.2 phase 3): the theme and countdown, then your side's private
 * grid full width with a dock of tools (Constraints, Keys, Shortcuts) under it, like the
 * Jam studio. Spectators see no grid and get the constraints next to a waiting card.
 * Locks at time up.
 */
export function BuildPhase({
  theme,
  endsAt,
  now,
  side,
  tracks,
  colorFor,
  onToggle,
  notes,
  keysMuted = false,
  onToggleNote,
  onPreviewNote,
  mode = "duel",
  teammates = [],
  cursorChannel = null,
  me,
  transport,
}: BuildPhaseProps) {
  const locked = useTimeUp(endsAt, now);
  const playheadStep = transport?.playing ? transport.step : null;
  const [tool, setTool] = useState<DockToolId | null>("constraints");
  const toolPanelId = useId();
  const builder =
    side && tracks && colorFor && onToggle ? { side, tracks, colorFor, onToggle } : null;
  const hasKeys = !!(notes && onToggleNote);
  const tools = hasKeys ? BUILD_DOCK_TOOLS : BUILD_DOCK_TOOLS.filter((t) => t.id !== "keys");

  const theTheme = (
    <section
      aria-label="Theme"
      className="flex flex-wrap items-center justify-between gap-4 rounded-panel bg-surface-900 p-4 shadow-panel"
    >
      <div>
        <p className="text-xs font-medium tracking-widest text-ink-subtle uppercase">Theme</p>
        <h2 className="font-display text-2xl font-bold text-accent-strong">{theme.title}</h2>
        <p className="font-mono text-sm text-ink-muted">{theme.bpm} BPM</p>
      </div>
      <Countdown endsAt={endsAt} now={now} label="Build" urgentBelowMs={30_000} />
    </section>
  );

  const timeUp = locked && (
    <p
      role="status"
      className="rounded-panel bg-warning/15 px-4 py-3 text-center font-medium text-warning"
    >
      Time’s up. Grids are locked; the reveal is next.
    </p>
  );

  if (!builder) {
    return (
      <div className="flex flex-col gap-4">
        {theTheme}
        {timeUp}
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_16rem]">
          <section className="flex flex-col items-center justify-center gap-2 rounded-panel bg-surface-900 p-8 text-center shadow-panel">
            <h2 className="font-display text-xl font-semibold">Both sides are building</h2>
            <p className="text-ink-muted">The grids stay secret until the reveal.</p>
          </section>
          <section
            aria-labelledby="constraints-title"
            className="order-first flex flex-col gap-3 rounded-panel bg-surface-900 p-4 shadow-panel xl:order-none"
          >
            <h2 id="constraints-title" className="text-sm font-semibold text-ink-muted">
              Constraints
            </h2>
            <ConstraintList theme={theme} />
          </section>
        </div>
      </div>
    );
  }

  const label = sideName(mode, builder.side);
  const grid = (
    <Grid
      label={`${label} grid`}
      tracks={builder.tracks}
      colorFor={builder.colorFor}
      playheadStep={playheadStep}
      onToggle={builder.onToggle}
      readOnly={locked}
    />
  );
  const roll = notes && onToggleNote && (
    <PianoRoll
      label={`${label} keys`}
      notes={notes}
      colorFor={builder.colorFor}
      playheadStep={playheadStep}
      onToggle={onToggleNote}
      onPreview={onPreviewNote}
      readOnly={locked}
      muted={keysMuted}
    />
  );

  return (
    <div className="flex flex-col gap-4">
      {theTheme}
      {timeUp}
      <section
        aria-labelledby="build-grid-title"
        className="flex min-w-0 flex-col gap-3 rounded-panel bg-surface-900 p-4 shadow-panel"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="build-grid-title" className="text-sm font-semibold text-ink-muted">
            <SideTag mode={mode} side={builder.side} /> · only your{" "}
            {mode === "team" ? "team" : "side"} can see and hear this
          </h2>
          {transport && (
            <Button
              size="sm"
              variant={transport.playing ? "secondary" : "primary"}
              aria-pressed={transport.playing}
              onClick={transport.playing ? transport.onStop : transport.onPlay}
            >
              {transport.playing ? "Stop" : "Play my beat"}
            </Button>
          )}
        </div>
        {teammates.length > 0 && (
          <p className="text-sm text-ink-muted">Sharing this grid with {teammates.join(" & ")}</p>
        )}
        {me ? (
          <LiveCursors channel={cursorChannel} me={me} readOnly={locked}>
            {grid}
          </LiveCursors>
        ) : (
          grid
        )}
      </section>

      {tool && (
        <StudioToolPanel id={toolPanelId} tool={tool}>
          {tool === "constraints" && <ConstraintList theme={theme} tracks={builder.tracks} />}
          {tool === "keys" &&
            roll &&
            (me ? (
              <LiveCursors
                channel={cursorChannel}
                me={me}
                readOnly={locked}
                area="keys"
                pitchAt={pitchUnder}
              >
                {roll}
              </LiveCursors>
            ) : (
              roll
            ))}
          {tool === "shortcuts" && <ShortcutsPanel />}
        </StudioToolPanel>
      )}

      <StudioDock
        tools={tools}
        active={tool}
        onSelect={(clicked) => setTool((open) => toggleTool(open, clicked))}
        panelId={toolPanelId}
        className={DOCK_POSITION_CLASS}
      />
    </div>
  );
}
