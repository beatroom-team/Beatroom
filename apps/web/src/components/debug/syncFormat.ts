/**
 * Pure helpers for the dev-only sync debug overlay (#31, guide §7 "Measure drift").
 */

/** The overlay shows only in dev, with `?debug=sync` in the URL. */
export function wantsSyncOverlay(dev: boolean, search: string): boolean {
  return dev && new URLSearchParams(search).get("debug") === "sync";
}

const NA = "n/a";

/** `+4.0 ms` / `-12.5 ms`; n/a for null. */
export function formatSignedMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return NA;
  return `${ms < 0 ? "-" : "+"}${Math.abs(ms).toFixed(1)} ms`;
}

/** `25.0 ms`; n/a for null. */
export function formatMs(ms: number | null): string {
  return ms === null || !Number.isFinite(ms) ? NA : `${ms.toFixed(1)} ms`;
}

/** A latency in seconds shown in ms; n/a when the browser doesn't report it. */
export function formatLatency(sec: number | null): string {
  return formatMs(sec === null ? null : sec * 1000);
}

/** A server timestamp as whole ms; n/a for null. */
export function formatServerMs(ms: number | null): string {
  return ms === null || !Number.isFinite(ms) ? NA : String(Math.round(ms));
}

/** `3 s ago` since `atMs`, or `never`. */
export function formatAge(atMs: number | null, nowMs: number): string {
  if (atMs === null) return "never";
  return `${Math.max(0, Math.floor((nowMs - atMs) / 1000))} s ago`;
}
