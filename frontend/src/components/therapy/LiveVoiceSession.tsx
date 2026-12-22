"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AgoraAudioCall } from "@/components/rtc/AgoraAudioCall";
import { useNow } from "@/hooks/useNow";
import { clock } from "@/services/sessions";
import { cta, Loading, page } from "@/components/shared/ui";
import { CashfreePayment } from "@/components/therapy/CashfreePayment";
import { CallStage } from "@/components/rtc/CallStage";
import { listenForVoiceCallEvents } from "@/services/chat";
import { LIVE_SESSION_LABEL } from "@/services/liveSessions";
import {
  cancelVoiceCall,
  confirmVoiceCallConnected,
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
  const [rejoining, setRejoining] = useState(false);
  const [callKey, setCallKey] = useState(0);
  const loadingRef = useRef(false);
  const pendingRefresh = useRef<(() => Promise<void>) | null>(null);
  const tokenRef = useRef(false);

  // Calculate remaining paid time in seconds
  const getRemainingPaidTime = useCallback((s: VoiceCallSession): number => {
    if (!s.call_ends_at) return 0;
    const callEndsAt = Date.parse(s.call_ends_at);
    if (!Number.isFinite(callEndsAt)) return 0;
    return Math.max(0, Math.floor((callEndsAt - Date.now()) / 1000));
  }, []);

  const refresh = useCallback(async function refreshSession(ensureFresh = false) {
    if (loadingRef.current) {
      if (ensureFresh) pendingRefresh.current = refreshSession;
      return;
    }
    loadingRef.current = true;
    try {
      const current = await getVoiceCallSession(sessionId);
      setSession(current);
      setProblem("");

      // Auto-fetch credentials for active/accepted+paid sessions
      if (
        !tokenRef.current &&
        (current.status === "active" ||
          (current.status === "accepted" && (current.scheduled_booking_id || current.payment_status === "paid")))
      ) {
        tokenRef.current = true;
        try {
          setCredentials(await getSessionRtcCredentials(sessionId));
        } catch (error) {
          tokenRef.current = false;
          throw error;
        }
      }

      // Reset tokenRef when session is no longer active/accepted so we can re-fetch on rejoin
      if (
        current.status !== "active" &&
        !(current.status === "accepted" && (current.scheduled_booking_id || current.payment_status === "paid"))
      ) {
        tokenRef.current = false;
      }
    } catch (error) {
      setProblem(
        error instanceof Error ? error.message : "Could not load this call.",
      );
    } finally {
      loadingRef.current = false;
      setLoading(false);
      const next = pendingRefresh.current;
      pendingRefresh.current = null;
      if (next) void next();
    }
  }, [sessionId]);

  const confirmConnected = useCallback(async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await confirmVoiceCallConnected(sessionId);
        await refresh();
        return;
      } catch (error) {
        lastError = error;
        if (attempt < 2) {
          await new Promise((resolve) =>
            window.setTimeout(resolve, 500 * (attempt + 1)),
          );
        }
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new Error("Could not start the paid call timer.");
  }, [sessionId, refresh]);

  useEffect(() => {
    // Initial session data
    const initial = window.setTimeout(() => void refresh(), 0);

    // Listen for real-time call events
    const stopListening = listenForVoiceCallEvents({
      onRequest: (data) => {
        if (data.session_id === sessionId) {
          void refresh(true);
        }
      },

      onStatus: (data) => {
        if (data.session_id === sessionId) {
          void refresh(true);
        }
      },

      onConnect: () => {
        void refresh(true);
      },

      onError: (error) => {
        setProblem(error.message);
      },
    });


    const onFocus = () => void refresh();

    window.addEventListener("focus", onFocus);

    // Cleanup
    return () => {
      window.clearTimeout(initial);
      pendingRefresh.current = null;
      window.removeEventListener("focus", onFocus);
      stopListening();
    };
  }, [refresh, sessionId]);

  const instant = !!session && !session.scheduled_booking_id;
  useEffect(() => {
    if (!instant) return;
    const interval = window.setInterval(() => void refresh(), 60000);
    return () => window.clearInterval(interval);
  }, [instant, refresh]);

  useEffect(() => {
    if (!session?.call_ends_at || session.scheduled_booking_id) return;
    const callEndsAt = Date.parse(session.call_ends_at);
    if (!Number.isFinite(callEndsAt)) return;

    let disposed = false;
    let retryTimer: number | undefined;
    const finishCall = async () => {
      try {
        await endVoiceCall(sessionId);
        if (!disposed) await refresh();
      } catch (error) {
        if (disposed) return;
        try {
          const latest = await getVoiceCallSession(sessionId);
          if (ENDED.includes(latest.status)) {
            await refresh();
            return;
          }
        } catch {
          // Keep trying while the deadline has elapsed; the backend also
          // reconciles due calls through its expiry worker.
        }
        setProblem(
          error instanceof Error
            ? error.message
            : "Could not end the call at its paid time limit.",
        );
        retryTimer = window.setTimeout(() => void finishCall(), 2000);
      }
    };
    const timer = window.setTimeout(
      () => void finishCall(),
      Math.max(0, callEndsAt - Date.now()),
    );
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
    };
  }, [session?.call_ends_at, session?.scheduled_booking_id, sessionId, refresh]);

  const currentUser = getUser();
  const returnPath =
    session?.scheduled_booking_id && currentUser?.uid === session.professional_id
      ? (currentUser?.door === "companion" ? "/companion/scheduled" : "/therapy/pro/sessions")
      : currentUser?.door === "therapist"
      ? "/therapy/pro"
      : currentUser?.door === "companion"
        ? "/companion/chats"
        : "/therapy/sessions";

  const name = session
    ? currentUser?.uid === session.client_id
      ? (session.professional_name_snapshot ?? "Professional")
      : (session.client_name_snapshot ?? "Member")
    : "Professional";

  async function leave() {
    if (!session) return;

    setEnding(true);
    setProblem("");

    try {
      const { status } = await getVoiceCallSession(sessionId);

      if (status === "requested") {
        await cancelVoiceCall(sessionId);
        router.replace(returnPath);
        return;
      }

      if (status === "accepted" || status === "active") {
        try {
          await endVoiceCall(sessionId);
        } catch (endError) {
          // The leave webhook or the other participant may have ended the
          // call between this check and the request; a terminal session is
          // a successful end, not an error.
          const latest = await getVoiceCallSession(sessionId);
          if (!ENDED.includes(latest.status)) throw endError;
        }
        router.replace(`/therapy/voice/${encodeURIComponent(sessionId)}/ended`);
        return;
      }

      // Already ended by the other participant.
      router.replace(returnPath);
    } catch (error) {
      setProblem(
        error instanceof Error ? error.message : "Could not end this call.",
      );
      setEnding(false);
    }
  }

  async function rejoin() {
    setProblem("");
    try {
      // Fetch fresh credentials and re-render AgoraAudioCall
      const newCredentials = await getSessionRtcCredentials(sessionId);
      setCredentials(newCredentials);
      tokenRef.current = true;
      setRejoining(true);
      setCallKey((k) => k + 1);
    } catch (error) {
      setProblem(
        error instanceof Error ? error.message : "Could not rejoin the call.",
      );
    }
  }

  const ended = !!session && ENDED.includes(session.status);
  const video = session?.session_type === "video";
  const backLabel =
    returnPath === "/therapy/sessions"
      ? "Back to sessions"
      : "Back to workspace";
  const alert = problem && (
    <p
      role="alert"
      className="max-w-md rounded-2xl border border-destructive px-4 py-3 text-sm"
    >
      {problem}
    </p>
  );

  // Check if we can rejoin: session is completed but paid time remains
  const canRejoin =
    !!session &&
    !session.scheduled_booking_id && session.status === "completed" &&
    getRemainingPaidTime(session) > 0;

  const remainingSeconds = canRejoin ? getRemainingPaidTime(session) : 0;
  const remainingMinutes = Math.ceil(remainingSeconds / 60);

  const now = useNow(!!session?.scheduled_booking_id && session.status === "active");
  const scheduledLeft = session?.scheduled_booking_id && session.status === "active" && session.call_ends_at
    ? Math.max(0, Math.ceil((Date.parse(session.call_ends_at) - now) / 1000))
    : undefined;

  if (loading && !session) return <Loading label="Loading call" />;

  return (
    <main className={`${page} mx-auto max-w-2xl`}>
      <h1 className="text-2xl font-semibold">
        {session?.session_type === "video" ? "Video call" : "Voice call"} with{" "}
        {name}
      </h1>
      {problem && (
        <p
          role="alert"
          className="rounded-xl border border-destructive p-3 text-sm"
        >
          {problem}
        </p>
      )}

      {scheduledLeft !== undefined && (
        <p role={scheduledLeft === 0 ? "alert" : undefined}>
          {scheduledLeft > 0 ? `${clock(scheduledLeft)} remaining` : "Booked time has ended. End the call when ready."}
        </p>
      )}
      {/* Active call or rejoin - show AgoraAudioCall */}
      {credentials &&
      (session?.status === "accepted" ||
        session?.status === "active" ||
        (session?.status === "completed" && canRejoin && rejoining)) ? (
        <>
          <AgoraAudioCall
            key={callKey}
            credentials={credentials}
            mediaType={session?.session_type === "video" ? "video" : "audio"}
            renewCredentials={() => getSessionRtcCredentials(sessionId)}
            renewalKey={session?.scheduled_booking_id ? session.call_ends_at : undefined}
            onPeerConnected={session?.scheduled_booking_id ? undefined : confirmConnected}
            onLeave={() => void leave()}
          />
          {ending && <p role="status">Ending the call…</p>}
        </>
      ) : session?.status === "accepted" &&
        currentUser?.uid === session.client_id &&
        session.payment_status !== "paid" &&
        session.pricing_snapshot ? (
        <div className="space-y-4 rounded-2xl border p-5">
          <p role="status">
            Your session was accepted. Pay securely to unlock the call.
          </p>
          <CashfreePayment
            sessionId={sessionId}
            amountPaise={session.pricing_snapshot.amount_paise}
            status={session.payment_status}
            refundManualReview={session.refund_manual_review}
            onPaid={() => void refresh(true)}
          />
          {session.payment_status !== "refund_pending" && (
            <button
              type="button"
              className={cta}
              disabled={ending}
              onClick={() => void leave()}
            >
              {ending ? "Cancelling…" : "Cancel request"}
            </button>
          )}
        </div>
      ) : session?.status === "accepted" &&
        currentUser?.uid !== session.client_id ? (
        <p role="status">Waiting for the customer to complete payment.</p>
      ) : session?.status === "requested" ? (
        <div className="space-y-4 rounded-2xl border p-5">
          <p role="status">
            Waiting for {name} to accept. No payment is collected.
          </p>
          <button
            type="button"
            className={cta}
            disabled={ending}
            onClick={() => void leave()}
          >
            {ending ? "Cancelling…" : "Cancel request"}
          </button>
        </div>
      ) : canRejoin ? (
        <div className="space-y-4 rounded-2xl border p-5">
          <p>
            This call has ended. You have{" "}
            <strong>
              {remainingMinutes} minute{remainingMinutes !== 1 ? "s" : ""}
            </strong>{" "}
            remaining in your paid session.
          </p>
          <button type="button" className={cta} onClick={() => void rejoin()}>
            Join again
          </button>
          <button
            type="button"
            className={cta}
            data-quiet
            onClick={() => router.replace(returnPath)}
          >
            {backLabel}
          </button>
        </div>
      ) : session &&
        ["rejected", "cancelled", "expired", "failed", "completed"].includes(
          session.status,
        ) ? (
        <div className="space-y-4 rounded-2xl border p-5">
          <p>This call is {session.status}.</p>
          <button
            type="button"
            className={cta}
            onClick={() => router.replace(returnPath)}
          >
            {returnPath === "/therapy/sessions"
              ? "Back to sessions"
              : "Back to workspace"}
          </button>
        </div>
      ) : (
        <CallStage
          name={name}
          video={video}
          line={
            session?.status === "requested"
              ? `Waiting for ${name} to accept. No payment is collected.`
              : ended
                ? LIVE_SESSION_LABEL[
                    session.status as keyof typeof LIVE_SESSION_LABEL
                  ]
                : "Preparing your secure voice connection…"
          }
        >
          {alert}
          {session?.status === "requested" ? (
            <button
              type="button"
              className="call-action"
              data-quiet
              disabled={ending}
              onClick={() => void leave()}
            >
              {ending ? "Cancelling…" : "Cancel request"}
            </button>
          ) : ended || problem ? (
            <button
              type="button"
              className="call-action"
              onClick={() =>
                router.replace(
                  session?.status === "completed"
                    ? `/therapy/voice/${encodeURIComponent(sessionId)}/ended`
                    : returnPath,
                )
              }
            >
              {backLabel}
            </button>
          ) : null}
        </CallStage>
      )}
    </main>
  );
}
