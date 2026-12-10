import type { RouteObject } from "react-router";
import { Landing } from "./pages/Landing";
import { NotFound } from "./pages/NotFound";
import { Room } from "./pages/Room";

/**
 * App routes (plan §6.1): Landing at `/`, a room at `/room/:code`.
 * `/dev/components` is the UI kit gallery (#10), lazy-loaded so it stays out of the main bundle.
 */
export const routes: RouteObject[] = [
  { path: "/", element: <Landing /> },
  { path: "/room/:code", element: <Room /> },
  {
    path: "/dev/components",
    lazy: async () => {
      const { DevComponents } = await import("./pages/DevComponents");
      return { Component: DevComponents };
    },
  },
  { path: "*", element: <NotFound /> },
];
