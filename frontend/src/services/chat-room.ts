// What a chat screen holds on to: messages that may still be on their way, and when to say "typing".

export type RoomMessage = { id: string; sender: string; text: string; createdAt: string; state?: "sending" | "failed" };

/** Adds or replaces by id, so the server's copy settles the one shown while sending. */
export function upsertMessage(list: RoomMessage[], message: RoomMessage): RoomMessage[] {
  return list.some((item) => item.id === message.id)
    ? list.map((item) => (item.id === message.id ? message : item))
    : [...list, message];
}

/** The server's history, plus anything of ours it does not hold yet. */
export function withHistory(current: RoomMessage[], history: RoomMessage[]): RoomMessage[] {
  const held = new Set(history.map((item) => item.id));
  return [...history, ...current.filter((item) => item.state && !held.has(item.id))];
}

/** A late failure never un-sends a message the server has already echoed. */
export function markFailed(list: RoomMessage[], id: string): RoomMessage[] {
  return list.map((item) => (item.id === id && item.state === "sending" ? { ...item, state: "failed" } : item));
}

/** Says "typing" once per burst (again every `repeat` ms) and "stopped" after `idle` ms of quiet. */
export function typingSignal(start: () => void, stop: () => void, idle = 1500, repeat = 2000) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saidAt: number | null = null;
  function end() {
    clearTimeout(timer);
    if (saidAt === null) return;
    saidAt = null;
    stop();
  }
  function key(hasText: boolean) {
    if (!hasText) return end();
    const now = Date.now();
    if (saidAt === null || now - saidAt >= repeat) {
      saidAt = now;
      start();
    }
    clearTimeout(timer);
    timer = setTimeout(end, idle);
  }
  return { key, end };
}

/** "Today", "Yesterday", or the date; empty when the time cannot be read. */
export function dayLabel(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const day = date.toDateString();
  if (day === now.toDateString()) return "Today";
  if (day === new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toDateString()) return "Yesterday";
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: date.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}

/** Whether this message opens a new run of bubbles: another sender, five quiet minutes, or another day. */
export function startsGroup(previous: RoomMessage | undefined, message: RoomMessage): boolean {
  if (!previous || previous.sender !== message.sender) return true;
  const sent = new Date(message.createdAt);
  const before = new Date(previous.createdAt);
  return sent.toDateString() !== before.toDateString() || sent.getTime() - before.getTime() > 5 * 60_000;
}

/** "Open", not "active": all we know is that the request was accepted, not that anyone is on the screen. */
export const CHAT_OPEN = "Chat open";

const ROOM_STATUS: Record<string, string> = { active: CHAT_OPEN, accepted: "Joining chat", requested: "Waiting for them to accept", declined: "Declined", ended: "Chat ended" };

/** The header line for a request or chat state; null for one that adds nothing ("inactive" trails a decline). */
export const roomStatus = (state: string): string | null => ROOM_STATUS[state] ?? null;

type Parties = { user_id: string; professional_id: string; requester_name?: string; professional_name?: string };

/** Who the viewer is chatting with, and whether the viewer is the one who answers. */
export function peerOf(chat: Parties, viewer: string | undefined) {
  return viewer === chat.professional_id
    ? { id: chat.user_id, name: chat.requester_name ?? "Member", hosting: true }
    : { id: chat.professional_id, name: chat.professional_name ?? "Professional", hosting: false };
}

// Memory only, gone on reload: a half-written counselling message is not left on the device.
const drafts = new Map<string, string>();

export const draftOf = (user: string | undefined, chat: string) => drafts.get(`${user}:${chat}`) ?? "";

export function keepDraft(user: string | undefined, chat: string, text: string) {
  if (text) drafts.set(`${user}:${chat}`, text);
  else drafts.delete(`${user}:${chat}`);
}

export function compareChatPosition(firstAt: string, firstId: string, secondAt: string, secondId: string) {
  const time = Date.parse(firstAt) - Date.parse(secondAt);
  if (time) return time;
  const fraction = (value: string) => (value.match(/\.(\d+)/)?.[1] ?? "").padEnd(9, "0");
  const firstFraction = fraction(firstAt);
  const secondFraction = fraction(secondAt);
  if (firstFraction !== secondFraction) return firstFraction < secondFraction ? -1 : 1;
  return firstId === secondId ? 0 : firstId < secondId ? -1 : 1;
}

export function mergeChatHistory(current: RoomMessage[], incoming: RoomMessage[]) {
  const messages = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) messages.set(message.id, message);
  return [...messages.values()].sort((a, b) =>
    compareChatPosition(a.createdAt, a.id, b.createdAt, b.id));
}
