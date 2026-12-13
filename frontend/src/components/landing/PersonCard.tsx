import Image from "next/image";
import Link from "next/link";
import type { Face } from "@/components/landing/people";
import { PHOTOS } from "@/content/photos";

export function PersonCard({ person }: { person: Face }) {
  return (
    <Link href={person.href} className="group flex h-full flex-col overflow-hidden rounded-3xl border border-border bg-card text-card-foreground">
      <span className="relative block aspect-[4/5] overflow-hidden bg-muted">
        <Image src={PHOTOS[person.id]} alt="" fill unoptimized sizes="(min-width: 1024px) 18rem, 50vw" className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03] motion-reduce:transition-none" />
      </span>
      <span className="flex flex-1 flex-col gap-1 p-3 text-[13px] leading-snug lg:p-4">
        <span className="text-base font-bold">{person.name}</span>
        <span className="font-bold text-muted-foreground">{person.label}</span>
        <span className="text-muted-foreground">{person.detail}</span>
        <span className="mt-auto pt-1 font-bold text-primary">{person.price}</span>
      </span>
    </Link>
  );
}
