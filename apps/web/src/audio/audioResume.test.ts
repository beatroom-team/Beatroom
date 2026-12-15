import { describe, expect, it, vi } from "vitest";
import {
  GESTURE_EVENTS,
  decideResume,
  startAudioResume,
  type ContextState,
  type ListenerTarget,
} from "./audioResume";

/** Listeners by event type; tests dispatch events themselves. */
function fakeTarget() {
  const listeners = new Map<string, Set<() => void>>();
  const add = (type: string, fn: () => void) => {
    listeners.set(type, (listeners.get(type) ?? new Set()).add(fn));
  };
  const remove = (type: string, fn: () => void) => {
    listeners.get(type)?.delete(fn);
  };
  const target: ListenerTarget = { addEventListener: add, removeEventListener: remove };
  return {
    target,
    add,
    remove,
    dispatch: (type: string) => [...(listeners.get(type) ?? [])].forEach((fn) => fn()),
    count: (type: string) => listeners.get(type)?.size ?? 0,
    total: () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0),
  };
}

/**
 * A page and an AudioContext. `resume()` moves the context to `resumeTo` (running by
 * default; "suspended" plays an iOS context that wants a gesture) and fires statechange.
 */
function fakes(initial: ContextState = "running") {
  const doc = fakeTarget();
  const win = fakeTarget();
  const ctx = fakeTarget();
  const page = { hidden: false };
  const context = {
    state: initial,
    resumeTo: "running" as ContextState,
    resume: vi.fn(() => {
      context.setState(context.resumeTo);
      return Promise.resolve();
    }),
    setState(next: ContextState) {
      if (next === context.state) return;
      context.state = next;
      ctx.dispatch("statechange");
    },
    addEventListener: ctx.add,
    removeEventListener: ctx.remove,
  };
  const callbacks = {
    onResumed: vi.fn(),
    onRunning: vi.fn(),
    onSuspended: vi.fn(),
    onNeedsGesture: vi.fn(),
  };
  const deps = {
    doc: {
      get hidden() {
        return page.hidden;
      },
      addEventListener: doc.add,
      removeEventListener: doc.remove,
    },
    win: win.target,
    context,
    ...callbacks,
  };
  return {
    deps,
    context,
    ...callbacks,
    doc,
    win,
    ctx,
    setHidden(hidden: boolean) {
      page.hidden = hidden;
      doc.dispatch("visibilitychange");
    },
    setHiddenQuietly(hidden: boolean) {
      page.hidden = hidden;
    },
  };
}

/** Lets resume() promises settle (microtasks only, no timers). */
const settle = () => Promise.resolve().then(() => Promise.resolve());

describe("decideResume", () => {
  const states: ContextState[] = ["running", "suspended", "interrupted", "closed"];
  const cases = states.flatMap((contextState) =>
    [false, true].flatMap((hidden) =>
      [false, true].flatMap((loaded) =>
        [false, true].map((afterResume) => ({ contextState, hidden, loaded, afterResume })),
      ),
    ),
  );

  it.each(cases)(
    "$contextState, hidden $hidden, loaded $loaded, after resume $afterResume",
    (input) => {
      const expected =
        input.contextState === "running" ||
        input.contextState === "closed" ||
        input.hidden ||
        !input.loaded
          ? "none"
          : input.afterResume
            ? "gesture"
            : "resume";
      expect(decideResume(input)).toBe(expected);
    },
  );

  it("never resumes a closed context", () => {
    for (const hidden of [false, true]) {
      for (const afterResume of [false, true]) {
        expect(decideResume({ hidden, contextState: "closed", loaded: true, afterResume })).toBe(
          "none",
        );
      }
    }
  });

  it("treats an unknown state as not running", () => {
    expect(decideResume({ hidden: false, contextState: "weird", loaded: true })).toBe("resume");
  });
});

describe("startAudioResume", () => {
  it("does nothing while the context runs, even when the page becomes visible", async () => {
    const f = fakes();
    startAudioResume(f.deps);
    f.setHidden(true);
    f.setHidden(false);
    f.win.dispatch("pageshow");
    await settle();
    expect(f.context.resume).not.toHaveBeenCalled();
    expect(f.onResumed).not.toHaveBeenCalled();
    expect(f.onNeedsGesture).not.toHaveBeenCalled();
  });

  it("resumes a context suspended while hidden once the page is visible", async () => {
    const f = fakes();
    startAudioResume(f.deps);
    f.setHidden(true);
    f.context.setState("suspended"); // Safari suspends the hidden tab
    expect(f.onSuspended).toHaveBeenCalledTimes(1);
    expect(f.context.resume).not.toHaveBeenCalled(); // not while hidden

    f.setHidden(false);
    expect(f.context.resume).toHaveBeenCalledTimes(1);
    await settle();
    expect(f.context.state).toBe("running");
    expect(f.onResumed).toHaveBeenCalledTimes(1);
    expect(f.onRunning).toHaveBeenCalled();
    expect(f.onNeedsGesture).not.toHaveBeenCalled();
  });

  it("resumes an iOS 'interrupted' context too", async () => {
    const f = fakes();
    startAudioResume(f.deps);
    f.context.setState("interrupted"); // visible: tries at once
    expect(f.context.resume).toHaveBeenCalledTimes(1);
    await settle();
    expect(f.onResumed).toHaveBeenCalledTimes(1);
  });

  it("asks for a gesture when the resume doesn't take, and the next gesture resumes once", async () => {
    const f = fakes();
    startAudioResume(f.deps);
    f.setHidden(true);
    f.context.setState("suspended");
    f.context.resumeTo = "suspended"; // iOS: no resume without a gesture

    f.setHidden(false);
    await settle();
    expect(f.onNeedsGesture).toHaveBeenCalledTimes(1);
    expect(f.onResumed).not.toHaveBeenCalled();
    for (const type of GESTURE_EVENTS) expect(f.doc.count(type)).toBe(1);

    f.context.resumeTo = "running";
    f.doc.dispatch("touchend");
    expect(f.context.resume).toHaveBeenCalledTimes(2); // synchronously, inside the gesture
    await settle();
    expect(f.onResumed).toHaveBeenCalledTimes(1);
    for (const type of GESTURE_EVENTS) expect(f.doc.count(type)).toBe(0);

    f.doc.dispatch("pointerdown");
    f.doc.dispatch("keydown");
    expect(f.context.resume).toHaveBeenCalledTimes(2);
  });

  it("asks again when a gesture still doesn't resume", async () => {
    const f = fakes("suspended");
    f.context.resumeTo = "suspended";
    startAudioResume(f.deps);
    await settle();
    expect(f.onNeedsGesture).toHaveBeenCalledTimes(1);
    f.doc.dispatch("keydown");
    await settle();
    expect(f.onNeedsGesture).toHaveBeenCalledTimes(2);
    expect(f.doc.count("keydown")).toBe(1);
  });

  it("asks for a gesture when resume() rejects", async () => {
    const f = fakes("suspended");
    f.context.resume.mockImplementation(() => Promise.reject(new Error("not allowed")));
    startAudioResume(f.deps);
    await settle();
    expect(f.onNeedsGesture).toHaveBeenCalledTimes(1);
  });

  it("checks again on pageshow (back/forward cache)", async () => {
    const f = fakes();
    startAudioResume(f.deps);
    f.setHidden(true);
    f.context.setState("suspended");
    // Restored from the back/forward cache: visible again, announced by pageshow only.
    f.setHiddenQuietly(false);
    f.win.dispatch("pageshow");
    expect(f.context.resume).toHaveBeenCalledTimes(1);
    await settle();
    expect(f.onResumed).toHaveBeenCalledTimes(1);
  });

  it("re-aligns once when the browser resumes the context by itself", async () => {
    const f = fakes();
    startAudioResume(f.deps);
    f.setHidden(true);
    f.context.setState("suspended");
    f.context.setState("running"); // e.g. desktop Safari resuming on its own
    expect(f.onResumed).toHaveBeenCalledTimes(1);
    f.setHidden(false);
    await settle();
    expect(f.context.resume).not.toHaveBeenCalled();
    expect(f.onResumed).toHaveBeenCalledTimes(1);
  });

  it("never resumes a closed context", async () => {
    const f = fakes();
    startAudioResume(f.deps);
    f.context.setState("closed");
    f.setHidden(true);
    f.setHidden(false);
    f.win.dispatch("pageshow");
    await settle();
    expect(f.context.resume).not.toHaveBeenCalled();
    expect(f.onNeedsGesture).not.toHaveBeenCalled();
  });

  it("does nothing before the samples are loaded", async () => {
    const f = fakes("suspended");
    startAudioResume({ ...f.deps, isLoaded: () => false });
    f.setHidden(false);
    await settle();
    expect(f.context.resume).not.toHaveBeenCalled();
  });

  it("stop() removes every listener, gesture ones included", async () => {
    const f = fakes("suspended");
    f.context.resumeTo = "suspended";
    const stop = startAudioResume(f.deps);
    await settle();
    expect(f.doc.count("pointerdown")).toBe(1);
    expect(f.win.count("pageshow")).toBe(1);
    expect(f.ctx.count("statechange")).toBe(1);

    stop();
    expect(f.doc.total()).toBe(0);
    expect(f.win.total()).toBe(0);
    expect(f.ctx.total()).toBe(0);
    f.context.resume.mockClear();
    f.setHidden(false);
    f.context.setState("interrupted");
    expect(f.context.resume).not.toHaveBeenCalled();
  });

  it("ignores a resume that settles after stop()", async () => {
    const f = fakes("suspended");
    f.context.resumeTo = "suspended";
    const stop = startAudioResume(f.deps);
    expect(f.context.resume).toHaveBeenCalledTimes(1);
    stop();
    await settle();
    expect(f.onNeedsGesture).not.toHaveBeenCalled();
    expect(f.doc.total()).toBe(0);
  });
});
