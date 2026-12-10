import { describe, expect, it } from "vitest";
import { NICKNAME_MAX, nicknameError } from "./join";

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
