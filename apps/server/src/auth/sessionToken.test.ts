import { describe, expect, it } from "vitest";
import { bearerToken, hashSessionToken, newSessionToken } from "./sessionToken.js";

describe("session tokens", () => {
  it("are random and url-safe", () => {
    const a = newSessionToken();
    expect(a).toMatch(/^[\w-]{43}$/);
    expect(newSessionToken()).not.toBe(a);
  });

  it("hash to a stable hex digest that is not the token", () => {
    expect(hashSessionToken("abc")).toBe(hashSessionToken("abc"));
    expect(hashSessionToken("abc")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashSessionToken("abc")).not.toBe(hashSessionToken("abd"));
  });

  it("reads a Bearer header and nothing else", () => {
    expect(bearerToken("Bearer abc_-1")).toBe("abc_-1");
    expect(bearerToken(undefined)).toBeUndefined();
    expect(bearerToken("Basic abc")).toBeUndefined();
    expect(bearerToken("Bearer ")).toBeUndefined();
    expect(bearerToken("Bearer a b")).toBeUndefined();
  });
});
