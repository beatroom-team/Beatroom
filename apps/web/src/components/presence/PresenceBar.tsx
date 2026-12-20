import { AnimatePresence, motion } from "framer-motion";
import { Avatar } from "../ui/Avatar";
import { cx } from "../ui/cx";
import { MOTION_MAX_S } from "../ui/tokens";
import { spectatorSummary, splitPresence, watchingLabel, type PresenceUser } from "./presence";

export interface PresenceBarProps {
  users: readonly PresenceUser[];
  meId: string;
  className?: string;
}

/**
 * Who's in the room (#26): player avatars in their colors, with a pop-in/out on join
 * and leave, and spectators as a count. Presentational: the room store (#12/#24)
 * provides `users` from room-state, user-joined and user-left.
 */
export function PresenceBar({ users, meId, className }: PresenceBarProps) {
  const { players, spectators } = splitPresence(users, meId);

  return (
    <div
      role="group"
      aria-label="People in the room"
      className={cx("flex flex-wrap items-center gap-3", className)}
    >
      <ul aria-label="Players" className="flex items-center gap-1.5">
        <AnimatePresence initial={false}>
          {players.map((user) => {
            const isMe = user.id === meId;
            return (
              <motion.li
                key={user.id}
                layout
                initial={{ opacity: 0, scale: 0.5 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.5 }}
                transition={{ duration: MOTION_MAX_S * 0.8 }}
                className={cx(
                  "rounded-full",
                  isMe && "ring-2 ring-ink/80 ring-offset-2 ring-offset-surface-950",
                )}
              >
                <Avatar
                  nickname={user.nickname}
                  color={user.color}
                  avatar={user.avatar}
                  size="sm"
                  label={isMe ? `${user.nickname} (you)` : user.nickname}
                />
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>

      <p className="flex items-center gap-1.5 rounded-full bg-surface-800 px-2.5 py-1 text-xs text-ink-muted">
        <svg aria-hidden viewBox="0 0 24 24" className="size-3.5 fill-none stroke-current stroke-2">
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
          <circle cx="12" cy="12" r="3" />
        </svg>
        <span>{watchingLabel(spectators.length)}</span>
        {spectators.length > 0 && <span className="sr-only">. {spectatorSummary(spectators)}</span>}
      </p>
    </div>
  );
}
