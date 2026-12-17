import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { RevealPosition, RevealSignal } from "../../audio";
import { useEngineReveal } from "./useEngineReveal";

/** A stand-in for the engine's reveal signal. */
function fakeSignal() {
  let value: RevealPosition | null = null;
  const listeners = new Set<() => void>();
  const signal: RevealSignal = {
    subscribeReveal: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getReveal: () => value,
  };
  return {
    signal,
    listeners,
    set(next: RevealPosition | null) {
      value = next;
      listeners.forEach((listener) => listener());
    },
  };
}

describe("useEngineReveal", () => {
  it("returns the signal's value and re-renders when it changes", () => {
    const fake = fakeSignal();
    let renders = 0;
    const { result, unmount } = renderHook(() => {
      renders += 1;
      return useEngineReveal(fake.signal);
    });
    expect(result.current).toBeNull();

    const a2: RevealPosition = { side: "A", loop: 2, loops: 2, step: 5 };
    act(() => fake.set(a2));
    expect(result.current).toBe(a2);
    const rendersAfterChange = renders;

    act(() => fake.set(a2)); // same object: no re-render
    expect(renders).toBe(rendersAfterChange);

    act(() => fake.set(null));
    expect(result.current).toBeNull();

    unmount();
    expect(fake.listeners.size).toBe(0);
  });
});
