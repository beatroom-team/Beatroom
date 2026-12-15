import { describe, expect, it } from "vitest";
import { BPM_MAX, BPM_MIN, STEPS, VOLUME_MAX, VOLUME_MIN } from "./constants.js";
import {
  FinishWorkSchema,
  RECORD_NAME_MAX,
  CastVoteSchema,
  ChooseSideSchema,
  ClockPingSchema,
  CreateRoomSchema,
  CursorMoveSchema,
  JoinRoomSchema,
  PlaySchema,
  RematchSchema,
  RoomCodeParamSchema,
  SetBpmSchema,
  SetNoteSchema,
  SetReadySchema,
  SetTrackSchema,
  StopSchema,
  ToggleStepSchema,
} from "./schemas.js";

describe("REST schemas", () => {
  it("validates CreateRoomSchema for all modes and rejects unknown modes", () => {
    for (const mode of ["jam", "duel", "team", "chaos"]) {
      expect(CreateRoomSchema.safeParse({ mode }).success).toBe(true);
    }
    expect(CreateRoomSchema.safeParse({ mode: "solo" }).success).toBe(false);
    expect(CreateRoomSchema.safeParse({}).success).toBe(false);
  });

  it("validates 6-char lowercase alphanumeric room codes", () => {
    expect(RoomCodeParamSchema.safeParse({ code: "k7x2mq" }).success).toBe(true);
    expect(RoomCodeParamSchema.safeParse({ code: "K7X2MQ" }).success).toBe(false);
    expect(RoomCodeParamSchema.safeParse({ code: "k7x2m" }).success).toBe(false);
    expect(RoomCodeParamSchema.safeParse({ code: "k7x2mq1" }).success).toBe(false);
    expect(RoomCodeParamSchema.safeParse({ code: "k7x-mq" }).success).toBe(false);
  });
});

describe("JoinRoomSchema", () => {
  const valid = {
    roomCode: "k7x2mq",
    nickname: "  Mehmet  ",
    color: "#00ffaa",
    role: "player",
  };

  it("trims nickname and accepts valid player or spectator payloads", () => {
    const parsed = JoinRoomSchema.parse(valid);
    expect(parsed.nickname).toBe("Mehmet");
    expect(JoinRoomSchema.safeParse({ ...valid, role: "spectator" }).success).toBe(true);
  });

  it("rejects empty nicknames, oversized nicknames, invalid colors and unknown roles", () => {
    expect(JoinRoomSchema.safeParse({ ...valid, nickname: "   " }).success).toBe(false);
    expect(JoinRoomSchema.safeParse({ ...valid, nickname: "a".repeat(25) }).success).toBe(false);
    expect(JoinRoomSchema.safeParse({ ...valid, color: "red" }).success).toBe(false);
    expect(JoinRoomSchema.safeParse({ ...valid, color: "#fff" }).success).toBe(false);
    expect(JoinRoomSchema.safeParse({ ...valid, role: "admin" }).success).toBe(false);
  });
});

describe("ToggleStepSchema", () => {
  it("accepts boundary step indices 0 and STEPS - 1", () => {
    expect(
      ToggleStepSchema.safeParse({ gridId: "main", trackId: "kick", step: 0, value: true }).success,
    ).toBe(true);
    expect(
      ToggleStepSchema.safeParse({
        gridId: "A",
        trackId: "synth",
        step: STEPS - 1,
        value: false,
      }).success,
    ).toBe(true);
  });

  it("rejects out-of-range, non-integer steps and unknown tracks or grids", () => {
    expect(
      ToggleStepSchema.safeParse({ gridId: "main", trackId: "kick", step: -1, value: true })
        .success,
    ).toBe(false);
    expect(
      ToggleStepSchema.safeParse({ gridId: "main", trackId: "kick", step: STEPS, value: true })
        .success,
    ).toBe(false);
    expect(
      ToggleStepSchema.safeParse({ gridId: "main", trackId: "kick", step: 1.5, value: true })
        .success,
    ).toBe(false);
    expect(
      ToggleStepSchema.safeParse({ gridId: "C", trackId: "kick", step: 0, value: true }).success,
    ).toBe(false);
    expect(
      ToggleStepSchema.safeParse({ gridId: "main", trackId: "guitar", step: 0, value: true })
        .success,
    ).toBe(false);
  });
});

describe("SetBpmSchema", () => {
  it("accepts inclusive BPM_MIN and BPM_MAX integers", () => {
    expect(SetBpmSchema.safeParse({ bpm: BPM_MIN }).success).toBe(true);
    expect(SetBpmSchema.safeParse({ bpm: BPM_MAX }).success).toBe(true);
  });

  it("rejects out-of-range or decimal BPM values", () => {
    expect(SetBpmSchema.safeParse({ bpm: BPM_MIN - 1 }).success).toBe(false);
    expect(SetBpmSchema.safeParse({ bpm: BPM_MAX + 1 }).success).toBe(false);
    expect(SetBpmSchema.safeParse({ bpm: 120.5 }).success).toBe(false);
  });
});

describe("SetTrackSchema", () => {
  it("accepts valid partial mix and effects patches at boundaries", () => {
    expect(
      SetTrackSchema.safeParse({
        gridId: "main",
        trackId: "snare",
        patch: { volume: VOLUME_MIN },
      }).success,
    ).toBe(true);
    expect(
      SetTrackSchema.safeParse({
        gridId: "B",
        trackId: "hat",
        patch: {
          volume: VOLUME_MAX,
          muted: true,
          effects: { filterFreq: 80, reverbWet: 0, delayWet: 1 },
        },
      }).success,
    ).toBe(true);
  });

  it("rejects empty patches, unknown keys and out-of-range mix values", () => {
    expect(SetTrackSchema.safeParse({ gridId: "main", trackId: "kick", patch: {} }).success).toBe(
      false,
    );
    expect(
      SetTrackSchema.safeParse({ gridId: "main", trackId: "kick", patch: { effects: {} } }).success,
    ).toBe(false);
    expect(
      SetTrackSchema.safeParse({
        gridId: "main",
        trackId: "kick",
        patch: { volume: VOLUME_MIN - 1 },
      }).success,
    ).toBe(false);
    expect(
      SetTrackSchema.safeParse({
        gridId: "main",
        trackId: "kick",
        patch: { effects: { reverbWet: 1.1 } },
      }).success,
    ).toBe(false);
    expect(
      SetTrackSchema.safeParse({
        gridId: "main",
        trackId: "kick",
        patch: { effects: { filterFreq: 25_000 } },
      }).success,
    ).toBe(false);
    expect(
      SetTrackSchema.safeParse({
        gridId: "main",
        trackId: "kick",
        patch: { muted: true, extra: 1 },
      }).success,
    ).toBe(false);
  });
});

describe("Transport, clock, cursor and challenge schemas", () => {
  it("validates Play, Stop and Rematch empty object payloads", () => {
    expect(PlaySchema.safeParse({}).success).toBe(true);
    expect(StopSchema.safeParse({}).success).toBe(true);
    expect(RematchSchema.safeParse({}).success).toBe(true);
    expect(PlaySchema.safeParse(null).success).toBe(false);
  });

  it("validates ClockPing finite timestamps", () => {
    expect(ClockPingSchema.safeParse({ t0: 1_700_000_000_000 }).success).toBe(true);
    expect(ClockPingSchema.safeParse({ t0: Number.NaN }).success).toBe(false);
    expect(ClockPingSchema.safeParse({ t0: Number.POSITIVE_INFINITY }).success).toBe(false);
  });

  it("validates normalized 0..1 CursorMove coordinates", () => {
    expect(CursorMoveSchema.safeParse({ x: 0, y: 1 }).success).toBe(true);
    expect(CursorMoveSchema.safeParse({ x: 0.5, y: 0.25 }).success).toBe(true);
    expect(CursorMoveSchema.safeParse({ x: -0.01, y: 0.5 }).success).toBe(false);
    expect(CursorMoveSchema.safeParse({ x: 0.5, y: 1.01 }).success).toBe(false);
  });

  it("accepts a cursor area and, over the keys, a scale pitch", () => {
    expect(CursorMoveSchema.safeParse({ x: 0.5, y: 0.5, area: "keys", pitch: 64 }).success).toBe(
      true,
    );
    expect(CursorMoveSchema.safeParse({ x: 0.5, y: 0.5, area: "grid" }).success).toBe(true);
    expect(CursorMoveSchema.safeParse({ x: 0.5, y: 0.5, area: "mixer" }).success).toBe(false);
    expect(CursorMoveSchema.safeParse({ x: 0.5, y: 0.5, area: "keys", pitch: 61 }).success).toBe(
      false,
    );
    expect(CursorMoveSchema.safeParse({ x: 0.5, y: 0.5, pitch: 64.5 }).success).toBe(false);
  });

  it("validates ChooseSide, SetReady and CastVote payloads", () => {
    expect(ChooseSideSchema.safeParse({ side: "A" }).success).toBe(true);
    expect(ChooseSideSchema.safeParse({ side: "B" }).success).toBe(true);
    expect(ChooseSideSchema.safeParse({ side: "main" }).success).toBe(false);

    expect(SetReadySchema.safeParse({ ready: true }).success).toBe(true);
    expect(SetReadySchema.safeParse({ ready: "yes" }).success).toBe(false);

    expect(CastVoteSchema.safeParse({ side: "A" }).success).toBe(true);
    expect(CastVoteSchema.safeParse({ side: "C" }).success).toBe(false);
  });
});

describe("SetNoteSchema", () => {
  const valid = { gridId: "main", step: 3, pitch: 60, on: true };

  it("accepts a scale note on a step", () => {
    expect(SetNoteSchema.safeParse(valid).success).toBe(true);
    expect(
      SetNoteSchema.safeParse({ ...valid, gridId: "B", step: 15, pitch: 71, on: false }).success,
    ).toBe(true);
  });

  it("rejects pitches off the scale or out of range", () => {
    for (const pitch of [61, 47, 72, 60.5]) {
      expect(SetNoteSchema.safeParse({ ...valid, pitch }).success).toBe(false);
    }
  });

  it("rejects steps out of range and missing fields", () => {
    expect(SetNoteSchema.safeParse({ ...valid, step: 16 }).success).toBe(false);
    expect(SetNoteSchema.safeParse({ ...valid, step: -1 }).success).toBe(false);
    expect(SetNoteSchema.safeParse({ gridId: "main", step: 1, pitch: 60 }).success).toBe(false);
  });
});

describe("FinishWorkSchema", () => {
  it("trims the record name and collapses its spaces", () => {
    expect(FinishWorkSchema.parse({ name: "  Night   Drive\tEdit " })).toEqual({
      name: "Night Drive Edit",
    });
  });

  it("refuses an empty name, a name over the limit, and control characters", () => {
    for (const name of ["", "   ", "a".repeat(RECORD_NAME_MAX + 1), "Night\u0000Drive", 42]) {
      expect(FinishWorkSchema.safeParse({ name }).success).toBe(false);
    }
    expect(FinishWorkSchema.safeParse({ name: "a".repeat(RECORD_NAME_MAX) }).success).toBe(true);
  });

  it("keeps names in any language and with emoji", () => {
    expect(FinishWorkSchema.parse({ name: "Gece Yarısı 🎧" }).name).toBe("Gece Yarısı 🎧");
  });
});
