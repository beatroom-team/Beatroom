import { describe, expect, it, vi } from "vitest";
import { createRoomState } from "../../store/roomState";
import {
  REVOKE_DELAY_MS,
  beatFileName,
  beatToJson,
  downloadBlob,
  downloadText,
} from "./exportBeat";

describe("beat export", () => {
  it("keeps steps, mix and BPM but no user ids", () => {
    const state = createRoomState({ code: "k7x2mq", mode: "chaos", bpm: 104 });
    state.grids.main!.tracks[0]!.pattern[4] = "user-123";
    const json = beatToJson(state);
    const beat = JSON.parse(json) as { bpm: number; tracks: { id: string; steps: number[] }[] };
    expect(beat.bpm).toBe(104);
    expect(beat.tracks[0]!.steps[4]).toBe(1);
    expect(beat.tracks[0]!.steps.filter(Boolean)).toHaveLength(1);
    expect(json).not.toContain("user-123");
    expect(beatFileName("k7x2mq")).toBe("beatroom-chaos-k7x2mq.json");
  });

  it("downloads through a temporary link", () => {
    vi.useFakeTimers();
    const create = vi.fn(() => "blob:beat");
    const revoke = vi.fn();
    vi.stubGlobal("URL", { ...URL, createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    downloadText("beat.json", "{}");
    expect(click).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(REVOKE_DELAY_MS);
    expect(revoke).toHaveBeenCalledWith("blob:beat");
    vi.unstubAllGlobals();
    vi.useRealTimers();
    click.mockRestore();
  });

  it("downloads a blob from a link in the page and revokes its URL only later", () => {
    const blob = new Blob(["RIFF"], { type: "audio/wav" });
    const create = vi.fn((_blob: Blob) => "blob:wav");
    const revoke = vi.fn();
    vi.stubGlobal("URL", { ...URL, createObjectURL: create, revokeObjectURL: revoke });
    const clicked: { href: string; download: string; inPage: boolean }[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push({ href: this.href, download: this.download, inPage: this.isConnected });
    });
    const queued: { run: () => void; ms: number }[] = [];
    downloadBlob("beat.wav", blob, { later: (run, ms) => queued.push({ run, ms }) });
    expect(create).toHaveBeenCalledWith(blob);
    expect(clicked).toEqual([{ href: "blob:wav", download: "beat.wav", inPage: true }]);
    expect(document.querySelector("a[download]")).toBeNull(); // removed again
    expect(revoke).not.toHaveBeenCalled();
    expect(queued.map((q) => q.ms)).toEqual([REVOKE_DELAY_MS]);
    queued[0]!.run();
    expect(revoke).toHaveBeenCalledWith("blob:wav");
    vi.unstubAllGlobals();
    click.mockRestore();
  });
});
