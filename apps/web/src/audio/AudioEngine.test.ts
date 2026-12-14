import { BPM_MAX, BPM_MIN, STEPS, TRACK_IDS } from "@beatroom/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRoomStore } from "../store/roomStore";
import { AudioEngine } from "./AudioEngine";
import { MIN_START_LEAD_SEC } from "./sequencer";

/** Fake Tone.js: jsdom has no Web Audio, so no test may reach the real library. */
const tone = vi.hoisted(() => {
  const failing = new Set<string>();

  class FakePlayer {
    static all: FakePlayer[] = [];
    url: string | null = null;
    starts: number[] = [];
    disposed = false;
    connected = false;
    constructor() {
      FakePlayer.all.push(this);
    }
    toDestination() {
      this.connected = true;
      return this;
    }
    load(url: string) {
      this.url = url;
      return failing.has(url) ? Promise.reject(new Error("404")) : Promise.resolve(this);
    }
    start(time: number) {
      this.starts.push(time);
      return this;
    }
    dispose() {
      this.disposed = true;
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
    FakePlayer,
    FakeSequence,
    transport,
    draw,
    clock,
    start,
    failing,
    reset() {
      FakePlayer.all = [];
      FakeSequence.all = [];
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
  Sequence: tone.FakeSequence,
  getTransport: () => tone.transport,
  getDraw: () => tone.draw,
  getContext: () => ({ state: "running" }),
  now: () => tone.clock.toneNow,
  start: tone.start,
}));

const NOW_MS = 1_000;

function setup() {
  const store = createRoomStore({ now: () => NOW_MS });
  store.getState().enterRoom({ code: "k7x2mq", mode: "jam" });
  const engine = new AudioEngine({ store, now: () => NOW_MS });
  return { store, engine };
}

async function loaded() {
  const ctx = setup();
  await ctx.engine.load();
  const sequence = tone.FakeSequence.all[0]!;
  const player = (id: string) => tone.FakePlayer.all.find((p) => p.url === `/samples/${id}.wav`)!;
  return { ...ctx, sequence, player };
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
    const store = createRoomStore({ now: () => NOW_MS });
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

    store.getState().play(); // startAt = now(): already due, so the minimum lead
    expect(tone.transport.start).toHaveBeenLastCalledWith(10 + MIN_START_LEAD_SEC);

    store.getState().setBpm(90);
    expect(tone.transport.bpm.value).toBe(90);

    tone.transport.stop.mockClear();
    store.getState().stop();
    expect(tone.transport.stop).toHaveBeenCalled();
    expect(tone.transport.position).toBe(0);
  });

  it("catches up on load when the room is already playing", async () => {
    const { store, engine } = setup();
    store.getState().play();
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
    store.getState().play();
    store.getState().setBpm(150);
    expect(tone.transport.start).not.toHaveBeenCalled();
    expect(tone.transport.bpm.value).not.toBe(150);
  });
});
