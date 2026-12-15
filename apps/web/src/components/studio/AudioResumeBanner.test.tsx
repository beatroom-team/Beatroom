import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AudioState } from "../../audio";
import { AudioResumeBanner } from "./AudioResumeBanner";

// jsdom has no Web Audio: the banner gets an injected signal, never the real engine.
vi.mock("../../audio", () => import("../../test/fakeAudioEngine").then((m) => m.fakeAudioModule));

function fakeSignal(initial: AudioState = "running") {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    subscribeAudioState: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getAudioState: () => state,
    resume: vi.fn(),
    set(next: AudioState) {
      state = next;
      listeners.forEach((listener) => listener());
    },
  };
}

const button = () => screen.queryByRole("button", { name: "Tap to resume" });

afterEach(cleanup);

describe("AudioResumeBanner", () => {
  it("shows nothing while audio runs or is only suspended", () => {
    const signal = fakeSignal();
    render(<AudioResumeBanner signal={signal} />);
    expect(button()).not.toBeInTheDocument();
    act(() => signal.set("suspended"));
    expect(button()).not.toBeInTheDocument();
    expect(screen.queryByText("Audio paused.")).not.toBeInTheDocument();
  });

  it("asks for a tap in a polite live region while the context needs a gesture", () => {
    const signal = fakeSignal();
    render(<AudioResumeBanner signal={signal} />);
    act(() => signal.set("needs-gesture"));
    expect(screen.getByText("Audio paused.")).toBeInTheDocument();
    expect(button()).toBeInTheDocument();
    expect(button()?.closest('[role="status"]')).toHaveAttribute("aria-live", "polite");
  });

  it("resumes inside the click, synchronously", () => {
    const signal = fakeSignal("needs-gesture");
    render(<AudioResumeBanner signal={signal} />);
    button()?.focus();
    expect(button()).toHaveFocus(); // keyboard reachable
    fireEvent.click(button()!);
    expect(signal.resume).toHaveBeenCalledTimes(1);
  });

  it("hides once audio runs again", async () => {
    const signal = fakeSignal("needs-gesture");
    render(<AudioResumeBanner signal={signal} />);
    act(() => signal.set("running"));
    await waitFor(() => expect(button()).not.toBeInTheDocument());
  });
});
