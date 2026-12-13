"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { card, cta, ghost } from "@/components/shared/ui";
import {
  listenForChatRequests,
  listChatRequests,
  respondToChatRequest,
  type ChatConversation,
} from "@/services/chat";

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
  const [requests, setRequests] = useState<ChatConversation[]>([]);
  const [problem, setProblem] = useState("");
  const [busyId, setBusyId] = useState("");

  const refresh = useCallback(async () => {
    try {
      setRequests(await listChatRequests());
      setProblem("");
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not load chat requests.");
    }
  }, []);

  useEffect(() => {
    let active = true;
    const reload = () => {
      void listChatRequests().then(
        (items) => {
          if (active) {
            setRequests(items);
            setProblem("");
          }
        },
        (error: unknown) => {
          if (active) setProblem(error instanceof Error ? error.message : "Could not load chat requests.");
        },
      );
    };
    reload();
    const stopListening = listenForChatRequests(
      reload,
      (error) => active && setProblem(error.message),
    );
    const interval = window.setInterval(reload, 30_000);
    return () => {
      active = false;
      stopListening();
      window.clearInterval(interval);
    };
  }, []);

  async function answer(request: ChatConversation, accept: boolean) {
    setBusyId(request.id);
    setProblem("");
    try {
      const conversation = await respondToChatRequest(request.id, accept);
      setRequests((current) => current.filter((item) => item.id !== request.id));
      if (accept) router.push(`/friends/chat/conversation/${conversation.id}`);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not update this request.");
      void refresh();
    } finally {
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
    </section>
  );
}
