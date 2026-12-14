"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CrisisLink } from "@/components/shared/CrisisLink";
import { ReportButton } from "@/components/shared/ReportButton";
import { Avatar, cta, focusOnMount, ghost, Loading, textLink } from "@/components/shared/ui";
import { useClient } from "@/hooks/useClient";
import { getVoiceCallSession, type VoiceCallSession } from "@/services/rtc";
import { getUser } from "@/services/user";

type Role = "member" | "companion" | "professional";

/** Who is reading decides the words and the next step: the person who was helped, or the person who helped. */
const COPY: Record<Role, { room: string; title: (n: string) => string; line: string }> = {
  member: {
    room: "bg-pop-sky",
    title: (n) => `Your session with ${n} has ended`,
    line: "Take a minute before you get back to your day. A glass of water and a slow breath is a good start.",
  },
  companion: {
    room: "bg-pop-sun",
    title: (n) => `Your call with ${n} has ended`,
    line: "Thank you for listening. Take a short break before the next chat; you can’t help well on empty.",
  },
  professional: {
    room: "bg-background",
    title: (n) => `Your session with ${n} has ended`,
    line: "Take a moment to reset before the next one.",
  },
};

export function SessionEnded({ sessionId }: { sessionId: string }) {
  const client = useClient();
  const router = useRouter();
  const [session, setSession] = useState<VoiceCallSession>();
  const user = client ? getUser() : undefined;
  // Only a call that really finished earns a goodbye; a declined, expired or cancelled one goes back to the list, as it always did.
  const list = user?.door === "therapist" ? "/therapy/pro" : user?.door === "companion" ? "/companion/chats" : "/therapy/sessions";

  useEffect(() => {
    if (!client) return;
    let live = true;
    getVoiceCallSession(sessionId).then(
      (s) => { if (!live) return; if (s.status === "completed") setSession(s); else router.replace(list); },
      () => { if (live) router.replace(list); },
    );
    return () => { live = false; };
  }, [client, sessionId, router, list]);

  if (!session) return <Loading label="Wrapping up" />;

  const isClient = user?.uid === session.client_id;
  const role: Role = isClient ? "member" : user?.door === "companion" ? "companion" : "professional";
  const other = (isClient ? session.professional_name_snapshot : session.client_name_snapshot) ?? (isClient ? "your professional" : "your client");
  const otherId = isClient ? session.professional_id : session.client_id;
  const { room, title, line } = COPY[role];

  return (
    <main data-room className={`flex flex-1 items-center justify-center px-4 py-8 ${room}`}>
      <div className="w-full max-w-md space-y-6 text-center">
        <Avatar id={otherId} name={other} className="mx-auto size-20 text-2xl" />
        <div className="space-y-2">
          <h1 ref={focusOnMount} tabIndex={-1} className="text-2xl font-semibold outline-none lg:text-3xl">{title(other)}</h1>
          <p className="text-[1.0625rem]">{line}</p>
        </div>
        <div className="space-y-3 rounded-3xl bg-white p-4 text-pop-ink">
          {role === "member" && <Link className={cta} href={`/therapy/p/${encodeURIComponent(session.professional_id)}`}>Book {other} again</Link>}
          <Link className={role === "member" ? ghost : cta} href={list}>{role === "member" ? "Back to your sessions" : role === "companion" ? "Back to Chats" : "Back to Today"}</Link>
          {role === "professional" && <Link className={ghost} href="/therapy/pro/sessions?view=history">See your history</Link>}
        </div>
        <div className="flex items-center justify-center gap-4">
          {role === "member" && <><ReportButton subject={other} /><CrisisLink className={textLink} /></>}
        </div>
      </div>
    </main>
  );
}
