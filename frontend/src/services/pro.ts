// A professional's bookings, shaped like `service_sessions` in backend/schema.json V7 (UTC timestamps, integer paise).
// No session route exists yet, so everything here is demo data kept in this browser. No client is real.
import { CONCERNS } from "../content/concerns.ts";
import type { ProfessionalProfile } from "./backend.ts";
import { PROFESSIONALS } from "./professionals.ts";
import type { Session } from "./sessions.ts";
import { read, write } from "./storage.ts";

export type BookingStatus = "requested" | "accepted" | "active" | "paused" | "completed" | "cancelled" | "rejected" | "expired" | "failed";

export interface Booking {
  service_session_id: string;
  session_type: "audio" | "video";
  status: BookingStatus;
  requested_at: string;
  request_expires_at: string | null;
  scheduled_at: string | null;
  started_at: string | null;
  ended_at: string | null;
  duration_seconds: number;
  // schema.json says "agreed model, mode, amount and currency"; the key names and block_minutes are our proposal.
  pricing_snapshot: { model: "fixed_price"; mode: "audio" | "video"; amount: number; currency: "INR"; block_minutes: number };
  secured_amount_paise: number;
  charged_amount_paise: number;
  end_reason: string | null;
  /** Proposed, not in schema V7 (docs/backend-proposals.md): the client's counterpart of `professional_name_snapshot`. */
  client_name_snapshot: string;
}

/** The demo professional account is the first synthetic person in the public list. */
export const DEMO_PRO = PROFESSIONALS[0];
export const REQUEST_SECONDS = 60;
const PRICE = DEMO_PRO.priceInr * 100;

const iso = (ms: number) => new Date(ms).toISOString();

function booking(id: string, client: string, type: Booking["session_type"], status: BookingStatus, requested: number, more: Partial<Booking> = {}): Booking {
  return {
    service_session_id: id, client_name_snapshot: client, session_type: type, status, requested_at: iso(requested),
    request_expires_at: null, scheduled_at: null, started_at: null, ended_at: null, duration_seconds: 0,
    pricing_snapshot: { model: "fixed_price", mode: type, amount: PRICE, currency: "INR", block_minutes: DEMO_PRO.blockMinutes },
    secured_amount_paise: 0, charged_amount_paise: 0, end_reason: null, ...more,
  };
}

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** A clock time `days` from now, so demo bookings fall at hours a person would book. */
function at(now: number, days: number, hour: number, minute = 0) {
  const d = new Date(now);
  d.setDate(d.getDate() + days);
  d.setHours(hour, minute, 0, 0);
  return d.getTime();
}

export function seed(now: number): Booking[] {
  // The first booking is about ten minutes away, so there is always one to rehearse joining.
  const soon = Math.ceil((now + 6 * MIN) / (5 * MIN)) * 5 * MIN;
  const ahead = (id: string, client: string, type: Booking["session_type"], when: number, paid: boolean) =>
    booking(id, client, type, "accepted", now - DAY, { scheduled_at: iso(when), secured_amount_paise: paid ? PRICE : 0 });
  const done = (id: string, client: string, type: Booking["session_type"], when: number, minutes: number) =>
    booking(id, client, type, "completed", when - HOUR, {
      scheduled_at: iso(when), started_at: iso(when), ended_at: iso(when + minutes * MIN),
      duration_seconds: minutes * 60, secured_amount_paise: PRICE, charged_amount_paise: PRICE,
    });
  const off = (id: string, client: string, type: Booking["session_type"], status: BookingStatus, when: number, reason: string | null = null) =>
    booking(id, client, type, status, when - HOUR, { scheduled_at: status === "expired" ? null : iso(when), end_reason: reason });
  return [
    ahead("demo-101", "Demo client A", "video", soon, true),
    ahead("demo-102", "Demo client B", "audio", at(now, 1, 10), false),
    ahead("demo-103", "Demo client C", "audio", at(now, 2, 18, 30), true),
    done("demo-091", "Demo client D", "audio", at(now, -1, 18, 30), 48),
    done("demo-087", "Demo client A", "video", at(now, -3, 11), 50),
    off("demo-082", "Demo client E", "audio", "cancelled", at(now, -5, 17), "cancelled_by_client"),
    off("demo-076", "Demo client F", "video", "expired", at(now, -8, 20)),
    done("demo-064", "Demo client C", "audio", at(now, -12, 10), 41),
    off("demo-031", "Demo client G", "video", "rejected", at(now, -40, 12)),
  ];
}

/** A new instant request, as the presence channel would deliver it. */
export const incoming = (now: number): Booking =>
  booking(`live-${now}`, "Demo client H", "audio", "requested", now, { request_expires_at: iso(now + REQUEST_SECONDS * 1000) });

const need = (b: Booking, status: BookingStatus, doing: string) => {
  if (b.status !== status) throw new Error(`A ${b.status} session can't be ${doing}`);
};

export function accept(b: Booking, now: number): Booking {
  need(b, "requested", "accepted");
  if (b.request_expires_at && now >= Date.parse(b.request_expires_at)) throw new Error("This request has expired");
  return { ...b, status: "accepted" };
}

export function reject(b: Booking): Booking {
  need(b, "requested", "declined");
  return { ...b, status: "rejected" };
}

export function cancelBooking(b: Booking, now: number): Booking {
  need(b, "accepted", "cancelled");
  return { ...b, status: "cancelled", ended_at: iso(now), end_reason: "cancelled_by_professional" };
}

/** Demo stand-in for a verified client payment. */
export function fund(b: Booking): Booking {
  need(b, "accepted", "paid for");
  return { ...b, secured_amount_paise: b.pricing_snapshot.amount };
}

export const expire = (list: Booking[], now: number): Booking[] =>
  list.map((b) => (b.status === "requested" && b.request_expires_at && now >= Date.parse(b.request_expires_at) ? { ...b, status: "expired" } : b));

export const canStart = (b: Booking) => b.status === "accepted" && b.secured_amount_paise >= b.pricing_snapshot.amount;

export const isLive = (b: Booking) => b.status === "active" || b.status === "paused";

// shortcut: the contract sets no joining window; take the server's once sessions exist.
export const JOIN_EARLY_MINUTES = 15;

/** A booked time that ran out with nobody starting. The server has to close these; the screens stop offering them. */
export const missed = (b: Booking, now: number) =>
  b.status === "accepted" && !!b.scheduled_at && now >= Date.parse(b.scheduled_at) + b.pricing_snapshot.block_minutes * MIN;

/** Whether the waiting room is offered now: a live call, or a paid one that is instant or about to start. */
export const canJoin = (b: Booking, now = Date.now()) =>
  isLive(b) || (canStart(b) && !missed(b, now) && (!b.scheduled_at || Date.parse(b.scheduled_at) - now <= JOIN_EARLY_MINUTES * MIN));

/** Why the waiting room is shut for a booking that is still accepted; null when it isn't shut. */
export function whyShut(b: Booking, now: number): string | null {
  if (b.status !== "accepted" || canJoin(b, now)) return null;
  if (missed(b, now)) return "This session didn’t start in time";
  return canStart(b) ? `The waiting room opens ${JOIN_EARLY_MINUTES} minutes before the start` : "Waiting for the client to pay";
}

/** The contract allows no two sessions at once: a live call, or an instant request already accepted, holds the reservation. */
export const holding = (list: Booking[]) => list.find((b) => isLive(b) || (b.status === "accepted" && !b.scheduled_at));
export const isBusy = (list: Booking[]) => !!holding(list);

export const OPEN_STATUSES: BookingStatus[] = ["accepted", "active", "paused"];
const CLOSED: BookingStatus[] = ["completed", "cancelled", "rejected", "expired", "failed"];
const startsAt = (b: Booking) => b.scheduled_at ?? b.requested_at;
export const happenedAt = (b: Booking) => b.ended_at ?? b.scheduled_at ?? b.requested_at;

export const upcoming = (list: Booking[], now = Date.now()) =>
  list.filter((b) => OPEN_STATUSES.includes(b.status) && !missed(b, now)).sort((a, b) => startsAt(a).localeCompare(startsAt(b)));
export const history = (list: Booking[], now = Date.now()) =>
  list.filter((b) => CLOSED.includes(b.status) || missed(b, now)).sort((a, b) => happenedAt(b).localeCompare(happenedAt(a)));

/** The booking that a session accepted now would run into. */
export function clashing(request: Booking, list: Booking[], now: number) {
  const done = now + request.pricing_snapshot.block_minutes * MIN;
  return upcoming(list, now).find((b) => b.scheduled_at && Date.parse(b.scheduled_at) < done);
}

export function totals(list: Booking[]) {
  const done = list.filter((b) => b.status === "completed");
  return {
    sessions: done.length,
    seconds: done.reduce((n, b) => n + b.duration_seconds, 0),
    paidPaise: done.reduce((n, b) => n + b.charged_amount_paise, 0),
  };
}

export function bookingLabel(b: Booking, now = Date.now()): string {
  if (missed(b, now)) return "Didn’t start";
  switch (b.status) {
    case "requested": return "Waiting for your answer";
    case "accepted": return canStart(b) ? "Paid" : "Waiting for payment";
    case "active": return "In progress";
    case "paused": return "Paused";
    case "completed": return "Completed";
    case "cancelled": return b.end_reason === "cancelled_by_client" ? "Client cancelled" : "You cancelled";
    case "rejected": return "You declined";
    case "expired": return "Missed";
    case "failed": return "Failed";
  }
}

export const modeLabel = (b: Booking) => (b.session_type === "audio" ? "Voice" : "Video");

/** The booking as the call screen reads it. `proName` there is "the other person's name". */
export function toCall(b: Booking): Session {
  const state = canStart(b) ? "paid" : isLive(b) ? "live" : b.status === "completed" ? "ended" : b.status === "accepted" ? "accepted" : "cancelled";
  return {
    id: b.service_session_id, proId: DEMO_PRO.id, proName: b.client_name_snapshot, mode: b.session_type === "audio" ? "voice" : "video",
    priceInr: b.pricing_snapshot.amount / 100, blockMinutes: b.pricing_snapshot.block_minutes, state, createdAt: Date.parse(b.requested_at),
    startedAt: b.started_at ? Date.parse(b.started_at) : undefined, endedAt: b.ended_at ? Date.parse(b.ended_at) : undefined,
  };
}

/** What the call screen changed, written back in the contract's words. */
export function applyCall(b: Booking, s: Session): Booking {
  const started_at = s.startedAt ? iso(s.startedAt) : b.started_at;
  if (s.state === "live") return { ...b, status: "active", started_at };
  if (s.state !== "ended") return b;
  const used = Math.round(((s.endedAt ?? 0) - (s.startedAt ?? 0)) / 1000);
  return {
    ...b, status: "completed", started_at, ended_at: iso(s.endedAt!),
    duration_seconds: Math.max(0, Math.min(used, s.blockMinutes * 60)), charged_amount_paise: b.secured_amount_paise,
  };
}

// ---- Storage (demo) ----

// The request bar and the page under it each hold a copy; they are told when to read again.
const CHANGED = "xoto:pro";
const changed = () => { if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGED)); };
export function onProChange(heard: () => void) {
  window.addEventListener(CHANGED, heard);
  return () => window.removeEventListener(CHANGED, heard);
}

const dayOf = (ms: number) => new Date(ms).toDateString();

/** shortcut: demo bookings are re-dealt each day so "Coming up" is never in the past; drop with GET /sessions. */
export function loadBookings(now = Date.now()): Booking[] {
  const saved = read<{ day: string; list: Booking[] } | null>("pro.bookings", null);
  const list = expire(saved?.day === dayOf(now) ? saved.list : seed(now), now);
  saveBookings(list, now);
  return list;
}

export const saveBookings = (list: Booking[], now = Date.now()) => write("pro.bookings", { day: dayOf(now), list });

export const getBooking = (id: string) => loadBookings().find((b) => b.service_session_id === id);

/** Replace one booking and return the new list. */
export function putBooking(next: Booking): Booking[] {
  const list = loadBookings();
  const known = list.some((b) => b.service_session_id === next.service_session_id);
  const out = known ? list.map((b) => (b.service_session_id === next.service_session_id ? next : b)) : [next, ...list];
  saveBookings(out);
  changed();
  return out;
}

export const savedAvailability = () => read<boolean>("pro.available", false);
export function saveAvailability(available: boolean) {
  write("pro.available", available);
  changed();
}

// ---- Profile ----

export type ProfileEdit = Pick<ProfessionalProfile, "title" | "specialization" | "bio">;

const demoProfile = (): ProfessionalProfile => ({
  professional_id: DEMO_PRO.id,
  title: "Clinical psychologist",
  specialization: CONCERNS.filter((c) => DEMO_PRO.concerns.includes(c.id)).map((c) => c.id),
  bio: "I work at your pace. We start with what is hardest this week, and you decide how much to say.",
  qualifications: [DEMO_PRO.qualification],
  experience_years: null,
  verification_status: "verified",
  approval_status: "approved",
  availability_status: savedAvailability() ? "available" : "away",
  is_therapist: true,
});

export const loadDemoProfile = (): ProfessionalProfile => ({ ...demoProfile(), ...read<Partial<ProfileEdit>>("pro.profile", {}) });
export const saveDemoProfile = (edit: ProfileEdit) => write("pro.profile", edit);

// Limits of `ProfileUpdate` in backend/routes/professionals.py.
export function profileProblem({ title, specialization, bio }: ProfileEdit): string {
  if (!title.trim()) return "Add a title.";
  if (title.trim().length > 120) return "Keep the title to 120 characters.";
  if (!specialization.length) return "Pick at least one thing you help with.";
  if (specialization.length > 20) return "Pick at most 20 things.";
  if (bio.length > 3000) return "Keep the text about you to 3000 characters.";
  return "";
}
