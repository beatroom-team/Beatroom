import { Outlet } from "react-router";
import { ToastProvider } from "../components/ui/Toast";
import { RoomsApiProvider } from "../net/RoomsApiContext";
import { createLocalRoomsApi } from "../net/roomsApi";

/**
 * LOCAL STAND-IN until the room endpoints exist (#22). TODO(#22): use
 * `createHttpRoomsApi(getConfig().serverUrl)` from ../net/roomsApi instead.
 */
const roomsApi = createLocalRoomsApi();

/** Root layout: app-wide providers around every page. */
export function AppLayout() {
  return (
    <RoomsApiProvider api={roomsApi}>
      <ToastProvider>
        <Outlet />
      </ToastProvider>
    </RoomsApiProvider>
  );
}
