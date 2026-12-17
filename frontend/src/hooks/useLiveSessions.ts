import { useCallback, useEffect, useRef, useState } from "react";
import { backend, type LiveSession, type SessionStatus } from "@/services/backend";
import { listenForNotifications } from "@/services/chat";
import { firebaseAuth } from "@/services/firebase";
import { requestError } from "@/services/liveSessions";
import { observeRefresh } from "@/services/observeRefresh";

const lists = new Map<string, Promise<LiveSession[]>>();
const details = new Map<string, Promise<LiveSession>>();

function deduplicate<T>(requests: Map<string, Promise<T>>, key: string, load: () => Promise<T>) {
  const pending = requests.get(key);
  if (pending) return pending;
  const result = load().finally(() => requests.delete(key));
  requests.set(key, result);
  return result;
}

const recentFirst = (a: LiveSession, b: LiveSession) =>
  Date.parse(b.requested_at) - Date.parse(a.requested_at);

async function loadSessions(requestedOnly: boolean) {
  const auth = firebaseAuth();
  await auth.authStateReady();
  return deduplicate(lists, JSON.stringify([auth.currentUser?.uid, requestedOnly]), async () => {
    const rows: LiveSession[] = [];
    let cursor: string | undefined;
    do {
      const response = await backend.listSessions(cursor, requestedOnly);
      rows.push(...response.items);
      cursor = response.next_cursor ?? undefined;
    } while (cursor);
    return rows.sort(recentFirst);
  });
}

export function useLiveSessions(requestedOnly = false) {
  const [items, setItems] = useState<LiveSession[] | null>(null);
  const [error, setError] = useState("");
  const refreshRef = useRef<() => void>(() => {});
  const refresh = useCallback(() => refreshRef.current(), []);

  useEffect(() => {
    let active = true;
    let rows: LiveSession[] | null = null;
    let fullRefresh = true;
    const changed = new Set<string>();
    const checkedDeadlines = new Set<string>();
    let deadlineTimer: ReturnType<typeof setTimeout> | undefined;

    const observer = observeRefresh(async () => {
      if (fullRefresh || !rows) {
        fullRefresh = false;
        changed.clear();
        try {
          const result = await loadSessions(requestedOnly);
          if (!active) return;
          rows = result;
        } catch (failure) {
          fullRefresh = true;
          throw failure;
        }
      } else {
        const ids = [...changed];
        changed.clear();
        const uid = firebaseAuth().currentUser?.uid;
        const updates = await Promise.allSettled(ids.map((id) =>
          deduplicate(details, JSON.stringify([uid, id]), () => backend.getSession(id)),
        ));
        if (!active) return;
        const byId = new Map(rows.map((row) => [row.service_session_id, row]));
        for (const update of updates) {
          if (update.status !== "fulfilled") {
            fullRefresh = true;
            throw update.reason;
          }
          const row = update.value;
          if (uid !== row.client_id && uid !== row.professional_id) continue;
          if (requestedOnly && row.status !== "requested") byId.delete(row.service_session_id);
          else byId.set(row.service_session_id, row);
        }
        rows = [...byId.values()].sort(recentFirst);
      }
      setItems(rows);
      setError("");
      clearTimeout(deadlineTimer);
      const deadlines = rows.flatMap((row) => {
        if (row.status !== "requested" || !row.request_expires_at || checkedDeadlines.has(row.service_session_id)) return [];
        const at = Date.parse(row.request_expires_at);
        return Number.isFinite(at) ? [{ id: row.service_session_id, at }] : [];
      });
      const next = deadlines.reduce<(typeof deadlines)[number] | undefined>(
        (earliest, deadline) => !earliest || deadline.at < earliest.at ? deadline : earliest, undefined,
      );
      if (next) {
        deadlineTimer = setTimeout(() => {
          const now = Date.now();
          for (const deadline of deadlines) {
            if (deadline.at > now) continue;
            checkedDeadlines.add(deadline.id);
            update(deadline.id);
          }
        }, Math.max(0, next.at - Date.now() + 1_000));
      }
    }, (failure) => setError(requestError(failure)));

    const reload = () => {
      fullRefresh = true;
      observer.refresh();
    };
    refreshRef.current = reload;
    function update(id: string, status?: string) {
      if (!id || (requestedOnly && status && status !== "requested" && rows &&
          !rows.some((row) => row.service_session_id === id))) return;
      changed.add(id);
      observer.refresh();
    }
    const stop = listenForNotifications({
      onSessionSync: reload,
      onSessionRequest: (event) => update(event.session_id, "requested"),
      onSessionStatus: (event) => update(event.session_id, event.status),
      onConnect: reload,
      onDisconnect: reload,
    });
    window.addEventListener("focus", reload);
    window.addEventListener("online", reload);
    observer.refresh();
    return () => {
      active = false;
      stop();
      observer.stop();
      clearTimeout(deadlineTimer);
      window.removeEventListener("focus", reload);
      window.removeEventListener("online", reload);
    };
  }, [requestedOnly]);

  return {
    items,
    error,
    refresh,
    updateStatus: (id: string, status: SessionStatus) => setItems((rows) => rows?.map((row) => row.service_session_id === id ? { ...row, status } : row) ?? null),
  };
}
