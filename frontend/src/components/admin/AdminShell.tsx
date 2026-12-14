"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { RequireSignIn } from "@/components/shared/RequireSignIn";
import { cta, Loading, textLink } from "@/components/shared/ui";
import { useClient } from "@/hooks/useClient";
import { createDemoAdminApi } from "@/services/adminDemo";
import { ApiError, backend } from "@/services/backend";
import { demoAuth } from "@/services/firebase";

const TABS = [["/admin", "Dashboard"], ["/admin/applications", "Applications"], ["/admin/users", "Users"], ["/admin/account", "Account"]] as const;

/** The calls the admin screens make. The real backend, or sample data in the demo build. */
export type AdminApi = Pick<typeof backend, "adminCheck" | "getMe" | "listApplications" | "listPending" | "listUsers" | "review" | "syncRole" | "setApplicantType">;
const Api = createContext<AdminApi>(backend);
export const useAdminApi = () => useContext(Api);

let demoApi: AdminApi | undefined;

/** A screen calls this when the server says the account is not an admin after all. */
const Denied = createContext<() => void>(() => {});
export const useDenied = () => useContext(Denied);

type Access = "checking" | "demo" | "denied" | "ok" | { failed: string };

export function Plain({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-xl flex-1 space-y-4 px-4 py-5">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {children}
    </div>
  );
}

/** Every admin screen sits behind one check with the server, not behind what the browser remembers. */
export function AdminShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const search = useSearchParams().toString();
  // The demo build has no server and no admin account, so it shows the screens with sample data that goes nowhere.
  if (demoAuth) return <Frame api={(demoApi ??= createDemoAdminApi())} onDenied={() => {}} preview>{children}</Frame>;
  return <RequireSignIn next={search ? `${path}?${search}` : path}><Gate>{children}</Gate></RequireSignIn>;
}

function Gate({ children }: { children: React.ReactNode }) {
  const client = useClient();
  const [access, setAccess] = useState<Access>("checking");
  const [attempt, setAttempt] = useState(0);
  const denied = useCallback(() => setAccess("denied"), []);

  useEffect(() => {
    if (!client) return;
    let current = true;
    (async () => {
      try {
        if (!(await backend.hasToken())) return current && setAccess("demo");
        await backend.adminCheck();
        if (current) setAccess("ok");
      } catch (e) {
        if (!current) return;
        setAccess(e instanceof ApiError && (e.status === 401 || e.status === 403) ? "denied" : { failed: e instanceof Error ? e.message : "Something went wrong. Try again." });
      }
    })();
    return () => { current = false; };
  }, [client, attempt]);

  if (access === "checking") return <Loading label="Checking your account" />;
  if (access === "demo") return <Plain title="Admin"><p>The admin screens need the live Xoto backend and an admin account. This proof of concept has neither.</p></Plain>;
  if (access === "denied") {
    return (
      <Plain title="This is for Xoto admins">
        <p>This account can’t use the admin screens.</p>
        <Link className={cta} href="/account">Go to your account</Link>
      </Plain>
    );
  }
  if (typeof access === "object") {
    return (
      <Plain title="Admin">
        <p role="alert" className="font-bold">{access.failed}</p>
        <button type="button" className={textLink} onClick={() => { setAccess("checking"); setAttempt((n) => n + 1); }}>Try again</button>
      </Plain>
    );
  }
  return <Frame api={backend} onDenied={denied}>{children}</Frame>;
}

function Frame({ api, onDenied, preview = false, children }: { api: AdminApi; onDenied: () => void; preview?: boolean; children: React.ReactNode }) {
  const path = usePathname();
  return (
    <Api.Provider value={api}>
      <Denied.Provider value={onDenied}>
        <div className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-4 py-5 lg:py-8">
          {preview && <p role="note" className="rounded-2xl bg-pop-sun p-4 text-sm font-bold text-pop-ink">Preview with sample data. Nothing here is saved or sent anywhere, and reloading starts again.</p>}
          <nav aria-label="Admin" className="flex flex-wrap gap-2">
            {TABS.map(([href, label]) => {
              const here = href === "/admin" ? path === href : path.startsWith(href);
              return <Link key={href} href={href} aria-current={here ? "page" : undefined} className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm font-bold aria-[current=page]:border-pop-ink aria-[current=page]:bg-pop-sun aria-[current=page]:text-pop-ink">{label}</Link>;
            })}
          </nav>
          {children}
        </div>
      </Denied.Provider>
    </Api.Provider>
  );
}
