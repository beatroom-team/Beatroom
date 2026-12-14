import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CURSOR_MAX_PER_SEC, createCursorRateLimiter } from "./cursor.js";

describe("SlidingWindowRateLimiter (cursor 20/s)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-14T12:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("allows up to 20 events within 1 second, drops the 21st, and refills after 1 second", () => {
    const limiter = createCursorRateLimiter(() => Date.now());

    for (let i = 0; i < CURSOR_MAX_PER_SEC; i += 1) {
      expect(limiter.allow("sock-1")).toBe(true);
    }
    expect(limiter.allow("sock-1")).toBe(false);
    // Independent per socket
    expect(limiter.allow("sock-2")).toBe(true);

    // Still blocked at 999 ms
    vi.advanceTimersByTime(999);
    expect(limiter.allow("sock-1")).toBe(false);

    // Allowed again at 1000 ms
    vi.advanceTimersByTime(1);
    expect(limiter.allow("sock-1")).toBe(true);
  });

  it("clears state for a disconnected socket", () => {
    const limiter = createCursorRateLimiter(() => Date.now());
    for (let i = 0; i < CURSOR_MAX_PER_SEC; i += 1) {
      limiter.allow("sock-1");
    }
    expect(limiter.allow("sock-1")).toBe(false);

    limiter.clear("sock-1");
    expect(limiter.allow("sock-1")).toBe(true);
  });
});
