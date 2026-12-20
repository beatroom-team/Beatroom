import {
  BPM_MAX,
  BPM_MIN,
  CHAOS_EFFECT_DURATION_MS,
  ERROR_CODES,
  MIX_TRACK_IDS,
} from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { canEditTrack } from "../../rooms/permissions.js";
import { chaosRoom, rngOf } from "../../test/chaosFixtures.js";
import { freeze } from "./freeze.js";
import { DEFAULT_CHAOS_EVENTS } from "./index.js";
import { mirror } from "./mirror.js";
import { muteRoulette } from "./muteRoulette.js";
import { tempoShift } from "./tempoShift.js";
import { trackSwap } from "./trackSwap.js";

const KEYS = 0.99; // the last of MIX_TRACK_IDS
const DOWN = 0;
const UP = 0.5;

describe("chaos event definitions (plan §2.3)", () => {
  it("registers the five events in plan order; only Freeze and Mute Roulette expire", () => {
    expect(DEFAULT_CHAOS_EVENTS.map((e) => e.type)).toEqual([
      "tempoShift",
      "trackSwap",
      "freeze",
      "mirror",
      "muteRoulette",
    ]);
    expect(DEFAULT_CHAOS_EVENTS.filter((e) => e.expire)).toEqual([freeze, muteRoulette]);
  });

  it("leaves the version bump to the engine", () => {
    for (const event of DEFAULT_CHAOS_EVENTS) {
      const { room } = chaosRoom(4);
      const effect = event.apply(room, rngOf(), 0);
      event.expire?.(room, effect, CHAOS_EFFECT_DURATION_MS);
      expect(room.version).toBe(0);
    }
  });
});

describe("Tempo Shift", () => {
  it.each([
    { from: 120, rng: [UP, 0], delta: 10 },
    { from: 120, rng: [UP, 0.999], delta: 20 },
    { from: 120, rng: [DOWN, 0.5], delta: -15 },
    { from: BPM_MAX, rng: [UP, 0.999], delta: -20 },
    { from: BPM_MAX - 10, rng: [UP, 0], delta: 10 },
    { from: BPM_MIN, rng: [DOWN, 0], delta: 10 },
    { from: BPM_MIN + 5, rng: [DOWN, 0.999], delta: 20 },
  ])("from $from with rng $rng applies and reports $delta", ({ from, rng, delta }) => {
    const { room } = chaosRoom(1);
    room.bpm = from;
    const effect = tempoShift.apply(room, rngOf(...rng), 0);
    expect(effect).toEqual({
      params: { bpmDelta: delta },
      endsAt: null,
      broadcasts: [{ kind: "bpm" }],
    });
    expect(room.bpm).toBe(from + delta);
  });

  it("re-anchors at the next bar of the old tempo while playing", () => {
    const { room } = chaosRoom(1);
    room.transport = { playing: true, startAt: 300 };
    tempoShift.apply(room, rngOf(UP, 0), 5_000);
    // 120 BPM: bars at 300, 4300, 8300.
    expect(room.transport).toEqual({ playing: true, startAt: 8_300 });
  });

  it("keeps startAt null while stopped", () => {
    const { room } = chaosRoom(1);
    tempoShift.apply(room, rngOf(UP, 0), 5_000);
    expect(room.transport).toEqual({ playing: false, startAt: null });
  });
});

describe("Track Swap", () => {
  it("gives each of 4 players the previous player's tracks, keys included", () => {
    const { room, players } = chaosRoom(4);
    const before = room.chaos!.ownership;
    const effect = trackSwap.apply(room, rngOf(), 0);
    expect(effect).toEqual({ params: {}, endsAt: null, broadcasts: [{ kind: "ownership" }] });
    const after = room.chaos!.ownership;
    players.forEach((p, i) => expect(after[p.id]).toEqual(before[players[(i + 3) % 4]!.id]));
    expect(Object.values(after).flat().sort()).toEqual([...MIX_TRACK_IDS].sort());
  });

  it("changes nothing with 1 player", () => {
    const { room, players } = chaosRoom(1);
    trackSwap.apply(room, rngOf(), 0);
    expect(room.chaos!.ownership).toEqual({ [players[0]!.id]: [...MIX_TRACK_IDS] });
  });
});

describe("Freeze", () => {
  it.each([
    [0, "kick"],
    [KEYS, "keys"],
  ] as const)("rng %s locks %s for its owner for 10 s", (value, trackId) => {
    const { room, players } = chaosRoom(1);
    const effect = freeze.apply(room, rngOf(value), 1_000);
    const endsAt = 1_000 + CHAOS_EFFECT_DURATION_MS;
    expect(effect).toEqual({ params: { trackId }, endsAt, broadcasts: [] });

    const denied = () => canEditTrack(room, players[0]!, "main", trackId, endsAt - 1);
    expect(denied()).toBe(ERROR_CODES.TRACK_FROZEN);
    expect(freeze.expire!(room, effect, endsAt)).toEqual([]);
    expect(denied()).toBeNull();
  });

  it("does not lift a newer freeze of the same track", () => {
    const { room } = chaosRoom(1);
    const older = freeze.apply(room, rngOf(0), 0);
    const newer = freeze.apply(room, rngOf(0), 5_000);
    freeze.expire!(room, older, 10_000);
    expect(room.chaos!.frozen.kick).toBe(newer.endsAt);
  });
});

describe("Mirror", () => {
  it("moves drum step s to 31 - s and keeps the authors", () => {
    const { room } = chaosRoom(1);
    const kick = room.grids.main!.tracks[0]!;
    kick.pattern[0] = "a";
    kick.pattern[5] = "b";
    const effect = mirror.apply(room, rngOf(0), 0);
    expect(effect).toEqual({
      params: { trackId: "kick" },
      endsAt: null,
      broadcasts: [{ kind: "snapshot" }],
    });
    expect(kick.pattern).toHaveLength(32);
    expect(kick.pattern.flatMap((by, step) => (by ? [[step, by]] : []))).toEqual([
      [26, "b"],
      [31, "a"],
    ]);
  });

  it("mirrors the melody when keys is picked", () => {
    const { room } = chaosRoom(1);
    room.grids.main!.keys.notes = [{ step: 2, pitch: 60, by: "a" }];
    expect(mirror.apply(room, rngOf(KEYS), 0).params).toEqual({ trackId: "keys" });
    expect(room.grids.main!.keys.notes).toEqual([{ step: 29, pitch: 60, by: "a" }]);
  });
});

describe("Mute Roulette", () => {
  it.each([
    [0, "kick"],
    [KEYS, "keys"],
  ] as const)("rng %s mutes %s for 10 s, then restores it", (value, trackId) => {
    const { room } = chaosRoom(1);
    const grid = room.grids.main!;
    const track = trackId === "keys" ? grid.keys : grid.tracks[0]!;
    const broadcasts = [{ kind: "track", trackId }];

    const effect = muteRoulette.apply(room, rngOf(value), 1_000);
    expect(effect).toEqual({
      params: { trackId },
      endsAt: 1_000 + CHAOS_EFFECT_DURATION_MS,
      broadcasts,
    });
    expect(track.muted).toBe(true);

    expect(muteRoulette.expire!(room, effect, 11_000)).toEqual(broadcasts);
    expect(track.muted).toBe(false);
    expect(room.chaos!.muted).toEqual({});
  });

  it("keeps a track muted that already was, and reports nothing to send", () => {
    const { room } = chaosRoom(1);
    const kick = room.grids.main!.tracks[0]!;
    kick.muted = true;
    const effect = muteRoulette.apply(room, rngOf(0), 0);
    expect(muteRoulette.expire!(room, effect, 10_000)).toEqual([]);
    expect(kick.muted).toBe(true);
    expect(room.chaos!.muted).toEqual({});
  });

  it("when two overlap on a track, only the newer one restores the original state", () => {
    const { room } = chaosRoom(1);
    const kick = room.grids.main!.tracks[0]!;
    const older = muteRoulette.apply(room, rngOf(0), 0);
    const newer = muteRoulette.apply(room, rngOf(0), 5_000);
    expect(muteRoulette.expire!(room, older, 10_000)).toEqual([]);
    expect(kick.muted).toBe(true);
    expect(muteRoulette.expire!(room, newer, 15_000)).toHaveLength(1);
    expect(kick.muted).toBe(false);
  });
});
