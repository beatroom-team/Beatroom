import {
  DEFAULT_BPM,
  KEYS_TRACK_ID,
  STEPS,
  loopDurationSec,
  loopPosition,
  type RevealPlayPayload,
  type Side,
} from "@beatroom/shared";
import {
  Channel,
  Compressor,
  FeedbackDelay,
  Filter,
  Gain,
  Limiter,
  OfflineContext,
  Player,
  Reverb,
  Sampler,
  Sequence,
  ToneAudioBuffer,
  getContext,
  getDraw,
  getTransport,
  now as toneNow,
  start as toneStart,
  type BaseContext,
} from "tone";
import type { GridId, RoomState } from "../store/roomState";
import {
  LATE_JOIN_LEAD_SEC,
  MIN_START_LEAD_SEC,
  STEP_INDICES,
  clampTransportBpm,
  midiToHz,
  pitchesToPlay,
  sampleUrls,
  tracksToTrigger,
  type SequencerGrid,
} from "./sequencer";
import {
  KEYS_ATTACK_SEC,
  KEYS_NOTE_DURATION,
  KEYS_PIANO_URLS,
  KEYS_PREVIEW_SEC,
  KEYS_RELEASE_SEC,
  KEYS_VELOCITY,
  KEYS_VOICE_DB,
  MASTER_COMPRESSOR_OPTIONS,
  MASTER_LIMITER_DB,
} from "./keysVoice";
import {
  DEFAULT_MIX,
  DELAY_FEEDBACK,
  MIX_RAMP_SEC,
  REVERB_DECAY_SEC,
  applyMixPatch,
  clampTrackMix,
  eighthNoteSec,
  mixPatch,
  type MixPatch,
  type MixValues,
} from "./trackMix";
import {
  EMPTY_SYNC_STATS,
  audioTimeToServerMs,
  measureStep,
  readLatencies,
  type StartRecord,
  type SyncStats,
} from "./syncStats";
import { planTransport, type TransportView } from "./transportPlan";
import { EXPORT_CHANNELS, EXPORT_SAMPLE_RATE, planExport, type ExportBeat } from "./exportPlan";
import { encodeWav } from "./wavEncoder";
import {
  planRevealStart,
  revealDurationSec,
  revealStepAt,
  stepsBetween,
  type RevealStart,
} from "./revealPlan";
import {
  startAudioResume,
  type ListenerTarget,
  type ResumableContext,
  type VisibilityDoc,
} from "./audioResume";

/** The part of the room state the engine reads. */
export type EngineState = Pick<RoomState, "bpm" | "grids" | "transport">;

/** A store the engine can read and follow outside React (a zustand store fits). */
export interface EngineStore {
  getState(): EngineState;
  subscribe(listener: (state: EngineState, prev: EngineState) => void): () => void;
}

export interface AudioEngineDeps {
  store: EngineStore;
  /** Wall-clock ms, as `Date.now`. Shared times are converted with the clock offset. */
  now: () => number;
  /**
   * The clock offset in ms (`serverTime ≈ now() + offset`, plan §8), read when a run starts.
   * A later re-sync applies to the next start, never restarting playback. Default 0.
   */
  getOffset?: () => number;
  /** Sample URL per track id. Defaults to /samples/<id>.wav. */
  urls?: ReadonlyMap<string, string>;
  /** Multi-sample piano URLs per pitch name. Defaults to Salamander Grand Piano notes. */
  pianoUrls?: Readonly<Record<string, string>>;
  /** The page and window the resume watcher listens to (#32). Default: the real ones. */
  doc?: VisibilityDoc;
  win?: ListenerTarget;
  /** Called once `load()` has built the Sequence, e.g. to play a reveal that came earlier. */
  onLoaded?: () => void;
}

export type StepListener = (step: number | null) => void;

/** Whether audio plays: "needs-gesture" while iOS waits for a tap to resume (#32). */
export type AudioState = "running" | "suspended" | "needs-gesture";

/** Audio state for the "Tap to resume" banner (`useSyncExternalStore`). */
export interface AudioStateSignal {
  subscribeAudioState: (listener: () => void) => () => void;
  getAudioState: () => AudioState;
  /** Resumes the AudioContext. Call it synchronously inside the click, like `unlock`. */
  resume: () => void;
}

/** Dev-only sync diagnostics for the debug overlay (`useSyncExternalStore`, #31). */
export interface SyncStatsSignal {
  subscribeSyncStats: (listener: () => void) => () => void;
  getSyncStats: () => SyncStats;
}

/** Where the reveal is, for the reveal UI (#40): side, 1-based loop of `loops`, step. */
export interface RevealPosition {
  side: Side;
  loop: number;
  loops: number;
  step: number;
}

/** Reveal signal for the reveal UI (`useSyncExternalStore`). */
export interface RevealSignal {
  subscribeReveal: (listener: () => void) => () => void;
  getReveal: () => RevealPosition | null;
}

/** One side's scheduled reveal: what plays from `startSec` until `endSec` (audio seconds). */
interface RevealWindow {
  payload: RevealPlayPayload;
  bpm: number;
  startSec: number;
  endSec: number;
}

/** What a grid's mix is read from: the store's grids and a revealed grid both fit. */
interface MixGrid {
  tracks: readonly ({ id: string } & MixPatch)[];
  keys?: MixPatch;
}

/**
 * One track's mix nodes, built once in `load()` (never per note): lowpass Filter →
 * Channel (volume, mute) → destination, and post-fader sends from the Channel to the
 * shared reverb and delay, so mute and volume silence them too.
 */
interface MixNodes {
  filter: Filter;
  channel: Channel;
  reverbSend: Gain;
  delaySend: Gain;
}

/** A drum track: a sample Player into its mix nodes. */
interface TrackChain extends MixNodes {
  player: Player;
}

/** The keys track (plan §2.4): a piano Sampler into the same mix nodes as a drum track. */
interface KeysChain extends MixNodes {
  synth: Sampler;
}

/** The send effects every track shares: six tracks, one reverb, one delay. */
interface SharedEffects {
  reverb: Reverb;
  delay: FeedbackDelay;
}

/** Master bus: light glue compression into a -1 dB limiter before the destination. */
interface MasterBus {
  compressor: Compressor;
  limiter: Limiter;
}

/** What a step plays on: the live chains, or the export's offline copies of them. */
interface Instruments {
  chains: ReadonlyMap<string, TrackChain>;
  keys: KeysChain | null;
}

/**
 * The `context` option for a Tone node: set only for the export's OfflineContext. Passing
 * `context: undefined` would override Tone's default context with undefined.
 */
function inContext(context: BaseContext | undefined): { context?: BaseContext } {
  return context ? { context } : {};
}

/** Builds the master glue bus: Compressor → Limiter(-1 dB) → destination. */
function buildMaster(context?: BaseContext): MasterBus {
  const limiter = new Limiter({
    threshold: MASTER_LIMITER_DB,
    ...inContext(context),
  }).toDestination();
  const compressor = new Compressor({
    ...MASTER_COMPRESSOR_OPTIONS,
    ...inContext(context),
  }).connect(limiter);
  return { compressor, limiter };
}

/** The shared reverb and delay, the delay synced to an eighth note at `bpm`, routed into master. */
function buildEffects(bpm: number, master: MasterBus, context?: BaseContext): SharedEffects {
  return {
    reverb: new Reverb({ decay: REVERB_DECAY_SEC, wet: 1, ...inContext(context) }).connect(
      master.compressor,
    ),
    delay: new FeedbackDelay({
      delayTime: eighthNoteSec(bpm),
      feedback: DELAY_FEEDBACK,
      wet: 1,
      ...inContext(context),
    }).connect(master.compressor),
  };
}

/** Builds one track's mix nodes with `mix` (see `MixNodes`), routed into the master bus. */
function buildMix(
  mix: MixValues,
  effects: SharedEffects,
  master: MasterBus,
  context?: BaseContext,
): MixNodes {
  const nodes: MixNodes = {
    filter: new Filter({
      type: "lowpass",
      frequency: mix.effects.filterFreq,
      ...inContext(context),
    }),
    channel: new Channel({
      volume: mix.volume,
      mute: mix.muted,
      ...inContext(context),
    }).connect(master.compressor),
    reverbSend: new Gain({ gain: mix.effects.reverbWet, ...inContext(context) }).connect(
      effects.reverb,
    ),
    delaySend: new Gain({ gain: mix.effects.delayWet, ...inContext(context) }).connect(
      effects.delay,
    ),
  };
  nodes.filter.connect(nodes.channel);
  nodes.channel.connect(nodes.reverbSend);
  nodes.channel.connect(nodes.delaySend);
  return nodes;
}

/** Builds one drum track's chain (see `TrackChain`); the export passes a loaded buffer. */
function buildChain(
  mix: MixValues,
  effects: SharedEffects,
  master: MasterBus,
  context?: BaseContext,
  buffer?: ToneAudioBuffer,
): TrackChain {
  const player = new Player({ ...(buffer ? { url: buffer } : {}), ...inContext(context) });
  const chain: TrackChain = { player, ...buildMix(mix, effects, master, context) };
  chain.player.connect(chain.filter);
  return chain;
}

/** Builds the keys chain: a multi-sampled Salamander Grand Piano Sampler into the keys mix nodes. */
function buildKeysChain(
  mix: MixValues,
  effects: SharedEffects,
  master: MasterBus,
  context?: BaseContext,
  buffers: Readonly<Record<string, ToneAudioBuffer>> = {},
): KeysChain {
  const synth = new Sampler({
    urls: { ...buffers },
    attack: KEYS_ATTACK_SEC,
    release: KEYS_RELEASE_SEC,
    ...inContext(context),
  });
  synth.volume.value = KEYS_VOICE_DB;
  const chain: KeysChain = { synth, ...buildMix(mix, effects, master, context) };
  chain.synth.connect(chain.filter);
  return chain;
}

/** Triggers one step of `grid` (drums and keys) on `instruments` at audio time `time`. */
function playGridStep(
  instruments: Instruments,
  grid: SequencerGrid | undefined,
  step: number,
  time: number,
): void {
  for (const id of tracksToTrigger(grid, step)) instruments.chains.get(id)?.player.start(time);
  const pitches = pitchesToPlay(grid, step);
  if (pitches.length > 0) {
    instruments.keys?.synth.triggerAttackRelease(
      pitches.map(midiToHz),
      KEYS_NOTE_DURATION,
      time,
      KEYS_VELOCITY,
    );
  }
}

function disposeEffects(effects: SharedEffects): void {
  effects.reverb.dispose();
  effects.delay.dispose();
}

function disposeMaster(master: MasterBus): void {
  master.compressor.dispose();
  master.limiter.dispose();
}

function disposeMix(chain: MixNodes): void {
  chain.filter.dispose();
  chain.channel.dispose();
  chain.reverbSend.dispose();
  chain.delaySend.dispose();
}

function disposeKeys(chain: KeysChain): void {
  chain.synth.dispose();
  disposeMix(chain);
}

function disposeChain(chain: TrackChain): void {
  chain.player.dispose();
  chain.filter.dispose();
  chain.channel.dispose();
  chain.reverbSend.dispose();
  chain.delaySend.dispose();
}

/**
 * The one audio module (guide §7): owns the Transport, each track's chain (player, filter,
 * channel, sends), the shared reverb and delay, and the 32-step Sequence, and follows the
 * room store outside React (guide §6.1). Tone nodes are created in `load()`, after the
 * gesture has unlocked audio; until then the engine only listens and keeps the latest mix.
 * `exportWav` renders a grid offline in its own OfflineContext, with copies of the same
 * chains, and never touches the live ones. Long-lived service, so a class (guide §3).
 */
export class AudioEngine {
  private readonly store: EngineStore;
  private readonly now: () => number;
  private readonly getOffset: () => number;
  private readonly urls: ReadonlyMap<string, string>;
  private readonly pianoUrls: Readonly<Record<string, string>>;
  private readonly chains = new Map<string, TrackChain>();
  private pianoBuffers: Record<string, ToneAudioBuffer> = {};
  private keysChain: KeysChain | null = null;
  private effects: SharedEffects | null = null;
  private master: MasterBus | null = null;
  /** Latest clamped mix per track id, kept before load() so load() builds with it. */
  private readonly mixes = new Map<string, MixValues>();
  private sequence: Sequence<number> | null = null;
  private gridId: GridId = "main";
  private bpm: number;
  private step: number | null = null;
  private readonly listeners = new Set<StepListener>();
  /** Read-only diagnostics (#31): never read back by playback. */
  private syncStats: SyncStats = EMPTY_SYNC_STATS;
  /** True from a start until its first Sequence callback, the only step measured. */
  private measureNextStep = false;
  private readonly syncListeners = new Set<() => void>();
  private audioState: AudioState = "running";
  private readonly audioStateListeners = new Set<() => void>();
  /** Stops the resume watcher; set once by load(). */
  private stopResume: (() => void) | null = null;
  private readonly doc: VisibilityDoc | undefined;
  private readonly win: ListenerTarget | undefined;
  private readonly onLoaded: () => void;
  private readonly unsubscribeStore: () => void;
  /**
   * Scheduled reveal windows, in time order (#40). While there is one, the reveal owns the
   * Transport: store transport and active-grid mix changes leave it alone.
   */
  private reveals: RevealWindow[] = [];
  /** The window whose grid mix is on the channels now. */
  private revealMix: RevealWindow | null = null;
  private reveal: RevealPosition | null = null;
  private readonly revealListeners = new Set<() => void>();
  /** True while `exportWav` renders: one render at a time. */
  private exporting = false;

  constructor({
    store,
    now,
    getOffset = () => 0,
    urls = sampleUrls(),
    pianoUrls = KEYS_PIANO_URLS,
    doc = globalThis.document,
    win = globalThis.window,
    onLoaded = () => {},
  }: AudioEngineDeps) {
    this.store = store;
    this.now = now;
    this.getOffset = getOffset;
    this.urls = urls;
    this.pianoUrls = pianoUrls;
    this.doc = doc;
    this.win = win;
    this.onLoaded = onLoaded;
    this.bpm = clampTransportBpm(store.getState().bpm) ?? DEFAULT_BPM;
    for (const id of urls.keys()) this.mixes.set(id, DEFAULT_MIX);
    this.mixes.set(KEYS_TRACK_ID, DEFAULT_MIX);
    this.applyGridMix();
    this.unsubscribeStore = store.subscribe((state, prev) => {
      const grid = state.grids[this.gridId];
      if (grid && grid !== prev.grids[this.gridId] && !this.revealing()) this.followMix(grid);
      if (state.bpm !== prev.bpm || state.transport !== prev.transport) {
        this.followTransport(prev, state);
      }
    });
  }

  /** `Tone.start()`. Call it synchronously inside the click: Safari/iOS unlock only there. */
  readonly unlock = (): Promise<void> => toneStart();

  /**
   * Builds each track's chain once and the shared reverb/delay, loads every sample
   * (reporting progress from 0 to 1) and waits for the reverb's impulse response, then
   * builds the Sequence. Rejects with a readable Error if a sample fails, disposing every
   * node, so the gate's "Try again" starts fresh. Resolves at once when already loaded.
   */
  readonly load = async (onProgress: (fraction: number) => void = () => {}): Promise<void> => {
    if (this.sequence) {
      onProgress(1);
      return;
    }
    onProgress(0);
    const master = buildMaster();
    const effects = buildEffects(this.bpm, master);
    const created = new Map<string, TrackChain>();
    for (const id of this.urls.keys()) {
      created.set(id, buildChain(this.mixes.get(id) ?? DEFAULT_MIX, effects, master));
    }

    const pianoEntries = Object.entries(this.pianoUrls);
    const totalFiles = this.urls.size + pianoEntries.length;
    const loadedPiano: Record<string, ToneAudioBuffer> = {};
    const errors: Error[] = [];
    let loaded = 0;
    const reverbReady = effects.reverb.ready.catch((cause: unknown) => {
      errors.push(new Error("Couldn't prepare the reverb.", { cause }));
    });
    await Promise.all([
      reverbReady,
      ...[...this.urls].map(async ([id, url]) => {
        try {
          await created.get(id)?.player.load(url);
          loaded += 1;
          onProgress(loaded / totalFiles);
        } catch (cause) {
          errors.push(new Error(`Couldn't load the ${id} sound (${url}).`, { cause }));
        }
      }),
      ...pianoEntries.map(async ([note, url]) => {
        const buffer = new ToneAudioBuffer();
        try {
          await buffer.load(url);
          loadedPiano[note] = buffer;
          loaded += 1;
          onProgress(loaded / totalFiles);
        } catch (cause) {
          buffer.dispose();
          errors.push(new Error(`Couldn't load the piano ${note} sound (${url}).`, { cause }));
        }
      }),
    ]);
    const [firstError] = errors;
    if (firstError) {
      created.forEach(disposeChain);
      Object.values(loadedPiano).forEach((buffer) => buffer.dispose());
      disposeEffects(effects);
      disposeMaster(master);
      throw firstError;
    }

    const keys = buildKeysChain(
      this.mixes.get(KEYS_TRACK_ID) ?? DEFAULT_MIX,
      effects,
      master,
      undefined,
      loadedPiano,
    );
    created.forEach((chain, id) => this.chains.set(id, chain));
    this.pianoBuffers = loadedPiano;
    this.keysChain = keys;
    this.effects = effects;
    this.master = master;
    getTransport().bpm.value = this.bpm;
    this.sequence = new Sequence<number>(
      (time, step) => this.onStep(time, step),
      [...STEP_INDICES],
      "16n",
    ).start(0);
    this.watchContext();
    // The room may already be playing: join at the loop position everyone is at.
    const { transport } = this.store.getState();
    if (transport.playing && transport.startAt !== null) this.startAt(transport.startAt);
    this.onLoaded();
  };

  /** True once `load()` finished; before that, starts and reveals do nothing. */
  isLoaded(): boolean {
    return this.sequence !== null;
  }

  /**
   * Starts the Transport at the shared moment `startAtMs` (server ms, plan §6.6 and §8):
   * `localStartMs = startAtMs - offsetMs`, then `transport.start(Tone.now() + delay)`.
   * If that moment is (nearly) past, joins late: starts LATE_JOIN_LEAD_SEC from now at the
   * loop position the room will be in then (`loopPosition`). Does nothing before `load()`.
   */
  startAt(startAtMs: number, offsetMs = this.getOffset()): void {
    if (!this.sequence) return;
    const transport = getTransport();
    transport.stop();
    transport.position = 0;
    transport.bpm.value = this.bpm; // also drops a tempo change scheduled for the old run
    const nowMs = this.now();
    const toneAt = toneNow();
    const delaySec = (startAtMs - offsetMs - nowMs) / 1000;
    let plannedToneSec: number;
    let positionSec = 0;
    if (!Number.isFinite(delaySec)) {
      plannedToneSec = toneAt + MIN_START_LEAD_SEC;
      transport.start(plannedToneSec);
    } else if (delaySec >= MIN_START_LEAD_SEC) {
      plannedToneSec = toneAt + delaySec;
      transport.start(plannedToneSec);
    } else {
      const serverThen = nowMs + offsetMs + LATE_JOIN_LEAD_SEC * 1000;
      positionSec = loopPosition(serverThen, startAtMs, this.bpm);
      plannedToneSec = toneAt + LATE_JOIN_LEAD_SEC;
      transport.start(plannedToneSec, positionSec);
    }
    this.recordStart({
      startAtMs,
      offsetMs,
      bpm: this.bpm,
      plannedToneSec,
      plannedServerMs: audioTimeToServerMs(plannedToneSec, toneAt, nowMs, offsetMs),
      lateJoin: Number.isFinite(delaySec) && delaySec < MIN_START_LEAD_SEC,
      positionSec,
    });
  }

  /**
   * Plays one side's revealed grid (plan §2.2 phase 4, §6.5) for exactly `loops` loops,
   * from the shared moment `startAt`, exactly like `startAt` (plan §6.6, §8): takes the
   * reveal-play payload as the server sends it. Plays `reveal.grid` with its own mix at
   * `reveal.bpm`, never the store grid; a reveal that already ended plays nothing, one in
   * progress joins at the right loop and step. A side that starts where the playing one
   * ends, on its step grid at the same tempo, joins the running Transport, so nothing is
   * cut between them. Does nothing before `load()` or for an invalid bpm or loop count.
   */
  playReveal(reveal: RevealPlayPayload, offsetMs = this.getOffset()): void {
    if (!this.sequence) return;
    const bpm = clampTransportBpm(reveal.bpm);
    const { loops } = reveal;
    if (bpm === null || !Number.isInteger(loops) || loops < 1) return;
    const nowMs = this.now();
    const toneAt = toneNow();
    const plan = planRevealStart({ startAtMs: reveal.startAt, offsetMs, nowMs, bpm, loops });
    if (plan.kind === "over") return;
    const startSec =
      plan.kind === "future" ? toneAt + plan.delaySec : toneAt + plan.leadSec - plan.positionSec;
    const window: RevealWindow = {
      payload: reveal,
      bpm,
      startSec,
      endSec: startSec + revealDurationSec(bpm, loops),
    };
    if (this.appendReveal(window)) return;
    this.startReveal(window, plan, { toneAt, nowMs, offsetMs });
  }

  /**
   * Renders `beat.grid` to a WAV file (#60, plan §2.1, §2.5): `loops` whole loops (default
   * `revealLoops`) at `beat.bpm` plus a tail for the effects, with that grid's own volumes,
   * mutes and effects, never the live mix. The caller passes the grid the screen shows.
   *
   * Not `Tone.Offline`: it swaps Tone's global context while its async callback runs, so
   * the live Sequence, stops and starts would hit the offline context mid-loop. Instead every
   * node of the render gets its own OfflineContext through the `context` option, built by
   * the same chain builders as the live graph, and the steps come from a Sequence on that
   * context's Transport (golden rule 5). The players reuse the loaded live buffers.
   *
   * Rejects with a readable Error before `load()`, and while another export renders (the
   * button is disabled meanwhile, so a second call means a different screen asked).
   */
  async exportWav(beat: ExportBeat): Promise<Blob> {
    if (!this.sequence) throw new Error("The sounds are still loading. Try again in a moment.");
    if (this.exporting) {
      throw new Error("A WAV export is already running. Try again when it's done.");
    }
    this.exporting = true;
    try {
      return await this.renderWav(beat);
    } finally {
      this.exporting = false;
    }
  }

  /** Stops the Transport, rewinds it to the first step and clears the playhead. */
  stop(): void {
    this.measureNextStep = false;
    if (this.sequence) {
      const transport = getTransport();
      transport.stop();
      transport.position = 0;
      getDraw().cancel(0); // drop playhead updates already queued for this run
    }
    this.clearReveal();
    this.emit(null);
  }

  /** Sets the tempo now, clamped to BPM_MIN..BPM_MAX (stopped, or before the start). */
  setBpm(bpm: number): void {
    const clamped = clampTransportBpm(bpm);
    if (clamped === null) return;
    this.bpm = clamped;
    if (!this.sequence) return;
    getTransport().bpm.value = clamped;
    this.effects?.delay.delayTime.rampTo(eighthNoteSec(clamped), MIX_RAMP_SEC);
  }

  /**
   * Changes the tempo at `atServerMs`, a bar boundary (plan §8), without stopping: the
   * Transport keeps the old tempo until then, so the 32-step loop stays on the bar.
   */
  scheduleBpm(bpm: number, atServerMs: number): void {
    const clamped = clampTransportBpm(bpm);
    if (clamped === null) return;
    this.bpm = clamped;
    if (!this.sequence) return;
    const inSec = (atServerMs - this.getOffset() - this.now()) / 1000;
    const at = toneNow() + (Number.isFinite(inSec) ? Math.max(0, inSec) : 0);
    getTransport().bpm.setValueAtTime(clamped, at);
    this.effects?.delay.delayTime.rampTo(eighthNoteSec(clamped), MIX_RAMP_SEC, at);
  }

  /**
   * Which grid the Sequence plays: "main" in Jam and Chaos, "A"/"B" in match modes.
   * Applies that grid's whole mix, so the sound matches what its mixer shows.
   */
  setActiveGrid(gridId: GridId): void {
    this.gridId = gridId;
    if (!this.revealing()) this.applyGridMix(); // a reveal restores it when it ends
  }

  /**
   * Applies the given mix fields to one track, clamped to the shared ranges, with a short
   * ramp so moving a knob doesn't click. Before `load()` it only keeps the values, which
   * `load()` builds with. An unknown track id does nothing.
   */
  setTrack(trackId: string, patch: MixPatch): void {
    const prev = this.mixes.get(trackId);
    if (!prev) return;
    const next = clampTrackMix(applyMixPatch(prev, patch));
    this.mixes.set(trackId, next);
    const chain: MixNodes | null | undefined =
      trackId === KEYS_TRACK_ID ? this.keysChain : this.chains.get(trackId);
    if (!chain) return;

    const { channel, filter, reverbSend, delaySend } = chain;
    if (patch.muted !== undefined) channel.mute = next.muted;
    // Tone mutes by setting the volume to -Infinity, so a volume ramp while muted would
    // unmute: keep the value and ramp to it when the track is unmuted.
    if (!next.muted && (patch.volume !== undefined || patch.muted === false)) {
      channel.volume.rampTo(next.volume, MIX_RAMP_SEC);
    }
    if (patch.effects?.filterFreq !== undefined) {
      filter.frequency.rampTo(next.effects.filterFreq, MIX_RAMP_SEC);
    }
    if (patch.effects?.reverbWet !== undefined) {
      reverbSend.gain.rampTo(next.effects.reverbWet, MIX_RAMP_SEC);
    }
    if (patch.effects?.delayWet !== undefined) {
      delaySend.gain.rampTo(next.effects.delayWet, MIX_RAMP_SEC);
    }
  }

  /**
   * Plays one keys note right away, for a click in the piano roll (plan §2.4). Not musical
   * timing: it is feedback for the click, so it plays now. Does nothing before `load()`
   * or while the keys track is muted.
   */
  previewNote(pitch: number): void {
    if (!this.keysChain || this.mixes.get(KEYS_TRACK_ID)?.muted) return;
    this.keysChain.synth.triggerAttackRelease(
      midiToHz(pitch),
      KEYS_PREVIEW_SEC,
      toneNow(),
      KEYS_VELOCITY,
    );
  }

  /** Playhead signal for the UI (`useSyncExternalStore`). Returns the unsubscribe. */
  readonly subscribeStep = (listener: StepListener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** The step on screen now, or null while stopped. */
  readonly getStep = (): number | null => this.step;

  /** Sync diagnostics signal for the dev-only overlay. Returns the unsubscribe. */
  readonly subscribeSyncStats = (listener: () => void): (() => void) => {
    this.syncListeners.add(listener);
    return () => {
      this.syncListeners.delete(listener);
    };
  };

  /** The latest start and its first measured step (same object until they change). */
  readonly getSyncStats = (): SyncStats => this.syncStats;

  /** Reveal signal for the reveal UI. Returns the unsubscribe. */
  readonly subscribeReveal = (listener: () => void): (() => void) => {
    this.revealListeners.add(listener);
    return () => {
      this.revealListeners.delete(listener);
    };
  };

  /** The reveal on screen now, or null; the same object until it moves. */
  readonly getReveal = (): RevealPosition | null => this.reveal;

  /** Audio state signal for the resume banner. Returns the unsubscribe. */
  readonly subscribeAudioState = (listener: () => void): (() => void) => {
    this.audioStateListeners.add(listener);
    return () => {
      this.audioStateListeners.delete(listener);
    };
  };

  readonly getAudioState = (): AudioState => this.audioState;

  /**
   * Resumes the AudioContext (the banner's "Tap to resume"). Must run synchronously inside
   * the click: iOS only resumes during a gesture. The watcher sees the state change and
   * re-aligns playback.
   */
  readonly resume = (): void => {
    getContext()
      .rawContext.resume()
      .catch(() => {}); // still suspended: the banner stays
  };

  /** Stops following the store and releases every Tone node. */
  dispose(): void {
    this.unsubscribeStore();
    this.stopResume?.();
    this.stopResume = null;
    if (this.sequence) {
      this.stop();
      this.sequence.dispose();
      this.sequence = null;
    }
    this.chains.forEach(disposeChain);
    this.chains.clear();
    if (this.keysChain) {
      disposeKeys(this.keysChain);
      this.keysChain = null;
    }
    Object.values(this.pianoBuffers).forEach((buffer) => buffer.dispose());
    this.pianoBuffers = {};
    if (this.effects) {
      disposeEffects(this.effects);
      this.effects = null;
    }
    if (this.master) {
      disposeMaster(this.master);
      this.master = null;
    }
    this.emit(null);
    this.listeners.clear();
    this.syncListeners.clear();
    this.audioStateListeners.clear();
    this.revealListeners.clear();
  }

  /**
   * Resumes Tone's AudioContext when the page comes back (#32, guide §7), once per engine.
   * A suspended context's clock stops, so after a resume a playing room restarts at the
   * loop position the room is in now, through the late-join path of `startAt`; a reveal
   * re-aligns its own windows instead, through the late-join path of `playReveal`.
   */
  private watchContext(): void {
    if (this.stopResume || !this.doc || !this.win) return;
    const context: ResumableContext = getContext().rawContext;
    this.stopResume = startAudioResume({
      doc: this.doc,
      win: this.win,
      context,
      isLoaded: () => this.sequence !== null,
      onResumed: () => {
        if (this.revealing()) {
          const pending = this.reveals.map((window) => window.payload);
          this.stop();
          for (const reveal of pending) this.playReveal(reveal);
          return;
        }
        const { transport } = this.store.getState();
        if (transport.playing && transport.startAt !== null) this.startAt(transport.startAt);
      },
      onRunning: () => this.setAudioState("running"),
      onSuspended: () => this.setAudioState("suspended"),
      onNeedsGesture: () => this.setAudioState("needs-gesture"),
    });
  }

  private setAudioState(state: AudioState): void {
    if (state === this.audioState) return;
    this.audioState = state;
    this.audioStateListeners.forEach((listener) => listener());
  }

  /** The offline render behind `exportWav`; every node it creates is disposed at the end. */
  private async renderWav(beat: ExportBeat): Promise<Blob> {
    const plan = planExport(beat);
    const { grid } = beat;
    const context = new OfflineContext(EXPORT_CHANNELS, plan.durationSec, EXPORT_SAMPLE_RATE);
    const master = buildMaster(context);
    const effects = buildEffects(plan.bpm, master, context);
    const chains = new Map<string, TrackChain>();
    const instruments: Instruments = { chains, keys: null };
    let sequence: Sequence<number> | null = null;
    try {
      for (const track of grid.tracks) {
        const live = this.chains.get(track.id);
        if (!live || chains.has(track.id)) continue;
        chains.set(
          track.id,
          buildChain(clampTrackMix(track), effects, master, context, live.player.buffer),
        );
      }
      const keysMix = grid.keys ? clampTrackMix(grid.keys) : DEFAULT_MIX;
      instruments.keys = buildKeysChain(keysMix, effects, master, context, this.pianoBuffers);
      await effects.reverb.ready;

      // Half a step of slack, so float error on the first step past the end can't sound.
      const lastStepSec = plan.loopsSec - loopDurationSec(plan.bpm) / STEPS / 2;
      const { transport } = context;
      transport.bpm.value = plan.bpm;
      sequence = new Sequence<number>({
        callback: (time, step) => {
          // Only the playing loops sound; the tail lets the effects ring out.
          if (time < lastStepSec) playGridStep(instruments, grid, step, time);
        },
        events: [...STEP_INDICES],
        subdivision: "16n",
        context,
      }).start(0);
      transport.start(0);
      transport.stop(plan.loopsSec);

      const rendered = await context.render();
      const channels = Array.from({ length: rendered.numberOfChannels }, (_, i) =>
        rendered.getChannelData(i),
      );
      return new Blob([encodeWav(channels, rendered.sampleRate)], { type: "audio/wav" });
    } finally {
      sequence?.dispose();
      chains.forEach(disposeChain);
      if (instruments.keys) disposeKeys(instruments.keys);
      disposeEffects(effects);
      disposeMaster(master);
      context.dispose();
    }
  }

  /** Sequence callback: read the CURRENT pattern and trigger at the callback's `time`. */
  private onStep(time: number, step: number): void {
    if (this.revealing()) {
      this.onRevealStep(time, step);
      return;
    }
    playGridStep(this.instruments(), this.store.getState().grids[this.gridId], step, time);
    if (this.measureNextStep) this.measureFirstStep(time, step);
    // Draw runs the callback on the animation frame closest to `time`, in step with the audio.
    getDraw().schedule(() => this.emit(step), time);
  }

  private instruments(): Instruments {
    return { chains: this.chains, keys: this.keysChain };
  }

  private revealing(): boolean {
    return this.reveals.length > 0;
  }

  /**
   * A reveal step: the window that contains `time` decides what sounds, so only steps inside
   * [start, start + loops · loop) play, exactly. The window's mix goes on when its first
   * step is scheduled (Tone's lookahead, about 0.1 s, before it sounds).
   *
   * The end: the first step past the last window queues the cleanup (stop the Transport,
   * restore the active grid's mix, clear the playhead) on the Draw scheduler at that step's
   * time, not with a timer. That step is already silent, so the cleanup only stops a quiet
   * Transport and updates the UI. Unlike `Transport.stop(endTime)`, it can still be called
   * off: a side appended before it runs makes it a no-op.
   */
  private onRevealStep(time: number, sequenceStep: number): void {
    if (this.measureNextStep) this.measureFirstStep(time, sequenceStep);
    for (const window of this.reveals) {
      const { side, loops, grid } = window.payload;
      const at = revealStepAt(time - window.startSec, window.bpm, loops);
      if (!at) continue;
      if (this.revealMix !== window) this.useRevealMix(window);
      playGridStep(this.instruments(), grid, at.step, time);
      const position: RevealPosition = { side, loop: at.loop, loops, step: at.step };
      getDraw().schedule(() => {
        this.emit(at.step);
        this.emitReveal(position);
      }, time);
      return;
    }
    const last = this.reveals.at(-1);
    if (last && time > last.startSec) {
      getDraw().schedule(() => {
        if (this.reveals.at(-1) === last) this.stop();
      }, time);
    }
  }

  /**
   * Adds `window` to the running reveal when it starts on the running loop's step grid at the
   * same tempo, at or after the last window's end (the server sends side B 300 ms before
   * side A ends). Snaps it onto that grid, so B's first step is exactly A's end.
   */
  private appendReveal(window: RevealWindow): boolean {
    const first = this.reveals[0];
    const last = this.reveals.at(-1);
    if (!first || !last || window.bpm !== first.bpm) return false;
    const steps = stepsBetween(first.startSec, window.startSec, window.bpm);
    if (steps === null) return false;
    const stepSec = loopDurationSec(window.bpm) / STEPS;
    const startSec = first.startSec + steps * stepSec;
    // Overlapping the last window (by more than float error) is a new run, not a next side.
    if (startSec < last.endSec - stepSec / 2) return false;
    const durationSec = window.endSec - window.startSec;
    this.reveals.push({ ...window, startSec, endSec: startSec + durationSec });
    return true;
  }

  /** A fresh reveal run: the reveal takes the Transport over, whatever was playing. */
  private startReveal(
    window: RevealWindow,
    plan: Exclude<RevealStart, { kind: "over" }>,
    { toneAt, nowMs, offsetMs }: { toneAt: number; nowMs: number; offsetMs: number },
  ): void {
    const transport = getTransport();
    transport.stop();
    transport.position = 0;
    getDraw().cancel(0); // drop the old run's queued playhead and cleanup
    transport.bpm.value = window.bpm;
    this.effects?.delay.delayTime.rampTo(eighthNoteSec(window.bpm), MIX_RAMP_SEC);
    this.reveals = [window];
    this.useRevealMix(window);
    let plannedToneSec: number;
    if (plan.kind === "late") {
      plannedToneSec = toneAt + plan.leadSec;
      transport.start(plannedToneSec, plan.positionSec);
    } else {
      plannedToneSec = toneAt + plan.delaySec;
      transport.start(plannedToneSec);
    }
    this.recordStart({
      startAtMs: window.payload.startAt,
      offsetMs,
      bpm: window.bpm,
      plannedToneSec,
      plannedServerMs: audioTimeToServerMs(plannedToneSec, toneAt, nowMs, offsetMs),
      lateJoin: plan.kind === "late",
      positionSec: plan.kind === "late" ? plan.positionSec : 0,
    });
  }

  private useRevealMix(window: RevealWindow): void {
    this.revealMix = window;
    this.applyMixOf(window.payload.grid);
  }

  /** Ends a reveal (stop, or its end): the room's tempo and active grid's mix come back. */
  private clearReveal(): void {
    if (!this.revealing()) return;
    this.reveals = [];
    this.revealMix = null;
    if (this.sequence) getTransport().bpm.value = this.bpm;
    this.effects?.delay.delayTime.rampTo(eighthNoteSec(this.bpm), MIX_RAMP_SEC);
    this.applyGridMix();
    this.emitReveal(null);
  }

  private emitReveal(next: RevealPosition | null): void {
    const current = this.reveal;
    const same =
      next === current ||
      (next !== null &&
        current !== null &&
        next.side === current.side &&
        next.loop === current.loop &&
        next.loops === current.loops &&
        next.step === current.step);
    if (same) return;
    this.reveal = next;
    this.revealListeners.forEach((listener) => listener());
  }

  /** Store → engine: apply only the mix fields that changed on the active grid. */
  private followMix(grid: NonNullable<EngineState["grids"][GridId]>): void {
    for (const track of grid.keys ? [...grid.tracks, grid.keys] : grid.tracks) {
      const current = this.mixes.get(track.id);
      const patch = current && mixPatch(current, clampTrackMix(track));
      if (patch) this.setTrack(track.id, patch);
    }
  }

  /** The active grid's whole mix, from the store. */
  private applyGridMix(): void {
    this.applyMixOf(this.store.getState().grids[this.gridId]);
  }

  /** A grid's whole mix, every track and the keys. */
  private applyMixOf(grid: MixGrid | undefined): void {
    for (const track of grid?.tracks ?? []) this.setTrack(track.id, track);
    if (grid?.keys) this.setTrack(KEYS_TRACK_ID, grid.keys);
  }

  /** Store → transport, through the pure `planTransport` decision. */
  private followTransport(prev: TransportView, next: TransportView): void {
    if (this.revealing()) {
      // The reveal owns the Transport (#40): keep the room's tempo for afterwards, play on.
      // When it ends the engine stays stopped; a later store start starts it again.
      this.bpm = clampTransportBpm(next.bpm) ?? this.bpm;
      return;
    }
    const plan = planTransport(prev, next, this.now() + this.getOffset());
    switch (plan.kind) {
      case "none":
        return;
      case "setBpm":
        this.setBpm(plan.bpm);
        return;
      case "scheduleBpm":
        this.scheduleBpm(plan.bpm, plan.atServerMs);
        return;
      case "stop":
        this.setBpm(plan.bpm);
        this.stop();
        return;
      case "start":
        this.setBpm(plan.bpm);
        this.startAt(plan.startAt);
        return;
    }
  }

  /** Diagnostics only: keeps what this start planned and waits for its first step. */
  private recordStart(start: StartRecord): void {
    this.measureNextStep = true;
    this.publishSyncStats({ ...this.latencies(), start, firstStep: null });
  }

  /**
   * Diagnostics only, once per start: the step's audio `time` as server ms, against where
   * that step belongs on the shared grid. Not a microphone measurement (#31).
   */
  private measureFirstStep(time: number, step: number): void {
    this.measureNextStep = false;
    const { start } = this.syncStats;
    if (!start) return;
    const actual = audioTimeToServerMs(time, toneNow(), this.now(), start.offsetMs);
    this.publishSyncStats({
      ...this.latencies(),
      start,
      firstStep: measureStep(start, step, actual),
    });
  }

  /** The AudioContext's latencies, read through Tone's context (null where unsupported). */
  private latencies() {
    return readLatencies(getContext().rawContext);
  }

  private publishSyncStats(stats: SyncStats): void {
    this.syncStats = stats;
    this.syncListeners.forEach((listener) => listener());
  }

  private emit(step: number | null): void {
    if (step === this.step) return;
    this.step = step;
    this.listeners.forEach((listener) => listener(step));
  }
}
