import type { Timer } from "../net/clockSync";

/** A manual timer for network timers in tests: nothing runs until `advance`. */
export function createFakeTimer() {
  let time = 0;
  let nextId = 0;
  const pending = new Map<number, { at: number; callback: () => void }>();
  const timer: Timer = (callback, ms) => {
    const id = nextId++;
    pending.set(id, { at: time + ms, callback });
    return () => {
      pending.delete(id);
    };
  };
  return {
    timer,
    /** How many timers wait to fire. */
    get pending() {
      return pending.size;
    },
    /** Moves time on, firing due timers in order (including ones they schedule). */
    advance(ms: number) {
      const until = time + ms;
      for (;;) {
        const due = [...pending].filter(([, t]) => t.at <= until).sort((a, b) => a[1].at - b[1].at);
        const first = due[0];
        if (!first) break;
        pending.delete(first[0]);
        time = first[1].at;
        first[1].callback();
      }
      time = until;
    },
  };
}
