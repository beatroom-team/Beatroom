import { describe, expect, it } from "vitest";
import { DEFAULT_THEME } from "../match/lobby.js";
import { RoomManager } from "../rooms/RoomManager.js";
import { finishedDuelRoom, SAMPLE_RESULTS } from "../test/matchFixtures.js";
import { buildMatchDocument } from "./matchDocument.js";

const OPTS = { id: "match-1", playedAt: new Date(1_000) };

describe("buildMatchDocument", () => {
  it("builds the plan §9.2 document from the room and the results payload", () => {
    const room = finishedDuelRoom();
    const doc = buildMatchDocument(room, SAMPLE_RESULTS, OPTS)!;

    expect(doc).toEqual({
      _id: "match-1",
      roomCode: room._id,
      mode: "duel",
      theme: room.match!.theme,
      sides: {
        A: {
          players: ["Zed"],
          accountIds: [],
          finalGrid: room.grids.A,
          score: SAMPLE_RESULTS.scores.A,
        },
        B: {
          players: ["Amy"],
          accountIds: [],
          finalGrid: room.grids.B,
          score: SAMPLE_RESULTS.scores.B,
        },
      },
      votes: { A: 2, B: 1 },
      winner: "A",
      judgeComment: "A kept the groove.",
      playedAt: new Date(1_000),
    });
    expect(Object.keys(doc).sort()).toEqual(
      [
        "_id",
        "judgeComment",
        "mode",
        "playedAt",
        "roomCode",
        "sides",
        "theme",
        "votes",
        "winner",
      ].sort(),
    );
  });

  it("records the account ids of signed-in players only (#175)", () => {
    const room = finishedDuelRoom(new RoomManager(), { A: "acc_zed" });
    const doc = buildMatchDocument(room, SAMPLE_RESULTS, OPTS)!;
    expect(doc.sides.A.accountIds).toEqual(["acc_zed"]);
    expect(doc.sides.B.accountIds).toEqual([]);
  });

  it("copies grids, theme and votes so later room changes do not leak in", () => {
    const room = finishedDuelRoom();
    const doc = buildMatchDocument(room, SAMPLE_RESULTS, OPTS)!;

    room.grids.A!.tracks.find((t) => t.id === "kick")!.pattern[0] = null;
    room.match!.theme!.title = "Changed";
    room.match!.votes.A = 99;

    expect(doc.sides.A.finalGrid.tracks.find((t) => t.id === "kick")!.pattern[0]).toBe("u_1");
    expect(doc.theme.title).toBe("Trap");
    expect(doc.votes.A).toBe(2);
  });

  it("sorts nicknames and lists only players of each side", () => {
    const rooms = new RoomManager();
    const room = rooms.createRoom("team");
    const players: [string, string, "A" | "B"][] = [
      ["s1", "Zoe", "A"],
      ["s2", "Bob", "A"],
      ["s3", "Kim", "B"],
    ];
    for (const [socketId, nickname, side] of players) {
      const res = rooms.addUser({
        roomCode: room._id,
        socketId,
        nickname,
        color: "#fff",
        role: "player",
      });
      if (res.ok) res.user.side = side;
    }
    rooms.addUser({
      roomCode: room._id,
      socketId: "s4",
      nickname: "Viewer",
      color: "#fff",
      role: "spectator",
    });

    const doc = buildMatchDocument(room, SAMPLE_RESULTS, OPTS)!;
    expect(doc.mode).toBe("team");
    expect(doc.sides.A.players).toEqual(["Bob", "Zoe"]);
    expect(doc.sides.B.players).toEqual(["Kim"]);
  });

  it("falls back to DEFAULT_THEME when the match has no theme", () => {
    const room = finishedDuelRoom();
    room.match!.theme = null;
    expect(buildMatchDocument(room, SAMPLE_RESULTS, OPTS)!.theme).toEqual(DEFAULT_THEME);
  });

  it("returns null for non-match rooms, a missing match or a missing grid", () => {
    const rooms = new RoomManager();
    expect(buildMatchDocument(rooms.createRoom("jam"), SAMPLE_RESULTS, OPTS)).toBeNull();
    expect(buildMatchDocument(rooms.createRoom("chaos"), SAMPLE_RESULTS, OPTS)).toBeNull();

    const noMatch = finishedDuelRoom();
    delete noMatch.match;
    expect(buildMatchDocument(noMatch, SAMPLE_RESULTS, OPTS)).toBeNull();

    const noGrid = finishedDuelRoom();
    delete noGrid.grids.B;
    expect(buildMatchDocument(noGrid, SAMPLE_RESULTS, OPTS)).toBeNull();
  });
});
