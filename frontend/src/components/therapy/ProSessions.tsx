"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Chip } from "@/components/onboarding/ui";
import { Empty, Loading, Offline, page, Said, textLink } from "@/components/shared/ui";
import { BookingRow, dayName, money } from "@/components/therapy/BookingRow";
import { LiveSessionList } from "@/components/therapy/LiveSessionList";
import { useBookings } from "@/hooks/useBookings";
import { useClient } from "@/hooks/useClient";
import { useNow } from "@/hooks/useNow";
import { useOnline } from "@/hooks/useOnline";
import { demoAuth } from "@/services/firebase";
import { type Booking, cancelBooking, getBooking, happenedAt, history, putBooking, totals, upcoming } from "@/services/pro";
import { getUser } from "@/services/user";

export function ProSessions() {
  if (!useClient()) return <Loading />;
  if (demoAuth) return <Sessions />;
  return <div className={`${page} lg:max-w-5xl lg:py-8`}><h1 className="text-2xl font-semibold">Sessions</h1><LiveSessionList key={getUser()?.uid} professional /></div>;
}

type View = "upcoming" | "history";
const FILTERS = [
  { id: "all", label: "All", keep: () => true },
  { id: "completed", label: "Completed", keep: (b: Booking) => b.status === "completed" },
  { id: "other", label: "Didn’t happen", keep: (b: Booking) => b.status !== "completed" },
] as const;

const monthOf = (b: Booking) => new Date(happenedAt(b)).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

function Sessions() {
  const connected = useOnline();
  // The address holds the view, so "See past sessions" and the end of a call land on history.
  const query = useSearchParams();
  const view: View = query.get("view") === "history" ? "history" : "upcoming";
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const list = useBookings();
  const now = useNow(true);
  const [said, setSaid] = useState(() => {
    const ended = query.get("ended") && list.find((b) => b.service_session_id === query.get("open"));
    return ended ? `Your session with ${ended.client_name_snapshot} has ended.` : "";
  });
  // Said once: a reload of this address must not announce it again.
  useEffect(() => {
    if (query.get("ended")) window.history.replaceState(null, "", `?view=history&open=${query.get("open")}`);
  }, [query]);

  const next = upcoming(list, now);
  const past = history(list, now);
  const shown = past.filter(FILTERS.find((f) => f.id === filter)!.keep);
  const sum = totals(past);
  const group = view === "upcoming" ? (b: Booking) => dayName(b.scheduled_at ?? b.requested_at) : monthOf;
  const rows = view === "upcoming" ? next : shown;
  const groups = [...new Set(rows.map(group))];

  // Next keeps useSearchParams in step with replaceState.
  function show(v: View) {
    window.history.replaceState(null, "", v === "history" ? "?view=history" : window.location.pathname);
  }

  function cancel(b: Booking) {
    const fresh = getBooking(b.service_session_id);
    if (fresh?.status !== "accepted") return;
    putBooking(cancelBooking(fresh, Date.now()));
    setSaid(`Cancelled the booking with ${fresh.client_name_snapshot}.`);
  }

  return (
    // Same left edge as the other workspace pages; the list itself stays narrow enough to scan.
    <div className={`${page} lg:max-w-5xl lg:py-8 lg:*:max-w-3xl`}>
      <h1 className="text-2xl font-semibold">Sessions</h1>
      <Offline online={connected} />
      {said && <Said key={said}>{said}</Said>}

      <div role="group" aria-label="Which sessions" className="flex rounded-full bg-muted p-1">
        {([["upcoming", `Upcoming (${next.length})`], ["history", `History (${past.length})`]] as const).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={view === id} onClick={() => show(id)} className="min-h-11 flex-1 rounded-full text-sm font-bold aria-pressed:bg-primary aria-pressed:text-primary-foreground">{label}</button>
        ))}
      </div>

      {view === "history" && past.length > 0 && (
        <>
          <h2 className="sr-only">Totals for all past sessions</h2>
          <dl className="grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-3 rounded-2xl bg-muted p-4 text-sm [overflow-wrap:anywhere]">
            {([["Completed in all", String(sum.sessions)], ["Time", `${Math.round(sum.seconds / 60)} min`], ["Paid by clients (test)", money(sum.paidPaise)]] as const).map(([k, v]) => (
              <div key={k} className="flex flex-col-reverse justify-end"><dt className="text-muted-foreground">{k}</dt><dd className="font-bold tabular-nums">{v}</dd></div>
            ))}
          </dl>
          <fieldset className="flex flex-wrap gap-2">
            <legend className="sr-only">Show</legend>
            {FILTERS.map((f) => <Chip key={f.id} type="radio" name="history-filter" checked={filter === f.id} onChange={() => setFilter(f.id)}>{f.label}</Chip>)}
          </fieldset>
        </>
      )}

      {rows.length === 0 && (
        <Empty title={view === "upcoming" ? "Nothing booked" : past.length === 0 ? "No past sessions yet" : "None like that"}>
          {view === "upcoming" ? <Link className={textLink} href="/therapy/pro">Go online on Today to receive requests</Link>
            : past.length === 0 ? <p className="text-sm text-muted-foreground">Finished, cancelled and missed sessions will be listed here.</p>
            : <button type="button" className={textLink} onClick={() => setFilter("all")}>Show all past sessions</button>}
        </Empty>
      )}
      {groups.map((name) => (
        <section key={name} className="space-y-2">
          <h2 className="text-sm font-bold text-muted-foreground">{name}</h2>
          <ul className="space-y-2">
            {rows.filter((b) => group(b) === name).map((b) => <BookingRow key={b.service_session_id} b={b} now={now} connected={connected} onCancel={cancel} open={query.get("open") === b.service_session_id} />)}
          </ul>
        </section>
      ))}
      <p className="text-sm text-muted-foreground">This is a proof of concept and an initial MVP: these bookings and clients are made up and kept in this browser.</p>
    </div>
  );
}
