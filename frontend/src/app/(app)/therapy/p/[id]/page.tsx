import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ReportButton } from "@/components/shared/ReportButton";
import { Avatar, card, cta, page, rupees, textLink } from "@/components/shared/ui";
import { CONCERNS } from "@/content/concerns";
import { POLICY } from "@/content/policy";
import { getProfessional } from "@/services/professionals";
import { demoAuth } from "@/services/firebase";
import { RequireSignIn } from "@/components/shared/RequireSignIn";
import { LiveProfessionalProfile } from "@/components/therapy/LiveProfessionalProfile";

export const metadata: Metadata = { title: "Profile · Xoto" };

export default async function ProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!demoAuth) return <main className="flex flex-1 flex-col">
    <RequireSignIn next={`/therapy/p/${encodeURIComponent(id)}`}><LiveProfessionalProfile key={id} id={id} /></RequireSignIn>
  </main>;
  const p = await getProfessional(id);
  if (!p) notFound();
  const action = p.availableNow ? `Request ${p.modes.join(" or ")}` : "Book a time";

  return (
    <main className="flex flex-1 flex-col">
      <div className={page}>
        <Link href="/people" transitionTypes={["nav-back"]} className={textLink}>Back to the list</Link>
        <section data-room className="flex items-center gap-4 rounded-3xl bg-pop-sky p-4">
          <Avatar id={p.id} className="size-20 ring-4 ring-white" morph />
          <div>
            <h1 className="text-2xl font-semibold">{p.name}</h1>
            <p className="text-sm">{p.qualification}</p>
            <p className="text-sm font-bold">{p.registration}</p>
          </div>
        </section>
        <p className="text-sm text-muted-foreground">
          {p.availableNow ? "Available now" : `Next free time: ${p.nextSlot}`} · Speaks {p.languages.join(", ")} · {p.modes.join(" and ")}
        </p>
        <section className={card}>
          <h2 className="text-lg font-semibold">What I can help with</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {CONCERNS.filter((c) => p.concerns.includes(c.id)).map((c) => (
              <li key={c.id} className="rounded-full bg-pop-mint px-3 py-1.5 text-sm font-bold text-pop-ink">{c.label}</li>
            ))}
          </ul>
        </section>
        <section className={`${card} space-y-2 text-sm`}>
          <h2 className="text-lg font-semibold">Price and terms</h2>
          <p className="font-bold">{rupees(p.priceInr)} for a {p.blockMinutes}-minute session, paid after the request is accepted.</p>
          <p>{POLICY.cancellation}</p>
          <p>{POLICY.privacy}</p>
          <p>{POLICY.therapyConduct}</p>
          <ReportButton subject={p.name} />
        </section>
      </div>
      <div className="sticky bottom-0 border-t border-border bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <Link href={`/therapy/request/${p.id}`} className={`${cta} mx-auto max-w-xl`}>
          {action} · {rupees(p.priceInr)}
        </Link>
      </div>
    </main>
  );
}
