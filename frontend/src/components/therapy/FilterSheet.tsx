"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { CONCERNS } from "@/content/concerns";
import type { Filters } from "@/services/professionals";

export const FILTER_TABS = [
  { key: "concerns", label: "What’s going on", options: CONCERNS },
  { key: "languages", label: "Language", options: ["English", "Hindi", "Marathi", "Tamil", "Malayalam", "Urdu"].map((l) => ({ id: l, label: l })) },
  { key: "modes", label: "Voice or video", options: [{ id: "voice", label: "Voice" }, { id: "video", label: "Video" }] },
] as const;

export type FilterTab = (typeof FILTER_TABS)[number]["key"];

interface Props {
  tab: FilterTab;
  filters: Filters;
  onApply: (filters: Filters) => void;
  onClose: () => void;
}

// A native modal dialog gives the focus trap, Escape and backdrop. shortcut: no swipe-to-close; add it if testers reach for it.
export function FilterSheet({ tab: initialTab, filters, onApply, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<FilterTab>(initialTab);
  const [draft, setDraft] = useState(filters);
  const active = FILTER_TABS.find((t) => t.key === tab)!;
  const chosen: string[] = draft[tab];
  const closing = useRef<number>(undefined);
  // Reopened mid-close: the old sheet's timer must not close the new one.
  useEffect(() => () => window.clearTimeout(closing.current), []);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const toggle = (id: string) =>
    setDraft({ ...draft, [tab]: chosen.includes(id) ? chosen.filter((c) => c !== id) : [...chosen, id] });

  return (
    <dialog
      ref={ref}
      // Wait for the slide-down before unmounting.
      onClose={() => { closing.current = window.setTimeout(onClose, 250); }}
      onClick={(e) => e.target === ref.current && ref.current.close()}
      aria-labelledby="filter-title"
      className="sheet mx-auto mt-auto mb-0 h-[min(36rem,85dvh)] max-h-none w-full max-w-none overflow-hidden rounded-t-3xl bg-background p-0 text-foreground backdrop:bg-black/50 flex-col open:flex lg:my-auto lg:max-w-xl lg:rounded-3xl"
    >
      <div className="flex items-center justify-between border-b border-border py-2 pr-3 pl-6">
        <h2 id="filter-title" className="text-xl font-semibold">Filters</h2>
        <button type="button" onClick={() => ref.current?.close()} aria-label="Close filters" className="flex size-11 items-center justify-center rounded-full hover:bg-muted">
          <X aria-hidden className="size-5" />
        </button>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="w-36 shrink-0 border-r border-border">
          {FILTER_TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              aria-pressed={t.key === tab}
              onClick={() => setTab(t.key)}
              className="flex min-h-14 w-full items-center px-4 py-2 text-left text-sm font-semibold aria-pressed:bg-muted aria-pressed:font-bold aria-pressed:text-primary"
            >
              {t.label}
              {draft[t.key].length > 0 && ` (${draft[t.key].length})`}
            </button>
          ))}
        </div>
        <fieldset className="min-w-0 flex-1 overflow-y-auto overscroll-contain px-4 py-2">
          <legend className="sr-only">{active.label}</legend>
          {tab === "concerns" && (
            <button
              type="button"
              aria-pressed={chosen.length === 0}
              onClick={() => setDraft({ ...draft, concerns: [] })}
              className="mb-1 min-h-14 w-full rounded-xl border border-border px-3 py-2 text-left text-sm aria-pressed:border-primary aria-pressed:bg-muted"
            >
              <span className="block font-bold">I’m not sure</span>
              <span className="block text-muted-foreground">Show me everyone. You can talk it through.</span>
            </button>
          )}
          {active.options.map((o) => (
            <label key={o.id} className="flex min-h-12 cursor-pointer items-center gap-3 text-[15px]">
              <input type="checkbox" className="size-5 shrink-0" checked={chosen.includes(o.id)} onChange={() => toggle(o.id)} />
              {o.label}
            </label>
          ))}
        </fieldset>
      </div>

      <div className="flex gap-3 border-t border-border p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Button type="button" variant="outline" className="h-12 flex-1 rounded-full text-sm font-bold" onClick={() => setDraft({ ...draft, concerns: [], languages: [], modes: [] })}>
          Clear all
        </Button>
        <Button type="button" className="h-12 flex-1 rounded-full text-sm font-bold hover:bg-primary/90" onClick={() => { onApply(draft); ref.current?.close(); }}>
          Apply filters
        </Button>
      </div>
    </dialog>
  );
}
