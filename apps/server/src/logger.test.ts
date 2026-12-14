import { describe, expect, it } from "vitest";
import { createLogger } from "./logger.js";

describe("createLogger", () => {
  it("writes structured JSON lines with room code and level", () => {
    const out: string[] = [];
    const err: string[] = [];
    const fixedNow = () => new Date("2026-12-14T12:00:00.000Z");
    const log = createLogger(
      { stdout: (line) => out.push(line), stderr: (line) => err.push(line) },
      fixedNow,
    );

    log.info("k7x2mq", "User joined", { userId: "u1" });
    log.warn("k7x2mq", "Rate limit exceeded");
    log.error("db", "Connection failed", new Error("ECONNREFUSED"));

    expect(out).toHaveLength(1);
    expect(JSON.parse(out[0]!)).toEqual({
      ts: "2026-12-14T12:00:00.000Z",
      level: "info",
      room: "k7x2mq",
      msg: "User joined",
      userId: "u1",
    });

    expect(err).toHaveLength(2);
    expect(JSON.parse(err[0]!)).toEqual({
      ts: "2026-12-14T12:00:00.000Z",
      level: "warn",
      room: "k7x2mq",
      msg: "Rate limit exceeded",
    });
    expect(JSON.parse(err[1]!)).toEqual({
      ts: "2026-12-14T12:00:00.000Z",
      level: "error",
      room: "db",
      msg: "Connection failed",
      error: "ECONNREFUSED",
    });
  });
});
