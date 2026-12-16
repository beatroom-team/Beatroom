import { describe, expect, it, vi } from "vitest";
import { ERROR_CODES } from "@beatroom/shared";
import { NICKNAME_MAX, createClientId, joinErrorMessage, nicknameError } from "./join";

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

describe("createClientId (#153)", () => {
  const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

  /** A crypto without randomUUID, as on a plain-http LAN address, filling the given bytes. */
  function insecureCrypto(fill: (i: number) => number) {
    return {
      getRandomValues: vi.fn((array: Uint8Array<ArrayBuffer>) => {
        array.forEach((_, i) => (array[i] = fill(i)));
        return array;
      }),
    };
  }

  it("uses randomUUID when the browser has it", () => {
    const getRandomValues = vi.fn((array: Uint8Array<ArrayBuffer>) => array);
    const id = createClientId({ randomUUID: () => "from-random-uuid", getRandomValues });
    expect(id).toBe("from-random-uuid");
    expect(getRandomValues).not.toHaveBeenCalled();
  });

  it("builds a version 4 UUID from 16 random bytes without randomUUID", () => {
    const crypto = insecureCrypto((i) => i * 17); // 0x00, 0x11, … 0xff
    const id = createClientId(crypto);
    // Byte 6 (0x66) becomes 0x46 (version 4); byte 8 (0x88) stays 0x88 (variant 10xx).
    expect(id).toBe("00112233-4455-4677-8899-aabbccddeeff");
    expect(id).toMatch(UUID_V4);
    expect(crypto.getRandomValues).toHaveBeenCalledTimes(1);
    const [bytes] = crypto.getRandomValues.mock.calls[0]!;
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes).toHaveLength(16);
  });

  it("sets the version and variant bits whatever the random bytes are", () => {
    expect(createClientId(insecureCrypto(() => 0xff))).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff");
    expect(createClientId(insecureCrypto(() => 0))).toBe("00000000-0000-4000-8000-000000000000");
  });

  it("gives different ids for different random bytes", () => {
    const a = createClientId(insecureCrypto((i) => i));
    const b = createClientId(insecureCrypto((i) => 255 - i));
    expect(a).not.toBe(b);
    expect(a).toMatch(UUID_V4);
    expect(b).toMatch(UUID_V4);
  });
});
