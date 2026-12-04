import { z } from "zod";

// Web env vars (development-setup §3). Never put secrets in VITE_* variables.
const EnvSchema = z.object({
  VITE_SERVER_URL: z.url(),
});

export type WebConfig = { serverUrl: string };

/** Validates the raw Vite env. Throws with a readable message when a variable is missing or invalid. */
export function parseEnv(env: Record<string, unknown>): WebConfig {
  const result = EnvSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid web environment:\n${z.prettifyError(result.error)}`);
  }
  return { serverUrl: result.data.VITE_SERVER_URL };
}

let cached: WebConfig | undefined;

/** The validated config, parsed once on first use (the socket client in #24 is the first caller). */
export function getConfig(): WebConfig {
  cached ??= parseEnv(import.meta.env);
  return cached;
}
