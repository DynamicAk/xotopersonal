"use client";

import { ArrowLeft, ArrowUp } from "lucide-react";
import { AnimatePresence, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ReportButton } from "@/components/shared/ReportButton";
import { cta, ghost, Loading, Offline } from "@/components/shared/ui";
import { useClient } from "@/hooks/useClient";
import { useOnline } from "@/hooks/useOnline";
import { connectChat, listChatProfessionals, requestChat, type BackendChatMessage, type ChatConnection } from "@/services/chat";
import { balance as readBalance, block, blockedIds, confirmAdult, dropChat, FREE_SECONDS, getCompanion, isAdult, leftLabel, markMet, meter, meterRuns, MIN_START_MINUTES, resumeBalance, saveChat, savedChat, settle, spendStart, startArmed, startProblem, topicStarter, topUp, type Companion, type Msg, portrait } from "@/services/companions";
import { compareChatPosition } from "@/services/chat-room";
import { write } from "@/services/storage";
import { getUser } from "@/services/user";
import { AdultCheck } from "./AdultCheck";
import { Backdrop } from "./Backdrop";
import { PeekRating } from "@/components/ui/peek-rating";
import { TopUpChips } from "./TopUp";
import "@/app/companions.css";

type Phase = "asking" | "declined" | "live" | "ended";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const EMPTY_MESSAGES: Msg[] = [];

function fromBackendMessage(message: BackendChatMessage, currentUserId: string): Msg {
  return {
    id: message.message_id,
    from: message.sender === currentUserId ? "me" : "them",
    text: message.message,
    createdAt: message.created_at,
    status: message.status,
    isDeleted: message.is_deleted,
  };
}

function mergeMessages(existing: Msg[], incoming: Msg[]): Msg[] {
  const messages = new Map(existing.map((message) => [message.id, message]));
  incoming.forEach((message) => messages.set(message.id, message));
  return [...messages.values()].sort((first, second) => {
    if (!first.createdAt || !second.createdAt) return 0;
    return compareChatPosition(first.createdAt, String(first.id), second.createdAt, String(second.id));
  });
}

// Each phase replaces the whole screen, so its heading takes focus. Module-level, so it runs on mount only.
const focusHere = (el: HTMLElement | null) => el?.focus({ preventScroll: true });
const heading = "display text-3xl font-semibold outline-none!";

export function ChatRoom({ c: initialCompanion }: { c: Companion }) {
  const client = useClient();
  const online = useOnline();
  const reduce = useReducedMotion();
  // A chat left open in this tab comes back, paused, instead of asking again.
  const [kept] = useState(() => {
    const s = savedChat();
    return s?.id === initialCompanion.id && !blockedIds().includes(initialCompanion.id) ? s : null;
  });
  const [stage, setPhase] = useState<Phase>(kept ? "live" : "asking");
  const [seconds, setSeconds] = useState(kept?.seconds ?? 0);
  const [held, setHeld] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [messageState, setMessageState] = useState<{
    conversationId: string | null;
    messages: Msg[];
  }>({ conversationId: null, messages: [] });
  const [typing, setTyping] = useState(false);
  const [chatError, setChatError] = useState("");
  const [chatStatus, setChatStatus] = useState("");
  const [connectionState, setConnectionState] = useState<{
    conversationId: string | null;
    connected: boolean;
  }>({ conversationId: null, connected: false });
  const [sendingConversationId, setSendingConversationId] = useState<string | null>(null);
  const [conversationState, setConversationState] = useState<{
    userId: string;
    peerId: string;
    conversationId: string;
  } | null>(null);
  const [rating, setRating] = useState(0);
  const [draft, setDraft] = useState<string | null>(kept?.draft ?? null); // null until the person, or a kept chat, has set it
  const [ticked, setTicked] = useState(false);
  const [startBalance, setStartBalance] = useState(() => (kept ? resumeBalance(kept.paid) : 0));
  // Whether this visit came from a Start button. Anything else asks for one.
  const [armed, setArmed] = useState(() => typeof window !== "undefined" && startArmed(initialCompanion.id));
  const [stopped, setStopped] = useState(!!kept); // back from elsewhere, or topped up while paused: billing waits for Resume
  const paid = useRef(kept?.paid ?? 0);
  const list = useRef<HTMLOListElement>(null);
  const olderAnchor = useRef<{ height: number; top: number } | null>(null);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const chatConnection = useRef<ChatConnection | null>(null);
  const pendingMessage = useRef<{
    conversationId: string;
    text: string;
    messageId: string;
  } | null>(null);
  const typingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const c = initialCompanion;
  const currentUser = getUser();
  const selectedUserId = currentUser?.chatUserId ?? "";
  const isCompanionSession = currentUser?.role === "companion";
  const chatPartnerName = c.name;
  const conversationId =
    conversationState?.userId === selectedUserId &&
    !!conversationState.peerId
      ? conversationState.conversationId
      : null;
  const msgs = useMemo(
    () =>
      messageState.conversationId === conversationId
        ? messageState.messages
        : EMPTY_MESSAGES,
    [messageState.conversationId, messageState.messages, conversationId],
  );
  const chatConnected =
    connectionState.conversationId === conversationId &&
    connectionState.connected &&
    chatStatus === "active";
  const sending = sendingConversationId === conversationId;

  const phase: Phase = stage;
  const bill = meter(seconds, c.ratePerMin, startBalance);
  // A topic picked on the price sheet only fills the box; the person still presses Send. Read when live: during the
  // navigation that mounts this page the address has not changed yet.
  const text = draft ?? (phase === "live" ? topicStarter(c, new URLSearchParams(window.location.search).get("topic")) : "");
  const running =
    phase === "live" &&
    chatConnected &&
    meterRuns({ live: true, paused: bill.paused, online, held: held || blocking || stopped });
  // A direct link must pass the same checks as the price sheet, and still needs a Start.
  const problem =
    client && phase === "asking" && !isCompanionSession
      ? startProblem(c, readBalance(), blockedIds()) ?? (armed ? null : "unstarted")
      : null;

  useEffect(() => {
    if (!client) return;
    if (isCompanionSession) return;
    const resumeKeptChat = phase === "live" && !!kept;
    if (
      !selectedUserId ||
      (!resumeKeptChat && (phase !== "asking" || problem || !armed)) ||
      conversationState
    ) return;
    let active = true;
    listChatProfessionals()
      .then((professionals) => {
        const peer = professionals.find(
          (professional) => professional.companion_id === initialCompanion.id,
        );
        if (!peer) throw new Error("This companion is not linked to an approved chat profile yet.");
        return requestChat(peer.id).then((conversation) => ({ conversation, peerId: peer.id }));
      })
      .then(({ conversation, peerId }) => {
        if (!active) return;
        setConversationState({
          userId: selectedUserId,
          peerId,
          conversationId: conversation.id,
        });
        setChatStatus(conversation.request_status);
        if (conversation.request_status === "accepted") setPhase("live");
        else if (conversation.request_status === "declined") setPhase("declined");
        else setPhase("asking");
        setChatError("");
      })
      .catch((error: unknown) => {
        if (active) {
          setChatError(
            error instanceof Error
              ? error.message
              : "Could not send the chat request.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, [client, isCompanionSession, selectedUserId, phase, problem, armed, conversationState, initialCompanion.id, kept]);

  useEffect(() => {
    if (
      !client ||
      !conversationId ||
      !selectedUserId
    ) {
      return;
    }

    let active = true;
    const connection = connectChat(
      conversationId,
      selectedUserId,
      {
        onConnectionChange(connected) {
          if (active) {
            setConnectionState({ conversationId, connected });
            if (connected) setChatError("");
            else setTyping(false);
          }
        },
        onOlderChange(hasMore) { if (active) setHasOlder(hasMore); },
        onHistory(messages) {
          if (active) {
            const incoming = messages.map((message) =>
              fromBackendMessage(message, selectedUserId),
            );
            setMessageState((state) => ({
              conversationId,
              messages: mergeMessages(
                state.conversationId === conversationId ? state.messages : [],
                incoming,
              ),
            }));
          }
        },
        onMessage(message) {
          if (active) {
            setMessageState((state) => ({
              conversationId,
              messages: mergeMessages(
                state.conversationId === conversationId ? state.messages : [],
                [fromBackendMessage(message, selectedUserId)],
              ),
            }));
          }
        },
        onStatus(status) {
          if (!active) return;
          setChatStatus(status);
          if (status === "accepted" || status === "active") {
            setStartBalance(readBalance());
            markMet(c.id);
            setPhase("live");
          }
          if (status === "declined") setPhase("declined");
        },
        onTyping(isTyping) {
          if (active) setTyping(isTyping);
        },
        onError(error) {
          if (active) setChatError(error.message);
        },
      },
    );
    chatConnection.current = connection;

    return () => {
      active = false;
      connection.close();
      if (chatConnection.current === connection) {
        chatConnection.current = null;
      }
      if (typingTimeout.current) {
        clearTimeout(typingTimeout.current);
        typingTimeout.current = null;
      }
    };
  }, [client, conversationId, selectedUserId, c.id]);

  useEffect(() => {
    if (armed) spendStart(c.id);
  }, [armed, c.id]);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [running]);

  // Money leaves the wallet as each minute starts, so closing, reloading or navigating away cannot dodge it.
  useEffect(() => {
    paid.current = settle(bill.spent, paid.current);
  }, [bill.spent]);

  // The chat stays in this tab until it ends. Declared after settle, so `paid` is current when it is saved.
  useEffect(() => {
    if (phase === "live") saveChat({ id: c.id, seconds, paid: paid.current, msgs, draft: text });
  }, [phase, c.id, seconds, bill.spent, msgs, text]);

  // Only the message list scrolls; the meter and safety actions stay put.
  useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    const anchor = olderAnchor.current;
    olderAnchor.current = null;
    if (anchor) element.scrollTop = anchor.top + element.scrollHeight - anchor.height;
    else element.scrollTo({ top: element.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }, [msgs, typing, reduce]);

  async function loadOlder() {
    const element = list.current;
    const connection = chatConnection.current;
    if (!element || !connection || loadingOlder) return;
    const anchor = { height: element.scrollHeight, top: element.scrollTop };
    olderAnchor.current = anchor;
    setLoadingOlder(true);
    try {
      await connection.loadOlder();
    } finally {
      setLoadingOlder(false);
      requestAnimationFrame(() => {
        if (olderAnchor.current === anchor) olderAnchor.current = null;
      });
    }
  }

  async function send(text: string): Promise<boolean> {
    const connection = chatConnection.current;
    if (!connection || !chatConnected || !conversationId) {
      setChatError("The chat is not connected yet.");
      return false;
    }

    const sentConversationId = conversationId;
    const senderId = selectedUserId;
    const pending = pendingMessage.current;
    const messageId =
      pending?.conversationId === sentConversationId && pending.text === text
        ? pending.messageId
        : crypto.randomUUID();
    pendingMessage.current = {
      conversationId: sentConversationId,
      text,
      messageId,
    };
    setSendingConversationId(sentConversationId);
    setChatError("");
    try {
      const sentMessage = await connection.send(text, messageId);
      setMessageState((state) => ({
        conversationId: sentMessage.conversation_id,
        messages: mergeMessages(
          state.conversationId === sentMessage.conversation_id
            ? state.messages
            : [],
          [fromBackendMessage(sentMessage, senderId)],
        ),
      }));
      if (pendingMessage.current?.messageId === messageId) {
        pendingMessage.current = null;
      }
      connection.stopTyping();
      return true;
    } catch (error) {
      setChatError(
        error instanceof Error ? error.message : "Message could not be sent.",
      );
      return false;
    } finally {
      setSendingConversationId((currentConversationId) =>
        currentConversationId === sentConversationId ? null : currentConversationId,
      );
    }
  }

  function handleTyping(hasText: boolean) {
    const connection = chatConnection.current;
    if (!connection) return;
    if (typingTimeout.current) clearTimeout(typingTimeout.current);
    if (!hasText) {
      connection.stopTyping();
      return;
    }

    connection.startTyping();
    typingTimeout.current = setTimeout(() => {
      connection.stopTyping();
      typingTimeout.current = null;
    }, 1200);
  }

  const end = () => {
    dropChat();
    setPhase("ended");
  };

  function blockThem() {
    block(c.id);
    setBlocked(true);
    end();
  }

  const addMoney = (amount: number) => {
    if (bill.paused) setStopped(true);
    topUp(amount);
    setStartBalance((b) => b + amount);
  };

  if (!client) return <Loading label="Opening the chat" />;
  if (isCompanionSession) {
    return (
      <main data-room className="flex flex-1 items-center">
        <Centre>
          <h1 className={heading}>Your chat requests live in your inbox</h1>
          <p className="text-sm text-muted-foreground">Open an accepted request from Chats to join the conversation.</p>
          <Link className={cta} href="/companion/chats">Open Chats</Link>
        </Centre>
      </main>
    );
  }

  const waiting = savedChat();
  const other = waiting && waiting.id !== c.id ? getCompanion(waiting.id) : undefined; // starting here would end it
  const adult = isAdult();

  const safety = { c, blocking, setBlocking, setHeld, onEnd: end, onBlock: blockThem };
  const meterProps = { bill, seconds, rate: c.ratePerMin, running, onAdd: addMoney, onResume: stopped && !bill.paused ? () => { setStopped(false); setTimeout(() => document.getElementById("msg")?.focus()); } : undefined };

  return (
    <main data-mood={c.mood} data-room className="relative isolate flex min-h-96 flex-1 flex-col">
      <Backdrop mood="all" />
      <AnimatePresence mode="wait" initial={false}>
        {problem && (
          <Centre key={problem}>
            <Portrait c={c} />
            <h1 ref={focusHere} tabIndex={-1} className={heading}>
              {problem === "short" ? `Add money to chat with ${c.name}` : problem === "away" ? `${c.name} is away` : problem === "blocked" ? `You blocked ${c.name}` : `Chat with ${c.name}`}
            </h1>
            {problem === "short" ? (
              <>
                <p className="text-sm">
                  ₹{c.ratePerMin}/min, first minute free. Starting needs ₹{c.ratePerMin * MIN_START_MINUTES}; your wallet has ₹{readBalance()}.
                </p>
                <TopUpChips onAdd={(amount) => { setArmed(false); setStartBalance(topUp(amount)); }} />
                <p className="text-xs text-muted-foreground">Friendly, non-sexual chat only.</p>
                <ReportButton subject={c.name} />
              </>
            ) : problem === "unstarted" ? (
              <>
                <p className="text-sm">Text chat. Nothing starts until you press Start. Your wallet has ₹{readBalance()}.</p>
                {other && (
                  <>
                    <p className="text-sm font-bold">Starting this ends your paused chat with {other.name}. Nothing more is charged for it.</p>
                    <Link href={`/friends/chat/${other.id}`} className={ghost}>Return to your chat with {other.name}</Link>
                  </>
                )}
                {!adult && <AdultCheck checked={ticked} onChange={setTicked} />}
                <button type="button" disabled={!adult && !ticked} onClick={() => { confirmAdult(); setArmed(true); }} className={cta}>Start chat · ₹{c.ratePerMin}/min, first minute free</button>
                <p className="text-xs text-muted-foreground">Friendly, non-sexual chat only.</p>
                <ReportButton subject={c.name} />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Opening this page charges nothing.</p>
            )}
            <Link href="/friends" className={ghost}>Back to the deck</Link>
          </Centre>
        )}
        {phase === "asking" && !problem && (
          <Centre key="asking">
            <Portrait c={c} waiting />
            <h1 ref={focusHere} tabIndex={-1} className={heading}>Asking {c.name}…</h1>
            <p className="text-lg font-bold text-[var(--mood-ink)]">We’ll let you know when they respond.</p>
            {chatError && <p role="alert" className="text-sm font-bold text-destructive">{chatError}</p>}
            <p className="text-sm text-muted-foreground">The meter starts only if {c.name} accepts.</p>
            <Offline online={online} />
            <Link href="/friends" className={ghost}>Cancel</Link>
          </Centre>
        )}
        {phase === "declined" && (
          <Centre key="declined">
            <Portrait c={c} />
            <h1 ref={focusHere} tabIndex={-1} className={heading}>{c.name} couldn’t take this one</h1>
            <p className="text-sm text-muted-foreground">Nothing was charged.</p>
            <Link href="/friends" className={cta}>Back to the deck</Link>
          </Centre>
        )}
        {phase === "live" && (
          <m.div key="live" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 mx-auto flex w-full max-w-5xl flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] lg:grid-rows-[minmax(0,1fr)] lg:gap-6 lg:p-6">
            <section aria-label={`Chat with ${chatPartnerName}`} className="flex min-h-0 min-w-0 flex-1 flex-col bg-white/30 lg:rounded-3xl lg:bg-white">
              <header className="flex items-center gap-3 border-b border-border/70 px-4 py-3">
                <Link href={isCompanionSession ? "/companion/chats" : "/friends"} className="flex min-h-11 shrink-0 items-center gap-1 rounded-full border border-border px-2.5 text-sm font-bold hover:bg-muted">
                  <ArrowLeft aria-hidden className="size-4" />Back
                </Link>
                <span className="relative size-10 overflow-hidden rounded-full bg-[var(--mood-soft)]"><Image src={portrait(c.id)} alt="" fill sizes="40px" /></span>
                <div className="min-w-0 flex-1">
                  <h1 ref={focusHere} tabIndex={-1} className="font-bold outline-none!">{chatPartnerName}</h1>
                  <p className="text-xs text-muted-foreground">
                    {isCompanionSession ? "Companion account" : "Companion · not a therapist"}
                  </p>
                  <p role="status" className="text-xs text-muted-foreground">
                    {chatConnected
                      ? "Chat active"
                      : chatStatus === "accepted"
                        ? "Accepted · waiting for them to join"
                        : chatError
                        ? "Chat connection issue"
                        : connectionState.connected
                          ? "Request sent · waiting for a response"
                          : "Establishing secure connection…"}
                  </p>
                </div>
              </header>
              {!isCompanionSession && <Meter {...meterProps} className="lg:hidden" />}
              <div className="px-4 pt-2"><Offline online={online} /></div>
              {chatError && (
                <p role="alert" className="px-4 pt-2 text-sm font-semibold text-destructive">
                  {chatError}
                </p>
              )}
              <ol ref={list} aria-live="polite" className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-4 py-4">
                <li className="text-center text-xs text-muted-foreground">You’re chatting with {chatPartnerName}.</li>
                {hasOlder && (
                  <li className="pb-3 text-center">
                    <button type="button" className="text-sm font-semibold underline" disabled={loadingOlder} onClick={() => void loadOlder()}>Load older messages</button>
                  </li>
                )}
                {msgs.map((msg) => (
                  <m.li key={msg.id} initial={{ opacity: 0, y: 8, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", duration: 0.35, bounce: 0.15 }} className={`w-fit max-w-[80%] rounded-3xl px-4 py-2.5 wrap-anywhere ${msg.from === "me" ? "ml-auto rounded-br-lg bg-primary text-primary-foreground" : "rounded-bl-lg bg-white lg:bg-[var(--mood-soft)]"}`}>
                    {msg.isDeleted ? "Message deleted" : msg.text}
                  </m.li>
                ))}
                {typing && (
                  <li aria-hidden className="flex w-16 gap-1 rounded-3xl rounded-bl-lg bg-white lg:bg-[var(--mood-soft)] px-4 py-3.5">
                    {[0, 1, 2].map((i) => <span key={i} className="size-2 rounded-full bg-muted-foreground/60 motion-safe:animate-pulse" style={{ animationDelay: `${i * 120}ms` }} />)}
                  </li>
                )}
              </ol>
              <Composer
                text={text}
                setText={setDraft}
                disabled={!running || !chatConnected || sending}
                onSend={send}
                onTyping={handleTyping}
                paused={bill.paused}
              />
              <div className="flex flex-wrap items-center justify-around border-t border-border/70 px-2 lg:hidden">
                <Safety {...safety} />
              </div>
            </section>
            <aside className="hidden min-h-0 space-y-4 overflow-y-auto lg:block">
              <div className="space-y-3 rounded-3xl bg-white/80 p-5 backdrop-blur">
                <Portrait c={c} small />
                <p className="text-sm">{c.about}</p>
              </div>
              {!isCompanionSession && (
                <Meter {...meterProps} className="rounded-3xl bg-white/80 backdrop-blur" />
              )}
              <div className="flex flex-col items-center rounded-3xl bg-white/80 p-3 backdrop-blur">
                <Safety {...safety} />
              </div>
            </aside>
          </m.div>
        )}
        {phase === "ended" && (
          <Centre key="ended">
            <Portrait c={c} />
            <h1 ref={focusHere} tabIndex={-1} className={heading}>{blocked ? `You blocked ${c.name}` : `Chat with ${c.name} ended`}</h1>
            {blocked && <p className="text-sm text-muted-foreground">They won’t appear in your deck again.</p>}
            <dl className="w-full divide-y divide-border rounded-3xl bg-white p-5 text-left tabular-nums">
              <Row k="Time" v={clock(seconds)} />
              <Row k="First minute" v="Free" />
              {bill.spent > 0 && <Row k="Paid minutes" v={`${bill.spent / c.ratePerMin} × ₹${c.ratePerMin}`} />}
              <Row k="Charged" v={`₹${bill.spent}`} />
              <Row k="Wallet now" v={`₹${readBalance()}`} />
            </dl>
            {!blocked && (
              <fieldset className="w-full">
                <legend className="mb-2 text-sm font-bold">How was it? (optional)</legend>
                <div className="flex justify-center">
                  <PeekRating
                    ariaLabel="How was it?"
                    value={rating}
                    onChange={(n) => { setRating(n); write(`rating.${c.id}`, n); }}
                    labels={["Poor", "Fair", "Good", "Great", "Superb"]}
                    activeColor="#15202b"
                    idleColor="#ffffff"
                    tipColor="#15202b"
                    tipTextColor="#ffffff"
                    size={40}
                  />
                </div>
                <p aria-hidden className="mx-auto mt-1 flex max-w-64 justify-between text-xs"><span>Poor</span><span>Superb</span></p>
                <p role="status" className="mt-1 min-h-4 text-xs font-bold">{rating ? "Thanks, saved." : ""}</p>
              </fieldset>
            )}
            <Link href="/friends" className={cta}>Done</Link>
            <ReportButton subject={c.name} />
          </Centre>
        )}
      </AnimatePresence>
    </main>
  );
}

function Centre({ children }: { children: React.ReactNode }) {
  return (
    <m.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ type: "spring", duration: 0.4, bounce: 0.1 }} className="mx-auto flex w-full max-w-sm flex-1 flex-col items-center justify-center gap-4 px-5 py-10 text-center">
      {children}
    </m.div>
  );
}

function Portrait({ c, waiting, small }: { c: Companion; waiting?: boolean; small?: boolean }) {
  return (
    <>
      <div className={`relative ${small ? "size-16" : "size-36"}`}>
        {/* A slow breathing ring, inside the gap to the text: nothing that counts down. */}
        {waiting && <span aria-hidden className="absolute -inset-3 rounded-full bg-white/60 motion-safe:animate-pulse" />}
        <span className="relative block size-full overflow-hidden rounded-full bg-[var(--mood-soft)] ring-4 ring-white">
          <Image src={portrait(c.id)} alt="" fill sizes="144px" />
        </span>
      </div>
      {!small && <p className="text-xs text-muted-foreground">Companion · not a therapist</p>}
    </>
  );
}

function Meter({ bill, seconds, rate, running, onAdd, onResume, className = "" }: { bill: ReturnType<typeof meter>; seconds: number; rate: number; running: boolean; onAdd: (amount: number) => void; onResume?: () => void; className?: string }) {
  const short = bill.low || bill.paused;
  return (
    <div role="group" aria-label="Meter" className={`grid grid-cols-[1fr_1fr_1.6fr] gap-x-1 gap-y-2 px-4 py-3 text-center tabular-nums ${short || onResume ? "bg-muted" : ""} ${className}`}>
      <div><p className="text-xs text-muted-foreground">Time</p><p className="font-bold">{clock(seconds)}</p></div>
      <div><p className="text-xs text-muted-foreground">Spent</p><p className="font-bold">{bill.free ? "Free" : `₹${bill.spent}`}</p></div>
      <div><p className="text-xs text-muted-foreground">Left</p><p className="font-bold whitespace-nowrap">{leftLabel(bill.secondsLeft)}</p></div>
      <p role="status" className="col-span-3 text-xs font-bold">
        {bill.paused ? "Paused: your balance has run out." : onResume ? "Paused. Nothing is charged until you resume." : bill.low ? "Under 2 minutes of balance left." : !running ? "Paused for now. Nothing is charged." : seconds < FREE_SECONDS ? `₹${rate}/min · first minute free` : `₹${rate} per minute`}
      </p>
      {short && <div className="col-span-3"><TopUpChips onAdd={onAdd} /></div>}
      {onResume && <button type="button" autoFocus onClick={onResume} className={`${cta} col-span-3`}>{seconds < FREE_SECONDS ? `Resume · first minute still free, then ₹${rate}/min` : `Resume · ₹${rate} per minute`}</button>}
    </div>
  );
}

function Composer({ text, setText, disabled, paused, onSend, onTyping }: { text: string; setText: (t: string) => void; disabled: boolean; paused: boolean; onSend: (t: string) => Promise<boolean>; onTyping: (hasText: boolean) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <form
      className="flex items-end gap-2 border-t border-border/70 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return;
        void onSend(text.trim()).then((sent) => {
          if (!sent) return;
          setText("");
          onTyping(false);
          input.current?.focus();
        });
      }}
    >
      <label className="sr-only" htmlFor="msg">Message</label>
      <input ref={input} id="msg" value={text} onChange={(e) => { setText(e.target.value); onTyping(!!e.target.value); }} disabled={disabled} placeholder={paused ? "Add money to keep chatting" : disabled ? "Chat is paused" : "Say something"} autoComplete="off" className="min-h-12 min-w-0 flex-1 rounded-full border border-input bg-white px-5 text-base disabled:bg-muted" />
      <button type="submit" disabled={disabled || !text.trim()} aria-label="Send" className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:bg-[var(--mood-soft)] disabled:text-pop-ink/50">
        <ArrowUp aria-hidden className="size-5" />
      </button>
    </form>
  );
}

function Safety({ c, blocking, setBlocking, setHeld, onEnd, onBlock }: { c: Companion; blocking: boolean; setBlocking: (b: boolean) => void; setHeld: (b: boolean) => void; onEnd: () => void; onBlock: () => void }) {
  const back = useRef(false); // a cancelled Block hands focus back to its button
  const cancel = () => {
    back.current = true;
    setBlocking(false);
  };
  if (blocking)
    return (
      <div role="alertdialog" aria-label={`Block ${c.name}?`} onKeyDown={(e) => e.key === "Escape" && cancel()} className="w-full space-y-2 p-2 text-sm">
        <p className="font-bold">Block {c.name}? This ends the chat now. Minutes already started stay charged; nothing more is. You can’t undo a block yet.</p>
        <div className="flex gap-3">
          <button type="button" onClick={onBlock} className="min-h-11 flex-1 rounded-full bg-destructive font-bold text-white">Block and end</button>
          <button type="button" autoFocus onClick={cancel} className="min-h-11 flex-1 rounded-full border border-input font-bold">Cancel</button>
        </div>
      </div>
    );
  return (
    <>
      <button type="button" onClick={onEnd} className="min-h-11 rounded-full px-4 text-sm font-bold underline underline-offset-4">End chat</button>
      <ReportButton subject={c.name} onOpenChange={setHeld} />
      <button type="button" ref={(el) => { if (el && back.current) { back.current = false; el.focus(); } }} onClick={() => setBlocking(true)} className="min-h-11 rounded-full px-4 text-sm font-bold underline underline-offset-4">Block</button>
    </>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between py-2">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="font-bold">{v}</dd>
    </div>
  );
}
