"use client";

import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import * as m from "motion/react-m";
import Image from "next/image";
import { useState } from "react";
import { fonts } from "@/app/fonts";
import { CrisisLink } from "@/components/shared/CrisisLink";
import { ReportButton } from "@/components/shared/ReportButton";
import { cta } from "@/components/shared/ui";
import { MOODS, type Companion, portrait } from "@/services/companions";

const STEPS = ["You say hi. They have up to a minute to accept.", "The first minute is free. After that, each minute you start is charged to your wallet.", "End whenever you like. Nothing more is charged after you end."];

/** The card opened up: the portrait grows from the deck into the profile. */
export function Profile({ c: open, onClose, onHi }: { c: Companion | null; onClose: () => void; onHi: (c: Companion) => void }) {
  const [c, setLast] = useState(open);
  if (open && open !== c) setLast(open);
  const mood = c && MOODS.find((mo) => mo.id === c.mood)!;

  return (
    <Dialog.Root open={!!open} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop className="hi-backdrop z-40" />
        <Dialog.Popup data-world="therapy" data-mood={c?.mood} className={`${fonts} hi-popup fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[92dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-[28px] bg-white shadow-2xl lg:inset-y-8 lg:bottom-auto lg:max-h-[calc(100dvh-4rem)] lg:rounded-[28px]`}>
          {c && mood && (
            <>
              <div className="relative aspect-[4/5] bg-[var(--mood-bg)]">
                {/* Ends just above the name panel, which would otherwise cover the chin. */}
                <m.div layoutId={`portrait-${c.id}`} className="absolute inset-x-0 top-0 bottom-24 overflow-hidden">
                  <Image src={portrait(c.id)} alt="" fill className="object-cover object-[50%_20%]" sizes="512px" />
                </m.div>
                <div className="absolute inset-x-0 bottom-0 space-y-1 bg-pop-ink p-5 text-white">
                  <Dialog.Title className="display text-4xl leading-none font-extrabold tracking-[-0.02em]">{c.name}</Dialog.Title>
                  <p className="flex items-center gap-2 text-sm font-semibold">
                    <span aria-hidden className={`size-2.5 rounded-full ${c.online ? "bg-pop-mint" : "bg-white/50"}`} />
                    {c.online ? "Online now" : "Away"} · Companion · not a therapist
                  </p>
                </div>
                <Dialog.Close aria-label="Close profile" className="absolute top-3 right-3 flex size-11 items-center justify-center rounded-full bg-white shadow-md">
                  <X aria-hidden className="size-5" />
                </Dialog.Close>
              </div>
              <div className="space-y-4 p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                <Dialog.Description className="rounded-3xl border-2 border-pop-ink p-5 text-lg font-semibold">{c.about}</Dialog.Description>
                {c.prompts.map(([q, a], i) => (
                  <figure key={q} data-room={i === 0 ? "" : undefined} className={`rounded-3xl p-5 ${i === 0 ? "bg-[var(--mood-bg)]" : "border-2 border-pop-ink bg-white"}`}>
                    <figcaption className="text-sm font-bold">{q}</figcaption>
                    <blockquote className="display mt-1 text-[1.6rem] leading-tight font-extrabold tracking-[-0.01em] text-balance">{a}</blockquote>
                  </figure>
                ))}
                <dl className="flex flex-wrap gap-2 text-sm font-bold">
                  <dt className="sr-only">Good for</dt>
                  <dd className="rounded-full bg-[var(--mood-soft)] px-3.5 py-1.5 text-[var(--mood-ink)]">{mood.label}: {mood.line.toLowerCase()}</dd>
                  <dt className="sr-only">Languages</dt>
                  <dd className="rounded-full border-2 border-pop-ink px-3.5 py-1.5">Texts in {c.languages.join(", ")}</dd>
                  <dt className="sr-only">Talks about</dt>
                  {c.topics.map((t) => <dd key={t} className="rounded-full bg-pop-ink px-3.5 py-1.5 text-white">{t}</dd>)}
                </dl>
                <section aria-labelledby="how" className="space-y-2">
                  <h3 id="how" className="text-lg font-semibold">How a chat works</h3>
                  <ol className="space-y-2">
                    {STEPS.map((s, i) => (
                      <li key={s} className="flex gap-3 text-sm">
                        <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--mood-soft)] text-xs font-bold">{i + 1}</span>
                        {s}
                      </li>
                    ))}
                  </ol>
                </section>
                <p className="rounded-2xl bg-[var(--mood-soft)] p-4 text-sm">
                  Friendly, non-sexual chat only. No personal contact details, no meeting up. Break the rules and the chat ends.
                </p>
                {/* Only the main action stays pinned, so it doesn't bury the profile. */}
                <div className="sticky bottom-0 -mx-5 border-t border-border bg-white px-5 pt-3 pb-3">
                  <div className="flex items-center gap-3">
                    <Dialog.Close aria-label="Back to the deck" className="flex size-14 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-pop-ink bg-white text-pop-tangerine-deep shadow-md">
                      <X aria-hidden className="size-7" strokeWidth={3.5} />
                    </Dialog.Close>
                    <button type="button" disabled={!c.online} onClick={() => onHi(c)} className={cta}>
                      {c.online ? `Say hi · ₹${c.ratePerMin}/min · first minute free` : `${c.name} is away`}
                    </button>
                  </div>
                  <p className="pt-1.5 text-center text-xs text-muted-foreground">Friendly, non-sexual chat only.</p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-x-6">
                  <ReportButton key={c.id} subject={c.name} />
                  <CrisisLink replace className="flex min-h-11 items-center text-sm text-muted-foreground underline underline-offset-4" />
                </div>
              </div>
            </>
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
