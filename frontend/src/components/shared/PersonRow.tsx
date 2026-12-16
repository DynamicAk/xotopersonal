import Link from "next/link";
import { Avatar } from "@/components/shared/ui";
import { StoredPhoto } from "@/components/shared/FileUpload";

/** One person in a list. The whole card is the single link. */
export function PersonRow({ href, id, name, kind, detail, price, status, live, photoFileId, statusDot, chips }: { href: string; id: string; name: string; kind: string; detail: string; price: string; status: string; live: boolean; photoFileId?: string | null; statusDot?: "online" | "inactive"; chips?: string[] }) {
  return (
    <article className="relative flex h-full flex-col gap-3 rounded-2xl border border-border p-4 transition-[translate,border-color] duration-150 hover:border-pop-ink hover:shadow-[0_14px_30px_-18px_rgb(21_32_43/0.5)] has-active:bg-muted has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary motion-safe:pointer-fine:hover:-translate-y-0.5">
      <div className="flex items-center gap-3">
        <span className="relative shrink-0">
          <StoredPhoto key={photoFileId} fileId={photoFileId} className="size-14 rounded-full object-cover lg:size-16"
            fallback={<Avatar id={id} name={name} className="size-14 lg:size-16" morph />} />
          {/* The status is written beside it, so the dot is only a quicker way to scan. */}
          {live && <span aria-hidden className="absolute -right-0.5 -bottom-0.5 size-4 rounded-full border-2 border-background bg-pop-mint ring-1 ring-pop-ink" />}
        </span>
        {/* The link keeps still when pressed, or its card-wide hit area would collapse onto the name; the card tints instead. */}
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold lg:text-lg">
            <Link href={href} transitionTypes={["nav-forward"]} className="outline-none after:absolute after:inset-0 after:rounded-2xl active:filter-none! active:[scale:none]!">
              {name}
            </Link>
          </h2>
          <p className="truncate text-sm font-bold text-muted-foreground">{kind}</p>
          {statusDot && (
            <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
              <span aria-hidden className={`size-2 shrink-0 rounded-full ${statusDot === "online" ? "bg-pop-mint" : "bg-input"}`} />
              {status}
            </p>
          )}
        </div>
      </div>
      {detail && <p className="line-clamp-2 text-sm text-muted-foreground">{detail}</p>}
      {!!chips?.length && <ul className="hidden flex-wrap gap-1.5 lg:flex">{chips.slice(0, 3).map((c) => <li key={c} className="rounded-full bg-pop-mint px-2.5 py-0.5 text-xs font-bold text-pop-ink">{c}</li>)}</ul>}
      <div className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-3 text-sm">
        <span className="font-bold tabular-nums">{price}</span>
        {!statusDot && status ? <span className={live ? "rounded-full bg-pop-mint px-2 font-bold text-pop-ink" : "text-muted-foreground"}>{status}</span> : <span aria-hidden className="font-bold text-primary">View</span>}
      </div>
    </article>
  );
}
