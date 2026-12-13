import type { Metadata } from "next";
import Link from "next/link";
import { ReturnToChat } from "@/components/companions/ReturnToChat";
import { cta } from "@/components/shared/ui";

export const metadata: Metadata = { title: "Urgent help · Xoto" };

export default function SupportPage() {
  return (
    <main data-still className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-6 py-12">
      <h1 className="display text-3xl font-semibold">If it can’t wait</h1>
      <p>Tele-MANAS is India’s government mental health helpline. You can call it and talk to someone.</p>
      <a href="tel:14416" className={`${cta} text-center`}>
        Call Tele-MANAS 14416
      </a>
      <p>If someone is in immediate danger, call the emergency number 112.</p>
      <ReturnToChat />
      <Link href="/" className="flex min-h-11 items-center justify-center underline underline-offset-4">Back to Xoto</Link>
    </main>
  );
}
