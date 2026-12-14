"use client";

import { useCallback, useEffect, useRef } from "react";

const PHONE = "(max-width: 767px)";

/**
 * On a phone an open chat is its own screen, so the system back gesture must close it and land on the list, not leave
 * the page. Pushes one history entry while `open`; returns the function a Back button should call.
 */
export function usePhoneBack(open: boolean, close: () => void) {
  const closeRef = useRef(close);
  useEffect(() => { closeRef.current = close; });
  useEffect(() => {
    if (!open || !window.matchMedia(PHONE).matches) return;
    window.history.pushState({ chatOpen: true }, "");
    const pop = () => closeRef.current();
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, [open]);
  return useCallback(() => {
    if (window.matchMedia(PHONE).matches && window.history.state?.chatOpen) window.history.back();
    else closeRef.current();
  }, []);
}
