"use client";

import Link from "next/link";
import { focusOnMount, textLink } from "@/components/shared/ui";

export type Note = { text: string; href?: string; label?: string };

/** What happened to a request, sitting where the request was. Key it by its words. */
export function DockNote({ note, takeFocus, onClose }: { note: Note; takeFocus: boolean; onClose: () => void }) {
  // The note's buttons go with it: hand focus to the page's heading.
  function dismiss() {
    onClose();
    const heading = document.querySelector<HTMLElement>("main h1");
    if (heading) { heading.tabIndex = -1; heading.focus(); }
  }
  return (
    <div ref={takeFocus ? focusOnMount : undefined} tabIndex={-1} className="enter pointer-events-auto rounded-2xl border-2 border-pop-ink bg-background px-4 py-2">
      <p className="py-1 text-sm font-bold [overflow-wrap:anywhere]">{note.text}</p>
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        {note.href && <Link className={textLink} href={note.href} onClick={onClose}>{note.label}</Link>}
        <button type="button" className={`${textLink} ml-auto`} onClick={dismiss}>Dismiss</button>
      </div>
    </div>
  );
}
