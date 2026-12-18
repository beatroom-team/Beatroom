import { useState } from "react";
import { Button } from "../ui/Button";
import { cx } from "../ui/cx";

/**
 * Asks a phone held upright to turn sideways (#151). The studio is a wide grid of 32 steps,
 * and on a portrait phone it can only be seen a few steps at a time. CSS decides when it
 * shows (the `phone-portrait` variant in index.css), so turning the phone hides it at once.
 * "Stay upright" is a way out for a phone whose rotation is locked.
 */
export function RotatePrompt() {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rotate-title"
      data-testid="rotate-prompt"
      className={cx(
        "fixed inset-0 z-50 hidden flex-col items-center justify-center gap-5 bg-surface-950 p-8 text-center",
        "phone-portrait:flex",
      )}
    >
      <PhoneTurnIcon />
      <h2 id="rotate-title" className="font-display text-2xl font-bold">
        Turn your phone sideways
      </h2>
      <p className="max-w-xs text-sm text-ink-muted">
        The studio is built for landscape: you see more of the pattern at once. Swipe to scroll
        the grid, tap a pad to toggle it.
      </p>
      <Button variant="secondary" onClick={() => setDismissed(true)}>
        Stay upright
      </Button>
    </div>
  );
}

/** A phone outline turning a quarter to the right. Motion is off for reduced-motion users. */
function PhoneTurnIcon() {
  return (
    <svg
      aria-hidden
      width="72"
      height="72"
      viewBox="0 0 72 72"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="text-brass motion-safe:animate-[rotate-phone_2.4s_ease-in-out_infinite]"
    >
      <rect x="24" y="10" width="24" height="44" rx="4" />
      <path d="M33 47h6" />
      <path d="M58 34a22 22 0 0 0-10-18" />
      <path d="M48 12v5h5" />
    </svg>
  );
}
