"use client";

import { Mic, MicOff, PhoneOff, Video, VideoOff } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Avatar, cta, Empty, focusOnMount, ghost, Loading, page, textLink } from "@/components/shared/ui";
import { SessionVoiceCall } from "@/components/therapy/SessionVoiceCall";
import { useClient } from "@/hooks/useClient";
import { useNow } from "@/hooks/useNow";
import { initialOf } from "@/services/account";
import { applyCall, getBooking, putBooking, toCall, whyShut } from "@/services/pro";
import { callTimer, clock, getSession, saveSession, transition, type Session } from "@/services/sessions";

type Side = "member" | "pro";

// The same call, seen from either end: where the session is kept, and where each person goes afterwards.
const SIDES = {
  member: {
    get: getSession,
    save: saveSession,
    list: "/therapy/sessions",
    back: { href: "/therapy/sessions", label: "Back to your sessions" },
    shut: (): string | null => null,
    after: (id: string) => `/therapy/session/${id}/summary`,
    afterLabel: "See the summary",
  },
  pro: {
    get: (id: string) => { const b = getBooking(id); return b && toCall(b); },
    save: (s: Session) => { const b = getBooking(s.id); if (b) putBooking(applyCall(b, s)); return s; },
    list: "/therapy/pro/sessions",
    back: { href: "/therapy/pro", label: "Back to Today" },
    shut: (id: string): string | null => { const b = getBooking(id); return b ? whyShut(b, Date.now()) : null; },
    after: (id: string) => `/therapy/pro/sessions?view=history&open=${id}&ended=1`,
    afterLabel: "See it in your history",
  },
};

/** A round control with its word under it; the button's own label already names it for screen readers. */
const Captioned = ({ text, children }: { text: string; children: React.ReactNode }) => (
  <div className="flex flex-col items-center gap-1">
    {children}
    <span aria-hidden className="text-xs font-bold">{text}</span>
  </div>
);

export function CallScreen(props: { id: string; side?: Side }) {
  return useClient() ? <Call {...props} /> : <Loading />;
}

function Call({ id, side = "member" }: { id: string; side?: Side }) {
  const { get, save, list, back, shut, after, afterLabel } = SIDES[side];
  const router = useRouter();
  const [session, setSession] = useState<Session | undefined>(() => get(id));
  const [stream, setStream] = useState<MediaStream>();
  const [joined, setJoined] = useState(false);
  const [denied, setDenied] = useState(false);
  const [checking, setChecking] = useState(false);
  const [voiceOnly, setVoiceOnly] = useState(false);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [ending, setEnding] = useState(false);
  const stayed = useRef(false);
  const [closed] = useState(() => shut(id));
  const video = useRef<HTMLVideoElement>(null);
  const wantsVideo = session?.mode === "video" && !voiceOnly;
  const live = session?.state === "live" && joined;
  const now = useNow(session?.state === "live");
  const timer = session?.startedAt ? callTimer(session.startedAt, session.blockMinutes, now) : undefined;
  const over = !!timer?.over && session?.state === "live";

  useEffect(() => {
    if (video.current) video.current.srcObject = stream ?? null;
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, [stream]);

  // The block limit ends the call.
  useEffect(() => {
    if (!over) return;
    const current = get(id);
    if (current?.state === "live") save(transition(current, "ended"));
    router.replace(after(id));
  }, [over, id, router, get, save, after]);

  if (closed || !session || !["paid", "live", "ended"].includes(session.state)) {
    return (
      <div className={page}>
        <Empty as="h1" title={closed ?? "There’s no paid session here"}>
          <Link className={textLink} href={list}>Go to your sessions</Link>
        </Empty>
      </div>
    );
  }
  if (session.state === "ended") {
    return (
      <div className={page}>
        <Empty as="h1" title="This session has ended">
          <Link className={cta} href={after(id)}>{afterLabel}</Link>
        </Empty>
      </div>
    );
  }
  if (session.mode === "voice") {
    return (
      <SessionVoiceCall
        sessionId={id}
        participantName={session.proName}
        onLeave={() => router.replace(list)}
      />
    );
  }

  async function checkDevices(withVideo: boolean) {
    setChecking(true);
    setDenied(false);
    try {
      setStream(await navigator.mediaDevices.getUserMedia({ audio: true, video: withVideo }));
    } catch {
      setDenied(true);
    } finally {
      setChecking(false);
    }
  }

  function join() {
    let s = session!;
    if (s.state === "paid") {
      s = transition(s, "live");
      // ?rehearse=1 starts with just over five minutes left, to show the warning and auto-end.
      if (new URLSearchParams(window.location.search).has("rehearse")) s = { ...s, startedAt: Date.now() - (s.blockMinutes * 60 - 310) * 1000 };
      setSession(save(s));
    }
    setJoined(true);
  }

  function end() {
    save(transition(session!, "ended"));
    setStream(undefined);
    router.replace(after(id));
  }

  function toggle(kind: "audio" | "video", off: boolean) {
    stream?.getTracks().filter((t) => t.kind === kind).forEach((t) => (t.enabled = !off));
    if (kind === "audio") setMuted(off);
    else setCameraOff(off);
  }

  if (!live) {
    return (
      <div className={page}>
        <Link className={textLink} href={back.href}>{back.label}</Link>
        <h1 className="text-2xl font-semibold">Waiting room</h1>
        <p className="font-bold [overflow-wrap:anywhere]">With {session.proName}: {session.mode}, {session.blockMinutes} minutes.</p>
        <p>{session.mode === "video" ? "Check your camera and microphone before you join." : "Check your microphone before you join."}</p>
        {wantsVideo && stream && <video ref={video} autoPlay muted playsInline aria-label="Your camera preview" className="mx-auto aspect-square w-48 rounded-full border-4 border-pop-tangerine bg-muted object-cover" />}
        {denied ? (
          <div role="alert" className="space-y-3 rounded-2xl border border-destructive p-4">
            <h2 className="text-lg font-semibold">We can’t reach your {wantsVideo ? "camera or microphone" : "microphone"}</h2>
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              <li>Open the site settings from the icon beside the address.</li>
              <li>Allow the {wantsVideo ? "camera and microphone" : "microphone"}.</li>
              <li>Close other apps that are using them, then try again.</li>
            </ol>
            <button type="button" autoFocus className={cta} onClick={() => checkDevices(wantsVideo)}>Try again</button>
            {wantsVideo && <button type="button" className={ghost} onClick={() => { setVoiceOnly(true); checkDevices(false); }}>Join with voice only</button>}
          </div>
        ) : stream ? (
          <>
            <p role="status" className="font-bold text-primary">Ready.</p>
            <button type="button" autoFocus className={cta} onClick={join}>{session.state === "live" ? "Rejoin session" : "Join session"}</button>
          </>
        ) : (
          <button type="button" className={cta} disabled={checking} onClick={() => checkDevices(wantsVideo)}>{checking ? "Waiting for permission…" : "Check my devices"}</button>
        )}
      </div>
    );
  }

  const control = "flex size-16 items-center justify-center rounded-full border border-input aria-pressed:bg-foreground aria-pressed:text-background";

  return (
    <div className={`${page} flex flex-col [@media(max-height:500px)]:space-y-2 [@media(max-height:500px)]:py-2`}>
      <p className="text-center text-4xl font-bold tabular-nums [@media(max-height:500px)]:text-2xl">{clock(timer!.left)}<span className="sr-only"> left</span></p>
      {timer!.warn && <p role="alert" className="rounded-xl bg-muted px-4 py-3 text-center font-bold">Five minutes or less left. The call ends on its own at zero.</p>}
      <div className="flex min-h-[min(18rem,40dvh)] flex-1 flex-col items-center justify-center gap-3 rounded-3xl bg-muted p-4 text-center [@media(max-height:500px)]:min-h-0 [@media(max-height:500px)]:gap-1 [@media(max-height:500px)]:p-2">
        {side === "member" ? <Avatar id={session.proId} className="size-24 [@media(max-height:500px)]:hidden" /> : <span aria-hidden className="display flex size-24 items-center justify-center rounded-3xl bg-pop-sky text-4xl font-extrabold text-pop-ink [@media(max-height:500px)]:hidden">{initialOf(session.proName.replace(/^Dr\.\s*/, ""))}</span>}
        <h1 ref={focusOnMount} tabIndex={-1} className="text-xl font-semibold [overflow-wrap:anywhere]">{session.proName}</h1>
        <p className="text-sm text-muted-foreground">This is a proof of concept and an initial MVP: the other side isn’t connected yet.</p>
        {wantsVideo && <video ref={(el) => { if (el) el.srcObject = stream!; }} autoPlay muted playsInline aria-label="Your camera" className="aspect-square w-28 self-end rounded-full border-4 border-pop-tangerine bg-background object-cover [@media(max-height:500px)]:w-16" />}
      </div>
      {ending ? (
        // One tap must not end a paid session: ask, with the time that would be given up.
        <div className="space-y-2 rounded-2xl bg-muted p-4 text-center" onKeyDown={(e) => { if (e.key === "Escape") { stayed.current = true; setEnding(false); } }}>
          <p className="font-bold">End the session now? {clock(timer!.left)} is left.</p>
          <button type="button" className="flex min-h-13 w-full items-center justify-center rounded-full bg-destructive px-6 font-bold text-white" onClick={end}>End session now</button>
          <button type="button" autoFocus className={ghost} onClick={() => { stayed.current = true; setEnding(false); }}>Stay in the session</button>
        </div>
      ) : (
        <div className="flex justify-center gap-4 pb-[env(safe-area-inset-bottom)]">
          <Captioned text={muted ? "Muted" : "Mute"}>
            <button type="button" aria-pressed={muted} aria-label="Mute microphone" className={control} onClick={() => toggle("audio", !muted)}>{muted ? <MicOff aria-hidden /> : <Mic aria-hidden />}</button>
          </Captioned>
          {wantsVideo && (
            <Captioned text={cameraOff ? "Camera off" : "Camera"}>
              <button type="button" aria-pressed={cameraOff} aria-label="Turn camera off" className={control} onClick={() => toggle("video", !cameraOff)}>{cameraOff ? <VideoOff aria-hidden /> : <Video aria-hidden />}</button>
            </Captioned>
          )}
          <Captioned text="End">
            <button type="button" ref={(el) => { if (el && stayed.current) { stayed.current = false; el.focus(); } }} aria-label="End session" className="flex size-16 items-center justify-center rounded-full bg-destructive text-white" onClick={() => setEnding(true)}><PhoneOff aria-hidden /></button>
          </Captioned>
        </div>
      )}
    </div>
  );
}
