"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { DockNote, type Note } from "@/components/shared/DockNote";
import { useDoor } from "@/components/shared/RoleGate";
import { cta, ghost } from "@/components/shared/ui";
import { money, timeOf } from "@/components/therapy/BookingRow";
import { LiveChatRequestDock } from "@/components/therapy/LiveChatRequestDock";
import { LiveRequestDock } from "@/components/therapy/LiveRequestDock";
import { useBookings } from "@/hooks/useBookings";
import { useNow } from "@/hooks/useNow";
import { useOnline } from "@/hooks/useOnline";
import { useTitleMark } from "@/hooks/useTitleMark";
import { blink } from "@/lib/eyes";
import {
  accept, type Booking, canStart, clashing, fund, getBooking, incoming, isBusy, isLive, modeLabel,
  onProChange, putBooking, reject, REQUEST_SECONDS, savedAvailability,
} from "@/services/pro";
import { clock } from "@/services/sessions";
import { demoAuth } from "@/services/firebase";
import { getUser } from "@/services/user";

/**
 * An instant request has sixty seconds, so it follows the professional to every screen, above the tabs.
 * It lives in the app shell, outside the page that is rebuilt on each move, so its clocks keep running.
 */
export function RequestDock() {
  const door = useDoor();
  const user = getUser();
  if ((door !== "therapist" && door !== "companion") || !user) return null;
  if (demoAuth) return <Dock />;
  return user.uid ? <><LiveRequestDock key={user.uid} uid={user.uid} /><LiveChatRequestDock key={`${user.uid}:chat`} /></> : null;
}

/** An instant request: what it is, how long is left, and two answers. Sun yellow means it is waiting on you. */
function Request({ b, list, connected, onAnswer }: { b: Booking; list: Booking[]; connected: boolean; onAnswer: (yes: boolean) => void }) {
  const now = useNow(true);
  const clash = clashing(b, list, now);
  const [sure, setSure] = useState(false);
  const left = Math.min(REQUEST_SECONDS, Math.max(0, Math.ceil((Date.parse(b.request_expires_at!) - now) / 1000)));
  // The card appears under a thumb that may already be on its way down: ignore that first instant.
  const tooSoon = () => Date.now() - Date.parse(b.requested_at) < 600;
  // A fixed basis, so a changing label never moves the other button under a thumb; they stack when there is no room.
  const main = `${cta} flex-[1_1_8.5rem] px-2`;
  const quiet = `${ghost} flex-[1_1_8.5rem] border-pop-ink bg-white px-2`;
  return (
    <section aria-labelledby="request" className="enter pointer-events-auto max-h-[60dvh] space-y-2 overflow-y-auto rounded-3xl border-2 border-pop-ink bg-pop-sun p-4 text-pop-ink" onKeyDown={(e) => { if (e.key === "Escape") setSure(false); }}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="request" className="text-xl font-bold">New {modeLabel(b).toLowerCase()} request</h2>
        <p className="shrink-0 font-bold tabular-nums">{clock(left)} left</p>
      </div>
      <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-pop-ink/20 [@media(max-height:640px)]:hidden">
        <div className="h-full origin-left bg-pop-ink transition-transform duration-1000 ease-linear motion-reduce:transition-none" style={{ transform: `scaleX(${left / REQUEST_SECONDS})` }} />
      </div>
      <p className="font-bold [overflow-wrap:anywhere]">{b.client_name_snapshot}: {b.pricing_snapshot.block_minutes} minutes now, {money(b.pricing_snapshot.amount)}.</p>
      {clash && <p className="rounded-xl bg-white px-3 py-2 text-sm font-bold [overflow-wrap:anywhere]">It would run into your {timeOf(clash.scheduled_at!)} session with {clash.client_name_snapshot}.</p>}
      <p className="text-sm [@media(max-height:640px)]:hidden">They pay after you accept.</p>
      {!connected && <p className="text-sm font-bold">You’re offline. Reconnect to answer.</p>}
      <p role="status" className="sr-only">{sure ? "Press again to confirm declining." : ""}</p>
      {/* Pinned to the foot of the card, so the answers stay reachable when large text makes it scroll. */}
      <div className="sticky bottom-0 -mx-4 flex flex-wrap gap-3 bg-pop-sun px-4 py-1">
        {/* With a clash, declining is the safe answer, so it takes the solid button. */}
        <button type="button" className={clash ? quiet : main} disabled={!connected} onClick={() => { if (!tooSoon()) onAnswer(true); }}>{clash ? "Accept anyway" : "Accept"}</button>
        <button type="button" className={clash ? main : quiet} disabled={!connected} onClick={() => { if (tooSoon()) return; if (sure) onAnswer(false); else setSure(true); }}>{sure ? "Confirm decline" : "Decline"}</button>
      </div>
    </section>
  );
}

function Dock() {
  const path = usePathname();
  const connected = useOnline();
  const list = useBookings();
  // Demo: going online lines up one request, so the flow can be rehearsed.
  const [armed, setArmed] = useState(false);
  const was = useRef(savedAvailability());
  const [note, setNote] = useState<Note | null>(null);
  // Focus follows an answer, never a message that arrives on its own while someone is typing.
  const [takeFocus, setTakeFocus] = useState(false);
  const card = useRef<HTMLDivElement>(null);

  const request = list.find((b) => b.status === "requested");
  const unpaid = list.find((b) => b.service_session_id.startsWith("live-") && b.status === "accepted" && !canStart(b));
  // Notes wait while a call is running; in the waiting room they still show.
  const talking = path.startsWith("/therapy/pro/session/") && list.some(isLive);
  useTitleMark(!!request);

  useEffect(() => onProChange(() => {
    const on = savedAvailability();
    if (on === was.current) return;
    was.current = on;
    setArmed(on);
  }), []);

  useEffect(() => {
    if (!armed || !connected || request || isBusy(list)) return;
    const t = setTimeout(() => { setArmed(false); setNote(null); putBooking(incoming(Date.now())); }, 4000);
    return () => clearTimeout(t);
  }, [armed, connected, request, list]);

  useEffect(() => {
    if (!request) return;
    const t = setTimeout(() => {
      const fresh = getBooking(request.service_session_id);
      if (fresh?.status !== "expired") return;
      setTakeFocus(!!card.current?.contains(document.activeElement));
      setNote({ text: `You missed a request from ${fresh.client_name_snapshot} at ${timeOf(fresh.requested_at)}.`, href: `/therapy/pro/sessions?view=history&open=${fresh.service_session_id}`, label: "See it" });
      putBooking(fresh);
    }, Math.max(0, Date.parse(request.request_expires_at!) - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [request]);

  // Demo: the client pays a little after being accepted.
  useEffect(() => {
    if (!unpaid) return;
    const t = setTimeout(() => {
      const fresh = getBooking(unpaid.service_session_id);
      if (fresh?.status !== "accepted") return;
      setTakeFocus(!!card.current?.contains(document.activeElement));
      setNote({ text: `${fresh.client_name_snapshot} has paid.`, href: `/therapy/pro/session/${fresh.service_session_id}`, label: "Open waiting room" });
      putBooking(fund(fresh));
    }, 6000);
    return () => clearTimeout(t);
  }, [unpaid]);

  function answer(yes: boolean) {
    const fresh = request && getBooking(request.service_session_id);
    setTakeFocus(true);
    if (!fresh || fresh.status !== "requested") {
      setNote({ text: "That request has already closed." });
      if (fresh) putBooking(fresh);
      return;
    }
    const name = fresh.client_name_snapshot;
    setNote({ text: yes ? `Accepted. Waiting for ${name} to pay.` : `Declined the request from ${name}.` });
    putBooking(yes ? accept(fresh, Date.now()) : reject(fresh));
    if (yes) blink();
  }

  const shown = request || (note && !talking);
  return (
    <>
      {/* Said once when something lands; the ticking clock stays out of the announcement. */}
      <p role="status" className="sr-only">{request ? `New ${modeLabel(request).toLowerCase()} request. You have ${REQUEST_SECONDS} seconds to answer.` : (note?.text ?? "")}</p>
      {shown && (
        <div ref={card} className="mx-auto w-full max-w-xl px-3 pb-2 lg:mr-6 lg:max-w-md lg:pb-6">
          {request ? (
            <Request key={request.service_session_id} b={request} list={list} connected={connected} onAnswer={answer} />
          ) : (
            <DockNote key={note!.text} note={note!} takeFocus={takeFocus} onClose={() => setNote(null)} />
          )}
        </div>
      )}
    </>
  );
}
