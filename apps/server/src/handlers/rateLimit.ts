/**
 * Pure per-key sliding-window rate limiter (guide §5.2: at most 20 cursor-move/s per socket).
 */
export class SlidingWindowRateLimiter {
  private readonly timestamps = new Map<string, number[]>();
  private readonly maxEvents: number;
  private readonly windowMs: number;
  private readonly now: () => number;

  constructor(maxEvents: number, windowMs: number, now: () => number = Date.now) {
    this.maxEvents = maxEvents;
    this.windowMs = windowMs;
    this.now = now;
  }

  /** Returns true if the event is allowed, false if the caller exceeded the limit. */
  allow(key: string): boolean {
    const current = this.now();
    const cutoff = current - this.windowMs;
    const list = this.timestamps.get(key) ?? [];

    let firstValid = 0;
    while (firstValid < list.length && (list[firstValid] ?? 0) <= cutoff) {
      firstValid += 1;
    }
    const recent = firstValid > 0 ? list.slice(firstValid) : list;

    if (recent.length >= this.maxEvents) {
      this.timestamps.set(key, recent);
      return false;
    }

    recent.push(current);
    this.timestamps.set(key, recent);
    return true;
  }

  /** Clears stored timestamps for a disconnected socket. */
  clear(key: string): void {
    this.timestamps.delete(key);
  }
}
