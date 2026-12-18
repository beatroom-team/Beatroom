import { z } from "zod";
import { generateRoomCode } from "./roomCode";

/**
 * Rooms REST client (plan §10.1). Components use the `RoomsApi` interface from context,
 * never `fetch` directly.
 * TODO(#5/#19): move RoomMode, MAX_PLAYERS and these schemas to @beatroom/shared.
 */
export const ROOM_MODES = ["jam", "duel", "team", "chaos"] as const;
export type RoomMode = (typeof ROOM_MODES)[number];

/** Player slots per mode (plan §2, §9.1). Spectators are unlimited. */
export const MAX_PLAYERS: Record<RoomMode, number> = { jam: 2, duel: 2, team: 4, chaos: 4 };

export interface RoomInfo {
  code: string;
  mode: RoomMode;
  players: number;
  spectators: number;
}

export interface RoomsApi {
  createRoom(mode: RoomMode): Promise<{ code: string }>;
  /** Room metadata, or null if the room doesn't exist. */
  getRoom(code: string): Promise<RoomInfo | null>;
  /**
   * Fire-and-forget: nudges a sleeping server awake (#168), so it is ready by the time the
   * user creates a room. Never throws. Optional: stand-ins without a server leave it out.
   */
  wake?(): void;
}

/** Thrown when the server can't be reached or answers with something unexpected. */
export class RoomsApiError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "RoomsApiError";
  }
}

const CreateResponse = z.object({ code: z.string() });
const RoomResponse = z.object({
  exists: z.boolean(),
  mode: z.enum(ROOM_MODES),
  players: z.number().int().min(0),
  spectators: z.number().int().min(0),
});

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * How long a rooms request may wait for the server's answer. Longer than a Render free-tier
 * cold start (30–60 s, #168), so a waking server still answers, but a stalled request ends
 * and the user can try again (#169).
 */
export const ROOMS_REQUEST_TIMEOUT_MS = 70_000;

async function request(
  fetchFn: FetchFn,
  url: string,
  timeoutMs: number,
  init?: RequestInit,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } catch (cause) {
    if (controller.signal.aborted) {
      throw new RoomsApiError("The Beatroom server took too long to answer. Try again.", {
        cause,
      });
    }
    throw new RoomsApiError("Can't reach the Beatroom server. Check your connection.", { cause });
  } finally {
    clearTimeout(timer);
  }
}

async function parseJson<T>(response: Response, schema: z.ZodType<T>): Promise<T> {
  const result = schema.safeParse(await response.json().catch(() => undefined));
  if (!result.success) throw new RoomsApiError("The server sent an unexpected response.");
  return result.data;
}

/** The real client for `POST /api/rooms` and `GET /api/rooms/:code`. */
export function createHttpRoomsApi(
  baseUrl: string,
  fetchFn: FetchFn = fetch,
  timeoutMs: number = ROOMS_REQUEST_TIMEOUT_MS,
): RoomsApi {
  const base = baseUrl.replace(/\/+$/, "");
  return {
    async createRoom(mode) {
      const response = await request(fetchFn, `${base}/api/rooms`, timeoutMs, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      if (response.status !== 201) {
        throw new RoomsApiError(`Couldn't create the room (HTTP ${response.status}).`);
      }
      return parseJson(response, CreateResponse);
    },
    async getRoom(code) {
      const response = await request(
        fetchFn,
        `${base}/api/rooms/${encodeURIComponent(code)}`,
        timeoutMs,
      );
      if (response.status === 404) return null;
      if (!response.ok) {
        throw new RoomsApiError(`Couldn't load the room (HTTP ${response.status}).`);
      }
      const { exists, ...info } = await parseJson(response, RoomResponse);
      return exists ? { code, ...info } : null;
    },
    wake() {
      // The answer doesn't matter, only that the request reaches the server and boots it.
      // GET without custom headers is a simple CORS request: one round trip, no preflight.
      fetchFn(`${base}/api/health`, { cache: "no-store" }).then(
        () => undefined,
        () => undefined,
      );
    },
  };
}

/**
 * In-memory rooms API for tests: codes are made locally, rooms live only in this tab, and
 * any valid code opens an empty Jam room. The app uses `createHttpRoomsApi`.
 */
export function createLocalRoomsApi(rng: () => number = Math.random): RoomsApi {
  const modes = new Map<string, RoomMode>();
  return {
    createRoom(mode) {
      const code = generateRoomCode(rng);
      modes.set(code, mode);
      return Promise.resolve({ code });
    },
    getRoom(code) {
      return Promise.resolve({ code, mode: modes.get(code) ?? "jam", players: 0, spectators: 0 });
    },
  };
}

/** True if every player slot is taken. */
export function isRoomFull(room: RoomInfo): boolean {
  return room.players >= MAX_PLAYERS[room.mode];
}
