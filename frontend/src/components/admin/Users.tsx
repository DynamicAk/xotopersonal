"use client";

import { useEffect, useState } from "react";
import { Loading, Offline, textLink } from "@/components/shared/ui";
import { useOnline } from "@/hooks/useOnline";
import { type AdminUser, isMissing, LIMIT, toUsers } from "@/services/admin";
import { ApiError } from "@/services/backend";
import { useAdminApi, useDenied } from "./AdminShell";

type View = { kind: "loading" } | { kind: "failed"; message: string } | { kind: "missing" } | { kind: "ok"; users: AdminUser[] };

const pill = "inline-flex rounded-full border border-border px-3 py-1 text-sm font-bold capitalize";

export function Users() {
  const denied = useDenied();
  const api = useAdminApi();
  const online = useOnline();
  const [view, setView] = useState<View>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    api.listUsers().then(
      (r) => current && setView({ kind: "ok", users: toUsers(r.items) }),
      (e) => {
        if (!current) return;
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) return denied();
        setView(isMissing(e) ? { kind: "missing" } : { kind: "failed", message: e instanceof Error ? e.message : "Something went wrong. Try again." });
      },
    );
    return () => { current = false; };
  }, [api, attempt, denied]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">Users</h1>
        {view.kind === "ok" && <p className="text-sm text-muted-foreground tabular-nums">{view.users.length}{view.users.length >= LIMIT ? "+" : ""} registered{view.users.length >= LIMIT ? `. Showing the first ${LIMIT}.` : ""}</p>}
      </div>
      <Offline online={online} />
      {view.kind === "loading" && <Loading label="Loading users" />}
      {view.kind === "missing" && <p className="rounded-2xl border border-border bg-card p-4">The server can’t list users yet.</p>}
      {view.kind === "failed" && (
        <div className="space-y-2">
          <p role="alert" className="font-bold">{view.message}</p>
          <button type="button" className={textLink} onClick={() => { setView({ kind: "loading" }); setAttempt((n) => n + 1); }}>Try again</button>
        </div>
      )}
      {view.kind === "ok" && (view.users.length ? (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {view.users.map((u) => (
            <li key={u.uid} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-4">
              <div className="min-w-0 flex-[1_1_12rem]">
                <p className="font-bold [overflow-wrap:anywhere]">{u.display_name || u.email || u.uid}</p>
                {(u.display_name && u.email) && <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{u.email}</p>}
                {(u.display_name || u.email) && <p className="text-sm text-muted-foreground tabular-nums [overflow-wrap:anywhere]">{u.uid}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {u.role && <span className={pill}>{u.role}</span>}
                {u.account_status && <span className={`${pill} ${u.account_status === "active" ? "" : "border-pop-ink bg-pop-sun text-pop-ink"}`}>{u.account_status}</span>}
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="rounded-2xl border border-border bg-card p-4">No users yet.</p>)}
    </div>
  );
}
