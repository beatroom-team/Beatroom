import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BANNER_MS, EventBanner } from "./EventBanner";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("EventBanner", () => {
  it("announces an event and hides it after a few seconds", async () => {
    const event = { type: "mirror" as const, params: { trackId: "hat" }, endsAt: null, seq: 1 };
    render(<EventBanner event={event} now={() => 0} />);
    expect(screen.getByRole("status")).toHaveTextContent("Mirror");
    expect(screen.getByRole("status")).toHaveTextContent("Hat now plays backwards");
    act(() => {
      vi.advanceTimersByTime(BANNER_MS);
    });
    // Let the exit animation finish.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(screen.getByRole("status")).not.toHaveTextContent("Mirror");
  });

  it("stays up while a timed effect lasts", () => {
    const event = { type: "freeze" as const, params: { trackId: "bass" }, endsAt: 10_000, seq: 1 };
    render(<EventBanner event={event} now={() => 0} />);
    act(() => {
      vi.advanceTimersByTime(BANNER_MS + 1000);
    });
    expect(screen.getByRole("status")).toHaveTextContent("Bass is locked for 10 seconds");
  });
});
