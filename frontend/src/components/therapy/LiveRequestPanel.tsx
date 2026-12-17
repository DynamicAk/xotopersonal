"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { cta, ghost, textLink } from "@/components/shared/ui";
import { CashfreePayment } from "@/components/therapy/CashfreePayment";
import { useNow } from "@/hooks/useNow";
import { SlideCommit } from "@/components/ui/slide-commit";
import { useOnline } from "@/hooks/useOnline";
import { backend, type CallMode, type LiveSession, type PresenceStatus, type SessionStatus } from "@/services/backend";
import { CALL_LABEL, canCancelRequest, LIVE_SESSION_LABEL, requestError, requestSeconds } from "@/services/liveSessions";
import { listenForNotifications } from "@/services/chat";
import { observeRefresh } from "@/services/observeRefresh";
import { subscribeDirectoryPresence } from "@/services/presence";
import { clock } from "@/services/sessions";

const PRESENCE_LABEL: Record<PresenceStatus, string> = {
  online: "Available for an instant request",
  offline: "This professional is offline.",
  away: "This professional is away.",
  busy: "This professional is busy.",
};

type RequestState = Pick<LiveSession, "service_session_id" | "status"> & Partial<Pick<LiveSession, "request_expires_at" | "session_type" | "pricing_snapshot" | "payment_status" | "refund_manual_review" | "duration_minutes">>;

export function LiveRequestPanel({ professionalId, modes }: { professionalId: string; modes: CallMode[] }) {
  const online = useOnline();
  const [presence, setPresence] = useState<PresenceStatus>();
  const [presenceError, setPresenceError] = useState("");
  const [session, setSession] = useState<RequestState>();
  const [durationInput, setDurationInput] = useState("15");
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState<CallMode>();
  const [problem, setProblem] = useState("");
  const [statusError, setStatusError] = useState("");
  const locked = useRef(false);
  const refreshSession = useRef<() => void>(() => {});
  const deadline = session?.request_expires_at;
  const id = session?.service_session_id;
  const status = session?.status;
  const durationMinutes = Number(durationInput);
  const durationIsValid = /^\d{1,3}$/.test(durationInput) && durationMinutes >= 1 && durationMinutes <= 180;
  const requested = status === "requested";
  const now = useNow(requested);
  const canCancel = status !== undefined && canCancelRequest(status);
  const paymentUnresolved =
    session?.payment_status === "pending" || session?.payment_status === "refund_pending";

  useEffect(() => {
    if (!online || modes.length === 0 || canCancel) return;
    let active = true;
    let live = false;
    const observer = observeRefresh(async () => {
      if (live) return;
      const result = await backend.getPresence(professionalId);
      if (active && !live) {
        setPresence(result.status);
        setPresenceError("");
      }
    }, (error) => {
      if (!live) setPresenceError(requestError(error));
    });
    const stop = subscribeDirectoryPresence(professionalId, (status) => {
      live = status !== "unknown";
      if (status !== "unknown") {
        setPresence(status);
        setPresenceError("");
      } else {
        observer.refresh();
      }
    });
    observer.refresh();
    return () => {
      active = false;
      stop();
      observer.stop();
    };
  }, [canCancel, modes.length, online, professionalId]);

  useEffect(() => {
    if (!id || (!canCancel && !paymentUnresolved) || !online || busy) return;
    let active = true;
    const observer = observeRefresh(async () => {
      const result = await backend.getSession(id);
      if (active) {
        setSession(result);
        setStatusError("");
      }
    }, (error) => setStatusError(requestError(error)));
    refreshSession.current = observer.refresh;
    const stop = listenForNotifications({
      onSessionSync: observer.refresh,
      onSessionStatus: (event) => {
        if (event.session_id === id) observer.refresh();
      },
      onConnect: observer.refresh,
      onDisconnect: observer.refresh,
    });
    observer.refresh();
    window.addEventListener("focus", observer.refresh);
    const expires = requested && deadline ? Date.parse(deadline) : NaN;
    const timer = Number.isFinite(expires)
      ? setTimeout(observer.refresh, Math.max(0, expires - Date.now() + 1_000))
      : undefined;
    return () => {
      active = false;
      stop();
      observer.stop();
      clearTimeout(timer);
      window.removeEventListener("focus", observer.refresh);
    };
  }, [busy, canCancel, deadline, id, online, paymentUnresolved, requested]);

  /** True once the request is out, so a slide can show it landed or failed. */
  async function send(mode: CallMode): Promise<boolean> {
    if (locked.current) return false;
    locked.current = true;
    setBusy(true);
    setSending(mode);
    setProblem("");
    try {
      if (!durationIsValid) {
        setProblem("Choose a session duration from 1 to 180 minutes.");
        return false;
      }
      const created = await backend.createSession(professionalId, mode, durationMinutes);
      setSession({ ...created, session_type: mode });
      setPresence(undefined);
      return true;
    } catch (error) {
      setProblem(requestError(error));
      return false;
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  async function cancel(sessionId: string) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setProblem("");
    try {
      const result = await backend.answerSession(sessionId, "cancel");
      setSession((current) => current ? { ...current, status: result.status } : result);
    } catch (error) {
      setProblem(requestError(error));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  const label = (value: SessionStatus) =>
    value === "accepted"
      ? "Accepted. Complete payment before joining."
      : LIVE_SESSION_LABEL[value];

  return (
    <div className="space-y-2">
      {status && <p role="status" className="font-bold">{label(status)}</p>}
      {requested && session?.request_expires_at && <p>{clock(requestSeconds(session.request_expires_at, now))} left for the professional to respond.</p>}
      {!online && <p role="status">You’re offline. Reconnect to update the request.</p>}
      {(problem || (canCancel && statusError)) && <p role="alert">{problem || statusError}</p>}
      {!session && modes.length > 0 && (
        <label className="block space-y-1 text-sm font-medium">
          <span>Session duration (minutes)</span>
          <input
            className="w-full rounded-xl border border-input bg-background px-3 py-2"
            type="number"
            min={1}
            max={180}
            step={1}
            value={durationInput}
            onChange={(event) => setDurationInput(event.target.value)}
            aria-describedby="session-duration-help"
          />
          <span id="session-duration-help" className="block text-xs font-normal text-muted-foreground">
            Per-minute rates are multiplied by this duration. Fixed-price sessions use the professional’s set price.
          </span>
        </label>
      )}
      {status === "accepted" && id && session?.pricing_snapshot && session.payment_status !== "paid" && (
        <CashfreePayment
          sessionId={id}
          amountPaise={session.pricing_snapshot.amount_paise}
          status={session.payment_status}
          refundManualReview={session.refund_manual_review}
          onPaid={() => refreshSession.current()}
        />
      )}
      {status !== "accepted" && session?.payment_status === "refund_pending" && (
        <p role="status">
          {session.refund_manual_review
            ? "Your refund needs manual review. Please contact support."
            : "Payment was received after the session closed. A refund is being processed."}
        </p>
      )}
      {status !== "accepted" && session?.payment_status === "refunded" && (
        <p role="status">Payment refunded.</p>
      )}
      {canCancel && id ? (
        <div className="flex flex-wrap gap-2">
          {status === "accepted" && session?.payment_status === "paid" && (
            <Link className={cta} href={`/therapy/voice/${encodeURIComponent(id)}`}>
              Join call
            </Link>
          )}
          {session?.payment_status !== "paid" && session?.payment_status !== "refund_pending" && (
            <button className={ghost} type="button" disabled={!online || busy} onClick={() => void cancel(id)}>Cancel request</button>
          )}
        </div>
      ) : modes.length ? (
        <>
          <p>{presenceError || (presence ? PRESENCE_LABEL[presence] : "Checking availability…")}</p>
          <div className="space-y-3">
            <div className="flex flex-wrap gap-3">
            {modes.map((mode) => (
              <SlideCommit key={mode} width={260} holdMs={900} disabled={!online || (busy && sending !== mode)}
                trackColor={mode === "audio" ? "#5aa9ff" : "#ff8a3d"}
                label={`Slide for ${CALL_LABEL[mode].toLowerCase()} call`} busyLabel="Sending…" doneLabel="Request sent" errorLabel="Couldn’t send"
                onConfirm={async () => { if (!(await send(mode))) throw new Error("The request was not sent."); }} />
            ))}
            </div>
            {/* A slide is a drag, so there is always a plain tap as well. */}
            <p className="flex flex-wrap items-center gap-x-3">
              <span>Can’t slide?</span>
              {modes.map((mode) => <button key={mode} type="button" className={textLink} disabled={!online || busy} onClick={() => void send(mode)}>Tap to request {CALL_LABEL[mode].toLowerCase()}</button>)}
            </p>
          </div>
        </>
      ) : <p>Requests open when this professional adds a rate.</p>}
      {status && <Link href="/therapy/sessions" className={textLink}>View your sessions</Link>}
    </div>
  );
}
