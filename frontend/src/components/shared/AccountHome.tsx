"use client";

import { Ban, BadgeCheck, CalendarClock, ChevronRight, CircleHelp, LifeBuoy, LogOut, Pencil, type LucideIcon, MessageCircle, MessagesSquare, ReceiptText, ShieldCheck, Trash2, Wallet } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useReducer, useRef, useState } from "react";
import { TopUpChips } from "@/components/companions/TopUp";
import { useApplication } from "@/components/apply/useApplication";
import { Choice } from "@/components/onboarding/ui";
import { useDoor } from "@/components/shared/RoleGate";
import { cta, ghost, Loading, page, rupees, textLink } from "@/components/shared/ui";
import { UPCOMING } from "@/components/therapy/Account";
import { MemberAvatar, ProfileEditor, ProfileLoadError, useMemberProfile } from "@/components/shared/MemberProfile";
import { useClient } from "@/hooks/useClient";
import { clearDevice, nameProblem, roleLabel, saveName, unblock } from "@/services/account";
import { backend, type Door } from "@/services/backend";
import { balance, blockedIds, getCompanion, topUp } from "@/services/companions";
import { saveAvailable } from "@/services/desk";
import { accountDestination } from "@/services/door";
import { chooseWant, getApplication, restore, savedWant } from "@/services/onboarding";
import { listSessions } from "@/services/sessions";
import { read } from "@/services/storage";
import { DEMO_PRO, saveAvailability } from "@/services/pro";
import { getUser, PRO_PHONE, signOut } from "@/services/user";

const rowClass = "ring-inside flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted";

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

const Rows = ({ children }: { children: React.ReactNode }) => <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">{children}</ul>;

function RowText({ title, hint }: { title: string; hint?: string }) {
  return (
    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
      <span className="block font-bold">{title}</span>
      {hint && <span className="block text-sm text-muted-foreground">{hint}</span>}
    </span>
  );
}

function LinkRow({ href, icon: Icon, title, hint }: { href: string; icon: LucideIcon; title: string; hint?: string }) {
  return (
    <li>
      <Link href={href} className={rowClass}>
        <Icon aria-hidden className="size-5 shrink-0" />
        <RowText title={title} hint={hint} />
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  );
}

function Wallets() {
  const [money, setMoney] = useState(balance);
  return (
    <li className="space-y-3 px-4 py-3">
      <div className="flex items-center gap-3">
        <Wallet aria-hidden className="size-5 shrink-0" />
        <RowText title="Companion wallet" hint="For companion chats." />
        <span className="text-lg font-bold tabular-nums">{rupees(money)}</span>
      </div>
      <TopUpChips onAdd={(amount) => setMoney(topUp(amount))} />
    </li>
  );
}

function Activity() {
  const upcoming = listSessions().filter((s) => UPCOMING.includes(s.state)).length;
  return (
    <Group title="Activity">
      <Rows>
        <LinkRow href="/therapy/sessions" icon={CalendarClock} title="Sessions" hint={upcoming ? `${upcoming} coming up` : "Nothing coming up"} />
        <Wallets />
      </Rows>
    </Group>
  );
}

/** Any member can apply to work on Xoto. With an application, the row is its status; the backend holds both. */
function ApplyEntry() {
  const { view } = useApplication();
  if (view.kind === "loading" || view.kind === "demo") return null;
  const p = view.kind === "has" ? view.profile : null;
  const hint = !p ? "As a registered professional or a companion" : { pending: "In review", approved: "Approved. Open to continue", rejected: "Not approved", suspended: "Suspended" }[p.approval_status];
  return (
    <Group title="Work on Xoto">
      <Rows><LinkRow href="/account/apply" icon={BadgeCheck} title={p ? "Your application" : "Apply to work on Xoto"} hint={hint} /></Rows>
    </Group>
  );
}

function LookingFor() {
  const [want, setWant] = useState(savedWant);
  const label = useId();
  const pick = (next: "companion" | "professional") => { chooseWant(next); setWant(next); };
  return (
    <section className="space-y-2">
      <h2 id={label} className="text-lg font-semibold">Looking for</h2>
      <p className="text-sm text-muted-foreground">We show you this one first. You can still switch any time.</p>
      <div role="radiogroup" aria-labelledby={label} className="space-y-2">
        <Choice name="want" checked={want === "companion"} onChange={() => pick("companion")} title="A companion" text="Friendly, non-clinical chat" />
        <Choice name="want" checked={want === "professional"} onChange={() => pick("professional")} title="A registered professional" text="Voice and video sessions" />
      </div>
    </section>
  );
}

function NameField({ onSaved }: { onSaved: () => void }) {
  const [name, setName] = useState(() => restore(read("onboarding", {})).name);
  const [saved, setSaved] = useState(false);
  const problem = nameProblem(name);
  const id = useId();
  return (
    <Group title="Profile">
      <form
        className="space-y-3 rounded-2xl border border-border bg-card p-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (problem) return;
          saveName(name);
          setSaved(true);
          onSaved();
        }}
      >
        <label htmlFor={id} className="block font-bold">Display name</label>
        <input id={id} value={name} autoComplete="nickname" maxLength={40} onChange={(e) => { setName(e.target.value); setSaved(false); }} aria-describedby={`${id}-note`} className="min-h-13 w-full rounded-xl border border-input bg-background px-4 text-base font-semibold" />
        <p id={`${id}-note`} role="status" className="text-sm text-muted-foreground">{problem || (saved ? "Saved." : "This is how people see you.")}</p>
        <button type="submit" disabled={!!problem} className={`${ghost} lg:w-fit lg:px-8`}>Save name</button>
      </form>
    </Group>
  );
}

function Blocked() {
  const [ids, setIds] = useState(blockedIds);
  return (
    <Group title="Blocked companions">
      {ids.length === 0 ? (
        <p className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">You haven’t blocked anyone. You can block someone from their profile or a chat.</p>
      ) : (
        <Rows>
          {ids.map((id) => {
            const name = getCompanion(id)?.name ?? "Someone you blocked";
            return (
              <li key={id} className="flex min-h-14 items-center gap-3 px-4 py-2">
                <Ban aria-hidden className="size-5 shrink-0" />
                <span className="min-w-0 flex-1 font-bold">{name}</span>
                <button type="button" className={textLink} aria-label={`Unblock ${name}`} onClick={() => { unblock(id); setIds(blockedIds()); }}>Unblock</button>
              </li>
            );
          })}
        </Rows>
      )}
    </Group>
  );
}

/** Someone who listens must not stay bookable after leaving. The server should also do this itself (docs/backend-proposals.md). */
async function goAway() {
  if (getUser()?.role === "pro") {
    if (await backend.hasToken()) await backend.setAvailability("away");
    saveAvailability(false);
    return;
  }
  if (getUser()?.role !== "companion" && !getApplication()) return;
  // The server refuses the change for a profile that isn't approved, so ask only when it says available.
  if ((await backend.hasToken()) && (await backend.getMyProfile())?.availability_status === "available") await backend.setAvailability("away");
  if (getApplication()) saveAvailable(false);
}

/** These pages are written for members; the people who do the listening only need the helplines. */
function Help({ member = true }: { member?: boolean }) {
  return (
    <Group title="Help">
      <Rows>
        <LinkRow href="/support" icon={LifeBuoy} title="Urgent help" hint="Helpline numbers, any time" />
        {member && <LinkRow href="/#how" icon={CircleHelp} title="How it works" />}
        {member && <LinkRow href="/#cost" icon={ReceiptText} title="Prices" />}
        {member && <LinkRow href="/#safety" icon={ShieldCheck} title="Safety" />}
        {member && <LinkRow href="/#questions" icon={MessagesSquare} title="Questions" />}
      </Rows>
    </Group>
  );
}

// What "delete from this device" removes, said for the account in front of it.
const CLEARS: Record<Door, string> = {
  member: "your sign-in, answers, wallet, blocked list and any paused chat",
  companion: "your sign-in, your application and any paused chat",
  therapist: "your sign-in and the test bookings and profile edits",
  admin: "your sign-in on this device",
};

function Device({ door }: { door: Door }) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [cannot, setCannot] = useState(false);
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (asking) confirm.current?.focus(); }, [asking]);
  return (
    <Group title="Privacy and data">
      <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
        {!asking ? (
          <button type="button" className={`${ghost} lg:w-fit lg:px-8`} onClick={() => setAsking(true)}><Trash2 aria-hidden className="size-5" />Delete data on this device</button>
        ) : (
          <div className="space-y-3 rounded-xl bg-muted p-4">
            <p className="text-sm">This clears {CLEARS[door]} from this browser. It changes nothing on Xoto’s server.</p>
            <button ref={confirm} type="button" className="flex min-h-13 w-full items-center justify-center rounded-full bg-destructive px-6 font-bold text-white lg:w-fit lg:px-8" onClick={async () => { try { await goAway(); } catch { setCannot(true); return; } try { await signOut(); } catch { setCannot(true); return; } clearDevice(); router.push("/"); }}>Delete from this device</button>
            {cannot && <p role="alert" className="text-sm font-bold">We couldn’t set you away, so nothing was deleted. Check your connection and try again.</p>}
            <button type="button" className={`${ghost} lg:w-fit lg:px-8`} onClick={() => setAsking(false)}>Keep my data</button>
          </div>
        )}
      </div>
    </Group>
  );
}

/** Account, for everyone. Sign-out and help show at once; the groups that depend on who you are wait for the backend's answer. */
export function AccountHome() {
  const router = useRouter();
  const client = useClient();
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const [account, setAccount] = useState<Awaited<ReturnType<typeof accountDestination>>>();
  const [failed, setFailed] = useState(false);
  const [stuck, setStuck] = useState(false);
  // What this browser already knows draws the page at its full height; the backend's answer wins when it arrives.
  const hint = useDoor();
  const [attempt, retry] = useReducer((n: number) => n + 1, 0);
  const user = client ? getUser() : null;
  const signedIn = !!user;
  const verified = account && account.uid === user?.uid ? account : undefined;
  const door = verified?.door ?? (failed ? null : hint);
  const professional = door === "therapist" || door === "companion" ? verified?.professional : null;
  const { profile, failed: profileFailed, retry: retryProfile, update: updateProfile } = useMemberProfile(door === "member" ? user?.uid : undefined);
  const [editing, setEditing] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);

  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    accountDestination().then((result) => live && setAccount(result), () => live && setFailed(true));
    return () => { live = false; };
  }, [signedIn, user?.uid, attempt]);

  if (!client) return <Loading />;
  if (!user) {
    return (
      <div className="mx-auto w-full max-w-xl flex-1 space-y-8 px-4 py-5">
        <h1 className="text-2xl font-semibold">Account</h1>
        <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
          <p className="font-bold">You’re not signed in.</p>
          <Link className={cta} href="/start?mode=signin&next=%2Faccount">Sign in</Link>
        </div>
        <Help />
      </div>
    );
  }
  const name = professional?.display_name
    || (door === "therapist" ? (user.phone === PRO_PHONE ? DEMO_PRO.name : "")
      : door === "companion" ? (getApplication()?.displayName ?? "")
      : profile?.display_name ?? (!user.uid ? restore(read("onboarding", {})).name : ""));
  return (
    <div className={`${page} sm:py-6 lg:max-w-4xl`}>
      <h1 className="text-2xl font-semibold">Account</h1>
      <div className="gap-6 space-y-5 lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:space-y-0">
        <div className="min-w-0 space-y-3 self-start rounded-2xl border border-border bg-card p-4 lg:sticky lg:top-6">
          <div className="flex min-w-0 items-center gap-3">
            <MemberAvatar profile={professional ?? profile} name={name} />
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <p className="text-lg font-bold">{name || "Your account"}</p>
              <p className="text-sm text-muted-foreground tabular-nums">{profile?.email || user.email || (user.phone ? "+91 " + user.phone : "—")}</p>
              {door && <p className="text-sm font-bold">{roleLabel(door)}</p>}
            </div>
          </div>
          {profile && !editing && (
            <button type="button" className={ghost} onClick={() => { setProfileSaved(false); setEditing(true); }}>
              <Pencil aria-hidden className="size-4" />{profile.profile_completed ? "Edit profile" : "Add profile"}
            </button>
          )}
          {profileFailed && <ProfileLoadError retry={retryProfile} />}
          {profileSaved && <p role="status" className="text-sm">Profile saved.</p>}
        </div>
        <div className="min-w-0 space-y-5">
          {failed && (
            <div role="alert" className="space-y-2 rounded-2xl border border-border bg-card p-4">
              <p className="font-bold">We couldn’t load your details.</p>
              <button type="button" className={textLink} onClick={() => { setFailed(false); retry(); }}>Try again</button>
            </div>
          )}
          {door === "member" && (
            <>
              {profile && editing && <Group title="Edit profile">
                <ProfileEditor key={profile.uid} profile={profile} onChanged={updateProfile}
                  onSaved={(saved) => { updateProfile(saved); setEditing(false); setProfileSaved(true); }}
                  onCancel={() => setEditing(false)} />
              </Group>}
              <Activity />
              <ApplyEntry />
              <LookingFor />
              {!user.uid && <NameField onSaved={bump} />}
              <Blocked />
            </>
          )}
          {door === "companion" && (
            <Group title="Your profile">
              <Rows><LinkRow href="/companion" icon={MessageCircle} title="Your companion profile" hint="Status and availability" /></Rows>
            </Group>
          )}
          {door === "admin" && (
            <Group title="Admin">
              <Rows><LinkRow href="/admin" icon={BadgeCheck} title="Applications" hint="Review who has applied" /></Rows>
            </Group>
          )}
          {door && <Help member={door === "member"} />}
          {door && <Device door={door} />}
          {stuck && (
            <div role="alert" className="text-sm font-bold">
              <p>We couldn’t set you away, so {getUser()?.role === "pro" ? "clients" : "people"} may still see you online. Check your connection and sign out again.</p>
              <button type="button" className={textLink} onClick={async () => { try { await signOut(); router.push("/"); } catch { setStuck(true); } }}>Sign out anyway</button>
            </div>
          )}
          <button
            type="button"
            className={`${ghost} lg:w-fit lg:px-8`}
            onClick={async () => {
              setStuck(false);
              try { await goAway(); } catch { setStuck(true); return; }
              try { await signOut(); router.push("/"); } catch { setStuck(true); }
            }}
          ><LogOut aria-hidden className="size-5" />Sign out</button>
        </div>
      </div>
    </div>
  );
}
