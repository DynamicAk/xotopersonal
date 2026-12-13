// Reviewing applications as an admin: the checks and the reading of the server's answers. No screen code here.
import { AREAS } from "../content/apply.ts";
import { chars } from "./application.ts";
import { ApiError, type ProfessionalProfile } from "./backend.ts";
import { MOODS } from "./companions.ts";

export const REASON_MAX = 1000;
export type Decision = "approve" | "reject";

/** Older applications may lack a name, type, or other review details. */
export type AdminApplication = Omit<Partial<ProfessionalProfile>, "additional_data"> & { professional_id: string; created_at?: unknown; verification_document_paths?: string[]; verification_file_ids?: string[]; email?: string; additional_data?: unknown };

/** The reason is required for approve as well as reject, and the applicant can read it. */
export function reasonProblem(reason: string): string {
  const n = chars(reason.trim());
  if (n < 1) return "Write a reason. The applicant may be able to read it.";
  if (n > REASON_MAX) return `Keep the reason to ${REASON_MAX.toLocaleString("en-IN")} characters.`;
  return "";
}

export const reviewBody = (decision: Decision, reason: string) => ({ decision, reason: reason.trim() });

export type Outcome =
  | { kind: "done" }
  /** The review was written but the applicant's access was not updated. Reviewing again would only answer 409. */
  | { kind: "needs-sync" }
  /** Someone else got there first, or the applicant is gone. */
  | { kind: "already" }
  | { kind: "blocked"; message: string }
  /** Signed out, or not an admin. */
  | { kind: "gate" }
  | { kind: "failed"; message: string };

const detailOf = (e: ApiError) => e.detail ?? e.message;

/** `null` means the request succeeded. */
export function classifyReview(error: unknown): Outcome {
  if (error === null) return { kind: "done" };
  if (!(error instanceof ApiError)) return { kind: "failed", message: error instanceof Error ? error.message : "Something went wrong. Try again." };
  const { status, detail } = error;
  if (status === 503 && detail?.startsWith("Review saved")) return { kind: "needs-sync" };
  if (status === 409 && detail === "Application already reviewed") return { kind: "already" };
  if (status === 404) return { kind: "already" };
  if (status === 409) return { kind: "blocked", message: detailOf(error) };
  if (status === 400) return { kind: "blocked", message: "This application can’t be reviewed by you. If it is your own, another admin has to review it." };
  if (status === 401 || status === 403) return { kind: "gate" };
  return { kind: "failed", message: error.message };
}

export function classifySync(error: unknown): Outcome {
  if (error === null) return { kind: "done" };
  if (!(error instanceof ApiError)) return { kind: "failed", message: error instanceof Error ? error.message : "Something went wrong. Try again." };
  if (error.status === 401 || error.status === 403) return { kind: "gate" };
  if (error.status === 409 || error.status === 400) return { kind: "blocked", message: detailOf(error) };
  return { kind: "failed", message: error.message };
}

const time = (v: unknown): number | null => {
  const ms = typeof v === "string" ? Date.parse(v) : typeof v === "object" && v !== null && typeof (v as { seconds?: unknown }).seconds === "number" ? (v as { seconds: number }).seconds * 1000 : NaN;
  return Number.isFinite(ms) ? ms : null;
};

/** "8 Dec 2026", or nothing at all when the server's date cannot be read. */
export function appliedOn(created: unknown): string {
  const ms = time(created);
  return ms === null ? "" : new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/** Oldest first, so the longest wait is on top. Items with no readable date follow in the order given; items with no id are dropped. */
export function queue(items: unknown[]): AdminApplication[] {
  const real = (Array.isArray(items) ? items : []).filter((i): i is AdminApplication => typeof i === "object" && i !== null && typeof (i as { professional_id?: unknown }).professional_id === "string" && !!(i as { professional_id: string }).professional_id);
  const dated = real.filter((i) => time(i.created_at) !== null).sort((a, b) => (time(a.created_at) as number) - (time(b.created_at) as number));
  return [...dated, ...real.filter((i) => time(i.created_at) === null)];
}

export type Status = "pending" | "approved" | "rejected";
export const STATUSES: Status[] = ["pending", "approved", "rejected"];
export interface Counts { total: number; pending: number; approved: number; rejected: number; exact: boolean }

const whole = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;

export const LIMIT = 100;

/** The server's counts when it sends sound ones; otherwise a tally of the list, exact only while the list is shorter than its cap. */
export function countsFrom(items: AdminApplication[], server: unknown): Counts {
  const c = server as Record<string, unknown> | null | undefined;
  if (c && whole(c.total) && whole(c.pending) && whole(c.approved) && whole(c.rejected)) return { total: c.total, pending: c.pending, approved: c.approved, rejected: c.rejected, exact: true };
  const n = (s: Status) => items.filter((i) => i.approval_status === s).length;
  return { total: items.length, pending: n("pending"), approved: n("approved"), rejected: n("rejected"), exact: items.length < LIMIT };
}

export const areaLabel = (v: string) => AREAS.find((a) => a.value === v)?.label ?? v;
export const whoIs = (a: AdminApplication) => a.display_name?.trim() || a.title?.trim() || "Applicant";

/** Whether the typed words appear in the name, title, id, email, registration or area names. A blank search matches everything. */
export function matches(a: AdminApplication, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = [a.display_name, a.title, a.professional_id, a.email, a.registration_number, ...(a.specialization ?? []).flatMap((s) => [s, areaLabel(s)])];
  return hay.some((h) => typeof h === "string" && h.toLowerCase().includes(q));
}

const KINDS: Record<string, string> = { therapist: "Registered professional", companion: "Companion" };
export const kindOf = (a: AdminApplication) => (a.applicant_type ? KINDS[a.applicant_type] ?? "" : "");

/** The route is not built on the server yet (FastAPI answers "Not Found", or 405 for a wrong method), as opposed to a route that says "Applicant not found". */
export const isMissing = (e: unknown) => e instanceof ApiError && (e.status === 405 || (e.status === 404 && e.detail === "Not Found"));

interface ListApi {
  listApplications: (status?: Status) => Promise<{ items: unknown[]; counts?: unknown }>;
  listPending: (limit?: number) => Promise<{ items: unknown[] }>;
}

/**
 * The applications for a status (all when none). Until the server has the full list, the pending list stands in, flagged `partial`:
 * it can answer "pending" and nothing else.
 */
export async function loadApplications(api: ListApi, status: Status | undefined): Promise<{ items: AdminApplication[]; counts?: Counts; partial: boolean }> {
  try {
    const { items, counts } = await api.listApplications(status);
    const list = queue(items);
    return { items: list, counts: countsFrom(list, counts), partial: false };
  } catch (e) {
    if (!isMissing(e)) throw e;
    if (status && status !== "pending") return { items: [], partial: true };
    return { items: queue((await api.listPending()).items), partial: true };
  }
}

export interface AdminUser { uid: string; email?: string; display_name?: string; role?: string; account_status?: string; created_at?: unknown }

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);

/** Only entries with an id (`uid`, or `user_id` as the users collection stores it), and only the fields the server really sent. */
export function toUsers(items: unknown[]): AdminUser[] {
  return (Array.isArray(items) ? items : []).flatMap((i) => {
    const u = i as Record<string, unknown> | null;
    const uid = u && typeof u === "object" ? str(u.uid) ?? str(u.user_id) : undefined;
    return u && uid ? [{ uid, email: str(u.email), display_name: str(u.display_name), role: str(u.role), account_status: str(u.account_status), created_at: u.created_at }] : [];
  });
}

export type ApplicantType = "therapist" | "companion";

/** A type change needs a different type and the applicant's consent. Empty when it can be sent. */
export function typeChangeProblem(current: string | undefined, next: ApplicantType, consented: boolean): string {
  if (!current) return "The application does not say which type it is, so there is nothing to change.";
  if (current === next) return "The application is already that type.";
  return consented ? "" : "Tick the box once the applicant has agreed to this change.";
}

/** A companion's mood and prompts, from whatever `additional_data` holds. Nothing is invented. */
export function companionDetails(a: AdminApplication): { mood: string; prompts: { question: string; answer: string }[] } {
  const d = (a.additional_data ?? {}) as { mood?: unknown; prompts?: unknown };
  const mood = typeof d.mood === "string" ? MOODS.find((m) => m.id === d.mood)?.label ?? d.mood : "";
  const prompts = (Array.isArray(d.prompts) ? d.prompts : []).flatMap((p) => {
    const x = p as { question?: unknown; answer?: unknown } | null;
    return x && typeof x.question === "string" && typeof x.answer === "string" && x.answer.trim() ? [{ question: x.question, answer: x.answer }] : [];
  });
  return { mood, prompts };
}
