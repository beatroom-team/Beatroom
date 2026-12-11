import { describe, expect, it } from "vitest";
import {
  canTakeSide,
  describeConstraint,
  lobbySides,
  lobbyStatus,
  seatsPerSide,
  sideName,
  type LobbyUser,
} from "./lobbyRules";

const user = (id: string, extra: Partial<LobbyUser> = {}): LobbyUser => ({
  id,
  nickname: id,
  color: "#fff",
  role: "player",
  ...extra,
});

describe("lobby helpers", () => {
  it("has one seat per side in a Duel and two in Team Battle", () => {
    expect(seatsPerSide("duel")).toBe(1);
    expect(seatsPerSide("team")).toBe(2);
  });

  it("splits players by side and keeps spectators apart", () => {
    const sides = lobbySides([
      user("ana", { side: "A" }),
      user("ben"),
      user("cem", { side: "B" }),
      user("dan", { role: "spectator" }),
    ]);
    expect(sides.A.map((u) => u.id)).toEqual(["ana"]);
    expect(sides.B.map((u) => u.id)).toEqual(["cem"]);
    expect(sides.unseated.map((u) => u.id)).toEqual(["ben"]);
    expect(sides.spectators.map((u) => u.id)).toEqual(["dan"]);
  });

  it("only offers a side that has a free seat", () => {
    const users = [user("ana", { side: "A" }), user("ben")];
    expect(canTakeSide(users, "duel", "A", "ben")).toBe(false);
    expect(canTakeSide(users, "duel", "B", "ben")).toBe(true);
    expect(canTakeSide(users, "duel", "A", "ana")).toBe(true);
    expect(canTakeSide(users, "team", "A", "ben")).toBe(true);
  });

  it("says what the lobby is waiting for", () => {
    expect(lobbyStatus([user("ana", { side: "A" })], "duel")).toBe(
      "Waiting for a player on side B",
    );
    expect(lobbyStatus([], "team")).toBe("Waiting for 2 players on team A");
    expect(
      lobbyStatus([user("ana", { side: "A" }), user("ben", { side: "B", ready: true })], "duel"),
    ).toBe("Waiting for ana to get ready");
    expect(
      lobbyStatus(
        [
          user("ana", { side: "A" }),
          user("ben", { side: "A" }),
          user("cem", { side: "B" }),
          user("dan", { side: "B", ready: true }),
        ],
        "team",
      ),
    ).toBe("Waiting for ana, ben and cem to get ready");
    expect(
      lobbyStatus(
        [user("ana", { side: "A", ready: true }), user("ben", { side: "B", ready: true })],
        "duel",
      ),
    ).toBe("Everyone's ready");
  });

  it("describes constraints in plain words with 1-based steps", () => {
    expect(describeConstraint({ kind: "maxTracks", value: 4 })).toBe("Max 4 tracks");
    expect(describeConstraint({ kind: "maxTracks", value: 1 })).toBe("Max 1 track");
    expect(describeConstraint({ kind: "forbidTrack", trackId: "hat" })).toBe("No hat");
    expect(describeConstraint({ kind: "requireStep", trackId: "clap", steps: [4, 12] })).toBe(
      "Clap on steps 5 and 13",
    );
    expect(describeConstraint({ kind: "requireStep", trackId: "kick", steps: [0] })).toBe(
      "Kick on step 1",
    );
  });

  it("calls sides teams in Team Battle", () => {
    expect(sideName("duel", "A")).toBe("Side A");
    expect(sideName("team", "B")).toBe("Team B");
    expect(sideName("team", "A", true)).toBe("team A");
  });
});
