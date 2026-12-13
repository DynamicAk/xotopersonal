import Image from "next/image";
import Link from "next/link";
import { PHOTOS } from "@/content/photos";
import { type Draft, matchPeople } from "@/services/onboarding";
import { Wordmark } from "@/components/shared/Wordmark";

// Swap the sign-in background: put your image in public/therapy/ and change this path.
const SIGNIN_BACKGROUND = "/therapy/login-bg.svg";

export type Scene = "signin" | "talk" | "welcome" | "companion";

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
  return (
    <aside
      className="sticky top-0 isolate hidden h-dvh flex-col gap-8 overflow-x-hidden overflow-y-auto bg-pop-ink bg-cover bg-bottom p-12 text-white lg:flex"
      style={scene === "signin" ? { backgroundImage: `url(${SIGNIN_BACKGROUND})` } : undefined}
    >
      {scene === "signin" && <div aria-hidden className="absolute inset-0 -z-10 bg-pop-ink/85" />}
      <Link href="/" aria-label="Xoto home" className="flex min-h-11 w-fit shrink-0 items-center text-3xl"><Wordmark /></Link>
      <div className="mx-auto my-auto flex w-full max-w-lg flex-col gap-10">
        {scene === "signin" && <p className={heading}>Good to have you back</p>}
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
