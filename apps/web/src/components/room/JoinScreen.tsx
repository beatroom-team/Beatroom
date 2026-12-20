import type { Account } from "@beatroom/shared";
import { useState, type FormEvent } from "react";
import { MAX_PLAYERS, isRoomFull, type RoomInfo } from "../../net/roomsApi";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { cx } from "../ui/cx";
import { PLAYER_COLORS } from "../ui/tokens";
import { MODE_INFO } from "./ModePicker";
import {
  createClientId,
  NICKNAME_MAX,
  nicknameError,
  type JoinIdentity,
  type JoinRole,
} from "./join";

/** Names for the placeholder player colors, used as accessible labels. */
const COLOR_NAMES = ["Pink", "Cyan", "Orange", "Violet"] as const;

export interface JoinScreenProps {
  room: RoomInfo;
  onJoin: (identity: JoinIdentity) => void;
  /** Injected for tests; the server assigns real ids with join-room (#23). */
  createId?: () => string;
  /** The signed-in account: prefills the nickname and color (plan §2.7). */
  account?: Account | null;
}

const isPlayerColor = (c: string) => (PLAYER_COLORS as readonly string[]).includes(c);

/** Nickname, color and role before entering a room (plan §6.1). */
export function JoinScreen({
  room,
  onJoin,
  createId = () => createClientId(),
  account,
}: JoinScreenProps) {
  const full = isRoomFull(room);
  const [nickname, setNickname] = useState(account?.displayName.slice(0, NICKNAME_MAX) ?? "");
  const [color, setColor] = useState<string>(
    account && isPlayerColor(account.color) ? account.color : PLAYER_COLORS[0],
  );
  const [role, setRole] = useState<JoinRole>(full ? "spectator" : "player");
  const [submitted, setSubmitted] = useState(false);
  const error = submitted ? nicknameError(nickname) : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (nicknameError(nickname)) return;
    onJoin({ id: createId(), nickname: nickname.trim(), color, role });
  }

  const roleOption = (value: JoinRole, label: string, hint: string, disabled = false) => (
    <label
      className={cx(
        "flex flex-1 flex-col gap-0.5 rounded-control border p-3 text-sm transition-colors duration-150",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent-strong",
        role === value ? "border-accent bg-accent/10" : "border-surface-600 bg-surface-800",
        disabled ? "cursor-not-allowed opacity-40" : "cursor-pointer",
      )}
    >
      <span className="font-medium">
        <input
          type="radio"
          name="role"
          value={value}
          checked={role === value}
          disabled={disabled}
          onChange={() => setRole(value)}
          className="sr-only"
        />
        {label}
      </span>
      <span className="text-xs text-ink-muted">{hint}</span>
    </label>
  );

  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <form
        noValidate
        onSubmit={submit}
        aria-labelledby="join-title"
        className="flex w-full max-w-sm flex-col gap-5 rounded-panel bg-surface-900 p-8 shadow-panel"
      >
        <div className="flex flex-col items-center gap-2 text-center">
          <Badge tone="accent">{MODE_INFO[room.mode].name}</Badge>
          <h1 id="join-title" className="font-display text-2xl font-bold">
            Join room <span className="font-mono">{room.code}</span>
          </h1>
          <p className="text-sm text-ink-muted">
            {room.players}/{MAX_PLAYERS[room.mode]} players · {room.spectators} watching
          </p>
          {account && (
            <p className="text-xs text-ink-muted">
              Signed in as <span className="font-medium text-ink">{account.username}</span>
            </p>
          )}
        </div>

        <Input
          label="Nickname"
          autoComplete="nickname"
          maxLength={40}
          value={nickname}
          onChange={(event) => setNickname(event.target.value)}
          error={error ?? undefined}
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
                  name="color"
                  value={c}
                  checked={color === c}
                  onChange={() => setColor(c)}
                  aria-label={COLOR_NAMES[i]}
                  className="sr-only"
                />
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-sm font-medium text-ink-muted">Join as</legend>
          {full && (
            <p role="status" className="text-sm text-warning">
              All player slots are taken. You can still join as a spectator.
            </p>
          )}
          <div className="flex gap-2">
            {roleOption("player", "Player", "Make the beat", full)}
            {roleOption("spectator", "Spectator", "Listen and vote")}
          </div>
        </fieldset>

        <Button type="submit" size="lg">
          {role === "spectator" ? "Join as spectator" : "Join room"}
        </Button>
      </form>
    </main>
  );
}
