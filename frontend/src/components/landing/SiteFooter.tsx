import Link from "next/link";
import { CrisisLink } from "@/components/shared/CrisisLink";
import { Wordmark } from "@/components/shared/Wordmark";

const GROUPS: [heading: string, links: [href: string, label: string][]][] = [
  ["Get started", [["/start", "Sign up"], ["/start?mode=signin", "Sign in"], ["/therapy/match", "Help me choose"]]],
  ["Talk", [["/friends", "Companions"], ["/people", "Professionals"], ["#cost", "What it costs"]]],
  ["Good to know", [["#safety", "How we keep it safe"], ["#questions", "Questions"]]],
];

const link = "inline-flex min-h-11 items-center text-[15px] text-white underline-offset-4 hover:underline";
const rule = "border-t border-dashed border-white/25";

/** The page's last word, laid out like app landing footers: the wordmark, three link groups across, dashed rules, the demo notice and a quiet help line, and a huge faded wordmark cropped at the bottom. */
export function SiteFooter() {
  return (
    <footer className="mt-auto overflow-hidden bg-pop-ink px-5 pt-14 text-white lg:px-10 lg:pt-20">
      <div className="mx-auto w-full max-w-6xl">
        <Link href="/" aria-label="Xoto home" className="inline-flex min-h-11 items-center text-4xl"><Wordmark /></Link>
        <div className="mt-12 grid gap-8 sm:grid-cols-3">
          {GROUPS.map(([heading, links]) => (
            <nav key={heading} aria-label={heading}>
              <h2 className="text-sm font-bold text-white/70">{heading}</h2>
              <ul className="mt-2">{links.map(([href, label]) => <li key={href}><Link href={href} className={link}>{label}</Link></li>)}</ul>
            </nav>
          ))}
        </div>
        <div className={`${rule} mt-12 pt-6 text-sm text-white/80`}>
          <p>© {new Date().getFullYear()} Xoto. Xoto is the property of Satyam Mishra. All rights reserved.</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-4">
            <span>Contact: Satyam Mishra</span>
            <a href="mailto:s24400323@gmail.com" className="inline-flex min-h-11 items-center text-white underline underline-offset-4">s24400323@gmail.com</a>
            <a href="tel:+918700942427" className="inline-flex min-h-11 items-center text-white underline underline-offset-4">8700942427</a>
          </p>
          <p className="mt-1">This is a proof of concept and an initial MVP: the people shown are made up and no real care is offered.</p>
        </div>
        <p className={`${rule} mt-6 pt-6 text-sm text-white/80`}>
          Need help right now? <CrisisLink className="inline-flex min-h-11 items-center font-medium text-white underline underline-offset-4" />
        </p>
        <div aria-hidden className="mt-6 h-[11vw] max-h-40 overflow-hidden select-none lg:max-h-52">
          <p className="display text-[22vw] leading-none font-extrabold tracking-[-0.04em] text-white/[0.07] lg:text-[17rem]">Xoto</p>
        </div>
      </div>
    </footer>
  );
}
