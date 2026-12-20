import { describe, expect, it } from "vitest";
import { memoryStorage } from "../test/memoryStorage";
import { AUTH_TOKEN_KEY, readToken, writeToken } from "./tokenStorage";

describe("token storage", () => {
  it("writes, reads and removes the token", () => {
    const storage = memoryStorage();
    expect(readToken(storage)).toBeUndefined();
    writeToken("t1", storage);
    expect(storage.getItem(AUTH_TOKEN_KEY)).toBe("t1");
    expect(readToken(storage)).toBe("t1");
    writeToken(undefined, storage);
    expect(readToken(storage)).toBeUndefined();
  });

  it("treats a storage that throws as signed out", () => {
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
      removeItem: () => {
        throw new Error("denied");
      },
    };
    expect(readToken(broken)).toBeUndefined();
    expect(() => writeToken("t1", broken)).not.toThrow();
  });
});
