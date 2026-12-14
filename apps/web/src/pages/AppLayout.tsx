import { useState } from "react";
import { Outlet } from "react-router";
import { ToastProvider } from "../components/ui/Toast";
import { getConfig } from "../config";
import { RoomsApiProvider } from "../net/RoomsApiContext";
import { createHttpRoomsApi } from "../net/roomsApi";

/** Root layout: app-wide providers around every page. Rooms come from the server (#22). */
export function AppLayout() {
  // Created on first render, so importing the layout reads no env.
  const [roomsApi] = useState(() => createHttpRoomsApi(getConfig().serverUrl));
  return (
    <RoomsApiProvider api={roomsApi}>
      <ToastProvider>
        <Outlet />
      </ToastProvider>
    </RoomsApiProvider>
  );
}
