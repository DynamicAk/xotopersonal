"use client";

import Link from "next/link";
import { LiveSessionList } from "@/components/therapy/LiveSessionList";
import { card, cta, Empty, ghost, Loading, page, rupees, textLink } from "@/components/shared/ui";
import { useClient } from "@/hooks/useClient";
import { demoAuth } from "@/services/firebase";
import { listSessions, STATE_LABEL, type Session } from "@/services/sessions";
import { getUser } from "@/services/user";

export const UPCOMING = ["requested", "accepted", "payment_pending", "paid", "live", "failed"];

function SessionRow({ s }: { s: Session }) {
  const open = UPCOMING.includes(s.state);
  const href = s.state === "paid" || s.state === "live" ? `/therapy/session/${s.id}` : s.state === "ended" ? `/therapy/session/${s.id}/summary` : `/therapy/request/${s.proId}`;
  const action = s.state === "paid" || s.state === "live" ? "Open waiting room" : s.state === "ended" ? "See summary" : open ? "Continue request" : "Ask again";
  return (
    <li className={`${card} space-y-1`}>
      <p className="font-bold">{s.proName}</p>
      <p className="text-sm text-muted-foreground">
        <span className="capitalize">{s.mode}</span> · {rupees(s.priceInr)} · {s.slot ?? new Date(s.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} · {STATE_LABEL[s.state]}
      </p>
      <Link className={textLink} href={href}>{action}</Link>
    </li>
  );
}

function SignInPrompt() {
  return (
    <Empty title="Sign in to see your sessions">
      <Link className={cta} href="/start?mode=signin&next=/therapy/home">Sign in</Link>
      <Link className={textLink} href="/people">Or browse professionals first</Link>
    </Empty>
  );
}

export function TherapyDashboard() {
  if (!useClient()) return <Loading />;
  if (!getUser()) return <div className={page}><SignInPrompt /></div>;
  if (!demoAuth) return (
    <div className={page}>
      <h1 className="text-2xl font-semibold">Your space</h1>
      <h2 className="text-lg font-semibold">Open requests</h2>
      <LiveSessionList key={getUser()?.uid} openOnly />
      <Link className={cta} href="/people">Find a professional</Link>
    </div>
  );
  const all = listSessions();
  const next = all.find((s) => UPCOMING.includes(s.state));
  const last = all.find((s) => s.state === "ended");
  return (
    <div className={page}>
      <h1 className="text-2xl font-semibold">Your space</h1>
      <h2 className="text-lg font-semibold">Coming up</h2>
      {next ? <ul><SessionRow s={next} /></ul> : <p className="text-muted-foreground">Nothing booked.</p>}
      <Link className={cta} href="/people">Find a professional</Link>
      {last && <Link className={ghost} href={`/therapy/request/${last.proId}`}>Request {last.proName} again</Link>}
      <Link className={textLink} href="/therapy/match">Not sure who? Answer a few questions</Link>
    </div>
  );
}

export function SessionList() {
  if (!useClient()) return <Loading />;
  if (!getUser()) return <div className={page}><SignInPrompt /></div>;
  if (!demoAuth) return (
    <div className={page}>
      <h1 className="text-2xl font-semibold">Sessions</h1>
      <LiveSessionList key={getUser()?.uid} />
      <Link className={textLink} href="/people">Find a professional</Link>
    </div>
  );
  const all = listSessions();
  const groups = [
    ["Upcoming", all.filter((s) => UPCOMING.includes(s.state))],
    ["Past", all.filter((s) => !UPCOMING.includes(s.state))],
  ] as const;
  return (
    <div className={page}>
      <h1 className="text-2xl font-semibold">Sessions</h1>
      {all.length === 0 && (
        <Empty title="No sessions yet"><Link className={cta} href="/people">Find a professional</Link></Empty>
      )}
      {groups.map(([title, list]) => list.length > 0 && (
        <section key={title} className="space-y-2">
          <h2 className="text-lg font-semibold">{title}</h2>
          <ul className="space-y-2">{list.map((s) => <SessionRow key={s.id} s={s} />)}</ul>
        </section>
      ))}
    </div>
  );
}
