import { PHASES, type Phase } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { transitionPhase, type MatchEvent } from "./stateMachine.js";

const ALL_EVENTS: MatchEvent[] = [
  "ALL_READY",
  "THEME_DRAW_ENDED",
  "BUILD_ENDED",
  "REVEAL_ENDED",
  "REVEAL_ENDED_NO_SPECTATORS",
  "VOTING_ENDED",
  "REMATCH",
  "DISCONNECT_TIMEOUT",
];

const ALLOWED: [Phase, MatchEvent, Phase][] = [
  ["lobby", "ALL_READY", "themeDraw"],
  ["themeDraw", "THEME_DRAW_ENDED", "build"],
  ["build", "BUILD_ENDED", "reveal"],
  ["build", "DISCONNECT_TIMEOUT", "lobby"],
  ["reveal", "REVEAL_ENDED", "voting"],
  ["reveal", "REVEAL_ENDED_NO_SPECTATORS", "results"],
  ["voting", "VOTING_ENDED", "results"],
  ["results", "REMATCH", "lobby"],
];

describe("transitionPhase", () => {
  it("allows every edge defined in plan §6.4", () => {
    for (const [from, event, expected] of ALLOWED) {
      expect(transitionPhase(from, event)).toBe(expected);
    }
  });

  it("rejects every edge not defined in plan §6.4", () => {
    const allowedSet = new Set(ALLOWED.map(([from, event]) => `${from}:${event}`));

    for (const phase of PHASES) {
      for (const event of ALL_EVENTS) {
        if (allowedSet.has(`${phase}:${event}`)) continue;
        expect(transitionPhase(phase, event)).toBeNull();
      }
    }
  });
});
