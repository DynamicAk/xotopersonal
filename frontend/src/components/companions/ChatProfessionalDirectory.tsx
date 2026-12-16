"use client";

import { MessageSquare, Phone, Video } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FriendsAside } from "@/components/companions/FriendsAside";
import { MyChats } from "@/components/companions/MyChats";
import { PersonCard } from "@/components/companions/PersonCard";
import { card, cta, ghost, Loading } from "@/components/shared/ui";
import { useChatProfessionals } from "@/hooks/useChatProfessionals";
import { cn } from "@/lib/utils";
import { requestServiceCall } from "@/services/rtc";

// Three actions share one line on a phone.
const compact = "min-h-11 w-auto flex-1 px-3 text-sm sm:flex-none sm:px-5";

export function ChatProfessionalDirectory() {
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  const { people: professionals, problem, loading } = useChatProfessionals(attempt);
  const [callProblem, setCallProblem] = useState("");
  const [callBusyId, setCallBusyId] = useState("");
  const [durationInput, setDurationInput] = useState("15");

  useEffect(() => {
    let active = true;
    listChatProfessionals().then(
      (items) => {
        if (active) {
          setProfessionals(items);
          setProblem("");
        }
      },
      (error: unknown) => {
        if (active) setProblem(error instanceof Error ? error.message : "Could not load professionals.");
      },
    ).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [attempt]);
  const [failedId, setFailedId] = useState("");

  async function requestCall(professionalId: string, sessionType: "audio" | "video") {
    const durationMinutes = Number(durationInput);
    if (!/^\d{1,3}$/.test(durationInput) || durationMinutes < 1 || durationMinutes > 180) {
      setCallProblem("Choose a call duration from 1 to 180 minutes.");
      return;
    }
    setCallBusyId(`${professionalId}:${sessionType}`);
    setCallProblem("");
    try {
      const session = await requestServiceCall(professionalId, sessionType, durationMinutes);
      router.push(`/therapy/voice/${encodeURIComponent(session.service_session_id)}`);
    } catch (error) {
      setCallProblem(error instanceof Error ? error.message : "Could not request a call.");
    } finally {
      setCallBusyId("");
    }
  }

  return (
    <main className="flex flex-1 flex-col">
    <div className="bg-pop-sun py-4 lg:py-10">
      <div className="mx-auto max-w-6xl px-4 lg:px-10">
        <h1 className="text-3xl font-semibold lg:text-5xl">Friends</h1>
        <p className="mt-2 max-w-xl lg:text-lg">Browse approved companions and therapists, then ask to chat or call.</p>
      </div>
    </div>
    <div className="mx-auto w-full max-w-xl flex-1 space-y-4 px-4 py-5 lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start lg:gap-10 lg:space-y-0 lg:px-10 lg:py-8">
      <div className="space-y-4">
      <h2 className="text-lg font-semibold lg:text-xl">People to chat with</h2>
      {problem && (
        <div role="alert" className="space-y-2">
          <p className="font-bold text-destructive">{problem}</p>
          <button type="button" className="underline" onClick={() => setAttempt((value) => value + 1)}>
            Try again
          </button>
        </div>
      )}
      {callProblem && <p role="alert" className="text-sm font-bold text-destructive">{callProblem}</p>}
      <label className="block max-w-xs space-y-1 text-sm font-medium">
        <span>Call duration (minutes)</span>
        <input
          className="w-full rounded-xl border border-input bg-background px-3 py-2"
          type="number"
          min={1}
          max={180}
          step={1}
          value={durationInput}
          onChange={(event) => setDurationInput(event.target.value)}
        />
      </label>
      {loading ? <Loading label="Loading professionals" /> : professionals.length === 0 && !problem ? (
        <p className={card}>No approved professionals are available yet.</p>
      ) : (
        <ul className="stagger divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card lg:grid lg:grid-cols-2 lg:divide-y-0 lg:gap-5 lg:overflow-visible lg:rounded-none lg:border-0 lg:bg-transparent">
          {professionals.map((professional) => {
            const name = professional.display_name;
            const calls = (["audio", "video"] as const).filter((type) =>
              type === "audio" ? professional.audio_call_enabled : professional.video_call_enabled);
            return (
              <li key={professional.id}>
                <PersonCard person={professional}>
                  <Link className={cn(cta, compact)} aria-label={`Request a chat with ${name}`} href={`/friends/chat/${encodeURIComponent(professional.id)}`}>
                    <MessageSquare aria-hidden className="size-4" />Chat
                  </Link>
                  {calls.map((sessionType) => {
                    const busy = callBusyId === `${professional.id}:${sessionType}`;
                    const Icon = sessionType === "audio" ? Phone : Video;
                    const label = sessionType === "audio" ? "voice" : "video";
                    return (
                      <button
                        key={sessionType}
                        type="button"
                        className={cn(ghost, compact)}
                        aria-label={busy ? undefined : `Request ${label} call with ${name}`}
                        disabled={!!callBusyId}
                        onClick={() => { setFailedId(professional.id); void requestCall(professional.id, sessionType); }}
                      >
                        <Icon aria-hidden className="size-4" />{busy ? "Sending…" : sessionType === "audio" ? "Voice" : "Video"}
                      </button>
                    );
                  })}
                {callProblem && failedId === professional.id && <p role="alert" className="basis-full text-sm font-bold text-destructive sm:pl-15 lg:pl-0">{callProblem}</p>}
                </PersonCard>
              </li>
            );
          })}
          {professionals.length === 1 && (
            <li className="hidden place-items-center rounded-2xl border-2 border-dashed border-border p-8 text-center text-sm text-muted-foreground lg:grid">
              More approved people will show up here as they join.
            </li>
          )}
        </ul>
      )}
      </div>
      <aside className="space-y-4 lg:sticky lg:top-6">
        <MyChats />
        <FriendsAside />
      </aside>
    </div>
    </main>
  );
}
