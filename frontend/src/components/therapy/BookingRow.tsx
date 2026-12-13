"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { ReportButton } from "@/components/shared/ReportButton";
import { ghost, rupees, textLink } from "@/components/shared/ui";
import { type Booking, bookingLabel, canJoin, canStart, happenedAt, history, isLive, missed, modeLabel, whyShut } from "@/services/pro";
import { clock } from "@/services/sessions";

export const timeOf = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const dateOf = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const stamp = (iso: string) => `${dateOf(iso)}, ${timeOf(iso)}`;
export const money = (paise: number) => rupees(paise / 100);

/** "Today", "Tomorrow", otherwise the weekday and date. */
export function dayName(iso: string, now = new Date()) {
  const day = new Date(iso);
  const diff = Math.round((new Date(day.toDateString()).getTime() - new Date(now.toDateString()).getTime()) / 86_400_000);
  return diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : day.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" });
}

// Colour repeats what the words already say: mint can start, sun is waiting, the rest is settled.
const tone = (b: Booking, now: number) =>
  missed(b, now) ? "bg-muted text-foreground" : canStart(b) || b.status === "active" ? "bg-pop-mint text-pop-ink" : b.status === "accepted" || b.status === "paused" ? "bg-pop-sun text-pop-ink" : "bg-muted text-foreground";

function facts(b: Booking, now: number): [string, string][] {
  const rows: [string, string | false][] = [
    ["Reference", b.service_session_id.toUpperCase()],
    ["Asked on", stamp(b.requested_at)],
    ["Booked for", !!b.scheduled_at && stamp(b.scheduled_at)],
    ["Started", !!b.started_at && stamp(b.started_at)],
    ["Time used", b.status === "completed" && `${clock(b.duration_seconds)} of ${b.pricing_snapshot.block_minutes}:00`],
    ["Session price", money(b.pricing_snapshot.amount)],
    ["Paid by client", b.status === "completed" ? `${money(b.charged_amount_paise)} (test)` : b.status === "accepted" && (canStart(b) ? `${money(b.secured_amount_paise)} held (test)${missed(b, now) ? ". Refund rules aren’t final" : ""}` : "Not yet")],
  ];
  return rows.filter((r): r is [string, string] => !!r[1]);
}

/** Cancelling asks once, in place. Focus starts on the safe answer and comes back to where it was. */
function Cancel({ name, disabled, onCancel }: { name: string; disabled: boolean; onCancel: () => void }) {
  const [asking, setAsking] = useState(false);
  const kept = useRef(false);
  const keep = () => { kept.current = true; setAsking(false); };
  if (!asking) {
    return <button type="button" ref={(el) => { if (el && kept.current) { kept.current = false; el.focus(); } }} className={textLink} disabled={disabled} onClick={() => setAsking(true)}>Cancel this booking</button>;
  }
  return (
    <div className="w-full space-y-2 rounded-xl bg-muted p-3" onKeyDown={(e) => { if (e.key === "Escape") keep(); }}>
      <p className="text-sm">Cancel the booking with {name}? Refund rules aren’t final yet.</p>
      <button type="button" disabled={disabled} className="flex min-h-13 w-full items-center justify-center rounded-full bg-destructive px-6 font-bold text-white disabled:opacity-60" onClick={onCancel}>Cancel booking</button>
      <button type="button" autoFocus className={ghost} onClick={keep}>Keep it</button>
    </div>
  );
}

/** One booking: time, person and state at a glance; the rest opens underneath. */
export function BookingRow({ b, now, onCancel, connected = true, open = false }: { b: Booking; now: number; onCancel?: (b: Booking) => void; connected?: boolean; open?: boolean }) {
  const past = history([b], now).length > 0;
  const when = past ? happenedAt(b) : (b.scheduled_at ?? b.requested_at);
  const join = canJoin(b, now);
  const shut = whyShut(b, now);
  // An instant session has no booked time: it is happening now.
  const instant = !past && !b.scheduled_at;
  const name = b.client_name_snapshot;
  return (
    <li className="overflow-hidden rounded-2xl border border-border bg-card">
      <details className="group" open={open || undefined}>
        <summary className="ring-inside flex min-h-18 cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl px-4 py-3 hover:bg-muted [&::-webkit-details-marker]:hidden">
          <span className="w-[4.5rem] shrink-0 tabular-nums">
            <span className="display block text-[0.9375rem] leading-tight font-bold">{past ? dateOf(when) : instant ? "Now" : timeOf(when)}</span>
            {past && <span className="block text-sm text-muted-foreground">{timeOf(when)}</span>}
          </span>
          {/* At large text sizes the name moves under the time instead of being cut. */}
          <span className="min-w-0 flex-[1_1_8rem] [overflow-wrap:anywhere]">
            <span className="block font-bold">{name}</span>
            <span className="block text-sm text-muted-foreground">{modeLabel(b)}, {b.pricing_snapshot.block_minutes} min</span>
            <span className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${tone(b, now)}`}>{bookingLabel(b, now)}</span>
          </span>
          <ChevronDown aria-hidden className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" />
        </summary>
        <div className="space-y-2 border-t border-border px-4 py-3">
          <dl className="space-y-1.5 text-sm">
            {facts(b, now).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4"><dt className="text-muted-foreground">{k}</dt><dd className="min-w-0 text-right font-bold tabular-nums [overflow-wrap:anywhere]">{v}</dd></div>
            ))}
          </dl>
          {shut && canStart(b) && <p className="text-sm">{shut}.</p>}
          <div className="flex flex-wrap items-center gap-x-5">
            {onCancel && b.status === "accepted" && !past && <Cancel name={name} disabled={!connected} onCancel={() => onCancel(b)} />}
            <ReportButton subject={name} />
          </div>
        </div>
      </details>
      {join && (
        <Link href={`/therapy/pro/session/${b.service_session_id}`} className="ring-inside ring-light flex min-h-12 items-center justify-center border-t border-border bg-primary px-4 text-sm font-bold text-primary-foreground">
          {isLive(b) ? "Rejoin session" : "Open waiting room"}
          <span className="sr-only"> with {name}</span>
        </Link>
      )}
    </li>
  );
}
