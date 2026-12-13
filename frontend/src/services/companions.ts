import { read, readTab, removeTab, write, writeTab } from "./storage.ts";

export type Mood = "unwind" | "fun" | "talk" | "learn";

export const MOODS: { id: Mood; label: string; line: string }[] = [
  { id: "unwind", label: "Unwind", line: "Quiet, slow conversation" },
  { id: "fun", label: "Light and fun", line: "Films, games, bad jokes" },
  { id: "talk", label: "Talk it out", line: "A long day, off your chest" },
  { id: "learn", label: "Learn and practise", line: "English, careers, new things" },
];

// Synthetic people only.
export interface Companion {
  id: string;
  name: string;
  mood: Mood;
  about: string;
  /** Hinge-style: a question and their own answer. Two each, in a synthetic voice. */
  prompts: [question: string, answer: string][];
  topics: string[];
  languages: string[];
  ratePerMin: number;
  online: boolean;
}

/** One portrait per person. To use a real photo, put it in public/companions/ and change the extension or path here. */
export const portrait = (id: string) => `/companions/${id}.svg`;

export const COMPANIONS: Companion[] = [
  { id: "c1", name: "Ira", mood: "unwind", about: "Rain, chai and slow talk. I’m good company for a quiet evening.", prompts: [["A perfect evening chat is…", "Rain on the window, chai going cold, and no plan to be anywhere."], ["I’ll never get tired of talking about…", "The one song you keep replaying this month."]], topics: ["Music", "Books", "Evenings"], languages: ["English", "Hindi"], ratePerMin: 8, online: true },
  { id: "c2", name: "Kabir", mood: "fun", about: "Cricket takes, film debates and terrible puns. You’ve been warned.", prompts: [["The hill I will die on…", "Paneer tikka belongs on every pizza. Fight me, politely."], ["Ask me about…", "Any cricket match from 2011. I remember the overs."]], topics: ["Cricket", "Films", "Memes"], languages: ["Hindi", "English"], ratePerMin: 7, online: true },
  { id: "c3", name: "Meher", mood: "talk", about: "Long day? Tell me about it. I listen more than I talk.", prompts: [["You can tell me…", "The boring, tiring, ‘it’s fine’ parts of your day. They count too."], ["I’m good at…", "Going quiet at the right moment and asking the right question after."]], topics: ["Work", "Daily life", "Family"], languages: ["English", "Punjabi", "Hindi"], ratePerMin: 9, online: true },
  { id: "c4", name: "Arjun", mood: "learn", about: "Practise spoken English with me, at your pace, no judging.", prompts: [["I’ll help you with…", "Saying the sentence in your head out loud, without the fear."], ["My teaching style…", "Small steps, fewer corrections, plenty of ‘that was good’."]], topics: ["English practice", "Interviews"], languages: ["English", "Tamil"], ratePerMin: 6, online: true },
  { id: "c5", name: "Tara", mood: "fun", about: "Board games, travel plans and the best street food in town.", prompts: [["Next trip on my list…", "Anywhere with a night train and a window seat."], ["Two truths and a lie…", "I lost at Ludo to a child. I cook well. I’ve never missed a chai break."]], topics: ["Games", "Travel", "Food"], languages: ["English", "Bengali"], ratePerMin: 6, online: true },
  { id: "c6", name: "Neel", mood: "unwind", about: "Old songs, plants and nothing urgent. Let’s slow it down.", prompts: [["A slow day looks like…", "Watering the tulsi, an old Rafi song, and nothing urgent."], ["Quietly proud of…", "A balcony garden that survived two monsoons."]], topics: ["Old songs", "Gardening"], languages: ["Marathi", "Hindi"], ratePerMin: 7, online: true },
  { id: "c7", name: "Zara", mood: "talk", about: "New city, new job? Been there. Happy to just hear you out.", prompts: [["New city, first week…", "I ate the same dosa six days running. You don’t have to figure it out alone."], ["I listen best when…", "You start in the middle. No need for the beginning."]], topics: ["Moving cities", "Work"], languages: ["Urdu", "Hindi", "English"], ratePerMin: 8, online: true },
  { id: "c8", name: "Dev", mood: "learn", about: "Careers, coding basics and how to ask for a raise.", prompts: [["Ask me how to…", "Answer ‘tell me about yourself’ without sounding like a CV."], ["Career advice I give most…", "Ask for the raise with numbers, not nerves."]], topics: ["Careers", "Tech"], languages: ["English", "Kannada"], ratePerMin: 9, online: false },
];

/** Stable order: online first, then by id. Never shuffled between visits. */
export const deckFor = (mood: Mood | "all", blocked: string[] = []) =>
  COMPANIONS.filter((c) => (mood === "all" || c.mood === mood) && !blocked.includes(c.id)).sort((a, b) => Number(b.online) - Number(a.online) || a.id.localeCompare(b.id));

export const getCompanion = (id: string) => COMPANIONS.find((c) => c.id === id);

/** What the deck shows: the mood's people minus anyone passed or blocked, with a chosen one brought to the front. */
export function deckQueue(mood: Mood | "all", gone: string[], front?: string, met: string[] = []) {
  const q = deckFor(mood, gone).sort((a, b) => Number(met.includes(a.id)) - Number(met.includes(b.id)));
  const first = q.find((c) => c.id === front);
  return first ? [first, ...q.filter((c) => c !== first)] : q;
}

/** The pass that Undo takes back: the latest one that belongs to this mood. */
export const lastPassed = (mood: Mood | "all", passed: string[], blocked: string[]) => {
  const here = deckFor(mood, blocked).map((c) => c.id);
  return passed.findLast((id) => here.includes(id));
};

// Where the deck was left, for as long as the tab lives.
export type DeckPlace = { mood: Mood | "all"; passed: string[]; front?: string; met?: string[] };
export const savedDeck = () => readTab<Partial<DeckPlace>>("deck", {});
export const saveDeck = (place: DeckPlace) => writeTab("deck", place);

/** Once a chat starts the deck moves on: they go to the back of the queue, still there to find again. */
export function markMet(id: string) {
  const { mood = "all", passed = [], front, met = [] } = savedDeck();
  saveDeck({ mood, passed, front: front === id ? undefined : front, met: [...new Set([...met, id])] });
}

// Companion chat is for adults. A self-declaration until sign-in verifies it.
export const isAdult = () => read<boolean>("adult", false);
export const confirmAdult = () => write("adult", true);

// One open chat per tab. It is kept until it ends, so Back, a reload or Urgent help never lose it.
export type Msg = {
  id: string | number;
  from: "me" | "them";
  text: string;
  createdAt?: string;
  status?: string;
  isDeleted?: boolean;
};
export type SavedChat = { id: string; seconds: number; paid: number; msgs: Msg[]; draft?: string };
export const savedChat = () => readTab<SavedChat | null>("chat", null);
export const saveChat = (chat: SavedChat) => writeTab("chat", chat);
export const dropChat = () => removeTab("chat");
/** A returning chat can use what it has already paid plus whatever the wallet holds now, and nothing else. */
export const resumeBalance = (paid: number) => paid + balance();

export const FREE_SECONDS = 60;
export const LOW_SECONDS = 2 * 60;
export const MIN_START_MINUTES = 5;
export const ACCEPT_SECONDS = 60;

/** Billing by started minute after the free one. `seconds` must not count held or paused time. */
export function meter(seconds: number, ratePerMin: number, balance: number) {
  const payable = Math.floor(balance / ratePerMin) * 60;
  const end = FREE_SECONDS + payable;
  const spent = Math.ceil(Math.max(0, Math.min(seconds, end) - FREE_SECONDS) / 60) * ratePerMin;
  const left = Math.max(0, end - seconds);
  return { spent, balance: balance - spent, secondsLeft: left, free: seconds < FREE_SECONDS, low: left > 0 && left <= LOW_SECONDS, paused: left === 0 };
}

/** What a chat of `minutes` costs, the free minute included. */
export const workedCost = (minutes: number, ratePerMin: number) => meter(minutes * 60, ratePerMin, Infinity).spent;

export const canStart = (balance: number, ratePerMin: number) => balance >= ratePerMin * MIN_START_MINUTES;

/** Why a chat cannot start, or null when it can. Checked by the sheet and again by the chat route. */
export const startProblem = (c: Companion, balance: number, blocked: string[]) =>
  blocked.includes(c.id) ? "blocked" : !c.online ? "away" : !canStart(balance, c.ratePerMin) ? "short" : null;

/** What is left, in whole minutes: a chat never shows a seconds countdown. */
export const leftLabel = (secondsLeft: number) => (secondsLeft === 0 ? "None" : secondsLeft < 60 ? "Under 1 min" : `About ${Math.floor(secondsLeft / 60)} min`);

// Only an explicit Start sends a chat request. The price sheet arms this tab for one chat, and opening the chat spends it,
// so a typed link, Back, Forward or a reload lands on a Start button instead.
const startKey = (id: string) => `xoto.start.${id}`;
export const armStart = (id: string) => window.sessionStorage.setItem(startKey(id), "1");
export const startArmed = (id: string) => window.sessionStorage.getItem(startKey(id)) !== null;
export const spendStart = (id: string) => window.sessionStorage.removeItem(startKey(id));

/** The opening line behind a topic chip; "" for anything that is not one of the companion's own topics. */
export const topicStarter = (c: Companion, index: string | null) => {
  const topic = index && /^\d+$/.test(index) ? c.topics[Number(index)] : undefined;
  return topic ? `Hi! Could we start with ${topic}?` : "";
};

export const meterRuns = (s: { live: boolean; paused: boolean; online: boolean; held: boolean }) => s.live && !s.paused && s.online && !s.held;

// Demo wallet in this browser only. Razorpay (UPI) replaces top-up on Day 4.
export const balance = () => read<number>("wallet", 0);

export function topUp(amount: number) {
  const next = balance() + amount;
  write("wallet", next);
  return next;
}

export function charge(amount: number) {
  const next = Math.max(0, balance() - amount);
  write("wallet", next);
  return next;
}

/** Takes only the part of `spent` not yet taken, so no way of leaving can dodge or double the bill. */
export function settle(spent: number, paid: number) {
  if (spent > paid) charge(spent - paid);
  return Math.max(spent, paid);
}

/** The language the visitor picked in "help me choose", or "". */
export const viewerLanguage = () => read<{ language?: string }>("onboarding", {}).language ?? "";

export const blockedIds = () => read<string[]>("blocked", []);

export function block(id: string) {
  write("blocked", [...new Set([...blockedIds(), id])]);
}
