import { describe, expect, it } from "vitest";
import { KEYS_OPEN_KEY, readKeysOpen, writeKeysOpen } from "./keysOpen";

const memory = () => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
};

describe("keys open state", () => {
  it("is open until this device closes it", () => {
    const storage = memory();
    expect(readKeysOpen(storage)).toBe(true);
    writeKeysOpen(storage, false);
    expect(storage.getItem(KEYS_OPEN_KEY)).toBe("false");
    expect(readKeysOpen(storage)).toBe(false);
    writeKeysOpen(storage, true);
    expect(readKeysOpen(storage)).toBe(true);
  });

  it("stays open when storage is missing or throws", () => {
    const broken = {
      getItem: (): string | null => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(readKeysOpen(undefined)).toBe(true);
    expect(readKeysOpen(broken)).toBe(true);
    expect(() => writeKeysOpen(broken, false)).not.toThrow();
  });
});
