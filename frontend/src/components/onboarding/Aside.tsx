"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { PHOTOS } from "@/content/photos";
import { type Draft, matchPeople } from "@/services/onboarding";
import { Wordmark } from "@/components/shared/Wordmark";
import { useMinWidth } from "@/hooks/useMinWidth";

// Loaded only when the panel is on screen, so phones and the other steps never fetch the WebGL code.
const Pool = dynamic(() => import("@/components/ui/lazy-float-pool"), { ssr: false });

// Swap the sign-in background: put your image in public/therapy/ and change this path.
const SIGNIN_BACKGROUND = "/therapy/login-bg.svg";

export type Scene = "signin" | "register" | "reset" | "talk" | "welcome" | "companion";

const heading = "display text-4xl leading-[1.1] font-semibold tracking-tight text-balance xl:text-5xl";

/** Three portraits, fanned. The middle one sits in front. */
function Faces({ ids }: { ids: string[] }) {
  const mid = (ids.length - 1) / 2;
  return (
    <div aria-hidden className="flex min-h-72 items-center justify-center">
      {ids.map((id, i) => (
        <Image key={id} src={PHOTOS[id]} alt="" width={240} height={300} unoptimized style={{ rotate: `${(i - mid) * 7}deg`, translate: `${(mid - i) * 18}px ${Math.abs(i - mid) * 22}px` }} className={`enter aspect-[4/5] w-[34%] max-w-52 rounded-3xl border-4 border-white/90 bg-muted object-cover shadow-2xl ${i === Math.round(mid) ? "z-10" : ""}`} />
      ))}
    </div>
  );
}

/** The desktop half of the screen. It answers the step beside it. */
export function Aside({ scene, draft }: { scene: Scene; draft: Draft }) {
  const ids = matchPeople(draft).map((p) => p.id);
  const auth = scene === "signin" || scene === "register" || scene === "reset";
  // Mounted only while this panel is showing (lg and up); a hidden canvas would still run the water.
  const wide = useMinWidth("(min-width: 1024px)");
  const pool = auth && wide;
  return (
    <aside
      className="sticky top-0 isolate hidden h-dvh flex-col gap-8 overflow-x-hidden overflow-y-auto bg-pop-ink bg-cover bg-bottom p-12 text-white lg:flex"
      style={auth ? { backgroundImage: `url(${SIGNIN_BACKGROUND})` } : undefined}
    >
      {pool
        ? <>
          <div aria-hidden className="absolute inset-0 -z-10"><Pool calm height="100%" resolution={256} pixelRatio={1} touch="draw" /></div>
          {/* A flat deepening of the water, so white type reads on it and the pool feels quieter. */}
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-pop-ink/40" />
        </>
        : auth && <div aria-hidden className="absolute inset-0 -z-10 bg-pop-ink/85" />}
      <Link href="/" aria-label="Xoto home" className="flex min-h-11 w-fit shrink-0 items-center text-3xl"><Wordmark /></Link>
      <div className={pool ? "pointer-events-none mt-auto flex max-w-md flex-col gap-4 pb-4 [text-shadow:0_2px_28px_rgb(21_32_43/0.5)]" : "mx-auto my-auto flex w-full max-w-lg flex-col gap-10"}>
        {scene === "signin" && (
          <>
            <p className={heading}>Good to have you back</p>
            <p className="text-lg text-white/90">Take your time. Everything is just where you left it.</p>
          </>
        )}
        {scene === "register" && (
          <>
            <p className={heading}>Welcome to Xoto</p>
            <p className="text-lg text-white/90">A calm place to talk with someone, whenever you want to.</p>
          </>
        )}
        {scene === "reset" && (
          <>
            <p className={heading}>Let’s get you back in</p>
            <p className="text-lg text-white/90">It happens to everyone. A reset link is on its way once you ask.</p>
          </>
        )}
        {scene === "welcome" && <p className={heading}>Talk with someone, or be that someone.</p>}
        {scene === "companion" && (
          <>
            <article className="enter space-y-3 rounded-3xl border-4 border-white/90 bg-pop-sun p-6 text-pop-ink shadow-2xl">
              <p className="display text-4xl leading-none font-extrabold tracking-[-0.02em] [overflow-wrap:anywhere]">{draft.name.trim() || "Your name"}</p>
              <p className="text-lg font-semibold [overflow-wrap:anywhere]">{draft.about.trim() || "A line or two about you will appear here."}</p>
            </article>
            <p className="text-lg text-white/90">This is your card, taking shape as you answer.</p>
          </>
        )}
        {scene === "talk" && (
          <>
            <Faces ids={ids.slice(0, 3)} />
            <p role="status" className={heading}>
              {ids.length === 0 ? "Nobody fits all of that yet" : <><span className="tabular-nums">{ids.length}</span> {ids.length === 1 ? "person fits" : "people fit"} so far</>}
            </p>
            <p className="text-lg text-white/90">This changes as you answer. Skip anything you’d rather not say.</p>
          </>
        )}
      </div>
    </aside>
  );
}
