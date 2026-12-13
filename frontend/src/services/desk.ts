// A companion's chat requests and chats. No route exists for either, so this is demo data kept in this browser.
// No member is real. Billing maths stays in companions.ts.
import { ACCEPT_SECONDS, meter } from "./companions.ts";
import { getApplication, type SavedApplication, updateApplication } from "./onboarding.ts";
import { read, write } from "./storage.ts";
import { getUser } from "./user.ts";

export type ChatStatus = "requested" | "active" | "completed" | "declined" | "expired";

export interface DeskChat {
  id: string;
  /** The member's display name only: a companion never sees a phone number. */
  member: string;
  topic: string;
  status: ChatStatus;
  requested_at: string;
  started_at: string | null;
  ended_at: string | null;
  seconds: number;
}

/** The pricing policy is open, so the demo bills at one stated rate. */
export const DEMO_RATE = 8;
const KEEP_DAYS = 30;
const DAY = 86_400_000;

const iso = (ms: number) => new Date(ms).toISOString();

function chat(id: string, member: string, topic: string, status: ChatStatus, requested: number, minutes = 0): DeskChat {
  const ran = status === "completed";
  return {
    id, member, topic, status, requested_at: iso(requested), seconds: minutes * 60,
    started_at: ran ? iso(requested) : null, ended_at: ran ? iso(requested + minutes * 60_000) : null,
  };
}

export function seedChats(now: number): DeskChat[] {
  // One finished chat earlier today, so "Today" is never empty on a first look. Just after midnight it moves up.
  const early = Math.max(now - 2 * 3_600_000, new Date(now).setHours(0, 0, 0, 0));
  return [
    chat("desk-04", "Demo member D", "A long day at work", "completed", early, 14),
    chat("desk-03", "Demo member C", "Practising English", "completed", now - 2 * DAY, 22),
    chat("desk-02", "Demo member B", "Films and music", "expired", now - 3 * DAY),
    chat("desk-01", "Demo member A", "Moving to a new city", "completed", now - 6 * DAY, 9),
  ];
}

let made = 0;
export function incomingChat(now: number): DeskChat {
  return chat(`live-${now}-${(made += 1)}`, "Demo member E", "A long day at work", "requested", now);
}

const open = (c: DeskChat, now: number) => now < Date.parse(c.requested_at) + ACCEPT_SECONDS * 1000;

export function acceptChat(c: DeskChat, now: number): DeskChat {
  if (c.status !== "requested" || !open(c, now)) throw new Error("This request has closed.");
  return { ...c, status: "active", started_at: iso(now) };
}

export function declineChat(c: DeskChat): DeskChat {
  if (c.status !== "requested") throw new Error("This request has closed.");
  return { ...c, status: "declined" };
}

export function endChat(c: DeskChat, now: number): DeskChat {
  if (c.status !== "active") throw new Error("This chat is not open.");
  return { ...c, status: "completed", ended_at: iso(now), seconds: Math.max(0, Math.round((now - Date.parse(c.started_at!)) / 1000)) };
}

export const expireChats = (list: DeskChat[], now: number) =>
  list.map((c): DeskChat => (c.status === "requested" && !open(c, now) ? { ...c, status: "expired" } : c));

export const isLiveChat = (c: DeskChat) => c.status === "active";
export const isBusy = (list: DeskChat[]) => list.some((c) => c.status === "requested" || c.status === "active");

/** Whole minutes, never "0 min". */
export const lengthOf = (seconds: number) => (seconds < 60 ? "Under 1 min" : `${Math.floor(seconds / 60)} min`);

export const billed = (c: DeskChat) => meter(c.seconds, DEMO_RATE, Infinity).spent;

/** Finished, missed and declined chats from the last 30 days, newest first. */
export const past = (list: DeskChat[], now: number) =>
  list.filter((c) => c.status !== "requested" && c.status !== "active" && now - Date.parse(c.requested_at) < KEEP_DAYS * DAY)
    .sort((a, b) => b.requested_at.localeCompare(a.requested_at));

export function today(list: DeskChat[], now: number) {
  const day = new Date(now).toDateString();
  const done = list.filter((c) => c.status === "completed" && new Date(c.ended_at!).toDateString() === day);
  return {
    chats: done.length,
    minutes: Math.round(done.reduce((n, c) => n + c.seconds, 0) / 60),
    billed: done.reduce((n, c) => n + billed(c), 0),
  };
}

export const CHAT_LABEL: Record<ChatStatus, string> = {
  requested: "Waiting for you", active: "Open now", completed: "Completed", declined: "You declined", expired: "Missed",
};

/**
 * Which desk this companion has: the demo one, for an applicant approved in this browser; the chat server's, for a
 * companion account there; or none yet (in review, or a real profile with no request routes).
 */
export type DeskMode = "demo" | "account" | "none";
export const deskModeFor = (role: string | undefined, application: Pick<SavedApplication, "demoApproved"> | null): DeskMode =>
  role === "pro" ? "none" : application?.demoApproved ? "demo" : !application && role === "companion" ? "account" : "none";
export const deskMode = () => deskModeFor(getUser()?.role, getApplication());

// ---- Storage (demo) ----

// The request bar and the page under it each hold a copy; they are told when to read again.
const CHANGED = "xoto:desk";
const changed = () => { if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGED)); };
export function onDeskChange(heard: () => void) {
  window.addEventListener(CHANGED, heard);
  return () => window.removeEventListener(CHANGED, heard);
}

export function loadChats(now = Date.now()): DeskChat[] {
  const list = expireChats(read<DeskChat[] | null>("desk.chats", null) ?? seedChats(now), now);
  write("desk.chats", list);
  return list;
}

export const getChat = (id: string) => loadChats().find((c) => c.id === id);

export function putChat(next: DeskChat) {
  const list = loadChats();
  const known = list.some((c) => c.id === next.id);
  write("desk.chats", known ? list.map((c) => (c.id === next.id ? next : c)) : [next, ...list]);
  changed();
}

export const available = () => !!getApplication()?.available;
export function saveAvailable(on: boolean) {
  updateApplication({ available: on });
  changed();
}

/** Demo only: nobody reviews a browser-only application. */
export function approveDemo() {
  updateApplication({ demoApproved: true });
  changed();
}

export const blockedMembers = () => read<string[]>("desk.blocked", []);
export function setBlocked(member: string, blocked: boolean) {
  const rest = blockedMembers().filter((m) => m !== member);
  write("desk.blocked", blocked ? [...rest, member] : rest);
  changed();
}
