import { createContext, useContext, type ReactNode } from "react";
import type { RoomsApi } from "./roomsApi";

const RoomsApiContext = createContext<RoomsApi | null>(null);

export function RoomsApiProvider({ api, children }: { api: RoomsApi; children: ReactNode }) {
  return <RoomsApiContext.Provider value={api}>{children}</RoomsApiContext.Provider>;
}

export function useRoomsApi(): RoomsApi {
  const api = useContext(RoomsApiContext);
  if (!api) throw new Error("useRoomsApi must be used inside <RoomsApiProvider>");
  return api;
}
