import { useCallback, useId, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { getAudioEngine } from "../../audio";
import { LiveCursors, useCursorChannel } from "../../components/cursors";
import { Grid } from "../../components/grid";
import {
  DEFAULT_DOCK_TOOL,
  DOCK_TOOLS,
  ShortcutsPanel,
  StudioDock,
  toggleTool,
  type DockToolId,
} from "../../components/dock";
import { PianoRoll, pitchUnder } from "../../components/keys";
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
  selectFinished,
  selectKeys,
  selectTracks,
  selectTransport,
  selectUsers,
} from "../../store/selectors";
import { Visualizer, createFakeSpectrum } from "../../visualizer";
import { downloadText } from "../chaos/exportBeat";
import { FinishWorkDialog } from "../outcome/FinishWorkDialog";
import { Outcome } from "../outcome/Outcome";
import { defaultRecordName, recordFileName, recordToJson } from "../outcome/outcomeRules";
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
  const finished = useRoomStore(selectFinished);
  const [shareOpen, setShareOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [tool, setTool] = useState<DockToolId | null>(DEFAULT_DOCK_TOOL);
  const toolPanelId = useId();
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
    // Room for the dock: along the bottom on phones, on the left edge from md.
    <div className="mx-auto flex min-h-dvh max-w-screen-2xl flex-col gap-4 p-4 pb-28 md:p-6 md:pl-28">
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
          {!readOnly && !finished && (
            <Button size="sm" onClick={() => setFinishOpen(true)}>
              Finish work
            </Button>
          )}
        </div>
      </header>
      <ShareDialog open={shareOpen} onClose={() => setShareOpen(false)} roomCode={roomCode} />
      <FinishWorkDialog
        open={finishOpen && !finished}
        suggestion={defaultRecordName(MODE_INFO.jam.name, new Date(serverNow()))}
        onClose={() => setFinishOpen(false)}
        onFinish={(name) => {
          // Not optimistic: the outcome screen opens when work-finished arrives (plan §2.6).
          roomStore.getState().finishWork(name);
          setFinishOpen(false);
        }}
      />

      {finished ? (
        <Outcome
          modeName={MODE_INFO.jam.name}
          record={{ name: finished.name, bpm, tracks, notes: keys?.notes ?? NO_NOTES }}
          people={people}
          colorFor={colorFor}
          playheadStep={playheadStep}
          playing={status !== "stopped"}
          canControl={!readOnly}
          onPlay={onPlay}
          onStop={onStop}
          onExport={() => {
            const record = { name: finished.name, bpm, tracks, notes: keys?.notes ?? NO_NOTES };
            downloadText(recordFileName(record.name), recordToJson(record));
          }}
        />
      ) : (
        <>
          <TransportBar
            status={status}
            bpm={bpm}
            onPlay={onPlay}
            onStop={onStop}
            onBpmChange={onBpmChange}
            readOnly={readOnly}
          />

          <main className="flex min-w-0 flex-col gap-4">
            <section
              aria-labelledby="jam-grid-title"
              className="flex flex-col gap-3 rounded-panel bg-surface-900 p-4 shadow-panel"
            >
              <h2 id="jam-grid-title" className="text-sm font-semibold text-ink-muted">
                Pattern <span className="font-normal text-ink-subtle">· 2 bars</span>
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

            {tool && (
              <section
                id={toolPanelId}
                aria-labelledby={`${toolPanelId}-title`}
                className="flex min-w-0 flex-col gap-3 rounded-panel bg-surface-900 p-4 shadow-panel"
              >
                <h2 id={`${toolPanelId}-title`} className="text-sm font-semibold text-ink-muted">
                  {DOCK_TOOLS.find((t) => t.id === tool)?.label}
                </h2>
                {
                  {
                    keys: (
                      <LiveCursors
                        channel={cursorChannel}
                        me={me}
                        readOnly={readOnly}
                        area="keys"
                        pitchAt={pitchUnder}
                      >
                        <PianoRoll
                          label="Keys"
                          notes={keys?.notes ?? NO_NOTES}
                          colorFor={colorFor}
                          playheadStep={playheadStep}
                          onToggle={onToggleNote}
                          onPreview={onPreviewNote}
                          readOnly={readOnly}
                          muted={keys?.muted ?? false}
                        />
                      </LiveCursors>
                    ),
                    mixer: (
                      <TrackControlsPanel
                        tracks={mixTracks}
                        onChange={onTrackChange}
                        readOnly={readOnly}
                        parts="mix"
                      />
                    ),
                    effects: (
                      <TrackControlsPanel
                        tracks={mixTracks}
                        onChange={onTrackChange}
                        readOnly={readOnly}
                        parts="fx"
                      />
                    ),
                    visualizer: (
                      <Visualizer
                        source={jamSpectrum}
                        active={status === "playing"}
                        className="h-32 rounded-control bg-surface-950"
                      />
                    ),
                    shortcuts: <ShortcutsPanel />,
                  }[tool] satisfies ReactNode
                }
              </section>
            )}
          </main>

          <StudioDock
            active={tool}
            onSelect={(clicked) => setTool((open) => toggleTool(open, clicked))}
            panelId={toolPanelId}
            className="fixed inset-x-0 bottom-3 z-30 mx-auto w-max md:inset-x-auto md:top-1/2 md:bottom-auto md:left-4 md:-translate-y-1/2"
          />
        </>
      )}
    </div>
  );
}
