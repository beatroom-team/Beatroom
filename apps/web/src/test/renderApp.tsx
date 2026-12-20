import { render } from "@testing-library/react";
import { Outlet, createMemoryRouter, RouterProvider } from "react-router";
import { ToastProvider } from "../components/ui/Toast";
import { RoomsApiProvider } from "../net/RoomsApiContext";
import type { RoomsApi } from "../net/roomsApi";
import { Landing } from "../pages/Landing";
import { Room } from "../pages/Room";
import { AuthProvider } from "../store/AuthContext";
import { createAuthStore, createLocalAuthApi, type AuthStore } from "../store/authStore";
import type { StoreApi } from "zustand/vanilla";
import { memoryStorage } from "./memoryStorage";

/**
 * Renders Landing and Room at `path` with an injected rooms API, and an auth store (a guest
 * with in-memory accounts unless one is given). Returns the router.
 */
export function renderApp(
  path: string,
  api: RoomsApi,
  auth: StoreApi<AuthStore> = createAuthStore(createLocalAuthApi(), memoryStorage()),
) {
  const router = createMemoryRouter(
    [
      {
        element: (
          <RoomsApiProvider api={api}>
            <AuthProvider store={auth}>
              <ToastProvider>
                <Outlet />
              </ToastProvider>
            </AuthProvider>
          </RoomsApiProvider>
        ),
        children: [
          { path: "/", element: <Landing /> },
          { path: "/room/:code", element: <Room /> },
        ],
      },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
  return router;
}
