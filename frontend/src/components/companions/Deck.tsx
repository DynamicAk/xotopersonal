"use client";

import { ArrowLeft, ArrowRight, ArrowUp, Info, MessageCircle, RotateCcw, X } from "lucide-react";
import { AnimatePresence, useMotionValue } from "motion/react";
import * as m from "motion/react-m";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useClient } from "@/hooks/useClient";
import { balance, blockedIds, deckQueue, getCompanion, lastPassed, MOODS, savedChat, savedDeck, saveDeck, viewerLanguage, type Companion, type Mood } from "@/services/companions";
import { Backdrop } from "./Backdrop";
import { cardPortrait, type Exit, SwipeCard, type Dir } from "./SwipeCard";
import "@/app/companions.css";

// Both open only on a tap. Their chunks load right after the deck, outside the first load.
const Profile = dynamic(() => import("./Profile").then((x) => x.Profile), { ssr: false });
const SayHiSheet = dynamic(() => import("./SayHiSheet").then((x) => x.SayHiSheet), { ssr: false });

const round = "flex cursor-pointer items-center justify-center rounded-full shadow-[0_8px_24px_-8px_rgb(30_40_40/0.35)] transition-[filter] hover:brightness-95 disabled:cursor-default disabled:opacity-40 disabled:hover:brightness-100";

/** The deck, opened on the mood the landing page passed in `?mood=`. Wrap it in Suspense: the page itself stays prerendered. */
export function DeckFromUrl() {
  const asked = useSearchParams().get("mood");
  const mood = MOODS.find((mo) => mo.id === asked)?.id;
  return <Deck asked={mood} />;
}

function Deck({ asked }: { asked?: Mood }) {
  // Where the deck was left in this tab: a chat, another page or a reload never starts it again.
  const [kept] = useState(savedDeck);
  const [mood, setMood] = useState<Mood | "all">(asked ?? kept.mood ?? "all");
  const [passed, setPassed] = useState(kept.passed ?? []);
  const [front, setFront] = useState(kept.front); // someone brought forward, by Undo or from the fan
  const met = kept.met; // already chatted with: they wait at the back
  const [exit, setExit] = useState<Exit>({ dir: -1, v: 0 });
  const [enterFrom, setEnterFrom] = useState<Dir | 0>(0);
  const [hiFor, setHiFor] = useState<Companion | null>(null);
  const [profile, setProfile] = useState<Companion | null>(null);
  const client = useClient();
  const lift = useMotionValue(0); // how far the dragged card is towards committing
  const deck = useRef<HTMLElement>(null);
  const refocus = useRef(false);

  const gone = client ? blockedIds() : [];
  const queue = deckQueue(mood, [...passed, ...gone], front, met);
  const visible = queue.slice(0, 3);
  const top: Companion | undefined = visible[0];
  const previous = lastPassed(mood, passed, gone);
  const open = client ? savedChat() : null;
  const waiting = open ? getCompanion(open.id) : undefined;
  const yours = client ? viewerLanguage() : "";

  useEffect(() => saveDeck({ mood, passed, front, met }), [mood, passed, front, met]);

  // The next portraits are fetched before they are needed, so a swipe never reveals a blank card.
  const upNext = queue.slice(3, 6).map((c) => cardPortrait(c.id)).join();
  useEffect(() => {
    for (const src of upNext.split(",").filter(Boolean)) new window.Image().src = src;
  }, [upNext]);

  // The sheet and the profile open on a tap, so warm their code once the deck is idle: the first Say hi must not wait on the network.
  useEffect(() => {
    const warm = () => void Promise.all([import("./Profile"), import("./SayHiSheet")]);
    const idle = window.requestIdleCallback as typeof window.requestIdleCallback | undefined; // Safari has none
    const id = idle ? idle(warm, { timeout: 3000 }) : window.setTimeout(warm, 1500);
    return () => (idle ? window.cancelIdleCallback(id) : window.clearTimeout(id));
  }, []);

  // A sideways trackpad or edge swipe aimed at the card must not also go Back.
  useEffect(() => {
    const root = document.documentElement;
    root.style.overscrollBehaviorX = "none";
    return () => void root.style.removeProperty("overscroll-behavior-x");
  }, []);

  // Back closes the open profile or sheet instead of leaving the deck: opening one adds a history step, closing it takes the step back.
  const overlay = !!profile || !!hiFor;
  const overlayNow = useRef(false);
  const stepped = useRef(false); // an overlay's history step is on the stack
  const unwinding = useRef(0); // history.back() calls of our own whose popstate has not arrived yet
  useEffect(() => {
    overlayNow.current = overlay;
    if (overlay && !stepped.current && unwinding.current === 0) {
      stepped.current = true;
      window.history.pushState(null, "", window.location.href);
    } else if (!overlay && stepped.current) {
      stepped.current = false;
      unwinding.current++;
      window.history.back();
    }
  }, [overlay]);
  useEffect(() => {
    const onPop = () => {
      if (unwinding.current > 0) {
        // Our own Back has landed. If an overlay was reopened in the meantime, it takes its step now, never earlier.
        if (--unwinding.current === 0 && overlayNow.current && !stepped.current) {
          stepped.current = true;
          window.history.pushState(null, "", window.location.href);
        }
        return;
      }
      if (!stepped.current) return;
      stepped.current = false;
      setProfile(null);
      setHiFor(null);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Keyboard users stay on the deck: focus follows the new top card, or the deck once it's empty.
  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    (deck.current?.querySelector<HTMLElement>(`[data-card="${top?.id}"]`) ?? deck.current)?.focus({ preventScroll: true });
  }, [top?.id]);

  function keepFocus() {
    const at = document.activeElement;
    refocus.current = !!at && (at === deck.current || !!at.closest("[data-card]") || (queue.length <= 1 && !!deck.current?.contains(at)));
  }

  function pick(id: Mood | "all") {
    // The mood the landing passed in is used once; after a choice here, a reload keeps the choice.
    if (window.location.search) window.history.replaceState(null, "", "/friends");
    setMood(id);
    setFront(undefined);
    setEnterFrom(0);
    setExit({ dir: -1, v: 0 });
  }

  /** Pass moves on. Say hi only opens the price sheet, with the person still on stage behind it. */
  function swipe(dir: Dir, v = 0) {
    if (!top) return;
    if (dir === 1) {
      if (top.online) setHiFor(top);
      return;
    }
    keepFocus();
    setExit({ dir: -1, v });
    setEnterFrom(0);
    setPassed((p) => [...p, top.id]);
    setFront(undefined);
  }

  function undo() {
    if (!previous) return;
    keepFocus();
    setEnterFrom(-1);
    setExit({ dir: -1, v: 0 });
    setPassed((p) => p.filter((id) => id !== previous));
    setFront(previous);
  }

  // The keys work only while focus is on the deck, so they never take over the page or the browser.
  function onKeyDown(e: React.KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === "ArrowLeft") swipe(-1);
    else if (e.key === "ArrowRight") swipe(1);
    else if (e.key === "ArrowUp" && top) setProfile(top);
    else if (e.key.toLowerCase() === "z" || e.key === "Backspace") undo();
    else return;
    e.preventDefault();
  }

  return (
    <main data-room className="relative isolate flex flex-1 flex-col overflow-x-clip lg:grid lg:grid-cols-[14rem_minmax(0,1fr)_21rem] lg:gap-8 lg:px-8 lg:py-8 min-[88rem]:grid-cols-[16rem_minmax(0,1fr)_28rem] min-[88rem]:gap-12 min-[88rem]:px-12">
      <Backdrop mood="all" />

      <MoodRail mood={mood} onPick={pick} />

      <section ref={deck} tabIndex={0} onKeyDown={onKeyDown} aria-label="Companions" aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp Z" className="flex flex-1 flex-col items-center rounded-[28px] px-2 pb-4 min-[360px]:px-4 lg:justify-center lg:px-0">
        <p role="status" className="sr-only">
          {top ? `${top.name}, ${MOODS.find((mo) => mo.id === top.mood)!.label}.${top.online ? "" : " Away."} ${queue.length} left.` : "That’s everyone for now."}
        </p>

        <div className="relative flex w-full flex-1 items-center justify-center pb-5 lg:flex-none lg:pb-8">
          <div className="relative aspect-[7/10] w-full max-w-[24rem] max-h-[min(36rem,max(20rem,calc(100dvh-19rem)))] lg:max-h-none lg:w-[min(26rem,max(16.5rem,calc((100dvh-18rem)*0.7)))]">
            <AnimatePresence custom={exit} initial={false}>
              {visible
                .map((c, i) => <SwipeCard key={c.id} c={c} depth={i} lift={lift} yours={yours} enterFrom={i === 0 ? enterFrom : 0} onSwipe={swipe} onOpen={() => setProfile(c)} />)
                .reverse()}
            </AnimatePresence>
            {!top && <DeckEnd mood={mood} more={mood !== "all" && deckQueue("all", [...passed, ...gone]).length > 0} onAll={() => { refocus.current = true; pick("all"); }} onUndo={previous ? undo : undefined} />}
          </div>
        </div>

        {top && (
          <>
            <div className="flex items-end justify-center gap-4 min-[360px]:gap-5 lg:gap-6" role="group" aria-label="Decide">
              <Act label="Undo" small>
                <button type="button" onClick={undo} disabled={!previous} aria-label="Undo last pass" className={`${round} size-12 bg-white text-pop-ink`}>
                  <RotateCcw aria-hidden className="size-5" strokeWidth={3} />
                </button>
              </Act>
              <Act label="Pass">
                <button type="button" onClick={() => swipe(-1)} aria-label="Pass" className={`${round} size-[4.25rem] bg-white text-pop-tangerine-deep`}>
                  <X aria-hidden className="size-8" strokeWidth={3.5} />
                </button>
              </Act>
              <Act label={top.online ? "Say hi" : "Away"}>
                <button type="button" onClick={() => swipe(1)} disabled={!top.online} aria-label={top.online ? "Say hi" : `${top.name} is away`} className={`${round} size-[4.25rem] bg-pop-ink text-white`}>
                  <MessageCircle aria-hidden className="size-8 fill-current" strokeWidth={0} />
                </button>
              </Act>
              <Act label="Profile" small>
                <button type="button" onClick={() => setProfile(top)} aria-label="Open profile" className={`${round} size-12 bg-white text-pop-ink`}>
                  <Info aria-hidden className="size-5" strokeWidth={3} />
                </button>
              </Act>
            </div>
            {!top.online && <p className="mt-3 text-center text-sm font-bold">{top.name} is away. Pass for now.</p>}
            <details className="mt-1 max-w-sm text-center text-xs lg:hidden">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-center gap-1 [&::-webkit-details-marker]:hidden">
                  <span>{client ? `Wallet ₹${balance()}. ` : ""}Friendly, non-sexual chat.</span>
                  <span className="font-bold underline underline-offset-4">How charges work</span>
                </summary>
              <p className="pb-2">Say hi shows the price first. The first minute is free, then each minute you start is charged. End whenever you like.</p>
            </details>
            {!waiting && <p aria-hidden className="mt-3 hidden flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs font-bold whitespace-nowrap lg:flex">
              <span className="font-semibold">With the card selected:</span>
              <span className="inline-flex items-center gap-1"><Key><ArrowLeft className="size-3" /></Key> Pass</span>
              <span className="inline-flex items-center gap-1"><Key><ArrowUp className="size-3" /></Key> Profile</span>
              <span className="inline-flex items-center gap-1"><Key><ArrowRight className="size-3" /></Key> Say hi</span>
              <span className="inline-flex items-center gap-1"><Key>Z</Key> Undo</span>
            </p>}
          </>
        )}
        {waiting && (
          <Link href={`/friends/chat/${waiting.id}`} className="mt-2 flex min-h-11 items-center gap-1.5 rounded-full bg-white px-5 text-sm shadow-sm">
            Your chat with {waiting.name} is paused.<b className="underline underline-offset-4">Return</b>
          </Link>
        )}
      </section>

      <Panel c={top} onOpen={() => top && setProfile(top)} />

      <Profile c={profile} onClose={() => setProfile(null)} onHi={(c) => { setProfile(null); setHiFor(c); }} />
      <SayHiSheet c={hiFor} onClose={() => setHiFor(null)} />
    </main>
  );
}

function MoodRail({ mood, onPick }: { mood: Mood | "all"; onPick: (m: Mood | "all") => void }) {
  const all = [{ id: "all" as const, label: "Everyone", line: "All four moods" }, ...MOODS];
  const row = useRef<HTMLUListElement>(null);
  // On a phone the row scrolls sideways; keep the chosen mood in view.
  useEffect(() => {
    row.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [mood]);
  return (
    <nav aria-label="Moods" className="min-w-0 lg:pt-6">
      <h1 className="display sr-only text-3xl font-semibold lg:not-sr-only">What kind of chat?</h1>
      <p className="mt-2 hidden text-sm lg:block">Pick a mood. The deck follows it.</p>
      <ul ref={row} className="no-scrollbar flex gap-2 overflow-x-auto px-4 py-3 lg:mt-6 lg:flex-col lg:overflow-visible lg:px-0">
        {all.map((mo) => (
          <li key={mo.id} className="shrink-0">
            <button
              type="button"
              aria-pressed={mood === mo.id}
              onClick={() => onPick(mo.id)}
              data-mood={mo.id}
              className="group flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-full border-2 border-pop-ink bg-white px-4 text-sm font-bold transition-[translate] hover:-translate-y-0.5 aria-pressed:bg-pop-ink aria-pressed:text-white lg:min-h-14 lg:rounded-2xl lg:px-4"
            >
              <span className="text-left">
                {mo.label}
                <span className="hidden text-xs font-semibold lg:block">{mo.line}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Wallet />
    </nav>
  );
}

/** Desktop only: the top card's profile, read at a glance beside the stack, so a wide screen is used for reading rather than empty space. */
function Wallet() {
  const client = useClient();
  return (
    <div className="mt-6 hidden rounded-3xl bg-white p-5 lg:block">
      <p className="text-sm">Your wallet</p>
      <p className="display text-3xl font-extrabold tabular-nums">{client ? `₹${balance()}` : "…"}</p>
      <p className="mt-1 text-xs">Top up when you say hi. UPI, test mode.</p>
    </div>
  );
}

function Panel({ c, onOpen }: { c?: Companion; onOpen: () => void }) {
  return (
    <aside aria-label="About this person" className="hidden min-h-0 lg:block lg:pt-6">
      <AnimatePresence mode="wait" initial={false}>
        {c && (
          <m.div key={c.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ duration: 0.3, ease: [0.23, 1, 0.32, 1] }} className="space-y-3">
            <p className="rounded-3xl bg-white p-5 text-lg font-semibold">{c.about}</p>
            {c.prompts.map(([q, a], i) => (
              <figure key={q} className={`rounded-3xl p-5 ${i === 0 ? "bg-pop-ink text-white" : "bg-white"}`}>
                <figcaption className="text-sm font-bold">{q}</figcaption>
                <blockquote className={`display mt-1 text-2xl leading-tight font-extrabold tracking-[-0.01em] text-balance ${i === 0 ? "text-pop-sun" : ""}`}>{a}</blockquote>
              </figure>
            ))}
            <ul className="flex flex-wrap gap-2 text-sm font-bold" aria-label="Talks about">
              <li className="rounded-full border-2 border-pop-ink px-3.5 py-1.5">Texts in {c.languages.join(", ")}</li>
              {c.topics.map((t) => <li key={t} className="rounded-full bg-pop-ink px-3.5 py-1.5 text-white">{t}</li>)}
            </ul>
            <p className="rounded-3xl bg-white/60 p-4 text-sm">Say hi shows the price first. The first minute is free, then each minute you start is charged. Strictly non-sexual; companions are not therapists.</p>
            <button type="button" onClick={onOpen} className="flex min-h-11 cursor-pointer items-center px-1 text-sm font-extrabold underline underline-offset-4">Full profile, Report and help</button>
          </m.div>
        )}
      </AnimatePresence>
    </aside>
  );
}

/** An honest end: nothing is reshuffled. Widen the mood, go home, or take back the last pass. */
function DeckEnd({ mood, more, onAll, onUndo }: { mood: Mood | "all"; more: boolean; onAll: () => void; onUndo?: () => void }) {
  const label = MOODS.find((mo) => mo.id === mood)?.label;
  const main = "flex min-h-11 items-center rounded-full bg-primary px-6 font-bold text-primary-foreground";
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-[28px] bg-white/85 p-8 text-center backdrop-blur">
      <h2 className="display text-2xl font-semibold">That’s everyone for now</h2>
      <p className="text-sm text-muted-foreground">{label ? `You’ve seen everyone in ${label}.` : "You’ve seen all the companions."}</p>
      {more ? <button type="button" onClick={onAll} className={main}>Show other moods</button> : <Link href="/" className={main}>Back to home</Link>}
      {onUndo && <button type="button" onClick={onUndo} className="min-h-11 font-bold underline underline-offset-4">Bring back the last one</button>}
    </div>
  );
}

function Act({ label, small, children }: { label: string; small?: boolean; children: React.ReactNode }) {
  return (
    <div className={`flex flex-col items-center gap-1.5 text-xs font-extrabold ${small ? "pb-0.5" : ""}`}>
      {children}
      <span aria-hidden>{label}</span>
    </div>
  );
}

function Key({ children }: { children: React.ReactNode }) {
  return <kbd className="inline-flex size-5 items-center justify-center rounded border border-border bg-white">{children}</kbd>;
}
