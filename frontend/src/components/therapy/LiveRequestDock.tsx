"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cta, ghost } from "@/components/shared/ui";
import { useLiveSessions } from "@/hooks/useLiveSessions";
import { useNow } from "@/hooks/useNow";
import { useOnline } from "@/hooks/useOnline";
import { backend } from "@/services/backend";
import { CALL_LABEL, requestError, requestSeconds } from "@/services/liveSessions";
import { connectProfessionalPresence } from "@/services/presence";
import { clock } from "@/services/sessions";

export function LiveRequestDock({ uid }: { uid: string }) {
  const router = useRouter();
  const { items, error, refresh, updateStatus } = useLiveSessions(true);
  const online = useOnline();
  const [presenceError, setPresenceError] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const request = items?.filter((session) => session.status === "requested").at(-1);
  const now = useNow(!!request);
  const left = request ? requestSeconds(request.request_expires_at, now) : 0;
  const message = problem || presenceError || error || notice;

  useEffect(() => {
    try {
      const disconnect = connectProfessionalPresence(uid, setPresenceError);
      return () => { void disconnect(); };
    } catch (error) {
      let active = true;
      queueMicrotask(() => {
        if (active) setPresenceError(requestError(error));
      });
      return () => { active = false; };
    }
  }, [uid]);

  async function answer(id: string, action: "accept" | "reject") {
    if (lock.current || !online || left === 0) return;
    lock.current = true;
    setBusy(true);
    setProblem("");
    setNotice("");
    try {
      const result = await backend.answerSession(id, action);
      updateStatus(id, result.status);
      if (action === "accept" && (request?.session_type === "audio" || request?.session_type === "video")) {
        router.push(`/therapy/voice/${encodeURIComponent(id)}`);
        return;
      }
      setNotice(action === "accept" ? "Request accepted." : "Request declined.");
    } catch (error) {
      setProblem(requestError(error));
      refresh();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  if (!request && !message) return null;

  return (
    <div className="pointer-events-auto mx-auto w-full max-w-xl px-3 pb-2 lg:mr-6 lg:max-w-md lg:pb-6">
      <section aria-label="Instant requests" className="space-y-2 rounded-3xl border-2 border-pop-ink bg-pop-sun p-4 text-pop-ink">
        {request && (
          <>
            <h2 className="text-xl font-bold">New {CALL_LABEL[request.session_type].toLowerCase()} request</h2>
            <p>{request.client_name_snapshot?.trim() || "Client"} · {left > 0 ? `${clock(left)} left` : "Request expired"}</p>
            <div className="flex flex-wrap gap-2">
              <button className={cta} type="button" disabled={busy || !online || left === 0} onClick={() => void answer(request.service_session_id, "accept")}>Accept</button>
              <button className={ghost} type="button" disabled={busy || !online || left === 0} onClick={() => void answer(request.service_session_id, "reject")}>Decline</button>
            </div>
          </>
        )}
        {message && <p role={problem || presenceError || error ? "alert" : "status"}>{message}</p>}
        {(problem || notice) && <button type="button" className="text-sm font-bold underline" onClick={() => { setProblem(""); setNotice(""); }}>Dismiss</button>}
      </section>
    </div>
  );
}
