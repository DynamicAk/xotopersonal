"use client";

import { ArrowLeft, MessageSquare, Phone, Search, UserRound, Video } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ConversationRoom } from "@/components/companions/ConversationRoom";
import { Avatar, cta, ghost, Offline } from "@/components/shared/ui";
import { useOnline } from "@/hooks/useOnline";
import { useChatProfessionals } from "@/hooks/useChatProfessionals";
import { usePhoneBack } from "@/hooks/usePhoneBack";
import { chatPresenceLabel, listChatConversations, listenForChatRequests, requestChat, type ChatConversation, type ChatProfessional } from "@/services/chat";
import { peerOf } from "@/services/chat-room";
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
  const [chats, setChats] = useState<ChatConversation[]>([]);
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
      setChats(await listChatConversations());
      setProblem("");
    } catch {
      setProblem("Your chats could not be loaded.");
    }
  }, []);

  useEffect(() => {
    let active = true;
    listChatConversations().then(
      (items) => {
        if (!active) return;
        setChats(items);
        // Nobody to talk to yet: start on the people, not an empty list.
        if (items.length === 0) setTab("people");
      },
      () => active && setProblem("Your chats could not be loaded."),
    ).finally(() => active && setLoading(false));
    // An accept or decline arrives over the socket; the interval is the fallback if it drops.
    const stop = listenForChatRequests(() => void reload(), () => {});
    const interval = window.setInterval(() => void reload(), 30_000);
    return () => { active = false; stop(); window.clearInterval(interval); };
  }, [reload]);

  const me = getUser()?.chatUserId ?? getUser()?.uid;
  const needle = query.trim().toLowerCase();
  const shownChats = useMemo(() => chats.filter((c) => peerOf(c, me).name.toLowerCase().includes(needle)), [chats, me, needle]);
  const shownPeople = useMemo(() => people.filter((p) => p.display_name.toLowerCase().includes(needle)), [people, needle]);
  const waiting = chats.filter((c) => c.request_status === "requested").length;
  const person = picked?.kind === "person" ? people.find((p) => p.id === picked.id) : undefined;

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

  async function call(p: ChatProfessional, type: "audio" | "video") {
    setBusy(`${type}:${p.id}`);
    setActionProblem("");
    try {
      const session = await requestServiceCall(p.id, type);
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
                            <Avatar id={p.id} name={p.display_name} className="size-10 text-sm" />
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
        </aside>

        <section aria-label="Chat window" className={`h-full min-h-0 flex-1 flex-col overflow-hidden bg-muted/20 md:flex ${picked ? "flex" : "hidden"}`}>
          {picked?.kind === "chat" ? (
            <ConversationRoom key={`${picked.id}:${picked.requestedAt}`} conversationId={picked.id} embedded onBack={back} />
          ) : person ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
              <button type="button" onClick={back} className="m-2 flex min-h-11 items-center gap-1.5 self-start px-2 text-sm font-bold md:hidden">
                <ArrowLeft aria-hidden className="size-4" />Back
              </button>
              <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 py-10 text-center">
                <Avatar id={person.id} name={person.display_name} className="size-20" />
                <div>
                  <p className="text-sm text-muted-foreground">{person.is_therapist ? "Therapist" : "Companion"}</p>
                  <h2 className="text-2xl font-semibold wrap-anywhere">{person.display_name}</h2>
                </div>
                <p className="max-w-sm text-sm text-muted-foreground">Send a request to start a private chat. They must accept before messaging is enabled.</p>
                {actionProblem && <p role="alert" className="text-sm font-bold text-destructive">{actionProblem}</p>}
                <div className="flex flex-wrap justify-center gap-2">
                  <button type="button" className={`${cta} min-h-11 px-5 text-sm`} disabled={!!busy} onClick={() => void sendRequest(person)}>
                    <MessageSquare aria-hidden className="size-4" />{busy === `chat:${person.id}` ? "Sending request…" : "Request a chat"}
                  </button>
                  {person.audio_call_enabled && (
                    <button type="button" className={`${ghost} min-h-11 px-5 text-sm`} disabled={!!busy} onClick={() => void call(person, "audio")}>
                      <Phone aria-hidden className="size-4" />{busy === `audio:${person.id}` ? "Sending…" : "Voice"}
                    </button>
                  )}
                  {person.video_call_enabled && (
                    <button type="button" className={`${ghost} min-h-11 px-5 text-sm`} disabled={!!busy} onClick={() => void call(person, "video")}>
                      <Video aria-hidden className="size-4" />{busy === `video:${person.id}` ? "Sending…" : "Video"}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-12 text-center">
              <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground"><MessageSquare className="size-6" /></span>
              <h2 className="text-lg font-semibold">Pick a chat or someone new</h2>
              <p className="max-w-sm text-sm text-muted-foreground">Open a chat on the left and it appears here, or choose someone under People to ask for a chat.</p>
              <button type="button" className={ghost} onClick={() => setTab("people")}>Find people</button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
