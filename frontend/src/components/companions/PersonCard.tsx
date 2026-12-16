import "@/app/rise.css";
import { StoredPhoto } from "@/components/shared/FileUpload";
import { chatPresenceLabel, type ChatProfessional } from "@/services/chat";
import { initials } from "@/services/initials";
import { cn } from "@/lib/utils";

/** The person's photo, or their initials on the Friends yellow when they have none. Decorative: the name is always beside it. */
export function PersonPhoto({ person, className }: { person: Pick<ChatProfessional, "photo_file_id" | "display_name">; className: string }) {
  return (
    <StoredPhoto key={person.photo_file_id} fileId={person.photo_file_id} className={cn("object-cover", className)}
      fallback={<span aria-hidden className={cn("display grid shrink-0 place-items-center bg-pop-sun/40 font-bold text-pop-ink", className)}>{initials(person.display_name)}</span>} />
  );
}

export const roleLabel = (person: Pick<ChatProfessional, "is_therapist">) => (person.is_therapist ? "Therapist" : "Companion, not a therapist");

/** Who they are and whether they are around; the same line on every card, sheet and list. */
export function PersonLine({ person, className }: { person: Pick<ChatProfessional, "is_therapist" | "presence_status">; className?: string }) {
  return (
    <p className={cn("flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground", className)}>
      <span>{roleLabel(person)}</span>
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className={`size-2 shrink-0 rounded-full ${person.presence_status === "online" ? "bg-pop-mint" : "bg-input"}`} />
        {chatPresenceLabel(person.presence_status)}
      </span>
    </p>
  );
}

/**
 * One person to ask. A row on a phone; on a desktop a card with the photo across the top.
 * The actions are the caller's, so the card never decides what a tap does.
 */
export function PersonCard({ person, children }: { person: ChatProfessional; children?: React.ReactNode }) {
  return (
    <article className="flex flex-wrap items-center gap-3 px-4 py-4 lg:flex-col lg:items-stretch lg:gap-0 lg:overflow-hidden lg:rounded-2xl lg:border lg:border-border lg:bg-card lg:p-0">
      <div className="size-12 shrink-0 overflow-hidden rounded-full lg:size-auto lg:aspect-[3/2] lg:w-full lg:rounded-none">
        <PersonPhoto person={person} className="size-full lg:text-6xl" />
      </div>
      <div className="min-w-0 flex-1 lg:flex-none lg:px-5 lg:pt-4">
        <h3 className="line-clamp-2 font-bold wrap-anywhere lg:text-xl">{person.display_name}</h3>
        <PersonLine person={person} className="lg:mt-1" />
      </div>
      {children && <div className="flex basis-full flex-wrap gap-2 sm:pl-15 lg:grid lg:auto-cols-fr lg:grid-flow-col lg:px-5 lg:pt-4 lg:pb-5 lg:pl-5">{children}</div>}
    </article>
  );
}
