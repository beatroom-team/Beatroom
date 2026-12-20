import { parseSmokeArgs, type SmokeArgs } from "./args.js";
import { joinRoomOverSocket } from "./joinRoom.js";
import { runSmokeChecks } from "./smokeChecks.js";

// `pnpm smoke --server <url> --origin <url>` (development-setup, "Smoke-testing a deploy").
const USAGE = "Usage: pnpm smoke --server https://<service> --origin https://<web-app>";

async function run({ serverUrl, webOrigin }: SmokeArgs): Promise<boolean> {
  process.stdout.write(`Smoke test: ${serverUrl} for ${webOrigin}\n`);
  const results = await runSmokeChecks({
    serverUrl,
    webOrigin,
    fetch,
    joinRoom: joinRoomOverSocket,
    now: () => performance.now(),
  });
  for (const { ok, name, ms, detail } of results) {
    process.stdout.write(
      `${ok ? "PASS" : "FAIL"}  ${name.padEnd(28)} ${`${ms} ms`.padStart(9)}  ${detail}\n`,
    );
  }
  const failed = results.filter((result) => !result.ok).length;
  process.stdout.write(failed === 0 ? "All checks passed\n" : `${failed} check(s) failed\n`);
  return failed === 0;
}

try {
  const ok = await run(parseSmokeArgs(process.argv.slice(2), process.env));
  process.exitCode = ok ? 0 : 1;
} catch (err) {
  process.stderr.write(`${err instanceof Error ? err.message : "Smoke test failed"}\n${USAGE}\n`);
  process.exitCode = 1;
}
