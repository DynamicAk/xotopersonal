"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { card, cta, ghost } from "@/components/shared/ui";
import {
  listenForNotifications,
  respondToChatRequest,
  type ChatConversation,
} from "@/services/chat";

import { useConversationPages } from "@/hooks/useConversationPages";
import { observeRefresh } from "@/services/observeRefresh";

const requestedAt = (value: string) =>
  new Date(value).toLocaleString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

export function IncomingChatRequests() {
  const router = useRouter();
  const { items: requests, setItems: setRequests, refresh, loadMore, hasMore, loadingMore } = useConversationPages(true);
  const [problem, setProblem] = useState("");
  const [busyId, setBusyId] = useState("");

  const answering = useRef(false);
  const reload = useRef<() => void>(() => {});

  useEffect(() => {
    let active = true;
    const observer = observeRefresh(async () => {
      await refresh();
      if (active) setProblem("");
    }, (error) => setProblem(error instanceof Error ? error.message : "Could not load chat requests."));
    reload.current = observer.refresh;
    const stopListening = listenForNotifications({
      onChatSync: observer.refresh,
      onChatRequest: observer.refresh,
      onChatStatus: observer.refresh,
      onConnect: observer.refresh,
      onDisconnect: observer.refresh,
    });
    observer.refresh();
    window.addEventListener("focus", observer.refresh);
    window.addEventListener("online", observer.refresh);
    return () => {
      active = false;
      observer.stop();
      stopListening();
      window.removeEventListener("focus", observer.refresh);
      window.removeEventListener("online", observer.refresh);
    };
  }, [refresh]);

  async function answer(request: ChatConversation, accept: boolean) {
    if (answering.current) return;
    answering.current = true;
    setBusyId(request.id);
    setProblem("");
    try {
      const conversation = await respondToChatRequest(request, accept);
      setRequests((current) => current.filter((item) => item.id !== request.id));
      if (accept) router.push(`/friends/chat/conversation/${conversation.id}`);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not update this request.");
      reload.current();
    } finally {
      answering.current = false;
      setBusyId("");
    }
  }

  return (
    <section aria-labelledby="incoming-chat-requests" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 id="incoming-chat-requests" className="text-lg font-semibold">New chat requests</h2>
        {requests.length > 0 && (
          <span className="rounded-full bg-pop-sun px-3 py-1 text-sm font-bold" aria-label={`${requests.length} new chat requests`}>
            {requests.length}
          </span>
        )}
      </div>
      {problem && <p role="alert" className="text-sm font-bold text-destructive">{problem}</p>}
      {requests.length === 0 ? (
        <p className={`${card} text-sm text-muted-foreground`}>
          {problem ? "Requests could not be refreshed." : "New requests will appear here."}
        </p>
      ) : (
        <ul className="space-y-2" aria-live="polite">
          {requests.map((request) => (
            <li key={request.id} className={`${card} flex flex-wrap items-center justify-between gap-3`}>
              <div className="min-w-0">
                <p className="font-bold">{request.requester_name ?? "A member"} wants to chat</p>
                <p className="text-sm text-muted-foreground">{requestedAt(request.requested_at)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={cta}
                  disabled={!!busyId}
                  onClick={() => void answer(request, true)}
                >
                  {busyId === request.id ? "Opening…" : "Accept and join"}
                </button>
                <button
                  type="button"
                  className={ghost}
                  disabled={!!busyId}
                  onClick={() => void answer(request, false)}
                >
                  Decline
                </button>
                {request.request_status === "accepted" && (
                  <Link className={cta} href={`/friends/chat/conversation/${request.id}`}>Open chat</Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {hasMore && (
        <button type="button" className={ghost} disabled={loadingMore} onClick={() => void loadMore(setProblem)}>Load more requests</button>
      )}
    </section>
  );
}
