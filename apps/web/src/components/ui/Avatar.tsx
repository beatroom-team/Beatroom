import type { AvatarChoice } from "@beatroom/shared";
import { GENERATED_SIZE, generatedCells, PRESET_GLYPHS, type GlyphShape } from "./avatarArt";
import { cx } from "./cx";

export type AvatarSize = "sm" | "md" | "lg" | "xl";
export type AvatarStatus = "online" | "offline";

const sizes: Record<AvatarSize, string> = {
  sm: "size-7 text-xs",
  md: "size-10 text-sm",
  lg: "size-14 text-lg",
  xl: "size-24 text-3xl",
};

/** The dark ink glyphs and generated backgrounds use (the surface-950 token). */
const INK = "var(--color-surface-950)";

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
  /** A signed-in player's profile picture (plan §2.8). Missing: initials, as for guests. */
  avatar?: AvatarChoice;
  size?: AvatarSize;
  status?: AvatarStatus;
  /** Overrides the accessible name, e.g. "Arda (you)". */
  label?: string;
  className?: string;
}

function Shape({ shape }: { shape: GlyphShape }) {
  const paint = (fill?: boolean) =>
    fill ? { fill: INK, stroke: "none" } : { fill: "none", stroke: INK };
  switch (shape.kind) {
    case "circle":
      return <circle cx={shape.cx} cy={shape.cy} r={shape.r} {...paint(shape.fill)} />;
    case "rect":
      return (
        <rect
          x={shape.x}
          y={shape.y}
          width={shape.width}
          height={shape.height}
          rx={shape.rx}
          {...paint(shape.fill)}
        />
      );
    case "path":
      return <path d={shape.d} {...paint()} />;
  }
}

/** The picture itself, filling its round frame. */
function Picture({ nickname, color, avatar }: Pick<AvatarProps, "nickname" | "color" | "avatar">) {
  if (avatar?.kind === "preset") {
    return (
      <svg
        viewBox="0 0 24 24"
        className="size-[70%]"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {PRESET_GLYPHS[avatar.id].map((shape, i) => (
          <Shape key={i} shape={shape} />
        ))}
      </svg>
    );
  }
  if (avatar?.kind === "generated") {
    const cells = generatedCells(avatar.seed);
    const pad = 1;
    const span = GENERATED_SIZE + pad * 2;
    return (
      <svg viewBox={`0 0 ${span} ${span}`} className="size-full" shapeRendering="crispEdges">
        <rect width={span} height={span} fill={INK} />
        {cells.flatMap((row, r) =>
          row.map((on, c) =>
            on ? (
              <rect key={`${r}-${c}`} x={c + pad} y={r + pad} width={1} height={1} fill={color} />
            ) : null,
          ),
        )}
      </svg>
    );
  }
  return <>{initials(nickname)}</>;
}

export function Avatar({
  nickname,
  color,
  avatar,
  size = "md",
  status,
  label: labelOverride,
  className,
}: AvatarProps) {
  const label = labelOverride ?? (status ? `${nickname} (${status})` : nickname);

  return (
    <span role="img" aria-label={label} className={cx("relative inline-flex shrink-0", className)}>
      <span
        aria-hidden
        className={cx(
          "inline-flex items-center justify-center overflow-hidden rounded-full font-semibold text-surface-950",
          status === "offline" && "opacity-40 grayscale",
          sizes[size],
        )}
        style={{ backgroundColor: color }}
      >
        <Picture nickname={nickname} color={color} avatar={avatar} />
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
