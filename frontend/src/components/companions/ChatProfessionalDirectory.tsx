"use client";

import { StoredPhoto } from "@/components/shared/FileUpload";

import { MessageSquare, Phone, Video } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MyChats } from "@/components/companions/MyChats";
import { Avatar, card, cta, ghost, Loading, page } from "@/components/shared/ui";
import { listChatProfessionals, type ChatProfessional } from "@/services/chat";
import { cn } from "@/lib/utils";
import { requestServiceCall } from "@/services/rtc";

// Three actions share one line on a phone.
const compact = "min-h-11 w-auto flex-1 px-3 text-sm sm:flex-none sm:px-5";

export function ChatProfessionalDirectory() {
  const router = useRouter();
  const [professionals, setProfessionals] = useState<ChatProfessional[]>([]);
  const [problem, setProblem] = useState("");
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [callProblem, setCallProblem] = useState("");
  const [callBusyId, setCallBusyId] = useState("");
  const [failedId, setFailedId] = useState("");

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

  async function requestCall(professionalId: string, sessionType: "audio" | "video") {
    setCallBusyId(`${professionalId}:${sessionType}`);
    setCallProblem("");
    try {
      const session = await requestServiceCall(professionalId, sessionType);
      router.push(`/therapy/voice/${encodeURIComponent(session.service_session_id)}`);
    } catch (error) {
      setCallProblem(error instanceof Error ? error.message : "Could not request a call.");
    } finally {
      setCallBusyId("");
    }
  }

  return (
    <main className={page}>
      <header>
        <h1 className="text-3xl font-semibold">Friends</h1>
        <p className="mt-2 text-muted-foreground">Browse approved companions and therapists.</p>
      </header>
      <MyChats />
      <h2 className="text-lg font-semibold">People to chat with</h2>
      {problem && (
        <div role="alert" className="space-y-2">
          <p className="font-bold text-destructive">{problem}</p>
          <button type="button" className="underline" onClick={() => { setLoading(true); setProblem(""); setAttempt((value) => value + 1); }}>
            Try again
          </button>
        </div>
      )}
      {loading ? <Loading label="Loading professionals" /> : professionals.length === 0 && !problem ? (
        <p className={card}>No approved professionals are available yet.</p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {professionals.map((professional) => {
            const name = professional.display_name;
            const free = professional.availability_status === "available";
            const calls = (["audio", "video"] as const).filter((type) =>
              type === "audio" ? professional.audio_call_enabled : professional.video_call_enabled);
            return (
              <li key={professional.id} className="flex flex-wrap items-center gap-3 px-4 py-4">
                <StoredPhoto key={professional.photo_file_id} fileId={professional.photo_file_id} className="size-12 rounded-full object-cover"
                  fallback={<Avatar id={professional.id} name={name} className="size-12" />} />
                <div className="min-w-0 flex-1">
                  <h3 className="line-clamp-2 font-bold wrap-anywhere">{name}</h3>
                  <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    {professional.is_therapist ? "Therapist" : "Companion"} ·
                    <span aria-hidden className={`size-2 shrink-0 rounded-full ${free ? "bg-pop-mint" : "bg-input"}`} />
                    {free ? "Available" : "Away"}
                  </p>
                </div>
                <div className="flex basis-full flex-wrap gap-2 sm:pl-15">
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
                </div>
                {callProblem && failedId === professional.id && <p role="alert" className="basis-full text-sm font-bold text-destructive sm:pl-15">{callProblem}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
