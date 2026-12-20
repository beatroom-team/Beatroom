import { createContext, useContext, type ReactNode } from "react";
import { useStore } from "zustand";
import type { StoreApi } from "zustand/vanilla";
import type { AuthStore } from "./authStore";

const AuthContext = createContext<StoreApi<AuthStore> | null>(null);

export function AuthProvider({
  store,
  children,
}: {
  store: StoreApi<AuthStore>;
  children: ReactNode;
}) {
  return <AuthContext.Provider value={store}>{children}</AuthContext.Provider>;
}

/** Reads the app's auth store (plan §2.7) with a narrow selector. */
export function useAuth<T>(selector: (state: AuthStore) => T): T {
  const store = useContext(AuthContext);
  if (!store) throw new Error("useAuth must be used inside <AuthProvider>");
  return useStore(store, selector);
}
