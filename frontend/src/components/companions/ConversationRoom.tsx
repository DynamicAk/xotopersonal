"use client";

import { ArrowLeft, ArrowUp, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Avatar, Loading, page, textLink } from "@/components/shared/ui";
import { useClient } from "@/hooks/useClient";
import {
  connectChat,
  endChatConversation,
  getChatConversation,
  type BackendChatMessage,
  type ChatConnection,
  type ChatConversation,
} from "@/services/chat";
import { CHAT_OPEN, dayLabel, draftOf, keepDraft, markFailed, type RoomMessage, roomStatus, startsGroup, typingSignal, upsertMessage, mergeChatHistory } from "@/services/chat-room";
import { getUser } from "@/services/user";

function messageFromBackend(message: BackendChatMessage): RoomMessage {
  return {
    id: message.message_id,
    sender: message.sender,
    text: message.message,
    createdAt: message.created_at,
  };
}

function formatMessageTime(value: string): string {
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

const ENDED = "Chat ended";

export function ConversationRoom({
  conversationId,
  embedded = false,
  onBack,
}: {
  conversationId: string;
  embedded?: boolean;
  onBack?: () => void;
}) {
  const client = useClient();
  const user = client ? getUser() : null;
  const userId = user?.chatUserId ?? user?.uid;
  const [conversation, setConversation] = useState<ChatConversation | null>(null);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [liveStatus, setStatus] = useState("Connecting");
  const [ended, setEnded] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [ending, setEnding] = useState(false);
  // An ended chat reads as ended whatever the socket reports afterwards (closing it fires "Reconnecting").
  const status = ended ? ENDED : liveStatus;
  const endButton = useRef<HTMLButtonElement>(null);
  const keepButton = useRef<HTMLButtonElement>(null);
  const [peerTyping, setPeerTyping] = useState(false);
  const [draft, setDraft] = useState(() => draftOf(userId, conversationId));
  const [problem, setProblem] = useState("");
  const connection = useRef<ChatConnection | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const olderAnchor = useRef<{ height: number; top: number } | null>(null);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const typing = useRef<ReturnType<typeof typingSignal> | null>(null);

  useEffect(() => {
    if (!client || !userId) return;
    let active = true;
    getChatConversation(conversationId)
      .then((result) => {
        if (!active) return;
        if (!result.participants.includes(userId)) {
          setProblem("This conversation is not available to your account.");
          return;
        }
        setConversation(result);
        if (result.request_status === "ended") setEnded(true);
        if (result.request_status !== "accepted") setStatus(roomStatus(result.request_status) ?? "Connecting");
        setProblem("");
      })
      .catch((error: unknown) => {
        if (active) setProblem(error instanceof Error ? error.message : "Could not open this conversation.");
      });
    return () => { active = false; };
  }, [client, conversationId, userId]);

  useEffect(() => {
    if (!conversation || !userId || ended) return;
    let active = true;
    // Their "stopped typing" can be lost (closed tab, dropped network), so the dots also time out.
    let peerTimer: number | undefined;
    // Until they accept, the server refuses the join: that is expected, not a fault.
    let waiting = conversation.request_status !== "accepted";
    const chat = connectChat(conversationId, userId, {
      onConnectionChange(connected) {
        if (active && !connected && !waiting) setStatus("Reconnecting");
      },
      onOlderChange: setHasOlder,
      onHistory(history) {
        if (!active) return;
        setMessages((current) => mergeChatHistory(current, history.map(messageFromBackend)));
        setProblem("");
      },
      onMessage(message) {
        if (!active) return;
        if (message.sender !== userId) setPeerTyping(false);
        setMessages((current) => mergeChatHistory(current, [messageFromBackend(message)]));
      },
      onStatus(nextStatus) {
        if (!active) return;
        const label = roomStatus(nextStatus);
        if (!label) return;
        waiting = nextStatus === "requested" || nextStatus === "declined" || nextStatus === "ended";
        setStatus(label);
        if (nextStatus === "ended") {
          setEnded(true);
          setPeerTyping(false);
          setConfirming(false);
          setProblem("");
        }
        if (nextStatus === "active") setProblem("");
      },
      onTyping(isTyping) {
        if (!active) return;
        window.clearTimeout(peerTimer);
        setPeerTyping(isTyping);
        if (isTyping) peerTimer = window.setTimeout(() => setPeerTyping(false), 4000);
      },
      onError(error) {
        if (active && !(waiting && error.message === "The chat is not active")) setProblem(error.message);
      },
    }, conversation.requested_at);
    const signal = typingSignal(chat.startTyping, chat.stopTyping);
    typing.current = signal;
    connection.current = chat;
    return () => {
      active = false;
      window.clearTimeout(peerTimer);
      signal.end();
      chat.close();
      if (connection.current === chat) connection.current = null;
    };
  }, [conversation, conversationId, ended, userId]);

  useEffect(() => {
    if (confirming) keepButton.current?.focus();
  }, [confirming]);

  useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    const anchor = olderAnchor.current;
    olderAnchor.current = null;
    if (anchor) element.scrollTop = anchor.top + element.scrollHeight - anchor.height;
    else element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
  }, [messages]);

  // The dots come into view only if the reader is already at the end: never pull them out of older messages.
  useEffect(() => {
    const el = list.current;
    if (peerTyping && el && el.scrollHeight - el.scrollTop - el.clientHeight < 80) el.scrollTo({ top: el.scrollHeight });
  }, [peerTyping]);

  async function loadOlder() {
    const element = list.current;
    if (!element || !connection.current || loadingOlder) return;
    const anchor = { height: element.scrollHeight, top: element.scrollTop };
    olderAnchor.current = anchor;
    setLoadingOlder(true);
    try {
      await connection.current.loadOlder();
    } finally {
      setLoadingOlder(false);
      requestAnimationFrame(() => {
        if (olderAnchor.current === anchor) olderAnchor.current = null;
      });
    }
  }

  // On screen at once; the server's answer settles it. A retry reuses the id, which the server de-duplicates.
  async function deliver(message: RoomMessage) {
    setProblem("");
    setMessages((current) => upsertMessage(current, { ...message, state: "sending" }));
    try {
      if (!connection.current) throw new Error("The chat is not connected yet.");
      const sent = await connection.current.send(message.text, message.id);
      setMessages((current) => mergeChatHistory(current, [messageFromBackend(sent)]));
    } catch (error) {
      setMessages((current) => markFailed(current, message.id));
      setProblem(error instanceof Error ? error.message : "Message could not be sent.");
    }
  }

  function submitMessage() {
    const text = draft.trim();
    if (!text || !userId || ended || ending || status !== CHAT_OPEN) return;
    typing.current?.end();
    setDraft("");
    keepDraft(userId, conversationId, "");
    void deliver({ id: crypto.randomUUID(), sender: userId, text, createdAt: new Date().toISOString() });
  }

  function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitMessage();
  }

  function handleDraftChange(value: string) {
    setDraft(value);
    keepDraft(userId, conversationId, value);
    if (status === CHAT_OPEN) typing.current?.key(!!value.trim());
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Enter that only confirms a word being composed (Hindi and other input methods) must not send.
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submitMessage();
    }
  }

  if (!client) return <Loading label="Opening the chat" />;
  if (!userId) return <p role="alert" className={`${page} text-sm font-bold text-destructive`}>Sign in to open this chat.</p>;

  const peerName = conversation
    ? userId === conversation.user_id
      ? conversation.professional_name ?? "Professional"
      : conversation.requester_name ?? "Member"
    : "Chat";

  const statusText = peerTyping ? "Typing…" : status;
  const door = getUser()?.door;
  const chatList = door === "therapist" ? "/therapy/pro" : door === "companion" ? "/companion/chats" : "/friends/chats";
  const backClass = "flex min-h-11 shrink-0 items-center gap-1 rounded-full border border-border px-2.5 text-xs font-bold hover:bg-muted";
  const backLabel = <><ArrowLeft aria-hidden className="size-4" />Back</>;

  const keepChatting = () => {
    if (ending) return;
    setConfirming(false);
    endButton.current?.focus();
  };

  const endChat = async () => {
    if (!conversation || ending || ended) return;
    setEnding(true);
    setProblem("");
    try {
      await endChatConversation(conversationId, conversation.requested_at);
      setPeerTyping(false);
      setConfirming(false);
      setEnded(true);
      list.current?.focus();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not end the chat. Try again.");
    } finally {
      setEnding(false);
    }
  };

  const content = (
    <>
      <header className="flex shrink-0 items-center gap-2 border-b border-border bg-card px-3 py-3 sm:gap-3 sm:px-4">
        {onBack
          ? <button type="button" className={backClass} onClick={onBack}>{backLabel}</button>
          : <Link href={chatList} className={backClass}>{backLabel}</Link>}
        <Avatar
          id={(conversation && (userId === conversation.user_id ? conversation.professional_id : conversation.user_id)) || ""}
          name={peerName}
          className="size-9 shrink-0 sm:size-11"
        />
        <div className="min-w-0 flex-1">
          <h2 className="line-clamp-2 text-base font-semibold leading-tight wrap-anywhere">{peerName}</h2>
          <p role="status" className="mt-0.5 flex items-center gap-1.5 text-xs">
            {status !== CHAT_OPEN && <span aria-hidden className="inline-block size-2 rounded-full bg-pop-sun" />}
            {statusText}
          </p>
        </div>
        {status === CHAT_OPEN && (
          <button
            ref={endButton}
            type="button"
            onClick={() => setConfirming(true)}
            aria-expanded={confirming}
            aria-controls="end-chat"
            className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-pop-ink px-2.5 text-xs font-bold text-pop-ink hover:bg-muted sm:px-4 sm:text-sm"
          >
            <X aria-hidden className="hidden size-4 sm:block" strokeWidth={2.5} />
            End chat
          </button>
        )}
      </header>
      {confirming && (
        <div
          id="end-chat"
          role="alertdialog"
          aria-label={`End chat with ${peerName}?`}
          onKeyDown={(event) => event.key === "Escape" && keepChatting()}
          className="flex shrink-0 flex-col gap-3 border-b border-border bg-muted px-4 py-3 sm:flex-row sm:items-center sm:justify-between motion-safe:transition-[opacity,translate] motion-safe:duration-200 motion-safe:ease-[cubic-bezier(0.23,1,0.32,1)] starting:-translate-y-1 starting:opacity-0"
        >
          <p className="text-sm font-bold text-balance">End this chat for both people? The member will need to send a new request.</p>
          <div className="flex shrink-0 gap-2">
            <button
              ref={keepButton}
              type="button"
              disabled={ending}
              onClick={keepChatting}
              className="min-h-11 flex-1 rounded-full border border-input bg-background px-5 text-sm font-bold hover:bg-card active:scale-[0.97] motion-safe:transition-[background-color,scale] motion-safe:duration-150 sm:flex-none"
            >
              Keep chatting
            </button>
            <button
              type="button"
              disabled={ending}
              onClick={() => void endChat()}
              className="min-h-11 flex-1 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground hover:bg-primary/90 active:scale-[0.97] motion-safe:transition-[background-color,scale] motion-safe:duration-150 sm:flex-none"
            >
              {ending ? "Ending…" : "End chat"}
            </button>
          </div>
        </div>
      )}
      {problem && <p role="alert" className="shrink-0 bg-destructive/10 px-4 py-2 text-sm font-bold text-destructive">{problem}</p>}
      {ended && conversation && (
        <div className="shrink-0 border-b border-border bg-muted px-4 py-2 text-sm">
          {userId === conversation.user_id
            ? <Link className={textLink} href={`/friends/chat/${encodeURIComponent(conversation.professional_id)}`}>Request a new chat</Link>
            : <p>The member can send a new request to chat again.</p>}
        </div>
      )}
      <ol
        ref={list}
        tabIndex={0}
        aria-label="Messages"
        aria-live="polite"
        className="ring-inside flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain bg-muted/50 px-3 py-4 [scrollbar-color:var(--input)_transparent] [scrollbar-width:thin] sm:px-5"
      >
        {hasOlder && (
          <li className="pb-3 text-center">
            <button type="button" className="text-sm font-semibold underline" disabled={loadingOlder} onClick={() => void loadOlder()}>Load older messages</button>
          </li>
        )}
        {messages.length === 0 && (
          <li className="m-auto max-w-56 text-center text-sm text-balance">
            {status === "Declined" ? "They declined this request." : status === "Waiting for them to accept" ? "You can write once they accept." : "Say hello when you’re ready."}
          </li>
        )}
        {messages.map((message, index) => {
          const mine = message.sender === userId;
          const previous = messages[index - 1];
          const next = messages[index + 1];
          const day = dayLabel(message.createdAt);
          const first = startsGroup(previous, message);
          const last = !next || startsGroup(message, next);
          return (
            <li
              key={message.id}
              className={`flex flex-col first:mt-auto ${first ? "pt-3" : "pt-0.5"} ${mine ? "items-end" : "items-start"} transition-[opacity,translate] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] starting:translate-y-1.5 starting:opacity-0 motion-reduce:transition-none`}
            >
              {day && (!previous || dayLabel(previous.createdAt) !== day) && (
                <p className="mb-3 self-center rounded-full border border-border bg-card px-3 py-1 text-xs font-bold">{day}</p>
              )}
              <p
                className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-[0.9375rem] leading-relaxed whitespace-pre-wrap wrap-anywhere md:max-w-[min(70%,40rem)] ${
                  mine
                    ? `bg-primary text-primary-foreground ${last ? "rounded-br-md" : ""}`
                    : `border border-border bg-card text-card-foreground ${last ? "rounded-bl-md" : ""}`
                } ${message.state === "sending" ? "opacity-70" : ""}`}
              >
                {message.text}
              </p>
              {message.state === "failed" ? (
                <button type="button" onClick={() => void deliver(message)} className="min-h-11 px-1 text-sm font-bold text-destructive underline underline-offset-4">
                  Not sent. Try again
                </button>
              ) : (
                (last || message.state === "sending") && (
                  <p className="px-1 pt-1 text-[11px] text-foreground/70 tabular-nums">
                    {message.state === "sending" ? "Sending…" : formatMessageTime(message.createdAt)}
                  </p>
                )
              )}
            </li>
          );
        })}
        {peerTyping && (
          <li aria-hidden data-typing className="mt-3 flex w-fit shrink-0 gap-1 rounded-2xl rounded-bl-md border border-border bg-card px-4 py-3.5 first:mt-auto">
            {[0, 1, 2].map((i) => <span key={i} className="size-1.5 rounded-full bg-foreground/50 motion-safe:animate-pulse" style={{ animationDelay: `${i * 150}ms` }} />)}
          </li>
        )}
      </ol>
      <form onSubmit={send} className="flex shrink-0 items-end gap-2 border-t border-border bg-card px-3 py-3 sm:px-4">
        <label className="sr-only" htmlFor="chat-message">Message</label>
        <textarea
          id="chat-message"
          value={draft}
          maxLength={5000}
          rows={1}
          disabled={status !== CHAT_OPEN}
          onChange={(event) => handleDraftChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={status === CHAT_OPEN ? "Write a message…" : ended ? "This chat has ended" : "Waiting for the chat"}
          className="field-sizing-content max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-[1.375rem] border border-input bg-background px-4 py-2.5 text-base placeholder:text-foreground/70 disabled:bg-muted md:text-[0.9375rem]"
        />
        <button
          type="submit"
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:bg-muted disabled:text-foreground/40"
          disabled={status !== CHAT_OPEN || !draft.trim()}
          aria-label="Send message"
        >
          <ArrowUp aria-hidden className="size-5" />
        </button>
      </form>
    </>
  );

  if (embedded) {
    return (
      <section data-room className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-card">
        {content}
      </section>
    );
  }

  return (
    <main data-room data-fill className="flex min-h-0 flex-1 flex-col md:px-6 md:py-5">
      <section className="mx-auto flex min-h-0 w-full max-w-3xl lg:max-w-5xl flex-1 flex-col overflow-hidden bg-card md:rounded-3xl md:border md:border-border md:shadow-sm">
        {content}
      </section>
    </main>
  );
}
