import { Outlet } from "react-router";
import { ToastProvider } from "../components/ui/Toast";

/** Root layout: app-wide providers around every page. */
export function AppLayout() {
  return (
    <ToastProvider>
      <Outlet />
    </ToastProvider>
  );
}
