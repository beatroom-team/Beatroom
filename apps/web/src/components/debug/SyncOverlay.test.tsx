import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SyncStats } from "../../audio";
import { EMPTY_SYNC_STATS } from "../../audio/syncStats";
import { clockStore } from "../../store/clockStore";
import { fakeAudioEngine } from "../../test/fakeAudioEngine";
import { SyncOverlay } from "./SyncOverlay";

// jsdom has no Web Audio: the overlay gets an injected signal, never the real engine.
vi.mock("../../audio", () => import("../../test/fakeAudioEngine").then((m) => m.fakeAudioModule));

function fakeSignal(initial: SyncStats = EMPTY_SYNC_STATS) {
  let stats = initial;
  const listeners = new Set<() => void>();
  return {
    subscribeSyncStats: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSyncStats: () => stats,
    set(next: SyncStats) {
      stats = next;
      listeners.forEach((listener) => listener());
    },
  };
}

const value = (label: string) => {
  const term = screen.getByText(label, { selector: "dt" });
  return term.nextElementSibling?.textContent;
};

afterEach(() => {
  cleanup();
  clockStore.setState({ offset: 0, rtt: null, synced: false, syncedAt: null });
});

describe("SyncOverlay", () => {
  it("shows n/a and 'never' before any sync or start", () => {
    render(<SyncOverlay signal={fakeSignal()} now={() => 0} />);
    const panel = screen.getByRole("complementary", { name: "Sync debug" });
    expect(panel).toHaveAttribute("aria-live", "off");
    expect(within(panel).getByRole("heading", { name: "Sync debug" })).toBeInTheDocument();
    expect(value("Audio")).toBe("running");
    expect(value("Synced")).toBe("no");
    expect(value("RTT")).toBe("n/a");
    expect(value("Last sync")).toBe("never");
    expect(value("Actual")).toBe("n/a");
    expect(value("Error")).toBe("n/a");
    expect(value("Base latency")).toBe("n/a");
    expect(value("Output latency")).toBe("n/a");
  });

  it("renders the clock, the start and the first step's error", () => {
    clockStore.setState({ offset: -312.4, rtt: 18, synced: true, syncedAt: 5_000 });
    const signal = fakeSignal();
    render(<SyncOverlay signal={signal} now={() => 9_200} />);
    act(() =>
      signal.set({
        start: {
          startAtMs: 1_700_000_000_000,
          offsetMs: -312.4,
          bpm: 120,
          plannedToneSec: 12.1,
          plannedServerMs: 1_700_000_003_100,
          lateJoin: true,
          positionSec: 1.1,
        },
        firstStep: {
          step: 8,
          actualServerMs: 1_700_000_003_129,
          expectedServerMs: 1_700_000_003_125,
          errorMs: 4,
        },
        baseLatencySec: 0.0053,
        outputLatencySec: null,
      }),
    );
    expect(value("Synced")).toBe("yes");
    expect(value("Offset")).toBe("-312.4 ms");
    expect(value("RTT")).toBe("18.0 ms");
    expect(value("Last sync")).toBe("4 s ago");
    expect(value("BPM")).toBe("120 (started 120)");
    expect(value("startAt")).toBe("1700000000000");
    expect(value("Planned")).toBe("1700000003100");
    expect(value("Late join")).toBe("yes @ 1.100 s");
    expect(value("Actual")).toBe("1700000003129 (step 9)");
    expect(value("Error")).toBe("+4.0 ms< 20 ms");
    expect(value("Base latency")).toBe("5.3 ms");
    expect(value("Output latency")).toBe("n/a");
  });

  it("shows the audio state the resume watcher reports (#32)", () => {
    render(<SyncOverlay signal={fakeSignal()} now={() => 0} />);
    act(() => fakeAudioEngine.setAudioState("needs-gesture"));
    expect(value("Audio")).toBe("needs-gesture");
    act(() => fakeAudioEngine.setAudioState("running"));
    expect(value("Audio")).toBe("running");
  });

  it("flags an error at or over 20 ms", () => {
    const signal = fakeSignal({
      ...EMPTY_SYNC_STATS,
      start: {
        startAtMs: 0,
        offsetMs: 0,
        bpm: 120,
        plannedToneSec: 0,
        plannedServerMs: 0,
        lateJoin: false,
        positionSec: 0,
      },
      firstStep: { step: 0, actualServerMs: -25, expectedServerMs: 0, errorMs: -25 },
    });
    render(<SyncOverlay signal={signal} now={() => 0} />);
    expect(value("Late join")).toBe("no");
    expect(value("Error")).toBe("-25.0 ms≥ 20 ms");
  });

  it("collapses with its button, the only part that takes the pointer", () => {
    render(<SyncOverlay signal={fakeSignal()} now={() => 0} />);
    const panel = screen.getByRole("complementary", { name: "Sync debug" });
    expect(panel).toHaveClass("pointer-events-none");
    const toggle = screen.getByRole("button", { name: "Hide" });
    expect(toggle).toHaveClass("pointer-events-auto");
    fireEvent.click(toggle);
    expect(screen.queryByText("Offset")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show" })).toHaveAttribute("aria-expanded", "false");
  });
});
