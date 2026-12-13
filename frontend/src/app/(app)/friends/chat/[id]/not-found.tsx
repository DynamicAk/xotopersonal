import Link from "next/link";
import { cta } from "@/components/shared/ui";

export default function NoSuchChat() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col items-center justify-center gap-4 px-6 py-12 text-center">
      <h1 className="display text-3xl font-semibold">That chat isn’t here</h1>
      <p className="text-sm text-muted-foreground">The link may be old or mistyped. Nothing was charged.</p>
      <Link href="/friends" className={`${cta} text-center`}>Back to the deck</Link>
    </main>
  );
}
