import { describe, expect, it } from "vitest";
import { startFrameLoop } from "./frameLoop";

/** Manual rAF and a document whose visibility tests can flip. */
function fakes() {
  const queue = new Map<number, FrameRequestCallback>();
  let next = 1;
  const listeners = new Set<() => void>();
  const doc = {
    hidden: false,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  return {
    deps: {
      raf: (cb: FrameRequestCallback) => {
        queue.set(next, cb);
        return next++;
      },
      caf: (h: number) => queue.delete(h),
      doc: doc as unknown as Document,
    },
    frame(time = 0) {
      const callbacks = [...queue.values()];
      queue.clear();
      callbacks.forEach((cb) => cb(time));
    },
    setHidden(hidden: boolean) {
      doc.hidden = hidden;
      listeners.forEach((fn) => fn());
    },
    pending: () => queue.size,
    listeners: () => listeners.size,
  };
}

describe("startFrameLoop", () => {
  it("draws every frame until stopped", () => {
    const f = fakes();
    const times: number[] = [];
    const stop = startFrameLoop((t) => times.push(t), f.deps);
    f.frame(16);
    f.frame(32);
    expect(times).toEqual([16, 32]);

    stop();
    f.frame(48);
    expect(times).toEqual([16, 32]);
    expect(f.pending()).toBe(0);
    expect(f.listeners()).toBe(0);
  });

  it("pauses while the tab is hidden and resumes when visible", () => {
    const f = fakes();
    let draws = 0;
    startFrameLoop(() => draws++, f.deps);
    f.frame();
    f.setHidden(true);
    f.frame();
    f.frame();
    expect(draws).toBe(1);
    expect(f.pending()).toBe(0);

    f.setHidden(false);
    f.frame();
    expect(draws).toBe(2);
    // Becoming visible twice doesn't start a second loop.
    f.setHidden(false);
    expect(f.pending()).toBe(1);
  });

  it("can be stopped from inside a frame", () => {
    const f = fakes();
    let draws = 0;
    const stop = startFrameLoop(() => {
      if (++draws === 2) stop();
    }, f.deps);
    f.frame();
    f.frame();
    f.frame();
    expect(draws).toBe(2);
    expect(f.pending()).toBe(0);
  });

  it("doesn't restart after stopping when the tab becomes visible", () => {
    const f = fakes();
    const stop = startFrameLoop(() => {}, f.deps);
    f.setHidden(true);
    stop();
    f.setHidden(false);
    expect(f.pending()).toBe(0);
  });

  it("doesn't start while the tab is already hidden", () => {
    const f = fakes();
    f.setHidden(true);
    let draws = 0;
    startFrameLoop(() => draws++, f.deps);
    f.frame();
    expect(draws).toBe(0);
  });
});
