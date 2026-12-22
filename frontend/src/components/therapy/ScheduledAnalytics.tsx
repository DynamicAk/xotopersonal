"use client";

import { useEffect, useState } from "react";
import { card } from "@/components/shared/ui";
import { demoAuth } from "@/services/firebase";
import { scheduled, scheduleError } from "@/services/scheduled";

const counts = [
  ["total", "Total bookings"], ["completed", "Completed"], ["pending", "Pending"],
  ["confirmed", "Confirmed"], ["cancelled", "Cancelled"], ["late_cancellations", "Late cancellations"],
  ["missed_user", "Missed · member"], ["missed_professional", "Missed · professional"],
  ["missed_unattributed", "Missed · unknown responsibility"], ["reschedule_events", "Reschedules"],
  ["audio", "Voice bookings"], ["video", "Video bookings"], ["technical_failure", "Technical failures"],
] as const;

export function ScheduledAnalytics() {
  const [stats, setStats] = useState<Record<string, number>>();
  const [problem, setProblem] = useState("");
  useEffect(() => {
    if (demoAuth) return;
    let current = true;
    scheduled.analytics().then(
      (result) => { if (current) setStats(result); },
      (error) => { if (current) setProblem(scheduleError(error)); },
    );
    return () => { current = false; };
  }, []);
  if (demoAuth) return null;
  const rate = (value: number) => new Intl.NumberFormat("en-IN", { style: "percent", maximumFractionDigits: 1 }).format(value);
  return <section className={`${card} mx-auto my-4 w-full max-w-4xl space-y-3`}>
    <h2 className="text-xl font-semibold">Scheduled session analytics</h2>
    {problem && <p role="alert">{problem}</p>}
    {!stats && !problem && <p role="status">Loading analytics…</p>}
    {stats && <>
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {counts.map(([key, label]) => <div key={key}><dt>{label}</dt><dd className="font-semibold">{stats[key] ?? 0}</dd></div>)}
        <div><dt>Average completed duration</dt><dd>{((stats.average_duration_seconds ?? 0) / 60).toFixed(1)} min</dd></div>
        <div><dt>Completion rate</dt><dd>{rate(stats.completion_rate ?? 0)}</dd></div>
        <div><dt>Technical failure rate</dt><dd>{rate(stats.technical_failure_rate ?? 0)}</dd></div>
      </dl>
      <p className="text-sm text-muted-foreground">Rates divide the corresponding count by total booking records. Pending, missed and completed counts may update when a participant next opens or acts on a booking.</p>
    </>}
  </section>;
}
