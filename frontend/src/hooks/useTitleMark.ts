import { useEffect } from "react";

/** Puts "Request waiting" in front of whichever page title is current, for someone looking at another browser tab. */
export function useTitleMark(waiting: boolean) {
  useEffect(() => {
    if (!waiting) return;
    const mark = "Request waiting · ";
    const add = () => { if (!document.title.startsWith(mark)) document.title = mark + document.title; };
    add();
    const watch = new MutationObserver(add);
    watch.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => { watch.disconnect(); document.title = document.title.replace(mark, ""); };
  }, [waiting]);
}
