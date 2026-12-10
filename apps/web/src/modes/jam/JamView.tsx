import { useCallback, useReducer, useState } from "react";
import { Link } from "react-router";
import { Grid } from "../../components/grid";
import { ShareDialog } from "../../components/room/ShareDialog";
import { TrackControlsPanel, type TrackPatch } from "../../components/tracks";
import { TransportBar } from "../../components/transport";
import { Avatar } from "../../components/ui/Avatar";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { createLocalJam, localJamReducer } from "./localJam";
import { useVisualPlayhead } from "./useVisualPlayhead";

export interface JamViewProps {
  roomCode: string;
  /** The local user from the join screen; join-room (#23/#24) makes it server-backed. */
  me: { id: string; nickname: string; color: string };
  /** Spectators: watch and listen, no edits (guide §6.4). */
  readOnly?: boolean;
}

/**
 * Jam studio layout (#17): transport, shared grid and mixer. Runs on local state for
 * now; the room store (#12) and audio engine (#13) replace `localJamReducer` and the
 * visual playhead without changing the layout.
 */
export function JamView({ roomCode, me, readOnly = false }: JamViewProps) {
  const [state, dispatch] = useReducer(localJamReducer, undefined, createLocalJam);
  const [shareOpen, setShareOpen] = useState(false);
  const playheadStep = useVisualPlayhead(state.transport === "playing", state.bpm);

  const colorFor = useCallback(
    (userId: string) => (userId === me.id ? me.color : "var(--color-ink-subtle)"),
    [me.id, me.color],
  );
  const onToggle = useCallback(
    (trackId: string, step: number) =>
      dispatch({ type: "toggleStep", trackId, step, userId: me.id }),
    [me.id],
  );
  const onTrackChange = useCallback(
    (trackId: string, patch: TrackPatch) => dispatch({ type: "setTrack", trackId, patch }),
    [],
  );
  const onPlay = useCallback(() => dispatch({ type: "play" }), []);
  const onStop = useCallback(() => dispatch({ type: "stop" }), []);
  const onBpmChange = useCallback((bpm: number) => dispatch({ type: "setBpm", bpm }), []);

  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col gap-4 p-4 md:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link to="/" className="rounded font-display text-xl font-bold">
            Beatroom
          </Link>
          <Badge tone="accent">Jam</Badge>
          <span className="font-mono text-sm text-ink-muted">{roomCode}</span>
          {readOnly && <Badge>Spectator</Badge>}
        </div>
        <div className="flex items-center gap-3">
          <div aria-label="People in the room" role="group" className="flex items-center gap-2">
            <Avatar nickname={me.nickname} color={me.color} size="sm" status="online" />
          </div>
          <Button variant="secondary" size="sm" onClick={() => setShareOpen(true)}>
            Share
          </Button>
        </div>
      </header>
      <ShareDialog open={shareOpen} onClose={() => setShareOpen(false)} roomCode={roomCode} />

      <TransportBar
        status={state.transport}
        bpm={state.bpm}
        onPlay={onPlay}
        onStop={onStop}
        onBpmChange={onBpmChange}
        readOnly={readOnly}
      />

      <main className="flex flex-col gap-4">
        <section
          aria-labelledby="jam-grid-title"
          className="flex flex-col gap-3 rounded-panel bg-surface-900 p-4 shadow-panel"
        >
          <h2 id="jam-grid-title" className="text-sm font-semibold text-ink-muted">
            Pattern
          </h2>
          <Grid
            label="Shared grid"
            tracks={state.tracks}
            colorFor={colorFor}
            playheadStep={playheadStep}
            onToggle={onToggle}
            readOnly={readOnly}
          />
        </section>

        <section
          aria-labelledby="jam-mixer-title"
          className="flex flex-col gap-3 rounded-panel bg-surface-900 p-4 shadow-panel"
        >
          <h2 id="jam-mixer-title" className="text-sm font-semibold text-ink-muted">
            Mixer
          </h2>
          <TrackControlsPanel tracks={state.tracks} onChange={onTrackChange} readOnly={readOnly} />
        </section>
      </main>
    </div>
  );
}
