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

/** Starts a download of `text` in the browser. */
export function downloadText(fileName: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
