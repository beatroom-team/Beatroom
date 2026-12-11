import { cx } from "../../components/ui/cx";
import { SIDE_COLOR, sideName, type MatchMode, type Side } from "./lobbyRules";

/** The side's color dot followed by its name. */
export function SideTag({
  mode,
  side,
  className,
}: {
  mode: MatchMode;
  side: Side;
  className?: string;
}) {
  return (
    <span className={cx("inline-flex items-center gap-2", className)}>
      <span
        aria-hidden="true"
        className="size-2.5 shrink-0 rounded-full"
        style={{ background: SIDE_COLOR[side] }}
      />
      {sideName(mode, side)}
    </span>
  );
}
