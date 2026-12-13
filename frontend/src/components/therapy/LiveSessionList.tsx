"use client";

import { MessageSquare, Phone, Video } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { cta, ghost, Loading, textLink } from "@/components/shared/ui";
import { dayName, timeOf } from "@/components/therapy/BookingRow";
import { useLiveSessions } from "@/hooks/useLiveSessions";
import { useOnline } from "@/hooks/useOnline";
import { cn } from "@/lib/utils";
import { backend } from "@/services/backend";
import { CALL_LABEL, canCancelRequest, LIVE_SESSION_LABEL, requestError } from "@/services/liveSessions";

// Colour only echoes the word beside it.
const MODE = { audio: [Phone, "bg-pop-sky/30"], video: [Video, "bg-pop-tangerine/30"], chat: [MessageSquare, "bg-pop-mint/30"] } as const;
const compact = "min-h-11 w-auto px-5 text-sm";

export function LiveSessionList({ professional = false, openOnly = false }: { professional?: boolean; openOnly?: boolean }) {
  const { items, error, refresh, updateStatus } = useLiveSessions();
  const online = useOnline();
  const router = useRouter();
  const lock = useRef(false);
  const [busyId, setBusyId] = useState("");
  const [problem, setProblem] = useState("");
  const rows = openOnly ? items?.filter((session) => canCancelRequest(session.status)) : items;

  async function answer(id: string, action: "accept" | "reject" | "cancel", call = false) {
    if (lock.current) return;
    lock.current = true;
    setBusyId(id);
    setProblem("");
    try {
      const { status } = await backend.answerSession(id, action);
      updateStatus(id, status);
      if (action === "accept" && call) router.push(`/therapy/voice/${encodeURIComponent(id)}`);
    } catch (error) {
      setProblem(requestError(error));
    } finally {
      lock.current = false;
      setBusyId("");
      refresh();
    }
  }

  return (
    <div className="space-y-3">
      {(problem || error) && <p role="alert">{problem || error}</p>}
      {!items && !error && <Loading label="Loading requests" />}
      {rows?.length === 0 && <p className="rounded-2xl border border-border bg-muted/50 px-4 py-6 text-center text-sm">{openOnly ? "No open requests." : "No sessions yet."}</p>}
      {!!rows?.length && (
        // Focusable, so a keyboard can scroll it even when no row has a control.
        <ul tabIndex={0} aria-label="Sessions" className="ring-inside max-h-[min(60dvh,36rem)] divide-y divide-border overflow-y-auto rounded-2xl border border-border bg-card [scrollbar-color:var(--input)_transparent] [scrollbar-width:thin] lg:max-w-3xl">
          {rows.map((session) => {
            const id = session.service_session_id;
            const name = professional ? session.client_name_snapshot || "Client" : session.professional_name_snapshot || "Professional";
            const [Icon, tone] = MODE[session.session_type];
            const joinable =
              (session.session_type === "audio" || session.session_type === "video") &&
              (session.status === "accepted" || session.status === "active" || (!professional && session.status === "requested"));
            const open = canCancelRequest(session.status) || session.status === "active";
            // A request waiting on this professional is theirs to answer, not to cancel.
            const incoming = professional && session.status === "requested";
            const call = session.session_type === "audio" || session.session_type === "video";
            return (
              <li key={id} className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 ${open ? "bg-pop-sun/15" : ""}`}>
                <span aria-hidden className={`flex size-11 shrink-0 items-center justify-center rounded-full text-pop-ink ${tone}`}>
                  <Icon className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold wrap-anywhere">{name}</p>
                  <p className="text-sm text-muted-foreground">{CALL_LABEL[session.session_type]} · {incoming ? "Waiting for your answer" : LIVE_SESSION_LABEL[session.status]}</p>
                  <p className="text-sm text-muted-foreground tabular-nums">{dayName(session.requested_at)}, {timeOf(session.requested_at)}</p>
                </div>
                {(joinable || !professional || canCancelRequest(session.status)) && (
                  <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${open ? "basis-full sm:pl-14" : ""}`}>
                    {joinable && (
                      <Link className={cn(cta, compact)} href={`/therapy/voice/${encodeURIComponent(id)}`}>
                        {session.status === "requested" ? "Open call screen" : "Join call"}
                      </Link>
                    )}
                    {incoming && <button className={cn(cta, compact)} type="button" disabled={!online || !!busyId} onClick={() => void answer(id, "accept", call)}>Accept</button>}
                    {incoming && <button className={cn(ghost, compact)} type="button" disabled={!online || !!busyId} onClick={() => void answer(id, "reject")}>Decline</button>}
                    {!incoming && canCancelRequest(session.status) && <button className={cn(ghost, compact)} type="button" disabled={!online || !!busyId} onClick={() => void answer(id, "cancel")}>{busyId === id ? "Cancelling…" : "Cancel request"}</button>}
                    {!professional && <Link className={textLink} href={`/therapy/p/${encodeURIComponent(session.professional_id)}`}>View profile</Link>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
