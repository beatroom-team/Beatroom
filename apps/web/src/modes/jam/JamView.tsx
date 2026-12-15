import { useCallback, useMemo, useState } from "react";
import { Link } from "react-router";
import { getAudioEngine } from "../../audio";
import { LiveCursors, useCursorChannel } from "../../components/cursors";
import { Grid } from "../../components/grid";
import { KeysSection } from "../../components/keys";
import {
  ConnectionBanner,
  PresenceBar,
  type ConnectionStatus,
  type PresenceUser,
} from "../../components/presence";
import { ShareDialog } from "../../components/room/ShareDialog";
import { MODE_INFO } from "../../components/room/ModePicker";
import { TrackControlsPanel, type TrackPatch } from "../../components/tracks";
import { TransportBar } from "../../components/transport";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { serverNow } from "../../store/clockStore";
import { roomStore, useRoomStore } from "../../store/roomStore";
import { transportStatus } from "../../store/roomState";
import {
  selectBpm,
  selectKeys,
  selectTracks,
  selectTransport,
  selectUsers,
} from "../../store/selectors";
import { Visualizer, createFakeSpectrum } from "../../visualizer";
import { useEngineStep } from "./useEngineStep";

export interface JamViewProps {
  roomCode: string;
  /** The local user; `id` is the server's selfId from room-state (#24). */
  me: PresenceUser;
  connection?: ConnectionStatus;
  /** Spectators: watch and listen, no edits (guide §6.4). */
  readOnly?: boolean;
}

const selectMainTracks = selectTracks("main");
const selectMainKeys = selectKeys("main");
const NO_NOTES = [] as const;

/** Read straight from the store each frame, never through React state. TODO(#54): engine analyser. */
const jamSpectrum = createFakeSpectrum({
  transport: () => {
    const { bpm, transport } = roomStore.getState();
    return { bpm, startAt: transport.startAt };
  },
  now: () => serverNow(),
});

/**
 * Jam studio (#17): transport, shared grid and mixer, reading the room store (#12) and
 * calling its actions. The playhead follows the audio engine's step signal (#13).
 */
export function JamView({
  roomCode,
  me,
  connection = "connected",
  readOnly = false,
}: JamViewProps) {
  const tracks = useRoomStore(selectMainTracks);
  const keys = useRoomStore(selectMainKeys);
  const bpm = useRoomStore(selectBpm);
  const transport = useRoomStore(selectTransport);
  const people = useRoomStore(selectUsers);
  const [shareOpen, setShareOpen] = useState(false);
  // startAt is server time: compare with the synced clock, not this device's (plan §8).
  const status = transportStatus(transport, serverNow());
  const playheadStep = useEngineStep();
  const cursorChannel = useCursorChannel(`room:${roomCode}`);

  // Each step is colored by its author; people who left fall back to a neutral color.
  const colorFor = useCallback(
    (userId: string) => people.find((u) => u.id === userId)?.color ?? "var(--color-ink-subtle)",
    [people],
  );
  const onToggle = useCallback(
    (trackId: string, step: number) =>
      roomStore.getState().toggleStep("main", trackId, step, me.id),
    [me.id],
  );
  const onToggleNote = useCallback(
    (step: number, pitch: number) => roomStore.getState().toggleNote("main", step, pitch, me.id),
    [me.id],
  );
  const onPreviewNote = useCallback((pitch: number) => getAudioEngine().previewNote(pitch), []);
  // The keys strip sits under the drum strips in the mixer (plan §2.4).
  const mixTracks = useMemo(() => (keys ? [...tracks, keys] : tracks), [tracks, keys]);
  const onTrackChange = useCallback(
    (trackId: string, patch: TrackPatch) => roomStore.getState().setTrack("main", trackId, patch),
    [],
  );
  const { play: onPlay, stop: onStop, setBpm: onBpmChange } = roomStore.getState();

  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl flex-col gap-4 p-4 md:p-6">
      <ConnectionBanner status={connection} />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="sr-only">{`${MODE_INFO.jam.name} room ${roomCode}`}</h1>
        <div className="flex flex-wrap items-center gap-3">
          <Link to="/" className="rounded font-display text-xl font-bold">
            Beatroom
          </Link>
          <Badge tone="accent">{MODE_INFO.jam.name}</Badge>
          <span className="font-mono text-sm text-ink-muted">{roomCode}</span>
          {readOnly && <Badge>Spectator</Badge>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <PresenceBar users={people} meId={me.id} />
          <Button variant="secondary" size="sm" onClick={() => setShareOpen(true)}>
            Share
          </Button>
        </div>
      </header>
      <ShareDialog open={shareOpen} onClose={() => setShareOpen(false)} roomCode={roomCode} />

      <TransportBar
        status={status}
        bpm={bpm}
        onPlay={onPlay}
        onStop={onStop}
        onBpmChange={onBpmChange}
        readOnly={readOnly}
      />

      <Visualizer
        source={jamSpectrum}
        active={status === "playing"}
        className="rounded-panel bg-surface-900 px-4 py-2 shadow-panel"
      />

      <main className="flex flex-col gap-4">
        <section
          aria-labelledby="jam-grid-title"
          className="flex flex-col gap-3 rounded-panel bg-surface-900 p-4 shadow-panel"
        >
          <h2 id="jam-grid-title" className="text-sm font-semibold text-ink-muted">
            Pattern
          </h2>
          <LiveCursors channel={cursorChannel} me={me} readOnly={readOnly}>
            <Grid
              label="Shared grid"
              tracks={tracks}
              colorFor={colorFor}
              playheadStep={playheadStep}
              onToggle={onToggle}
              readOnly={readOnly}
            />
          </LiveCursors>
        </section>

        <KeysSection
          label="Keys"
          notes={keys?.notes ?? NO_NOTES}
          colorFor={colorFor}
          playheadStep={playheadStep}
          onToggle={onToggleNote}
          onPreview={onPreviewNote}
          readOnly={readOnly}
          muted={keys?.muted ?? false}
          cursors={{ channel: cursorChannel, me, readOnly }}
        />

        <section
          aria-labelledby="jam-mixer-title"
          className="flex flex-col gap-3 rounded-panel bg-surface-900 p-4 shadow-panel"
        >
          <h2 id="jam-mixer-title" className="text-sm font-semibold text-ink-muted">
            Mixer
          </h2>
          <TrackControlsPanel tracks={mixTracks} onChange={onTrackChange} readOnly={readOnly} />
        </section>
      </main>
    </div>
  );
}
