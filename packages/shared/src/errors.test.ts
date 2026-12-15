import { describe, expect, it } from "vitest";
import { ERROR_CODES } from "./errors.js";

describe("ERROR_CODES", () => {
  it("includes all core error codes from guide §3", () => {
    const required = [
      "INVALID_PAYLOAD",
      "NOT_IN_ROOM",
      "WRONG_PHASE",
      "NOT_OWNER",
      "TRACK_FROZEN",
      "ROOM_FULL",
      "ALREADY_VOTED",
      "INTERNAL",
      "ALREADY_FINISHED",
    ] as const;

    for (const code of required) {
      expect(ERROR_CODES[code]).toBe(code);
    }
  });

  it("maps every key to its exact string name without duplicates", () => {
    const entries = Object.entries(ERROR_CODES);
    for (const [key, value] of entries) {
      expect(value).toBe(key);
    }
    expect(new Set(Object.values(ERROR_CODES)).size).toBe(entries.length);
  });
});
