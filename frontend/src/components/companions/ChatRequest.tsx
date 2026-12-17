"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PersonSheet } from "@/components/companions/PersonSheet";
import { Loading, page, textLink } from "@/components/shared/ui";
import { useOnline } from "@/hooks/useOnline";
import { getChatProfessional, listenForNotifications, requestChat, type ChatPresence, type ChatProfessional } from "@/services/chat";
import { observeRefresh } from "@/services/observeRefresh";
import { subscribeDirectoryPresence } from "@/services/presence";
import { requestServiceCall } from "@/services/rtc";

export function ChatRequest({ professionalId }: { professionalId: string }) {
  const router = useRouter();
  const online = useOnline();
  const [professional, setProfessional] = useState<ChatProfessional>();
  const [presence, setPresence] = useState<{ id: string; status: ChatPresence }>();
  const [loadProblem, setLoadProblem] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [calling, setCalling] = useState<"audio" | "video" | "">("");

  useEffect(() => {
    if (!online) return;
    let active = true;
    const observer = observeRefresh(async () => {
      const result = await getChatProfessional(professionalId, true);
      if (active) {
        setProfessional(result);
        setLoadProblem("");
      }
    }, (error) => {
      setProfessional(undefined);
      setLoadProblem(error instanceof Error ? error.message : "Could not load this professional.");
    });
    const stopSocket = listenForNotifications({
      onDirectoryChange: observer.refresh,
      onConnect: observer.refresh,
    });
    const stopPresence = subscribeDirectoryPresence(professionalId, (status) => {
      setPresence({ id: professionalId, status });
    });
    observer.refresh();
    document.addEventListener("visibilitychange", observer.refresh);
    return () => {
      active = false;
      stopPresence();
      stopSocket();
      observer.stop();
      document.removeEventListener("visibilitychange", observer.refresh);
    };
  }, [online, professionalId]);

  async function sendRequest() {
    setBusy(true);
    setProblem("");
    try {
      const conversation = await requestChat(professionalId);
      router.push(`/friends/chat/conversation/${encodeURIComponent(conversation.id)}`);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not send the chat request.");
    } finally {
      setBusy(false);
    }
  }

  async function call(type: "audio" | "video", duration: number) {
    setCalling(type);
    setProblem("");
    try {
      const session = await requestServiceCall(professionalId, type, duration);
      router.push(`/therapy/voice/${encodeURIComponent(session.service_session_id)}`);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not request a call.");
    } finally {
      setCalling("");
    }
  }

  const profile = professional?.id === professionalId ? professional : undefined;
  const livePresence = online && presence?.id === professionalId ? presence.status : undefined;

  return (
    <main className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-4xl px-4 pt-5 md:px-8">
        <Link href="/friends" className={`${textLink} gap-2`}><ArrowLeft aria-hidden className="size-4" />Back to Friends</Link>
      </div>
      {profile ? (
        <PersonSheet person={{ ...profile, presence_status: livePresence }} busy={busy ? "chat" : calling} problem={problem} disabled={!online}
          onWay={(way, duration) => void (way === "chat" ? sendRequest() : call(way, duration))} />
      ) : loadProblem || !online ? (
        <p role="alert" className={`${page} font-bold text-destructive`}>{online ? loadProblem : "Reconnect to load this profile."}</p>
      ) : <Loading label="Loading professional" />}
    </main>
  );
}
