import { useId, useState } from "react";
import { ChevronRight, MessageSquare, Phone, Video } from "lucide-react";
import "@/app/rise.css";
import { DurationPicker } from "@/components/companions/DurationPicker";
import { PersonLine, PersonPhoto } from "@/components/companions/PersonCard";
import { cta } from "@/components/shared/ui";
import type { ChatProfessional } from "@/services/chat";

export type Way = "chat" | "audio" | "video";

const WAYS = [
  { way: "chat", title: "Chat", icon: MessageSquare, line: "Write to them. They accept first, then you can message." },
  { way: "audio", title: "Voice call", icon: Phone, line: "Ask for a call. They pick up when they are free." },
  { way: "video", title: "Video call", icon: Video, line: "Ask for a video call. They pick up when they are free." },
] as const;

const row = "group flex w-full min-h-16 items-center gap-4 rounded-2xl border p-4 text-left transition-[box-shadow,border-color] duration-200 ease-out enabled:hover:shadow-md motion-reduce:transition-none";

/**
 * The step after picking someone: who they are, and the three ways to reach them, each with what happens next.
 * A way they do not offer stays in the list with the reason, never a missing button.
 * `busy` is the way being sent; the caller decides what each way does.
 */
export function PersonSheet({ person, busy, problem, disabled, onWay, as: Title = "h1" }: {
  person: ChatProfessional;
  as?: "h1" | "h2";
  busy: Way | "";
  problem?: string;
  disabled?: boolean;
  onWay: (way: Way, duration: number) => void;
}) {
  const [minutes, setMinutes] = useState<number | null>(15);
  const [open, setOpen] = useState<Way | null>(null); // the call row showing its length tiles
  const panel = useId();
  const Sub = Title === "h1" ? "h2" : "h3";
  const first = person.display_name.split(" ")[0];
  const offered: Record<Way, boolean> = { chat: true, audio: person.audio_call_enabled, video: person.video_call_enabled };
  return (
    <div className="swap mx-auto grid w-full max-w-4xl gap-6 px-4 py-6 md:grid-cols-[minmax(0,15rem)_1fr] md:items-start md:gap-10 md:px-8 md:py-10">
      <div className="flex items-center gap-4 md:flex-col md:items-stretch md:gap-4">
        <PersonPhoto person={person} className="size-20 rounded-2xl md:size-auto md:aspect-square md:w-full md:rounded-3xl md:text-8xl" />
        <div className="min-w-0">
          <Title className="text-2xl font-semibold wrap-anywhere md:text-3xl">{person.display_name}</Title>
          <PersonLine person={person} className="mt-1" />
        </div>
      </div>
      <section aria-labelledby="ways" className="space-y-3">
        <Sub id="ways" className="text-lg font-semibold md:text-xl">How would you like to talk to {first}?</Sub>
        <ul className="space-y-3">
          {WAYS.map(({ way, title, icon: Icon, line }) => {
            const on = offered[way];
            const primary = way === "chat";
            const sending = busy === way;
            const expanded = !primary && on && open === way;
            const name = title.toLowerCase();
            return (
              <li key={way}>
                {/* Chat is one tap. A call opens its row first, so the length is chosen on purpose, never defaulted. */}
                <button type="button" disabled={!on || disabled || !!busy} aria-expanded={!primary && on ? expanded : undefined} aria-controls={expanded ? `${panel}-${way}` : undefined}
                  onClick={() => (primary ? onWay(way, 0) : setOpen(expanded ? null : way))}
                  className={`${row} ${on ? (primary ? "border-pop-ink bg-pop-ink text-white" : `bg-card hover:border-pop-ink ${expanded ? "border-pop-ink" : "border-border"}`) : "border-border bg-muted text-muted-foreground"}`}>
                  <span aria-hidden className={`grid size-11 shrink-0 place-items-center rounded-full ${on ? (primary ? "bg-pop-sun text-pop-ink" : "bg-pop-sun/40 text-pop-ink") : "bg-background"}`}><Icon className="size-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">{sending ? "Sending…" : title}</span>
                    <span className={`block text-sm ${on && primary ? "text-white/85" : "text-muted-foreground"}`}>{on ? line : `${first} does not take ${name}s.`}</span>
                  </span>
                  {on && <ChevronRight aria-hidden className={`size-5 shrink-0 transition-transform duration-200 group-enabled:group-hover:translate-x-0.5 motion-reduce:transition-none ${expanded ? "rotate-90 group-enabled:group-hover:translate-x-0" : ""}`} />}
                </button>
                {expanded && (
                  <div id={`${panel}-${way}`} className="mt-2 space-y-4 rounded-2xl border border-border bg-card p-4 motion-safe:transition-[opacity,translate] motion-safe:duration-200 motion-safe:ease-[cubic-bezier(0.23,1,0.32,1)] starting:-translate-y-1 starting:opacity-0">
                    <DurationPicker value={minutes} onChange={setMinutes} disabled={disabled || !!busy} label={`How long should the ${name} run?`} />
                    <button type="button" className={cta} disabled={minutes === null || disabled || !!busy} onClick={() => minutes !== null && onWay(way, minutes)}>
                      {sending ? "Sending…" : minutes === null ? "Enter minutes to continue" : `Request ${name} · ${minutes} min`}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {problem && <p role="alert" className="text-sm font-bold text-destructive">{problem}</p>}
      </section>
    </div>
  );
}
