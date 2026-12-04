import type { RouteObject } from "react-router";
import { Landing } from "./pages/Landing";
import { NotFound } from "./pages/NotFound";
import { Room } from "./pages/Room";

/** App routes (plan §6.1): Landing at `/`, a room at `/room/:code`. */
export const routes: RouteObject[] = [
  { path: "/", element: <Landing /> },
  { path: "/room/:code", element: <Room /> },
  { path: "*", element: <NotFound /> },
];
