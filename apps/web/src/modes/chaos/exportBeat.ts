import type { RoomState } from "../../store/roomState";

/**
 * The finished beat as a small JSON file (plan §2.3: "saved or exported"). Steps keep only
 * on/off, so nicknames and user ids stay out of a file people may pass around.
 */
export function beatToJson(state: Pick<RoomState, "code" | "bpm" | "grids">): string {
  const tracks = (state.grids.main?.tracks ?? []).map((t) => ({
    id: t.id,
    steps: t.pattern.map((author) => (author === null ? 0 : 1)),
    volume: t.volume,
    muted: t.muted,
    effects: t.effects,
  }));
  return JSON.stringify({ format: "beatroom-beat", version: 1, bpm: state.bpm, tracks }, null, 2);
}

export function beatFileName(code: string): string {
  return `beatroom-chaos-${code}.json`;
}

/** How long the object URL lives after the click: Safari and Firefox read it after `click()`. */
export const REVOKE_DELAY_MS = 1_000;

export interface DownloadDeps {
  /** Runs `revoke` later; a plain timer by default (UI cleanup, not musical timing). */
  later?: (revoke: () => void, ms: number) => void;
}

/**
 * Starts a download of `blob` in the browser: a temporary <a download> in the page, clicked
 * and removed. The URL is revoked after REVOKE_DELAY_MS, not at once: revoking right after
 * the click cancels the download in Safari and sometimes Firefox.
 */
export function downloadBlob(
  fileName: string,
  blob: Blob,
  { later = (revoke, ms) => void setTimeout(revoke, ms) }: DownloadDeps = {},
): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  later(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}

/** Starts a download of `text` in the browser. */
export function downloadText(fileName: string, text: string, deps?: DownloadDeps): void {
  downloadBlob(fileName, new Blob([text], { type: "application/json" }), deps);
}
