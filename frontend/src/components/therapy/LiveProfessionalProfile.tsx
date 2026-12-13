"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Avatar, card, Loading, page, textLink } from "@/components/shared/ui";
import { StoredPhoto } from "@/components/shared/FileUpload";
import { POLICY } from "@/content/policy";
import { LiveRequestPanel } from "@/components/therapy/LiveRequestPanel";
import { CONCERNS } from "@/content/concerns";
import { ApiError } from "@/services/backend";
import { getDirectoryProfessional, type DirectoryProfessional } from "@/services/professionals";

export function LiveProfessionalProfile({ id }: { id: string }) {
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
  return (
    <div className={page}>
      <Link href="/people" transitionTypes={["nav-back"]} className={textLink}>Back to the list</Link>
      {problem ? (
        <div role="alert">
          <h1 className="text-xl font-semibold">{problem === "missing" ? "This profile is unavailable" : "We couldn’t load this profile"}</h1>
          {problem === "failed" && <button type="button" className={textLink} onClick={() => { setProblem(undefined); setAttempt(attempt + 1); }}>Try again</button>}
        </div>
      ) : !p ? <Loading /> : (
        <>
          <section data-room className="flex items-center gap-4 rounded-3xl bg-pop-sky p-4">
            <StoredPhoto key={p.photoFileId} fileId={p.photoFileId} className="size-20 rounded-full object-cover ring-4 ring-white"
              fallback={<Avatar id="" className="size-20 ring-4 ring-white" />} />
            <div>
              <h1 className="text-2xl font-semibold">{p.name}</h1>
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
            <h2 className="text-lg font-semibold">Price and terms</h2>
            <p className="font-bold">{p.prices.join(" · ") || "Rate not listed"}</p>
            <LiveRequestPanel key={p.id} professionalId={p.id} modes={p.bookableModes} />
            <div className="flex flex-wrap gap-3">
              <Link href={`/friends/chat/${encodeURIComponent(id)}`} className={textLink}>Request a chat</Link>
            </div>
            <p>{POLICY.privacy}</p>
            <p>{POLICY.therapyConduct}</p>
            <Link href="/support" className={textLink}>Get help</Link>
          </section>
        </>
      )}
    </div>
  );
}
