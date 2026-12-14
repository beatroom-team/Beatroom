import { describe, expect, it } from "vitest";
import { parseEnv } from "./config.js";

const VALID_ENV = {
  PORT: "4000",
  MONGODB_URI: "mongodb+srv://user:pass@cluster.mongodb.net/beatroom",
  CLIENT_ORIGIN: "http://localhost:5173",
  LLM_API_KEY: "test-key-placeholder",
};

describe("parseEnv", () => {
  it("parses a complete valid environment", () => {
    expect(parseEnv(VALID_ENV)).toEqual({
      port: 4000,
      mongodbUri: VALID_ENV.MONGODB_URI,
      clientOrigin: VALID_ENV.CLIENT_ORIGIN,
      llmApiKey: VALID_ENV.LLM_API_KEY,
    });
  });

  it("defaults PORT to 3001 when omitted or empty", () => {
    const { PORT: _omitted, ...withoutPort } = VALID_ENV;
    expect(parseEnv(withoutPort).port).toBe(3001);
    expect(parseEnv({ ...VALID_ENV, PORT: "" }).port).toBe(3001);
  });

  it("treats omitted or blank LLM_API_KEY as undefined", () => {
    const { LLM_API_KEY: _omitted, ...withoutKey } = VALID_ENV;
    expect(parseEnv(withoutKey).llmApiKey).toBeUndefined();
    expect(parseEnv({ ...VALID_ENV, LLM_API_KEY: "   " }).llmApiKey).toBeUndefined();
  });

  it("accepts local mongodb:// URIs", () => {
    const parsed = parseEnv({
      ...VALID_ENV,
      MONGODB_URI: "mongodb://localhost:27017/beatroom",
    });
    expect(parsed.mongodbUri).toBe("mongodb://localhost:27017/beatroom");
  });

  it("rejects invalid PORT values", () => {
    expect(() => parseEnv({ ...VALID_ENV, PORT: "abc" })).toThrow(/PORT/);
    expect(() => parseEnv({ ...VALID_ENV, PORT: "0" })).toThrow(/PORT/);
    expect(() => parseEnv({ ...VALID_ENV, PORT: "70000" })).toThrow(/PORT/);
    expect(() => parseEnv({ ...VALID_ENV, PORT: "3001.5" })).toThrow(/PORT/);
  });

  it("rejects missing or non-MongoDB MONGODB_URI", () => {
    const { MONGODB_URI: _omitted, ...withoutUri } = VALID_ENV;
    expect(() => parseEnv(withoutUri)).toThrow(/MONGODB_URI/);
    expect(() => parseEnv({ ...VALID_ENV, MONGODB_URI: "postgres://localhost/db" })).toThrow(
      /MONGODB_URI/,
    );
  });

  it("rejects missing or invalid CLIENT_ORIGIN", () => {
    const { CLIENT_ORIGIN: _omitted, ...withoutOrigin } = VALID_ENV;
    expect(() => parseEnv(withoutOrigin)).toThrow(/CLIENT_ORIGIN/);
    expect(() => parseEnv({ ...VALID_ENV, CLIENT_ORIGIN: "localhost:5173" })).toThrow(
      /CLIENT_ORIGIN/,
    );
  });
});
