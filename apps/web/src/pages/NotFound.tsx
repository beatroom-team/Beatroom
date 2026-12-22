import { Link } from "react-router";
import { usePageTitle } from "./usePageTitle";

export function NotFound() {
  usePageTitle("Page not found");
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="font-display text-3xl font-bold">Page not found</h1>
      <Link className="text-ink-muted underline underline-offset-4 hover:text-ink" to="/">
        Back to Beatroom
      </Link>
    </main>
  );
}
