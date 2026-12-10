import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Countdown, formatRemaining } from "./Countdown";

describe("formatRemaining", () => {
  it("formats m:ss and rounds up partial seconds", () => {
    expect(formatRemaining(90_000)).toBe("1:30");
    expect(formatRemaining(9_001)).toBe("0:10");
    expect(formatRemaining(1)).toBe("0:01");
    expect(formatRemaining(0)).toBe("0:00");
  });

  it("never goes negative", () => {
    expect(formatRemaining(-5_000)).toBe("0:00");
  });
});

describe("Countdown", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("counts down from the server endsAt using the injected clock", () => {
    let t = 1_000_000;
    const now = () => t;
    render(<Countdown label="Build" endsAt={t + 15_000} now={now} />);

    const timer = screen.getByRole("timer", { name: "Build" });
    expect(timer).toHaveTextContent("0:15");

    act(() => {
      t += 6_000;
      vi.advanceTimersByTime(250);
    });
    expect(timer).toHaveTextContent("0:09");

    act(() => {
      t += 20_000;
      vi.advanceTimersByTime(250);
    });
    expect(timer).toHaveTextContent("0:00");
  });
});
