import { createEmptyGrid } from "@beatroom/shared";
import { describe, expect, it } from "vitest";
import { finishedDuelRoom, SAMPLE_RESULTS } from "../../test/matchFixtures.js";
import { buildMatchDocument } from "../matchDocument.js";
import { toRoomDocument } from "../PersistenceService.js";
import { MatchModel } from "./MatchModel.js";
import { RoomModel } from "./RoomModel.js";

// validateSync runs schema validation in memory: no MongoDB connection is opened.
function validMatch() {
  return buildMatchDocument(finishedDuelRoom(), SAMPLE_RESULTS, {
    id: "m1",
    playedAt: new Date(1_000),
  })!;
}

describe("MatchModel", () => {
  it("accepts a document built by buildMatchDocument", () => {
    expect(new MatchModel(validMatch()).validateSync()).toBeUndefined();
  });

  it("rejects an unknown winner", () => {
    const err = new MatchModel({ ...validMatch(), winner: "C" }).validateSync();
    expect(err?.errors.winner).toBeDefined();
  });

  it("rejects a score with a missing criterion", () => {
    const doc = validMatch();
    const { final: _final, ...partial } = doc.sides.B.score;
    const err = new MatchModel({
      ...doc,
      sides: { ...doc.sides, B: { ...doc.sides.B, score: partial } },
    }).validateSync();
    expect(err?.errors["sides.B.score.final"]).toBeDefined();
  });

  it("stores matches in the matches collection", () => {
    expect(MatchModel.collection.collectionName).toBe("matches");
  });
});

describe("RoomModel (shared grid sub-schemas)", () => {
  it("accepts a room document and still allows grids without the keys track", () => {
    const room = toRoomDocument(finishedDuelRoom());
    expect(new RoomModel(room).validateSync()).toBeUndefined();

    const { keys: _keys, ...withoutKeys } = createEmptyGrid();
    expect(
      new RoomModel({ ...room, grids: { A: withoutKeys, B: withoutKeys } }).validateSync(),
    ).toBeUndefined();
  });

  it("accepts a finished record with or without a beat review, and keeps it (#141)", () => {
    const room = toRoomDocument(finishedDuelRoom());
    const finished = { name: "Night Drive", finishedAt: 1, by: "u1" };
    expect(new RoomModel({ ...room, finished }).validateSync()).toBeUndefined();
    const review = SAMPLE_RESULTS.reviews.A;
    const doc = new RoomModel({ ...room, finished: { ...finished, review } });
    expect(doc.validateSync()).toBeUndefined();
    expect(doc.toObject().finished?.review).toEqual(review);
  });

  it("rejects a track with an unknown id", () => {
    const room = toRoomDocument(finishedDuelRoom());
    const grid = createEmptyGrid();
    grid.tracks[0] = { ...grid.tracks[0]!, id: "cowbell" as never };
    const err = new RoomModel({ ...room, grids: { A: grid } }).validateSync();
    expect(err?.errors["grids.A.tracks.0.id"]).toBeDefined();
  });
});
