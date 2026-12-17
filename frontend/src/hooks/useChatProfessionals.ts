import { useEffect, useState } from "react";
import { useOnline } from "./useOnline";
import { listenForNotifications, listChatProfessionals, invalidateChatProfessionals, loadChatPresenceFallback, type ChatProfessional, type ChatPresence } from "../services/chat";
import { subscribeDirectoryPresence } from "../services/presence";

export function useChatProfessionals(attempt = 0, enabled = true) {
  const online = useOnline();
  const [people, setPeople] = useState<ChatProfessional[]>([]);
  const [presence, setPresence] = useState<Record<string, { status: ChatPresence; available?: boolean }>>({});
  const [fallback, setFallback] = useState<Record<string, ChatPresence | undefined>>({});
  const [problem, setProblem] = useState("");
  const [loading, setLoading] = useState(true);
  const ids = JSON.stringify(people.map((person) => person.id));
  const awaitingPresence = people.some((person) => !presence[person.id] || presence[person.id].status === "unknown");

  useEffect(() => {
    if (!online || !enabled) return;
    let active = true;
    let pending = false;
    let queued = false;
    let retries = 0;
    let timer: ReturnType<typeof setTimeout>;

    async function load() {
      if (!active || document.hidden) return;
      if (pending) {
        queued = true;
        return;
      }
      clearTimeout(timer);
      pending = true;
      try {
        const result = await listChatProfessionals();
        if (active) {
          setPeople(result);
          setProblem("");
          retries = 0;
        }
      } catch (error) {
        if (active) {
          setProblem(error instanceof Error ? error.message : "Could not load people.");
          if (retries < 3) timer = setTimeout(() => void load(), 2_000 * 2 ** retries++);
        }
      } finally {
        pending = false;
        if (active) setLoading(false);
        if (queued) {
          queued = false;
          void load();
        }
      }
    }

    const refresh = () => void load();
    if (attempt) invalidateChatProfessionals();
    refresh();
    const stop = listenForNotifications({ onConnect: refresh, onDirectoryChange: refresh });
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      stop();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [attempt, enabled, online]);

  useEffect(() => {
    if (!enabled || !online) return;
    const subscriptions = (JSON.parse(ids) as string[]).map((id) =>
      subscribeDirectoryPresence(id, (status, available) => {
        setPresence((current) => ({ ...current, [id]: { status, available } }));
      }),
    );
    return () => subscriptions.forEach((stop) => stop());
  }, [enabled, ids, online]);

  useEffect(() => {
    if (!enabled || !online || !awaitingPresence) return;
    let active = true;
    // Give RTDB time to connect. This snapshot is only a fallback for an unavailable live feed.
    const timer = setTimeout(() => {
      void loadChatPresenceFallback().then((items) => {
        if (active) setFallback(Object.fromEntries(items.map((item) => [item.id, item.presence_status])));
      }, () => {});
    }, 5_000);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [awaitingPresence, enabled, ids, online]);

  return {
    people: people.map((item): ChatProfessional => ({
      ...item,
      availability_status: presence[item.id]?.available === undefined
        ? item.availability_status
        : presence[item.id].available ? "available" : "away",
      presence_status: online
        ? presence[item.id]?.status && presence[item.id].status !== "unknown"
          ? presence[item.id].status
          : fallback[item.id] ?? item.presence_status
        : "unknown",
    })),
    problem,
    loading: online && loading,
  };
}
