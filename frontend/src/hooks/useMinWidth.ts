import { useSyncExternalStore } from "react";

/** Whether the window matches a media query. False on the server and until the browser answers, so nothing wide mounts early. */
export function useMinWidth(query: string) {
  return useSyncExternalStore(
    (notify) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", notify);
      return () => list.removeEventListener("change", notify);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
