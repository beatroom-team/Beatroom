import { ProfileResponseSchema, type PublicProfile } from "@beatroom/shared";

/** `GET /api/users/:username` (plan §2.8, §10.1). */
export interface ProfileApi {
  /** The public profile, or null if there is no such player (404). */
  get(username: string): Promise<PublicProfile | null>;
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
  const base = `${baseUrl.replace(/\/+$/, "")}/api/users`;
  return {
    async get(username) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
      let response: Response;
      try {
        response = await fetchFn(`${base}/${encodeURIComponent(username)}`, {
          signal: controller.signal,
        });
      } catch {
        throw new ProfileApiError("Can't reach the Beatroom server. Check your connection.");
      } finally {
        clearTimeout(timer);
      }
      if (response.status === 404) return null;
      if (!response.ok) {
        throw new ProfileApiError(`Couldn't load the profile (HTTP ${response.status}).`);
      }
      const parsed = ProfileResponseSchema.safeParse(await response.json().catch(() => null));
      if (!parsed.success) throw new ProfileApiError("The server sent an unexpected response.");
      return parsed.data.profile;
    },
  };
}
