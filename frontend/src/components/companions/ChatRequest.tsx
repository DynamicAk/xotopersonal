"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Avatar, card, cta, Loading, page, textLink } from "@/components/shared/ui";
import { getChatProfessional, requestChat, type ChatProfessional } from "@/services/chat";

export function ChatRequest({ professionalId }: { professionalId: string }) {
  const router = useRouter();
  const [professional, setProfessional] = useState<ChatProfessional>();
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    getChatProfessional(professionalId).then(
      (result) => {
        if (active) setProfessional(result);
      },
      (error: unknown) => {
        if (active) {
          setProblem(error instanceof Error ? error.message : "Could not load this professional.");
        }
      },
    );
    return () => {
      active = false;
    };
  }, [professionalId]);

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

  if (!professional && !problem) return <Loading label="Loading professional" />;

  return (
    <main className={page}>
      <Link href="/friends" className={textLink}>Back to Friends</Link>
      {problem && !professional ? (
        <p role="alert" className="font-bold text-destructive">{problem}</p>
      ) : professional ? (
        <>
          <section className={`${card} flex items-center gap-4`}>
            <Avatar id={professional.id} name={professional.display_name} className="size-20" />
            <div>
              <p className="text-sm text-muted-foreground">
                {professional.is_therapist ? "Therapist" : "Companion"}
              </p>
              <h1 className="text-2xl font-semibold">{professional.display_name}</h1>
            </div>
          </section>
          <p>Send a request to start a private chat. The professional must accept before messaging is enabled.</p>
          {problem && <p role="alert" className="text-sm font-bold text-destructive">{problem}</p>}
          <button type="button" className={cta} disabled={busy} onClick={() => void sendRequest()}>
            {busy ? "Sending request…" : "Request a chat"}
          </button>
        </>
      ) : null}
    </main>
  );
}
