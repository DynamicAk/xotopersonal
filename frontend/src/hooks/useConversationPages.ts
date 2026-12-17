import { useCallback, useRef, useState } from "react";
import { listChatPage, type ChatConversation } from "@/services/chat";

export function useConversationPages(requestsOnly = false) {
  const [items, setItems] = useState<ChatConversation[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const revision = useRef(0);
  const loading = useRef(false);

  const refresh = useCallback(async () => {
    const version = ++revision.current;
    const page = await listChatPage(undefined, requestsOnly);
    if (version === revision.current) {
      setItems(page.items);
      setCursor(page.next_cursor);
    }
    return page.items;
  }, [requestsOnly]);

  async function loadMore(onError: (message: string) => void) {
    if (!cursor || loading.current) return;
    loading.current = true;
    setLoadingMore(true);
    const version = revision.current;
    try {
      const page = await listChatPage(cursor, requestsOnly);
      if (version !== revision.current) return;
      setItems((previous) => {
        const known = new Set(previous.map((chat) => chat.id));
        return [...previous, ...page.items.filter((chat) => !known.has(chat.id))];
      });
      setCursor(page.next_cursor);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not load more conversations.");
    } finally {
      loading.current = false;
      setLoadingMore(false);
    }
  }

  return { items, setItems, refresh, loadMore, hasMore: !!cursor, loadingMore };
}
