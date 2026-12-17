import { describe, expect, it } from "vitest";
import { createClockStore, serverNow } from "./clockStore";

describe("clockStore", () => {
  it("starts unsynced with offset 0", () => {
    expect(createClockStore().getState()).toMatchObject({
      offset: 0,
      rtt: null,
      synced: false,
      syncedAt: null,
    });
  });

  it("keeps a sample and gives server time as now + offset", () => {
    const store = createClockStore(() => 5_000);
    store.getState().setSample({ offset: -250, rtt: 40 });
    expect(store.getState()).toMatchObject({
      offset: -250,
      rtt: 40,
      synced: true,
      syncedAt: 5_000,
    });
    expect(serverNow(store, () => 10_000)).toBe(9_750);
    store.getState().setSample({ offset: 400, rtt: 40 });
    expect(serverNow(store, () => 10_000)).toBe(10_400);
  });
});
