import { useEffect, useState } from "react";
import { Outlet } from "react-router";
import { ToastProvider } from "../components/ui/Toast";
import { getConfig } from "../config";
import { RoomsApiProvider } from "../net/RoomsApiContext";
import { createHttpAuthApi } from "../net/authApi";
import { createHttpRoomsApi } from "../net/roomsApi";
import { AuthProvider } from "../store/AuthContext";
import { createAuthStore } from "../store/authStore";

/**
 * Root layout: app-wide providers around every page. Rooms come from the server (#22);
 * a stored session is confirmed once on load (plan §2.7, #174).
 */
export function AppLayout() {
  // Created on first render, so importing the layout reads no env.
  const [roomsApi] = useState(() => createHttpRoomsApi(getConfig().serverUrl));
  const [authStore] = useState(() => createAuthStore(createHttpAuthApi(getConfig().serverUrl)));
  useEffect(() => {
    void authStore.getState().restore();
  }, [authStore]);
  return (
    <RoomsApiProvider api={roomsApi}>
      <AuthProvider store={authStore}>
        <ToastProvider>
          <Outlet />
        </ToastProvider>
      </AuthProvider>
    </RoomsApiProvider>
  );
}
