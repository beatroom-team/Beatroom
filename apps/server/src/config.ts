import { existsSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

const DEFAULT_PORT = 3001;

/** Hides `user:pass@` so a secret pasted into the wrong variable never reaches the log. */
function redact(entry: string): string {
  return entry.replace(/\/\/.*@/, "//***@");
}

/**
 * Returns an http(s) origin exactly as browsers send it in the Origin header, so a trailing
 * slash is dropped. Throws on anything that could never match one: a path, query, hash,
 * credentials or a wildcard (never allowed together with `credentials: true`).
 */
export function normalizeOrigin(entry: string): string {
  const invalid = (reason: string) => new Error(`"${redact(entry)}" ${reason}`);

  if (entry.includes("*")) throw invalid("must be an exact origin, without a wildcard");
  if (!/^https?:\/\//i.test(entry) || !URL.canParse(entry)) {
    throw invalid("must be a full http(s) origin such as https://example.com");
  }
  const url = new URL(entry);
  if (url.username || url.password) throw invalid("must not contain credentials");
  if (url.pathname !== "/" || url.search || url.hash) {
    throw invalid("must not have a path, query or hash");
  }
  return url.origin;
}

/** CLIENT_ORIGIN: one origin or a comma-separated list, normalized, in order, no duplicates. */
const OriginListSchema = z.string().transform((raw, ctx) => {
  const entries = raw
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  if (entries.length === 0) ctx.addIssue("Must list at least one http(s) origin");

  const origins = new Set<string>();
  for (const entry of entries) {
    try {
      origins.add(normalizeOrigin(entry));
    } catch (err) {
      ctx.addIssue(err instanceof Error ? err.message : "Invalid origin");
    }
  }
  return [...origins];
});

// Server env vars (development-setup §3, plan §14). Secrets live only on the server.
const EnvSchema = z.object({
  PORT: z.preprocess(
    (val) => (val === "" || val === undefined ? undefined : val),
    z.coerce.number().int().min(1).max(65535).default(DEFAULT_PORT),
  ),
  MONGODB_URI: z
    .string()
    .trim()
    .regex(/^mongodb(\+srv)?:\/\/.+/, "Must be a valid mongodb:// or mongodb+srv:// URI"),
  CLIENT_ORIGIN: OriginListSchema,
  LLM_API_KEY: z
    .string()
    .trim()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined)),
  // Set by Render itself. Anything unusable only turns the keep-awake pings off.
  RENDER_EXTERNAL_URL: z
    .string()
    .optional()
    .transform((val) => (val && /^https?:/i.test(val) && URL.canParse(val) ? val : undefined))
    .transform((val) => (val ? new URL(val).origin : undefined)),
});

export type ServerConfig = {
  port: number;
  mongodbUri: string;
  /** Exact origins allowed by CORS, for REST and Socket.io. */
  clientOrigins: readonly string[];
  llmApiKey: string | undefined;
  /** The server's public URL on Render, for keep-awake pings (#168); undefined elsewhere. */
  publicUrl: string | undefined;
};

/** Validates raw environment variables. Throws a readable error on missing or invalid config. */
export function parseEnv(env: Record<string, string | undefined>): ServerConfig {
  const result = EnvSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid server environment:\n${z.prettifyError(result.error)}`);
  }

  return {
    port: result.data.PORT,
    mongodbUri: result.data.MONGODB_URI,
    clientOrigins: result.data.CLIENT_ORIGIN,
    llmApiKey: result.data.LLM_API_KEY,
    publicUrl: result.data.RENDER_EXTERNAL_URL,
  };
}

/** Loads apps/server/.env when present (local dev) and validates process.env at startup. */
export function loadConfig(
  envFilePath = path.resolve(import.meta.dirname, "../.env"),
): ServerConfig {
  if (existsSync(envFilePath)) {
    process.loadEnvFile(envFilePath);
  }
  return parseEnv(process.env);
}
