import {
  LeaderboardResponseSchema,
  type LeaderboardResponse,
  type RatedMode,
} from "@beatroom/shared";
import { readToken } from "./tokenStorage";

/** `GET /api/leaderboard` (plan §10.1). The session token, if any, adds the caller's standing. */
export interface LeaderboardApi {
  get(mode: RatedMode): Promise<LeaderboardResponse>;
}

export class LeaderboardApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LeaderboardApiError";
  }
}

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

/** Like the rooms requests, long enough for a server waking from sleep (#168). */
const TIMEOUT_MS = 70_000;

export function createHttpLeaderboardApi(
  baseUrl: string,
  fetchFn: FetchFn = fetch,
  token: () => string | undefined = () => readToken(),
): LeaderboardApi {
  const base = `${baseUrl.replace(/\/+$/, "")}/api/leaderboard`;
  return {
    async get(mode) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      const t = token();
      let response: Response;
      try {
        response = await fetchFn(`${base}?mode=${mode}`, {
          headers: t ? { Authorization: `Bearer ${t}` } : {},
          signal: controller.signal,
        });
      } catch {
        throw new LeaderboardApiError("Can't reach the Beatroom server. Check your connection.");
      } finally {
        clearTimeout(timer);
      }
      if (!response.ok) {
        throw new LeaderboardApiError(`Couldn't load the leaderboard (HTTP ${response.status}).`);
      }
      const parsed = LeaderboardResponseSchema.safeParse(await response.json().catch(() => null));
      if (!parsed.success) throw new LeaderboardApiError("The server sent an unexpected response.");
      return parsed.data;
    },
  };
}
