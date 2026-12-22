import { firebaseIdToken } from "./firebase.ts";
import type { DownloadPermission, StoragePurpose, StorageStatus, UploadPermission } from "./fileStorage.ts";

// Authenticated client for the implemented FastAPI routes.
export type BackendRole = "user" | "professional" | "admin";

/** GET /auth/me */
export interface AuthMe {
  uid: string;
  role: BackendRole;
  account_status: "active";
}

export interface UserProfile extends AuthMe {
  display_name: string | null;
  email: string | null;
  phone: string | null;
  photo_file_id: string | null;
  google_photo_url: string | null;
  profile_completed: boolean;
}

/** The parts of a professional_profiles document the app reads (GET /professionals/me returns the whole document). */
export interface ProfessionalProfile extends PricingFields {
  professional_id: string;
  title: string;
  specialization: string[];
  bio: string;
  qualifications: string[];
  experience_years: number | null;
  verification_status: "not_verified" | "pending" | "verified" | "rejected";
  approval_status: "pending" | "approved" | "rejected" | "suspended";
  availability_status: "available" | "away";
  is_therapist: boolean;
  rating_average?: number | null;
  rating_count?: number;
  // Not in the schema yet: asked of the backend, read only when present.
  additional_data?: Record<string, unknown>;
  applicant_type?: "therapist" | "companion";
  display_name?: string | null;
  photo_file_id?: string | null;
  languages?: string[];
  registration_number?: string | null;
  review_reason?: string | null;
}

/** The rate fields of a professional_profiles document. All amounts are integer paise. */
export interface PricingFields {
  pricing_model?: "per_minute" | "fixed_price" | "bidding";
  audio_call_enabled?: boolean;
  video_call_enabled?: boolean;
  audio_price_per_minute?: number | null;
  video_price_per_minute?: number | null;
  audio_fixed_price?: number | null;
  video_fixed_price?: number | null;
}
/** What the rates form sends: the model, both switches, and the prices of the chosen model. */
export type PricingBody = Required<Pick<PricingFields, "audio_call_enabled" | "video_call_enabled">> & { pricing_model: "per_minute" | "fixed_price" } & Pick<PricingFields, "audio_price_per_minute" | "video_price_per_minute" | "audio_fixed_price" | "video_fixed_price">;

/**
 * The body of POST /professionals/apply (`Application` in routes/professionals.py).
 */
export interface ApplyBody {
  title: string; // 1-120 characters
  specialization: string[]; // 1-20 items
  bio: string; // up to 3000 characters
  qualifications: string[]; // up to 30 items
  experience_years?: number | null; // 0-80
  verification_document_paths: string[]; // up to 20, each `verifications/{uid}/{file_id}`
  verification_file_ids?: string[];
  applicant_type?: "therapist" | "companion";
  display_name?: string;
  languages?: string[];
  registration_number?: string | null; // optional legacy registration number
  additional_data?: { mood: string | null; prompts: { question: string; answer: string }[] }; // a companion's mood and at most two prompts
}

export interface DirectoryProfile {
  professional_id: string;
  photo_file_id?: string | null;
  display_name: string | null;
  title: string | null;
  bio: string | null;
  qualifications: string[] | null;
  specialization: string[] | null;
  registration_number: string | null;
  languages: string[];
  audio_call_enabled: boolean | null;
  video_call_enabled: boolean | null;
  rates: Partial<Record<"audio" | "video", { amount_paise: number; model: "per_minute" | "fixed_price" }>>;
}

export type CallMode = "audio" | "video";
export type PresenceStatus = "online" | "offline" | "away" | "busy";
export type SessionStatus = "requested" | "accepted" | "active" | "completed" | "cancelled" | "rejected" | "expired" | "failed";
interface SessionResult { service_session_id: string; status: SessionStatus }

export interface LiveSession extends SessionResult {
  client_id: string;
  professional_id: string;
  session_type: CallMode | "chat";
  requested_at: string;
  request_expires_at: string | null;
  client_name_snapshot: string | null;
  professional_name_snapshot: string | null;
  duration_minutes: number | null;
  secured_amount_paise: number;
  payment_status: "pending" | "paid" | "failed" | "expired" | "refund_pending" | "refunded" | null;
  refund_manual_review?: boolean;
  pricing_snapshot: {
    amount_paise: number;
    unit_amount_paise: number;
    duration_minutes: number;
    currency: "INR";
    model: "per_minute" | "fixed_price";
  } | null;
}

export interface SessionPayment {
  payment_id: string;
  payment_status: "pending" | "paid" | "failed" | "expired" | "refund_pending" | "refunded";
  amount_paise: number;
  currency: "INR";
  refund_status?: string | null;
  refund_manual_review?: boolean;
}

export interface CashfreeOrder {
  payment_id: string;
  payment_session_id: string;
  environment: "sandbox" | "production";
  payment_status: SessionPayment["payment_status"];
}

export class ApiError extends Error {
  readonly status: number;
  /** The server's own words, kept because `message` flattens them. Only admin screens need to tell two 409s apart. */
  readonly detail?: string;
  constructor(status: number, message: string, detail?: string) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

/** Firebase supplies the current ID token; no token is stored by this API service. */
export const getIdToken = firebaseIdToken;

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? process.env.NEXT_PUBLIC_CHAT_API_URL ?? "http://localhost:8000").replace(/\/$/, "");

interface Deps {
  base: string;
  getToken: (forceRefresh?: boolean) => Promise<string | null>;
  fetch: typeof fetch;
}

/** What a person can act on, from the status the contract defines (400, 401, 403, 404, 409, 422, 429, 503). */
function explain(status: number, body: unknown): string {
  const detail = typeof body === "object" && body !== null && "detail" in body ? (body as { detail: unknown }).detail : undefined;
  if (status === 401) return "Sign in again to continue.";
  if (status === 403) {
    if (detail === "Verified email required") return "Verify your email and sign in again.";
    if (detail === "Sign in with Google or email and password") return "Sign in with Google or email and password.";
    if (detail === "Active user profile required") return "Your account isn’t set up yet. Ask the Xoto team to finish it.";
    // The role changed (an application was approved) but this sign-in still carries the old one.
    if (detail === "Role claim mismatch") return "Your account changed. Sign in again.";
    return "This account can’t do that.";
  }
  if (status === 409) return detail === "Application already exists" ? "You’ve already applied." : "That conflicts with what’s already saved.";
  if (status === 422) {
    // FastAPI lists each bad field as { loc: [..., "field"] }; naming them tells the person (and us) what to fix.
    const fields = Array.isArray(detail) ? [...new Set(detail.map((item) => (Array.isArray(item?.loc) ? String(item.loc.at(-1)) : "")).filter(Boolean))] : [];
    return `Some details are not valid${fields.length ? ` (${fields.join(", ")})` : ""}. Check them and try again.`;
  }
  if (status === 429) return "Too many requests. Wait a moment and try again.";
  if (status === 503) return "Xoto is unavailable right now. Try again soon.";
  return typeof detail === "string" ? detail : `Something went wrong (${status}).`;
}

export function createBackend(deps: Deps) {
  async function call(path: string, init: RequestInit = {}, refreshed = false): Promise<unknown> {
    const token = await deps.getToken(refreshed);
    if (!token) throw new ApiError(401, "Sign in to continue.");
    let response: Response;
    try {
      response = await deps.fetch(`${deps.base}${path}`, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...init.headers } });
    } catch {
      throw new ApiError(503, "Can’t reach Xoto. Check your connection and try again.");
    }
    const body: unknown = await response.json().catch(() => null);
    const detail = typeof body === "object" && body !== null && "detail" in body && typeof body.detail === "string" ? body.detail : undefined;
    // Firebase may still have a cached token with an old role or an expired session. Refresh it once before showing an error.
    if (!refreshed && ((response.status === 401 && detail === "Invalid or expired token") ||
        (response.status === 403 && detail === "Role claim mismatch"))) {
      return call(path, init, true);
    }
    if (!response.ok) {
      throw new ApiError(response.status, explain(response.status, body), detail);
    }
    return body;
  }

  return {
    scheduled: <T>(path = "", init?: RequestInit) => call(`/scheduled${path}`, init) as Promise<T>,
    /** Whether there is a signed-in Firebase session. */
    hasToken: async () => (await deps.getToken()) !== null,
    initializeUser: () => call("/users/me", { method: "POST" }) as Promise<AuthMe & { profile_setup_required: boolean }>,
    getUserProfile: () => call("/users/me") as Promise<UserProfile>,
    saveUserProfile: (body: { display_name: string; phone?: string | null; remove_google_photo: boolean }) =>
      call("/users/me", { method: "PATCH", body: JSON.stringify(body) }) as Promise<UserProfile>,
    getMe: () => call("/auth/me") as Promise<AuthMe>,
    storageStatus: () => call("/storage/status", { cache: "no-store" }) as Promise<StorageStatus>,
    requestStorageUpload: (body: { original_name: string; content_type: string; size_bytes: number; purpose: StoragePurpose }) =>
      call("/storage/upload-url", { method: "POST", body: JSON.stringify(body) }) as Promise<UploadPermission>,
    completeStorageUpload: (id: string) =>
      call(`/storage/${encodeURIComponent(id)}/complete`, { method: "POST" }) as Promise<{ file_id: string; status: "uploaded" }>,
    storageDownload: (id: string) =>
      call(`/storage/${encodeURIComponent(id)}/download-url`, { cache: "no-store" }) as Promise<DownloadPermission>,
    deleteStorageFile: (id: string) =>
      call(`/storage/${encodeURIComponent(id)}`, { method: "DELETE" }),
    listDirectoryProfiles: (cursor?: string) => {
      const query = new URLSearchParams({ therapists_only: "true", limit: "100" });
      if (cursor) query.set("cursor", cursor);
      return call(`/professionals?${query}`) as Promise<{ items: DirectoryProfile[]; next_cursor: string | null }>;
    },
    getDirectoryProfile: (id: string) => call(`/professionals/directory/${encodeURIComponent(id)}`) as Promise<DirectoryProfile>,
    getPresence: (id: string) => call(`/presence/${encodeURIComponent(id)}`) as Promise<{ status: PresenceStatus; availability_status: "available" | "away" }>,
    createSession: (id: string, mode: CallMode, durationMinutes: number) => call("/sessions", { method: "POST", body: JSON.stringify({ professional_id: id, session_type: mode, duration_minutes: durationMinutes }) }) as Promise<SessionResult>,
    getSession: (id: string) => call(`/sessions/${encodeURIComponent(id)}`) as Promise<LiveSession>,
    createPayment: (sessionId: string, phone: string, idempotencyKey: string) => call(`/sessions/${encodeURIComponent(sessionId)}/payments`, {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({ customer_phone: phone }),
    }) as Promise<CashfreeOrder>,
    getSessionPayments: (sessionId: string) => call(`/sessions/${encodeURIComponent(sessionId)}/payments`) as Promise<{ items: SessionPayment[] }>,
    verifySessionPayment: (sessionId: string, paymentId: string) => call(`/sessions/${encodeURIComponent(sessionId)}/payments/${encodeURIComponent(paymentId)}/verify`, { method: "POST" }) as Promise<SessionPayment>,
    listSessions: (cursor?: string, requestedOnly = false) => {
      const query = new URLSearchParams({ limit: "100" });
      if (cursor) query.set("cursor", cursor);
      if (requestedOnly) query.set("requested_only", "true");
      return call(`/sessions?${query}`) as Promise<{ items: LiveSession[]; next_cursor: string | null }>;
    },
    answerSession: (id: string, action: "accept" | "reject" | "cancel") => call(`/sessions/${encodeURIComponent(id)}/${action}`, { method: "POST" }) as Promise<SessionResult>,
    applyAsProfessional: (body: ApplyBody) => call("/professionals/apply", { method: "POST", body: JSON.stringify(body) }) as Promise<{ professional_id: string; approval_status: "pending" }>,
    /** Only an approved, verified professional may change this; the server refuses anyone else. */
    setAvailability: (availability_status: "available" | "away") => call("/professionals/me", { method: "PATCH", body: JSON.stringify({ availability_status }) }) as Promise<{ status: string }>,
    /** The three public fields `ProfileUpdate` accepts. Rates, qualifications and approval are not the client's to set. */
    updateProfile: (body: Pick<ProfessionalProfile, "title" | "specialization" | "bio">) => call("/professionals/me", { method: "PATCH", body: JSON.stringify(body) }) as Promise<{ status: string }>,
    /** The professional's own rates, validated and saved together with enabled call modes. */
    setPricing: (body: PricingBody) => call("/professionals/me", { method: "PATCH", body: JSON.stringify(body) }) as Promise<{ status: string }>,
    /** Admin only: whether this account may use the review screens. A 403 means it may not. */
    adminCheck: () => call("/auth/admin-check") as Promise<{ status: string; role: string }>,
    /** Admin only: applications waiting for a decision. Raw documents, no order, no cursor. */
    listPending: (limit = 100) => call(`/professionals/admin/pending?limit=${limit}`) as Promise<{ items: unknown[] }>,
    /** Admin only: the first 100 applications, optionally filtered by status. */
    listApplications: (status?: "pending" | "approved" | "rejected") => call(`/professionals/admin/applications?limit=100${status ? `&status=${status}` : ""}`) as Promise<{ items: unknown[]; counts?: unknown }>,
    /** Admin only: up to 100 Firestore accounts with their role and account status. */
    listUsers: () => call("/users?limit=100") as Promise<{ items: unknown[] }>,
    /** Admin only: changes a pending application's type with the applicant's consent. */
    setApplicantType: (uid: string, applicant_type: "therapist" | "companion") => call(`/professionals/admin/${encodeURIComponent(uid)}/applicant-type`, { method: "PATCH", body: JSON.stringify({ applicant_type, consent: true }) }) as Promise<{ professional_id: string; applicant_type: string }>,
    /** Admin only: approving also makes the applicant a professional. The reason is required for both decisions and the applicant can read it. */
    review: (uid: string, body: { decision: "approve" | "reject"; reason: string }) => call(`/professionals/admin/${encodeURIComponent(uid)}/review`, { method: "PATCH", body: JSON.stringify(body) }) as Promise<{ professional_id: string; approval_status: string }>,
    /** Admin only: repairs the applicant's access after a review that was saved but whose role change failed. */
    syncRole: (uid: string) => call(`/professionals/admin/${encodeURIComponent(uid)}/sync-role`, { method: "POST" }) as Promise<{ status: string; professional_id: string }>,
    /** Null when this account has not applied. */
    getMyProfile: async (): Promise<ProfessionalProfile | null> => {
      try {
        return (await call("/professionals/me")) as ProfessionalProfile;
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }
    },
  };
}

export const backend = createBackend({ base: API_URL, getToken: getIdToken, fetch: (...args) => fetch(...args) });

export type Door = "therapist" | "companion" | "member" | "admin";

/**
 * Where an account belongs. An approved companion also has role `professional`, so the role alone must never open the
 * therapist door: that needs a verified, approved profile with is_therapist. Anything unclear is treated as a member.
 */
export function doorFor(me: AuthMe, profile: ProfessionalProfile | null): Door {
  if (me.role === "admin") return "admin";
  if (!profile) return "member";
  if (me.role === "professional" && profile.approval_status === "approved" && profile.verification_status === "verified") {
    return profile.is_therapist ? "therapist" : "companion";
  }
  // Someone who has applied and is waiting, or was turned down, is still a member. Their status lives under Account.
  return "member";
}

/** The status the backend holds for an application, in words. */
export function statusLine(p: ProfessionalProfile | null): string {
  if (!p) return "No application found.";
  switch (p.approval_status) {
    case "approved": return "You’re approved.";
    case "pending": return "Your profile is in review.";
    case "rejected": return "We couldn’t approve this profile. The Xoto team will be in touch.";
    case "suspended": return "Your profile is suspended.";
  }
}
