import { useState, type ReactNode } from "react";
import { ToastProvider } from "../components/ui/Toast";
import { RoomsApiProvider } from "../net/RoomsApiContext";
import { createLocalRoomsApi, type RoomsApi } from "../net/roomsApi";
import { AuthProvider } from "../store/AuthContext";
import { createAuthStore, createLocalAuthApi } from "../store/authStore";
import { memoryStorage } from "./memoryStorage";

/**
 * The app-wide providers a screen needs in tests (put a router around it): toasts, and a
 * rooms API, in memory unless one is given. The outcome screen's "New room" needs both.
 */
export function TestProviders({ api, children }: { api?: RoomsApi; children: ReactNode }) {
  const [localApi] = useState(() => createLocalRoomsApi());
  const [auth] = useState(() => createAuthStore(createLocalAuthApi(), memoryStorage()));
  return (
    <RoomsApiProvider api={api ?? localApi}>
      <AuthProvider store={auth}>
        <ToastProvider>{children}</ToastProvider>
      </AuthProvider>
    </RoomsApiProvider>
  );
}
