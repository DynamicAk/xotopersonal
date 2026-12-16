"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { StoredPhoto } from "@/components/shared/FileUpload";
import { Avatar, card, cta, Loading, page, textLink } from "@/components/shared/ui";
import { useOnline } from "@/hooks/useOnline";
import { chatPresenceLabel, getChatProfessional, requestChat, type ChatProfessional } from "@/services/chat";

export function ChatRequest({ professionalId }: { professionalId: string }) {
  const router = useRouter();
  const online = useOnline();
  const [professional, setProfessional] = useState<ChatProfessional>();
  const [loadProblem, setLoadProblem] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!online) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let pending = false;
    async function load() {
      if (!active || pending || document.hidden) return;
      pending = true;
      clearTimeout(timer);
      try {
        const result = await getChatProfessional(professionalId);
        if (active) {
          setProfessional(result);
          setLoadProblem("");
        }
      } catch (error) {
        if (active) setLoadProblem(error instanceof Error ? error.message : "Could not load this professional.");
      } finally {
        pending = false;
        if (active) timer = setTimeout(() => void load(), 5000);
      }
    }
    const refresh = () => void load();
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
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

  const profile = professional?.id === professionalId ? professional : undefined;
  const presence = online && !loadProblem ? profile?.presence_status : undefined;
  const photo = "size-14 shrink-0 rounded-full object-cover sm:size-16";

  return (
    <main className={page}>
      <Link href="/friends" className={`${textLink} gap-2`}><ArrowLeft aria-hidden className="size-4" />Back to Friends</Link>
      {profile ? (
        <>
          <section className={`${card} flex items-center gap-3 sm:gap-4`}>
            <StoredPhoto key={profile.photo_file_id} fileId={profile.photo_file_id} className={photo}
              fallback={<Avatar id={profile.id} name={profile.display_name} className={photo} />} />
            <div className="min-w-0">
              <h1 className="text-xl font-semibold wrap-anywhere sm:text-2xl">{profile.display_name}</h1>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                <span>{profile.is_therapist ? "Therapist" : "Companion"}</span>
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden className={`size-2 rounded-full ${presence === "online" ? "bg-pop-mint" : "bg-input"}`} />
                  {chatPresenceLabel(presence)}
                </span>
              </p>
            </div>
          </section>
          <p>Send a request to start a private chat. The professional must accept before messaging is enabled.</p>
          {problem && <p role="alert" className="text-sm font-bold text-destructive">{problem}</p>}
          <button type="button" className={cta} disabled={busy || !online} onClick={() => void sendRequest()}>
            {busy ? "Sending request…" : "Request a chat"}
          </button>
        </>
      ) : loadProblem || !online ? (
        <p role="alert" className="font-bold text-destructive">{online ? loadProblem : "Reconnect to load this profile."}</p>
      ) : <Loading label="Loading professional" />}
    </main>
  );
}
