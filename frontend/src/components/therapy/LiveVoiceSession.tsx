"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AgoraAudioCall } from "@/components/rtc/AgoraAudioCall";
import { CallStage } from "@/components/rtc/CallStage";
import { Loading } from "@/components/shared/ui";
import { listenForVoiceCallEvents } from "@/services/chat";
import { LIVE_SESSION_LABEL } from "@/services/liveSessions";
import {
  cancelVoiceCall,
  endVoiceCall,
  getSessionRtcCredentials,
  getVoiceCallSession,
  type AgoraCredentials,
  type VoiceCallSession,
} from "@/services/rtc";
import { getUser } from "@/services/user";

const ENDED = ["rejected", "cancelled", "expired", "failed", "completed"];

export function LiveVoiceSession({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [session, setSession] = useState<VoiceCallSession>();
  const [credentials, setCredentials] = useState<AgoraCredentials>();
  const [problem, setProblem] = useState("");
  const [loading, setLoading] = useState(true);
  const [ending, setEnding] = useState(false);
  const [endFailed, setEndFailed] = useState(false);
  const loadingRef = useRef(false);
  const tokenRef = useRef(false);

  const refresh = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    try {
      const current = await getVoiceCallSession(sessionId);
      setSession(current);
      setProblem("");
      if (
        !tokenRef.current &&
        (current.status === "accepted" || current.status === "active")
      ) {
        tokenRef.current = true;
        try {
          setCredentials(await getSessionRtcCredentials(sessionId));
        } catch (error) {
          tokenRef.current = false;
          throw error;
        }
      }
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not load this call.");
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => void refresh(), 0);
    const interval = window.setInterval(() => void refresh(), 3000);
    const stopListening = listenForVoiceCallEvents({
      onRequest: () => void refresh(),
      onStatus: () => void refresh(),
      onError: (error) => setProblem(error.message),
    });
    return () => {
      window.clearTimeout(initialRefresh);
      window.clearInterval(interval);
      stopListening();
    };
  }, [refresh]);

  const currentUser = getUser();
  const returnPath =
    currentUser?.door === "therapist"
      ? "/therapy/pro"
      : currentUser?.door === "companion"
        ? "/companion/chats"
        : "/therapy/sessions";

  const name = session
    ? currentUser?.uid === session.client_id
      ? session.professional_name_snapshot ?? "Professional"
      : session.client_name_snapshot ?? "Member"
    : "Professional";

  async function leave() {
    if (!session) return;
    setEnding(true);
    setEndFailed(false);
    setProblem("");
    try {
      // Joining makes the call active before the next poll says so, so ask again before choosing.
      const { status } = await getVoiceCallSession(sessionId);
      if (status === "requested" || status === "accepted") {
        await cancelVoiceCall(sessionId);
      } else if (status === "active") {
        await endVoiceCall(sessionId);
        router.replace(`/therapy/voice/${encodeURIComponent(sessionId)}/ended`);
        return;
      }
      router.replace(returnPath);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not end this call.");
      setEnding(false);
      setEndFailed(true);
    }
  }

  // Once either side ends it, the call screen must go: that is what lets go of the microphone and camera.
  const ended = !!session && ENDED.includes(session.status);

  if (loading && !session) return <Loading label="Loading call" />;

  const video = session?.session_type === "video";
  const backLabel = returnPath === "/therapy/sessions" ? "Back to sessions" : "Back to workspace";
  const alert = problem && <p role="alert" className="max-w-md rounded-2xl border border-destructive px-4 py-3 text-sm">{problem}</p>;

  return (
    <main data-fill className="flex min-h-0 flex-1 flex-col">
      {credentials && !ended ? (
        <AgoraAudioCall
          credentials={credentials}
          mediaType={video ? "video" : "audio"}
          renewCredentials={() => getSessionRtcCredentials(sessionId)}
          onLeave={() => void leave()}
          peerName={name}
          notice={
            <>
              {alert}
              {ending && <p role="status">Ending the call…</p>}
              {endFailed && !ending && (
                <div className="space-y-3">
                  <p>The call has not ended for the other side yet.</p>
                  <button type="button" className="call-action" onClick={() => void leave()}>End the call again</button>
                </div>
              )}
            </>
          }
        />
      ) : (
        <CallStage
          name={name}
          video={video}
          line={
            session?.status === "requested"
              ? `Waiting for ${name} to accept. No payment is collected.`
              : ended
                ? LIVE_SESSION_LABEL[session.status as keyof typeof LIVE_SESSION_LABEL]
                : "Preparing your secure voice connection…"
          }
        >
          {alert}
          {session?.status === "requested" ? (
            <button type="button" className="call-action" data-quiet disabled={ending} onClick={() => void leave()}>
              {ending ? "Cancelling…" : "Cancel request"}
            </button>
          ) : ended || problem ? (
            <button type="button" className="call-action" onClick={() => router.replace(session?.status === "completed" ? `/therapy/voice/${encodeURIComponent(sessionId)}/ended` : returnPath)}>
              {backLabel}
            </button>
          ) : null}
        </CallStage>
      )}
    </main>
  );
}
