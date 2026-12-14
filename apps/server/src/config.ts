import { existsSync } from "node:fs";
import path from "node:path";
import { z } from "zod";

const DEFAULT_PORT = 3001;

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
  CLIENT_ORIGIN: z.url({ protocol: /^https?$/ }),
  LLM_API_KEY: z
    .string()
    .trim()
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined)),
});

export type ServerConfig = {
  port: number;
  mongodbUri: string;
  clientOrigin: string;
  llmApiKey: string | undefined;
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
    clientOrigin: result.data.CLIENT_ORIGIN,
    llmApiKey: result.data.LLM_API_KEY,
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
