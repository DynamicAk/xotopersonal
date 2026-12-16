import Link from "next/link";
import { card, textLink } from "@/components/shared/ui";

const STEPS = [
  ["Ask", "Pick someone and send a request."],
  ["They accept", "You can message only after they say yes."],
  ["Talk", "Chat, or ask for a voice or video call."],
] as const;

/** What happens after you pick someone, and the one thing to know about companions. Sits beside the people on a desktop. */
export function FriendsAside() {
  return (
    <section aria-labelledby="how" className={`${card} space-y-4 lg:p-6`}>
      <h2 id="how" className="text-lg font-semibold">How it works</h2>
      <ol className="space-y-3">
        {STEPS.map(([title, line], i) => (
          <li key={title} className="flex gap-3">
            <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-pop-sun text-sm font-bold text-pop-ink">{i + 1}</span>
            <p className="text-sm"><span className="font-bold">{title}.</span> {line}</p>
          </li>
        ))}
      </ol>
      <p className="border-t border-border pt-4 text-sm text-muted-foreground">Companions are friendly, non-clinical company. For therapy, ask a therapist.</p>
      <Link className={textLink} href="/friends/chats">Open your chats</Link>
    </section>
  );
}
