"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { DockNote, type Note } from "@/components/shared/DockNote";
import { useDoor } from "@/components/shared/RoleGate";
import { cta, ghost } from "@/components/shared/ui";
import { useDesk } from "@/hooks/useDesk";
import { useNow } from "@/hooks/useNow";
import { useOnline } from "@/hooks/useOnline";
import { useTitleMark } from "@/hooks/useTitleMark";
import { blink } from "@/lib/eyes";
import { ACCEPT_SECONDS } from "@/services/companions";
import { acceptChat, available, blockedMembers, declineChat, type DeskChat, deskMode, getChat, incomingChat, isBusy, onDeskChange, putChat } from "@/services/desk";
import { clock } from "@/services/sessions";
import { getUser } from "@/services/user";

/** A chat request has sixty seconds, so it follows the companion to every screen, above the tabs. */
export function DeskDock() {
  return useDoor() === "companion" && getUser() ? <Dock /> : null;
}

function Request({ c, connected, onAnswer }: { c: DeskChat; connected: boolean; onAnswer: (yes: boolean) => void }) {
  const now = useNow(true);
  const left = Math.min(ACCEPT_SECONDS, Math.max(0, Math.ceil((Date.parse(c.requested_at) + ACCEPT_SECONDS * 1000 - now) / 1000)));
  // The card appears under a thumb that may already be on its way down: ignore that first instant.
  const tooSoon = () => Date.now() - Date.parse(c.requested_at) < 600;
  const half = "flex-[1_1_8.5rem] px-2";
  return (
    <section aria-labelledby="chat-request" className="enter pointer-events-auto max-h-[60dvh] space-y-2 overflow-y-auto rounded-3xl border-2 border-pop-ink bg-white p-4 text-pop-ink">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="chat-request" className="text-xl font-bold">New chat request</h2>
        <p className="shrink-0 font-bold tabular-nums">{clock(left)} left</p>
      </div>
      <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-pop-ink/20 [@media(max-height:640px)]:hidden">
        <div className="h-full origin-left bg-pop-ink transition-transform duration-1000 ease-linear motion-reduce:transition-none" style={{ transform: `scaleX(${left / ACCEPT_SECONDS})` }} />
      </div>
      <p className="font-bold [overflow-wrap:anywhere]">{c.member} wants to talk: {c.topic.toLowerCase()}.</p>
      {!connected && <p className="text-sm font-bold">You’re offline. Reconnect to answer.</p>}
      <div className="sticky bottom-0 -mx-4 flex flex-wrap gap-3 bg-white px-4 py-1">
        <button type="button" className={`${cta} ${half}`} disabled={!connected} onClick={() => { if (!tooSoon()) onAnswer(true); }}>Accept</button>
        <button type="button" className={`${ghost} ${half} border-pop-ink`} disabled={!connected} onClick={() => { if (!tooSoon()) onAnswer(false); }}>Decline</button>
      </div>
    </section>
  );
}

function Dock() {
  const path = usePathname();
  const connected = useOnline();
  const list = useDesk();
  const demo = deskMode() === "demo";
  // Demo: going available lines up one request, so the flow can be rehearsed.
  const [armed, setArmed] = useState(false);
  const was = useRef(available());
  const [note, setNote] = useState<Note | null>(null);
  // Focus follows an answer, never a message that arrives on its own while someone is typing.
  const [takeFocus, setTakeFocus] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const request = demo ? list.find((c) => c.status === "requested") : undefined;
  useTitleMark(!!request);

  useEffect(() => onDeskChange(() => {
    const on = available();
    if (on === was.current) return;
    was.current = on;
    setArmed(on);
  }), []);

  useEffect(() => {
    if (!demo || !armed || !connected || isBusy(list)) return;
    const t = setTimeout(() => {
      setArmed(false);
      const next = incomingChat(Date.now());
      if (blockedMembers().includes(next.member)) return;
      setNote(null);
      putChat(next);
    }, 4000);
    return () => clearTimeout(t);
  }, [demo, armed, connected, list]);

  useEffect(() => {
    if (!request) return;
    const t = setTimeout(() => {
      const fresh = getChat(request.id);
      if (fresh?.status !== "expired") return;
      setTakeFocus(!!card.current?.contains(document.activeElement));
      setNote({ text: `You missed a request from ${fresh.member}.`, href: "/companion/chats", label: "See it" });
      putChat(fresh);
    }, Math.max(0, Date.parse(request.requested_at) + ACCEPT_SECONDS * 1000 - Date.now()) + 50);
    return () => clearTimeout(t);
  }, [request]);

  function answer(yes: boolean) {
    const fresh = request && getChat(request.id);
    setTakeFocus(true);
    if (!fresh || fresh.status !== "requested") {
      setNote({ text: "That request has already closed." });
      if (fresh) putChat(fresh);
      return;
    }
    setNote(!yes ? { text: `Declined the request from ${fresh.member}.` }
      : { text: `Your chat with ${fresh.member} is open.`, ...(path === "/companion" ? {} : { href: "/companion", label: "Go to it" }) });
    putChat(yes ? acceptChat(fresh, Date.now()) : declineChat(fresh));
    if (yes) blink();
  }

  if (!demo) return null;
  return (
    <>
      {/* Said once when something lands; the ticking clock stays out of the announcement. */}
      <p role="status" className="sr-only">{request ? `New chat request. You have ${ACCEPT_SECONDS} seconds to answer.` : (note?.text ?? "")}</p>
      {(request || note) && (
        <div ref={card} className="mx-auto w-full max-w-xl px-3 pb-2 lg:mr-6 lg:max-w-md lg:pb-6">
          {request
            ? <Request key={request.id} c={request} connected={connected} onAnswer={answer} />
            : <DockNote key={note!.text} note={note!} takeFocus={takeFocus} onClose={() => setNote(null)} />}
        </div>
      )}
    </>
  );
}
