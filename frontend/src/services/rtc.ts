import { firebaseIdToken } from "./firebase.ts";

export interface AgoraCredentials {
  appId: string;
  channelName: string;
  uid: string;
  token: string;
  expiresAt: string;
}

export type AgoraCallCredentials = Omit<AgoraCredentials, "uid"> & { uid: string | number };

export interface VoiceCallSession {
  service_session_id: string;
  client_id: string;
  professional_id: string;
  session_type: "audio" | "video" | "chat";
  status: string;
  requested_at: string;
  request_expires_at: string | null;
  client_name_snapshot: string | null;
  professional_name_snapshot: string | null;
  requester_name?: string;
  duration_minutes?: number | null;
  payment_status?: "pending" | "paid" | "failed" | "expired" | "refund_pending" | "refunded" | null;
  refund_manual_review?: boolean;
  pricing_snapshot?: {
    amount_paise: number;
    unit_amount_paise: number;
    duration_minutes: number;
    currency: "INR";
    model: "per_minute" | "fixed_price";
  } | null;
  scheduled_booking_id?: string;
  started_at?: string | null;
  ended_at?: string | null;
  call_ends_at?: string | null;
}

const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ??
  process.env.NEXT_PUBLIC_CHAT_API_URL ??
  "http://localhost:8000"
).replace(/\/$/, "");

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isVoiceCallSession(value: unknown): value is VoiceCallSession {
  return (
    isRecord(value) &&
    typeof value.service_session_id === "string" &&
    typeof value.client_id === "string" &&
    typeof value.professional_id === "string" &&
    (value.session_type === "audio" || value.session_type === "video" || value.session_type === "chat") &&
    typeof value.status === "string" &&
    typeof value.requested_at === "string" &&
    (value.request_expires_at === null || typeof value.request_expires_at === "string") &&
    (value.client_name_snapshot === null || typeof value.client_name_snapshot === "string") &&
    (value.professional_name_snapshot === null || typeof value.professional_name_snapshot === "string") &&
    (value.requester_name === undefined || typeof value.requester_name === "string")
  );
}

async function request(path: string, init?: RequestInit): Promise<unknown> {
  const idToken = await firebaseIdToken();
  if (!idToken) throw new Error("Sign in again to continue.");
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`,
        ...init?.headers,
      },
    });
  } catch {
    throw new Error("Can’t reach Xoto. Check your connection and try again.");
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = isRecord(body) && typeof body.detail === "string"
      ? body.detail
      : `Voice session unavailable (${response.status}).`;
    throw new Error(detail);
  }
  return body;
}

export async function getVoiceCallSession(sessionId: string): Promise<VoiceCallSession> {
  const body = await request(`/sessions/${encodeURIComponent(sessionId)}`);
  if (!isVoiceCallSession(body)) throw new Error("The voice service returned an invalid session.");
  return body;
}

export async function confirmVoiceCallConnected(sessionId: string): Promise<void> {
  await request(`/rtc/sessions/${encodeURIComponent(sessionId)}/connected`, { method: "POST" });
}

export async function requestServiceCall(
  professionalId: string,
  sessionType: "audio" | "video",
  durationMinutes: number,
): Promise<VoiceCallSession> {
  if (!professionalId.trim()) throw new Error("Choose a professional before requesting a call.");
  const body = await request("/sessions", {
    method: "POST",
    body: JSON.stringify({ professional_id: professionalId, session_type: sessionType, duration_minutes: durationMinutes }),
  });
  if (!isRecord(body) || typeof body.service_session_id !== "string") {
    throw new Error("The voice service returned an invalid session.");
  }
  return getVoiceCallSession(body.service_session_id);
}

export async function requestVoiceCall(professionalId: string, durationMinutes: number): Promise<VoiceCallSession> {
  return requestServiceCall(professionalId, "audio", durationMinutes);
}

export async function listVoiceCallRequests(): Promise<VoiceCallSession[]> {
  const body = await request("/sessions?limit=100");
  if (!isRecord(body) || !Array.isArray(body.items) || !body.items.every(isVoiceCallSession)) {
    throw new Error("The voice service returned an invalid request list.");
  }
  return body.items.filter(
    (item) => (item.session_type === "audio" || item.session_type === "video") && item.status === "requested",
  );
}

export async function respondToVoiceCall(sessionId: string, accept: boolean): Promise<VoiceCallSession> {
  const action = accept ? "accept" : "reject";
  await request(`/sessions/${encodeURIComponent(sessionId)}/${action}`, { method: "POST" });
  return getVoiceCallSession(sessionId);
}

export async function cancelVoiceCall(sessionId: string): Promise<void> {
  await request(`/sessions/${encodeURIComponent(sessionId)}/cancel`, { method: "POST" });
}

export async function endVoiceCall(sessionId: string): Promise<void> {
  await request(`/sessions/${encodeURIComponent(sessionId)}/end`, { method: "POST" });
}

export async function getSessionRtcCredentials(sessionId: string): Promise<AgoraCredentials> {
  const idToken = await firebaseIdToken();
  if (!idToken) throw new Error("Sign in to join this call.");

  let response: Response;
  try {
    response = await fetch(`${API_URL}/rtc/sessions/${encodeURIComponent(sessionId)}/token`, {
      method: "POST",
      headers: { Authorization: `Bearer ${idToken}` },
    });
  } catch {
    throw new Error("Can’t reach Xoto. Check your connection and try again.");
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const detail =
      typeof body === "object" && body !== null && "detail" in body
        ? (body as { detail: unknown }).detail
        : undefined;
    throw new Error(typeof detail === "string" ? detail : `Voice session unavailable (${response.status}).`);
  }

  if (
    typeof body !== "object" ||
    body === null ||
    !("app_id" in body) ||
    typeof body.app_id !== "string" ||
    !("channel_name" in body) ||
    typeof body.channel_name !== "string" ||
    !("uid" in body) ||
    typeof body.uid !== "string" ||
    !("token" in body) ||
    typeof body.token !== "string" ||
    !("expires_at" in body) ||
    typeof body.expires_at !== "string"
  ) {
    throw new Error("The voice service returned invalid credentials.");
  }

  return {
    appId: body.app_id,
    channelName: body.channel_name,
    uid: body.uid,
    token: body.token,
    expiresAt: body.expires_at,
  };
}
