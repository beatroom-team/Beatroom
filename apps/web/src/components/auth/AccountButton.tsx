import { useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../../store/AuthContext";
import { Avatar } from "../ui/Avatar";
import { cx } from "../ui/cx";
import { AuthDialog } from "./AuthDialog";

export interface AccountButtonProps {
  className?: string;
}

/** "Sign in" for guests; the account's name and Sign out once signed in (plan §2.7). */
export function AccountButton({ className }: AccountButtonProps) {
  const status = useAuth((s) => s.status);
  const account = useAuth((s) => s.account);
  const signOut = useAuth((s) => s.signOut);
  const [open, setOpen] = useState(false);

  if (status === "signed-in" && account) {
    return (
      <div className={cx("flex items-center gap-3", className)}>
        <Link
          to={`/u/${account.username}`}
          className="flex items-center gap-3 rounded-control underline-offset-4 hover:underline"
        >
          <Avatar
            nickname={account.displayName}
            color={account.color}
            avatar={account.avatar}
            size="sm"
            label={`Signed in as ${account.displayName}`}
          />
          <span className="hidden text-sm font-medium sm:inline">{account.displayName}</span>
        </Link>
        <button
          type="button"
          onClick={() => void signOut()}
          className="text-sm text-ink-muted underline-offset-4 hover:text-ink hover:underline"
        >
          Sign out
        </button>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        disabled={status === "checking"}
        onClick={() => setOpen(true)}
        className={cx(
          "min-h-10 text-sm font-medium underline-offset-4 hover:underline disabled:opacity-50",
          className,
        )}
      >
        Sign in
      </button>
      <AuthDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}
