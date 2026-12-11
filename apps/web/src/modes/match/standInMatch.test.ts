import { describe, expect, it } from "vitest";
import type { LobbyUser } from "./lobbyRules";
import {
  STAND_IN_THEMES,
  chooseSide,
  drawTheme,
  practiceBeat,
  practicePlayers,
  seatPractice,
  setReady,
} from "./standInMatch";

const me: LobbyUser = { id: "me", nickname: "Arda", color: "#fff", role: "player" };

describe("stand-in match", () => {
  it("draws a theme from the pool with the injected rng", () => {
    expect(drawTheme(() => 0)).toBe(STAND_IN_THEMES[0]);
    expect(drawTheme(() => 0.999)).toBe(STAND_IN_THEMES.at(-1));
  });

  it("adds practice players for every seat but one", () => {
    expect(practicePlayers("duel")).toHaveLength(1);
    expect(practicePlayers("team")).toHaveLength(3);
  });

  it("takes a free side and clears ready", () => {
    const users = [{ ...me, side: "A" as const, ready: true }];
    expect(chooseSide(users, "duel", "me", "B")[0]).toMatchObject({ side: "B", ready: false });
  });

  it("refuses a full side", () => {
    const users = [me, { ...practicePlayers("duel")[0]!, side: "A" as const }];
    expect(chooseSide(users, "duel", "me", "A")).toBe(users);
  });

  it("only lets seated players get ready", () => {
    expect(setReady([me], "me", true)[0]!.ready).toBeUndefined();
    expect(setReady([{ ...me, side: "A" }], "me", true)[0]!.ready).toBe(true);
  });

  it("seats practice players in the free seats", () => {
    const users = seatPractice([{ ...me, side: "A" }, ...practicePlayers("team")], "team", true);
    expect(users.map((u) => [u.id, u.side, u.ready])).toEqual([
      ["me", "A", undefined],
      ["practice-1", "A", true],
      ["practice-2", "B", true],
      ["practice-3", "B", true],
    ]);
  });

  it("builds a practice beat that keeps to the theme", () => {
    const used = (theme: Parameters<typeof practiceBeat>[0]) =>
      practiceBeat(theme, "p")
        .filter((t) => t.pattern.some(Boolean))
        .map((t) => t.id);
    expect(used(STAND_IN_THEMES[0]!)).toEqual(["kick", "snare", "hat", "clap"]);
    expect(used({ title: "x", bpm: 100, constraints: [{ kind: "maxTracks", value: 2 }] })).toEqual([
      "kick",
      "snare",
    ]);
    expect(
      used({ title: "x", bpm: 100, constraints: [{ kind: "forbidTrack", trackId: "kick" }] }),
    ).toEqual(["snare", "hat"]);
    const clap = practiceBeat(STAND_IN_THEMES[0]!, "p").find((t) => t.id === "clap")!;
    expect(clap.pattern[4]).toBe("p");
    expect(clap.pattern[12]).toBe("p");
  });
});
