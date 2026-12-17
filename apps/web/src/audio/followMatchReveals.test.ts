import { createEmptyGrid, type RevealPlayPayload, type Side } from "@beatroom/shared";
import { describe, expect, it, vi } from "vitest";
import { createMatchStore } from "../store/matchStore";
import { followMatchReveals } from "./followMatchReveals";

const reveal = (side: Side, startAt: number): RevealPlayPayload => ({
  side,
  grid: createEmptyGrid(),
  bpm: 90,
  startAt,
  loops: 2,
});

function setup(loaded = true) {
  const store = createMatchStore();
  let isLoaded = loaded;
  const engine = {
    playReveal: vi.fn<(r: RevealPlayPayload) => void>(),
    stop: vi.fn(),
    isLoaded: () => isLoaded,
  };
  const follower = followMatchReveals(store, engine);
  const load = () => {
    isLoaded = true;
    follower.catchUp();
  };
  return { store, engine, follower, load };
}

describe("followMatchReveals (#41)", () => {
  it("plays a new reveal once; other updates and hydrates do not replay it", () => {
    const { store, engine } = setup();
    store.getState().receivePhaseChanged({ phase: "reveal", endsAt: null });
    const a = reveal("A", 1_000);
    store.getState().receiveRevealPlay(a);
    expect(engine.playReveal.mock.calls).toEqual([[a]]);

    store.getState().receiveVoteProgress({ A: 1, B: 0 });
    store.getState().hydrate({ phase: "reveal", phaseEndsAt: null, votes: { A: 0, B: 0 } });
    expect(engine.playReveal).toHaveBeenCalledTimes(1);
  });

  it("plays A, then B when it arrives", () => {
    const { store, engine } = setup();
    const a = reveal("A", 1_000);
    const b = reveal("B", 6_333);
    store.getState().receiveRevealPlay(a);
    store.getState().receiveRevealPlay(b);
    expect(engine.playReveal.mock.calls).toEqual([[a], [b]]);
  });

  it("waits for the engine to load, then plays what came before, A first", () => {
    const { store, engine, load } = setup(false);
    const b = reveal("B", 6_333);
    const a = reveal("A", 1_000);
    store.getState().receiveRevealPlay(a);
    store.getState().receiveRevealPlay(b);
    expect(engine.playReveal).not.toHaveBeenCalled();

    load();
    load();
    expect(engine.playReveal.mock.calls).toEqual([[a], [b]]);
  });

  it("plays reveals already in the store when it starts", () => {
    const store = createMatchStore();
    const a = reveal("A", 1_000);
    store.getState().receiveRevealPlay(a);
    const engine = { playReveal: vi.fn(), stop: vi.fn(), isLoaded: () => true };
    followMatchReveals(store, engine);
    expect(engine.playReveal.mock.calls).toEqual([[a]]);
  });

  it("stops the reveal audio when the reveals are cleared, and plays the next match's", () => {
    const { store, engine } = setup();
    store.getState().receiveRevealPlay(reveal("A", 1_000));
    store.getState().receivePhaseChanged({ phase: "lobby", endsAt: null });
    expect(engine.stop).toHaveBeenCalledTimes(1);

    store.getState().receivePhaseChanged({ phase: "lobby", endsAt: null });
    expect(engine.stop).toHaveBeenCalledTimes(1);
    const next = reveal("A", 90_000);
    store.getState().receiveRevealPlay(next);
    expect(engine.playReveal).toHaveBeenLastCalledWith(next);
  });

  it("stops following on unsubscribe", () => {
    const { store, engine, follower } = setup();
    follower.unsubscribe();
    store.getState().receiveRevealPlay(reveal("A", 1_000));
    expect(engine.playReveal).not.toHaveBeenCalled();
  });
});
