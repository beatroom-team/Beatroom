import { describe, expect, it } from "vitest";
import { ERROR_CODES } from "@beatroom/shared";
import { NICKNAME_MAX, joinErrorMessage, nicknameError } from "./join";

describe("nicknameError", () => {
  it("requires a non-blank nickname", () => {
    expect(nicknameError("")).toBe("Pick a nickname.");
    expect(nicknameError("   ")).toBe("Pick a nickname.");
  });

  it("limits the length after trimming", () => {
    expect(nicknameError("a".repeat(NICKNAME_MAX))).toBeNull();
    expect(nicknameError(`  ${"a".repeat(NICKNAME_MAX)}  `)).toBeNull();
    expect(nicknameError("a".repeat(NICKNAME_MAX + 1))).toMatch(/under 21/);
  });

  it("accepts normal names", () => {
    expect(nicknameError("dj kat")).toBeNull();
  });
});

describe("joinErrorMessage", () => {
  it("explains the refusals a join can get", () => {
    expect(joinErrorMessage({ code: ERROR_CODES.ROOM_FULL, message: "x" })).toMatch(/spectator/);
    expect(joinErrorMessage({ code: ERROR_CODES.ROOM_NOT_FOUND, message: "x" })).toMatch(
      /doesn’t exist/,
    );
    expect(joinErrorMessage({ code: ERROR_CODES.INVALID_PAYLOAD, message: "x" })).toMatch(
      /nickname or color/,
    );
  });

  it("falls back to the server's message", () => {
    expect(joinErrorMessage({ code: ERROR_CODES.INTERNAL, message: "Unable to join room" })).toBe(
      "Unable to join room",
    );
  });
});
