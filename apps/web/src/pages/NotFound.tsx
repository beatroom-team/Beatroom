import { Link } from "react-router";

export function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-zinc-950 p-6 text-zinc-100">
      <h1 className="text-3xl font-semibold">Page not found</h1>
      <Link className="text-zinc-300 underline underline-offset-4" to="/">
        Back to Beatroom
      </Link>
    </main>
  );
}
