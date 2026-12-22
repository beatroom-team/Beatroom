import { Link } from "react-router";

export interface NavLinkProps {
  /** `#id` for a section of the landing page, else a route path. */
  to: string;
  label: string;
  className?: string;
  onClick?: () => void;
}

/** A plain anchor for sections of this page, a router link for other pages. */
export function NavLink({ to, label, className, onClick }: NavLinkProps) {
  if (to.startsWith("#")) {
    return (
      <a href={to} className={className} onClick={onClick}>
        {label}
      </a>
    );
  }
  return (
    <Link to={to} className={className} onClick={onClick}>
      {label}
    </Link>
  );
}
