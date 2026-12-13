import { read, write } from "./storage.ts";
import type { Mode, SessionState } from "./types.ts";

export interface Session {
  id: string;
  proId: string;
  proName: string;
  mode: Mode;
  priceInr: number;
  blockMinutes: number;
  state: SessionState;
  createdAt: number;
  slot?: string;
  startedAt?: number;
  endedAt?: number;
}

const NEXT: Record<SessionState, SessionState[]> = {
  requested: ["accepted", "declined", "expired", "cancelled"],
  accepted: ["payment_pending", "cancelled", "expired"],
  payment_pending: ["paid", "failed", "cancelled"],
  paid: ["live", "cancelled"],
  live: ["ended", "failed"],
  failed: ["payment_pending", "cancelled"],
  ended: [],
  declined: [],
  expired: [],
  cancelled: [],
};

export function transition(s: Session, to: SessionState, now = Date.now()): Session {
  if (!NEXT[s.state].includes(to)) throw new Error(`A ${s.state} session can't become ${to}`);
  return { ...s, state: to, startedAt: to === "live" ? now : s.startedAt, endedAt: to === "ended" ? now : s.endedAt };
}

/** A state in words a member can read. */
export const STATE_LABEL: Record<SessionState, string> = {
  requested: "Waiting for an answer",
  accepted: "Accepted, pay to confirm",
  payment_pending: "Waiting for payment",
  paid: "Paid, ready to join",
  live: "In progress",
  ended: "Completed",
  declined: "Declined",
  expired: "No answer",
  cancelled: "Cancelled",
  failed: "Payment failed",
};

export const WARN_SECONDS = 5 * 60;

export function callTimer(startedAt: number, blockMinutes: number, now: number) {
  const total = blockMinutes * 60;
  const used = Math.min(total, Math.max(0, Math.floor((now - startedAt) / 1000)));
  const left = total - used;
  return { used, left, warn: left > 0 && left <= WARN_SECONDS, over: left === 0 };
}

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export const listSessions = () => read<Session[]>("sessions", []);
export const getSession = (id: string) => listSessions().find((s) => s.id === id);

export function saveSession(s: Session) {
  write("sessions", [s, ...listSessions().filter((x) => x.id !== s.id)]);
  return s;
}
