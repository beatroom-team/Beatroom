import { useCallback, useReducer } from "react";
import { Link } from "react-router";
import { Grid } from "../../components/grid";
import { TrackControlsPanel, type TrackPatch } from "../../components/tracks";
import { TransportBar } from "../../components/transport";
import { Avatar } from "../../components/ui/Avatar";
import { Badge } from "../../components/ui/Badge";
import { createLocalJam, localJamReducer } from "./localJam";
import { useVisualPlayhead } from "./useVisualPlayhead";

export interface JamViewProps {
  roomCode: string;
  /** The local user; until join-room (#23/#24) this is a local placeholder. */
  me: { id: string; nickname: string; color: string };
}

/**
 * Jam studio layout (#17): transport, shared grid and mixer. Runs on local state for
 * now; the room store (#12) and audio engine (#13) replace `localJamReducer` and the
 * visual playhead without changing the layout.
 */
export function JamView({ roomCode, me }: JamViewProps) {
  const [state, dispatch] = useReducer(localJamReducer, undefined, createLocalJam);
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
        </div>
        <div aria-label="People in the room" role="group" className="flex items-center gap-2">
          <Avatar nickname={me.nickname} color={me.color} size="sm" status="online" />
        </div>
      </header>

      <TransportBar
        status={state.transport}
        bpm={state.bpm}
        onPlay={onPlay}
        onStop={onStop}
        onBpmChange={onBpmChange}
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
          />
        </section>

        <section
          aria-labelledby="jam-mixer-title"
          className="flex flex-col gap-3 rounded-panel bg-surface-900 p-4 shadow-panel"
        >
          <h2 id="jam-mixer-title" className="text-sm font-semibold text-ink-muted">
            Mixer
          </h2>
          <TrackControlsPanel tracks={state.tracks} onChange={onTrackChange} />
        </section>
      </main>
    </div>
  );
}
