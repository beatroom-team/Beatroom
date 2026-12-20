import {
  AVATAR_PRESETS,
  BIO_MAX,
  DISPLAY_NAME_MAX,
  UpdateProfileSchema,
  type Account,
  type AvatarChoice,
  type UpdateProfile,
} from "@beatroom/shared";
import { useId, useState, type FormEvent } from "react";
import { authErrorMessage } from "../../net/authApi";
import { useAuth } from "../../store/AuthContext";
import { Avatar } from "../ui/Avatar";
import { randomAvatarSeed } from "../ui/avatarArt";
import { Button } from "../ui/Button";
import { cx } from "../ui/cx";
import { Input } from "../ui/Input";
import { COLOR_NAMES, PLAYER_COLORS } from "../ui/tokens";

const PRESET_NAMES: Record<(typeof AVATAR_PRESETS)[number], string> = {
  kick: "Kick drum",
  headphones: "Headphones",
  vinyl: "Vinyl",
  cassette: "Cassette",
  keys: "Keys",
  mic: "Mic",
  speaker: "Speaker",
  wave: "Wave",
};

const sameAvatar = (a: AvatarChoice, b: AvatarChoice) => JSON.stringify(a) === JSON.stringify(b);

/** Only the fields that changed, so an unchanged form sends nothing. */
export function profilePatch(account: Account, form: Required<UpdateProfile>): UpdateProfile {
  const patch: UpdateProfile = {};
  if (form.displayName.trim() !== account.displayName) patch.displayName = form.displayName;
  if (form.color !== account.color) patch.color = form.color;
  if (form.bio.trim() !== account.bio) patch.bio = form.bio;
  if (!sameAvatar(form.avatar, account.avatar)) patch.avatar = form.avatar;
  return patch;
}

export interface ProfileEditorProps {
  account: Account;
  onDone: () => void;
  /** Injected in tests so "Shuffle" is deterministic. */
  rng?: () => number;
}

/** Edit your profile picture, name, color and bio (plan §2.8, #176). */
export function ProfileEditor({ account, onDone, rng }: ProfileEditorProps) {
  const updateProfile = useAuth((s) => s.updateProfile);
  const [displayName, setDisplayName] = useState(account.displayName);
  const [color, setColor] = useState(account.color);
  const [bio, setBio] = useState(account.bio);
  const [avatar, setAvatar] = useState<AvatarChoice>(account.avatar);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const bioId = useId();

  const form = { displayName, color, bio, avatar } as Required<UpdateProfile>;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const patch = profilePatch(account, form);
    if (Object.keys(patch).length === 0) {
      onDone();
      return;
    }
    const parsed = UpdateProfileSchema.safeParse(patch);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the profile fields.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateProfile(parsed.data);
      onDone();
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const choice = (value: AvatarChoice, label: string) => (
    <label
      key={label}
      className={cx(
        "cursor-pointer rounded-full ring-offset-2 ring-offset-surface-900 transition-shadow duration-150",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-4 has-[:focus-visible]:outline-accent-strong",
        sameAvatar(avatar, value) && "ring-2 ring-ink",
      )}
    >
      <input
        type="radio"
        name="avatar"
        checked={sameAvatar(avatar, value)}
        onChange={() => setAvatar(value)}
        aria-label={label}
        className="sr-only"
      />
      <Avatar nickname={displayName || account.displayName} color={color} avatar={value} />
    </label>
  );

  const generated: AvatarChoice =
    avatar.kind === "generated" ? avatar : { kind: "generated", seed: randomAvatarSeed(rng) };

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-5" noValidate>
      <div className="flex items-center gap-4">
        <Avatar
          nickname={displayName || account.displayName}
          color={color}
          avatar={avatar}
          size="lg"
        />
        <p className="text-sm text-ink-muted">@{account.username}</p>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium text-ink-muted">Profile picture</legend>
        <div className="flex flex-wrap gap-3">
          {choice({ kind: "initials" }, "Initials")}
          {AVATAR_PRESETS.map((id) => choice({ kind: "preset", id }, PRESET_NAMES[id]))}
          {choice(generated, "Pattern")}
        </div>
        <Button
          type="button"
          variant="secondary"
          className="self-start"
          onClick={() => setAvatar({ kind: "generated", seed: randomAvatarSeed(rng) })}
        >
          Shuffle pattern
        </Button>
      </fieldset>

      <Input
        label="Display name"
        value={displayName}
        maxLength={DISPLAY_NAME_MAX}
        onChange={(e) => setDisplayName(e.target.value)}
      />

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium text-ink-muted">Color</legend>
        <div className="flex gap-3">
          {PLAYER_COLORS.map((c, i) => (
            <label
              key={c}
              className={cx(
                "size-9 cursor-pointer rounded-full ring-offset-2 ring-offset-surface-900 transition-shadow duration-150",
                "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-4 has-[:focus-visible]:outline-accent-strong",
                color === c && "ring-2 ring-ink",
              )}
              style={{ backgroundColor: c }}
            >
              <input
                type="radio"
                name="profile-color"
                checked={color === c}
                onChange={() => setColor(c)}
                aria-label={COLOR_NAMES[i]}
                className="sr-only"
              />
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={bioId} className="text-sm font-medium text-ink-muted">
          Bio
        </label>
        <textarea
          id={bioId}
          value={bio}
          maxLength={BIO_MAX}
          rows={3}
          aria-describedby={`${bioId}-count`}
          onChange={(e) => setBio(e.target.value)}
          className="rounded-control border border-surface-600 bg-surface-900 px-3 py-2 text-ink hover:border-ink-subtle"
        />
        <span id={`${bioId}-count`} className="text-xs text-ink-subtle">
          {bio.length}/{BIO_MAX}
        </span>
      </div>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <div className="flex gap-3">
        <Button type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
