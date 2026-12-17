"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cta, ghost, Offline } from "@/components/shared/ui";
import { useOnline } from "@/hooks/useOnline";
import { cn } from "@/lib/utils";
import { listChatRequests, listenForNotifications, respondToChatRequest, type ChatConversation } from "@/services/chat";

import { observeRefresh } from "@/services/observeRefresh";

// Side by side, so two stacked request cards don't cover the page.
const compact = "min-h-11 w-auto flex-1 px-4 text-sm";

// These pages already list chat requests; the dock would show each one twice.
const LISTS_REQUESTS = ["/companion/chats", "/therapy/pro"];

/** A chat request follows the professional to every screen, so a second one is never missed while the first chat is open. */
export function LiveChatRequestDock() {
  const router = useRouter();
  const path = usePathname();
  const online = useOnline();
  const [requests, setRequests] = useState<ChatConversation[]>([]);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const hidden = LISTS_REQUESTS.includes(path);

  useEffect(() => {
    if (hidden) return;
    let active = true;
    const observer = observeRefresh(async () => {
      const items = await listChatRequests(1);
      if (active) setRequests(items);
    }, () => {});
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
  }, [hidden]);

  async function answer(request: ChatConversation, accept: boolean) {
    if (lock.current || !online) return;
    lock.current = true;
    setBusy(true);
    setProblem("");
    try {
      const conversation = await respondToChatRequest(request, accept);
      setRequests((current) => current.filter((item) => item.id !== request.id));
      if (accept) router.push(`/friends/chat/conversation/${encodeURIComponent(conversation.id)}`);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not update this request.");
      listChatRequests(1).then(setRequests, () => {});
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const [first] = requests;
  if (hidden || (!first && !problem)) return null;

  return (
    <div className="pointer-events-auto mx-auto w-full max-w-xl px-3 pb-2 lg:mr-6 lg:max-w-md lg:pb-6">
      <section aria-label="Chat requests" aria-live="polite" className="space-y-2 rounded-3xl border-2 border-pop-ink bg-pop-sun p-4 text-pop-ink">
        {first && (
          <>
            <h2 className="text-xl font-bold">New chat request</h2>
            <p className="[overflow-wrap:anywhere]">{first.requester_name ?? "A member"} wants to chat{requests.length > 1 ? ` · ${requests.length - 1} more waiting` : ""}</p>
            <div className="flex flex-wrap gap-2">
              <button className={cn(cta, compact)} type="button" disabled={busy || !online} onClick={() => void answer(first, true)}>Accept and join</button>
              <button className={cn(ghost, compact)} type="button" disabled={busy || !online} onClick={() => void answer(first, false)}>Decline</button>
            </div>
          </>
        )}
        <Offline online={online} />
        {problem && <p role="alert" className="text-sm font-bold">{problem}</p>}
      </section>
    </div>
  );
}
