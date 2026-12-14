import { DEFAULT_BPM } from "@beatroom/shared";
import { Player, Sequence, getDraw, getTransport, now as toneNow, start as toneStart } from "tone";
import type { GridId, RoomState } from "../store/roomState";
import {
  STEP_INDICES,
  clampTransportBpm,
  sampleUrls,
  startDelaySec,
  tracksToTrigger,
} from "./sequencer";

/** The part of the room state the engine reads. */
export type EngineState = Pick<RoomState, "bpm" | "grids" | "transport">;

/** A store the engine can read and follow outside React (a zustand store fits). */
export interface EngineStore {
  getState(): EngineState;
  subscribe(listener: (state: EngineState, prev: EngineState) => void): () => void;
}

export interface AudioEngineDeps {
  store: EngineStore;
  /** Wall-clock ms, as `Date.now`. Shared times are converted with the clock offset (#30). */
  now: () => number;
  /** Sample URL per track id. Defaults to /samples/<id>.wav. */
  urls?: ReadonlyMap<string, string>;
}

export type StepListener = (step: number | null) => void;

/**
 * The one audio module (guide §7): owns the Transport, one Player per track and the
 * 16-step Sequence, and follows the room store outside React (guide §6.1). Tone nodes are
 * created in `load()`, after the gesture has unlocked audio; until then the engine only
 * listens. Long-lived service, so a class (guide §3).
 */
export class AudioEngine {
  private readonly store: EngineStore;
  private readonly now: () => number;
  private readonly urls: ReadonlyMap<string, string>;
  private readonly players = new Map<string, Player>();
  private sequence: Sequence<number> | null = null;
  private gridId: GridId = "main";
  private bpm: number;
  private step: number | null = null;
  private readonly listeners = new Set<StepListener>();
  private readonly unsubscribeStore: () => void;

  constructor({ store, now, urls = sampleUrls() }: AudioEngineDeps) {
    this.store = store;
    this.now = now;
    this.urls = urls;
    this.bpm = clampTransportBpm(store.getState().bpm) ?? DEFAULT_BPM;
    this.unsubscribeStore = store.subscribe((state, prev) => {
      if (state.bpm !== prev.bpm) this.setBpm(state.bpm);
      if (state.transport !== prev.transport) this.followTransport(state.transport);
    });
  }

  /** `Tone.start()`. Call it synchronously inside the click: Safari/iOS unlock only there. */
  readonly unlock = (): Promise<void> => toneStart();

  /**
   * Loads every sample (one Player per track), reporting progress from 0 to 1, then builds
   * the Sequence. Rejects with a readable Error if a sample fails, keeping nothing, so the
   * gate's "Try again" starts fresh. Resolves at once when already loaded.
   */
  readonly load = async (onProgress: (fraction: number) => void = () => {}): Promise<void> => {
    if (this.sequence) {
      onProgress(1);
      return;
    }
    onProgress(0);
    const created = new Map<string, Player>();
    const errors: Error[] = [];
    let loaded = 0;
    await Promise.all(
      [...this.urls].map(async ([id, url]) => {
        const player = new Player().toDestination();
        created.set(id, player);
        try {
          await player.load(url);
          loaded += 1;
          onProgress(loaded / this.urls.size);
        } catch (cause) {
          errors.push(new Error(`Couldn't load the ${id} sound (${url}).`, { cause }));
        }
      }),
    );
    const [firstError] = errors;
    if (firstError) {
      created.forEach((player) => player.dispose());
      throw firstError;
    }

    created.forEach((player, id) => this.players.set(id, player));
    getTransport().bpm.value = this.bpm;
    this.sequence = new Sequence<number>(
      (time, step) => this.onStep(time, step),
      [...STEP_INDICES],
      "16n",
    ).start(0);
    // Catch up if the room was already playing. TODO(#30): join at the right loop position.
    const { transport } = this.store.getState();
    if (transport.playing) this.followTransport(transport);
  };

  /**
   * Starts the Transport at the shared moment `startAtMs` (server ms, plan §6.6 and §8):
   * `localStartMs = startAtMs - offsetMs`, then `transport.start(Tone.now() + delay)`.
   * `offsetMs` stays 0 until clock sync (#30). Does nothing before `load()`.
   */
  startAt(startAtMs: number, offsetMs = 0): void {
    if (!this.sequence) return;
    const localStartMs = startAtMs - offsetMs;
    const transport = getTransport();
    transport.stop();
    transport.position = 0;
    transport.start(toneNow() + startDelaySec(localStartMs, this.now()));
  }

  /** Stops the Transport, rewinds it to the first step and clears the playhead. */
  stop(): void {
    if (this.sequence) {
      const transport = getTransport();
      transport.stop();
      transport.position = 0;
      getDraw().cancel(0); // drop playhead updates already queued for this run
    }
    this.emit(null);
  }

  /** Sets the tempo, clamped to BPM_MIN..BPM_MAX. TODO(#30): re-anchor on the next bar. */
  setBpm(bpm: number): void {
    const clamped = clampTransportBpm(bpm);
    if (clamped === null) return;
    this.bpm = clamped;
    if (this.sequence) getTransport().bpm.value = clamped;
  }

  /** Which grid the Sequence plays: "main" in Jam and Chaos, "A"/"B" in match modes. */
  setActiveGrid(gridId: GridId): void {
    this.gridId = gridId;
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

  /** Stops following the store and releases every Tone node. */
  dispose(): void {
    this.unsubscribeStore();
    if (this.sequence) {
      this.stop();
      this.sequence.dispose();
      this.sequence = null;
    }
    this.players.forEach((player) => player.dispose());
    this.players.clear();
    this.emit(null);
    this.listeners.clear();
  }

  /** Sequence callback: read the CURRENT pattern and trigger at the callback's `time`. */
  private onStep(time: number, step: number): void {
    const grid = this.store.getState().grids[this.gridId];
    for (const id of tracksToTrigger(grid, step)) this.players.get(id)?.start(time);
    // Draw runs the callback on the animation frame closest to `time`, in step with the audio.
    getDraw().schedule(() => this.emit(step), time);
  }

  private followTransport({ playing, startAt }: EngineState["transport"]): void {
    if (playing && startAt !== null) this.startAt(startAt);
    else if (!playing) this.stop();
  }

  private emit(step: number | null): void {
    if (step === this.step) return;
    this.step = step;
    this.listeners.forEach((listener) => listener(step));
  }
}
