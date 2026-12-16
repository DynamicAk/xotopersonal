"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { MessageSquare, Phone, Search, Video } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ConversationRoom } from "@/components/companions/ConversationRoom";
import { Avatar } from "@/components/shared/ui";
import { useLiveSessions } from "@/hooks/useLiveSessions";
import { useNow } from "@/hooks/useNow";
import { useOnline } from "@/hooks/useOnline";
import { usePhoneBack } from "@/hooks/usePhoneBack";
import { backend, type LiveSession } from "@/services/backend";
import {
  listChatConversations,
  listenForChatRequests,
  listenForVoiceCallEvents,
  respondToChatRequest,
  type ChatConversation,
} from "@/services/chat";
import { LIVE_SESSION_LABEL, requestError, requestSeconds } from "@/services/liveSessions";
import { respondToVoiceCall } from "@/services/rtc";
import { clock } from "@/services/sessions";

type LeftTab = "chats" | "voice" | "video";

function formatShortTime(value: string): string {
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function SessionTimer({ expiresAt }: { expiresAt: string | null }) {
  const now = useNow(!!expiresAt);
  if (!expiresAt) return null;
  const left = requestSeconds(expiresAt, now);
  return <span>{left > 0 ? `${clock(left)} left` : "Expired"}</span>;
}

export function ProChatWorkspace() {
  const router = useRouter();
  const online = useOnline();
  const [tab, setTab] = useState<LeftTab>("chats");
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [selectedChat, setSelectedChat] = useState<Pick<ChatConversation, "id" | "requested_at"> | null>(null);
  const selectedId = selectedChat?.id;
  const backFromChat = usePhoneBack(!!selectedId, () => setSelectedChat(null));
  const [query, setQuery] = useState("");
  const [loadingChats, setLoadingChats] = useState(true);
  const [chatProblem, setChatProblem] = useState("");
  const [busyChatId, setBusyChatId] = useState("");
  const [sessionProblem, setSessionProblem] = useState("");
  const [busySessionId, setBusySessionId] = useState("");

  const {
    items: sessionItems,
    error: sessionsError,
    refresh: refreshSessions,
    updateStatus: updateSessionStatus,
  } = useLiveSessions();

  const refreshChats = useCallback(async () => {
    try {
      const items = await listChatConversations();
      setConversations(items);
      setChatProblem("");
    } catch (error) {
      setChatProblem(error instanceof Error ? error.message : "Could not load chat requests.");
    } finally {
      setLoadingChats(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const reload = () => {
      void listChatConversations().then(
        (items) => {
          if (!active) return;
          setConversations(items);
          setChatProblem("");
          setLoadingChats(false);
        },
        (error: unknown) => {
          if (!active) return;
          setChatProblem(error instanceof Error ? error.message : "Could not load chat requests.");
          setLoadingChats(false);
        },
      );
    };
    reload();
    const stopChatSocket = listenForChatRequests(
      reload,
      (error) => active && setChatProblem(error.message),
    );
    const stopVoiceSocket = listenForVoiceCallEvents({
      onRequest: () => refreshSessions(),
      onStatus: () => refreshSessions(),
      onError: (error) => {
        if (active) setSessionProblem(error.message);
      },
    });
    const interval = window.setInterval(reload, 30_000);
    return () => {
      active = false;
      stopChatSocket();
      stopVoiceSocket();
      window.clearInterval(interval);
    };
  }, [refreshSessions]);

  async function answerChat(conversation: ChatConversation, accept: boolean) {
    setBusyChatId(conversation.id);
    setChatProblem("");
    try {
      const updated = await respondToChatRequest(conversation, accept);
      setConversations((current) => {
        if (!accept) return current.filter((item) => item.id !== conversation.id);
        const others = current.filter((item) => item.id !== conversation.id);
        return [
          ...others.filter((item) => item.request_status === "requested"),
          updated,
          ...others.filter((item) => item.request_status !== "requested"),
        ];
      });
      if (accept) {
        setSelectedChat(updated);
      } else if (selectedId === conversation.id) {
        setSelectedChat(null);
      }
    } catch (error) {
      setChatProblem(error instanceof Error ? error.message : "Could not update this request.");
      void refreshChats();
    } finally {
      setBusyChatId("");
    }
  }

  async function answerVoice(session: LiveSession, accept: boolean) {
    setBusySessionId(session.service_session_id);
    setSessionProblem("");
    try {
      const updated = await respondToVoiceCall(session.service_session_id, accept);
      updateSessionStatus(session.service_session_id, updated.status as LiveSession["status"]);
      if (accept) {
        router.push(`/therapy/voice/${encodeURIComponent(updated.service_session_id)}`);
      }
    } catch (error) {
      setSessionProblem(error instanceof Error ? error.message : "Could not update this voice request.");
    } finally {
      setBusySessionId("");
      refreshSessions();
    }
  }

  async function answerVideo(session: LiveSession, action: "accept" | "reject" | "cancel") {
    setBusySessionId(session.service_session_id);
    setSessionProblem("");
    try {
      const result = await backend.answerSession(session.service_session_id, action);
      updateSessionStatus(session.service_session_id, result.status);
      if (action === "accept") {
        router.push(`/therapy/voice/${encodeURIComponent(session.service_session_id)}`);
      }
    } catch (error) {
      setSessionProblem(requestError(error));
    } finally {
      setBusySessionId("");
      refreshSessions();
    }
  }

  async function cancelVoice(sessionId: string) {
    setBusySessionId(sessionId);
    setSessionProblem("");
    try {
      const result = await backend.answerSession(sessionId, "cancel");
      updateSessionStatus(sessionId, result.status);
    } catch (error) {
      setSessionProblem(requestError(error));
    } finally {
      setBusySessionId("");
      refreshSessions();
    }
  }

  const normalizedQuery = query.trim().toLowerCase();

  const filteredChats = useMemo(() => {
    if (!normalizedQuery) return conversations;
    return conversations.filter((item) =>
      (item.requester_name ?? "Member").toLowerCase().includes(normalizedQuery),
    );
  }, [conversations, normalizedQuery]);

  const pendingChats = useMemo(
    () => filteredChats.filter((item) => item.request_status === "requested"),
    [filteredChats],
  );
  const activeChats = useMemo(
    () => filteredChats.filter((item) => item.request_status === "accepted"),
    [filteredChats],
  );

  const openVoiceSessions = useMemo(() => {
    const list = (sessionItems ?? []).filter(
      (item) =>
        item.session_type === "audio" &&
        (item.status === "requested" || item.status === "accepted" || item.status === "active"),
    );
    if (!normalizedQuery) return list;
    return list.filter((item) =>
      (item.client_name_snapshot ?? "Member").toLowerCase().includes(normalizedQuery),
    );
  }, [sessionItems, normalizedQuery]);

  const openVideoSessions = useMemo(() => {
    const list = (sessionItems ?? []).filter(
      (item) =>
        item.session_type === "video" &&
        (item.status === "requested" || item.status === "accepted" || item.status === "active"),
    );
    if (!normalizedQuery) return list;
    return list.filter((item) =>
      (item.client_name_snapshot ?? "Member").toLowerCase().includes(normalizedQuery),
    );
  }, [sessionItems, normalizedQuery]);

  const counts = useMemo(
    () => ({
      chats: conversations.filter((item) => item.request_status === "requested").length,
      voice: (sessionItems ?? []).filter(
        (item) => item.session_type === "audio" && item.status === "requested",
      ).length,
      video: (sessionItems ?? []).filter(
        (item) => item.session_type === "video" && item.status === "requested",
      ).length,
    }),
    [conversations, sessionItems],
  );

  const voicePending = openVoiceSessions.filter((item) => item.status === "requested");
  const voiceActive = openVoiceSessions.filter((item) => item.status !== "requested");
  const videoPending = openVideoSessions.filter((item) => item.status === "requested");
  const videoActive = openVideoSessions.filter((item) => item.status !== "requested");

  const tabs: { id: LeftTab; label: string; count: number; icon: typeof MessageSquare }[] = [
    { id: "chats", label: "Chats", count: counts.chats, icon: MessageSquare },
    { id: "voice", label: "Voice", count: counts.voice, icon: Phone },
    { id: "video", label: "Video", count: counts.video, icon: Video },
  ];

  const activeProblem = tab === "chats" ? chatProblem : sessionProblem || sessionsError;

  return (
    <div className="grid min-h-0 flex-1 max-md:max-h-[75dvh] grid-rows-[minmax(0,1fr)] overflow-hidden rounded-2xl border border-border bg-card md:grid-cols-[minmax(320px,400px)_1fr]">
      {/* Left vertical pane: 3 tabs + scrollable requests/chats */}
      <aside
        aria-label="Requests and chats"
        className={`h-full min-h-0 flex-col overflow-hidden border-border md:flex md:border-r ${
          selectedId ? "hidden" : "flex"
        }`}
      >
        <div className="shrink-0 space-y-2.5 border-b border-border bg-card px-3 pt-3 pb-2.5">
          <div role="tablist" aria-label="Request types" className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
            {tabs.map(({ id, label, count, icon: Icon }) => {
              const selected = tab === id;
              return (
                <button
                  key={id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => setTab(id)}
                  className={`flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-bold transition-colors ${
                    selected
                      ? "bg-card text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon aria-hidden className="size-3.5 shrink-0" />
                  <span className="truncate">{label}</span>
                  {count > 0 && (
                    <span className="rounded-full bg-pop-sun px-1.5 py-0.5 text-[10px] leading-none font-bold text-pop-ink">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <label className="relative block">
            <span className="sr-only">Search by member name</span>
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search member name…"
              className="min-h-9 w-full rounded-xl border border-input bg-background pr-3 pl-9 text-sm placeholder:text-foreground/70"
            />
          </label>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {activeProblem && (
            <p role="alert" className="border-b border-border bg-destructive/10 px-4 py-2.5 text-xs font-bold text-destructive">
              {activeProblem}
            </p>
          )}

          {tab === "chats" && (
            <div role="tabpanel" aria-label="Chat requests">
              <section aria-labelledby="chat-requests-heading" className="border-b border-border">
                <div className="bg-muted/40 px-4 py-2">
                  <h2 id="chat-requests-heading" className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    New chat requests ({pendingChats.length})
                  </h2>
                </div>
                {loadingChats && conversations.length === 0 ? (
                  <p className="px-4 py-4 text-sm text-muted-foreground">Loading chat requests…</p>
                ) : pendingChats.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-muted-foreground">
                    New chat requests will appear here.
                  </p>
                ) : (
                  <ul className="divide-y divide-border" aria-live="polite">
                    {pendingChats.map((request) => {
                      const name = request.requester_name ?? "A member";
                      const isBusy = busyChatId === request.id;
                      return (
                        <li key={request.id} className="space-y-2.5 bg-pop-sun/10 px-4 py-3">
                          <div className="flex items-center gap-3">
                            <Avatar id={request.user_id} name={request.requester_name} className="size-10 text-sm" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-bold">{name}</p>
                              <p className="text-xs text-muted-foreground">
                                Wants to chat · {formatShortTime(request.requested_at)}
                              </p>
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={!!busyChatId}
                              onClick={() => void answerChat(request, true)}
                              className="min-h-9 flex-1 rounded-full bg-primary px-3 text-xs font-bold text-primary-foreground disabled:opacity-50"
                            >
                              {isBusy ? "Opening…" : "Accept"}
                            </button>
                            <button
                              type="button"
                              disabled={!!busyChatId}
                              onClick={() => void answerChat(request, false)}
                              className="min-h-9 flex-1 rounded-full border border-input bg-background px-3 text-xs font-bold disabled:opacity-50"
                            >
                              Decline
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              <section aria-labelledby="active-chats-heading">
                <div className="bg-muted/40 px-4 py-2">
                  <h2 id="active-chats-heading" className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Active chats ({activeChats.length})
                  </h2>
                </div>
                {activeChats.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-muted-foreground">
                    Accepted chats stay listed here so you can reply anytime.
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {activeChats.map((chat) => {
                      const name = chat.requester_name ?? "Member";
                      const selected = selectedId === chat.id;
                      return (
                        <li key={chat.id}>
                          <button
                            type="button"
                            onClick={() => setSelectedChat(chat)}
                            aria-current={selected ? "true" : undefined}
                            className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/60 ${
                              selected ? "border-l-4 border-l-primary bg-muted" : ""
                            }`}
                          >
                            <Avatar id={chat.user_id} name={chat.requester_name} className="size-10 text-sm" />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <p className="truncate text-sm font-bold">{name}</p>
                                <span className="shrink-0 text-[11px] text-muted-foreground">
                                  {formatShortTime(chat.requested_at)}
                                </span>
                              </div>
                              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                Chat open
                              </p>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          )}

          {tab === "voice" && (
            <div role="tabpanel" aria-label="Voice requests">
              <section aria-labelledby="voice-requests-heading" className="border-b border-border">
                <div className="bg-muted/40 px-4 py-2">
                  <h2 id="voice-requests-heading" className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Incoming voice requests ({voicePending.length})
                  </h2>
                </div>
                {!sessionItems && !sessionsError ? (
                  <p className="px-4 py-4 text-sm text-muted-foreground">Loading voice requests…</p>
                ) : voicePending.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-muted-foreground">
                    New voice call requests will appear here.
                  </p>
                ) : (
                  <ul className="divide-y divide-border" aria-live="polite">
                    {voicePending.map((request) => {
                      const name = request.client_name_snapshot ?? "A member";
                      const isBusy = busySessionId === request.service_session_id;
                      return (
                        <li key={request.service_session_id} className="space-y-2.5 bg-pop-sun/10 px-4 py-3">
                          <div className="flex items-center gap-3">
                            <Avatar id="" name={request.client_name_snapshot ?? undefined} className="size-10 text-sm" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-bold">{name}</p>
                              <p className="text-xs text-muted-foreground">
                                Audio call · {formatShortTime(request.requested_at)} ·{" "}
                                <SessionTimer expiresAt={request.request_expires_at} />
                              </p>
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={!online || !!busySessionId}
                              onClick={() => void answerVoice(request, true)}
                              className="min-h-9 flex-1 rounded-full bg-primary px-3 text-xs font-bold text-primary-foreground disabled:opacity-50"
                            >
                              {isBusy ? "Joining…" : "Accept and join"}
                            </button>
                            <button
                              type="button"
                              disabled={!online || !!busySessionId}
                              onClick={() => void answerVoice(request, false)}
                              className="min-h-9 flex-1 rounded-full border border-input bg-background px-3 text-xs font-bold disabled:opacity-50"
                            >
                              Decline
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              <section aria-labelledby="active-voice-heading">
                <div className="bg-muted/40 px-4 py-2">
                  <h2 id="active-voice-heading" className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Active &amp; accepted voice calls ({voiceActive.length})
                  </h2>
                </div>
                {voiceActive.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-muted-foreground">
                    Accepted or ongoing voice calls appear here.
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {voiceActive.map((call) => {
                      const name = call.client_name_snapshot ?? "Member";
                      const isBusy = busySessionId === call.service_session_id;
                      return (
                        <li key={call.service_session_id} className="space-y-2.5 px-4 py-3">
                          <div className="flex items-center gap-3">
                            <Avatar id="" name={call.client_name_snapshot ?? undefined} className="size-10 text-sm" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-bold">{name}</p>
                              <p className="text-xs text-muted-foreground">
                                {LIVE_SESSION_LABEL[call.status]} · {formatShortTime(call.requested_at)}
                              </p>
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <Link
                              href={`/therapy/voice/${encodeURIComponent(call.service_session_id)}`}
                              className="flex min-h-9 flex-1 items-center justify-center rounded-full bg-primary px-3 text-xs font-bold text-primary-foreground"
                            >
                              Open call
                            </Link>
                            {call.status === "accepted" && (
                              <button
                                type="button"
                                disabled={!online || !!busySessionId}
                                onClick={() => void cancelVoice(call.service_session_id)}
                                className="min-h-9 rounded-full border border-input bg-background px-3 text-xs font-bold disabled:opacity-50"
                              >
                                {isBusy ? "Cancelling…" : "Cancel"}
                              </button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          )}

          {tab === "video" && (
            <div role="tabpanel" aria-label="Video calls">
              <section aria-labelledby="video-requests-heading" className="border-b border-border">
                <div className="bg-muted/40 px-4 py-2">
                  <h2 id="video-requests-heading" className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Video call requests ({videoPending.length})
                  </h2>
                </div>
                {!sessionItems && !sessionsError ? (
                  <p className="px-4 py-4 text-sm text-muted-foreground">Loading video calls…</p>
                ) : videoPending.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-muted-foreground">
                    New video call requests will appear here.
                  </p>
                ) : (
                  <ul className="divide-y divide-border" aria-live="polite">
                    {videoPending.map((request) => {
                      const name = request.client_name_snapshot ?? "A member";
                      const isBusy = busySessionId === request.service_session_id;
                      return (
                        <li key={request.service_session_id} className="space-y-2.5 bg-pop-sun/10 px-4 py-3">
                          <div className="flex items-center gap-3">
                            <Avatar id="" name={request.client_name_snapshot ?? undefined} className="size-10 text-sm" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-bold">{name}</p>
                              <p className="text-xs text-muted-foreground">
                                Video call · {formatShortTime(request.requested_at)} ·{" "}
                                <SessionTimer expiresAt={request.request_expires_at} />
                              </p>
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={!online || !!busySessionId}
                              onClick={() => void answerVideo(request, "accept")}
                              className="min-h-9 flex-1 rounded-full bg-primary px-3 text-xs font-bold text-primary-foreground disabled:opacity-50"
                            >
                              {isBusy ? "Updating…" : "Accept"}
                            </button>
                            <button
                              type="button"
                              disabled={!online || !!busySessionId}
                              onClick={() => void answerVideo(request, "reject")}
                              className="min-h-9 flex-1 rounded-full border border-input bg-background px-3 text-xs font-bold disabled:opacity-50"
                            >
                              Decline
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>

              <section aria-labelledby="active-video-heading">
                <div className="bg-muted/40 px-4 py-2">
                  <h2 id="active-video-heading" className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                    Accepted video calls ({videoActive.length})
                  </h2>
                </div>
                {videoActive.length === 0 ? (
                  <p className="px-4 py-3 text-xs text-muted-foreground">
                    Accepted video calls appear here.
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {videoActive.map((call) => {
                      const name = call.client_name_snapshot ?? "Member";
                      const isBusy = busySessionId === call.service_session_id;
                      return (
                        <li key={call.service_session_id} className="space-y-2 px-4 py-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold">{name}</p>
                              <p className="text-xs text-muted-foreground">
                                {LIVE_SESSION_LABEL[call.status]}
                              </p>
                            </div>
                            {call.status === "accepted" && (
                              <button
                                type="button"
                                disabled={!online || !!busySessionId}
                                onClick={() => void answerVideo(call, "cancel")}
                                className="min-h-8 shrink-0 rounded-full border border-input bg-background px-3 text-xs font-bold disabled:opacity-50"
                              >
                                {isBusy ? "Cancelling…" : "Cancel"}
                              </button>
                            )}
                          </div>
                          {(call.status === "accepted" || call.status === "active") && (
                            <Link
                              href={`/therapy/voice/${encodeURIComponent(call.service_session_id)}`}
                              className="flex min-h-9 items-center justify-center rounded-full bg-primary px-3 text-xs font-bold text-primary-foreground"
                            >
                              Open video call
                            </Link>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          )}
        </div>
      </aside>

      {/* Right vertical pane: scrollable WhatsApp-style chat window */}
      <section
        aria-label="Chat window"
        className={`h-full min-h-0 flex-1 flex-col overflow-hidden bg-muted/20 md:flex ${
          selectedId ? "flex" : "hidden"
        }`}
      >
        {selectedChat ? (
          <ConversationRoom
            key={`${selectedChat.id}:${selectedChat.requested_at}`}
            conversationId={selectedChat.id}
            embedded
            onBack={backFromChat}
          />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-12 text-center">
            <span
              aria-hidden
              className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground"
            >
              <MessageSquare className="size-6" />
            </span>
            <h2 className="text-lg font-semibold">Select a chat or accept a request</h2>
            <p className="max-w-sm text-sm text-muted-foreground">
              Choose an active conversation on the left, or accept a new request to open the chat right here.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
