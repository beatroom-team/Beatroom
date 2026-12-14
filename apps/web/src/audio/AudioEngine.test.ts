import { BPM_MAX, BPM_MIN, STEPS, TRACK_IDS } from "@beatroom/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRoomStore } from "../store/roomStore";
import { AudioEngine } from "./AudioEngine";
import { MIN_START_LEAD_SEC } from "./sequencer";
import { MIX_RAMP_SEC, eighthNoteSec } from "./trackMix";

/** Fake Tone.js: jsdom has no Web Audio, so no test may reach the real library. */
const tone = vi.hoisted(() => {
  const failing = new Set<string>();
  const reverbState = { fails: false };

  /** A Param that records its ramps (value, ramp time). */
  class FakeParam {
    ramps: { value: number; time: number }[] = [];
    constructor(public value: number) {}
    rampTo(value: number, time: number) {
      this.ramps.push({ value, time });
      this.value = value;
      return this;
    }
  }

  /** Any audio node: records where it is connected and whether it was disposed. */
  class FakeNode {
    static all: FakeNode[] = [];
    outputs: FakeNode[] = [];
    toMaster = false;
    disposed = false;
    constructor() {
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
    constructor(options: { type: string; frequency: number }) {
      super();
      this.type = options.type;
      this.frequency = new FakeParam(options.frequency);
      FakeFilter.all.push(this);
    }
  }

  class FakeChannel extends FakeNode {
    static override all: FakeChannel[] = [];
    volume: FakeParam;
    mute: boolean;
    constructor(options: { volume: number; mute: boolean }) {
      super();
      this.volume = new FakeParam(options.volume);
      this.mute = options.mute;
      FakeChannel.all.push(this);
    }
  }

  class FakeGain extends FakeNode {
    static override all: FakeGain[] = [];
    gain: FakeParam;
    constructor(gain: number) {
      super();
      this.gain = new FakeParam(gain);
      FakeGain.all.push(this);
    }
  }

  class FakeReverb extends FakeNode {
    static override all: FakeReverb[] = [];
    ready: Promise<void>;
    constructor(readonly options: { decay: number; wet: number }) {
      super();
      this.ready = reverbState.fails ? Promise.reject(new Error("IR")) : Promise.resolve();
      FakeReverb.all.push(this);
    }
  }

  class FakeFeedbackDelay extends FakeNode {
    static override all: FakeFeedbackDelay[] = [];
    delayTime: FakeParam;
    constructor(readonly options: { delayTime: number; feedback: number; wet: number }) {
      super();
      this.delayTime = new FakeParam(options.delayTime);
      FakeFeedbackDelay.all.push(this);
    }
  }

  class FakePlayer extends FakeNode {
    static override all: FakePlayer[] = [];
    url: string | null = null;
    starts: number[] = [];
    constructor() {
      super();
      FakePlayer.all.push(this);
    }
    load(url: string) {
      this.url = url;
      return failing.has(url) ? Promise.reject(new Error("404")) : Promise.resolve(this);
    }
    start(time: number) {
      this.starts.push(time);
      return this;
    }
  }

  type StepCallback = (time: number, step: number) => void;
  class FakeSequence {
    static all: FakeSequence[] = [];
    startedAt: number | null = null;
    disposed = false;
    constructor(
      readonly callback: StepCallback,
      readonly events: number[],
      readonly subdivision: string,
    ) {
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
    bpm: { value: 120 },
    position: 0 as number | string,
    start: vi.fn<(time: number) => void>(),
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
  const start = vi.fn(() => Promise.resolve());

  return {
    FakeNode,
    FakePlayer,
    FakeFilter,
    FakeChannel,
    FakeGain,
    FakeReverb,
    FakeFeedbackDelay,
    FakeSequence,
    reverbState,
    transport,
    draw,
    clock,
    start,
    failing,
    reset() {
      FakeNode.all = [];
      FakePlayer.all = [];
      FakeFilter.all = [];
      FakeChannel.all = [];
      FakeGain.all = [];
      FakeReverb.all = [];
      FakeFeedbackDelay.all = [];
      FakeSequence.all = [];
      reverbState.fails = false;
      failing.clear();
      transport.bpm.value = 120;
      transport.position = 0;
      transport.start.mockClear();
      transport.stop.mockClear();
      drawQueue.length = 0;
      draw.schedule.mockClear();
      draw.cancel.mockClear();
      clock.toneNow = 10;
      start.mockClear();
    },
  };
});

vi.mock("tone", () => ({
  Player: tone.FakePlayer,
  Filter: tone.FakeFilter,
  Channel: tone.FakeChannel,
  Gain: tone.FakeGain,
  Reverb: tone.FakeReverb,
  FeedbackDelay: tone.FakeFeedbackDelay,
  Sequence: tone.FakeSequence,
  getTransport: () => tone.transport,
  getDraw: () => tone.draw,
  getContext: () => ({ state: "running" }),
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
  const [reverbSend, delaySend] = channel.outputs as InstanceType<typeof tone.FakeGain>[];
  return { filter, channel, reverbSend: reverbSend!, delaySend: delaySend! };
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
    expect(progress).toHaveLength(TRACK_IDS.length + 1);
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

  it("clamps a start in the past to the minimum lead", async () => {
    const { engine } = await loaded();
    engine.startAt(NOW_MS - 5_000);
    expect(tone.transport.start).toHaveBeenLastCalledWith(10 + MIN_START_LEAD_SEC);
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

    // startAt = now(): already due, so the minimum lead
    store.getState().receiveTransportStarted({ startAt: NOW_MS, bpm: 120 });
    expect(tone.transport.start).toHaveBeenLastCalledWith(10 + MIN_START_LEAD_SEC);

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
  it("builds each track's chain once: player → filter → channel → out, with post-fader sends", async () => {
    const { chain, player } = await loaded();
    const [reverb] = tone.FakeReverb.all;
    const [delay] = tone.FakeFeedbackDelay.all;

    for (const id of TRACK_IDS) {
      const { filter, channel, reverbSend, delaySend } = chain(id);
      expect(player(id).outputs).toEqual([filter]);
      expect(filter.type).toBe("lowpass");
      expect(filter.outputs).toEqual([channel]);
      expect(channel.toMaster).toBe(true);
      expect(channel.outputs).toEqual([reverbSend, delaySend]);
      expect(reverbSend.outputs).toEqual([reverb]);
      expect(delaySend.outputs).toEqual([delay]);
    }
    expect(reverb!.toMaster).toBe(true);
    expect(delay!.toMaster).toBe(true);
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
    expect(tone.FakeFilter.all).toHaveLength(TRACK_IDS.length);
    expect(tone.FakeChannel.all).toHaveLength(TRACK_IDS.length);
    expect(tone.FakeGain.all).toHaveLength(2 * TRACK_IDS.length);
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
