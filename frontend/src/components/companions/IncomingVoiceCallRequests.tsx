"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { card, cta, ghost } from "@/components/shared/ui";
import { useLiveSessions } from "@/hooks/useLiveSessions";
import { backend, type LiveSession } from "@/services/backend";

const requestedAt = (value: string) =>
  new Date(value).toLocaleString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

export function IncomingVoiceCallRequests() {
  const router = useRouter();
  const { items, error, refresh, updateStatus } = useLiveSessions(true);
  const requests = items?.filter((item) => item.status === "requested" && item.session_type !== "chat") ?? [];
  const answering = useRef(false);
  const [problem, setProblem] = useState("");
  const [busyId, setBusyId] = useState("");

  async function answer(request: LiveSession, accept: boolean) {
    if (answering.current) return;
    answering.current = true;
    setBusyId(request.service_session_id);
    setProblem("");
    try {
      const session = await backend.answerSession(request.service_session_id, accept ? "accept" : "reject");
      updateStatus(request.service_session_id, session.status);
      if (accept) {
        router.push(`/therapy/voice/${encodeURIComponent(session.service_session_id)}`);
      }
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not update this voice call request.");
    } finally {
      answering.current = false;
      setBusyId("");
      refresh();
    }
  }

  return (
    <section aria-labelledby="incoming-voice-call-requests" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="incoming-voice-call-requests" className="text-lg font-semibold">Call requests</h2>
        {requests.length > 0 && (
          <span
            className="rounded-full bg-pop-sun px-3 py-1 text-sm font-bold"
            aria-label={`${requests.length} call requests`}
          >
            {requests.length}
          </span>
        )}
      </div>
      {(problem || error) && <p role="alert" className="text-sm font-bold text-destructive">{problem || error}</p>}
      {requests.length === 0 ? (
        <p className={`${card} text-sm text-muted-foreground`}>
          {(problem || error) ? "Call requests could not be refreshed." : "New audio and video call requests will appear here."}
        </p>
      ) : (
        <ul className="space-y-2" aria-live="polite">
          {requests.map((request) => (
            <li key={request.service_session_id} className={`${card} flex flex-wrap items-center justify-between gap-3`}>
              <div className="min-w-0">
                <p className="font-bold">
                  {request.client_name_snapshot ?? "A member"} wants a {request.session_type === "video" ? "video" : "voice"} call
                </p>
                <p className="text-sm text-muted-foreground">{requestedAt(request.requested_at)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={cta}
                  disabled={!!busyId}
                  onClick={() => void answer(request, true)}
                >
                  {busyId === request.service_session_id ? "Accepting…" : "Accept and join call"}
                </button>
                <button
                  type="button"
                  className={ghost}
                  disabled={!!busyId}
                  onClick={() => void answer(request, false)}
                >
                  Decline
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
