import type { Metadata } from "next";
import Link from "next/link";
import { fonts } from "@/app/fonts";
import { HowItWorks } from "@/components/landing/HowItWorks";
import { MoodPicker } from "@/components/landing/MoodPicker";
import { Hero } from "@/components/landing/Hero";
import { LandingAuth } from "@/components/landing/LandingAuth";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { ShellTransition } from "@/components/motion/PageTransition";
import { professionalFaces } from "@/components/landing/people";
import { PersonCard } from "@/components/landing/PersonCard";
import { CrisisLink } from "@/components/shared/CrisisLink";
import { WorldLink } from "@/components/shared/WorldLink";
import { rupees } from "@/components/shared/ui";
import { POLICY } from "@/content/policy";
import { Wordmark } from "@/components/shared/Wordmark";
import { COMPANIONS } from "@/services/companions";
import { PROFESSIONALS } from "@/services/professionals";
import "./therapy.css";

const fromSession = rupees(Math.min(...PROFESSIONALS.map((p) => p.priceInr)));
const toSession = rupees(Math.max(...PROFESSIONALS.map((p) => p.priceInr)));

export const metadata: Metadata = {
  title: "Xoto: someone to talk to",
  description: "Friendly companions by the minute, first minute free, or voice and video sessions with registered professionals.",
};

const section = "scroll-mt-4 px-5 py-16 lg:px-10 lg:py-24";
const wrap = "mx-auto w-full max-w-6xl";
const h2 = "max-w-2xl text-4xl font-extrabold tracking-[-0.03em] lg:text-6xl";
const lead = "mt-3 max-w-xl text-lg text-muted-foreground";
const primary = "flex min-h-14 items-center justify-center rounded-full bg-primary px-8 text-lg font-extrabold text-primary-foreground shadow-[0_14px_30px_-12px_rgb(21_32_43/0.55)] hover:bg-primary/90 motion-safe:transition-[translate,background-color] motion-safe:hover:-translate-y-0.5";
const secondary = "flex min-h-14 items-center justify-center rounded-full border-2 border-pop-ink px-8 text-lg font-extrabold text-pop-ink hover:bg-white/70 motion-safe:transition-[translate,background-color] motion-safe:hover:-translate-y-0.5";
const navLink = "flex min-h-11 items-center text-sm font-bold underline-offset-4 hover:underline";

const NAV = [["#how", "How it works"], ["#cost", "Prices"], ["#safety", "Safety"], ["#questions", "Questions"]];

const cheapest = Math.min(...COMPANIONS.map((c) => c.ratePerMin));

const WAYS = [
  { href: "/friends", kind: "Companions", title: "A friendly companion, by the minute", points: ["Pick a mood, pass or say hi", "Text chat with a verified adult", "Strictly non-sexual, not therapy"], price: `From ₹${cheapest}/min · first minute free`, cta: "Meet companions" },
  { href: "/people", kind: "Professionals", title: "A registered professional, by the session", points: ["Voice or video, often today", "RCI or NMC number on every profile", "For stress, sleep, anxiety and more"], price: `${fromSession} to ${toSession} for 50 minutes`, cta: "See professionals" },
];

const SAFETY = [
  ["Registration on every profile", "Each professional’s RCI or NMC number is on their card and profile. In this demo the numbers are marked DEMO."],
  ["Price before anything else", "You see the full price before you’re asked for a phone number or payment."],
  ["Report and block, always", "Every profile, chat and session has Report. In a chat, End and Block never leave the screen."],
  ["Companions are friends, not therapists", "Chats are friendly and strictly non-sexual. Anything clinical goes to a registered professional."],
];

const FAQ = [
  ["I’m not sure who I need.", "Answer a few short questions and we’ll suggest professionals. You can also browse everyone first."],
  ["When do I pay for a session?", "Only after the professional accepts your request."],
  ["How does companion billing work?", "The first minute is free. After that you pay per minute from your wallet, and you can end the chat any time. A swipe never costs anything."],
  ["Can I cancel?", POLICY.cancellation],
  ["Is it private?", POLICY.privacy],
];

export default function Landing() {
  return (
    <ShellTransition>
    <div data-world="therapy" className={`${fonts} flex flex-1 flex-col`}>
      <header style={{ viewTransitionName: "site-header" }} className="border-b border-border px-5 pt-[env(safe-area-inset-top)] lg:px-10">
        <div className={`${wrap} flex items-center justify-between gap-3 py-2`}>
          <Link href="/" aria-label="Xoto home" className="flex min-h-11 items-center text-3xl"><Wordmark /></Link>
          <nav aria-label="Site" className="flex items-center gap-4 lg:gap-7">
            {NAV.map(([href, label]) => <a key={href} href={href} className={`${navLink} max-lg:hidden`}>{label}</a>)}
            <CrisisLink className={`${navLink} text-muted-foreground underline`} />
            <LandingAuth linkClass={navLink} />
          </nav>
        </div>
      </header>

      <main className="flex flex-col">
        <Hero />

        <section className={section}>
          <div className={wrap}>
            <h2 className={h2}>Two ways to talk</h2>
            <p className={lead}>Pick by what you need today. You can always switch.</p>
            <div className="mt-10 grid gap-4 lg:grid-cols-2 lg:gap-6">
              {WAYS.map((w) => (
                <WorldLink key={w.href} world={w.href === "/friends" ? "companion" : "professional"} href={w.href} data-room className={`group flex flex-col rounded-[32px] p-6 transition-[translate,box-shadow] hover:-translate-y-1 hover:shadow-[0_28px_50px_-26px_rgb(21_32_43/0.6)] lg:p-9 ${w.kind === "Companions" ? "bg-pop-sun" : "bg-pop-sky"}`}>
                  <h3 className="display text-3xl font-extrabold tracking-[-0.02em] lg:text-4xl">{w.title}</h3>
                  <ul className="mt-5 space-y-2">{w.points.map((p) => <li key={p} className="flex gap-2"><span aria-hidden className="mt-2 size-2 shrink-0 rounded-full bg-pop-ink" />{p}</li>)}</ul>
                  <p className="mt-6 text-xl font-bold tabular-nums">{w.price}</p>
                  <span className="mt-6 inline-flex min-h-12 items-center self-start rounded-full bg-pop-ink px-6 text-base font-extrabold text-white transition-transform group-hover:scale-105">{w.cta}</span>
                </WorldLink>
              ))}
            </div>
          </div>
        </section>

        <section data-room className={`${section} bg-pop-mint`}>
          <div className={wrap}>
            <h2 className={h2}>What’s on your mind?</h2>
            <p className={lead}>Pick whatever sounds closest. No diagnosis needed.</p>
            <div className="mt-8"><MoodPicker /></div>
          </div>
        </section>

        <section id="how" data-room className={`${section} bg-pop-sky`}>
          <div className={wrap}>
            <h2 className={h2}>How it works</h2>
            <p className={lead}>Tap a step to see the screen you’ll get.</p>
            <HowItWorks />
          </div>
        </section>

        <section className={section}>
          <div className={wrap}>
            <h2 className={h2}>Meet the professionals</h2>
            <ul className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-5 lg:gap-4">{professionalFaces.map((p) => <li key={p.id}><PersonCard person={p} /></li>)}</ul>
            <WorldLink world="professional" href="/people" className={`${primary} mx-auto mt-8 max-w-sm`}>Search professionals</WorldLink>
          </div>
        </section>

        <section id="cost" className={`${section} bg-pop-ink text-white`}>
          <div className={`${wrap} grid gap-10 lg:grid-cols-2 lg:gap-16`}>
            <div className="[--ring:#ffffff]">
              <h2 className={h2}>What it costs</h2>
              <p className="mt-3 max-w-md text-lg text-pretty">A professional session is one price for 50 minutes, from {fromSession} to {toSession}. Companions charge by the minute, from ₹{cheapest}, and the first minute is free. No subscription.</p>
            </div>
            <div className="self-end [--ring:#ffffff]">
              <ul className="divide-y divide-white/20">
                {PROFESSIONALS.map((p) => <li key={p.id} className="flex justify-between gap-4 py-3"><span>{p.name}</span><span className="font-extrabold text-pop-sun tabular-nums">{rupees(p.priceInr)}</span></li>)}
              </ul>
            </div>
          </div>
        </section>

        <section id="safety" data-room className={`${section} bg-muted`}>
          <div className={wrap}>
            <h2 className={h2}>Built to feel safe</h2>
            <dl className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2">
              {SAFETY.map(([k, v]) => <div key={k} className="border-t-2 border-pop-ink pt-5"><dt className="text-xl font-bold">{k}</dt><dd className="mt-1 max-w-md text-pretty text-muted-foreground">{v}</dd></div>)}
            </dl>
          </div>
        </section>

        <section className={`${section} border-t border-border`}>
          <div className={`${wrap} flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between`}>
            <div>
              <h2 className="text-3xl font-extrabold tracking-[-0.02em] lg:text-4xl">Are you a professional with us?</h2>
              <p className="mt-2 max-w-md text-muted-foreground">Our team hires professionals directly. Sign in to go online and accept requests.</p>
            </div>
            <Link href="/start?mode=signin&next=/therapy/pro" className={`${secondary} max-w-xs bg-background lg:shrink-0`}>Professional sign in</Link>
          </div>
        </section>

        <section id="questions" className={section}>
          <div className="mx-auto w-full max-w-3xl">
            <h2 className={h2}>Questions people ask</h2>
            <div className="mt-8 divide-y divide-border border-y border-border">
              {FAQ.map(([q, a]) => (
                <details key={q}>
                  <summary className="flex min-h-14 cursor-pointer items-center py-2 text-lg font-bold">{q}</summary>
                  <p className="pb-4 text-muted-foreground">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section data-room className={`${section} bg-pop-sun text-center`}>
          <h2 className="mx-auto max-w-3xl text-5xl font-extrabold tracking-[-0.03em] lg:text-7xl">Pick someone to talk to</h2>
          <div className="mx-auto mt-7 flex max-w-md flex-col gap-3 sm:flex-row sm:justify-center">
            <WorldLink world="companion" href="/friends" className={primary}>Meet companions</WorldLink>
            <WorldLink world="professional" href="/people" className={`${secondary} bg-white`}>See professionals</WorldLink>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
    </ShellTransition>
  );
}
