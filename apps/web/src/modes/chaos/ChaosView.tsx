import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { getAudioEngine } from "../../audio";
import { LiveCursors, useCursorChannel } from "../../components/cursors";
import { Grid, type GridTrack } from "../../components/grid";
import {
  CHAOS_DOCK_TOOLS,
  DOCK_PAGE_CLASS,
  DOCK_POSITION_CLASS,
  ShortcutsPanel,
  StudioDock,
  StudioToolPanel,
  toggleTool,
  type DockToolId,
} from "../../components/dock";
import { PianoRoll, pitchUnder } from "../../components/keys";
import { ConnectionBanner, PresenceBar, type PresenceUser } from "../../components/presence";
import { ShareDialog } from "../../components/room/ShareDialog";
import { MODE_INFO } from "../../components/room/ModePicker";
import { TrackControlsPanel, type TrackPatch } from "../../components/tracks";
import { TransportBar } from "../../components/transport";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Countdown } from "../../components/ui/Countdown";
import { cx } from "../../components/ui/cx";
import { chaosStore, useChaosStore } from "../../store/chaosStore";
import { roomStore, useRoomStore } from "../../store/roomStore";
import { serverNow } from "../../store/clockStore";
import { transportStatus } from "../../store/roomState";
import {
  selectBpm,
  selectConnection,
  selectFinished,
  selectKeys,
  selectTracks,
  selectTransport,
  selectUsers,
} from "../../store/selectors";
import { useVisualPlayhead } from "../jam/useVisualPlayhead";
import { canEditTrack, formatClock, isFrozen, ownerOf, type ChaosState } from "./chaosRules";
import { EventBanner } from "./EventBanner";
import { beatFileName, beatToJson, downloadText } from "./exportBeat";
import { FinishWorkDialog } from "../outcome/FinishWorkDialog";
import { Outcome } from "../outcome/Outcome";
import { exportRoomWav } from "../outcome/exportRoomWav";
import { defaultRecordName } from "../outcome/outcomeRules";

export interface ChaosViewProps {
  roomCode: string;
  me: PresenceUser;
  /** Server time in ms; defaults to the synced clock (#30). */
  now?: () => number;
}

const selectMainTracks = selectTracks("main");
const selectMainKeys = selectKeys("main");
const KEYS = "keys";
const trackName = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);

/** Re-renders every second, for freezes running out. A UI clock, not musical timing. */
function useSecondTick(now: () => number): number {
  const [time, setTime] = useState(now);
  useEffect(() => {
    const timer = setInterval(() => setTime(now()), 1000);
    return () => clearInterval(timer);
  }, [now]);
  return time;
}

const serverClock = () => serverNow();

/**
 * Chaos (#59, plan §2.3): four players on one grid, each owning 1–2 tracks shown in their
 * color, while server events shake things up. Reads the room store for the grid and the
 * chaos store for ownership, freezes, events and the round.
 */
export function ChaosView({ roomCode, me, now = serverClock }: ChaosViewProps) {
  const chaos = useChaosStore((s) => s.chaos);
  const tracks = useRoomStore(selectMainTracks);
  const keys = useRoomStore(selectMainKeys);
  const bpm = useRoomStore(selectBpm);
  const transport = useRoomStore(selectTransport);
  const people = useRoomStore(selectUsers);
  const connection = useRoomStore(selectConnection);
  const readOnly = me.role === "spectator";
  const [shareOpen, setShareOpen] = useState(false);
  // Owners opens first: in Chaos, who may edit what is the round's first question.
  const [tool, setTool] = useState<DockToolId | null>("owners");
  const toolPanelId = useId();
  const time = useSecondTick(now);
  const status = transportStatus(transport, now());
  const playheadStep = useVisualPlayhead(status === "playing", bpm);
  const cursorChannel = useCursorChannel(`room:${roomCode}`);

  const person = useCallback((id: string | null) => people.find((u) => u.id === id), [people]);
  const colorFor = useCallback(
    (userId: string) => person(userId)?.color ?? "var(--color-ink-subtle)",
    [person],
  );

  const decorated = useMemo<GridTrack[]>(
    () =>
      tracks.map((t) => {
        if (!chaos) return { ...t, locked: true };
        const owner = person(ownerOf(chaos.ownership, t.id));
        const frozen = isFrozen(chaos, t.id, time);
        const whose = owner?.id === me.id ? "yours" : owner ? `${owner.nickname}'s` : undefined;
        return {
          ...t,
          accent: owner?.color,
          locked: readOnly || !canEditTrack(chaos, me.id, t.id, time),
          status: [whose, frozen && "frozen"].filter(Boolean).join(", ") || undefined,
        };
      }),
    [tracks, chaos, person, me.id, readOnly, time],
  );
  // The keys track has an owner like any drum track (plan §2.3, §2.4).
  const keysOwner = chaos ? person(ownerOf(chaos.ownership, KEYS)) : undefined;
  const keysFrozen = chaos ? isFrozen(chaos, KEYS, time) : false;
  const keysLocked = readOnly || !chaos || !canEditTrack(chaos, me.id, KEYS, time);
  const keysWhose =
    keysOwner?.id === me.id ? "yours" : keysOwner ? `${keysOwner.nickname}'s` : undefined;
  const keysStatus = [keysWhose, keysFrozen && "frozen"].filter(Boolean).join(", ") || undefined;
  const mine = [...tracks, ...(keys ? [keys] : [])].filter(
    (t) => chaos && ownerOf(chaos.ownership, t.id) === me.id,
  );

  const onToggle = useCallback(
    (trackId: string, step: number) => {
      const state = chaosStore.getState().chaos;
      // The server enforces this too (plan §10.4); here it just avoids a pointless rollback.
      if (state && canEditTrack(state, me.id, trackId, now())) {
        roomStore.getState().toggleStep("main", trackId, step, me.id);
      }
    },
    [me.id, now],
  );
  const onToggleNote = useCallback(
    (step: number, pitch: number) => {
      const state = chaosStore.getState().chaos;
      if (state && canEditTrack(state, me.id, KEYS, now())) {
        roomStore.getState().toggleNote("main", step, pitch, me.id);
      }
    },
    [me.id, now],
  );
  const onPreviewNote = useCallback((pitch: number) => getAudioEngine().previewNote(pitch), []);
  const onTrackChange = useCallback(
    (trackId: string, patch: TrackPatch) => {
      const state = chaosStore.getState().chaos;
      if (state && canEditTrack(state, me.id, trackId, now())) {
        roomStore.getState().setTrack("main", trackId, patch);
      }
    },
    [me.id, now],
  );
  const { play: onPlay, stop: onStop, setBpm: onBpmChange } = roomStore.getState();
  // Named once per visit; players will name it themselves with Finish work (#140).
  const [defaultName] = useState(() => defaultRecordName(MODE_INFO.chaos.name, new Date(now())));
  // Players can name the record once the round is over (#140, plan §2.6).
  const finished = useRoomStore(selectFinished);
  const ended = (chaos?.ended ?? false) || finished !== null;
  const [naming, setNaming] = useState(false);
  const recordName = finished?.name ?? defaultName;

  const noTracks = <p className="text-sm text-ink-subtle">You own no tracks yet.</p>;
  // The open dock tool's content. Mixer and Effects show only the tracks you own.
  const toolPanels: Partial<Record<DockToolId, ReactNode>> = {
    keys: (
      <LiveCursors
        channel={cursorChannel}
        me={me}
        readOnly={readOnly}
        area="keys"
        pitchAt={pitchUnder}
      >
        <PianoRoll
          label={`${MODE_INFO.chaos.name} keys`}
          notes={keys?.notes ?? []}
          colorFor={colorFor}
          playheadStep={playheadStep}
          onToggle={onToggleNote}
          onPreview={onPreviewNote}
          readOnly={keysLocked}
          muted={keys?.muted ?? false}
        />
      </LiveCursors>
    ),
    mixer:
      mine.length > 0 ? (
        <TrackControlsPanel tracks={mine} onChange={onTrackChange} parts="mix" />
      ) : (
        noTracks
      ),
    effects:
      mine.length > 0 ? (
        <TrackControlsPanel tracks={mine} onChange={onTrackChange} parts="fx" />
      ) : (
        noTracks
      ),
    owners: chaos ? (
      <Ownership chaos={chaos} people={people} meId={me.id} time={time} />
    ) : (
      <p className="text-sm text-ink-subtle">Owners are dealt when the round starts.</p>
    ),
    shortcuts: <ShortcutsPanel />,
  };

  return (
    <div
      className={cx(
        "mx-auto flex min-h-dvh flex-col gap-4 p-4 md:p-6",
        ended ? "max-w-6xl" : DOCK_PAGE_CLASS,
      )}
    >
      <ConnectionBanner status={connection} />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="sr-only">{`${MODE_INFO.chaos.name} room ${roomCode}`}</h1>
        <div className="flex flex-wrap items-center gap-3">
          <Link to="/" className="rounded font-display text-xl font-bold">
            Beatroom
          </Link>
          <Badge tone="danger">{MODE_INFO.chaos.name}</Badge>
          <span className="font-mono text-sm text-ink-muted">{roomCode}</span>
          {readOnly && <Badge>Spectator</Badge>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {chaos && !ended && <Countdown endsAt={chaos.roundEndsAt} now={now} label="Round" />}
          <PresenceBar users={people} meId={me.id} />
          <Button variant="secondary" size="sm" onClick={() => setShareOpen(true)}>
            Share
          </Button>
        </div>
      </header>
      <ShareDialog open={shareOpen} onClose={() => setShareOpen(false)} roomCode={roomCode} />
      <FinishWorkDialog
        open={naming && !finished}
        suggestion={defaultName}
        onClose={() => setNaming(false)}
        onFinish={(name) => {
          roomStore.getState().finishWork(name);
          setNaming(false);
        }}
      />

      {ended ? (
        // The round is over: the outcome screen (#139, plan §2.5) takes over the page.
        <main>
          <Outcome
            mode="chaos"
            record={{ name: recordName, bpm, tracks, notes: keys?.notes ?? [] }}
            review={finished?.review ?? chaos?.review}
            people={people}
            colorFor={colorFor}
            playheadStep={playheadStep}
            playing={status !== "stopped"}
            canControl={me.role === "player"}
            onPlay={onPlay}
            onStop={onStop}
            onExport={() => downloadText(beatFileName(roomCode), beatToJson(roomStore.getState()))}
            onExportWav={() => exportRoomWav("main")}
          >
            {me.role === "player" && !finished && (
              <div className="flex justify-center">
                <Button variant="secondary" size="sm" onClick={() => setNaming(true)}>
                  Name this record
                </Button>
              </div>
            )}
          </Outcome>
        </main>
      ) : (
        <EventBanner event={chaos?.lastEvent ?? null} now={now} />
      )}

      {!ended && (
        <>
          <TransportBar
            status={status}
            bpm={bpm}
            readOnly={readOnly}
            onPlay={onPlay}
            onStop={onStop}
            onBpmChange={onBpmChange}
          />

          <main className="flex min-w-0 flex-col gap-4">
            <section
              aria-labelledby="chaos-grid-title"
              className="flex min-w-0 flex-col gap-3 rounded-panel bg-surface-900 p-4 shadow-panel"
            >
              <h2 id="chaos-grid-title" className="text-sm font-semibold text-ink-muted">
                {readOnly
                  ? "Shared grid · watching live"
                  : "Shared grid · you can edit only your tracks"}
              </h2>
              <div className="overflow-x-auto">
                <LiveCursors channel={cursorChannel} me={me} readOnly={readOnly}>
                  <Grid
                    label={`${MODE_INFO.chaos.name} grid`}
                    tracks={decorated}
                    colorFor={colorFor}
                    playheadStep={playheadStep}
                    onToggle={onToggle}
                  />
                </LiveCursors>
              </div>
            </section>

            {tool && (
              <StudioToolPanel
                id={toolPanelId}
                tool={tool}
                status={tool === "keys" ? keysStatus : undefined}
                accent={tool === "keys" ? keysOwner?.color : undefined}
              >
                {toolPanels[tool]}
              </StudioToolPanel>
            )}
          </main>

          <StudioDock
            tools={CHAOS_DOCK_TOOLS}
            active={tool}
            onSelect={(clicked) => setTool((open) => toggleTool(open, clicked))}
            panelId={toolPanelId}
            className={DOCK_POSITION_CLASS}
          />
        </>
      )}
    </div>
  );
}

function Ownership({
  chaos,
  people,
  meId,
  time,
}: {
  chaos: ChaosState;
  people: readonly PresenceUser[];
  meId: string;
  time: number;
}) {
  const players = people.filter((u) => u.role === "player");
  const frozen = Object.entries(chaos.frozen).filter(([, until]) => until > time);
  return (
    <div className="flex flex-col gap-3">
      <ul aria-label="Who owns what" className="flex flex-col gap-2">
        {players.map((u) => (
          <li key={u.id} className="flex items-center gap-2 text-sm">
            <span
              aria-hidden="true"
              className="size-3 shrink-0 rounded-full"
              style={{ background: u.color }}
            />
            <span className="font-medium">
              {u.nickname}
              {u.id === meId && <span className="text-ink-muted"> (you)</span>}
            </span>
            <span className="ml-auto text-ink-muted">
              {(chaos.ownership[u.id] ?? []).map(trackName).join(", ") || "—"}
            </span>
          </li>
        ))}
      </ul>
      {frozen.length > 0 && (
        <ul aria-label="Frozen tracks" className="flex flex-col gap-1 text-sm text-player-2">
          {frozen.map(([trackId, until]) => (
            <li key={trackId}>
              ❄ {trackName(trackId)} frozen · {formatClock(until - time)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
