"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { card, cta, ghost, Loading, textLink } from "@/components/shared/ui";
import { useNow } from "@/hooks/useNow";
import { listenForNotifications } from "@/services/chat";
import { demoAuth } from "@/services/firebase";
import { callLabel, DurationSelect, field } from "@/components/therapy/ScheduleForm";
import {
  fromIst, istDay, istInput, istTime, scheduled, scheduleError, type Booking,
  type BookingAction, type BookingPage, type Rules,
} from "@/services/scheduled";

const labels: Record<string, string> = {
  pending: "Pending approval", confirmed: "Confirmed", in_progress: "In progress",
  technical_failure: "Technical failure", completed: "Completed", rejected: "Declined",
  cancelled: "Cancelled", expired: "Expired", missed: "Missed", rescheduled: "Rescheduled",
};

function BookingCard({ item, professional, update, now }: {
  item: Booking; professional: boolean; update: (data: Booking) => void; now: number;
}) {
  const router = useRouter();
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<"cancel" | "propose">();
  const [time, setTime] = useState(istInput(item.start_at));
  const [minutes, setMinutes] = useState(item.duration_minutes);
  const [reason, setReason] = useState("");
  const pending = item.status === "pending";
  const confirmed = item.status === "confirmed";
  const attached = !!item.service_session_id;
  const proposal = item.proposal && Date.parse(item.proposal.expires_at) > now ? item.proposal : undefined;

  async function act(action: BookingAction, payload?: { slot?: { start_at: string; duration_minutes: number }; reason?: string }) {
    if (busy) return;
    setBusy(true);
    setProblem("");
    try {
      const result = await scheduled.action(item, action, payload);
      update(result);
      setEdit(undefined);
      if (action === "accept_call" && result.service_session_id) {
        router.push(`/therapy/voice/${result.service_session_id}`);
      }
    } catch (error) {
      setProblem(scheduleError(error));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (edit === "cancel") void act("cancel", { reason });
    if (edit === "propose") void act("propose", { slot: { start_at: fromIst(time), duration_minutes: minutes } });
  }

  return <article className={`${card} space-y-2`}>
    <h3 className="font-semibold">{callLabel(item.session_type)} with {professional ? item.client_name || "Member" : item.professional_name || "Professional"}</h3>
    <p>{istTime(item.start_at)} · {item.duration_minutes} min · {labels[item.status]}</p>
    {pending && item.request_expires_at && <p>Respond by {istTime(item.request_expires_at)}</p>}
    {item.late_cancellation && <p>Late cancellation</p>}
    {item.cancellation_reason && <p className="wrap-anywhere">{item.cancellation_reason}</p>}
    {item.replacement_booking_id && <p>Replacement booked. View it under upcoming sessions.</p>}
    {!!proposal && <p>Proposed time {istTime(proposal.start_at)} · {proposal.duration_minutes} min</p>}
    {confirmed && !attached && item.invitation && Date.parse(item.invitation.expires_at) > now && <p role="status">
      {professional ? "Waiting for the member to accept your call invitation." : "Your professional is inviting you to join."}
    </p>}
    <div className="flex flex-wrap gap-2">
      {professional && pending && <>
        <button className={cta} disabled={busy} onClick={() => void act("approve")}>Confirm free session</button>
        <button className={ghost} disabled={busy} onClick={() => void act("reject")}>Decline</button>
      </>}
      {confirmed && !attached && professional && <button className={cta} disabled={busy} onClick={() => void act("invite")}>Invite to call</button>}
      {confirmed && !attached && !professional && item.invitation && Date.parse(item.invitation.expires_at) > now && <>
        <button className={cta} disabled={busy} onClick={() => void act("accept_call")}>Accept call</button>
        <button className={ghost} disabled={busy} onClick={() => void act("decline_call")}>Decline call</button>
      </>}
      {attached && (confirmed || item.status === "in_progress") && <Link className={cta} href={`/therapy/voice/${item.service_session_id}`}>Join call</Link>}
      {(pending || confirmed) && <button className={ghost} disabled={busy} onClick={() => setEdit("cancel")}>Cancel booking</button>}
      {((confirmed && !attached) || (item.status === "technical_failure" && !item.replacement_booking_id)) && <>
        <button className={ghost} disabled={busy} onClick={() => setEdit("propose")}>Propose new time</button>
        {proposal && proposal.by !== (professional ? "professional" : "user") && <>
          <button className={cta} disabled={busy} onClick={() => void act("accept_change")}>Accept new time</button>
          <button className={ghost} disabled={busy} onClick={() => void act("reject_change")}>Keep current booking</button>
        </>}
      </>}
    </div>
    {edit && <form className="space-y-2" onSubmit={submit}>
      {edit === "cancel" ? <label className="block">Reason (optional)
        <input className={field} maxLength={250} value={reason} onChange={(event) => setReason(event.target.value)} />
      </label> : <>
        <label className="block">New date and time in IST
          <input className={field} type="datetime-local" required value={time} onChange={(event) => setTime(event.target.value)} />
        </label>
        <DurationSelect value={minutes} change={setMinutes} />
      </>}
      <button className={cta} type="submit" disabled={busy}>{edit === "cancel" ? "Confirm cancellation" : "Send proposal"}</button>
      <button className={ghost} type="button" onClick={() => setEdit(undefined)}>Back</button>
    </form>}
    {problem && <p role="alert">{problem}</p>}
  </article>;
}

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const toMinute = (text: string) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3));
const toClock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

function AvailabilityEditor() {
  const [rules, setRules] = useState<Rules>();
  const [group, setGroup] = useState<keyof Rules>("weekly");
  const [weekday, setWeekday] = useState("0");
  const [day, setDay] = useState(() => istDay(Date.now()));
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("17:00");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [problem, setProblem] = useState("");

  useEffect(() => {
    let current = true;
    scheduled.availability().then(
      (result) => { if (current) setRules({ weekly: {}, additional: {}, blocked: {}, ...result }); },
      (error) => { if (current) setProblem(scheduleError(error)); },
    );
    return () => { current = false; };
  }, []);

  function add(event: FormEvent) {
    event.preventDefault();
    if (!rules) return;
    const key = group === "weekly" ? weekday : day;
    const span: [number, number] = [toMinute(start), toMinute(end)];
    if (span[0] >= span[1]) { setProblem("End time must be after start time."); return; }
    setProblem("");
    setMessage("");
    setRules({ ...rules, [group]: { ...rules[group], [key]: [...(rules[group][key] || []), span] } });
  }

  async function save() {
    if (!rules || busy) return;
    setBusy(true);
    setProblem("");
    try {
      const result = await scheduled.saveAvailability(rules);
      setMessage(result.commitments.length
        ? `Saved. ${result.commitments.length} existing booking(s) are outside these hours. Review them under Upcoming.`
        : "Availability saved.");
    } catch (error) {
      setProblem(scheduleError(error));
    } finally {
      setBusy(false);
    }
  }

  return <section className={`${card} space-y-3`}>
    <h3 className="font-semibold">Availability in IST</h3>
    {rules && <>
      <ul className="space-y-1">
        {(Object.keys(rules) as (keyof Rules)[]).flatMap((kind) => Object.entries(rules[kind]).flatMap(([key, spans]) =>
          spans.map(([first, last], index) => <li className="flex flex-wrap items-center gap-2" key={`${kind}-${key}-${index}`}>
            {kind === "weekly" ? weekdays[Number(key)] : `${kind === "blocked" ? "Blocked" : "Extra"} ${key}`} {toClock(first)}–{toClock(last)}
            <button className={textLink} type="button" onClick={() => {
              const next = { ...rules[kind] };
              const remaining = spans.filter((_, position) => position !== index);
              if (remaining.length) next[key] = remaining;
              else delete next[key];
              setRules({ ...rules, [kind]: next });
            }}>Remove</button>
          </li>),
        ))}
      </ul>
      <form className="grid gap-2 sm:grid-cols-2" onSubmit={add}>
        <label>Interval <select className={field} value={group} onChange={(event) => setGroup(event.target.value as keyof Rules)}>
          <option value="weekly">Weekly free hours</option><option value="additional">Extra free hours</option><option value="blocked">Blocked time</option>
        </select></label>
        {group === "weekly" ? <label>Weekday <select className={field} value={weekday} onChange={(event) => setWeekday(event.target.value)}>
          {weekdays.map((name, index) => <option key={name} value={index}>{name}</option>)}
        </select></label> : <label>Date <input className={field} type="date" required value={day} onChange={(event) => setDay(event.target.value)} /></label>}
        <label>Starts <input className={field} type="time" required value={start} onChange={(event) => setStart(event.target.value)} /></label>
        <label>Ends <input className={field} type="time" required value={end} onChange={(event) => setEnd(event.target.value)} /></label>
        <button className={ghost} type="submit">Add interval</button>
        {group === "blocked" && <button className={ghost} type="button" disabled={!day} onClick={() => {
          setRules({ ...rules, blocked: { ...rules.blocked, [day]: [[0, 1440]] } });
        }}>Block whole date</button>}
      </form>
      <button className={cta} type="button" disabled={busy} onClick={() => void save()}>Save availability</button>
    </>}
    {problem && <p role="alert">{problem}</p>}
    {message && <p role="status">{message}</p>}
  </section>;
}

export function ScheduledDashboard({ professional = false }: { professional?: boolean }) {
  const [view, setView] = useState<"active" | "history" | "availability">("active");
  const [calendar, setCalendar] = useState(false);
  const [filterDay, setFilterDay] = useState("");
  const [data, setData] = useState<BookingPage>();
  const [problem, setProblem] = useState("");
  const [paging, setPaging] = useState(false);
  const now = useNow(view !== "availability" && !!data?.items.some((item) => item.invitation || item.proposal));
  const calendarBase = data ? Date.parse(data.server_now) : now;

  useEffect(() => {
    if (demoAuth || view === "availability") return;
    let current = true;
    let sequence = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function load() {
      const version = ++sequence;
      void scheduled.list(view as "active" | "history").then((result) => {
        if (current && version === sequence) { setData(result); setProblem(""); }
      }, (error) => { if (current && version === sequence) setProblem(scheduleError(error)); });
    }
    const refresh = () => { clearTimeout(timer); timer = setTimeout(load, 100); };
    refresh();
    const stop = listenForNotifications({ onScheduledBookingChange: refresh, onConnect: refresh });
    return () => { current = false; clearTimeout(timer); stop(); };
  }, [view]);

  const update = useCallback((item: Booking) => setData((current) => current
    ? { ...current, items: current.items.map((existing) => existing.id === item.id ? item : existing) }
    : current), []);

  async function next() {
    if (!data?.next_cursor || view === "availability" || paging) return;
    const previous = data;
    setPaging(true);
    try {
      const result = await scheduled.list(view, data.next_cursor);
      setData((current) => current === previous ? {
        ...result, items: [...current.items, ...result.items.filter((item) => !current.items.some((row) => row.id === item.id))],
      } : current);
    } catch (error) {
      setProblem(scheduleError(error));
    } finally {
      setPaging(false);
    }
  }

  if (demoAuth) return null;
  const items = (data?.items || []).filter((item) => !calendar || !filterDay || istDay(item.start_at) === filterDay || view !== "active");
  return <section className="mx-auto w-full max-w-3xl space-y-3 px-4 py-5" aria-label="Scheduled sessions">
    <h2 className="text-xl font-semibold">Scheduled sessions</h2>
    <div className="flex flex-wrap gap-2">
      <button className={ghost} aria-pressed={view === "active"} onClick={() => { if (view !== "active") setData(undefined); setView("active"); }}>Upcoming and pending</button>
      <button className={ghost} aria-pressed={view === "history"} onClick={() => { if (view !== "history") setData(undefined); setView("history"); }}>History</button>
      {professional && <button className={ghost} aria-pressed={view === "availability"} onClick={() => { setData(undefined); setView("availability"); }}>Availability</button>}
      {professional && view === "active" && <button className={ghost} aria-pressed={calendar} onClick={() => setCalendar(!calendar)}>Calendar view</button>}
    </div>
    {view === "availability" ? <AvailabilityEditor /> : <>
      {calendar && view === "active" && <div className="space-y-2">
        <label className="block max-w-xs">Filter by date in IST
          <input type="date" className={field} value={filterDay} onChange={(event) => setFilterDay(event.target.value)} />
        </label>
        <div className="grid grid-cols-4 gap-1 sm:grid-cols-7" aria-label="Next seven calendar dates">
          {Array.from({ length: 7 }, (_, index) => istDay(calendarBase + index * 86_400_000)).map((day) => (
            <button key={day} className={ghost} type="button" aria-pressed={filterDay === day}
              onClick={() => setFilterDay(filterDay === day ? "" : day)}>
              {day.slice(8)} {new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "Asia/Kolkata" }).format(new Date(day + "T12:00:00+05:30"))}
            </button>
          ))}
        </div>
      </div>}
      {problem && <p role="alert">{problem}</p>}
      {!data && !problem && <Loading label="Loading scheduled sessions" />}
      {!!data && !items.length && <p>{view === "history" ? "No sessions in the past 30 days." : "No bookings to show."}</p>}
      <div className={calendar && view === "active" ? "grid gap-3 sm:grid-cols-2" : "space-y-3"}>
        {items.map((item) => <BookingCard item={item} professional={professional} update={update} now={now} key={item.id} />)}
      </div>
      {data?.next_cursor && <button className={ghost} disabled={paging} onClick={() => void next()}>Load more</button>}
    </>}
  </section>;
}
