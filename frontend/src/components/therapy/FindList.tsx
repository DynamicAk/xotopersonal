"use client";

import { ChevronDown, Search, WifiOff } from "lucide-react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FILTER_TABS, FilterSheet, type FilterTab } from "@/components/therapy/FilterSheet";
import { LiveProfessionalProfile } from "@/components/therapy/LiveProfessionalProfile";
import { ProfessionalRow } from "@/components/therapy/ProfessionalRow";
import { Button } from "@/components/ui/button";
import { useChatProfessionals } from "@/hooks/useChatProfessionals";
import { useMinWidth } from "@/hooks/useMinWidth";
import { useOnline } from "@/hooks/useOnline";
import { demoAuth } from "@/services/firebase";
import { filterProfessionals, listDirectoryProfessionals, listProfessionals, NO_FILTERS, type DirectoryProfessional } from "@/services/professionals";
import type { Professional } from "@/services/types";
import "@/app/rise.css";

const pill =
  "flex min-h-11 shrink-0 items-center gap-1 rounded-full border border-border bg-background px-4 text-sm font-semibold whitespace-nowrap aria-pressed:border-pop-ink aria-pressed:bg-pop-sun aria-pressed:text-primary data-active:border-primary data-active:bg-muted data-active:text-primary";
const grid = "grid grid-cols-1 gap-1.5 lg:grid-cols-2 lg:gap-4";

export function FindList() {
  const online = useOnline();
  const [list, setList] = useState<(Professional | DirectoryProfessional)[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { people } = useChatProfessionals(attempt, !demoAuth);
  // shortcut: filters reset when you leave the page; move them into the URL when profiles link back here.
  const [filters, setFilters] = useState(NO_FILTERS);
  const [sheet, setSheet] = useState<FilterTab>();
  const [opened, setOpened] = useState(0); // a fresh sheet each time, even if the last is still sliding out

  useEffect(() => {
    // ?fail=1 rehearses the error state on the first load only.
    const fail = attempt === 0 && new URLSearchParams(window.location.search).has("fail");
    let active = true;
    (demoAuth ? listProfessionals({ fail }) : listDirectoryProfessionals()).then((loaded) => {
      if (!active) return;
      // Links from the landing page arrive with ?concern=.
      const concern = new URLSearchParams(window.location.search).get("concern");
      if (concern) setFilters((f) => ({ ...f, concerns: [concern] }));
      setList(loaded);
    }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt]);

  const shown = list && filterProfessionals(list, filters);
  const presenceById = new Map(people.map((person) => [person.id, person.presence_status]));

  // Wide screens show the chosen profile beside the list (?p=). The first person is chosen until someone else is, so the pane is never empty.
  const router = useRouter();
  const params = useSearchParams();
  const split = useMinWidth("(min-width: 1280px)") && !demoAuth;
  const pane = useRef<HTMLElement>(null);
  const picked = split ? shown?.find((p) => p.id === params.get("p")) ?? shown?.[0] : undefined;
  function pick(event: React.MouseEvent) {
    const link = split ? (event.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="/therapy/p/"]') : null;
    if (!link) return;
    event.preventDefault();
    const next = new URLSearchParams(window.location.search);
    next.set("p", decodeURIComponent(link.getAttribute("href")!.split("/").pop()!));
    router.replace(`/people?${next}`, { scroll: false });
    queueMicrotask(() => pane.current?.focus({ preventScroll: true }));
  }

  return (
    <>
      <div data-room className="bg-pop-sky px-4 py-3 lg:px-10 lg:py-10">
        <div className="mx-auto max-w-5xl xl:max-w-[75rem]">
          <h1 className="sr-only text-3xl font-semibold lg:not-sr-only lg:text-5xl">Find a professional</h1>
          <label className="relative block lg:mt-3 lg:max-w-md">
            <span className="sr-only">Search by name or language</span>
            <Search aria-hidden className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              enterKeyHint="search"
              value={filters.query}
              onChange={(e) => setFilters({ ...filters, query: e.target.value })}
              placeholder="Search name or language"
              className="h-11 w-full rounded-xl border border-input bg-background pr-3 pl-10 text-base placeholder:text-muted-foreground"
            />
          </label>
        </div>
      </div>

      <div className="sticky top-0 z-10 border-b border-border bg-background px-4 py-1.5 lg:px-10">
        <div className="mx-auto flex max-w-5xl gap-2 overflow-x-auto xl:max-w-[75rem] p-0.5 [scrollbar-width:none]">
          {demoAuth && <button type="button" aria-pressed={filters.availableNow} className={pill} onClick={() => setFilters({ ...filters, availableNow: !filters.availableNow })}>
            Available now
          </button>}
          {FILTER_TABS.map((t) => (
            <button key={t.key} type="button" aria-haspopup="dialog" data-active={filters[t.key].length > 0 || undefined} className={pill} onClick={() => { setSheet(t.key); setOpened((n) => n + 1); }}>
              {t.label}
              {filters[t.key].length > 0 && ` (${filters[t.key].length})`}
              <ChevronDown aria-hidden className="size-4" />
            </button>
          ))}
        </div>
      </div>

      <div className="mx-auto w-full max-w-5xl flex-1 px-4 pt-1.5 pb-[max(1.5rem,env(safe-area-inset-bottom))] lg:max-w-[69rem] lg:px-10 lg:pt-4 xl:max-w-7xl">
        {!online && (
          <p role="status" className="mb-2 flex items-center gap-2 rounded-xl bg-muted px-4 py-3 text-sm font-bold">
            <WifiOff aria-hidden className="size-4 shrink-0" />
            You’re offline. Availability may be out of date.
          </p>
        )}

        {failed ? (
          <div role="alert" className="py-10 text-center">
            <h2 className="text-lg font-semibold">We couldn’t load the list</h2>
            <p className="mt-1 text-muted-foreground">Check your connection and try again.</p>
            <Button className="mt-4 h-12 rounded-full px-8 font-bold" onClick={() => { setFailed(false); setAttempt(attempt + 1); }}>
              Try again
            </Button>
          </div>
        ) : !shown ? (
          <div role="status" className={grid}>
            <span className="sr-only">Loading people</span>
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} aria-hidden className="h-[7.5rem] rounded-xl bg-muted motion-safe:animate-pulse" />
            ))}
          </div>
        ) : (
          <>
            <p role="status" className="mb-1.5 text-[13px] text-muted-foreground">
              <span className="font-bold text-foreground">{shown.length} {shown.length === 1 ? "person" : "people"}</span>{demoAuth && " · Available now first"}
            </p>
            {shown.length === 0 ? (
              <div className="py-10 text-center">
                <h2 className="text-lg font-semibold">{list?.length ? "No one matches all of that" : "No professionals are listed yet"}</h2>
                {!!list?.length && <><p className="mt-1 text-muted-foreground">Remove a filter, or see everyone.</p>
                <Button className="mt-4 h-12 rounded-full px-8 font-bold" onClick={() => setFilters(NO_FILTERS)}>
                  Clear filters
                </Button></>}
              </div>
            ) : (
              <div className={picked ? "xl:grid xl:grid-cols-[minmax(22rem,1fr)_2fr] xl:items-start xl:gap-8" : undefined}>
              <ul onClickCapture={pick} className={`relative ${grid} ${picked ? "xl:grid-cols-1" : ""}`}>
                <AnimatePresence mode="popLayout" initial={false}>
                  {shown.map((p) => (
                    <m.li key={p.id} aria-current={picked?.id === p.id ? "true" : undefined} className="xl:aria-[current=true]:[&_article]:border-pop-ink xl:aria-[current=true]:[&_article]:bg-pop-sky/20" layout="position" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.15 } }}>
                      <ProfessionalRow p={p} presence={demoAuth ? undefined : presenceById.get(p.id) ?? "unknown"} />
                    </m.li>
                  ))}
                </AnimatePresence>
              </ul>
              {picked && (
                <section ref={pane} tabIndex={-1} aria-label="Profile" className="outline-none xl:sticky xl:top-16 xl:max-h-[calc(100dvh-5rem)] xl:overflow-y-auto xl:rounded-3xl xl:border xl:border-border xl:p-6">
                  <div key={picked.id} className="fade-quick"><LiveProfessionalProfile key={picked.id} id={picked.id} embedded /></div>
                </section>
              )}
              </div>
            )}
          </>
        )}
      </div>

      {sheet && <FilterSheet key={opened} tab={sheet} filters={filters} onApply={setFilters} onClose={() => setSheet(undefined)} />}
    </>
  );
}
