import { describe, expect, it } from "vitest";
import { parseEnv } from "./config";

describe("parseEnv", () => {
  it("returns the server URL", () => {
    expect(parseEnv({ VITE_SERVER_URL: "http://localhost:3001" })).toEqual({
      serverUrl: "http://localhost:3001",
    });
  });

  it("rejects a missing server URL", () => {
    expect(() => parseEnv({})).toThrow(/VITE_SERVER_URL/);
  });

  it("rejects a value that is not a URL", () => {
    expect(() => parseEnv({ VITE_SERVER_URL: "localhost" })).toThrow(/VITE_SERVER_URL/);
  });
});
