"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { card, cta, ghost } from "@/components/shared/ui";
import {
  listenForVoiceCallEvents,
} from "@/services/chat";
import {
  listVoiceCallRequests,
  respondToVoiceCall,
  type VoiceCallSession,
} from "@/services/rtc";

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
  const [requests, setRequests] = useState<VoiceCallSession[]>([]);
  const [problem, setProblem] = useState("");
  const [busyId, setBusyId] = useState("");

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const items = await listVoiceCallRequests();
        if (active) {
          setRequests(items);
          setProblem("");
        }
      } catch (error) {
        if (active) setProblem(error instanceof Error ? error.message : "Could not load call requests.");
      }
    };
    void refresh();
    const stopListening = listenForVoiceCallEvents({
      onRequest: () => void refresh(),
      onStatus: () => void refresh(),
      onError: (error) => {
        if (active) setProblem(error.message);
      },
    });
    const interval = window.setInterval(() => void refresh(), 30_000);
    return () => {
      active = false;
      stopListening();
      window.clearInterval(interval);
    };
  }, []);

  async function answer(request: VoiceCallSession, accept: boolean) {
    setBusyId(request.service_session_id);
    setProblem("");
    try {
      const session = await respondToVoiceCall(request.service_session_id, accept);
      setRequests((current) =>
        current.filter((item) => item.service_session_id !== request.service_session_id),
      );
      if (accept) {
        router.push(`/therapy/voice/${encodeURIComponent(session.service_session_id)}`);
      }
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not update this voice call request.");
    } finally {
      setBusyId("");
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
      {problem && <p role="alert" className="text-sm font-bold text-destructive">{problem}</p>}
      {requests.length === 0 ? (
        <p className={`${card} text-sm text-muted-foreground`}>
          {problem ? "Call requests could not be refreshed." : "New audio and video call requests will appear here."}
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
