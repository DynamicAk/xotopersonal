"use client";

import { Mic, PhoneOff } from "lucide-react";
import { AnimatePresence, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { useState } from "react";
import { Avatar, rupees } from "@/components/shared/ui";
import { PROFESSIONALS } from "@/services/professionals";
import { Wordmark } from "@/components/shared/Wordmark";

const pro = PROFESSIONALS[0];
const button = "flex min-h-11 items-center justify-center rounded-full bg-primary px-4 text-sm font-bold text-primary-foreground";

function Who({ id, name, line }: { id: string; name: string; line: string }) {
  return (
    <div className="flex items-center gap-3">
      <Avatar id={id} />
      <p className="text-sm"><span className="block font-bold">{name}</span><span className="text-muted-foreground">{line}</span></p>
    </div>
  );
}

// Each screen is a still of our own product, built from the same data.
const STEPS = [
    { title: "Pick someone and send a request", text: "See their registration number and price first. Choose voice or video.", screen: (
      <><Who id={pro.id} name={pro.name} line={pro.qualification} /><p className="flex justify-between rounded-2xl border border-border p-3 text-sm font-bold"><span>{pro.blockMinutes}-minute session</span><span>{rupees(pro.priceInr)}</span></p><p className={button}>Send request</p></>
    ) },
    { title: "Pay once they accept", text: "Nothing is charged for asking. Payment is by UPI.", screen: (
      <><Who id={pro.id} name={pro.name} line="Accepted your request" /><p className={button}>Pay {rupees(pro.priceInr)} with UPI</p><p className="text-center text-xs text-muted-foreground">Test checkout: no real money moves</p></>
    ) },
    { title: "Talk", text: "Check your microphone, join, and see the time left on screen.", screen: (
      <><p className="text-center text-3xl font-bold tabular-nums">48:12</p><div className="flex flex-col items-center gap-2 rounded-3xl bg-muted py-6"><Avatar id={pro.id} className="size-24" /><p className="font-bold">{pro.name}</p></div><div className="flex justify-center gap-3"><span className="flex size-12 items-center justify-center rounded-full border border-input"><Mic className="size-5" /></span><span className="flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground"><PhoneOff className="size-5" /></span></div></>
    ) },
];

export function HowItWorks() {
  const [step, setStep] = useState(0);
  const shift = useReducedMotion() ? 0 : 24;
  return (
    <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_20rem] lg:gap-16">
      <div>
        <ol className="isolate space-y-2">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <button type="button" aria-pressed={i === step} onClick={() => setStep(i)} className="relative flex w-full cursor-pointer gap-4 rounded-2xl p-4 text-left hover:bg-white/50">
                {i === step && <m.span aria-hidden layoutId="step-mark" className="absolute inset-0 -z-10 border-2 border-pop-ink bg-white" style={{ borderRadius: 16 }} />}
                <span aria-hidden className="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{i + 1}</span>
                <span className="relative"><span className="block text-lg font-bold">{s.title}</span><span className="block text-muted-foreground">{s.text}</span></span>
              </button>
            </li>
          ))}
        </ol>
      </div>
      <div aria-hidden className="mx-auto w-full max-w-80 rounded-[2.75rem] border-8 border-foreground bg-background p-4 shadow-[0_30px_60px_-30px_rgb(21_32_43/0.4)]">
        <p className="pb-4 text-xl"><Wordmark /></p>
        <div className="relative min-h-96 overflow-hidden">
          <AnimatePresence mode="popLayout" initial={false}>
            <m.div key={step} initial={{ opacity: 0, x: shift }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -shift, transition: { duration: 0.15 } }} className="flex min-h-96 w-full flex-col justify-center gap-4">
              {STEPS[step].screen}
            </m.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
