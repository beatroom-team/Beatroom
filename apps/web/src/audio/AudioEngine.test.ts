import {
  BPM_MAX,
  BPM_MIN,
  FILTER_MAX_HZ,
  MIX_TRACK_IDS,
  STEPS,
  TRACK_IDS,
  createEmptyGrid,
  loopPosition,
  type Grid,
  type RevealPlayPayload,
} from "@beatroom/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRoomStore } from "../store/roomStore";
import { AudioEngine, type RevealPosition } from "./AudioEngine";
import { EXPORT_CHANNELS, EXPORT_SAMPLE_RATE, planExport, type ExportGrid } from "./exportPlan";
import { KEYS_PIANO_URLS, KEYS_PREVIEW_SEC } from "./keysVoice";
import { LATE_JOIN_LEAD_SEC, MIN_START_LEAD_SEC } from "./sequencer";
import { MIX_RAMP_SEC, eighthNoteSec } from "./trackMix";

/** Fake Tone.js: jsdom has no Web Audio, so no test may reach the real library. */
const tone = vi.hoisted(() => {
  const failing = new Set<string>();
  const reverbState = { fails: false };
  /** The export's render: `hold` delays it, `fails` rejects it, `channels` overrides its output. */
  const offlineState: { hold: Promise<void> | null; fails: boolean; channels: number | null } = {
    hold: null,
    fails: false,
    channels: null,
  };

  /** A Param that records its ramps (value, ramp time). */
  class FakeParam {
    ramps: { value: number; time: number; startTime?: number }[] = [];
    constructor(public value: number) {}
    rampTo(value: number, time: number, startTime?: number) {
      this.ramps.push(startTime === undefined ? { value, time } : { value, time, startTime });
      this.value = value;
      return this;
    }
  }

  /**
   * Any audio node: records where it is connected, whether it was disposed, and the
   * `context` option it was built with (undefined: Tone's default, the live context).
   */
  class FakeNode {
    static all: FakeNode[] = [];
    outputs: FakeNode[] = [];
    toMaster = false;
    disposed = false;
    constructor(readonly context?: unknown) {
      FakeNode.all.push(this);
    }
    get connected() {
      return this.toMaster || this.outputs.length > 0;
    }
    connect(destination: FakeNode) {
      this.outputs.push(destination);
      return this;
    }
    toDestination() {
      this.toMaster = true;
      return this;
    }
    dispose() {
      this.disposed = true;
      return this;
    }
  }

  class FakeFilter extends FakeNode {
    static override all: FakeFilter[] = [];
    type: string;
    frequency: FakeParam;
    constructor(options: { type: string; frequency: number; context?: unknown }) {
      super(options.context);
      this.type = options.type;
      this.frequency = new FakeParam(options.frequency);
      FakeFilter.all.push(this);
    }
  }

  class FakeChannel extends FakeNode {
    static override all: FakeChannel[] = [];
    volume: FakeParam;
    mute: boolean;
    constructor(options: { volume: number; mute: boolean; context?: unknown }) {
      super(options.context);
      this.volume = new FakeParam(options.volume);
      this.mute = options.mute;
      FakeChannel.all.push(this);
    }
  }

  class FakeGain extends FakeNode {
    static override all: FakeGain[] = [];
    gain: FakeParam;
    constructor(options: { gain: number; context?: unknown }) {
      super(options.context);
      this.gain = new FakeParam(options.gain);
      FakeGain.all.push(this);
    }
  }

  class FakeReverb extends FakeNode {
    static override all: FakeReverb[] = [];
    ready: Promise<void>;
    constructor(readonly options: { decay: number; wet: number; context?: unknown }) {
      super(options.context);
      this.ready = reverbState.fails ? Promise.reject(new Error("IR")) : Promise.resolve();
      FakeReverb.all.push(this);
    }
  }

  class FakeFeedbackDelay extends FakeNode {
    static override all: FakeFeedbackDelay[] = [];
    delayTime: FakeParam;
    constructor(
      readonly options: { delayTime: number; feedback: number; wet: number; context?: unknown },
    ) {
      super(options.context);
      this.delayTime = new FakeParam(options.delayTime);
      FakeFeedbackDelay.all.push(this);
    }
  }

  class FakePlayer extends FakeNode {
    static override all: FakePlayer[] = [];
    url: string | null = null;
    /** The loaded sample; an export's player gets the live one through `url`. */
    buffer: unknown = null;
    starts: number[] = [];
    constructor(options: { url?: unknown; context?: unknown } = {}) {
      super(options.context);
      this.buffer = options.url ?? null;
      FakePlayer.all.push(this);
    }
    load(url: string) {
      this.url = url;
      this.buffer = { sample: url };
      return failing.has(url) ? Promise.reject(new Error("404")) : Promise.resolve(this);
    }
    start(time: number) {
      this.starts.push(time);
      return this;
    }
  }

  /** The keys voice: records each triggerAttackRelease (notes in Hz, duration, time). */
  class FakeSampler extends FakeNode {
    static override all: FakeSampler[] = [];
    volume = new FakeParam(0);
    triggers: { notes: number | number[]; duration: number | string; time: number }[] = [];
    readonly urls: Record<string, unknown>;
    readonly attack: number | undefined;
    readonly release: number | undefined;
    constructor(options: {
      urls?: Record<string, unknown>;
      attack?: number;
      release?: number;
      context?: unknown;
    }) {
      super(options.context);
      this.urls = options.urls ?? {};
      this.attack = options.attack;
      this.release = options.release;
      FakeSampler.all.push(this);
    }
    triggerAttackRelease(notes: number | number[], duration: number | string, time: number) {
      this.triggers.push({ notes, duration, time });
      return this;
    }
  }

  class FakeAudioBuffer {
    static all: FakeAudioBuffer[] = [];
    url: string | null = null;
    disposed = false;
    constructor() {
      FakeAudioBuffer.all.push(this);
    }
    load(url: string) {
      this.url = url;
      return failing.has(url) ? Promise.reject(new Error("404")) : Promise.resolve(this);
    }
    dispose() {
      this.disposed = true;
      return this;
    }
  }

  class FakeCompressor extends FakeNode {
    static override all: FakeCompressor[] = [];
    readonly options: Record<string, unknown>;
    constructor(options: Record<string, unknown>) {
      super(options.context);
      this.options = options;
      FakeCompressor.all.push(this);
    }
  }

  class FakeLimiter extends FakeNode {
    static override all: FakeLimiter[] = [];
    readonly options: Record<string, unknown>;
    constructor(options: Record<string, unknown>) {
      super(options.context);
      this.options = options;
      FakeLimiter.all.push(this);
    }
  }

  type StepCallback = (time: number, step: number) => void;
  type SequenceOptions = {
    callback: StepCallback;
    events: number[];
    subdivision: string;
    context?: unknown;
  };
  /** Takes Tone's positional form (live) and its options form (export, with `context`). */
  class FakeSequence {
    static all: FakeSequence[] = [];
    startedAt: number | null = null;
    disposed = false;
    readonly callback: StepCallback;
    readonly events: number[];
    readonly subdivision: string;
    readonly context: unknown;
    constructor(first: StepCallback | SequenceOptions, events?: number[], subdivision?: string) {
      const options =
        typeof first === "function"
          ? { callback: first, events: events ?? [], subdivision: subdivision ?? "" }
          : first;
      this.callback = options.callback;
      this.events = options.events;
      this.subdivision = options.subdivision;
      this.context = options.context;
      FakeSequence.all.push(this);
    }
    start(time: number) {
      this.startedAt = time;
      return this;
    }
    dispose() {
      this.disposed = true;
      return this;
    }
  }

  const transport = {
    bpm: { value: 120, setValueAtTime: vi.fn<(value: number, time: number) => void>() },
    position: 0 as number | string,
    start: vi.fn<(time: number, offset?: number) => void>(),
    stop: vi.fn<() => void>(),
  };
  const drawQueue: (() => void)[] = [];
  const draw = {
    schedule: vi.fn((callback: () => void, _time: number) => {
      drawQueue.push(callback);
    }),
    cancel: vi.fn(() => {
      drawQueue.length = 0;
    }),
    /** Runs the queued callbacks, as the animation frame would. */
    flush() {
      drawQueue.splice(0).forEach((callback) => callback());
    },
  };
  const clock = { toneNow: 10 };

  /**
   * The AudioContext behind Tone's context: latency fields a browser has, a state, and
   * statechange listeners. `resume()` moves it to `resumeTo` and fires statechange.
   */
  class FakeAudioContext {
    baseLatency?: number;
    outputLatency?: number;
    state = "running";
    resumeTo = "running";
    listeners = new Set<() => void>();
    resume = vi.fn(() => {
      this.setState(this.resumeTo);
      return Promise.resolve();
    });
    setState(next: string) {
      if (next === this.state) return;
      this.state = next;
      this.listeners.forEach((listener) => listener());
    }
    addEventListener(_type: string, listener: () => void) {
      this.listeners.add(listener);
    }
    removeEventListener(_type: string, listener: () => void) {
      this.listeners.delete(listener);
    }
  }
  const context = { raw: new FakeAudioContext() };

  /** The export's OfflineContext: its own Transport and destination, and a fake render. */
  class FakeOfflineContext {
    static all: FakeOfflineContext[] = [];
    disposed = false;
    readonly destination = {};
    readonly transport = {
      bpm: { value: 120 },
      start: vi.fn<(time: number) => void>(),
      stop: vi.fn<(time: number) => void>(),
    };
    constructor(
      readonly channels: number,
      readonly duration: number,
      readonly sampleRate: number,
    ) {
      FakeOfflineContext.all.push(this);
    }
    async render() {
      if (offlineState.hold) await offlineState.hold;
      if (offlineState.fails) throw new Error("render failed");
      const length = Math.round(this.duration * this.sampleRate);
      return {
        numberOfChannels: offlineState.channels ?? this.channels,
        sampleRate: this.sampleRate,
        getChannelData: () => new Float32Array(length),
      };
    }
    dispose() {
      this.disposed = true;
      return this;
    }
  }
  const start = vi.fn(() => Promise.resolve());

  return {
    FakeNode,
    FakePlayer,
    FakeSampler,
    FakeAudioBuffer,
    FakeCompressor,
    FakeLimiter,
    FakeFilter,
    FakeChannel,
    FakeGain,
    FakeReverb,
    FakeFeedbackDelay,
    FakeSequence,
    FakeOfflineContext,
    reverbState,
    offlineState,
    transport,
    draw,
    clock,
    context,
    start,
    failing,
    reset() {
      FakeNode.all = [];
      FakePlayer.all = [];
      FakeSampler.all = [];
      FakeAudioBuffer.all = [];
      FakeCompressor.all = [];
      FakeLimiter.all = [];
      FakeFilter.all = [];
      FakeChannel.all = [];
      FakeGain.all = [];
      FakeReverb.all = [];
      FakeFeedbackDelay.all = [];
      FakeSequence.all = [];
      FakeOfflineContext.all = [];
      reverbState.fails = false;
      offlineState.hold = null;
      offlineState.fails = false;
      offlineState.channels = null;
      failing.clear();
      transport.bpm.value = 120;
      transport.bpm.setValueAtTime.mockClear();
      transport.position = 0;
      transport.start.mockClear();
      transport.stop.mockClear();
      drawQueue.length = 0;
      draw.schedule.mockClear();
      draw.cancel.mockClear();
      clock.toneNow = 10;
      context.raw = new FakeAudioContext();
      start.mockClear();
    },
  };
});

vi.mock("tone", () => ({
  Player: tone.FakePlayer,
  Sampler: tone.FakeSampler,
  ToneAudioBuffer: tone.FakeAudioBuffer,
  Compressor: tone.FakeCompressor,
  Limiter: tone.FakeLimiter,
  Filter: tone.FakeFilter,
  Channel: tone.FakeChannel,
  Gain: tone.FakeGain,
  Reverb: tone.FakeReverb,
  FeedbackDelay: tone.FakeFeedbackDelay,
  Sequence: tone.FakeSequence,
  OfflineContext: tone.FakeOfflineContext,
  getTransport: () => tone.transport,
  getDraw: () => tone.draw,
  getContext: () => ({ state: "running", rawContext: tone.context.raw }),
  now: () => tone.clock.toneNow,
  start: tone.start,
}));

const NOW_MS = 1_000;

function setup() {
  const store = createRoomStore();
  store.getState().enterRoom({ code: "k7x2mq", mode: "jam" });
  const engine = new AudioEngine({ store, now: () => NOW_MS });
  return { store, engine };
}

async function loaded() {
  const ctx = setup();
  await ctx.engine.load();
  const sequence = tone.FakeSequence.all[0]!;
  const player = (id: string) => tone.FakePlayer.all.find((p) => p.url === `/samples/${id}.wav`)!;
  return { ...ctx, sequence, player, chain: (id: string) => chainOf(player(id)) };
}

/** A track's nodes, found by following the player's connections. */
function chainOf(player: InstanceType<typeof tone.FakePlayer>) {
  const filter = player.outputs[0] as InstanceType<typeof tone.FakeFilter>;
  const channel = filter.outputs[0] as InstanceType<typeof tone.FakeChannel>;
  const [, reverbSend, delaySend] = channel.outputs as [
    unknown,
    InstanceType<typeof tone.FakeGain>,
    InstanceType<typeof tone.FakeGain>,
  ];
  return { filter, channel, reverbSend, delaySend };
}

/** Every ramp recorded on any track node so far. */
function rampCount() {
  return [
    ...tone.FakeFilter.all.map((f) => f.frequency.ramps.length),
    ...tone.FakeChannel.all.map((c) => c.volume.ramps.length),
    ...tone.FakeGain.all.map((g) => g.gain.ramps.length),
  ].reduce((a, b) => a + b, 0);
}

beforeEach(() => tone.reset());

describe("AudioEngine.unlock", () => {
  it("starts Tone's audio context", async () => {
    const { engine } = setup();
    await engine.unlock();
    expect(tone.start).toHaveBeenCalledTimes(1);
  });
});

describe("AudioEngine.load", () => {
  it("loads one player per sample and reports progress up to 1", async () => {
    const { engine } = setup();
    const progress: number[] = [];
    await engine.load((fraction) => progress.push(fraction));

    expect(tone.FakePlayer.all.map((p) => p.url)).toEqual(
      TRACK_IDS.map((id) => `/samples/${id}.wav`),
    );
    expect(tone.FakePlayer.all.every((p) => p.connected)).toBe(true);
    expect(progress[0]).toBe(0);
    expect(progress.at(-1)).toBe(1);
    expect(progress).toHaveLength(TRACK_IDS.length + Object.keys(KEYS_PIANO_URLS).length + 1);
    expect([...progress].sort((a, b) => a - b)).toEqual(progress);
  });

  it("builds one 16-step Sequence in 16ths, started at the top of the Transport", async () => {
    const { sequence } = await loaded();
    expect(tone.FakeSequence.all).toHaveLength(1);
    expect(sequence.events).toEqual(Array.from({ length: STEPS }, (_, i) => i));
    expect(sequence.subdivision).toBe("16n");
    expect(sequence.startedAt).toBe(0);
  });

  it("applies the room's tempo to the Transport", async () => {
    const store = createRoomStore();
    store.getState().enterRoom({ code: "k7x2mq", mode: "jam", bpm: 95 });
    await new AudioEngine({ store, now: () => NOW_MS }).load();
    expect(tone.transport.bpm.value).toBe(95);
  });

  it("rejects with a clear error when a sample fails, and keeps nothing", async () => {
    tone.failing.add("/samples/snare.wav");
    const { engine } = setup();

    await expect(engine.load()).rejects.toThrow(
      "Couldn't load the snare sound (/samples/snare.wav).",
    );
    expect(tone.FakePlayer.all.every((p) => p.disposed)).toBe(true);
    expect(tone.FakeSequence.all).toHaveLength(0);

    // "Try again" in the gate loads from scratch.
    tone.failing.clear();
    await engine.load();
    expect(tone.FakeSequence.all).toHaveLength(1);
  });

  it("says when it is loaded and calls onLoaded once, after a successful load (#41)", async () => {
    tone.failing.add("/samples/snare.wav");
    const onLoaded = vi.fn();
    const engine = new AudioEngine({ store: createRoomStore(), now: () => NOW_MS, onLoaded });
    await expect(engine.load()).rejects.toThrow();
    expect(engine.isLoaded()).toBe(false);
    expect(onLoaded).not.toHaveBeenCalled();

    tone.failing.clear();
    await engine.load();
    await engine.load();
    expect(engine.isLoaded()).toBe(true);
    expect(onLoaded).toHaveBeenCalledTimes(1);
  });

  it("resolves at once when already loaded", async () => {
    const { engine } = await loaded();
    const progress: number[] = [];
    await engine.load((fraction) => progress.push(fraction));
    expect(progress).toEqual([1]);
    expect(tone.FakePlayer.all).toHaveLength(TRACK_IDS.length);
    expect(tone.FakeSequence.all).toHaveLength(1);
  });
});

describe("the Sequence callback", () => {
  it("triggers exactly the active tracks at the callback's time", async () => {
    const { store, sequence, player } = await loaded();
    store.getState().toggleStep("main", "kick", 0, "arda");
    store.getState().toggleStep("main", "hat", 0, "emir");
    store.getState().toggleStep("main", "snare", 4, "arda");

    sequence.callback(12.5, 0);

    expect(player("kick").starts).toEqual([12.5]);
    expect(player("hat").starts).toEqual([12.5]);
    for (const id of ["snare", "clap", "bass", "synth"]) expect(player(id).starts).toEqual([]);
  });

  it("reads the latest pattern, not a copy from when it started", async () => {
    const { store, sequence, player } = await loaded();
    sequence.callback(1, 2);
    expect(player("snare").starts).toEqual([]);

    store.getState().toggleStep("main", "snare", 2, "arda");
    sequence.callback(3, 2);
    expect(player("snare").starts).toEqual([3]);

    store.getState().toggleStep("main", "snare", 2, "arda"); // off again
    sequence.callback(5, 2);
    expect(player("snare").starts).toEqual([3]);
  });

  it("plays the active grid and nothing when that grid is missing", async () => {
    const { store, engine, sequence, player } = await loaded();
    store.getState().enterRoom({ code: "abc234", mode: "duel" });
    store.getState().toggleStep("A", "kick", 0, "arda");

    sequence.callback(1, 0); // "main" does not exist in a duel room
    expect(player("kick").starts).toEqual([]);

    engine.setActiveGrid("A");
    sequence.callback(2, 0);
    expect(player("kick").starts).toEqual([2]);
  });

  it("emits the step through the Draw scheduler at the same time", async () => {
    const { engine, sequence } = await loaded();
    const seen: (number | null)[] = [];
    engine.subscribeStep((step) => seen.push(step));

    sequence.callback(7.25, 3);
    expect(tone.draw.schedule).toHaveBeenCalledWith(expect.any(Function), 7.25);
    expect(engine.getStep()).toBeNull(); // not before the frame

    tone.draw.flush();
    expect(engine.getStep()).toBe(3);
    expect(seen).toEqual([3]);
  });
});

describe("AudioEngine.startAt", () => {
  it("starts the Transport at the shared moment (plan §8)", async () => {
    const { engine } = await loaded();
    engine.startAt(NOW_MS + 300);
    expect(tone.transport.start).toHaveBeenLastCalledWith(10 + 0.3);
  });

  it("subtracts the clock offset", async () => {
    const { engine } = await loaded();
    engine.startAt(NOW_MS + 300, 100);
    expect(tone.transport.start.mock.lastCall?.[0]).toBeCloseTo(10.2);
  });

  it("joins a start in the past late, at the loop position it will be in (plan §8)", async () => {
    const { engine } = await loaded();
    engine.startAt(NOW_MS - 5_000);
    // 5.1 s into 2 s bars at 120 BPM → 1.1 s into the loop
    const position = loopPosition(NOW_MS + LATE_JOIN_LEAD_SEC * 1_000, NOW_MS - 5_000, 120);
    expect(position).toBeCloseTo(1.1);
    expect(tone.transport.start).toHaveBeenLastCalledWith(10 + LATE_JOIN_LEAD_SEC, position);
  });

  it("rewinds a running Transport before starting it again", async () => {
    const { engine } = await loaded();
    tone.transport.position = "1:2:0";
    engine.startAt(NOW_MS + 300);
    expect(tone.transport.stop).toHaveBeenCalled();
    expect(tone.transport.position).toBe(0);
  });

  it("does nothing before the samples are loaded", () => {
    const { engine } = setup();
    engine.startAt(NOW_MS + 300);
    expect(tone.transport.start).not.toHaveBeenCalled();
  });
});

describe("AudioEngine.stop", () => {
  it("stops, rewinds, drops queued playhead updates and emits null", async () => {
    const { engine, sequence } = await loaded();
    sequence.callback(1, 5);
    tone.draw.flush();
    const seen: (number | null)[] = [];
    engine.subscribeStep((step) => seen.push(step));
    sequence.callback(2, 6); // queued, not drawn yet
    tone.transport.position = "0:1:2";

    engine.stop();

    expect(tone.transport.stop).toHaveBeenCalled();
    expect(tone.transport.position).toBe(0);
    expect(tone.draw.cancel).toHaveBeenCalled();
    tone.draw.flush();
    expect(engine.getStep()).toBeNull();
    expect(seen).toEqual([null]);
  });
});

describe("AudioEngine.setBpm", () => {
  it("sets the Transport tempo, clamped to the allowed range", async () => {
    const { engine } = await loaded();
    engine.setBpm(100);
    expect(tone.transport.bpm.value).toBe(100);
    engine.setBpm(400);
    expect(tone.transport.bpm.value).toBe(BPM_MAX);
    engine.setBpm(5);
    expect(tone.transport.bpm.value).toBe(BPM_MIN);
    engine.setBpm(Number.NaN);
    expect(tone.transport.bpm.value).toBe(BPM_MIN);
  });

  it("keeps a tempo set before loading and applies it on load", async () => {
    const { engine } = setup();
    engine.setBpm(140);
    expect(tone.transport.bpm.value).toBe(120);
    await engine.load();
    expect(tone.transport.bpm.value).toBe(140);
  });
});

describe("following the room store", () => {
  it("starts on play, stops on stop and follows BPM", async () => {
    const { store } = await loaded();

    // startAt = now(): already due, so a late join just past the top of the loop
    store.getState().receiveTransportStarted({ startAt: NOW_MS, bpm: 120 });
    expect(tone.transport.start.mock.lastCall?.[0]).toBeCloseTo(10 + LATE_JOIN_LEAD_SEC);
    expect(tone.transport.start.mock.lastCall?.[1]).toBeCloseTo(LATE_JOIN_LEAD_SEC);

    store.getState().receiveBpmChanged({ bpm: 90, startAt: null, version: 1 });
    expect(tone.transport.bpm.value).toBe(90);

    tone.transport.stop.mockClear();
    store.getState().receiveTransportStopped();
    expect(tone.transport.stop).toHaveBeenCalled();
    expect(tone.transport.position).toBe(0);
  });

  it("catches up on load when the room is already playing", async () => {
    const { store, engine } = setup();
    store.getState().receiveTransportStarted({ startAt: NOW_MS, bpm: 120 });
    expect(tone.transport.start).not.toHaveBeenCalled();
    await engine.load();
    expect(tone.transport.start).toHaveBeenCalledTimes(1);
  });
});

describe("in sync across devices (#30)", () => {
  /** An engine whose clock offset the test controls; server time = NOW_MS + offset. */
  function syncedSetup(offset: { value: number }) {
    const store = createRoomStore();
    store.getState().enterRoom({ code: "k7x2mq", mode: "jam" });
    const engine = new AudioEngine({ store, now: () => NOW_MS, getOffset: () => offset.value });
    return { store, engine };
  }
  async function syncedLoaded(offset: { value: number }) {
    const ctx = syncedSetup(offset);
    await ctx.engine.load();
    return ctx;
  }
  const started = () => tone.transport.start.mock.lastCall;

  it("starts at the shared moment with a positive or negative offset", async () => {
    const ahead = { value: 500 };
    const a = await syncedLoaded(ahead);
    // The server's clock is 500 ms ahead: its NOW + 800 is our NOW + 300.
    a.store.getState().receiveTransportStarted({ startAt: NOW_MS + 800, bpm: 120 });
    expect(started()?.[0]).toBeCloseTo(10.3);
    expect(started()?.[1]).toBeUndefined();

    const behind = { value: -400 };
    const b = await syncedLoaded(behind);
    b.engine.startAt(NOW_MS - 100);
    expect(started()?.[0]).toBeCloseTo(10.3);
  });

  it("starts on time when the moment is at least the minimum lead ahead", async () => {
    const { engine } = await syncedLoaded({ value: 0 });
    engine.startAt(NOW_MS + MIN_START_LEAD_SEC * 1_000);
    expect(started()).toEqual([10 + MIN_START_LEAD_SEC]);
  });

  it("joins late exactly on a loop boundary at position 0", async () => {
    const offset = { value: 250 };
    const { engine } = await syncedLoaded(offset);
    // Server time at the late start is exactly one 4 s (32-step) loop after startAt.
    const serverThen = NOW_MS + offset.value + LATE_JOIN_LEAD_SEC * 1_000;
    engine.startAt(serverThen - 4_000);
    expect(started()).toEqual([10 + LATE_JOIN_LEAD_SEC, 0]);
  });

  it("joins a room that is already playing at the right position when load() finishes", async () => {
    const offset = { value: -1_000 };
    const { store, engine } = syncedSetup(offset);
    const startAt = NOW_MS + offset.value - 5_000; // 5 s ago: past one 4 s loop
    store.getState().receiveTransportStarted({ startAt, bpm: 120 });
    expect(tone.transport.start).not.toHaveBeenCalled();

    await engine.load();
    const expected = loopPosition(NOW_MS + offset.value + LATE_JOIN_LEAD_SEC * 1_000, startAt, 120);
    expect(expected).toBeCloseTo(1.1);
    expect(tone.transport.start).toHaveBeenCalledTimes(1);
    expect(started()?.[0]).toBeCloseTo(10 + LATE_JOIN_LEAD_SEC);
    expect(started()?.[1]).toBeCloseTo(expected);
  });

  it("schedules a BPM change at the bar boundary without stopping or restarting", async () => {
    const offset = { value: 200 };
    const { store } = await syncedLoaded(offset);
    store.getState().receiveTransportStarted({ startAt: NOW_MS + offset.value - 700, bpm: 120 });
    tone.transport.start.mockClear();
    tone.transport.stop.mockClear();

    // The next bar (server time) is 1.3 s from now on our clock: Tone time 11.3.
    const boundary = NOW_MS + offset.value + 1_300;
    store.getState().receiveBpmChanged({ bpm: 90, startAt: boundary, version: 1 });

    expect(tone.transport.start).not.toHaveBeenCalled();
    expect(tone.transport.stop).not.toHaveBeenCalled();
    expect(tone.transport.bpm.value).toBe(120); // the old tempo plays until the bar
    expect(tone.transport.bpm.setValueAtTime).toHaveBeenCalledTimes(1);
    const [bpm, at] = tone.transport.bpm.setValueAtTime.mock.lastCall!;
    expect(bpm).toBe(90);
    expect(at).toBeCloseTo(11.3);
    const delay = tone.FakeFeedbackDelay.all[0]!.delayTime.ramps.at(-1)!;
    expect(delay.value).toBeCloseTo(eighthNoteSec(90));
    expect(delay.startTime).toBeCloseTo(11.3);

    // transport-stopped still stops
    store.getState().receiveTransportStopped();
    expect(tone.transport.stop).toHaveBeenCalled();
  });

  it("only sets the BPM while stopped", async () => {
    const { store } = await syncedLoaded({ value: 0 });
    store.getState().receiveBpmChanged({ bpm: 90, startAt: null, version: 1 });
    expect(tone.transport.bpm.value).toBe(90);
    expect(tone.transport.bpm.setValueAtTime).not.toHaveBeenCalled();
    expect(tone.transport.start).not.toHaveBeenCalled();
    expect(tone.transport.stop).not.toHaveBeenCalled();
  });

  it("doesn't restart for a re-sync or a repeated transport-started; the next start uses the new offset", async () => {
    const offset = { value: 0 };
    const { store, engine } = await syncedLoaded(offset);
    store.getState().receiveTransportStarted({ startAt: NOW_MS + 300, bpm: 120 });
    tone.transport.start.mockClear();
    tone.transport.stop.mockClear();

    offset.value = 150; // a later clock sync round
    store.getState().receiveTransportStarted({ startAt: NOW_MS + 300, bpm: 120 });
    store.getState().toggleStep("main", "kick", 0, "me");
    expect(tone.transport.start).not.toHaveBeenCalled();
    expect(tone.transport.stop).not.toHaveBeenCalled();

    engine.startAt(NOW_MS + 650);
    expect(started()?.[0]).toBeCloseTo(10.5);
  });
});

describe("sync diagnostics (#31)", () => {
  function diagSetup(offset: number) {
    const store = createRoomStore();
    store.getState().enterRoom({ code: "k7x2mq", mode: "jam" });
    const engine = new AudioEngine({ store, now: () => NOW_MS, getOffset: () => offset });
    return { store, engine };
  }
  async function diagLoaded(offset: number) {
    const ctx = diagSetup(offset);
    await ctx.engine.load();
    return { ...ctx, sequence: tone.FakeSequence.all[0]! };
  }

  it("is empty before any start", () => {
    const { engine } = diagSetup(0);
    expect(engine.getSyncStats()).toEqual({
      start: null,
      firstStep: null,
      baseLatencySec: null,
      outputLatencySec: null,
    });
  });

  it("records an on-time start: startAt, offset, planned time, no late join", async () => {
    Object.assign(tone.context.raw, { baseLatency: 0.005, outputLatency: 0.02 });
    const { engine } = await diagLoaded(200);
    const listener = vi.fn();
    engine.subscribeSyncStats(listener);
    engine.startAt(NOW_MS + 200 + 300); // server NOW + 300: Tone 10.3
    expect(listener).toHaveBeenCalledTimes(1);
    const stats = engine.getSyncStats();
    expect(stats.start).toMatchObject({
      startAtMs: NOW_MS + 500,
      offsetMs: 200,
      bpm: 120,
      lateJoin: false,
      positionSec: 0,
    });
    expect(stats.start?.plannedToneSec).toBeCloseTo(10.3);
    expect(stats.start?.plannedServerMs).toBeCloseTo(NOW_MS + 500);
    expect(stats.firstStep).toBeNull();
    expect(stats).toMatchObject({ baseLatencySec: 0.005, outputLatencySec: 0.02 });
  });

  it("records a late join with its loop position", async () => {
    const { engine } = await diagLoaded(-1_000);
    const startAt = NOW_MS - 1_000 - 5_000; // 5 s ago: past one 4 s loop
    engine.startAt(startAt);
    const { start } = engine.getSyncStats();
    expect(start?.lateJoin).toBe(true);
    expect(start?.positionSec).toBeCloseTo(1.1);
    expect(start?.positionSec).toBe(tone.transport.start.mock.lastCall?.[1]);
    expect(start?.plannedToneSec).toBeCloseTo(10 + LATE_JOIN_LEAD_SEC);
    expect(start?.plannedServerMs).toBeCloseTo(startAt + 5_100);
  });

  it("measures only the first step after a start, against the shared grid", async () => {
    const { engine, sequence } = await diagLoaded(200);
    engine.startAt(NOW_MS + 200 + 300);
    // Tone calls back ahead of time with step 0 scheduled at 10.304 s (4 ms late).
    sequence.callback(10.304, 0);
    const first = engine.getSyncStats().firstStep;
    expect(first?.step).toBe(0);
    expect(first?.actualServerMs).toBeCloseTo(NOW_MS + 200 + 304);
    expect(first?.expectedServerMs).toBe(NOW_MS + 500);
    expect(first?.errorMs).toBeCloseTo(4);

    const stats = engine.getSyncStats();
    sequence.callback(10.429, 1);
    sequence.callback(10.554, 2);
    expect(engine.getSyncStats()).toBe(stats); // later steps are not measured
  });

  it("compares a late join's first step with its grid line", async () => {
    const { engine, sequence } = await diagLoaded(0);
    engine.startAt(NOW_MS - 5_000); // position 1.1 s: next step is 9 at 1.125 s
    sequence.callback(10 + LATE_JOIN_LEAD_SEC + 0.025, 9);
    const first = engine.getSyncStats().firstStep;
    expect(first?.expectedServerMs).toBe(NOW_MS - 5_000 + 4_000 + 9 * 125);
    expect(first?.errorMs).toBeCloseTo(0);
  });

  it("a new start resets the measurement; stop cancels it", async () => {
    const { engine, sequence } = await diagLoaded(0);
    engine.startAt(NOW_MS + 300);
    sequence.callback(10.3, 0);
    expect(engine.getSyncStats().firstStep).not.toBeNull();

    engine.startAt(NOW_MS + 600);
    expect(engine.getSyncStats().firstStep).toBeNull();
    expect(engine.getSyncStats().start?.startAtMs).toBe(NOW_MS + 600);
    sequence.callback(10.62, 0);
    expect(engine.getSyncStats().firstStep?.errorMs).toBeCloseTo(20);

    engine.startAt(NOW_MS + 900);
    engine.stop();
    const stopped = engine.getSyncStats();
    sequence.callback(10.9, 0);
    expect(engine.getSyncStats()).toBe(stopped);
    expect(stopped.firstStep).toBeNull();
  });

  it("reports latencies the browser lacks as unavailable", async () => {
    Object.assign(tone.context.raw, { baseLatency: 0.01 });
    const { engine } = await diagLoaded(0);
    engine.startAt(NOW_MS + 300);
    expect(engine.getSyncStats()).toMatchObject({ baseLatencySec: 0.01, outputLatencySec: null });
  });

  it("changes no playback: the same Transport start with or without a listener", async () => {
    const { engine } = await diagLoaded(0);
    engine.startAt(NOW_MS + 300);
    const without = tone.transport.start.mock.lastCall;
    engine.subscribeSyncStats(() => {});
    engine.startAt(NOW_MS + 300);
    expect(tone.transport.start.mock.lastCall).toEqual(without);
  });
});

describe("AudioEngine.dispose", () => {
  it("unsubscribes from the store and releases every Tone node", async () => {
    const { store, engine, sequence } = await loaded();
    const seen: (number | null)[] = [];
    engine.subscribeStep((step) => seen.push(step));
    sequence.callback(1, 2);
    tone.draw.flush();

    engine.dispose();

    expect(sequence.disposed).toBe(true);
    expect(tone.FakePlayer.all.every((p) => p.disposed)).toBe(true);
    expect(engine.getStep()).toBeNull();
    expect(seen).toEqual([2, null]);

    tone.transport.start.mockClear();
    store.getState().receiveTransportStarted({ startAt: NOW_MS, bpm: 120 });
    store.getState().receiveBpmChanged({ bpm: 150, startAt: null, version: 1 });
    expect(tone.transport.start).not.toHaveBeenCalled();
    expect(tone.transport.bpm.value).not.toBe(150);
  });
});

describe("track chains (#14)", () => {
  it("builds each track's chain once: player → filter → channel → master, with post-fader sends", async () => {
    const { chain, player } = await loaded();
    const [reverb] = tone.FakeReverb.all;
    const [delay] = tone.FakeFeedbackDelay.all;
    const [compressor] = tone.FakeCompressor.all;
    const [limiter] = tone.FakeLimiter.all;

    for (const id of TRACK_IDS) {
      const { filter, channel, reverbSend, delaySend } = chain(id);
      expect(player(id).outputs).toEqual([filter]);
      expect(filter.type).toBe("lowpass");
      expect(filter.outputs).toEqual([channel]);
      expect(channel.outputs).toEqual([compressor, reverbSend, delaySend]);
      expect(reverbSend.outputs).toEqual([reverb]);
      expect(delaySend.outputs).toEqual([delay]);
    }
    expect(reverb!.outputs).toEqual([compressor]);
    expect(delay!.outputs).toEqual([compressor]);
    expect(compressor!.outputs).toEqual([limiter]);
    expect(limiter!.toMaster).toBe(true);
  });

  it("shares ONE reverb and ONE delay, fully wet, the delay synced to an eighth note", async () => {
    await loaded();
    expect(tone.FakeReverb.all).toHaveLength(1);
    expect(tone.FakeFeedbackDelay.all).toHaveLength(1);
    expect(tone.FakeReverb.all[0]!.options.wet).toBe(1);
    expect(tone.FakeFeedbackDelay.all[0]!.options.wet).toBe(1);
    expect(tone.FakeFeedbackDelay.all[0]!.delayTime.value).toBe(eighthNoteSec(120));
  });

  it("creates no node while the sequence plays", async () => {
    const { store, sequence } = await loaded();
    for (const id of TRACK_IDS) {
      for (let step = 0; step < STEPS; step++) store.getState().toggleStep("main", id, step, "me");
    }
    const nodes = tone.FakeNode.all.length;
    for (let i = 0; i < 4 * STEPS; i++) sequence.callback(i * 0.125, i % STEPS);

    expect(tone.FakePlayer.all[0]!.starts).toHaveLength(4 * STEPS);
    expect(tone.FakeNode.all).toHaveLength(nodes);
    // One mix chain per drum track plus the keys track (#121).
    expect(tone.FakeFilter.all).toHaveLength(MIX_TRACK_IDS.length);
    expect(tone.FakeChannel.all).toHaveLength(MIX_TRACK_IDS.length);
    expect(tone.FakeGain.all).toHaveLength(2 * MIX_TRACK_IDS.length);
  });

  it("builds with the mix the room already has", async () => {
    const { store, engine } = setup();
    store.getState().setTrack("main", "kick", { volume: -6, muted: true });
    store.getState().setTrack("main", "kick", { effects: { filterFreq: 900, reverbWet: 0.4 } });
    await engine.load();

    const kick = chainOf(tone.FakePlayer.all.find((p) => p.url === "/samples/kick.wav")!);
    expect(kick.channel.volume.value).toBe(-6);
    expect(kick.channel.mute).toBe(true);
    expect(kick.filter.frequency.value).toBe(900);
    expect(kick.reverbSend.gain.value).toBe(0.4);
    expect(kick.delaySend.gain.value).toBe(0);
  });
});

describe("AudioEngine.setTrack", () => {
  it("ramps only the node of each given field", async () => {
    const { engine, chain } = await loaded();
    const kick = chain("kick");

    engine.setTrack("kick", { effects: { reverbWet: 0.5 } });
    expect(kick.reverbSend.gain.ramps).toEqual([{ value: 0.5, time: MIX_RAMP_SEC }]);
    expect(rampCount()).toBe(1);

    engine.setTrack("kick", { volume: -12 });
    expect(kick.channel.volume.ramps).toEqual([{ value: -12, time: MIX_RAMP_SEC }]);

    engine.setTrack("kick", { effects: { filterFreq: 2_000 } });
    expect(kick.filter.frequency.ramps).toEqual([{ value: 2_000, time: MIX_RAMP_SEC }]);

    engine.setTrack("kick", { effects: { delayWet: 0.25 } });
    expect(kick.delaySend.gain.ramps).toEqual([{ value: 0.25, time: MIX_RAMP_SEC }]);
    expect(rampCount()).toBe(4);
    expect(chain("snare").channel.volume.ramps).toEqual([]);
  });

  it("clamps to the shared ranges", async () => {
    const { engine, chain } = await loaded();
    const hat = chain("hat");
    engine.setTrack("hat", { volume: 20, effects: { filterFreq: 10, reverbWet: 2, delayWet: -1 } });

    expect(hat.channel.volume.value).toBe(6);
    expect(hat.filter.frequency.value).toBe(80);
    expect(hat.reverbSend.gain.value).toBe(1);
    expect(hat.delaySend.gain.value).toBe(0);

    engine.setTrack("hat", { volume: Number.NaN });
    expect(hat.channel.volume.value).toBe(0);
  });

  it("mutes through the channel, and a volume change while muted waits for unmute", async () => {
    const { engine, chain } = await loaded();
    const clap = chain("clap");

    engine.setTrack("clap", { muted: true });
    expect(clap.channel.mute).toBe(true);

    engine.setTrack("clap", { volume: -10 });
    expect(clap.channel.volume.ramps).toEqual([]); // a ramp would unmute a Tone channel

    engine.setTrack("clap", { muted: false });
    expect(clap.channel.mute).toBe(false);
    expect(clap.channel.volume.ramps).toEqual([{ value: -10, time: MIX_RAMP_SEC }]);
  });

  it("ignores an unknown track id", async () => {
    const { engine } = await loaded();
    expect(() => engine.setTrack("cowbell", { volume: -3 })).not.toThrow();
    expect(rampCount()).toBe(0);
  });

  it("keeps values set before load() and builds with them", async () => {
    const { engine } = setup();
    engine.setTrack("snare", { volume: -12, effects: { delayWet: 0.3 } });
    expect(tone.FakeNode.all).toHaveLength(0);

    await engine.load();
    const snare = chainOf(tone.FakePlayer.all.find((p) => p.url === "/samples/snare.wav")!);
    expect(snare.channel.volume.value).toBe(-12);
    expect(snare.delaySend.gain.value).toBe(0.3);
  });
});

describe("following the room's mix", () => {
  it("applies a store setTrack on the active grid, and nothing on a step toggle", async () => {
    const { store, chain } = await loaded();
    store.getState().toggleStep("main", "hat", 3, "me");
    expect(rampCount()).toBe(0);

    store.getState().setTrack("main", "hat", { effects: { delayWet: 0.6 } });
    expect(chain("hat").delaySend.gain.ramps).toEqual([{ value: 0.6, time: MIX_RAMP_SEC }]);
    expect(rampCount()).toBe(1);

    store.getState().setTrack("main", "bass", { muted: true });
    expect(chain("bass").channel.mute).toBe(true);
  });

  it("ignores a change on a grid that is not active, until that grid is made active", async () => {
    const { store, engine, chain } = await loaded();
    store.getState().enterRoom({ code: "abc234", mode: "duel" });
    engine.setActiveGrid("A");
    const before = rampCount();

    store.getState().setTrack("B", "kick", { volume: -20 });
    expect(rampCount()).toBe(before);
    expect(chain("kick").channel.volume.value).toBe(0);

    engine.setActiveGrid("B");
    expect(chain("kick").channel.volume.value).toBe(-20);
  });

  it("updates the delay time with the tempo", async () => {
    const { engine } = await loaded();
    engine.setBpm(60);
    expect(tone.FakeFeedbackDelay.all[0]!.delayTime.ramps.at(-1)).toEqual({
      value: eighthNoteSec(60),
      time: MIX_RAMP_SEC,
    });
  });
});

describe("disposing every node (#14)", () => {
  it("dispose() releases players, filters, channels, sends, reverb and delay", async () => {
    const { engine } = await loaded();
    engine.dispose();
    expect(tone.FakeNode.all.length).toBeGreaterThan(0);
    expect(tone.FakeNode.all.every((node) => node.disposed)).toBe(true);
  });

  it("a failed sample load disposes every node", async () => {
    tone.failing.add("/samples/bass.wav");
    const { engine } = setup();
    await expect(engine.load()).rejects.toThrow(/bass/);
    expect(tone.FakeNode.all.every((node) => node.disposed)).toBe(true);
  });

  it("a reverb that fails to build rejects and disposes every node", async () => {
    tone.reverbState.fails = true;
    const { engine } = setup();
    await expect(engine.load()).rejects.toThrow("Couldn't prepare the reverb.");
    expect(tone.FakeNode.all.every((node) => node.disposed)).toBe(true);
    expect(tone.FakeSequence.all).toHaveLength(0);
  });
});

describe("resuming the audio context (#32)", () => {
  /** A page whose visibility the test flips, and a window that gets pageshow. */
  function fakePage() {
    const listeners = new Map<string, Set<() => void>>();
    const target = {
      addEventListener: (type: string, fn: () => void) => {
        listeners.set(type, (listeners.get(type) ?? new Set()).add(fn));
      },
      removeEventListener: (type: string, fn: () => void) => {
        listeners.get(type)?.delete(fn);
      },
    };
    const page = { hidden: false };
    const dispatch = (type: string) => [...(listeners.get(type) ?? [])].forEach((fn) => fn());
    return {
      doc: {
        ...target,
        get hidden() {
          return page.hidden;
        },
      },
      win: target,
      dispatch,
      count: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0),
      setHidden(hidden: boolean) {
        page.hidden = hidden;
        dispatch("visibilitychange");
      },
    };
  }

  async function resumeSetup() {
    const page = fakePage();
    const store = createRoomStore();
    store.getState().enterRoom({ code: "k7x2mq", mode: "jam" });
    const engine = new AudioEngine({ store, now: () => NOW_MS, doc: page.doc, win: page.win });
    await engine.load();
    return { page, store, engine, raw: tone.context.raw };
  }

  /** Hide the tab, let Safari suspend the context, and come back. */
  async function hideAndReturn({ page, raw }: Awaited<ReturnType<typeof resumeSetup>>) {
    page.setHidden(true);
    raw.setState("suspended");
    page.setHidden(false);
    await Promise.resolve();
  }

  it("watches the context only from load() on, once", async () => {
    const page = fakePage();
    const store = createRoomStore();
    const engine = new AudioEngine({ store, now: () => NOW_MS, doc: page.doc, win: page.win });
    expect(page.count()).toBe(0);
    await engine.load();
    const listeners = page.count();
    expect(listeners).toBeGreaterThan(0);
    await engine.load();
    expect(page.count()).toBe(listeners);
    expect(tone.context.raw.listeners.size).toBe(1);
  });

  it("re-aligns a playing room with startAt(transport.startAt) after a resume", async () => {
    const ctx = await resumeSetup();
    const startAt = NOW_MS - 3_000;
    ctx.store.getState().receiveTransportStarted({ startAt, bpm: 120 });
    tone.transport.start.mockClear();
    tone.transport.stop.mockClear();

    await hideAndReturn(ctx);

    expect(ctx.raw.resume).toHaveBeenCalledTimes(1);
    expect(tone.transport.stop).toHaveBeenCalled();
    expect(tone.transport.start).toHaveBeenCalledTimes(1);
    const position = loopPosition(NOW_MS + LATE_JOIN_LEAD_SEC * 1_000, startAt, 120);
    expect(tone.transport.start.mock.lastCall?.[0]).toBeCloseTo(10 + LATE_JOIN_LEAD_SEC);
    expect(tone.transport.start.mock.lastCall?.[1]).toBeCloseTo(position);
    expect(ctx.engine.getSyncStats().start?.startAtMs).toBe(startAt);
    expect(ctx.engine.getAudioState()).toBe("running");
  });

  it("re-aligns a reveal, not the store's transport, after a resume (#40)", async () => {
    const ctx = await resumeSetup();
    ctx.store.getState().receiveTransportStarted({ startAt: NOW_MS - 9_000, bpm: 120 });
    const startAt = NOW_MS - 1_000;
    const grid = createEmptyGrid();
    ctx.engine.playReveal({ side: "B", grid, bpm: 120, startAt, loops: 2 });
    tone.transport.start.mockClear();

    await hideAndReturn(ctx);

    expect(tone.transport.start).toHaveBeenCalledTimes(1);
    expect(tone.transport.start.mock.lastCall?.[0]).toBeCloseTo(10 + LATE_JOIN_LEAD_SEC);
    expect(tone.transport.start.mock.lastCall?.[1]).toBeCloseTo(1 + LATE_JOIN_LEAD_SEC);
    expect(ctx.engine.getSyncStats().start?.startAtMs).toBe(startAt);
  });

  it("does not restart a stopped room after a resume", async () => {
    const ctx = await resumeSetup();
    await hideAndReturn(ctx);
    expect(ctx.raw.resume).toHaveBeenCalledTimes(1);
    expect(tone.transport.start).not.toHaveBeenCalled();
  });

  it("does nothing when the tab comes back with the context still running", async () => {
    const ctx = await resumeSetup();
    ctx.store.getState().receiveTransportStarted({ startAt: NOW_MS + 300, bpm: 120 });
    tone.transport.start.mockClear();
    ctx.page.setHidden(true);
    ctx.page.setHidden(false);
    await Promise.resolve();
    expect(ctx.raw.resume).not.toHaveBeenCalled();
    expect(tone.transport.start).not.toHaveBeenCalled();
  });

  it("signals needs-gesture, and resume() inside the tap restores running and re-aligns", async () => {
    const ctx = await resumeSetup();
    ctx.store.getState().receiveTransportStarted({ startAt: NOW_MS - 3_000, bpm: 120 });
    tone.transport.start.mockClear();
    const listener = vi.fn();
    ctx.engine.subscribeAudioState(listener);
    ctx.raw.resumeTo = "suspended"; // iOS: no resume without a gesture

    await hideAndReturn(ctx);
    await Promise.resolve();
    expect(ctx.engine.getAudioState()).toBe("needs-gesture");
    expect(listener).toHaveBeenCalled();
    expect(tone.transport.start).not.toHaveBeenCalled();

    ctx.raw.resumeTo = "running";
    ctx.engine.resume();
    expect(ctx.raw.resume).toHaveBeenCalledTimes(2); // synchronously, inside the click
    expect(ctx.engine.getAudioState()).toBe("running");
    expect(tone.transport.start).toHaveBeenCalledTimes(1);
  });

  it("pageshow (back/forward cache) resumes too", async () => {
    const ctx = await resumeSetup();
    ctx.raw.setState("interrupted"); // visible, so it resumes at once
    expect(ctx.raw.resume).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    ctx.raw.state = "suspended"; // quietly suspended again, as a restored page can be
    ctx.page.dispatch("pageshow");
    expect(ctx.raw.resume).toHaveBeenCalledTimes(2);
  });

  it("dispose() stops the watcher", async () => {
    const ctx = await resumeSetup();
    ctx.engine.dispose();
    expect(ctx.page.count()).toBe(0);
    expect(ctx.raw.listeners.size).toBe(0);
    await hideAndReturn(ctx);
    expect(ctx.raw.resume).not.toHaveBeenCalled();
  });
});

describe("the keys track (#121, plan §2.4)", () => {
  type Store = ReturnType<typeof setup>["store"];
  const keysTrack = (notes: { step: number; pitch: number }[], muted = false) => ({
    id: "keys",
    notes: notes.map((n) => ({ ...n, by: "arda" })),
    volume: -3,
    muted,
    effects: { filterFreq: 9_000, reverbWet: 0.3, delayWet: 0 },
  });
  /** The store fills keys from the server in #122; tests put it in place directly. */
  function setKeys(store: Store, keys: ReturnType<typeof keysTrack>) {
    const { grids } = store.getState();
    store.setState({ grids: { ...grids, main: { ...grids.main!, keys } } });
  }
  const synth = () => tone.FakeSampler.all[0]!;
  const keysChain = () => {
    const filter = synth().outputs[0] as InstanceType<typeof tone.FakeFilter>;
    const channel = filter.outputs[0] as InstanceType<typeof tone.FakeChannel>;
    const [, reverbSend, delaySend] = channel.outputs as [
      unknown,
      InstanceType<typeof tone.FakeGain>,
      InstanceType<typeof tone.FakeGain>,
    ];
    return { filter, channel, reverbSend, delaySend };
  };

  it("builds one multi-sample piano Sampler through its own filter, channel and sends into master", async () => {
    await loaded();
    expect(tone.FakeSampler.all).toHaveLength(1);
    expect(Object.keys(synth().urls)).toEqual(Object.keys(KEYS_PIANO_URLS));
    const chain = keysChain();
    expect(chain.channel.connected).toBe(true);
    expect(chain.channel.outputs).toContain(tone.FakeCompressor.all[0]);
    expect(tone.FakeCompressor.all[0]!.outputs).toContain(tone.FakeLimiter.all[0]);
    expect(tone.FakeLimiter.all[0]!.connected).toBe(true);
    expect(tone.FakeReverb.all[0]).toBeDefined();
    expect(chain.reverbSend.outputs).toContain(tone.FakeReverb.all[0]);
    expect(chain.delaySend.outputs).toContain(tone.FakeFeedbackDelay.all[0]);
  });

  it("plays a step's notes as one chord at the callback's time, in Hz", async () => {
    const { store, sequence } = await loaded();
    setKeys(
      store,
      keysTrack([
        { step: 0, pitch: 64 },
        { step: 0, pitch: 60 },
        { step: 3, pitch: 69 },
      ]),
    );

    sequence.callback(12.5, 0);
    sequence.callback(13, 1);
    sequence.callback(13.5, 3);

    expect(synth().triggers).toHaveLength(2);
    const [chord, single] = synth().triggers;
    expect(chord!.time).toBe(12.5);
    expect((chord!.notes as number[]).map((hz) => Math.round(hz * 100) / 100)).toEqual([
      261.63, 329.63,
    ]);
    expect(single).toMatchObject({ notes: [440], time: 13.5 });
  });

  it("follows the keys mix from the store like a drum track", async () => {
    const { store } = await loaded();
    setKeys(store, keysTrack([], true));
    expect(keysChain().channel.mute).toBe(true);
    expect(keysChain().filter.frequency.value).toBe(9_000);
    expect(keysChain().reverbSend.gain.value).toBe(0.3);
  });

  it("takes set-track patches for 'keys'", async () => {
    const { engine } = await loaded();
    engine.setTrack("keys", { effects: { delayWet: 0.5 } });
    expect(keysChain().delaySend.gain.value).toBe(0.5);
  });

  it("previews a note now, and not while muted or before load", async () => {
    const early = setup();
    early.engine.previewNote(60);
    expect(tone.FakeSampler.all).toHaveLength(0);

    const { engine } = await loaded();
    tone.clock.toneNow = 42;
    engine.previewNote(69);
    expect(synth().triggers).toEqual([{ notes: 440, duration: KEYS_PREVIEW_SEC, time: 42 }]);

    engine.setTrack("keys", { muted: true });
    engine.previewNote(69);
    expect(synth().triggers).toHaveLength(1);
  });
});

describe("playReveal (#40, plan §6.5, §6.6)", () => {
  /** 120 BPM: a 4 s (32-step) loop, 0.125 s steps. Tone's clock starts at 10 s (the fake's). */
  const STEP_SEC = 0.125;

  /** A revealed grid: the given drum steps, optional muted tracks and keys notes. */
  function revealGrid(
    steps: Partial<Record<(typeof TRACK_IDS)[number], number[]>>,
    { muted = [] as string[], notes = [] as { step: number; pitch: number }[] } = {},
  ): Grid {
    const grid = createEmptyGrid();
    for (const track of grid.tracks) {
      for (const step of steps[track.id] ?? []) track.pattern[step] = "arda";
      track.muted = muted.includes(track.id);
    }
    grid.keys.notes = notes.map((n) => ({ ...n, by: "arda" }));
    return grid;
  }

  const reveal = (overrides: Partial<RevealPlayPayload> = {}): RevealPlayPayload => ({
    side: "A",
    grid: revealGrid({ kick: [...Array(STEPS).keys()] }),
    bpm: 120,
    startAt: NOW_MS + 300,
    loops: 2,
    ...overrides,
  });

  /** A loaded engine on a duel room whose wall and Tone clocks the test moves together. */
  async function revealSetup(offset = 0) {
    const clock = { ms: NOW_MS };
    const store = createRoomStore();
    store.getState().enterRoom({ code: "abc234", mode: "duel" });
    const engine = new AudioEngine({ store, now: () => clock.ms, getOffset: () => offset });
    engine.setActiveGrid("A");
    await engine.load();
    const sequence = tone.FakeSequence.all[0]!;
    const player = (id: string) => tone.FakePlayer.all.find((p) => p.url === `/samples/${id}.wav`)!;
    /** Moves both clocks forward by `sec`. */
    const advance = (sec: number) => {
      clock.ms += sec * 1000;
      tone.clock.toneNow += sec;
    };
    /**
     * Calls the Sequence for `count` steps from `fromSec`, as the Transport would, flushing
     * the Draw queue after each step when `draw` is set.
     */
    const drive = (fromSec: number, count: number, { firstStep = 0, draw = false } = {}) => {
      for (let k = 0; k < count; k++) {
        sequence.callback(fromSec + k * STEP_SEC, (firstStep + k) % STEPS);
        if (draw) tone.draw.flush();
      }
    };
    return { store, engine, sequence, player, advance, drive };
  }

  it("does nothing before load()", () => {
    const { engine } = setup();
    engine.playReveal(reveal());
    expect(tone.transport.start).not.toHaveBeenCalled();
    expect(engine.getReveal()).toBeNull();
  });

  it("plays the revealed grid, not the store grid", async () => {
    const { store, player, drive, engine } = await revealSetup();
    for (let step = 0; step < STEPS; step++) store.getState().toggleStep("A", "kick", step, "me");
    const grid = revealGrid({ snare: [0, 8] }, { notes: [{ step: 4, pitch: 69 }] });

    engine.playReveal(reveal({ grid, loops: 1 }));
    drive(10.3, STEPS);

    expect(player("kick").starts).toEqual([]);
    expect(player("snare").starts).toEqual([10.3, 11.3]);
    const synth = tone.FakeSampler.all[0]!;
    expect(synth.triggers).toEqual([expect.objectContaining({ notes: [440], time: 10.8 })]);
  });

  it.each([0, 250, -250])(
    "starts the Transport at the shared moment with offset %i ms, at the reveal's bpm",
    async (offset) => {
      const { engine } = await revealSetup(offset);
      engine.playReveal(reveal({ startAt: NOW_MS + 600, bpm: 95 }));
      expect(tone.transport.start).toHaveBeenCalledTimes(1);
      expect(tone.transport.start.mock.lastCall?.[0]).toBeCloseTo(10 + (600 - offset) / 1000);
      expect(tone.transport.start.mock.lastCall?.[1]).toBeUndefined();
      expect(tone.transport.bpm.value).toBe(95);
    },
  );

  it("ignores a reveal with an invalid bpm or loop count", async () => {
    const { engine } = await revealSetup();
    engine.playReveal(reveal({ bpm: Number.NaN }));
    engine.playReveal(reveal({ loops: 0 }));
    engine.playReveal(reveal({ loops: 1.5 }));
    expect(tone.transport.start).not.toHaveBeenCalled();
  });

  it.each([1, 2])("sounds on exactly loops × STEPS steps (loops = %i)", async (loops) => {
    const { engine, player, drive } = await revealSetup();
    engine.playReveal(reveal({ loops }));
    // Four steps before the window (as if the Transport ran early), the window, and after.
    drive(10.3 - 4 * STEP_SEC, 4 + 2 * loops * STEPS);

    const kicks = player("kick").starts;
    expect(kicks).toHaveLength(loops * STEPS);
    expect(kicks[0]).toBeCloseTo(10.3);
    expect(kicks.at(-1)).toBeCloseTo(10.3 + (loops * STEPS - 1) * STEP_SEC);
  });

  it("joins late in loop 2 and plays only the remaining steps", async () => {
    const { engine, player, drive } = await revealSetup();
    engine.playReveal(reveal({ startAt: NOW_MS - 4_500 })); // 4.6 s in when it starts
    expect(tone.transport.start.mock.lastCall?.[0]).toBeCloseTo(10 + LATE_JOIN_LEAD_SEC);
    expect(tone.transport.start.mock.lastCall?.[1]).toBeCloseTo(4.5 + LATE_JOIN_LEAD_SEC);

    // The reveal's step 0 sits at 10.1 - 4.6 = 5.5 s; the next step after 4.6 s is #37.
    drive(5.5 + 37 * STEP_SEC, 30, { firstStep: 37 % STEPS, draw: true });
    expect(player("kick").starts).toHaveLength(2 * STEPS - 37);
    expect(player("kick").starts[0]).toBeCloseTo(5.5 + 37 * STEP_SEC);
  });

  it("shows loop 2 at the right step after a late join", async () => {
    const { engine, drive } = await revealSetup();
    engine.playReveal(reveal({ startAt: NOW_MS - 4_500 }));
    drive(5.5 + 37 * STEP_SEC, 1, { firstStep: 5, draw: true });
    expect(engine.getReveal()).toEqual({ side: "A", loop: 2, loops: 2, step: 5 });
    expect(engine.getStep()).toBe(5);
  });

  it("plays nothing for a reveal that is already over", async () => {
    const { engine, player, drive } = await revealSetup();
    engine.playReveal(reveal({ startAt: NOW_MS - 8_000 }));
    expect(tone.transport.start).not.toHaveBeenCalled();
    expect(tone.transport.stop).not.toHaveBeenCalled();
    drive(10, 4);
    expect(player("kick").starts).toEqual([]);
  });

  /** Side A at NOW + 300 ms, side B sent 300 ms before A ends, starting at A's end. */
  async function backToBack(loops = 2) {
    const ctx = await revealSetup();
    const a = reveal({ loops });
    const loopMs = 4_000 * loops;
    const b = reveal({
      side: "B",
      grid: revealGrid({ snare: [...Array(STEPS).keys()] }),
      startAt: a.startAt + loopMs,
      loops,
    });
    ctx.engine.playReveal(a);
    const startsAfterA = tone.transport.start.mock.calls.length;
    const stopsAfterA = tone.transport.stop.mock.calls.length;
    /** The server sends B 300 ms before A ends: NOW + loopMs, A having started at NOW + 300. */
    const sendB = () => {
      ctx.advance(loopMs / 1000);
      ctx.engine.playReveal(b);
    };
    return { ...ctx, a, b, startsAfterA, stopsAfterA, sendB, endA: 10.3 + loopMs / 1000 };
  }

  it("plays side B straight after side A without restarting the Transport", async () => {
    const ctx = await backToBack();
    // A's steps up to 300 ms before its end are scheduled before B arrives.
    const beforeB = Math.round((ctx.endA - 0.3 - 10.3) / STEP_SEC);
    ctx.drive(10.3, beforeB);
    ctx.sendB();
    expect(tone.transport.start).toHaveBeenCalledTimes(ctx.startsAfterA);
    expect(tone.transport.stop).toHaveBeenCalledTimes(ctx.stopsAfterA);

    ctx.drive(10.3 + beforeB * STEP_SEC, 4 * STEPS - beforeB, { firstStep: beforeB % STEPS });

    const kicks = ctx.player("kick").starts;
    const snares = ctx.player("snare").starts;
    expect(kicks).toHaveLength(2 * STEPS);
    expect(snares).toHaveLength(2 * STEPS);
    expect(kicks.at(-1)).toBeCloseTo(ctx.endA - STEP_SEC); // A's last step: A's grid
    expect(snares[0]).toBeCloseTo(ctx.endA); // B's first step: B's grid, at B's startAt
    expect(tone.transport.start).toHaveBeenCalledTimes(ctx.startsAfterA);
  });

  it("signals null, A loop 1, A loop 2, B loop 1, B loop 2, null; only on change", async () => {
    const ctx = await backToBack();
    const seen: (RevealPosition | null)[] = [];
    const unsubscribe = ctx.engine.subscribeReveal(() => seen.push(ctx.engine.getReveal()));
    expect(ctx.engine.getReveal()).toBeNull();

    ctx.drive(10.3, 2 * STEPS - 2, { draw: true });
    ctx.sendB();
    // Through both sides and one step past the end, where the cleanup runs.
    ctx.drive(10.3 + (2 * STEPS - 2) * STEP_SEC, 2 * STEPS + 3, {
      firstStep: STEPS - 2,
      draw: true,
    });

    const labels = seen.map((p) => (p ? `${p.side}${p.loop}/${p.loops}` : "null"));
    expect(labels.filter((label, i) => label !== labels[i - 1])).toEqual([
      "A1/2",
      "A2/2",
      "B1/2",
      "B2/2",
      "null",
    ]);
    expect(seen).toHaveLength(4 * STEPS + 1); // one call per step, then the end
    for (let i = 1; i < seen.length; i++) expect(seen[i]).not.toBe(seen[i - 1]);
    expect(ctx.engine.getReveal()).toBeNull();
    expect(ctx.engine.getStep()).toBeNull();
    expect(tone.transport.stop).toHaveBeenCalledTimes(ctx.stopsAfterA + 1);

    tone.draw.flush(); // nothing new: listeners stay quiet
    expect(seen).toHaveLength(4 * STEPS + 1);

    unsubscribe();
    ctx.engine.playReveal(reveal({ startAt: NOW_MS + 10_000 }));
    ctx.drive(20, 1, { draw: true });
    expect(seen).toHaveLength(4 * STEPS + 1);
  });

  it("keeps the same position object until it changes", async () => {
    const { engine, sequence } = await revealSetup();
    engine.playReveal(reveal());
    sequence.callback(10.3, 0);
    tone.draw.flush();
    const first = engine.getReveal();
    expect(engine.getReveal()).toBe(first);
  });

  it("uses the revealed grid's mix while it plays and restores the active grid's after", async () => {
    const { engine, store, player, drive } = await revealSetup();
    const kick = () => chainOf(player("kick")).channel;
    engine.playReveal(reveal({ grid: revealGrid({ kick: [0] }, { muted: ["kick"] }), loops: 1 }));
    expect(kick().mute).toBe(true);

    // The active grid's mix changes during the reveal: the reveal's mix stays.
    store.getState().setTrack("A", "kick", { volume: -10 });
    expect(kick().mute).toBe(true);

    drive(10.3, STEPS + 1, { draw: true });
    expect(kick().mute).toBe(false);
    expect(kick().volume.value).toBe(-10);

    engine.playReveal(
      reveal({ grid: revealGrid({}, { muted: ["kick"] }), startAt: NOW_MS + 5_000 }),
    );
    expect(kick().mute).toBe(true);
    engine.stop();
    expect(kick().mute).toBe(false);
  });

  it("owns the Transport over the store's (Build) transport and does not resume it", async () => {
    const { engine, store, sequence } = await revealSetup();
    // Build's loop is still playing in the store when the reveal arrives.
    store.getState().receiveTransportStarted({ startAt: NOW_MS - 1_000, bpm: 120 });
    expect(tone.transport.start).toHaveBeenCalledTimes(1);

    engine.playReveal(reveal({ loops: 1, bpm: 100 }));
    expect(tone.transport.start).toHaveBeenCalledTimes(2);
    const stops = tone.transport.stop.mock.calls.length;

    store.getState().receiveTransportStarted({ startAt: NOW_MS + 50, bpm: 120 });
    store.getState().receiveBpmChanged({ bpm: 90, startAt: null, version: 1 });
    store.getState().receiveTransportStopped();
    expect(tone.transport.start).toHaveBeenCalledTimes(2);
    expect(tone.transport.stop).toHaveBeenCalledTimes(stops);
    expect(tone.transport.bpm.value).toBe(100);

    // Drive the 100 BPM run (0.15 s steps) to one step past its end.
    const stepSec = 60 / 100 / 4;
    for (let k = 0; k <= STEPS; k++) {
      sequence.callback(10.3 + k * stepSec, k % STEPS);
      tone.draw.flush();
    }
    expect(tone.transport.stop).toHaveBeenCalledTimes(stops + 1);
    expect(tone.transport.start).toHaveBeenCalledTimes(2); // no Build loop again
    expect(tone.transport.bpm.value).toBe(90); // the room's tempo, kept for later
    expect(engine.getReveal()).toBeNull();
  });

  it("stop() and dispose() cancel the reveal", async () => {
    const { engine, store, player, drive } = await revealSetup();
    store.getState().toggleStep("A", "hat", 1, "me");
    engine.playReveal(reveal());
    drive(10.3, 1, { draw: true });
    expect(engine.getReveal()).not.toBeNull();

    engine.stop();
    expect(engine.getReveal()).toBeNull();
    drive(20, 2); // the Sequence plays the active grid again
    expect(player("kick").starts).toHaveLength(1);
    expect(player("hat").starts).toEqual([20 + STEP_SEC]);

    engine.playReveal(reveal({ startAt: NOW_MS + 5_000 }));
    drive(15.0, 1, { draw: true });
    const listener = vi.fn();
    engine.subscribeReveal(listener);
    engine.dispose();
    expect(engine.getReveal()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("AudioEngine.exportWav (#60)", () => {
  type FakeOffline = InstanceType<typeof tone.FakeOfflineContext>;

  /** A beat to export: kick on step 0, a muted snare on step 4, a C4 on step 0, its own mix. */
  function exportGrid(): ExportGrid {
    const grid = createRoomStore().getState();
    grid.enterRoom({ code: "k7x2mq", mode: "jam" });
    const main = grid.grids.main!;
    const tracks = main.tracks.map((t) => {
      if (t.id === "kick") {
        const pattern = [...t.pattern];
        pattern[0] = "arda";
        return { ...t, pattern, volume: -6, effects: { ...t.effects, reverbWet: 0.4 } };
      }
      if (t.id === "snare") {
        const pattern = [...t.pattern];
        pattern[4] = "emir";
        return { ...t, pattern, muted: true };
      }
      if (t.id === "hat") return { ...t, effects: { ...t.effects, filterFreq: 99_999 } };
      return t;
    });
    const keys = {
      ...main.keys,
      notes: [{ step: 0, pitch: 60, by: "arda" }],
      effects: { ...main.keys.effects, delayWet: 0.5 },
    };
    return { tracks, keys };
  }

  const offlineNodes = (offline: FakeOffline) =>
    tone.FakeNode.all.filter((node) => node.context === offline);
  const offlinePlayer = (offline: FakeOffline, live: InstanceType<typeof tone.FakePlayer>) =>
    tone.FakePlayer.all.find((p) => p.context === offline && p.buffer === live.buffer)!;

  /** Starts an export and waits until its offline Sequence exists, render held open. */
  async function heldExport(ctx: Awaited<ReturnType<typeof loaded>>, bpm = 100) {
    let release = () => {};
    tone.offlineState.hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const grid = exportGrid();
    const result = ctx.engine.exportWav({ bpm, grid });
    await vi.waitFor(() => {
      expect(tone.FakeSequence.all.some((s) => s.context !== undefined)).toBe(true);
    });
    const offline = tone.FakeOfflineContext.all[0]!;
    const sequence = tone.FakeSequence.all.find((s) => s.context === offline)!;
    return { result, release, offline, sequence, grid };
  }

  it("rejects with a readable message before load() and builds nothing", async () => {
    const { engine } = setup();
    await expect(engine.exportWav({ bpm: 120, grid: exportGrid() })).rejects.toThrow(
      "The sounds are still loading. Try again in a moment.",
    );
    expect(tone.FakeOfflineContext.all).toHaveLength(0);
    expect(tone.FakeNode.all).toHaveLength(0);
  });

  it("renders in its own OfflineContext at the beat's tempo", async () => {
    const ctx = await loaded();
    const { result, release, offline, sequence } = await heldExport(ctx, 100);
    const plan = planExport({ bpm: 100, grid: exportGrid() });
    expect(offline.channels).toBe(EXPORT_CHANNELS);
    expect(offline.duration).toBe(plan.durationSec);
    expect(offline.sampleRate).toBe(EXPORT_SAMPLE_RATE);
    expect(offline.transport.bpm.value).toBe(100);
    expect(offline.transport.start).toHaveBeenCalledWith(0);
    expect(offline.transport.stop).toHaveBeenCalledWith(plan.loopsSec);
    expect(sequence).toMatchObject({ subdivision: "16n", startedAt: 0 });
    expect(sequence.events).toEqual([...Array(STEPS).keys()]);
    const delay = tone.FakeFeedbackDelay.all.find((d) => d.context === offline)!;
    expect(delay.options.delayTime).toBe(eighthNoteSec(100));
    expect(tone.FakeReverb.all.filter((r) => r.context === offline)).toHaveLength(1);
    // Every node of the render is on the offline context: one chain per track, one synth.
    expect(tone.FakePlayer.all.filter((p) => p.context === offline)).toHaveLength(TRACK_IDS.length);
    expect(tone.FakeSampler.all.filter((p) => p.context === offline)).toHaveLength(1);
    const liveNodes = tone.FakeNode.all.length - offlineNodes(offline).length;
    expect(liveNodes).toBe(offlineNodes(offline).length);
    release();
    await result;
  });

  it("uses the grid's own mix, clamped, and leaves the live mix alone", async () => {
    const ctx = await loaded();
    const before = rampCount();
    const { result, release, offline } = await heldExport(ctx);
    const kick = chainOf(offlinePlayer(offline, ctx.player("kick")));
    expect(kick.channel.volume.value).toBe(-6);
    expect(kick.reverbSend.gain.value).toBe(0.4);
    expect(chainOf(offlinePlayer(offline, ctx.player("snare"))).channel.mute).toBe(true);
    expect(chainOf(offlinePlayer(offline, ctx.player("hat"))).filter.frequency.value).toBe(
      FILTER_MAX_HZ,
    );
    const keys = tone.FakeSampler.all.find((p) => p.context === offline)!;
    const keysChannel = (keys.outputs[0] as InstanceType<typeof tone.FakeFilter>)
      .outputs[0] as InstanceType<typeof tone.FakeChannel>;
    expect((keysChannel.outputs[2] as InstanceType<typeof tone.FakeGain>).gain.value).toBe(0.5);
    // The live chains keep the room's mix.
    expect(ctx.chain("kick").channel.volume.value).toBe(0);
    expect(ctx.chain("snare").channel.mute).toBe(false);
    expect(rampCount()).toBe(before);
    release();
    await result;
  });

  it("plays the grid's steps on the offline chains at the callback's time", async () => {
    const ctx = await loaded();
    const { result, release, offline, sequence } = await heldExport(ctx, 120);
    const kick = offlinePlayer(offline, ctx.player("kick"));
    const keys = tone.FakeSampler.all.find((p) => p.context === offline)!;
    expect(Object.keys(keys.urls)).toEqual(Object.keys(KEYS_PIANO_URLS));
    sequence.callback(0.5, 0);
    expect(kick.starts).toEqual([0.5]);
    expect(kick.buffer).toBe(ctx.player("kick").buffer);
    expect(keys.triggers).toHaveLength(1);
    expect(keys.triggers[0]!.time).toBe(0.5);
    sequence.callback(1, 4);
    expect(offlinePlayer(offline, ctx.player("snare")).starts).toEqual([1]); // muted by its channel
    // 120 BPM: 4 loops of 4 s; the step at 16 s, past the last loop, plays nothing.
    sequence.callback(16, 0);
    sequence.callback(16 - 1e-9, 0);
    expect(kick.starts).toEqual([0.5]);
    expect(keys.triggers).toHaveLength(1);
    // Nothing reached the live engine.
    expect(ctx.player("kick").starts).toEqual([]);
    expect(tone.FakeSampler.all.find((p) => p.context === undefined)!.triggers).toEqual([]);
    release();
    await result;
  });

  it("never touches the live Transport, playhead, store or sync stats", async () => {
    const ctx = await loaded();
    const listener = vi.fn();
    ctx.engine.subscribeStep(listener);
    const state = ctx.store.getState();
    const stats = ctx.engine.getSyncStats();
    tone.transport.start.mockClear();
    tone.transport.stop.mockClear();
    const { result, release, sequence } = await heldExport(ctx);
    sequence.callback(0.5, 0);
    release();
    await result;
    expect(tone.transport.start).not.toHaveBeenCalled();
    expect(tone.transport.stop).not.toHaveBeenCalled();
    expect(tone.transport.bpm.value).toBe(120);
    expect(tone.draw.schedule).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();
    expect(ctx.store.getState()).toBe(state);
    expect(ctx.engine.getSyncStats()).toBe(stats);
  });

  it("resolves to a 16-bit WAV Blob and disposes every offline node", async () => {
    const ctx = await loaded();
    const blob = await ctx.engine.exportWav({ bpm: 60, grid: exportGrid() });
    const plan = planExport({ bpm: 60, grid: exportGrid() });
    expect(blob.type).toBe("audio/wav");
    expect(blob.size).toBe(44 + plan.lengthSamples * EXPORT_CHANNELS * 2);
    const offline = tone.FakeOfflineContext.all[0]!;
    expect(offline.disposed).toBe(true);
    expect(offlineNodes(offline).every((node) => node.disposed)).toBe(true);
    expect(tone.FakeSequence.all.find((s) => s.context === offline)!.disposed).toBe(true);
    // The live graph is still there.
    expect(tone.FakeNode.all.filter((node) => node.context === undefined && node.disposed)).toEqual(
      [],
    );
    expect(ctx.sequence.disposed).toBe(false);
  });

  it("encodes a mono render too", async () => {
    const ctx = await loaded();
    tone.offlineState.channels = 1;
    const blob = await ctx.engine.exportWav({ bpm: 120, grid: exportGrid() });
    expect(blob.size).toBe(44 + planExport({ bpm: 120, grid: exportGrid() }).lengthSamples * 2);
  });

  it("disposes everything when the render fails, and can export again", async () => {
    const ctx = await loaded();
    tone.offlineState.fails = true;
    await expect(ctx.engine.exportWav({ bpm: 120, grid: exportGrid() })).rejects.toThrow(
      "render failed",
    );
    const offline = tone.FakeOfflineContext.all[0]!;
    expect(offline.disposed).toBe(true);
    expect(offlineNodes(offline).every((node) => node.disposed)).toBe(true);
    tone.offlineState.fails = false;
    await expect(ctx.engine.exportWav({ bpm: 120, grid: exportGrid() })).resolves.toBeInstanceOf(
      Blob,
    );
  });

  it("refuses a second export while one renders", async () => {
    const ctx = await loaded();
    const { result, release } = await heldExport(ctx);
    await expect(ctx.engine.exportWav({ bpm: 120, grid: exportGrid() })).rejects.toThrow(
      "already running",
    );
    expect(tone.FakeOfflineContext.all).toHaveLength(1);
    release();
    await expect(result).resolves.toBeInstanceOf(Blob);
    await expect(ctx.engine.exportWav({ bpm: 120, grid: exportGrid() })).resolves.toBeInstanceOf(
      Blob,
    );
  });
});
