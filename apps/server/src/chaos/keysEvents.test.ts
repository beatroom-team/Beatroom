import { MIX_TRACK_IDS } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { RoomManager } from "../rooms/RoomManager.js";
import { chaosRoom } from "../test/chaosFixtures.js";
import { DEFAULT_CHAOS_EVENTS } from "./events/index.js";

const event = (type: string) => DEFAULT_CHAOS_EVENTS.find((e) => e.type === type)!;
/** An rng that always lands on the keys track, the last of MIX_TRACK_IDS. */
const pickKeys = () => (MIX_TRACK_IDS.length - 0.5) / MIX_TRACK_IDS.length;

describe("chaos events on the keys track (plan §2.4)", () => {
  it("Mirror reverses the melody and keeps pitch and author", () => {
    const room = new RoomManager().createRoom("chaos");
    room.grids.main!.keys.notes = [
      { step: 0, pitch: 60, by: "a" },
      { step: 5, pitch: 67, by: "b" },
    ];
    const result = event("mirror").apply(room, pickKeys, 0);
    expect(result.params).toEqual({ trackId: "keys" });
    expect(room.grids.main!.keys.notes).toEqual([
      { step: 31, pitch: 60, by: "a" },
      { step: 26, pitch: 67, by: "b" },
    ]);
  });

  it("Mute Roulette mutes keys and restores it when it expires", () => {
    const { room } = chaosRoom(1);
    const result = event("muteRoulette").apply(room, pickKeys, 1_000);
    expect(result.params).toEqual({ trackId: "keys" });
    expect(room.grids.main!.keys.muted).toBe(true);
    event("muteRoulette").expire?.(room, result, 11_000);
    expect(room.grids.main!.keys.muted).toBe(false);
  });

  it("drum tracks are still picked by the same rng values", () => {
    const room = new RoomManager().createRoom("chaos");
    room.grids.main!.tracks[0]!.pattern[0] = "a";
    const result = event("mirror").apply(room, () => 0, 0);
    expect(result.params).toEqual({ trackId: "kick" });
    expect(room.grids.main!.tracks[0]!.pattern[31]).toBe("a");
  });
});
