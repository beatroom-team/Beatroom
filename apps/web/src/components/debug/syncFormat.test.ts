import { describe, expect, it } from "vitest";
import {
  formatAge,
  formatLatency,
  formatMs,
  formatServerMs,
  formatSignedMs,
  wantsSyncOverlay,
} from "./syncFormat";

describe("wantsSyncOverlay", () => {
  it("is on only in dev with ?debug=sync", () => {
    expect(wantsSyncOverlay(true, "?debug=sync")).toBe(true);
    expect(wantsSyncOverlay(true, "?x=1&debug=sync")).toBe(true);
    expect(wantsSyncOverlay(false, "?debug=sync")).toBe(false);
    expect(wantsSyncOverlay(true, "")).toBe(false);
    expect(wantsSyncOverlay(true, "?debug=other")).toBe(false);
  });
});

describe("formatting", () => {
  it("formats signed and unsigned ms, n/a when missing", () => {
    expect(formatSignedMs(4)).toBe("+4.0 ms");
    expect(formatSignedMs(-12.46)).toBe("-12.5 ms");
    expect(formatSignedMs(null)).toBe("n/a");
    expect(formatMs(25)).toBe("25.0 ms");
    expect(formatMs(null)).toBe("n/a");
  });

  it("shows latencies in ms, n/a when the browser lacks them", () => {
    expect(formatLatency(0.0053)).toBe("5.3 ms");
    expect(formatLatency(null)).toBe("n/a");
  });

  it("rounds server timestamps and gives the age of the last sync", () => {
    expect(formatServerMs(1_734_000_000_123.6)).toBe("1734000000124");
    expect(formatServerMs(null)).toBe("n/a");
    expect(formatAge(null, 10_000)).toBe("never");
    expect(formatAge(7_000, 10_400)).toBe("3 s ago");
    expect(formatAge(11_000, 10_000)).toBe("0 s ago");
  });
});
