import { describe, expect, it, vi } from "vitest";
import { createRoomState } from "../../store/roomState";
import { beatFileName, beatToJson, downloadText } from "./exportBeat";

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
    const create = vi.fn(() => "blob:beat");
    const revoke = vi.fn();
    vi.stubGlobal("URL", { ...URL, createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    downloadText("beat.json", "{}");
    expect(click).toHaveBeenCalledOnce();
    expect(revoke).toHaveBeenCalledWith("blob:beat");
    vi.unstubAllGlobals();
    click.mockRestore();
  });
});
