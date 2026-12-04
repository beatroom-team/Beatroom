import { useParams } from "react-router";

/** Stub: the Enter studio gate and mode views are built in #17 and later. */
export function Room() {
  const { code } = useParams();

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-2 bg-zinc-950 p-6 text-zinc-100">
      <h1 className="text-3xl font-semibold">Room</h1>
      <p className="font-mono text-zinc-400">{code}</p>
    </main>
  );
}
