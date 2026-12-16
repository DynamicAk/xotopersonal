"use client";

import { CalendarClock, ChevronRight, LifeBuoy, MessagesSquare, MoveRight, UserRound } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { MyChats } from "@/components/companions/MyChats";
import { PersonPhoto } from "@/components/companions/PersonCard";
import { MemberAvatar, useMemberProfile } from "@/components/shared/MemberProfile";
import { LiveSessionList } from "@/components/therapy/LiveSessionList";
import { useChatProfessionals } from "@/hooks/useChatProfessionals";
import type { ChatProfessional } from "@/services/chat";
import "@/app/rise.css";

const SHORTCUTS: [string, string, LucideIcon][] = [
  ["Your sessions", "/therapy/sessions", CalendarClock],
  ["Your chats", "/friends/chats", MessagesSquare],
  ["Account", "/account", UserRound],
  ["Helplines", "/support", LifeBuoy],
];

/** Who is listed, as faces and one line; the line is blank until the list has loaded so the card never jumps. */
function Preview({ people, loading }: { people: ChatProfessional[]; loading: boolean }) {
  const online = people.filter((p) => p.presence_status === "online").length;
  const text = people.length === 0 ? "Nobody is listed yet" : `${people.length} ${people.length === 1 ? "person" : "people"} · ${online ? `${online} online now` : "nobody online right now"}`;
  return (
    <div className="flex min-h-9 items-center">
      {!loading && (
        <div className="fade-in flex items-center">
          <span aria-hidden className="mr-3 flex -space-x-2">
            {people.slice(0, 4).map((p) => <PersonPhoto key={p.id} person={p} className="size-9 rounded-full ring-2 ring-white" />)}
          </span>
          <span className="text-sm">{text}</span>
        </div>
      )}
    </div>
  );
}

function Door({ href, title, line, tint, big, children }: { href: string; title: string; line: string; tint: string; big?: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} className="group block rounded-3xl">
      <span className={`block rounded-3xl p-5 transition-[translate,box-shadow] duration-200 ease-out group-hover:-translate-y-0.5 group-hover:shadow-md motion-reduce:transition-none ${tint} ${big ? "lg:p-8" : ""}`}>
      <span className="flex items-start justify-between gap-4">
        <span className="min-w-0">
          <span className={`block font-bold ${big ? "text-2xl lg:text-4xl" : "text-xl"}`}>{title}</span>
          <span className={`mt-1 block ${big ? "max-w-md lg:text-lg" : "text-sm"}`}>{line}</span>
        </span>
        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-pop-ink text-white transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none"><MoveRight className="size-5" /></span>
      </span>
      <span className={`block ${big ? "mt-6 lg:mt-10" : "mt-4"}`}>{children}</span>
      </span>
    </Link>
  );
}

/** A signed-in member's home: who to talk to first, anything waiting on an answer, and the way back to chats and sessions. */
export function MemberHome({ uid }: { uid?: string }) {
  const { profile } = useMemberProfile(uid);
  const { people, loading } = useChatProfessionals();
  const name = profile?.display_name?.trim();
  const therapists = people.filter((p) => p.is_therapist);
  return (
    <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 lg:px-10 lg:py-10">
      <header className="rise flex items-center gap-4">
        {name && <MemberAvatar profile={profile} name={name} />}
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold wrap-anywhere lg:text-5xl">{name ? `Hi, ${name.split(/\s+/)[0]}` : "Welcome back"}</h1>
          <p className="mt-1 text-muted-foreground lg:text-lg">Who would you like to talk to today?</p>
        </div>
      </header>
      <div className="mt-6 space-y-8 lg:mt-10 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start lg:gap-10 lg:space-y-0">
        <div className="space-y-4">
          <div className="rise" style={{ "--i": 1 } as React.CSSProperties}><Door big href="/people" title="Talk to a professional" line="Registered professionals, by voice or video." tint="bg-pop-sky/30">
            <Preview people={therapists} loading={loading} />
          </Door></div>
          <div className="rise" style={{ "--i": 2 } as React.CSSProperties}><Door href="/friends" title="Chat with a friend" line="Friendly, non-clinical company. They accept first." tint="bg-pop-sun/40">
            <Preview people={people} loading={loading} />
          </Door></div>
          <section aria-labelledby="open" className="rise space-y-3 pt-4" style={{ "--i": 3 } as React.CSSProperties}>
            <h2 id="open" className="text-lg font-semibold lg:text-xl">Open requests</h2>
            <LiveSessionList key={uid} openOnly />
          </section>
        </div>
        <aside className="rise space-y-6" style={{ "--i": 2 } as React.CSSProperties}>
          <MyChats />
          <nav aria-label="Shortcuts">
            <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
              {SHORTCUTS.map(([label, href, Icon]) => (
                <li key={href}>
                  <Link href={href} className="ring-inside flex min-h-14 items-center gap-3 px-4 font-bold transition-colors hover:bg-muted/60">
                    <Icon aria-hidden className="size-5 shrink-0" />
                    <span className="flex-1">{label}</span>
                    <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </aside>
      </div>
    </div>
  );
}
