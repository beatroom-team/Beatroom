import { parseArgs } from "node:util";
import { normalizeOrigin } from "../config.js";

export type SmokeArgs = { serverUrl: string; webOrigin: string };

/** Reads `--server` and `--origin`, falling back to SMOKE_SERVER_URL and SMOKE_WEB_ORIGIN. */
export function parseSmokeArgs(argv: string[], env: Record<string, string | undefined>): SmokeArgs {
  const { values } = parseArgs({
    args: argv,
    options: { server: { type: "string" }, origin: { type: "string" } },
  });

  const read = (flag: string, value: string | undefined): string => {
    if (!value) throw new Error(`Missing ${flag}`);
    try {
      return normalizeOrigin(value.trim());
    } catch (err) {
      throw new Error(`Invalid ${flag}: ${err instanceof Error ? err.message : "not a URL"}`, {
        cause: err,
      });
    }
  };

  return {
    serverUrl: read("--server", values.server ?? env.SMOKE_SERVER_URL),
    webOrigin: read("--origin", values.origin ?? env.SMOKE_WEB_ORIGIN),
  };
}
