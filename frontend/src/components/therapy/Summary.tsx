"use client";

import Link from "next/link";
import { ReportButton } from "@/components/shared/ReportButton";
import { card, cta, Empty, ghost, Loading, page, rupees, textLink } from "@/components/shared/ui";
import { useClient } from "@/hooks/useClient";
import { callTimer, clock, getSession } from "@/services/sessions";

export function Summary({ id }: { id: string }) {
  if (!useClient()) return <Loading />;
  const s = getSession(id);
  if (!s?.startedAt || !s.endedAt) {
    return (
      <div className={page}>
        <Empty title="No finished session here">
          <Link className={textLink} href="/therapy/sessions">Go to your sessions</Link>
        </Empty>
      </div>
    );
  }
  const { used } = callTimer(s.startedAt, s.blockMinutes, s.endedAt);
  const rows = [
    ["With", s.proName],
    ["Type", s.mode],
    ["Date", new Date(s.startedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })],
    ["Time used", `${clock(used)} of ${s.blockMinutes}:00`],
    ["Paid (test)", rupees(s.priceInr)],
    ["Receipt", s.id.toUpperCase()],
  ];
  return (
    <div className={page}>
      <h1 className="text-2xl font-semibold">Your session with {s.proName} has ended</h1>
      <dl className={`${card} divide-y divide-border`}>
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 py-3 text-sm"><dt className="text-muted-foreground">{k}</dt><dd className="text-right font-bold capitalize">{v}</dd></div>
        ))}
      </dl>
      <Link className={cta} href={`/therapy/request/${s.proId}`}>Book {s.proName} again</Link>
      <Link className={ghost} href="/therapy/home">Done</Link>
      <ReportButton subject={s.proName} />
    </div>
  );
}
