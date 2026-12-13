"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Loading, Offline, textLink } from "@/components/shared/ui";
import { useOnline } from "@/hooks/useOnline";
import { type Counts, countsFrom, loadApplications } from "@/services/admin";
import { ApiError } from "@/services/backend";
import { useAdminApi, useDenied } from "./AdminShell";

type View = { kind: "loading" } | { kind: "failed"; message: string } | { kind: "ok"; counts: Counts; partial: boolean };

export function Dashboard() {
  const denied = useDenied();
  const api = useAdminApi();
  const online = useOnline();
  const [view, setView] = useState<View>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    loadApplications(api, undefined).then(
      (r) => current && setView({ kind: "ok", counts: r.counts ?? countsFrom(r.items, undefined), partial: r.partial }),
      (e) => {
        if (!current) return;
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return denied();
        setView({ kind: "failed", message: e instanceof Error ? e.message : "Something went wrong. Try again." });
      },
    );
    return () => { current = false; };
  }, [api, attempt, denied]);

  const retry = () => { setView({ kind: "loading" }); setAttempt((n) => n + 1); };
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <Offline online={online} />
      {view.kind === "loading" && <Loading label="Loading counts" />}
      {view.kind === "failed" && (
        <div className="space-y-2">
          <p role="alert" className="font-bold">{view.message}</p>
          <button type="button" className={textLink} onClick={retry}>Try again</button>
        </div>
      )}
      {view.kind === "ok" && (
        <>
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {([["Total", view.counts.total, ""], ["Pending", view.counts.pending, "pending"], ["Approved", view.counts.approved, "approved"], ["Rejected", view.counts.rejected, "rejected"]] as const).map(([label, n, status]) => {
              // Until the server lists every application, only the pending count is real.
              const unknown = view.partial && label !== "Pending";
              return (
                <li key={label}>
                  <Link href={status ? `/admin/applications?status=${status}` : "/admin/applications"} className="block min-h-24 rounded-2xl border border-border bg-card p-4">
                    <span className="block text-3xl font-bold tabular-nums">{unknown ? "–" : `${n}${view.counts.exact ? "" : "+"}`}</span>
                    <span className="text-sm text-muted-foreground">{label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
          {view.partial && <p className="text-sm text-muted-foreground">The server only lists pending applications so far, so the other counts are not available yet.</p>}
          {!view.partial && !view.counts.exact && <p className="text-sm text-muted-foreground">These count the first 100 applications the server returned, so the real numbers may be higher.</p>}
        </>
      )}
    </div>
  );
}
