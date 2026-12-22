"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Avatar, card, cta, ghost, Loading, page, textLink } from "@/components/shared/ui";
import { StoredPhoto } from "@/components/shared/FileUpload";
import { ScheduleForm } from "@/components/therapy/ScheduleForm";
import { LiveRequestPanel } from "@/components/therapy/LiveRequestPanel";
import { CONCERNS } from "@/content/concerns";
import { ApiError } from "@/services/backend";
import { getDirectoryProfessional, type DirectoryProfessional } from "@/services/professionals";

/** `embedded` is the profile inside the /people split view: no back link, since the list is beside it, and a second-level heading. */
export function LiveProfessionalProfile({ id, embedded = false }: { id: string; embedded?: boolean }) {
  const [profile, setProfile] = useState<DirectoryProfessional>();
  const [problem, setProblem] = useState<"missing" | "failed">();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getDirectoryProfessional(id).then(
      (result) => { if (active) setProfile(result); },
      (error) => {
        if (active) setProblem(error instanceof ApiError && error.status === 404 ? "missing" : "failed");
      },
    );
    return () => { active = false; };
  }, [id, attempt]);

  const p = profile;
  const Title = embedded ? "h2" : "h1";
  return (
    <div className={embedded ? "space-y-4" : page}>
      {!embedded && <Link href="/people" transitionTypes={["nav-back"]} className={textLink}>Back to the list</Link>}
      {problem ? (
        <div role="alert">
          <h1 className="text-xl font-semibold">{problem === "missing" ? "This profile is unavailable" : "We couldn’t load this profile"}</h1>
          {problem === "failed" && <button type="button" className={textLink} onClick={() => { setProblem(undefined); setAttempt(attempt + 1); }}>Try again</button>}
        </div>
      ) : !p ? <Loading /> : (
        <>
          <section data-room className="flex items-center gap-4 rounded-3xl bg-pop-sky p-4">
            <StoredPhoto key={p.photoFileId} fileId={p.photoFileId} className="size-20 rounded-full object-cover ring-4 ring-white"
              fallback={<Avatar id="" name={p.name} className="size-20 ring-4 ring-white" />} />
            <div className="min-w-0 wrap-anywhere">
              <Title className="text-2xl font-semibold">{p.name}</Title>
              {p.qualification && <p className="text-sm">{p.qualification}</p>}
              {p.registration && <p className="text-sm font-bold">{p.registration}</p>}
            </div>
          </section>
          {(p.languages.length > 0 || p.modes.length > 0) && (
            <p className="text-sm text-muted-foreground">
              {[p.languages.length && `Speaks ${p.languages.join(", ")}`, p.modes.join(" and ")].filter(Boolean).join(" · ")}
            </p>
          )}
          {(p.bio || p.concerns.length > 0) && <section className={card}>
            <h2 className="text-lg font-semibold">What I can help with</h2>
            {p.bio && <p className="mt-2 whitespace-pre-line">{p.bio}</p>}
            {p.concerns.length > 0 && <ul className="mt-2 flex flex-wrap gap-2">
              {p.concerns.map((topic, index) => (
                <li key={`${topic}-${index}`} className="rounded-full bg-pop-mint px-3 py-1.5 text-sm font-bold text-pop-ink">
                  {CONCERNS.find((concern) => concern.id === topic)?.label ?? topic}
                </li>
              ))}
            </ul>}
          </section>}
          <section className={`${card} space-y-2 text-sm`}>
            <h2 className="text-lg font-semibold">Rates and requests</h2>
            <p className="font-bold">{p.prices.join(" · ") || "Rate not listed"}</p>
            <LiveRequestPanel key={p.id} professionalId={p.id} modes={p.bookableModes} />
            <ScheduleForm key={`schedule:${p.id}`} professional={p.id} modes={p.modes.flatMap((mode) =>
              mode === "voice" ? ["audio" as const] : mode === "video" ? ["video" as const] : [])} />
            <div className="flex flex-col gap-2 sm:flex-row">
              <Link href={`/friends/chat/${encodeURIComponent(id)}`} className={`${cta} sm:w-auto`}>Request a chat</Link>
              <Link href="/support" className={`${ghost} sm:w-auto`}>Get help</Link>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
