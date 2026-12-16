import Link from "next/link";
import { Avatar } from "@/components/shared/ui";
import { StoredPhoto } from "@/components/shared/FileUpload";

/** One person in a list. The whole card is the single link. */
export function PersonRow({ href, id, name, kind, detail, price, status, live, photoFileId, statusDot }: { href: string; id: string; name: string; kind: string; detail: string; price: string; status: string; live: boolean; photoFileId?: string | null; statusDot?: "online" | "inactive" }) {
  return (
    <article className="relative flex h-full gap-3 rounded-2xl border border-border p-2.5 transition-[translate,border-color] duration-150 hover:border-pop-ink hover:shadow-[0_14px_30px_-18px_rgb(21_32_43/0.5)] has-active:bg-muted has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary motion-safe:pointer-fine:hover:-translate-y-0.5">
      <span className="relative self-start">
        <StoredPhoto key={photoFileId} fileId={photoFileId} className="size-14 rounded-full object-cover"
          fallback={<Avatar id={id} className="size-14" morph />} />
        {/* The status is written below, so the dot is only a quicker way to scan. */}
        {live && <span aria-hidden className="absolute -right-0.5 -bottom-0.5 size-4 rounded-full border-2 border-background bg-pop-mint ring-1 ring-pop-ink" />}
      </span>
      {/* The link keeps still when pressed, or its card-wide hit area would collapse onto the name; the card tints instead. */}
      <div className="min-w-0 flex-1 text-[13px] leading-[1.35] text-muted-foreground">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="min-w-0 truncate text-base font-semibold text-foreground">
            <Link href={href} transitionTypes={["nav-forward"]} className="outline-none after:absolute after:inset-0 after:rounded-2xl active:filter-none! active:[scale:none]!">
              {name}
            </Link>
          </h2>
          <span aria-hidden className="shrink-0 font-bold text-primary">View</span>
        </div>
        <p className="truncate font-bold">{kind}</p>
        {statusDot && (
          <p className="mt-0.5 flex items-center gap-1.5">
            <span aria-hidden className={`size-2 shrink-0 rounded-full ${statusDot === "online" ? "bg-pop-mint" : "bg-input"}`} />
            {status}
          </p>
        )}
        <p className="line-clamp-2">{detail}</p>
        <p className="mt-0.5 flex flex-wrap justify-between gap-x-3">
          <span className="font-bold text-foreground tabular-nums">{price}</span>
          {!statusDot && status && <span className={live ? "rounded-full bg-pop-mint px-2 font-bold text-pop-ink" : ""}>{status}</span>}
        </p>
      </div>
    </article>
  );
}
