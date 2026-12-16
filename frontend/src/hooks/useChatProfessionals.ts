import { useEffect, useState } from "react";
import { useOnline } from "./useOnline";
import { listChatProfessionals, type ChatProfessional } from "../services/chat";

export function useChatProfessionals(attempt = 0, enabled = true) {
  const online = useOnline();
  const [people, setPeople] = useState<ChatProfessional[]>([]);
  const [problem, setProblem] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!online || !enabled) return;
    let active = true;
    let pending = false;
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      if (!active || pending || document.hidden) return;
      clearTimeout(timer);
      pending = true;
      try {
        const result = await listChatProfessionals();
        if (active) { setPeople(result); setProblem(""); }
      } catch (error) {
        if (active) {
          setPeople((items) => items.map((item) => ({ ...item, presence_status: "unknown" })));
          setProblem(error instanceof Error ? error.message : "Could not load people.");
        }
      } finally {
        pending = false;
        if (active) {
          setLoading(false);
          timer = setTimeout(() => void load(), 5000);
        }
      }
    }
    const refresh = () => void load();
    refresh();
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [attempt, enabled, online]);

  return {
    people: online ? people : people.map((item): ChatProfessional => ({ ...item, presence_status: "unknown" })),
    problem,
    loading: online && loading,
  };
}
