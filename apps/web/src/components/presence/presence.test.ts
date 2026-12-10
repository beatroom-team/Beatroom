import { describe, expect, it } from "vitest";
import { spectatorSummary, splitPresence, watchingLabel, type PresenceUser } from "./presence";

const user = (id: string, role: PresenceUser["role"] = "player"): PresenceUser => ({
  id,
  nickname: id.toUpperCase(),
  color: "#fff",
  role,
});

describe("splitPresence", () => {
  it("separates players and spectators, keeping join order", () => {
    const { players, spectators } = splitPresence(
      [user("a"), user("s1", "spectator"), user("b"), user("s2", "spectator")],
      "a",
    );
    expect(players.map((u) => u.id)).toEqual(["a", "b"]);
    expect(spectators.map((u) => u.id)).toEqual(["s1", "s2"]);
  });

  it("puts me first among players", () => {
    const { players } = splitPresence([user("a"), user("b"), user("me")], "me");
    expect(players.map((u) => u.id)).toEqual(["me", "a", "b"]);
  });

  it("does not move a spectator me into players", () => {
    const { players, spectators } = splitPresence([user("a"), user("me", "spectator")], "me");
    expect(players.map((u) => u.id)).toEqual(["a"]);
    expect(spectators.map((u) => u.id)).toEqual(["me"]);
  });
});

describe("watchingLabel", () => {
  it("counts spectators", () => {
    expect(watchingLabel(0)).toBe("No one watching");
    expect(watchingLabel(1)).toBe("1 watching");
    expect(watchingLabel(12)).toBe("12 watching");
  });
});

describe("spectatorSummary", () => {
  it("lists names, cut after the limit", () => {
    expect(spectatorSummary([])).toBe("No spectators");
    expect(spectatorSummary([user("ana", "spectator")])).toBe("Spectators: ANA");
    const many = ["a", "b", "c", "d"].map((id) => user(id, "spectator"));
    expect(spectatorSummary(many, 2)).toBe("Spectators: A, B and 2 more");
  });
});
