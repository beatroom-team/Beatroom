import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password.js";

// Low cost so the tests stay fast; the format and checks are the same.
const FAST = { N: 1024, r: 8, p: 1 };

describe("password hashing", () => {
  it("verifies the right password and rejects a wrong one", async () => {
    const stored = await hashPassword("correct horse", FAST);
    expect(await verifyPassword("correct horse", stored)).toBe(true);
    expect(await verifyPassword("correct horsE", stored)).toBe(false);
  });

  it("never stores the password and salts every hash", async () => {
    const a = await hashPassword("correct horse", FAST);
    const b = await hashPassword("correct horse", FAST);
    expect(a).not.toContain("correct horse");
    expect(a).not.toBe(b);
    expect(a).toMatch(/^scrypt\$1024\$8\$1\$[\w-]+\$[\w-]+$/);
  });

  it("uses the default cost parameters when none are given", async () => {
    expect(await hashPassword("correct horse")).toMatch(/^scrypt\$32768\$8\$1\$/);
  });

  it.each(["", "bcrypt$x", "scrypt$1024$8$1$c2FsdA$c2hvcnQ", "scrypt$x$8$1$a$b"])(
    "never matches a malformed hash %j",
    async (stored) => {
      expect(await verifyPassword("anything", stored)).toBe(false);
    },
  );
});
