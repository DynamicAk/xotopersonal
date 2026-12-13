"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Aside } from "@/components/onboarding/Aside";
import { Frame } from "@/components/onboarding/Frame";
import { AboutStep, CompanionFacts, Done, NameStep, Preview, PromptsStep, RoleStep, TopicsStep, VibeStep, WantStep } from "@/components/onboarding/ProfileSteps";
import { HowStep, LanguageStep, Matches, MindStep } from "@/components/onboarding/TalkSteps";
import { cta, ghost, Loading, rupees, textLink } from "@/components/shared/ui";
import { LoginForm } from "@/components/therapy/LoginForm";
import { POLICY } from "@/content/policy";
import { useClient } from "@/hooks/useClient";
import { blink } from "@/lib/eyes";
import { ApiError, backend, type Door } from "@/services/backend";
import { homeFor, whereTo } from "@/services/door";
import { buildApplication, type Draft, getApplication, matchPeople, missing, type Path, resolveStep, restore, saveApplication, type Step, stepsFor } from "@/services/onboarding";
import { PROFESSIONALS } from "@/services/professionals";
import { read, write } from "@/services/storage";
import { demoAuth } from "@/services/firebase";
import { AccountStatus } from "@/components/shared/AccountStatus";
import { authError, getUser, signOut } from "@/services/user";

const COPY: Record<Step, [title: string, guide?: string]> = {
  role: ["What brings you here?"],
  account: ["First, your account"],
  name: ["What should we call you?", "Not your legal name. Only this is ever shown."],
  want: ["What are you looking for?"],
  mind: ["What’s on your mind?", "Pick any that feel close."],
  language: ["Which language is easiest?"],
  how: ["How would you like to talk?"],
  topics: ["What do you like to talk about?", "Optional. Just for your profile."],
  matches: ["People who fit"],
  vibe: ["What kind of chat are you best at?", "Pick the closest one."],
  about: ["Tell people about you", "Short and honest works best."],
  prompts: ["Two prompts, in your words", "These sit on your card."],
  preview: ["This is your card", "Exactly as people will see it."],
  done: ["Sent for review"],
};
/** Same step, said for someone who is here to be a companion. */
const COMPANION_COPY: Partial<Record<Step, [string, string?]>> = {
  name: ["What should people call you?", "Not your legal name. Your real name is never shown."],
  topics: ["What do you talk about?", "Pick your topics and the languages you text in."],
};

/** A step is counted in the progress bar only when it asks something. */
const UNCOUNTED: Step[] = ["role", "account", "matches", "preview", "done"];

/** Shown before sign-in. */
function Facts() {
  const price = demoAuth ? `Sessions from ${rupees(Math.min(...PROFESSIONALS.map((p) => p.priceInr)))}.` : "See the rates listed on each profile.";
  return (
    <dl className="space-y-1.5 rounded-2xl bg-muted p-4 text-sm">
      {[["Price", price], ["Cancellation", POLICY.cancellation], ["Privacy", POLICY.privacy]].map(([k, v]) => <div key={k}><dt className="inline font-bold">{k}: </dt><dd className="inline">{v}</dd></div>)}
    </dl>
  );
}

function MatchCount({ draft }: { draft: Draft }) {
  const n = matchPeople(draft).length;
  return <p role="status" className="text-sm font-bold text-primary lg:hidden">{n === 0 ? "Nobody fits all of that yet" : `${n} ${n === 1 ? "person fits" : "people fit"} so far`}</p>;
}

/** Continue is never silently dead: when something is missing, it says what. */
function Next({ label, onClick, why = "", busy = false }: { label: string; onClick: () => void; why?: string; busy?: boolean }) {
  return (
    <>
      {why && <p id="why" className="text-center text-sm text-muted-foreground">{why}</p>}
      <button type="button" className={cta} disabled={!!why || busy} aria-describedby={why ? "why" : undefined} onClick={onClick}>{label}</button>
    </>
  );
}

function Router({ fixed }: { fixed?: Path }) {
  const router = useRouter();
  const params = useSearchParams();
  const signin = !fixed && params.get("mode") === "signin";
  // A professional link can preselect the onboarding option.
  const [draft, setDraft] = useState<Draft>(() => {
    const saved = restore(read("onboarding", {}));
    return !signin && params.get("as") === "pro" ? { ...saved, as: "companion", pro: true } : saved;
  });
  const [full, setFull] = useState(false);
  const [adult, setAdult] = useState(false);
  // Identity shown when the account cannot open the therapist workspace.
  const [denied, setDenied] = useState("");
  const [sending, setSending] = useState(false);
  // True while the account is being looked up after sign-in, so the "already signed in" redirect does not jump ahead of it.
  const [deciding, setDeciding] = useState(false);
  const [problem, setProblem] = useState("");
  // With a real session the demo hints are wrong, so they stay hidden.
  const [live, setLive] = useState(false);
  useEffect(() => {
    backend.hasToken().then(setLive, () => setLive(false));
  }, []);

  const user = getUser();
  const ready = !!user && read("adult", false);
  const applied = getApplication();
  const next = params.get("next");
  const companion = draft.as === "companion" && !draft.pro;
  const path: Path = fixed ?? (companion ? "companion" : draft.want === "companion" ? "friend" : "talk");
  const wanted = params.get("step") ?? "";
  const step = resolveStep(path, wanted, ready, draft, !!applied);

  const url = (s: Step) => `${fixed ? "/therapy/match?" : "/start?"}step=${s}`;
  // Each kind of account has one home. Someone who chose "companion" and has not applied yet starts the questions instead.
  const destination = (door: Door) => (!signin && door === "member" && companion ? (demoAuth ? url("name") : "/account/apply/companion") : homeFor(door, next));
  // The selected route requires the backend's approved therapist profile.
  const signedIn = async () => {
    setDeciding(true);
    setProblem("");
    let door: Door;
    try {
      const verifiedDoor = signin ? getUser()?.door : undefined;
      door = verifiedDoor ?? await whereTo();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Something went wrong. Try again.");
      setDeciding(false);
      return;
    }
    if (signin) {
      router.replace(homeFor(door, next));
      return;
    }
    // The backend already holds this application (maybe from another device), so this browser must not send them back through the questions.
    if (door === "companion" && !getApplication()) saveApplication(draft, true);
    // Signed in for real, a professional who is not approved yet applies from their own account.
    if (!demoAuth && draft.pro && door === "member") {
      router.replace("/account/apply/professional");
      return;
    }
    if (draft.pro && door !== "therapist" && door !== "admin") {
      setDenied(getUser()?.email || getUser()?.phone || "This account");
      setDeciding(false);
      return;
    }
    // Replace, so Back doesn't land on a sign-in step that no longer exists.
    router.replace(door === "therapist" || door === "admin" || (companion && (door === "companion" || !demoAuth)) ? destination(door) : url(stepsFor(path, true)[0]));
  };

  // How many steps of this flow sit behind us in browser history.
  const behind = useRef(0);
  useEffect(() => {
    const popped = () => { behind.current = Math.max(0, behind.current - 1); };
    window.addEventListener("popstate", popped);
    return () => window.removeEventListener("popstate", popped);
  }, []);
  const push = (href: string) => { behind.current += 1; router.push(href); };
  const retreat = (fallback: string) => () => (behind.current > 0 ? router.back() : router.replace(fallback));

  // Keep the address honest when a typed or stale step was corrected.
  useEffect(() => {
    if (!signin && wanted && wanted !== step) router.replace(url(step), { scroll: false });
  });
  // An existing session can skip direct sign-in without confirming age first.
  const arrived = !deciding && (signin ? !!user : ready && !denied && user?.role === "pro");
  useEffect(() => {
    if (!arrived) return;
    let live = true;
    const go = (door: Door) => { if (live) router.replace(destination(door)); };
    if (signin && user?.door) go(user.door);
    else whereTo().then(go, (e) => { if (live) setProblem(e instanceof Error ? e.message : "Sign-in verification failed."); });
    return () => { live = false; };
    // Only when arriving: the destination is worked out from the account once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrived]);

  function update(patch: Partial<Draft>) {
    const value = { ...draft, ...patch };
    setDraft(value);
    try {
      write("onboarding", value);
      setFull(false);
    } catch {
      setFull(true);
    }
  }

  // Signed in already; only the age confirmation is missing.
  const confirm = (then: () => void) => (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!adult) return; write("adult", true); then(); }}>
      <label className="flex min-h-12 cursor-pointer items-center gap-3 font-bold"><input type="checkbox" className="size-6 shrink-0 accent-(--primary)" checked={adult} onChange={(e) => setAdult(e.target.checked)} />I’m 18 or older and I’ll be respectful.</label>
      {!adult && <p id="confirm-hint" className="text-sm text-muted-foreground">Tick the box to continue.</p>}
      <button type="submit" className={cta} disabled={!adult} aria-describedby={adult ? undefined : "confirm-hint"}>Continue</button>
    </form>
  );

  const props = { draft, update };
  const professionalHint = demoAuth && draft.pro && !live && <p className="rounded-2xl bg-muted p-4 text-sm">Choose Demo professional to open the test workspace.</p>;
  // Show price, rules, and payouts before sign-in.
  const facts = draft.pro ? professionalHint : companion ? <CompanionFacts /> : <Facts />;

  if (!signin && denied) {
    const asCompanion = () => {
      update({ pro: false });
      setDenied("");
      router.replace(getApplication() ? "/companion" : url("name"));
    };
    const another = async () => {
      try {
        await signOut();
        write("onboarding", draft);
        setDenied("");
      } catch {
        setProblem("Could not switch accounts. Try again.");
      }
    };
    return (
      <Frame
        screen="denied" order={0} title="This account isn’t on our list" aside={<Aside scene="welcome" draft={draft} />}
        footer={<><Next label="Continue as a companion" onClick={asCompanion} /><button type="button" className={ghost} onClick={another}>Use a different account</button></>}
      >
        <p role="alert" className="text-[15px]">{demoAuth ? `${denied} isn’t a Xoto professional account. Xoto adds its professionals itself, so if you should be here, ask the person who hired you to add this account.` : `${denied} is a companion account, so it can’t open the professional workspace. Use another account for that.`} Nothing you entered has been lost.</p>
        {problem && <p role="alert" className="text-sm font-bold text-destructive">{problem}</p>}
      </Frame>
    );
  }

  if (signin) {
    if ((arrived && !problem) || deciding) return <Loading label="Taking you in" />;
    return (
      <Frame screen="signin" order={0} title="Sign in" aside={<Aside scene="signin" draft={draft} />}>
        {user ? <Next label="Try again" onClick={signedIn} /> : <LoginForm onDone={signedIn} optionalSignInConfirmation />}
        {problem && <p role="alert" className="text-sm font-bold text-destructive">{problem}</p>}
        <Link href="/start" className={textLink}>New here? Get started</Link>
      </Frame>
    );
  }

  const steps = stepsFor(path, ready);
  const index = steps.indexOf(step);
  const counted: Step[] = steps.filter((s) => !UNCOUNTED.includes(s));
  const upcoming = steps[index + 1];
  const copy = (companion && COMPANION_COPY[step]) || COPY[step];
  const why = missing(step, draft, !!applied);
  // Opened from "Change" on the card: one edit, then straight back to the card.
  const editing = companion && params.get("from") === "preview" && step !== "preview" && step !== "done";
  const back = step === "done" || (fixed && index === 0) ? undefined : retreat(index > 0 ? url(steps[index - 1]) : "/");
  // A real session applies through POST /professionals/apply; without one this is the demo and nothing leaves the browser.
  const send = async () => {
    setSending(true);
    setProblem("");
    try {
      const live = await backend.hasToken();
      if (!live && !demoAuth) throw new Error("Sign in to continue.");
      if (live) {
        try {
          await backend.applyAsProfessional(buildApplication(draft));
        } catch (e) {
          // Already applied: carry on to the status the backend holds.
          if (!(e instanceof ApiError && e.status === 409)) throw e;
        }
      }
      saveApplication(draft, live);
      push(url("done"));
      blink();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Something went wrong. Try again.");
    } finally {
      setSending(false);
    }
  };
  const footer =
    step === "account" || step === "matches" || step === "done" ? undefined
    : step === "preview" ? <Next label={sending ? "Sending…" : "Send for review"} onClick={send} why={why} busy={sending} />
    : path === "friend" && !upcoming ? <Next label="See companions" onClick={() => router.push("/friends")} why={why} />
    : editing ? <Next label="Back to your card" onClick={() => push(url("preview"))} why={why} />
    : <Next label={upcoming === "matches" ? "Show my matches" : "Continue"} onClick={() => push(url(upcoming))} why={why} />;
  const scene = step === "role" || step === "account" || path === "friend" ? "welcome" : companion ? "companion" : "talk";

  return (
    <Frame
      screen={step} order={index} title={copy[0]} guide={copy[1]}
      progress={counted.includes(step) ? { at: counted.indexOf(step) + 1, of: counted.length } : undefined}
      onBack={back} footer={footer}
      aside={fixed ? undefined : <Aside scene={scene} draft={draft} />}
    >
      {full && <p role="alert" className="text-sm font-bold text-destructive">This browser’s storage is full, so a refresh would lose your answers.</p>}
      {step === "role" && <RoleStep {...props} />}
      {step === "account" && (
        <>
          {facts}
          {user ? confirm(signedIn) : <LoginForm onDone={signedIn} />}
        </>
      )}
      {demoAuth && (step === "mind" || step === "language" || step === "how") && <MatchCount draft={draft} />}
      {step === "name" && <NameStep {...props} onEnter={() => { if (!why) push(url(upcoming)); }} />}
      {step === "want" && <WantStep {...props} />}
      {step === "mind" && <MindStep {...props} />}
      {step === "language" && <LanguageStep {...props} />}
      {step === "how" && <HowStep {...props} />}
      {step === "topics" && <TopicsStep {...props} />}
      {step === "matches" && <Matches draft={draft} />}
      {step === "vibe" && <VibeStep {...props} />}
      {step === "about" && <AboutStep {...props} />}
      {step === "prompts" && <PromptsStep {...props} />}
      {problem && <p role="alert" className="text-sm font-bold text-destructive">{problem}</p>}
      {step === "preview" && <Preview {...props} edit={(s) => `${url(s)}&from=preview`} />}
      {step === "done" && <Done application={applied} />}
    </Frame>
  );
}

/** One front door. Answers live in this browser, so it renders after hydration. */
export function Flow({ fixed }: { fixed?: Path }) {
  const ready = useClient();
  const error = authError();
  if (error) return <AccountStatus message={error} />;
  return ready ? <Router fixed={fixed} /> : <Loading />;
}
