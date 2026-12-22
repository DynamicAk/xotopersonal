"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { card, cta, ghost, textLink } from "@/components/shared/ui";
import { type CallMode } from "@/services/backend";
import { durations, fromIst, istDay, istTime, scheduled, scheduleError } from "@/services/scheduled";

export const field = "min-h-11 w-full rounded-xl border border-border bg-background px-3";
export const callLabel = (mode: CallMode) => mode === "audio" ? "Voice" : "Video";

export function DurationSelect({ value, change }: { value: number; change: (value: number) => void }) {
  return <label className="block">Duration
    <select className={field} value={value} onChange={(event) => change(Number(event.target.value))}>
      {durations.map((minutes) => <option key={minutes} value={minutes}>{minutes} minutes</option>)}
    </select>
  </label>;
}

export function ScheduleForm({ professional, modes }: { professional: string; modes: CallMode[] }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<CallMode>(modes[0]);
  const [minutes, setMinutes] = useState(15);
  const [method, setMethod] = useState<"slot" | "custom">("slot");
  const [day, setDay] = useState(() => istDay(Date.now()));
  const [openedAt, setOpenedAt] = useState(() => Date.now());
  const [start, setStart] = useState("");
  const [slots, setSlots] = useState<string[]>();
  const [problem, setProblem] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<{ key: string; id: string } | undefined>(undefined);

  useEffect(() => {
    if (!open || method !== "slot" || !day || !mode) return;
    let current = true;
    scheduled.slots(professional, day, mode, minutes).then(
      (response) => { if (current) setSlots(response.slots); },
      (error) => { if (current) { setProblem(scheduleError(error)); setSlots([]); } },
    );
    return () => { current = false; };
  }, [open, method, day, mode, minutes, professional]);

  function resetSlots() {
    setSlots(undefined);
    setStart("");
    setProblem("");
    setNotice("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!start || busy) return;
    setBusy(true);
    setProblem("");
    setNotice("");
    try {
      const body = {
        professional_id: professional, session_type: mode, method,
        duration_minutes: minutes, start_at: method === "custom" ? fromIst(start) : start,
      };
      const key = JSON.stringify(body);
      if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() };
      const result = await scheduled.book({ ...body, request_id: request.current.id });
      setNotice(result.status === "confirmed" ? "Your session is confirmed." : "Your request is awaiting approval.");
      setStart("");
      setOpen(false);
    } catch (error) {
      setProblem(scheduleError(error));
    } finally {
      setBusy(false);
    }
  }

  if (!modes.length) return null;
  return <div className="space-y-2">
    <button className={ghost} type="button" aria-expanded={open} onClick={() => { if (!open) setOpenedAt(Date.now()); setOpen(!open); }}>Schedule session</button>
    {notice && <p role="status">{notice} <Link className={textLink} href="/therapy/sessions">View sessions</Link></p>}
    {open && <form className={`${card} space-y-3`} onSubmit={submit}>
      <p className="font-semibold">Free scheduled sessions · India Standard Time</p>
      <label className="block">Call type
        <select className={field} value={mode} onChange={(event) => { resetSlots(); setMode(event.target.value as CallMode); }}>
          {modes.map((type) => <option key={type} value={type}>{callLabel(type)}</option>)}
        </select>
      </label>
      <DurationSelect value={minutes} change={(value) => { resetSlots(); setMinutes(value); }} />
      <label className="block">Booking method
        <select className={field} value={method} onChange={(event) => { resetSlots(); setMethod(event.target.value === "custom" ? "custom" : "slot"); }}>
          <option value="slot">Available time</option><option value="custom">Request a custom time</option>
        </select>
      </label>
      {method === "slot" ? <>
        <label className="block">Date <input className={field} type="date" value={day} required
          min={istDay(openedAt)} max={istDay(openedAt + 7 * 86_400_000)}
          onChange={(event) => { resetSlots(); setDay(event.target.value); }} /></label>
        <label className="block">Available time <select className={field} required value={start}
          disabled={!slots?.length} onChange={(event) => setStart(event.target.value)}>
          <option value="">{slots ? (slots.length ? "Choose a time" : "No free slots on this date") : "Loading times"}</option>
          {slots?.map((time) => <option key={time} value={time}>{istTime(time)}</option>)}
        </select></label>
      </> : <label className="block">Date and time in IST
        <input className={field} type="datetime-local" value={start} required onChange={(event) => setStart(event.target.value)} />
      </label>}
      {problem && <p role="alert">{problem}</p>}
      <button className={cta} type="submit" disabled={busy || !start}>{method === "slot" ? "Book session" : "Send request"}</button>
    </form>}
  </div>;
}
