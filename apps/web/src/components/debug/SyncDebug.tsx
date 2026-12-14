import { Suspense, lazy } from "react";
import { useLocation } from "react-router";
import { wantsSyncOverlay } from "./syncFormat";

// Behind the DEV check, so a production build drops the import and ships no overlay code.
const SyncOverlay = import.meta.env.DEV
  ? lazy(() => import("./SyncOverlay").then((m) => ({ default: m.SyncOverlay })))
  : null;

/** Mounts the sync debug overlay only in dev and with `?debug=sync` in the URL (#31). */
export function SyncDebug() {
  const { search } = useLocation();
  if (!SyncOverlay || !wantsSyncOverlay(import.meta.env.DEV, search)) return null;
  return (
    <Suspense fallback={null}>
      <SyncOverlay />
    </Suspense>
  );
}
