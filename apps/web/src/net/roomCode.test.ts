import { describe, expect, it } from "vitest";
import { generateRoomCode, isRoomCode, parseRoomCode, roomLink } from "./roomCode";

describe("parseRoomCode", () => {
  it("accepts a bare code, trimmed and lowercased", () => {
    expect(parseRoomCode("k7x2mq")).toBe("k7x2mq");
    expect(parseRoomCode("  K7X2MQ ")).toBe("k7x2mq");
  });

  it("reads the code from a path or a full link", () => {
    expect(parseRoomCode("/room/k7x2mq")).toBe("k7x2mq");
    expect(parseRoomCode("https://beatroom.app/room/k7x2mq")).toBe("k7x2mq");
    expect(parseRoomCode("http://localhost:5173/room/K7X2MQ?x=1#top")).toBe("k7x2mq");
  });

  it("rejects anything else", () => {
    expect(parseRoomCode("")).toBeNull();
    expect(parseRoomCode("k7x2m")).toBeNull();
    expect(parseRoomCode("k7x2mq1")).toBeNull();
    expect(parseRoomCode("k7-2mq")).toBeNull();
    expect(parseRoomCode("https://beatroom.app/")).toBeNull();
    expect(parseRoomCode("https://beatroom.app/room/toolongcode")).toBeNull();
  });
});

describe("generateRoomCode", () => {
  it("makes valid codes from the injected rng", () => {
    expect(generateRoomCode(() => 0)).toBe("aaaaaa");
    expect(generateRoomCode(() => 0.9999)).toBe("999999");
    let i = 0;
    const seq = [0, 0.3, 0.5, 0.7, 0.8, 0.99];
    expect(isRoomCode(generateRoomCode(() => seq[i++] ?? 0))).toBe(true);
  });
});

describe("roomLink", () => {
  it("builds a link on the given origin", () => {
    expect(roomLink("k7x2mq", "https://beatroom.app")).toBe("https://beatroom.app/room/k7x2mq");
  });
});
