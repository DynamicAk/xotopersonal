"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cta, ghost, textLink } from "@/components/shared/ui";
import { useNow } from "@/hooks/useNow";
import { useOnline } from "@/hooks/useOnline";
import { backend, type CallMode, type LiveSession, type PresenceStatus, type SessionStatus } from "@/services/backend";
import { CALL_LABEL, canCancelRequest, LIVE_SESSION_LABEL, requestError, requestSeconds } from "@/services/liveSessions";
import { clock } from "@/services/sessions";

const PRESENCE_LABEL: Record<PresenceStatus, string> = {
  online: "Available for an instant request",
  offline: "This professional is offline.",
  away: "This professional is away.",
  busy: "This professional is busy.",
};

type RequestState = Pick<LiveSession, "service_session_id" | "status"> & Partial<Pick<LiveSession, "request_expires_at" | "session_type">>;

export function LiveRequestPanel({ professionalId, modes }: { professionalId: string; modes: CallMode[] }) {
  const router = useRouter();
  const online = useOnline();
  const [presence, setPresence] = useState<PresenceStatus>();
  const [presenceError, setPresenceError] = useState("");
  const [session, setSession] = useState<RequestState>();
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState<CallMode>();
  const [problem, setProblem] = useState("");
  const [statusError, setStatusError] = useState("");
  const locked = useRef(false);
  const id = session?.service_session_id;
  const status = session?.status;
  const requested = status === "requested";
  const now = useNow(requested);
  const canCancel = status !== undefined && canCancelRequest(status);

  useEffect(() => {
    if (!online || modes.length === 0 || canCancel) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const result = await backend.getPresence(professionalId);
        if (active) { setPresence(result.status); setPresenceError(""); }
      } catch (error) {
        if (active) { setPresence(undefined); setPresenceError(requestError(error)); }
      } finally {
        if (active) timer = setTimeout(() => { void load(); }, 5000);
      }
    }
    void load();
    return () => { active = false; clearTimeout(timer); };
  }, [canCancel, modes.length, online, professionalId]);

  useEffect(() => {
    if (!id || !canCancel || !online || busy) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function load(sessionId: string) {
      try {
        const result = await backend.getSession(sessionId);
        if (active) { setSession(result); setStatusError(""); }
      } catch (error) {
        if (active) setStatusError(requestError(error));
      } finally {
        if (active) timer = setTimeout(() => { void load(sessionId); }, 3000);
      }
    }
    void load(id);
    return () => { active = false; clearTimeout(timer); };
  }, [busy, canCancel, id, online]);

  async function send(mode: CallMode) {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    setSending(mode);
    setProblem("");
    try {
      const created = await backend.createSession(professionalId, mode);
      setSession({ ...created, session_type: mode });
      setPresence(undefined);
      router.push(`/therapy/voice/${encodeURIComponent(created.service_session_id)}`);
    } catch (error) {
      setProblem(requestError(error));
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
      ? "Accepted. Ready to join the call."
      : LIVE_SESSION_LABEL[value];

  return (
    <div className="space-y-2">
      {status && <p role="status" className="font-bold">{label(status)}</p>}
      {requested && session?.request_expires_at && <p>{clock(requestSeconds(session.request_expires_at, now))} left for the professional to respond.</p>}
      {!online && <p role="status">You’re offline. Reconnect to update the request.</p>}
      {(problem || (canCancel && statusError)) && <p role="alert">{problem || statusError}</p>}
      {canCancel && id ? (
        <div className="flex flex-wrap gap-2">
          {(session?.session_type === "audio" || session?.session_type === "video") && (
            <Link className={cta} href={`/therapy/voice/${encodeURIComponent(id)}`}>
              {status === "accepted" ? "Join call" : "Open call screen"}
            </Link>
          )}
          <button className={ghost} type="button" disabled={!online || busy} onClick={() => void cancel(id)}>Cancel request</button>
        </div>
      ) : modes.length ? (
        <>
          <p>{presenceError || (presence ? PRESENCE_LABEL[presence] : "Checking availability…")}</p>
          <div className="flex flex-wrap gap-2">
            {modes.map((mode) => <button key={mode} className={cta} type="button" disabled={!online || busy} onClick={() => void send(mode)}>{busy && sending === mode ? "Sending…" : `Request ${CALL_LABEL[mode].toLowerCase()} now`}</button>)}
          </div>
        </>
      ) : <p>Requests open when this professional adds a rate.</p>}
      {status && <Link href="/therapy/sessions" className={textLink}>View your sessions</Link>}
    </div>
  );
}
