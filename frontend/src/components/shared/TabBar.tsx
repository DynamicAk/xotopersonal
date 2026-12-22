"use client";

import { CalendarDays, Home, IdCard, MessagesSquare, Sun, User, Users } from "lucide-react";
import * as m from "motion/react-m";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback } from "react";
import { useDoor } from "@/components/shared/RoleGate";
import { navFor, type World } from "@/services/nav";
import { getUser } from "@/services/user";

const MEMBER_TABS = [
  { href: "/therapy/home", label: "Home", icon: Home },
  { href: "/people", label: "Professionals", icon: Users },
  { href: "/friends", label: "Friends", icon: MessagesSquare },
  { href: "/therapy/sessions", label: "Sessions", icon: CalendarDays },
  { href: "/therapy/me", label: "Account", icon: User },
];

// A professional's own four places.
const PRO_TABS = [
  { href: "/therapy/pro", label: "Today", icon: Sun },
  { href: "/therapy/pro/sessions", label: "Sessions", icon: CalendarDays },
  { href: "/therapy/pro/profile", label: "Profile", icon: IdCard },
  { href: "/therapy/pro/account", label: "Account", icon: User },
];

// A companion's four. Same idea as the professional's.
const COMPANION_TABS = [
  { href: "/companion", label: "Home", icon: Home },
  { href: "/companion/chats", label: "Chats", icon: MessagesSquare },
  { href: "/companion/scheduled", label: "Sessions", icon: CalendarDays },
  { href: "/companion/profile", label: "Profile", icon: IdCard },
  { href: "/account", label: "Account", icon: User },
];

const TABS: Record<World, typeof MEMBER_TABS> = { member: MEMBER_TABS, pro: PRO_TABS, companion: COMPANION_TABS };

/** A header link that says when you are already there. */
export function NavLink({ href, className, children }: { href: string; className: string; children: React.ReactNode }) {
  const path = usePathname();
  return (
    <Link href={href} aria-current={path === href ? "page" : path.startsWith(`${href}/`) ? "true" : undefined} className={`${className} aria-[current]:text-primary aria-[current]:underline`}>
      {children}
    </Link>
  );
}

const link = "flex min-h-11 min-w-11 items-center justify-center whitespace-nowrap text-sm font-bold underline-offset-4 hover:underline";

/**
 * The sticky foot of the app. It lets clicks through its empty parts, and its height is reserved when the page
 * scrolls to a focused control, so nothing hides under a waiting request.
 */
export function BottomStack({ children }: { children: React.ReactNode }) {
  const measure = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const root = document.documentElement;
    const watch = new ResizeObserver(() => { root.style.scrollPaddingBottom = `${el.offsetHeight + 8}px`; });
    watch.observe(el);
    return () => { watch.disconnect(); root.style.scrollPaddingBottom = ""; };
  }, []);
  return <div ref={measure} className="pointer-events-none sticky bottom-0 z-20">{children}</div>;
}

/** The wordmark leads home: the landing page for members, their own place for the people who listen. */
export function HomeLink({ children }: { children: React.ReactNode }) {
  const door = useDoor();
  const own = door === "therapist" ? "/therapy/pro" : door === "companion" ? "/companion" : door === "admin" ? "/admin" : null;
  return (
    <Link href={own ?? "/"} aria-label={own ? "Xoto: your home" : "Xoto home"} className="flex min-h-11 items-center text-3xl">
      {children}
    </Link>
  );
}

/**
 * The header: from 1024 px it carries the same places the bottom tabs do on a phone, so both always agree.
 * A signed-out visitor also gets the way in.
 */
export function SiteNav({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const door = useDoor();
  const found = navFor(path, door);
  const nav = "flex flex-wrap items-center justify-end gap-x-2.5 min-[360px]:gap-x-5";

  // An admin's only place is the dashboard.
  if (door === "admin") {
    return (
      <nav aria-label="Site" className={nav}>
        <NavLink href="/admin" className={link}>Admin</NavLink>
        <NavLink href="/admin/account" className={link}>Account</NavLink>
        {children}
      </nav>
    );
  }

  return (
    <nav aria-label="Site" className={nav}>
      {found && TABS[found.world].map(({ href, label }) => (
        <Link key={href} href={href} transitionTypes={["tab"]} aria-current={path === href ? "page" : found.current === href ? "true" : undefined} className={`${link} max-lg:hidden aria-[current]:text-primary aria-[current]:underline`}>{label}</Link>
      ))}
      {/* Until the browser's saved session is known, show nothing that could be wrong. */}
      {door && !getUser() && <NavLink href="/start?mode=signin" className={link}>Sign in</NavLink>}
      {/* The urgent help link is for the people being listened to; staff find it under Account. */}
      {door !== "therapist" && door !== "companion" && children}
    </nav>
  );
}

export function TabBar() {
  const path = usePathname();
  const door = useDoor();
  const found = navFor(path, door);
  if (!found) return null;
  return (
    <nav aria-label="Main" style={{ viewTransitionName: "tab-bar" }} className="pointer-events-auto border-t border-border bg-background pb-[env(safe-area-inset-bottom)] lg:hidden">
      {/* Side by side; at large text sizes they wrap to two rows instead of pushing the page sideways. */}
      <ul className="mx-auto flex max-w-xl flex-wrap">
        {TABS[found.world].map(({ href, label, icon: Icon }) => (
          <li key={href} className="flex-1">
            <Link transitionTypes={["tab"]}
              href={href}
              aria-current={path === href ? "page" : found.current === href ? "true" : undefined}
              className="relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-0.5 text-xs font-semibold text-muted-foreground aria-[current]:font-bold aria-[current]:text-primary max-[359px]:text-[0.625rem]"
            >
              {found.current === href && <m.span aria-hidden layoutId="tab-mark" className="absolute inset-x-3 top-0 h-0.5 rounded-full bg-primary" />}
              <Icon aria-hidden className="size-5" />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
