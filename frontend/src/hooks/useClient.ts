import { useSyncExternalStore } from "react";
import { authReady, authVersion, subscribeAuth } from "../services/user.ts";

/** Wait for hydration and the initial Firebase identity check. Re-render when identity changes. */
export function useClient() {
  const snapshot = useSyncExternalStore(subscribeAuth, authVersion, () => -1);
  return snapshot !== -1 && authReady();
}
