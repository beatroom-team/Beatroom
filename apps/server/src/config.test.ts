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
      clientOrigins: [VALID_ENV.CLIENT_ORIGIN],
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

  it("reads Render's own URL, and ignores a missing or unusable one", () => {
    const publicUrl = (value?: string) =>
      parseEnv({ ...VALID_ENV, RENDER_EXTERNAL_URL: value }).publicUrl;
    expect(publicUrl("https://app.onrender.com/")).toBe("https://app.onrender.com");
    expect(publicUrl()).toBeUndefined();
    expect(publicUrl("")).toBeUndefined();
    expect(publicUrl("app.onrender.com")).toBeUndefined();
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

  it("parses a CLIENT_ORIGIN list: trimmed, normalized, in order, without duplicates", () => {
    const origins = (value: string) =>
      parseEnv({ ...VALID_ENV, CLIENT_ORIGIN: value }).clientOrigins;
    expect(origins(" https://x.vercel.app , http://192.168.1.32:5173 ,")).toEqual([
      "https://x.vercel.app",
      "http://192.168.1.32:5173",
    ]);
    expect(origins("https://x.vercel.app/")).toEqual(["https://x.vercel.app"]);
    expect(origins("https://b.app,https://a.app,https://b.app/")).toEqual([
      "https://b.app",
      "https://a.app",
    ]);
  });

  it.each(["", " ", ",,"])("rejects a CLIENT_ORIGIN without any origin (%j)", (value) => {
    expect(() => parseEnv({ ...VALID_ENV, CLIENT_ORIGIN: value })).toThrow(/CLIENT_ORIGIN/);
  });

  it.each([
    "https://x.vercel.app/room",
    "https://x.vercel.app/?a=1",
    "https://x.vercel.app/#top",
    "*",
    "https://*.vercel.app",
    "ftp://x.vercel.app",
    "x.vercel.app",
  ])("rejects %s and names it in the CLIENT_ORIGIN error", (bad) => {
    const parse = () => parseEnv({ ...VALID_ENV, CLIENT_ORIGIN: `https://good.app,${bad}` });
    expect(parse).toThrow(/CLIENT_ORIGIN/);
    expect(parse).toThrow(`"${bad}"`);
  });

  it("rejects credentials in CLIENT_ORIGIN without printing them", () => {
    for (const bad of ["https://user:hunter2@x.app", "mongodb+srv://user:hunter2@db.example/x"]) {
      let message = "";
      try {
        parseEnv({ ...VALID_ENV, CLIENT_ORIGIN: bad });
      } catch (err) {
        message = String(err);
      }
      expect(message).toContain("CLIENT_ORIGIN");
      expect(message).not.toContain("hunter2");
    }
  });
});
