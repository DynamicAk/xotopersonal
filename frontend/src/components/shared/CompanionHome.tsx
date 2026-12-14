"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CurrentChat } from "@/components/companions/CurrentChat";
import { CompanionCard, NextSteps } from "@/components/onboarding/ProfileSteps";
import { cta, Loading, Offline, page, roomCard, rupees, Said, Switch, textLink } from "@/components/shared/ui";
import { COMPANION_FACTS, NOT_A_THERAPIST } from "@/content/onboarding";
import { ApiError, backend, type ProfessionalProfile, statusLine } from "@/services/backend";
import { demoAccountDraft, draftFromServer } from "@/services/companionProfile";
import { MOODS } from "@/services/companions";
import { approveDemo, DEMO_RATE, deskMode, isLiveChat, saveAvailable, today } from "@/services/desk";
import { homeFor, whereTo } from "@/services/door";
import { getApplication, restore } from "@/services/onboarding";
import { read } from "@/services/storage";
import { getUser } from "@/services/user";
import { useClient } from "@/hooks/useClient";
import { useDesk } from "@/hooks/useDesk";
import { useNow } from "@/hooks/useNow";
import { useOnline } from "@/hooks/useOnline";

type View = { kind: "loading" } | { kind: "account"; companionId: string | null } | { kind: "demo"; name: string; approved: boolean; available: boolean } | { kind: "live"; profile: ProfessionalProfile | null } | { kind: "failed"; message: string };

/** The card the server holds, read the same way the profile page reads it. */
function ServerCard({ profile }: { profile: ProfessionalProfile }) {
  const d = draftFromServer(profile);
  return <CompanionCard name={d.name} mood={MOODS.find((m) => m.id === d.vibe)?.label} about={d.about} prompts={d.prompts} topics={d.interests} languages={d.languages} />;
}

/** The rules a companion works under, kept where they work rather than only in sign-up. */
function Rules() {
  return (
    <section aria-labelledby="rules" className={`${roomCard} space-y-2 text-sm`}>
      <h2 id="rules" className="text-lg font-semibold">How to chat on Xoto</h2>
      <p>{COMPANION_FACTS[0][1]}</p>
      <p>{NOT_A_THERAPIST}</p>
      <p>If someone talks about hurting themselves, answer with care, give no advice on it, and point them to someone they trust and a helpline.</p>
      <Link className={textLink} href="/support">Helpline numbers</Link>
    </section>
  );
}

const OPEN = "People can ask to chat with you. A request lasts 60 seconds.";

/** What the switch means right now. It reads the chats, so only the demo desk (never the server render) uses it. */
function DeskLine({ available }: { available: boolean }) {
  const busy = useDesk().some(isLiveChat);
  return <p className="text-sm">{busy ? "You’re in a chat, so nobody else can ask until it ends." : available ? OPEN : "Nobody can ask to chat."}</p>;
}

/** The open chat, if there is one, and what today has added up to. Demo desk only. */
function Desk({ onSaid }: { onSaid: (words: string) => void }) {
  const list = useDesk();
  const now = useNow(true);
  const open = list.find(isLiveChat);
  const sum = today(list, now);
  return (
    <>
      {open && <CurrentChat chat={open} onSaid={onSaid} />}
      <section aria-labelledby="today" className={`${roomCard} space-y-2`}>
        <h2 id="today" className="text-lg font-semibold">Today</h2>
        <dl className="grid grid-cols-[repeat(auto-fit,minmax(5.5rem,1fr))] gap-3 text-sm [overflow-wrap:anywhere]">
          {([["Chats", String(sum.chats)], ["Time", `${sum.minutes} min`], ["Billed to members", rupees(sum.billed)]] as const).map(([k, v]) => (
            <div key={k} className="flex flex-col-reverse justify-end"><dt>{k}</dt><dd className="display text-2xl font-extrabold whitespace-nowrap tabular-nums lg:text-3xl">{v}</dd></div>
          ))}
        </dl>
        <p className="text-sm">Test rate {rupees(DEMO_RATE)}/min. Your share isn’t decided yet, so this isn’t what you earn.</p>
        <Link className={textLink} href="/companion/chats">See all chats</Link>
      </section>
    </>
  );
}

/** Status and controls first; the card beside them on wide screens. */
function Home({ title, card, children }: { title: string; card: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={`${page} lg:max-w-5xl lg:py-8`}>
      <h1 className="display text-4xl leading-none font-extrabold tracking-[-0.02em] lg:text-6xl">{title}</h1>
      <div className="space-y-8 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-10 lg:space-y-0">
        <div className="space-y-4">{children}</div>
        {card && (
          <section aria-labelledby="card" className="space-y-2">
            <h2 id="card" className="text-lg font-semibold">Your card, as people see it</h2>
            {card}
            <Link className={textLink} href="/companion/profile">Edit your profile</Link>
          </section>
        )}
      </div>
    </div>
  );
}

/** A companion's own page: where the application stands, and, once approved, whether they are available. */
export function CompanionHome() {
  const router = useRouter();
  const client = useClient();
  const signedIn = client && !!getUser();
  const [view, setView] = useState<View>({ kind: "loading" });
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const connected = useOnline();

  useEffect(() => {
    if (!client) return;
    if (!signedIn) {
      router.replace("/start?mode=signin&next=%2Fcompanion");
      return;
    }
    let live = true;
    (async () => {
      try {
        const door = await whereTo();
        if (door !== "companion") {
          router.replace(homeFor(door, null));
          return;
        }
        if (await backend.hasToken()) {
          const profile = await backend.getMyProfile();
          if (live) setView({ kind: "live", profile });
        } else if (live) {
          const saved = getApplication();
          const account = getUser();
          // A companion account on the chat server answers chats; it has no application to show.
          if (!saved && account?.role === "companion") setView({ kind: "account", companionId: account.companionId ?? null });
          else setView({ kind: "demo", name: saved?.displayName ?? "", approved: !!saved?.demoApproved, available: !!saved?.available });
        }
      } catch (e) {
        if (live) setView({ kind: "failed", message: e instanceof ApiError ? e.message : "Something went wrong. Try again." });
      }
    })();
    return () => { live = false; };
  }, [client, signedIn, router]);

  if (view.kind === "loading") return <Loading />;
  if (view.kind === "account") {
    const c = view.companionId ? demoAccountDraft(view.companionId) : null;
    return (
      <Home title="Your companion account" card={c && <CompanionCard name={c.name} mood={MOODS.find((m) => m.id === c.vibe)?.label} about={c.about} prompts={c.prompts} topics={c.interests} languages={c.languages} />}>
        <p role="status" className={`${roomCard} font-bold`}>You’re signed in as a companion.</p>
        {view.companionId ? <Link className={cta} href={`/friends/chat/${view.companionId}`}>Open your chats</Link> : <p className="text-sm text-muted-foreground">Your account isn’t linked to a companion profile yet. Ask the Xoto team to link it.</p>}
        <Rules />
      </Home>
    );
  }
  if (view.kind === "failed") return <div className={page}><p role="alert" className="font-bold text-destructive">{view.message}</p></div>;

  const profile = view.kind === "live" ? view.profile : null;
  // The server only lets an approved, verified profile change its availability.
  const demo = view.kind === "demo" ? view : null;
  const canSwitch = demo ? demo.approved : profile?.approval_status === "approved" && profile.verification_status === "verified";
  const available = demo ? demo.available : profile?.availability_status === "available";
  async function toggle() {
    if (demo) {
      saveAvailable(!demo.available);
      setView({ ...demo, available: !demo.available });
      return;
    }
    if (!profile) return;
    const next = available ? "away" : "available";
    setBusy(true);
    setProblem("");
    try {
      await backend.setAvailability(next);
      setView({ kind: "live", profile: { ...profile, availability_status: next } });
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  // The server keeps title, bio and topics; the rest of the card is still only in this browser.
  const saved = demo ? getApplication() : null;
  const draft = demo ? restore(read("onboarding", {})) : null;
  const card = saved && draft ? (
    <CompanionCard name={saved.displayName} mood={MOODS.find((m) => m.id === saved.mood)?.label} about={draft.about.trim()} prompts={saved.prompts} topics={draft.interests} languages={saved.languages} />
  ) : profile ? (
    <ServerCard profile={profile} />
  ) : null;

  return (
    <Home title={!canSwitch ? "Your companion profile" : available ? "You’re open to chat." : "You’re away."} card={card}>
      <Offline online={connected} />
      {said && <Said key={said}>{said}</Said>}
      {!canSwitch && (
        <p role="status" className={`${roomCard} font-bold`}>
          {demo ? `${demo.name ? `${demo.name}, your` : "Your"} profile is in review.` : statusLine(profile)}
        </p>
      )}
      {canSwitch ? (
        <div className={`${roomCard} flex flex-wrap items-center justify-between gap-4`}>
          <div className="min-w-0 flex-1 basis-40 [overflow-wrap:anywhere]">
            <p className="font-bold">Available for chats</p>
            {demo ? <DeskLine available={available} /> : <p className="text-sm">{available ? OPEN : "Nobody can ask to chat."}</p>}
          </div>
          <Switch checked={available} label="Available for chats" disabled={busy || !connected} onChange={toggle} />
        </div>
      ) : (
        <p className="text-sm">You’ll be able to set when you’re available once you’re approved.</p>
      )}
      {problem && <p role="alert" className="text-sm font-bold text-destructive">{problem}</p>}
      {canSwitch && demo && deskMode() === "demo" && <Desk onSaid={setSaid} />}
      {canSwitch && !demo && (deskMode() === "account"
        ? <Link className={textLink} href="/companion/chats">See chat and call requests</Link>
        : <p className="text-sm">Chat requests aren’t connected to this account yet.</p>)}
      {demo && (
        <div className="space-y-2 text-sm">
          <p>This is a proof of concept and an initial MVP: your answers are saved in this browser only. Nothing has been sent to Xoto’s server, and nobody reviews them. In the real app the Xoto team approves profiles.</p>
          {!demo.approved && <button type="button" className="min-h-11 font-bold underline underline-offset-4" onClick={() => { approveDemo(); setView({ ...demo, approved: true }); setSaid("You’re approved. Switch on when you want to chat."); }}>Approve my profile (test only)</button>}
        </div>
      )}
      {(demo ? !demo.approved : profile?.approval_status === "pending") && <NextSteps />}
      <Rules />
    </Home>
  );
}
