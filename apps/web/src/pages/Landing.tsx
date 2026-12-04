import { motion } from "framer-motion";

/** Stub: the real Landing page (create / join) is built in #25. */
export function Landing() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-zinc-950 p-6 text-zinc-100">
      <motion.h1
        className="text-5xl font-bold tracking-tight"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
      >
        Beatroom
      </motion.h1>
      <p className="text-zinc-400">Make beats together, in sync, in the browser.</p>
    </main>
  );
}
