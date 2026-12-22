import { describe, expect, it } from "vitest";
import { reviewOf } from "../test/reviewFixture";
import { createChaosStore } from "./chaosStore";

describe("chaosStore", () => {
  it("ignores events before chaos-started", () => {
    const store = createChaosStore();
    store.getState().receiveEvent({ type: "trackSwap", params: {}, endsAt: null });
    store.getState().receiveEnded(reviewOf("Wild."));
    expect(store.getState().chaos).toBeNull();
  });

  it("follows a round from start to end", () => {
    const store = createChaosStore();
    store.getState().receiveStarted({ me: ["kick"] }, 300_000);
    store.getState().receiveEvent({ type: "freeze", params: { trackId: "kick" }, endsAt: 10_000 });
    store.getState().receiveOwnership({ me: ["snare"] });
    store.getState().receiveEnded(reviewOf("Wild."));
    expect(store.getState().chaos).toMatchObject({
      ownership: { me: ["snare"] },
      frozen: { kick: 10_000 },
      lastEvent: { type: "freeze", seq: 1 },
      ended: true,
      review: reviewOf("Wild."),
    });
  });
});
