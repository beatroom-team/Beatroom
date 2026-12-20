import {
  MatchDetailResponseSchema,
  MatchHistoryResponseSchema,
  ProfileResponseSchema,
  RecordsResponseSchema,
  type MatchDetail,
  type MatchHistoryResponse,
  type PublicProfile,
  type RecordsResponse,
} from "@beatroom/shared";
import type { z } from "zod";

/** `GET /api/users/:username` (plan §2.8, §10.1). */
export interface ProfileApi {
  /** The public profile, or null if there is no such player (404). */
  get(username: string): Promise<PublicProfile | null>;
  /** A page of the player's Face-Off and Tag Team matches; null for no such player. */
  matches(username: string, page: number): Promise<MatchHistoryResponse | null>;
  /** A page of the records the player helped finish; null for no such player. */
  records(username: string, page: number): Promise<RecordsResponse | null>;
  /** One finished match (`GET /api/matches/:id`); null for no such match. */
  match(id: string): Promise<MatchDetail | null>;
}

export class ProfileApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProfileApiError";
  }
}

type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

/** Like the rooms requests, long enough for a server waking from sleep (#168). */
const TIMEOUT_MS = 70_000;

export function createHttpProfileApi(baseUrl: string, fetchFn: FetchFn = fetch): ProfileApi {
  const api = `${baseUrl.replace(/\/+$/, "")}/api`;

  /** GETs `path` under /api: the parsed body, or null on a 404. */
  async function get<T>(path: string, schema: z.ZodType<T>, what: string): Promise<T | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetchFn(`${api}${path}`, { signal: controller.signal });
    } catch {
      throw new ProfileApiError("Can't reach the Beatroom server. Check your connection.");
    } finally {
      clearTimeout(timer);
    }
    if (response.status === 404) return null;
    if (!response.ok) {
      throw new ProfileApiError(`Couldn't load ${what} (HTTP ${response.status}).`);
    }
    const parsed = schema.safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw new ProfileApiError("The server sent an unexpected response.");
    return parsed.data;
  }

  const user = (username: string) => `/users/${encodeURIComponent(username)}`;
  return {
    async get(username) {
      return (await get(user(username), ProfileResponseSchema, "the profile"))?.profile ?? null;
    },
    matches(username, page) {
      return get(`${user(username)}/matches?page=${page}`, MatchHistoryResponseSchema, "matches");
    },
    records(username, page) {
      return get(`${user(username)}/records?page=${page}`, RecordsResponseSchema, "records");
    },
    async match(id) {
      return (
        (await get(`/matches/${encodeURIComponent(id)}`, MatchDetailResponseSchema, "the match"))
          ?.match ?? null
      );
    },
  };
}
