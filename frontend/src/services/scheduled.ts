import { ApiError, backend, type CallMode } from "@/services/backend";

export const durations = [5, 10, 15, 20, 30, 45, 60];
const formatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short",
});
const dayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
});
export const istTime = (time: string) => formatter.format(new Date(time)) + " IST";
export const istDay = (time: string | number) => {
  const parts = Object.fromEntries(dayFormatter.formatToParts(new Date(time)).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};
export const istInput = (time: string) => new Date(Date.parse(time) + 19_800_000).toISOString().slice(0, 16);
export const fromIst = (time: string) => new Date(`${time}:00+05:30`).toISOString();

export type Slot = { start_at: string; duration_minutes: number };
export type Booking = Slot & {
  id: string;
  client_name?: string;
  professional_name?: string;
  session_type: CallMode;
  method: "slot" | "custom";
  status: string;
  confirmed_at?: string;
  join_deadline: string;
  request_expires_at?: string;
  service_session_id?: string;
  invitation?: { expires_at: string; created_at: string };
  proposal?: Slot & { by: "user" | "professional"; expires_at: string };
  cancellation_reason?: string;
  late_cancellation?: boolean;
  replacement_booking_id?: string;
};
export type BookingAction = "approve" | "reject" | "cancel" | "propose" | "accept_change"
  | "reject_change" | "invite" | "accept_call" | "decline_call";
export type Rules = Record<"weekly" | "additional" | "blocked", Record<string, [number, number][]>>;
export type BookingPage = { items: Booking[]; next_cursor: string | null; server_now: string };

const json = (method: string, body: object) => ({ method, body: JSON.stringify(body) });
export const scheduled = {
  list: (view: "active" | "history" | "reminders", cursor?: string | null) =>
    backend.scheduled<BookingPage>(`?${new URLSearchParams({ view, ...(cursor ? { cursor } : {}) })}`),
  detail: (id: string) => backend.scheduled<Booking>(`/${encodeURIComponent(id)}`),
  slots: (id: string, day: string, mode: CallMode, minutes: number) => backend.scheduled<{ slots: string[] }>(
    `/slots/${encodeURIComponent(id)}?${new URLSearchParams({ day, session_type: mode, duration_minutes: String(minutes) })}`),
  book: (body: Slot & { professional_id: string; session_type: CallMode; method: Booking["method"]; request_id: string }) =>
    backend.scheduled<Booking>("", json("POST", body)),
  action: (booking: Booking, action: BookingAction, payload?: { slot?: Slot; reason?: string }) =>
    backend.scheduled<Booking>(`/${encodeURIComponent(booking.id)}/actions`, json("POST", {
      action, ...payload,
      ...(action === "accept_change" || action === "reject_change" ? { expected_at: booking.proposal?.expires_at } : {}),
      ...(action === "accept_call" || action === "decline_call" ? { expected_at: booking.invitation?.created_at } : {}),
    })),
  availability: () => backend.scheduled<Partial<Rules>>("/availability"),
  saveAvailability: (rules: Rules) => backend.scheduled<{ commitments: string[] }>("/availability", json("PUT", rules)),
  busyCall: () => backend.scheduled<{ session_id: string | null }>("/busy-call"),
  analytics: () => backend.scheduled<Record<string, number>>("/analytics"),
};
export function scheduleError(error: unknown) {
  return error instanceof ApiError ? error.detail || error.message
    : error instanceof Error ? error.message : "Could not update the booking.";
}
