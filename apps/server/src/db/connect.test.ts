import { describe, expect, it } from "vitest";
import { createLogger } from "../logger.js";
import { connectDatabase } from "./connect.js";

describe("connectDatabase", () => {
  it("returns true and logs info when connection succeeds", async () => {
    const out: string[] = [];
    const err: string[] = [];
    const log = createLogger({
      stdout: (line) => out.push(line),
      stderr: (line) => err.push(line),
    });

    const ok = await connectDatabase("mongodb://localhost:27017/beatroom", log, () =>
      Promise.resolve(),
    );

    expect(ok).toBe(true);
    expect(out).toHaveLength(1);
    expect(err).toHaveLength(0);
  });

  it("logs error without crashing or leaking URI when connection fails", async () => {
    const out: string[] = [];
    const err: string[] = [];
    const log = createLogger({
      stdout: (line) => out.push(line),
      stderr: (line) => err.push(line),
    });

    const secretUri = "mongodb+srv://admin:super-secret@cluster.mongodb.net/beatroom";
    const ok = await connectDatabase(secretUri, log, () => Promise.reject(new Error("timed out")));

    expect(ok).toBe(false);
    expect(err).toHaveLength(1);
    expect(err[0]).not.toContain("super-secret");
    expect(err[0]).toContain("timed out");
  });
});
