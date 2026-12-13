import { useCallback, useEffect, useState } from "react";
import { backend, type LiveSession, type SessionStatus } from "@/services/backend";
import { requestError } from "@/services/liveSessions";

export function useLiveSessions(requestedOnly = false) {
  const [items, setItems] = useState<LiveSession[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  // Stable: callers list it as an effect dependency.
  const refresh = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;

    async function load() {
      try {
        const rows: LiveSession[] = [];
        let cursor: string | undefined;
        do {
          const response = await backend.listSessions(cursor, requestedOnly);
          if (!active) return;
          rows.push(...response.items);
          cursor = response.next_cursor ?? undefined;
        } while (cursor);
        setItems(rows.sort((a, b) => Date.parse(b.requested_at) - Date.parse(a.requested_at)));
        setError("");
      } catch (failure) {
        if (active) setError(requestError(failure));
      } finally {
        if (active) timer = setTimeout(() => { void load(); }, requestedOnly ? 4000 : 10000);
      }
    }

    void load();
    return () => { active = false; clearTimeout(timer); };
  }, [attempt, requestedOnly]);

  return {
    items,
    error,
    refresh,
    updateStatus: (id: string, status: SessionStatus) => setItems((rows) => rows?.map((row) => row.service_session_id === id ? { ...row, status } : row) ?? null),
  };
}
