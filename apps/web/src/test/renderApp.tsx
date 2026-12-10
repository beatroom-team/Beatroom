import { render } from "@testing-library/react";
import { Outlet, createMemoryRouter, RouterProvider } from "react-router";
import { ToastProvider } from "../components/ui/Toast";
import { RoomsApiProvider } from "../net/RoomsApiContext";
import type { RoomsApi } from "../net/roomsApi";
import { Landing } from "../pages/Landing";
import { Room } from "../pages/Room";

/** Renders Landing and Room at `path` with an injected rooms API. Returns the router. */
export function renderApp(path: string, api: RoomsApi) {
  const router = createMemoryRouter(
    [
      {
        element: (
          <RoomsApiProvider api={api}>
            <ToastProvider>
              <Outlet />
            </ToastProvider>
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
