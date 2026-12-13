"use client";

import { useEffect, useRef, useState } from "react";
import { read, write } from "@/services/storage";

// Module-level, so it runs once on mount: a live chat re-renders every second.
const focusOnMount = (el: HTMLElement | null) => el?.focus({ preventScroll: true });

/** `onOpenChange` lets a paid chat hold its meter while the form is open. Pass a stable function. */
export function ReportButton({ subject, className = "", onOpenChange }: { subject: string; className?: string; onOpenChange?: (open: boolean) => void }) {
  const [state, setState] = useState<"closed" | "open" | "sent">("closed");
  const back = useRef(false); // Cancel hands focus back to the button
  useEffect(() => {
    if (state !== "open") return;
    onOpenChange?.(true);
    return () => onOpenChange?.(false);
  }, [state, onOpenChange]);
  if (state === "sent") return <p data-still role="status" tabIndex={-1} ref={focusOnMount} className="order-last w-full py-3 text-center text-sm font-bold">Report noted. (Demo: saved in this browser only.)</p>;
  if (state === "closed")
    return (
      <button type="button" ref={(el) => { if (el && back.current) { back.current = false; el.focus(); } }} onClick={() => setState("open")} className={`min-h-11 px-2 text-sm font-bold underline underline-offset-4 ${className}`}>
        Report
      </button>
    );
  return (
    <form
      data-still
      className="order-last w-full space-y-2 text-left"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation(); // close the form, not the sheet around it
        back.current = true;
        setState("closed");
      }}
      onSubmit={(e) => {
        e.preventDefault();
        const text = new FormData(e.currentTarget).get("what");
        write("reports", [...read<object[]>("reports", []), { subject, text, at: Date.now() }]);
        setState("sent");
      }}
    >
      <label className="block text-sm font-bold">
        What happened with {subject}?
        <textarea name="what" autoFocus required rows={3} className="mt-1 w-full rounded-xl border border-input bg-background p-3 text-base" />
      </label>
      <div className="flex gap-4">
        <button type="submit" className="min-h-11 text-sm font-bold text-primary underline underline-offset-4">Send report</button>
        <button type="button" onClick={() => { back.current = true; setState("closed"); }} className="min-h-11 text-sm underline underline-offset-4">Cancel</button>
      </div>
    </form>
  );
}
