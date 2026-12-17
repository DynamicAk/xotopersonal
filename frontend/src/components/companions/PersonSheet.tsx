import { useState } from "react";
import { ChevronRight, MessageSquare, Phone, Video } from "lucide-react";
import "@/app/rise.css";
import { PersonLine, PersonPhoto } from "@/components/companions/PersonCard";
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
  const [duration, setDuration] = useState("15");
  const minutes = Number(duration);
  const validDuration = /^\d{1,3}$/.test(duration) && minutes >= 1 && minutes <= 180;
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
        {(offered.audio || offered.video) && (
          <label className="flex items-center gap-2 text-sm font-medium">
            Call duration (minutes)
            <input className="w-20 rounded-lg border border-input px-2 py-1" type="number"
              min={1} max={180} value={duration} disabled={disabled || !!busy}
              onChange={(event) => setDuration(event.target.value)} />
          </label>
        )}
        <ul className="space-y-3">
          {WAYS.map(({ way, title, icon: Icon, line }) => {
            const on = offered[way];
            const primary = way === "chat";
            const sending = busy === way;
            return (
              <li key={way}>
                <button type="button" disabled={!on || disabled || !!busy || (!primary && !validDuration)} onClick={() => onWay(way, minutes)}
                  className={`${row} ${on ? (primary ? "border-pop-ink bg-pop-ink text-white" : "border-border bg-card hover:border-pop-ink") : "border-border bg-muted text-muted-foreground"}`}>
                  <span aria-hidden className={`grid size-11 shrink-0 place-items-center rounded-full ${on ? (primary ? "bg-pop-sun text-pop-ink" : "bg-pop-sun/40 text-pop-ink") : "bg-background"}`}><Icon className="size-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">{sending ? "Sending…" : title}</span>
                    <span className={`block text-sm ${on && primary ? "text-white/85" : "text-muted-foreground"}`}>{on ? line : `${first} does not take ${title.toLowerCase()}s.`}</span>
                  </span>
                  {on && <ChevronRight aria-hidden className="size-5 shrink-0 transition-transform duration-200 group-enabled:group-hover:translate-x-0.5 motion-reduce:transition-none" />}
                </button>
              </li>
            );
          })}
        </ul>
        {problem && <p role="alert" className="text-sm font-bold text-destructive">{problem}</p>}
      </section>
    </div>
  );
}
