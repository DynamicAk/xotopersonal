import { useEffect, useState } from "react";
import { loadChats, onDeskChange } from "@/services/desk";

/** The companion's chats, re-read whenever any part of the screen changes one. Client only. */
export function useDesk() {
  const [list, setList] = useState(loadChats);
  useEffect(() => onDeskChange(() => setList(loadChats())), []);
  return list;
}
