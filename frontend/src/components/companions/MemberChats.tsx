"use client";

import { ArrowLeft, MessageSquare, Search, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ConversationRoom } from "@/components/companions/ConversationRoom";
import { PersonCard, PersonPhoto } from "@/components/companions/PersonCard";
import { PersonSheet, type Way } from "@/components/companions/PersonSheet";
import { Avatar, ghost, Offline } from "@/components/shared/ui";
import { useOnline } from "@/hooks/useOnline";
import { useChatProfessionals } from "@/hooks/useChatProfessionals";
import { useConversationPages } from "@/hooks/useConversationPages";
import { usePhoneBack } from "@/hooks/usePhoneBack";
import { chatPresenceLabel, listenForNotifications, requestChat, type ChatConversation, type ChatProfessional } from "@/services/chat";
import { peerOf } from "@/services/chat-room";
import { observeRefresh } from "@/services/observeRefresh";
import { requestServiceCall } from "@/services/rtc";
import { getUser } from "@/services/user";

type Tab = "chats" | "people";
type Picked = { kind: "chat"; id: string; requestedAt: string } | { kind: "person"; id: string };
const pickChat = (chat: ChatConversation): Picked => ({ kind: "chat", id: chat.id, requestedAt: chat.requested_at });

const STATUS = { requested: "Waiting for them to accept", accepted: "Chat open", declined: "Declined", ended: "Chat ended" } as const;
const tabClass = (on: boolean) =>
  `flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-bold transition-colors ${on ? "bg-card text-foreground shadow-2xs" : "text-muted-foreground hover:text-foreground"}`;
const rowClass = (on: boolean) =>
  `flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60 ${on ? "border-l-4 border-l-primary bg-muted" : ""}`;

/**
 * The member's chats, laid out like the professional's workspace: people on the left, the open chat beside them.
 * "People" lists whoever can be asked to chat; picking someone shows a request card in the chat pane.
 */
export function MemberChats() {
  const router = useRouter();
  const online = useOnline();
  const { items: chats, refresh: refreshPages, loadMore, hasMore, loadingMore } = useConversationPages();
  const { people, problem: peopleProblem } = useChatProfessionals();
  const [tab, setTab] = useState<Tab>("chats");
  const [picked, setPicked] = useState<Picked | null>(null);
  const [query, setQuery] = useState("");
  const [problem, setProblem] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [actionProblem, setActionProblem] = useState("");
  const back = usePhoneBack(!!picked, () => setPicked(null));

  const reload = useCallback(async () => {
    try {
      await refreshPages();
      setProblem("");
    } catch {
      setProblem("Your chats could not be loaded.");
    }
  }, [refreshPages]);

  useEffect(() => {
    let active = true;
    let initial = true;
    const observer = observeRefresh(async () => {
      const items = await refreshPages();
      if (!active) return;
      if (initial && items.length === 0) setTab("people");
      initial = false;
      setLoading(false);
      setProblem("");
    }, () => {
      setProblem("Your chats could not be loaded.");
      setLoading(false);
    });
    const stop = listenForNotifications({
      onChatSync: observer.refresh,
      onChatRequest: observer.refresh,
      onChatStatus: observer.refresh,
      onConnect: observer.refresh,
    });
    observer.refresh();
    window.addEventListener("focus", observer.refresh);
    return () => {
      active = false;
      stop();
      observer.stop();
      window.removeEventListener("focus", observer.refresh);
    };
  }, [refreshPages]);

  const me = getUser()?.chatUserId ?? getUser()?.uid;
  const needle = query.trim().toLowerCase();
  const shownChats = useMemo(() => chats.filter((c) => peerOf(c, me).name.toLowerCase().includes(needle)), [chats, me, needle]);
  const shownPeople = useMemo(() => people.filter((p) => p.display_name.toLowerCase().includes(needle)), [people, needle]);
  const waiting = chats.filter((c) => c.request_status === "requested").length;
  // With no chats and one person to ask, open them straight away rather than an empty pane.
  const person = picked?.kind === "person" ? people.find((p) => p.id === picked.id) : !picked && !loading && chats.length === 0 && people.length === 1 ? people[0] : undefined;

  // A person you already talk to opens that chat; a declined one can be asked again.
  function pickPerson(p: ChatProfessional) {
    const existing = chats.find((c) => c.professional_id === p.id && (c.request_status === "requested" || c.request_status === "accepted"));
    setActionProblem("");
    setPicked(existing ? pickChat(existing) : { kind: "person", id: p.id });
  }

  async function sendRequest(p: ChatProfessional) {
    setBusy(`chat:${p.id}`);
    setActionProblem("");
    try {
      const conversation = await requestChat(p.id);
      await reload();
      setTab("chats");
      setPicked(pickChat(conversation));
    } catch (error) {
      setActionProblem(error instanceof Error ? error.message : "Could not send the chat request.");
    } finally {
      setBusy("");
    }
  }

  async function call(p: ChatProfessional, type: "audio" | "video", duration: number) {
    setBusy(`${type}:${p.id}`);
    setActionProblem("");
    try {
      const session = await requestServiceCall(p.id, type, duration);
      router.push(`/therapy/voice/${encodeURIComponent(session.service_session_id)}`);
    } catch (error) {
      setActionProblem(error instanceof Error ? error.message : "Could not request a call.");
      setBusy("");
    }
  }

  const tabs: { id: Tab; label: string; count: number; icon: typeof MessageSquare }[] = [
    { id: "chats", label: "Chats", count: waiting, icon: MessageSquare },
    { id: "people", label: "People", count: 0, icon: UserRound },
  ];

  return (
    <div data-fill className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col gap-3 px-4 py-3 max-md:overflow-y-auto md:overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-baseline gap-x-4 gap-y-1 rounded-2xl border border-border bg-card px-4 py-2.5">
        <h1 className="text-xl font-semibold">Friends</h1>
        <p className="text-xs text-muted-foreground max-md:hidden">Chat with approved companions and therapists. They accept before you can message.</p>
      </div>
      <Offline online={online} />
      <div className="grid h-full flex-1 max-md:max-h-[75dvh] grid-rows-[minmax(0,1fr)] overflow-hidden rounded-2xl border border-border bg-card md:grid-cols-[minmax(320px,400px)_1fr]">
        <aside aria-label="Chats and people" className={`h-full min-h-0 flex-col overflow-hidden border-border md:flex md:border-r ${picked ? "hidden" : "flex"}`}>
          <div className="shrink-0 space-y-2.5 border-b border-border bg-card px-3 pt-3 pb-2.5">
            <div role="tablist" aria-label="Chats or people" className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
              {tabs.map(({ id, label, count, icon: Icon }) => (
                <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => setTab(id)} className={tabClass(tab === id)}>
                  <Icon aria-hidden className="size-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                  {count > 0 && <span className="rounded-full bg-pop-sun px-1.5 py-0.5 text-[10px] leading-none font-bold text-pop-ink">{count}</span>}
                </button>
              ))}
            </div>
            <label className="relative block">
              <span className="sr-only">Search by name</span>
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name…" className="min-h-9 w-full rounded-xl border border-input bg-background pr-3 pl-9 text-sm placeholder:text-foreground/70" />
            </label>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {tab === "chats" ? (
              <div role="tabpanel" aria-label="Your chats">
                {problem && <p role="alert" className="border-b border-border bg-destructive/10 px-4 py-2.5 text-xs font-bold text-destructive">{problem}</p>}
                {loading ? (
                  <p className="px-4 py-4 text-sm text-muted-foreground">Loading your chats…</p>
                ) : shownChats.length === 0 ? (
                  <p className="px-4 py-4 text-sm text-muted-foreground">
                    {chats.length === 0 ? "No chats yet. Pick someone from People to ask for one." : "No chat matches that name."}
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {shownChats.map((chat) => {
                      const peer = peerOf(chat, me);
                      const on = picked?.kind === "chat" && picked.id === chat.id;
                      return (
                        <li key={chat.id}>
                          <button type="button" onClick={() => setPicked(pickChat(chat))} aria-current={on ? "true" : undefined} className={rowClass(on)}>
                            <Avatar id={peer.id} name={peer.name} className="size-10 text-sm" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-bold">{peer.name}</span>
                              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                {chat.request_status === "requested" && <span aria-hidden className="size-2 shrink-0 rounded-full bg-pop-sun" />}
                                {STATUS[chat.request_status]}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            ) : (
              <div role="tabpanel" aria-label="People to chat with">
                {peopleProblem && <p role="alert" className="border-b border-border bg-destructive/10 px-4 py-2.5 text-xs font-bold text-destructive">{peopleProblem}</p>}
                {shownPeople.length === 0 ? (
                  <p className="px-4 py-4 text-sm text-muted-foreground">{people.length === 0 && !peopleProblem ? "No approved professionals are available yet." : "No one matches that name."}</p>
                ) : (
                  <ul className="divide-y divide-border">
                    {shownPeople.map((p) => {
                      const on = picked?.kind === "person" && picked.id === p.id;
                      const free = p.presence_status === "online";
                      return (
                        <li key={p.id}>
                          <button type="button" onClick={() => pickPerson(p)} aria-current={on ? "true" : undefined} className={rowClass(on)}>
                            <PersonPhoto person={p} className="size-10 rounded-full text-sm" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-bold">{p.display_name}</span>
                              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                {p.is_therapist ? "Therapist" : "Companion"} ·
                                <span aria-hidden className={`size-2 shrink-0 rounded-full ${free ? "bg-pop-mint" : "bg-input"}`} />
                                {chatPresenceLabel(p.presence_status)}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>
          {tab === "chats" && hasMore && (
            <button type="button" className={ghost} disabled={loadingMore} onClick={() => void loadMore(setProblem)}>Load more chats</button>
          )}
        </aside>

        <section aria-label="Chat window" className={`h-full min-h-0 flex-1 flex-col overflow-hidden bg-muted/20 md:flex ${picked ? "flex" : "hidden"}`}>
          {picked?.kind === "chat" ? (
            <ConversationRoom key={`${picked.id}:${picked.requestedAt}`} conversationId={picked.id} embedded onBack={back} />
          ) : person ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
              <button type="button" onClick={back} className="m-2 flex min-h-11 items-center gap-1.5 self-start px-2 text-sm font-bold md:hidden">
                <ArrowLeft aria-hidden className="size-4" />Back
              </button>
              <PersonSheet key={person.id} as="h2" person={person} busy={busy.endsWith(person.id) ? (busy.split(":")[0] as Way) : ""} problem={actionProblem}
                disabled={!!busy} onWay={(way, duration) => void (way === "chat" ? sendRequest(person) : call(person, way, duration))} />
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-6 py-8 lg:px-10">
              <div>
                <h2 className="text-xl font-semibold">{chats.length ? "Pick a chat, or ask someone new" : "Ask someone to chat"}</h2>
                <p className="mt-1 text-sm text-muted-foreground">Open a chat on the left, or choose a person. They accept before you can message.</p>
              </div>
              {people.length > 0 ? (
                <ul className="stagger grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(15rem,1fr))]">
                  {people.map((p) => (
                    <li key={p.id} className="rounded-2xl border border-border bg-card lg:border-0 lg:bg-transparent">
                      <PersonCard person={p}>
                        <button type="button" className={`${ghost} min-h-11 w-auto flex-1 px-4 text-sm`} aria-label={`Choose ${p.display_name}`} onClick={() => { setTab("people"); pickPerson(p); }}>Choose</button>
                      </PersonCard>
                    </li>
                  ))}
                </ul>
              ) : (
                <button type="button" className={`${ghost} self-start`} onClick={() => setTab("people")}>Find people</button>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
