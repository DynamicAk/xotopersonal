"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Avatar, card, cta, ghost, Loading, Offline, page, rupees, textLink } from "@/components/shared/ui";
import { SlideCommit } from "@/components/ui/slide-commit";
import { POLICY } from "@/content/policy";
import { useClient } from "@/hooks/useClient";
import { useNow } from "@/hooks/useNow";
import { useOnline } from "@/hooks/useOnline";
import { blink } from "@/lib/eyes";
import { clock, getSession, listSessions, saveSession, transition, type Session } from "@/services/sessions";
import type { Mode, Professional, SessionState } from "@/services/types";
import { getUser } from "@/services/user";

const ACCEPT_WINDOW = 60;
const SLOTS = ["Today, 6:30 pm", "Today, 8:00 pm", "Tomorrow, 10:00 am"];
const OPEN: SessionState[] = ["requested", "accepted", "payment_pending", "paid", "failed"];
const choice = "flex min-h-12 flex-1 cursor-pointer items-center justify-center rounded-xl border border-input px-3 text-sm font-bold capitalize has-checked:border-pop-ink has-checked:bg-pop-sun has-checked:text-primary has-focus-visible:outline-2";

export function RequestFlow(props: { pro: Professional }) {
  return useClient() ? <Flow {...props} /> : <Loading />;
}

function Flow({ pro }: { pro: Professional }) {
  const online = useOnline();
  const [session, setSession] = useState<Session | undefined>(() => listSessions().find((s) => s.proId === pro.id && OPEN.includes(s.state)));
  const [mode, setMode] = useState<Mode>(pro.modes[0]);
  const [slot, setSlot] = useState(SLOTS[0]);
  const [paying, setPaying] = useState(false);
  const now = useNow(session?.state === "requested");
  const left = session ? Math.max(0, ACCEPT_WINDOW - Math.floor((now - session.createdAt) / 1000)) : ACCEPT_WINDOW;
  const state = session?.state;
  const sid = session?.id;

  const move = (to: SessionState) => {
    const current = sid && getSession(sid);
    if (!current) return;
    setSession(saveSession(transition(current, to)));
    if (to === "paid") blink();
  };

  // Mock of the professional answering. ?decline=1 rehearses a refusal, ?expire=1 no answer at all.
  useEffect(() => {
    if (state !== "requested" || !sid) return;
    const query = new URLSearchParams(window.location.search);
    const answer = (to: SessionState) => {
      const current = getSession(sid);
      if (current?.state === "requested") setSession(saveSession(transition(current, to)));
    };
    const timers = [setTimeout(() => answer("expired"), ACCEPT_WINDOW * 1000)];
    if (!query.has("expire")) timers.push(setTimeout(() => answer(query.has("decline") ? "declined" : "accepted"), 6000));
    return () => timers.forEach(clearTimeout);
  }, [state, sid]);

  function request() {
    const at = Date.now();
    setSession(saveSession({ id: `s${at}`, proId: pro.id, proName: pro.name, mode, priceInr: pro.priceInr, blockMinutes: pro.blockMinutes, state: "requested", createdAt: at, slot: pro.availableNow ? undefined : slot }));
    blink();
  }

  function pay(ok: boolean) {
    setPaying(true);
    setTimeout(() => {
      setPaying(false);
      move(ok ? "paid" : "failed");
    }, 900);
  }

  const signedIn = !!getUser();

  return (
    <div className={page}>
      <div className={`${card} flex items-center gap-3`}>
        <Avatar id={pro.id} morph />
        <div className="min-w-0">
          <p className="font-bold">{pro.name}</p>
          <p className="text-sm text-muted-foreground">{pro.registration} · {rupees(pro.priceInr)} for {pro.blockMinutes} min</p>
        </div>
      </div>
      <Offline online={online} />

      {!session && (
        <>
          <h1 className="text-2xl font-semibold">{pro.availableNow ? "Request a session" : "Pick a time"}</h1>
          {!pro.availableNow && (
            <fieldset className="flex flex-wrap gap-2">
              <legend className="sr-only">Free times</legend>
              {SLOTS.map((s) => (
                <label key={s} className={choice}><input type="radio" name="slot" className="sr-only" checked={slot === s} onChange={() => setSlot(s)} />{s}</label>
              ))}
            </fieldset>
          )}
          <fieldset className="flex gap-2">
            <legend className="mb-1 text-sm font-bold">How you’d like to talk</legend>
            {pro.modes.map((m) => (
              <label key={m} className={choice}><input type="radio" name="mode" className="sr-only" checked={mode === m} onChange={() => setMode(m)} />{m}</label>
            ))}
          </fieldset>
          <dl className={`${card} space-y-2 text-sm`}>
            <div className="flex justify-between font-bold"><dt>{pro.blockMinutes}-minute {mode} session</dt><dd>{rupees(pro.priceInr)}</dd></div>
            <div><dt className="sr-only">When you pay</dt><dd>You pay only after your request is accepted.</dd></div>
            <div><dt className="font-bold">Cancellation</dt><dd>{POLICY.cancellation}</dd></div>
            <div><dt className="font-bold">Privacy</dt><dd>{POLICY.privacy}</dd></div>
          </dl>
          {signedIn ? (
            <button type="button" className={cta} disabled={!online} onClick={request}>Send request</button>
          ) : (
            <Link className={cta} href={`/start?mode=signin&next=/therapy/request/${pro.id}`}>Sign in to send request</Link>
          )}
        </>
      )}

      {state === "requested" && (
        <div className="space-y-4 py-6 text-center">
          <h1 role="status" className="text-2xl font-semibold">Waiting for {pro.name}</h1>
          <p className="text-5xl font-bold tabular-nums text-primary">{clock(left)}</p>
          <p className="text-muted-foreground">Nothing is charged unless they accept.</p>
          <button type="button" className={ghost} onClick={() => move("cancelled")}>Cancel request</button>
        </div>
      )}

      {state === "accepted" && (
        <div className="space-y-4">
          <h1 role="status" className="text-2xl font-semibold">{pro.name} accepted</h1>
          <button type="button" className={cta} onClick={() => move("payment_pending")}>Continue to payment</button>
          <button type="button" className={ghost} onClick={() => move("cancelled")}>Cancel</button>
        </div>
      )}

      {(state === "payment_pending" || state === "failed") && (
        <div className="space-y-4">
          <h1 className="text-2xl font-semibold">Pay {rupees(session!.priceInr)}</h1>
          <p className="rounded-xl bg-muted px-4 py-3 text-sm font-bold">Demo checkout: no money moves and no payment details are asked.</p>
          {state === "failed" ? (
            <>
              <p role="alert" className="font-bold text-destructive">The payment didn’t go through. You haven’t been charged.</p>
              <button type="button" className={cta} onClick={() => move("payment_pending")}>Try again</button>
            </>
          ) : (
            <>
              <SlideCommit
                label={`Slide to pay ${rupees(session!.priceInr)}`}
                doneLabel="Paid"
                errorLabel="Payment failed"
                width="100%"
                holdMs={900}
                disabled={!online}
                // `paying` locks the other buttons from the moment the slide commits, so a payment and a rehearsal never race.
                onStart={() => setPaying(true)}
                onConfirm={() => new Promise((done) => setTimeout(done, 900))}
                onError={() => setPaying(false)}
                onDone={() => {
                  setPaying(false);
                  move("paid");
                }}
              />
              <button type="button" className={textLink} disabled={paying || !online} onClick={() => pay(true)}>Pay with one tap instead</button>
              <button type="button" className={ghost} disabled={paying || !online} onClick={() => pay(false)}>Rehearse a failed payment</button>
            </>
          )}
          <button type="button" className={textLink} disabled={paying} onClick={() => move("cancelled")}>Cancel request</button>
        </div>
      )}

      {state === "paid" && (
        <div className="space-y-4">
          <h1 role="status" className="text-2xl font-semibold">Paid. Your session is ready.</h1>
          {session!.slot && <p>Booked for {session!.slot}.</p>}
          <Link className={cta} href={`/therapy/session/${session!.id}`}>Go to the waiting room</Link>
        </div>
      )}

      {(state === "declined" || state === "expired" || state === "cancelled") && (
        <div className="space-y-4">
          <h1 role="status" className="text-2xl font-semibold">
            {state === "declined" ? `${pro.name} can’t take this one` : state === "expired" ? "No answer this time" : "Request cancelled"}
          </h1>
          <p>You haven’t been charged.</p>
          <button type="button" className={cta} onClick={() => setSession(undefined)}>Ask again</button>
          <Link className={ghost} href="/people">See who else is available</Link>
        </div>
      )}
    </div>
  );
}
