"use client";

import { useRef, useState } from "react";
import { ReportButton } from "@/components/shared/ReportButton";
import { cta, focusOnMount, ghost, roomCard } from "@/components/shared/ui";
import { useNow } from "@/hooks/useNow";
import { FREE_SECONDS } from "@/services/companions";
import { type DeskChat, endChat, getChat, lengthOf, putChat, setBlocked } from "@/services/desk";

/** The chat that is open now: how long it has run, and the three ways out. */
export function CurrentChat({ chat, onSaid }: { chat: DeskChat; onSaid: (words: string) => void }) {
  const now = useNow(true);
  const seconds = Math.max(0, Math.floor((now - Date.parse(chat.started_at!)) / 1000));
  // An ended chat can't be reopened, so ending asks first.
  const [ending, setEnding] = useState(false);
  const stayed = useRef(false);
  const keep = () => { stayed.current = true; setEnding(false); };

  function end(block: boolean) {
    const fresh = getChat(chat.id);
    if (fresh?.status !== "active") return;
    putChat(endChat(fresh, Date.now()));
    if (block) setBlocked(fresh.member, true);
    onSaid(block ? `Ended the chat and blocked ${fresh.member}. You can unblock them in Chats.` : `Your chat with ${fresh.member} has ended.`);
  }

  return (
    <section aria-labelledby="open-chat" className={`${roomCard} space-y-3`}>
      <h2 id="open-chat" className="text-xl font-bold [overflow-wrap:anywhere]">In a chat with {chat.member}</h2>
      <p className="[overflow-wrap:anywhere]">{chat.topic}. {lengthOf(seconds)} so far{seconds < FREE_SECONDS ? ", and the first minute is free for them" : ""}.</p>
      <p className="rounded-xl border border-pop-ink bg-pop-sun p-3 text-sm">This is a proof of concept and an initial MVP: there’s no chat server for this profile, so no messages appear.</p>
      {ending ? (
        <div className="space-y-2" onKeyDown={(e) => { if (e.key === "Escape") keep(); }}>
          <p className="font-bold">End the chat now? You can’t reopen it.</p>
          <button type="button" className={cta} onClick={() => end(false)}>End chat now</button>
          <button ref={focusOnMount} type="button" className={`${ghost} border-pop-ink`} onClick={keep}>Keep chatting</button>
        </div>
      ) : (
        <button type="button" ref={(el) => { if (el && stayed.current) { stayed.current = false; el.focus(); } }} className={cta} onClick={() => setEnding(true)}>End chat</button>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <ReportButton subject={chat.member} />
        <button type="button" className="min-h-11 px-2 text-sm font-bold underline underline-offset-4" onClick={() => end(true)}>Block and end</button>
      </div>
    </section>
  );
}
