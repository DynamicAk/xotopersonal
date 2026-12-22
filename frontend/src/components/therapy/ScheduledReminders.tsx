"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useDoor } from "@/components/shared/RoleGate";
import { card, ghost, textLink } from "@/components/shared/ui";
import { listenForNotifications } from "@/services/chat";
import { demoAuth } from "@/services/firebase";
import { endVoiceCall } from "@/services/rtc";
import { istTime, scheduled, scheduleError, type Booking } from "@/services/scheduled";
import { getUser } from "@/services/user";

export function ScheduledReminders() {
  const door = useDoor();
  const user = getUser();
  const uid = user?.uid;
  const professional = door === "therapist" || door === "companion";
  if (demoAuth || !uid || user.profileSetupRequired || (!professional && door !== "member")) return null;
  return <ReminderDock key={uid} professional={professional} uid={uid} companion={door === "companion"} />;
}

function ReminderDock({ professional, uid, companion }: { professional: boolean; uid: string; companion: boolean }) {
  const [notice, setNotice] = useState<{ booking: Booking; text: string }>();
  const [invite, setInvite] = useState<Booking>();
  const [instant, setInstant] = useState<string>();
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const seen = useRef(new Set<string>());

  useEffect(() => {
    let current = true;
    let rows = new Map<string, Booking>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let syncTimer: ReturnType<typeof setTimeout> | undefined;
    let offset = 0;
    let loadedAt = 0;
    let generation = 0;
    let pageCursor: string | null = null;
    let loadingMore = false;
    const versions = new Map<string, number>();
    const windows = [15, 5, 0];

    function remember(key: string) {
      const storageKey = `scheduled-reminder:${uid}:${key}`;
      if (seen.current.has(key)) return false;
      seen.current.add(key);
      try {
        if (sessionStorage.getItem(storageKey)) return false;
        sessionStorage.setItem(storageKey, "1");
      } catch {
        // In-memory deduplication still works with browser storage disabled.
      }
      return true;
    }

    function track(row: Booking) {
      if (row.status === "confirmed") rows.set(row.id, row);
      else rows.delete(row.id);
      setNotice((previous) => {
        if (previous?.booking.id !== row.id) return previous;
        if (row.status === "confirmed" && row.start_at === previous.booking.start_at && !row.service_session_id) return previous;
        return undefined;
      });
    }

    function calculate(delivery = false) {
      if (!current) return;
      clearTimeout(timer);
      const now = Date.now() + offset;
      let next = Infinity;
      let latest: { row: Booking; at: number; minutes: number } | undefined;
      let invitation: Booking | undefined;
      for (const [id, row] of rows) {
        const grace = Date.parse(row.join_deadline);
        if (grace <= now || row.service_session_id) {
          rows.delete(id);
          continue;
        }
        const inviteEnd = Date.parse(row.invitation?.expires_at || "");
        if (!professional && inviteEnd > now) {
          invitation ||= row;
          next = Math.min(next, inviteEnd);
        }
        const start = Date.parse(row.start_at);
        for (const minutes of windows) {
          const at = start - minutes * 60_000;
          if (at < Date.parse(row.confirmed_at || "")) continue;
          if (at > now) next = Math.min(next, at);
          else if (delivery && now - at <= 60_000 && (!latest || at >= latest.at)) {
            latest = { row, at, minutes };
          }
        }
      }
      setInvite(invitation);
      setNotice((previous) => previous && Date.parse(previous.booking.join_deadline) > now ? previous : undefined);
      if (latest && remember(`${latest.row.id}:${latest.row.start_at}:${latest.minutes}`)) {
        const booking = latest.row;
        const text = latest.minutes ? `Scheduled call in ${latest.minutes} minutes` : "Your scheduled call is due";
        setNotice({ booking, text });
        setInstant(undefined);
        if (professional) void scheduled.busyCall().then(({ session_id }) => {
          if (current) setInstant(session_id || undefined);
        }).catch(() => {});
      }
      if (Number.isFinite(next)) timer = setTimeout(() => calculate(true), Math.max(0, next - now) + 25);
      if (delivery && rows.size < 3 && pageCursor && !loadingMore) {
        loadingMore = true;
        const version = generation;
        void scheduled.list("reminders", pageCursor).then((page) => {
          if (!current || version !== generation) return;
          pageCursor = page.next_cursor;
          for (const item of page.items) track(item);
          calculate();
        }).catch(() => {}).finally(() => { loadingMore = false; });
      }
    }

    function sync(force = false) {
      calculate(true);
      if (!force && Date.now() - loadedAt < 30_000) return;
      clearTimeout(syncTimer);
      syncTimer = setTimeout(() => {
        const version = ++generation;
        const sentAt = Date.now();
        scheduled.list("reminders").then((page) => {
          if (!current || version !== generation) return;
          loadedAt = Date.now();
          offset = Date.parse(page.server_now) - (sentAt + loadedAt) / 2;
          pageCursor = page.next_cursor;
          const refreshed = new Map(page.items.map((item) => [item.id, item]));
          for (const [id, changedAt] of versions) {
            if (changedAt < sentAt) continue;
            const row = rows.get(id);
            if (row) refreshed.set(id, row);
            else refreshed.delete(id);
          }
          rows = refreshed;
          setNotice((previous) => {
            const row = previous && rows.get(previous.booking.id);
            return row && row.start_at === previous?.booking.start_at && !row.service_session_id ? previous : undefined;
          });
          calculate(true);
        }).catch(() => {});
      }, 75);
    }

    const stop = listenForNotifications({
      onConnect: () => sync(true),
      onScheduledBookingChange: ({ id }) => {
        const started = Date.now();
        versions.set(id, started);
        void scheduled.detail(id).then((row) => {
          if (!current || versions.get(id) !== started) return;
          track(row);
          calculate(true);
        }).catch(() => {});
      },
    });
    const focus = () => sync();
    sync();
    window.addEventListener("focus", focus);
    return () => {
      current = false;
      stop();
      clearTimeout(timer);
      clearTimeout(syncTimer);
      window.removeEventListener("focus", focus);
    };
  }, [professional, uid]);

  async function endInstant() {
    if (!instant || busy) return;
    setBusy(true);
    setProblem("");
    try {
      await endVoiceCall(instant);
      setInstant(undefined);
    } catch (error) {
      setProblem(scheduleError(error));
    } finally {
      setBusy(false);
    }
  }

  if (!notice && !invite) return null;
  const href = companion ? "/companion/scheduled" : professional ? "/therapy/pro/sessions" : "/therapy/sessions";
  return <section className={`${card} pointer-events-auto mx-auto mb-2 w-full max-w-md space-y-2`}>
    <p role="status" className="font-semibold">{invite ? "Your professional is inviting you to a scheduled call" : notice?.text}</p>
    {notice && <p>{istTime(notice.booking.start_at)}</p>}
    {notice && instant && <p>An instant call is still in progress.</p>}
    {problem && <p role="alert">{problem}</p>}
    <div className="flex flex-wrap items-center gap-3">
      <Link className={textLink} href={href}>Open scheduled sessions</Link>
      {notice && instant && <button className={ghost} type="button" disabled={busy} onClick={() => void endInstant()}>End instant call</button>}
      {notice && <button className={ghost} type="button" onClick={() => { setNotice(undefined); setInstant(undefined); }}>Dismiss reminder</button>}
    </div>
  </section>;
}
