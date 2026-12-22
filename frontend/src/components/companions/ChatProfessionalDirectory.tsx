"use client";

import { MessageSquare } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { FriendsAside } from "@/components/companions/FriendsAside";
import { MyChats } from "@/components/companions/MyChats";
import { PersonCard } from "@/components/companions/PersonCard";
import { card, cta, Loading } from "@/components/shared/ui";
import { useChatProfessionals } from "@/hooks/useChatProfessionals";
import { cn } from "@/lib/utils";

// One action per card: the person's page offers chat, voice, video and the call length.
const compact = "min-h-11 w-auto flex-1 px-3 text-sm sm:flex-none sm:px-5";

export function ChatProfessionalDirectory() {
  const [attempt, setAttempt] = useState(0);
  const { people: professionals, problem, loading } = useChatProfessionals(attempt);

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
                  <Link className={cn(cta, compact)} aria-label={`${calls.length ? "Chat or call" : "Chat with"} ${name}`} href={`/friends/chat/${encodeURIComponent(professional.id)}`}>
                    <MessageSquare aria-hidden className="size-4" />{calls.length ? "Chat or call" : "Chat"}
                  </Link>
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
