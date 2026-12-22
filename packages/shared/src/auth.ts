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

/**
 * Body of `DELETE /api/users/me` (plan §2.7). Not `PasswordSchema`: a wrong password that
 * breaks the sign-up rules still gets "wrong password", not a rules error.
 */
export const DeleteAccountSchema = z.strictObject({
  password: z.string().min(1).max(PASSWORD_MAX),
});
export type DeleteAccount = z.infer<typeof DeleteAccountSchema>;

// Profiles (plan §2.8, #176).

export const DISPLAY_NAME_MAX = 24;
export const BIO_MAX = 140;
/** The studio glyphs a profile picture can be. */
export const AVATAR_PRESETS = [
  "kick",
  "headphones",
  "vinyl",
  "cassette",
  "keys",
  "mic",
  "speaker",
  "wave",
] as const;
export type AvatarPreset = (typeof AVATAR_PRESETS)[number];
export const AVATAR_SEED_MAX = 2 ** 31 - 1;

/** A profile picture is a small choice the browser draws; no image is stored. */
export const AvatarChoiceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("initials") }),
  z.object({ kind: z.literal("preset"), id: z.enum(AVATAR_PRESETS) }),
  z.object({ kind: z.literal("generated"), seed: z.number().int().min(0).max(AVATAR_SEED_MAX) }),
]);
export type AvatarChoice = z.infer<typeof AvatarChoiceSchema>;
export const DEFAULT_AVATAR: AvatarChoice = { kind: "initials" };

export const DisplayNameSchema = z
  .string()
  .trim()
  .min(1, "Pick a display name")
  .max(DISPLAY_NAME_MAX, `Display names are at most ${DISPLAY_NAME_MAX} characters`);
export const BioSchema = z
  .string()
  .trim()
  .max(BIO_MAX, `Keep the bio under ${BIO_MAX + 1} characters`);
export const PlayerColorSchema = z.enum(PLAYER_COLORS);

/** Body of `PATCH /api/users/me`: any of the editable fields, nothing else. */
export const UpdateProfileSchema = z
  .strictObject({
    displayName: DisplayNameSchema.optional(),
    color: PlayerColorSchema.optional(),
    bio: BioSchema.optional(),
    avatar: AvatarChoiceSchema.optional(),
  })
  .refine((patch) => Object.keys(patch).length > 0, "Change at least one field");
export type UpdateProfile = z.infer<typeof UpdateProfileSchema>;

/** The public shape of an account: never the password hash or a session. */
export const AccountSchema = z.object({
  id: z.string().min(1),
  username: z.string(),
  displayName: z.string(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  /** Server time in ms. */
  createdAt: z.number(),
  avatar: AvatarChoiceSchema,
  bio: z.string(),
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
