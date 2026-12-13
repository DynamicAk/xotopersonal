"use client";

import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { WorldLink } from "@/components/shared/WorldLink";
import { useState } from "react";
import { professionalFaces } from "@/components/landing/people";
import { PersonCard } from "@/components/landing/PersonCard";
import { CONCERNS } from "@/content/concerns";

const MOODS = CONCERNS.map((c) => ({ ...c, people: professionalFaces.filter((p) => p.concerns.includes(c.id)), href: `/people?concern=${c.id}` }));

export function MoodPicker() {
  const [id, setId] = useState(MOODS[0].id);
  const mood = MOODS.find((m) => m.id === id)!;
  return (
    <>
      <div role="group" aria-label="What’s on your mind" className="flex flex-wrap gap-2">
        {MOODS.map((m) => (
          <button key={m.id} type="button" aria-pressed={m.id === id} onClick={() => setId(m.id)} className="min-h-12 cursor-pointer rounded-full border-2 border-pop-ink bg-white px-5 text-base font-extrabold transition-[translate] hover:-translate-y-0.5 aria-pressed:bg-pop-ink aria-pressed:text-white">
            {m.label}
          </button>
        ))}
      </div>
      <p role="status" className="mt-6 text-sm text-muted-foreground">
        {mood.people.length} {mood.people.length === 1 ? "person" : "people"} for “{mood.label}”
      </p>
      <ul className="relative mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-5">
        <AnimatePresence mode="popLayout" initial={false}>
          {mood.people.slice(0, 4).map((p) => (
            <m.li key={p.id} layout="position" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.15 } }}>
              <PersonCard person={p} />
            </m.li>
          ))}
        </AnimatePresence>
      </ul>
      <WorldLink world="professional" href={mood.href} className="mt-4 inline-flex min-h-11 items-center font-extrabold underline underline-offset-4">See professionals for this</WorldLink>
    </>
  );
}
