"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useConversationPages } from "@/hooks/useConversationPages";
import { Avatar, ghost } from "@/components/shared/ui";
import { listenForChatRequests } from "@/services/chat";
import { peerOf } from "@/services/chat-room";
import { getUser } from "@/services/user";

/**
 * The chats you are part of, so leaving one is never a dead end. The server sends waiting ones first; nothing shows
 * until there is one. Someone who answers chats sees only accepted ones: their waiting requests are listed to answer.
 */
export function MyChats() {
  const { items, refresh, loadMore, hasMore, loadingMore } = useConversationPages();
  const me = getUser()?.chatUserId ?? getUser()?.uid;
  const chats = items.filter((chat) => chat.request_status === "accepted" || !peerOf(chat, me).hosting);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    let active = true;
    const load = () => {
      refresh().then(
        () => { if (active) setProblem(""); },
        () => { if (active) setProblem("Your chats could not be loaded."); },
      );
    };
    load();
    // Accepting or declining arrives over the socket; if it fails, the list above still loaded.
    const stop = listenForChatRequests(load, () => {});
    return () => { active = false; stop(); };
  }, [refresh]);

  if (problem) return <p role="alert" className="text-sm font-bold text-destructive">{problem}</p>;
  if (!chats.length && !hasMore) return null;

  return (
    <section aria-labelledby="your-chats" className="space-y-2">
      <h2 id="your-chats" className="text-lg font-semibold">Your chats</h2>
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
        {chats.map((chat) => {
          const peer = peerOf(chat, getUser()?.chatUserId ?? getUser()?.uid);
          const waiting = chat.request_status === "requested";
          return (
            <li key={chat.id}>
              <Link className="ring-inside flex items-center gap-3 px-4 py-3 hover:bg-muted/50" href={`/friends/chat/conversation/${encodeURIComponent(chat.id)}`}>
                <Avatar id={peer.id} name={peer.name} className="size-11" />
                <span className="min-w-0 flex-1">
                  <span className="block font-bold wrap-anywhere">{peer.name}</span>
                  <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    {waiting && <span aria-hidden className="size-2 shrink-0 rounded-full bg-pop-sun" />}
                    {waiting ? "Waiting for them to accept" : "Open chat"}
                  </span>
                </span>
                <ChevronRight aria-hidden className="size-5 shrink-0" />
              </Link>
            </li>
          );
        })}
      </ul>
      {hasMore && (
        <button type="button" className={ghost} disabled={loadingMore} onClick={() => void loadMore(setProblem)}>Load more chats</button>
      )}
    </section>
  );
}
