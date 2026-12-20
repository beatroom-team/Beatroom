import type { RouteObject } from "react-router";
import { AppLayout } from "./pages/AppLayout";
import { Landing } from "./pages/Landing";
import { Leaderboard } from "./pages/Leaderboard";
import { NotFound } from "./pages/NotFound";
import { MatchPage } from "./pages/MatchPage";
import { MyProfile, Profile } from "./pages/Profile";
import { Room } from "./pages/Room";

/**
 * App routes (plan §6.1): Landing at `/`, a room at `/room/:code`, the leaderboard (#175), profiles (#176). Every page sits in
 * AppLayout (app-wide toasts). `/dev/components` is the UI kit gallery (#10),
 * lazy-loaded so it stays out of the main bundle.
 */
export const routes: RouteObject[] = [
  {
    element: <AppLayout />,
    children: [
      { path: "/", element: <Landing /> },
      { path: "/room/:code", element: <Room /> },
      { path: "/leaderboard", element: <Leaderboard /> },
      { path: "/u/:username", element: <Profile /> },
      { path: "/profile", element: <MyProfile /> },
      { path: "/matches/:id", element: <MatchPage /> },
      {
        path: "/dev/components",
        lazy: async () => {
          const { DevComponents } = await import("./pages/DevComponents");
          return { Component: DevComponents };
        },
      },
      { path: "*", element: <NotFound /> },
    ],
  },
];
