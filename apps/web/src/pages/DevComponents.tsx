import { useEffect, useRef, useState, type ReactNode } from "react";
import { Outcome } from "../modes/outcome/Outcome";
import { STEPS, type Note } from "@beatroom/shared";
import { Grid, type GridTrack } from "../components/grid";
import { PianoRoll } from "../components/keys";
import { Visualizer, createFakeSpectrum } from "../visualizer";
import {
  ConnectionBanner,
  PresenceBar,
  type ConnectionStatus,
  type PresenceUser,
} from "../components/presence";
import { TrackControlsPanel, type TrackMix, type TrackPatch } from "../components/tracks";
import { TransportBar, type TransportStatus } from "../components/transport";
import { useVisualPlayhead } from "../modes/jam/useVisualPlayhead";
import {
  Avatar,
  Badge,
  Button,
  Countdown,
  Input,
  Knob,
  Modal,
  PLAYER_COLORS,
  Slider,
  useToast,
} from "../components/ui";

/** Local clock until clock sync (#30) provides the server-corrected one. */
const localNow = () => Date.now();

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`dev-${title}`} className="flex flex-col gap-4">
      <h2 id={`dev-${title}`} className="font-display text-lg font-semibold text-ink-muted">
        {title}
      </h2>
      <div className="flex flex-wrap items-center gap-4 rounded-panel bg-surface-900 p-6">
        {children}
      </div>
    </section>
  );
}

function ToastDemo() {
  const toast = useToast();
  return (
    <>
      <Button variant="secondary" onClick={() => toast.show("Room code copied", "success")}>
        Success toast
      </Button>
      <Button
        variant="secondary"
        onClick={() => toast.show("Connection lost. Reconnecting…", "error")}
      >
        Error toast
      </Button>
      <Button variant="secondary" onClick={() => toast.show("Mehmet joined the room")}>
        Info toast
      </Button>
    </>
  );
}

const DEMO_TRACKS = ["kick", "snare", "hat", "clap", "bass", "synth"];
const DEMO_USERS: Record<string, string> = { arda: PLAYER_COLORS[0], emir: PLAYER_COLORS[1] };
const demoColorFor = (userId: string) => DEMO_USERS[userId] ?? "gray";

function demoTracks(): GridTrack[] {
  return DEMO_TRACKS.map((id, row) => ({
    id,
    muted: id === "synth",
    pattern: Array.from({ length: STEPS }, (_, step) => {
      if (id === "kick" && step % 4 === 0) return "arda";
      if (id === "snare" && step % 8 === 4) return "emir";
      if (id === "hat" && step % 2 === 0) return row % 2 ? "emir" : "arda";
      return null;
    }),
  }));
}

function GridDemo({ bpm, running }: { bpm: number; running: boolean }) {
  const [tracks, setTracks] = useState(demoTracks);
  const [readOnly, setReadOnly] = useState(false);
  const playheadStep = useVisualPlayhead(running, bpm);

  function toggle(trackId: string, step: number) {
    setTracks((current) =>
      current.map((t) =>
        t.id === trackId
          ? { ...t, pattern: t.pattern.map((v, i) => (i === step ? (v ? null : "arda") : v)) }
          : t,
      ),
    );
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" size="sm" onClick={() => setReadOnly((r) => !r)}>
          {readOnly ? "Make editable" : "Make read-only"}
        </Button>
      </div>
      <Grid
        label="Demo grid"
        tracks={tracks}
        colorFor={demoColorFor}
        playheadStep={playheadStep}
        readOnly={readOnly}
        onToggle={toggle}
      />
      <p className="text-xs text-ink-subtle">
        Visual-only playhead driven by the transport above, no audio. Your toggles use P1’s color.
      </p>
    </div>
  );
}

/** The keys piano roll with local notes (#123): stand-in for the room store. */
function PianoRollDemo({ bpm, running }: { bpm: number; running: boolean }) {
  const [notes, setNotes] = useState<Note[]>([
    { step: 0, pitch: 60, by: "arda" },
    { step: 0, pitch: 64, by: "arda" },
    { step: 6, pitch: 67, by: "emir" },
    { step: 10, pitch: 69, by: "emir" },
  ]);
  const [readOnly, setReadOnly] = useState(false);
  const playheadStep = useVisualPlayhead(running, bpm);

  function toggle(step: number, pitch: number) {
    setNotes((current) => {
      const exists = current.some((n) => n.step === step && n.pitch === pitch);
      if (exists) return current.filter((n) => !(n.step === step && n.pitch === pitch));
      if (current.filter((n) => n.step === step).length >= 3) return current;
      return [...current, { step, pitch, by: "arda" }];
    });
  }

  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" size="sm" onClick={() => setReadOnly((r) => !r)}>
          {readOnly ? "Make editable" : "Make read-only"}
        </Button>
      </div>
      <PianoRoll
        label="Demo keys"
        notes={notes}
        colorFor={demoColorFor}
        playheadStep={playheadStep}
        readOnly={readOnly}
        onToggle={toggle}
      />
      <p className="text-xs text-ink-subtle">
        C major, C3–B4, up to three notes per step. Silent here: no audio on this page.
      </p>
    </div>
  );
}

/** The outcome screen (#139) with the demo beat: local play state, no audio. */
function OutcomeDemo({ bpm }: { bpm: number }) {
  const [playing, setPlaying] = useState(false);
  // As in Face-Off: one record per side, with a switch between them.
  const [side, setSide] = useState<"A" | "B">("A");
  const playheadStep = useVisualPlayhead(playing, bpm);
  const [tracks] = useState(demoTracks);
  return (
    <Outcome
      mode="chaos"
      record={{
        name: `Night Drive Edit · Side ${side}`,
        bpm,
        tracks,
        notes: [
          { step: 0, pitch: 60, by: "arda" },
          { step: 6, pitch: 67, by: "emir" },
          { step: 10, pitch: 69, by: "emir" },
        ],
      }}
      review={{
        text: "The groove has found its feet. One more track with its own pattern would round it out. The energy sits comfortably in the middle.",
        ratings: {
          groove: {
            value: 4,
            reason: "Kick on 1, 5, 9 and 13, snare on 5 and 13, 0% of hits offbeat",
          },
          variety: { value: 4, reason: "4 of 7 tracks active, 4 different patterns" },
          melody: { value: 3, reason: "3 notes over 3 pitches, with small leaps" },
          energy: { value: 2, reason: "Hi-hat on 16 of 32 steps at 120 BPM" },
        },
      }}
      people={[
        { id: "arda", nickname: "Arda", color: demoColorFor("arda") },
        { id: "emir", nickname: "Emir", color: demoColorFor("emir") },
      ]}
      colorFor={demoColorFor}
      playheadStep={playheadStep}
      playing={playing}
      canControl
      onPlay={() => setPlaying(true)}
      onStop={() => setPlaying(false)}
      // No audio on this page: an empty WAV stands in for the render.
      onExportWav={() => Promise.resolve(new Blob([], { type: "audio/wav" }))}
      onExport={() => {}}
      onBack={() => {}}
    >
      <div role="group" aria-label="Records" className="flex justify-center gap-2">
        {(["A", "B"] as const).map((s) => (
          <Button
            key={s}
            size="sm"
            variant={side === s ? "primary" : "secondary"}
            aria-pressed={side === s}
            onClick={() => setSide(s)}
          >
            Side {s}
          </Button>
        ))}
      </div>
    </Outcome>
  );
}

function demoMix(): TrackMix[] {
  return DEMO_TRACKS.map((id) => ({
    id,
    volume: id === "kick" ? 0 : -6,
    muted: id === "synth",
    effects: { filterFreq: 18_000, reverbWet: id === "clap" ? 0.4 : 0.1, delayWet: 0 },
  }));
}

/** Applies a `set-track`-shaped patch locally, as the room store will (#12). */
function applyPatch(track: TrackMix, patch: TrackPatch): TrackMix {
  return { ...track, ...patch, effects: { ...track.effects, ...patch.effects } };
}

function MixerDemo() {
  const [mix, setMix] = useState(demoMix);
  const [readOnly, setReadOnly] = useState(false);
  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      <Button
        className="self-start"
        variant="secondary"
        size="sm"
        onClick={() => setReadOnly((r) => !r)}
      >
        {readOnly ? "Make editable" : "Make read-only"}
      </Button>
      <TrackControlsPanel
        tracks={mix}
        readOnly={readOnly}
        colorFor={(id) => (id === "kick" || id === "hat" ? PLAYER_COLORS[0] : PLAYER_COLORS[1])}
        onChange={(trackId, patch) =>
          setMix((current) => current.map((t) => (t.id === trackId ? applyPatch(t, patch) : t)))
        }
      />
    </div>
  );
}

const DEMO_NAMES = ["Emir", "Mehmet", "dj kat", "Zeynep", "Jury 1", "Jury 2", "Jury 3"];
const DEMO_ME: PresenceUser = {
  id: "me",
  nickname: "Arda",
  color: PLAYER_COLORS[0],
  role: "player",
};

function PresenceDemo() {
  const [users, setUsers] = useState<PresenceUser[]>([DEMO_ME]);
  const [connection, setConnection] = useState<ConnectionStatus>("connected");
  const nextId = useRef(0);

  function add(role: PresenceUser["role"]) {
    const n = nextId.current++;
    setUsers((current) => {
      const players = current.filter((u) => u.role === "player").length;
      return [
        ...current,
        {
          id: `u${n}`,
          nickname: DEMO_NAMES[n % DEMO_NAMES.length] ?? "Guest",
          color: PLAYER_COLORS[players % PLAYER_COLORS.length] ?? PLAYER_COLORS[0],
          role,
        },
      ];
    });
  }

  function removeLast(role: PresenceUser["role"]) {
    setUsers((current) => {
      const index = current.findLastIndex((u) => u.role === role && u.id !== DEMO_ME.id);
      return index < 0 ? current : current.filter((_, i) => i !== index);
    });
  }

  return (
    <div className="flex w-full flex-col gap-4">
      <ConnectionBanner status={connection} />
      <PresenceBar users={users} meId={DEMO_ME.id} />
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => add("player")}>
          Player joins
        </Button>
        <Button variant="secondary" size="sm" onClick={() => removeLast("player")}>
          Player leaves
        </Button>
        <Button variant="secondary" size="sm" onClick={() => add("spectator")}>
          Spectator joins
        </Button>
        <Button variant="secondary" size="sm" onClick={() => removeLast("spectator")}>
          Spectator leaves
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            setConnection((c) => (c === "reconnecting" ? "connected" : "reconnecting"))
          }
        >
          {connection === "reconnecting" ? "Reconnect" : "Drop connection"}
        </Button>
      </div>
    </div>
  );
}

function VisualizerDemo() {
  const [startAt, setStartAt] = useState<number | null>(null);
  const [bpm, setBpm] = useState(120);
  const latest = useRef({ bpm, startAt });
  useEffect(() => {
    latest.current = { bpm, startAt };
  });
  const [source] = useState(() =>
    createFakeSpectrum({ transport: () => latest.current, now: Date.now }),
  );

  return (
    <div className="flex w-full flex-col gap-3">
      <Visualizer
        source={source}
        active={startAt !== null}
        className="rounded-panel bg-surface-950 px-4 py-2"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => setStartAt((s) => (s === null ? Date.now() : null))}
        >
          {startAt === null ? "Play" : "Stop"}
        </Button>
        <Button variant="secondary" size="sm" onClick={() => setBpm((b) => (b === 120 ? 90 : 120))}>
          {bpm} BPM
        </Button>
        <span className="text-xs text-ink-subtle">
          Stand-in spectrum until the AudioEngine (#13).
        </span>
      </div>
    </div>
  );
}

function Gallery() {
  const [modalOpen, setModalOpen] = useState(false);
  const [bpm, setBpm] = useState(120);
  const [transport, setTransport] = useState<TransportStatus>("stopped");
  const [volume, setVolume] = useState(0.8);
  const [reverb, setReverb] = useState(0.3);
  const [cutoff, setCutoff] = useState(0.7);
  const [endsAt, setEndsAt] = useState(() => localNow() + 15_000);

  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-10 p-6 md:p-10">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-bold">Components</h1>
        <p className="text-ink-muted">
          Base UI kit (#10). Colors and fonts are placeholders until the visual direction (#8).
        </p>
      </header>

      <Section title="Colors">
        {PLAYER_COLORS.map((color, i) => (
          <div key={color} className="flex flex-col items-center gap-1">
            <span className="size-10 rounded-control" style={{ backgroundColor: color }} />
            <span className="text-xs text-ink-subtle">P{i + 1}</span>
          </div>
        ))}
        {["bg-accent", "bg-success", "bg-warning", "bg-danger"].map((bg) => (
          <div key={bg} className="flex flex-col items-center gap-1">
            <span className={`size-10 rounded-control ${bg}`} />
            <span className="text-xs text-ink-subtle">{bg.slice(3)}</span>
          </div>
        ))}
      </Section>

      <Section title="Visualizer">
        <VisualizerDemo />
      </Section>

      <Section title="Presence">
        <PresenceDemo />
      </Section>

      <Section title="Transport">
        <TransportBar
          className="w-full"
          status={transport}
          bpm={bpm}
          onPlay={() => setTransport("playing")}
          onStop={() => setTransport("stopped")}
          onBpmChange={setBpm}
        />
        <TransportBar
          readOnly
          status={transport}
          bpm={bpm}
          onPlay={() => {}}
          onStop={() => {}}
          onBpmChange={() => {}}
        />
        <p className="w-full text-xs text-ink-subtle">
          Press Space anywhere outside a control to play/stop. Second bar: spectator view.
        </p>
      </Section>

      <Section title="Grid">
        <GridDemo bpm={bpm} running={transport === "playing"} />
      </Section>

      <Section title="Piano roll">
        <PianoRollDemo bpm={bpm} running={transport === "playing"} />
      </Section>

      <Section title="Outcome">
        <OutcomeDemo bpm={bpm} />
      </Section>

      <Section title="Track controls">
        <MixerDemo />
      </Section>

      <Section title="Button">
        <Button>Primary</Button>
        <Button variant="secondary">Secondary</Button>
        <Button variant="ghost">Ghost</Button>
        <Button variant="danger">Danger</Button>
        <Button size="sm">Small</Button>
        <Button size="lg">Large</Button>
        <Button disabled>Disabled</Button>
      </Section>

      <Section title="Input">
        <Input label="Nickname" placeholder="dj kat" hint="Shown to everyone in the room" />
        <Input label="Room code" defaultValue="k7x2" error="Room not found" />
      </Section>

      <Section title="Badge">
        <Badge>Spectator</Badge>
        <Badge tone="accent">Host</Badge>
        <Badge tone="success">Ready</Badge>
        <Badge tone="warning">Reconnecting</Badge>
        <Badge tone="danger">Frozen</Badge>
      </Section>

      <Section title="Avatar">
        <Avatar nickname="Arda" color={PLAYER_COLORS[0]} size="lg" status="online" />
        <Avatar nickname="Emir" color={PLAYER_COLORS[1]} status="online" />
        <Avatar nickname="dj kat" color={PLAYER_COLORS[2]} status="offline" />
        <Avatar nickname="Mehmet" color={PLAYER_COLORS[3]} size="sm" />
      </Section>

      <Section title="Slider and Knob">
        <Slider
          className="w-56"
          label="Tempo"
          value={bpm}
          min={60}
          max={180}
          step={1}
          format={(v) => `${v} BPM`}
          onChange={setBpm}
        />
        <Slider
          className="w-56"
          label="Volume"
          value={volume}
          format={(v) => `${Math.round(v * 100)}%`}
          onChange={setVolume}
        />
        <Knob
          label="Reverb"
          value={reverb}
          format={(v) => `${Math.round(v * 100)}%`}
          onChange={setReverb}
        />
        <Knob
          label="Cutoff"
          value={cutoff}
          format={(v) => `${Math.round(v * 100)}%`}
          onChange={setCutoff}
        />
        <Knob label="Delay" value={0.5} onChange={() => {}} disabled />
      </Section>

      <Section title="Countdown">
        <Countdown label="Build" endsAt={endsAt} now={localNow} />
        <Button variant="secondary" size="sm" onClick={() => setEndsAt(localNow() + 15_000)}>
          Reset to 15 s
        </Button>
      </Section>

      <Section title="Modal and Toast">
        <Button onClick={() => setModalOpen(true)}>Open modal</Button>
        <ToastDemo />
        <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Leave the match?">
          <p className="mb-6 text-ink-muted">Your side forfeits if you don’t come back in 30 s.</p>
          <div className="flex justify-end gap-3">
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Stay
            </Button>
            <Button variant="danger" onClick={() => setModalOpen(false)}>
              Leave
            </Button>
          </div>
        </Modal>
      </Section>
    </main>
  );
}

/** Living style guide for the base UI kit (#10). Toasts come from AppLayout. */
export function DevComponents() {
  return <Gallery />;
}
