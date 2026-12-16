"use client";

import { CalendarClock } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { card, cta, ghost, textLink } from "@/components/shared/ui";
import { LiveSessionList } from "@/components/therapy/LiveSessionList";
import { cn } from "@/lib/utils";
import { backend } from "@/services/backend";
import "@/app/rise.css";

const STEPS = [
  ["Ask", "Pick a professional and request a voice or video call."],
  ["They accept", "You can join once they say yes."],
  ["Talk", "Open the call from this page."],
] as const;

/** One look at the list decides between the empty welcome and the list, so the list's own poll is the only one running. */
function useHasSessions() {
  const [has, setHas] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    // A failed look falls through to the list, which says what went wrong.
    backend.listSessions().then((r) => live && setHas(r.items.length > 0), () => live && setHas(true));
    return () => { live = false; };
  }, []);
  return has;
}

function Empty() {
  return (
    <div className="space-y-5 rounded-3xl bg-pop-sky/30 p-6 lg:p-10">
      <span aria-hidden className="grid size-14 place-items-center rounded-full bg-pop-ink text-white"><CalendarClock className="size-6" /></span>
      <div className="space-y-2">
        <h2 className="text-2xl font-semibold lg:text-3xl">No sessions yet</h2>
        <p className="max-w-md lg:text-lg">When you ask a professional for a voice or video call, it shows up here, from the request to the call.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link className={cn(cta, "w-auto lg:px-8")} href="/people">Find a professional</Link>
        <Link className={cn(ghost, "w-auto bg-white lg:px-8")} href="/friends">Chat with a friend</Link>
      </div>
    </div>
  );
}

/** A member's sessions: the list when there is one, a welcome when there is not, and how a session works beside either. */
export function MemberSessions({ uid }: { uid?: string }) {
  const has = useHasSessions();
  return (
    <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 lg:px-10 lg:py-10">
      <header className="rise">
        <h1 className="text-3xl font-semibold lg:text-5xl">Sessions</h1>
        <p className="mt-1 text-muted-foreground lg:text-lg">Your voice and video sessions with professionals.</p>
      </header>
      <div className="mt-6 space-y-8 lg:mt-10 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-10 lg:space-y-0">
        <div className="rise" style={{ "--i": 1 } as React.CSSProperties}>
          {has === null ? (
            <div role="status" className="space-y-3">
              <span className="sr-only">Loading your sessions</span>
              {[0, 1, 2].map((i) => <div key={i} aria-hidden className="h-20 rounded-2xl bg-muted motion-safe:animate-pulse" />)}
            </div>
          ) : has ? <LiveSessionList key={uid} /> : <Empty />}
        </div>
        <aside className="rise" style={{ "--i": 2 } as React.CSSProperties}>
          <section aria-labelledby="how" className={`${card} space-y-4 lg:p-6`}>
            <h2 id="how" className="text-lg font-semibold">How a session works</h2>
            <ol className="space-y-3">
              {STEPS.map(([title, line], i) => (
                <li key={title} className="flex gap-3">
                  <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-pop-sky text-sm font-bold text-pop-ink">{i + 1}</span>
                  <p className="text-sm"><span className="font-bold">{title}.</span> {line}</p>
                </li>
              ))}
            </ol>
            <Link className={textLink} href="/people">Find a professional</Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
