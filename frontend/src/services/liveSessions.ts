import { ApiError, type SessionStatus } from "./backend.ts";

export const CALL_LABEL = { audio: "Voice", video: "Video", chat: "Chat" };

export const LIVE_SESSION_LABEL: Record<SessionStatus, string> = {
  requested: "Waiting for a response",
  accepted: "Accepted",
  active: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
  rejected: "Declined",
  expired: "Expired",
  failed: "Ended unexpectedly",
};

export const canCancelRequest = (status: SessionStatus) => status === "requested" || status === "accepted";

export function requestSeconds(expiresAt: string | null | undefined, now: number) {
  const expires = expiresAt ? Date.parse(expiresAt) : now;
  return Number.isFinite(expires) ? Math.max(0, Math.ceil((expires - now) / 1000)) : 0;
}

export function requestError(error: unknown): string {
  if (error instanceof ApiError && (error.status === 409 || error.status === 422) && error.detail) return error.detail;
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}
