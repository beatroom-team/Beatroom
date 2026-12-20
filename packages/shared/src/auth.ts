import { z } from "zod";

// Optional accounts (plan §2.7, §9.4, §10.1).

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

/** Player colors from docs/visual-direction.md; an account's default color is one of them. */
export const PLAYER_COLORS = ["#e0805f", "#7fb7a4", "#e9b872", "#a99bd1"] as const;

/** Usernames are case-insensitive: trimmed and lowercased before they are checked or stored. */
export const UsernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(USERNAME_MIN, `Usernames are at least ${USERNAME_MIN} characters`)
  .max(USERNAME_MAX, `Usernames are at most ${USERNAME_MAX} characters`)
  .regex(/^[a-z0-9_]+$/, "Use only letters, numbers and _");

/** Passwords are never trimmed: every character counts. */
export const PasswordSchema = z
  .string()
  .min(PASSWORD_MIN, `Passwords are at least ${PASSWORD_MIN} characters`)
  .max(PASSWORD_MAX, `Passwords are at most ${PASSWORD_MAX} characters`);

/** Body of `POST /api/auth/signup` and `POST /api/auth/login`. */
export const CredentialsSchema = z.object({
  username: UsernameSchema,
  password: PasswordSchema,
});
export type Credentials = z.infer<typeof CredentialsSchema>;

/** The public shape of an account: never the password hash or a session. */
export const AccountSchema = z.object({
  id: z.string().min(1),
  username: z.string(),
  displayName: z.string(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  /** Server time in ms. */
  createdAt: z.number(),
});
export type Account = z.infer<typeof AccountSchema>;

/** Answer of sign-up and sign-in. */
export const AuthResponseSchema = z.object({
  token: z.string().min(1),
  account: AccountSchema,
});
export type AuthResponse = z.infer<typeof AuthResponseSchema>;

/** Answer of `GET /api/auth/me`. */
export const MeResponseSchema = z.object({ account: AccountSchema });
export type MeResponse = z.infer<typeof MeResponseSchema>;

/** Socket.io handshake `auth` (plan §2.7). Anything else is treated as a guest. */
export const HandshakeAuthSchema = z.object({ token: z.string().min(1).max(256) });

/** A stable default color for a new account, picked from its username. */
export function defaultAccountColor(username: string): (typeof PLAYER_COLORS)[number] {
  let hash = 0;
  for (const ch of username) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return PLAYER_COLORS[hash % PLAYER_COLORS.length] ?? PLAYER_COLORS[0];
}
