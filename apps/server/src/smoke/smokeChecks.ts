import { RoomCodeSchema } from "@beatroom/shared";
import { z } from "zod";

export type SmokeResult = { name: string; ok: boolean; detail: string; ms: number };

/** Resolves to "room-state" when the join worked, otherwise to a short reason. */
export type JoinRoom = (
  serverUrl: string,
  origin: string,
  roomCode: string,
) => Promise<"room-state" | (string & {})>;

export type SmokeOptions = {
  serverUrl: string;
  webOrigin: string;
  fetch: typeof fetch;
  joinRoom: JoinRoom;
  now: () => number;
};

const HEALTH_TIMEOUT_MS = 70_000; // a sleeping free-tier server can take about a minute to boot
const CHECK_TIMEOUT_MS = 10_000;
const COLD_START_MS = 5_000;
// The server listens before MongoDB connects, so a server that just woke up gets a moment.
const DB_RETRIES = 8;
const DB_RETRY_MS = 1_000;
const NOT_ALLOWED_ORIGIN = "https://not-allowed.invalid";

const HealthSchema = z.object({
  status: z.literal("ok"),
  db: z.enum(["connected", "disconnected"]),
});
const CreatedRoomSchema = z.object({ code: RoomCodeSchema });
const JamRoomSchema = z.object({ exists: z.literal(true), mode: z.literal("jam") });

/** A failed expectation. Only these messages are printed, never a raw error or response body. */
class SmokeFailure extends Error {}

function describeError(err: unknown): string {
  if (err instanceof SmokeFailure) return err.message;
  const cause = err instanceof Error ? err.cause : undefined;
  const code =
    cause instanceof Error && "code" in cause && typeof cause.code === "string" ? cause.code : "";
  return code ? `request failed (${code})` : "request failed";
}

async function withTimeout<T>(ms: number, task: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new SmokeFailure(`timed out after ${ms / 1000} s`));
      controller.abort();
    }, ms);
  });
  try {
    return await Promise.race([task(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

function expectStatus(res: Response, status: number): void {
  if (res.status !== status) {
    throw new SmokeFailure(`expected HTTP ${status}, got ${res.status}`);
  }
}

async function readJson<T>(res: Response, schema: z.ZodType<T>): Promise<T> {
  const body: unknown = await res.json().catch(() => undefined);
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new SmokeFailure("unexpected response body");
  return parsed.data;
}

/**
 * Checks a running server the way the web app uses it (development-setup, "Smoke-testing a
 * deploy"). Stops after a failed health check; otherwise runs and reports every check.
 */
export async function runSmokeChecks(opts: SmokeOptions): Promise<SmokeResult[]> {
  const { serverUrl, webOrigin, now } = opts;
  const results: SmokeResult[] = [];

  const request = (path: string, signal: AbortSignal, init: RequestInit = {}) =>
    opts.fetch(`${serverUrl}${path}`, {
      ...init,
      signal,
      headers: { Origin: webOrigin, ...(init.headers as Record<string, string> | undefined) },
    });

  /** Runs one check: the task returns the detail line, or throws when the check fails. */
  async function check(
    name: string,
    task: (signal: AbortSignal) => Promise<string>,
    timeoutMs = CHECK_TIMEOUT_MS,
  ): Promise<boolean> {
    const startedAt = now();
    const outcome = await withTimeout(timeoutMs, task).then(
      (detail) => ({ ok: true, detail }),
      (err: unknown) => ({ ok: false, detail: describeError(err) }),
    );
    results.push({ name, ...outcome, ms: Math.round(now() - startedAt) });
    return outcome.ok;
  }

  async function readDbState(signal: AbortSignal) {
    const res = await request("/api/health", signal);
    expectStatus(res, 200);
    return (await readJson(res, HealthSchema)).db;
  }

  const healthy = await check(
    "health",
    async (signal) => {
      const startedAt = now();
      let db = await readDbState(signal);
      const firstAnswerMs = Math.round(now() - startedAt);
      for (let i = 0; db === "disconnected" && i < DB_RETRIES; i++) {
        await new Promise((resolve) => setTimeout(resolve, DB_RETRY_MS));
        db = await readDbState(signal);
      }
      const coldStart = firstAnswerMs > COLD_START_MS ? ", server was asleep (cold start)" : "";
      const detail = `db ${db}, answered in ${firstAnswerMs} ms${coldStart}`;
      if (db !== "connected") throw new SmokeFailure(detail);
      return detail;
    },
    HEALTH_TIMEOUT_MS,
  );
  if (!healthy) return results;

  await check("cors: web origin allowed", async (signal) => {
    const res = await request("/api/rooms", signal, {
      method: "OPTIONS",
      headers: {
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
      },
    });
    const allowed = res.headers.get("access-control-allow-origin");
    if (allowed !== webOrigin) {
      throw new SmokeFailure(`expected allow-origin ${webOrigin}, got ${allowed ?? "none"}`);
    }
    return `allow-origin ${allowed}`;
  });

  await check("cors: other origins refused", async (signal) => {
    const res = await request("/api/health", signal, { headers: { Origin: NOT_ALLOWED_ORIGIN } });
    const allowed = res.headers.get("access-control-allow-origin");
    if (allowed !== null) throw new SmokeFailure(`expected no allow-origin, got ${allowed}`);
    return "no allow-origin header";
  });

  let roomCode: string | undefined;
  const requireRoom = (): string => {
    if (!roomCode) throw new SmokeFailure("no room to check, creating it failed");
    return roomCode;
  };

  await check("create room", async (signal) => {
    const res = await request("/api/rooms", signal, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode: "jam" }),
    });
    expectStatus(res, 201);
    roomCode = (await readJson(res, CreatedRoomSchema)).code;
    return `jam room ${roomCode}`;
  });

  await check("look up room", async (signal) => {
    const res = await request(`/api/rooms/${requireRoom()}`, signal);
    expectStatus(res, 200);
    await readJson(res, JamRoomSchema);
    return "exists, mode jam";
  });

  await check("socket join", async () => {
    const outcome = await opts.joinRoom(serverUrl, webOrigin, requireRoom());
    if (outcome !== "room-state") throw new SmokeFailure(outcome);
    return "received the room state";
  });

  await check("recent matches", async (signal) => {
    const res = await request("/api/matches/recent", signal);
    expectStatus(res, 200);
    const matches = await readJson(res, z.array(z.unknown()));
    return `${matches.length} match(es)`;
  });

  return results;
}
