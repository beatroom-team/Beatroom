import { cx } from "./cx";

export type AvatarSize = "sm" | "md" | "lg";
export type AvatarStatus = "online" | "offline";

const sizes: Record<AvatarSize, string> = {
  sm: "size-7 text-xs",
  md: "size-10 text-sm",
  lg: "size-14 text-lg",
};

/** Up to two uppercase initials from a nickname: "dj kat" → "DK", "Arda" → "AR". */
export function initials(nickname: string): string {
  const words = nickname.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = words[0] ?? "";
  const second = words[1];
  const letters = second ? (first[0] ?? "") + (second[0] ?? "") : first.slice(0, 2);
  return letters.toUpperCase();
}

export interface AvatarProps {
  nickname: string;
  /** The user's chosen color (any CSS color). */
  color: string;
  size?: AvatarSize;
  status?: AvatarStatus;
  /** Overrides the accessible name, e.g. "Arda (you)". */
  label?: string;
  className?: string;
}

export function Avatar({
  nickname,
  color,
  size = "md",
  status,
  label: labelOverride,
  className,
}: AvatarProps) {
  const label = labelOverride ?? (status ? `${nickname} (${status})` : nickname);

  return (
    <span role="img" aria-label={label} className={cx("relative inline-flex", className)}>
      <span
        aria-hidden
        className={cx(
          "inline-flex items-center justify-center rounded-full font-semibold text-surface-950",
          status === "offline" && "opacity-40 grayscale",
          sizes[size],
        )}
        style={{ backgroundColor: color }}
      >
        {initials(nickname)}
      </span>
      {status && (
        <span
          aria-hidden
          className={cx(
            "absolute right-0 bottom-0 size-2.5 rounded-full ring-2 ring-surface-950",
            status === "online" ? "bg-success" : "bg-ink-subtle",
          )}
        />
      )}
    </span>
  );
}
