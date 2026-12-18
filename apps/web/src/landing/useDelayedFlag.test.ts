import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useDelayedFlag } from "./useDelayedFlag";

describe("useDelayedFlag", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("turns true only after staying active for the delay", async () => {
    const { result } = renderHook(() => useDelayedFlag(true, 2_000));
    expect(result.current).toBe(false);
    await act(() => vi.advanceTimersByTimeAsync(1_999));
    expect(result.current).toBe(false);
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(result.current).toBe(true);
  });

  it("turns false at once when inactive, and restarts the wait next time", async () => {
    const { result, rerender } = renderHook(({ on }) => useDelayedFlag(on, 2_000), {
      initialProps: { on: true },
    });
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(result.current).toBe(true);

    rerender({ on: false });
    expect(result.current).toBe(false);

    rerender({ on: true });
    expect(result.current).toBe(false);
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    expect(result.current).toBe(true);
  });

  it("never fires for a quick request", async () => {
    const { result, rerender } = renderHook(({ on }) => useDelayedFlag(on, 2_000), {
      initialProps: { on: true },
    });
    await act(() => vi.advanceTimersByTimeAsync(500));
    rerender({ on: false });
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(result.current).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});
