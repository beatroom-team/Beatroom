import type { Logger } from "./logger.js";

/** Render's free tier sleeps after 15 minutes without an incoming request (#168). */
export const KEEP_AWAKE_INTERVAL_MS = 10 * 60_000;

/**
 * UTC hours when the server keeps itself awake: 09:00-02:00 in Istanbul. Not the whole day:
 * a workspace has 750 free hours a month, a full month is up to 744, and running out
 * suspends every free service until the next month. 17 hours a day is at most 527.
 */
export const KEEP_AWAKE_UTC_HOURS = { from: 6, to: 23 } as const;

const PING_TIMEOUT_MS = 30_000;

export function shouldPing(at: Date): boolean {
  const hour = at.getUTCHours();
  return hour >= KEEP_AWAKE_UTC_HOURS.from && hour < KEEP_AWAKE_UTC_HOURS.to;
}

export interface KeepAwakeDeps {
  /** The server's own public URL; without one (local dev, tests) nothing runs. */
  publicUrl: string | undefined;
  logger: Logger;
  fetchFn?: (
    url: string,
    init: { signal: AbortSignal },
  ) => Promise<{ ok: boolean; status: number }>;
  now?: () => Date;
}

/**
 * Requests the server's own health endpoint through its public URL, which Render counts as
 * traffic. It only keeps a running server awake; a sleeping one is woken by the first
 * visitor (the landing page pings as it opens). Returns a function that stops it.
 */
export function startKeepAwake({
  publicUrl,
  logger,
  fetchFn = fetch,
  now = () => new Date(),
}: KeepAwakeDeps): () => void {
  if (!publicUrl) return () => {};
  const url = `${publicUrl}/api/health`;

  async function ping(): Promise<void> {
    try {
      const response = await fetchFn(url, { signal: AbortSignal.timeout(PING_TIMEOUT_MS) });
      if (!response.ok) {
        logger.warn("server", "Keep-awake ping was refused", { status: response.status });
      }
    } catch (err) {
      // Nothing to undo: the next interval tries again.
      logger.error("server", "Keep-awake ping failed", err);
    }
  }

  const timer = setInterval(() => {
    if (shouldPing(now())) void ping();
  }, KEEP_AWAKE_INTERVAL_MS);
  // Never the reason the process stays alive.
  timer.unref();
  logger.info("server", "Keep-awake pings on");
  return () => {
    clearInterval(timer);
  };
}
