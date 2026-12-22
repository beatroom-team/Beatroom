import { useEffect, useId, useRef, useState } from "react";
import { NavLink } from "./NavLink";
import { NAV_LINKS } from "./navLinks";

function MenuIcon({ open }: { open: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="square"
    >
      {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
    </svg>
  );
}

/**
 * The landing nav's links on phones (below `md`): a disclosure under the sticky nav. The
 * panel is positioned against the `<nav>`, so nothing between them may be `relative`.
 */
export function MobileMenu() {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (buttonRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  return (
    <div className="md:hidden">
      <button
        ref={buttonRef}
        type="button"
        aria-label="Menu"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="inline-flex size-11 items-center justify-center rounded-[4px] border border-ink/35"
      >
        <MenuIcon open={open} />
      </button>
      {/* No display class here: it would override `hidden`. */}
      <ul
        ref={panelRef}
        id={panelId}
        hidden={!open}
        className="landing-label absolute inset-x-0 top-full divide-y divide-ink/10 border-b border-ink/10 bg-surface-800"
      >
        {NAV_LINKS.map((link) => (
          <li key={link.to}>
            <NavLink
              to={link.to}
              label={link.label}
              onClick={() => setOpen(false)}
              className="flex min-h-11 items-center px-4 hover:text-[var(--brass)] sm:px-6"
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
