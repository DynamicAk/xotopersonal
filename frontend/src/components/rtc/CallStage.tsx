"use client";

import { Eye, EyeOff, Mic, MicOff, PhoneOff, SwitchCamera, Video, VideoOff } from "lucide-react";
import { animate, m, useMotionValue, type PanInfo } from "motion/react";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { CrisisLink } from "@/components/shared/CrisisLink";
import { turn } from "@/lib/eyes";
import { callTime, cornerFor, follow, loudness, TALKING } from "@/services/call-view";
import "./call.css";

type Who = "them" | "me";
type Levels = Record<Who, () => number>;

const stillness = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

interface Controls {
  muted: boolean;
  onMute: () => void;
  onEnd: () => void;
  camera?: { on: boolean; available: boolean; onToggle: () => void; onFlip?: () => void };
}

interface CallStageProps {
  /** The other person. */
  name: string;
  video?: boolean;
  /** What is happening. Announced when it changes; hidden behind the call time while live. */
  line: string;
  /** Both people are in the call. */
  live?: boolean;
  themHere?: boolean;
  themMuted?: boolean;
  /** Raw 0 to 1 microphone levels, read every frame. */
  levels?: Levels;
  controls?: Controls;
  remoteRef?: RefObject<HTMLDivElement | null>;
  localRef?: RefObject<HTMLDivElement | null>;
  themVideo?: boolean;
  /** Whether my camera is sending. */
  meVideo?: boolean;
  /** A joined video call: my picture lives in a corner instead of on the stage. */
  selfView?: boolean;
  children?: ReactNode;
}

function Eyeball({ who, away }: { who: Who; away?: boolean }) {
  return (
    <span className="call-eye" data-eye={who} data-who={who} data-away={away || undefined} aria-hidden>
      <span className="call-ring" />
      <span className="call-disc" />
      <span className="call-pupil" />
    </span>
  );
}

/** Swells each disc with its voice and turns the pupils to whoever is talking, straight on the DOM so React never re-renders for it. */
function useVoices(root: RefObject<HTMLElement | null>, levels: Levels | undefined, muted: boolean, themHere: boolean) {
  const latest = useRef({ levels, muted, themHere });
  useEffect(() => {
    latest.current = { levels, muted, themHere };
  });

  useEffect(() => {
    const still = stillness();
    const level = { them: 0, me: 0 };
    const heard = { them: -Infinity, me: -Infinity };
    let looking = "";
    let frame = 0;
    function tick(now: number) {
      const section = root.current;
      if (!section) return;
      const { levels, muted, themHere } = latest.current;
      for (const who of ["them", "me"] as const) {
        // A muted microphone still captures, so it must not look as if it is getting through.
        const raw = who === "me" && muted ? 0 : (levels?.[who]() ?? 0);
        level[who] = follow(level[who], loudness(raw));
        if (level[who] > TALKING) heard[who] = now;
        const talking = now - heard[who] < 450;
        for (const label of section.querySelectorAll(`[data-talk="${who}"]`)) {
          const text = talking ? "Talking" : "";
          if (label.textContent !== text) label.textContent = text;
        }
        if (still) continue;
        for (const eye of section.querySelectorAll(`[data-eye="${who}"]`)) {
          const [ring, disc] = eye.children as unknown as HTMLElement[];
          ring.style.opacity = level[who] > 0.03 ? "1" : "0";
          ring.style.transform = `scale(${1 + level[who] * 0.2})`;
          disc.style.transform = `scale(${1 + level[who] * 0.07})`;
        }
      }

      const speaker: Who | "" =
        now - heard.them < 450 ? "them" : now - heard.me < 450 ? "me" : themHere ? "" : "them";
      const eyes = [...section.querySelectorAll<HTMLElement>("[data-eye]")];
      const key = `${speaker}:${eyes.length}:${section.clientWidth}`;
      if (key !== looking) {
        looking = key;
        const target = eyes.find((eye) => eye.dataset.eye === speaker)?.getBoundingClientRect();
        for (const eye of eyes) {
          const pupil = eye.lastElementChild as HTMLElement;
          const own = eye.getBoundingClientRect();
          const from = Number(pupil.dataset.angle ?? 45);
          const angle =
            target && eye.dataset.eye !== speaker
              ? turn(from, target.x + target.width / 2 - own.x - own.width / 2, target.y + target.height / 2 - own.y - own.height / 2)
              : turn(from, 1, 1);
          pupil.dataset.angle = String(angle);
          pupil.style.setProperty("--a", `${angle.toFixed(1)}deg`);
        }
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [root]);

  // One blink from both when the other person arrives.
  useEffect(() => {
    if (!themHere || stillness()) return;
    root.current?.querySelectorAll(".call-eye").forEach((eye) => eye.animate({ scale: ["1 1", "1 0.1", "1 1"] }, { duration: 260, delay: 480 }));
  }, [root, themHere]);
}

function useCallMinutes(live: boolean) {
  const [minutes, setMinutes] = useState(0);
  useEffect(() => {
    if (!live) return;
    const start = Date.now();
    const timer = setInterval(() => setMinutes(Math.floor((Date.now() - start) / 60_000)), 5000);
    return () => {
      clearInterval(timer);
      setMinutes(0);
    };
  }, [live]);
  return minutes;
}

const spring = { type: "spring", duration: 0.45, bounce: 0.18 } as const;
const CORNERS = [
  { left: false, top: false },
  { left: true, top: false },
  { left: true, top: true },
  { left: false, top: true },
];

/** My own picture, resting in a corner of the stage. Drag it, or tap to send it to the next one. */
function SelfView({ stage, on, camera, localRef, onSide }: {
  stage: RefObject<HTMLDivElement | null>;
  on: boolean;
  camera: boolean;
  localRef?: RefObject<HTMLDivElement | null>;
  onSide: (left: boolean) => void;
}) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const pip = useRef<HTMLDivElement>(null);
  const corner = useRef(0);
  const dragged = useRef(false);

  function park(to: { left: boolean; top: boolean }) {
    const box = pip.current;
    const room = stage.current;
    if (!box || !room) return;
    corner.current = CORNERS.findIndex((c) => c.left === to.left && c.top === to.top);
    onSide(to.left);
    // It rests bottom-right with a 12px margin; the other corners are that far across or up.
    animate(x, to.left ? box.offsetWidth + 24 - room.clientWidth : 0, spring);
    animate(y, to.top ? box.offsetHeight + 24 - room.clientHeight : 0, spring);
  }

  useEffect(() => {
    function reset() {
      corner.current = 0;
      onSide(false);
      x.set(0);
      y.set(0);
    }
    window.addEventListener("resize", reset);
    return () => window.removeEventListener("resize", reset);
  }, [onSide, x, y]);

  function release(_: unknown, info: PanInfo) {
    const box = pip.current?.getBoundingClientRect();
    const room = stage.current?.getBoundingClientRect();
    if (!box || !room) return;
    park(cornerFor({ x: box.x + box.width / 2 - room.x, y: box.y + box.height / 2 - room.y }, info.velocity, room));
  }

  const next = () => park(CORNERS[(corner.current + 1) % CORNERS.length]);

  return (
    <m.div
      ref={pip}
      className="call-pip"
      data-on={on || undefined}
      role="button"
      tabIndex={on ? 0 : -1}
      aria-label="Your video. Move it to another corner."
      style={{ x, y }}
      drag
      dragConstraints={stage}
      dragElastic={0.12}
      dragMomentum={false}
      whileDrag={{ scale: 1.04 }}
      onPointerDown={() => (dragged.current = false)}
      onDragStart={() => (dragged.current = true)}
      onDragEnd={release}
      onClick={() => !dragged.current && next()}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        next();
      }}
    >
      <div ref={localRef} />
      {!camera && <Eyeball who="me" />}
    </m.div>
  );
}

function Control({ label, active, end, disabled, onClick, children }: {
  label: ReactNode;
  active?: boolean;
  end?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className="call-control" data-active={active || undefined} data-end={end || undefined} disabled={disabled} onClick={onClick}>
      <span aria-hidden>{children}</span>
      <span>{label}</span>
    </button>
  );
}

export function CallStage({
  name, video, line, live = false, themHere = false, themMuted, levels, controls,
  remoteRef, localRef, themVideo, meVideo, selfView, children,
}: CallStageProps) {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [hideMe, setHideMe] = useState(false);
  const [pipLeft, setPipLeft] = useState(false);
  const minutes = useCallMinutes(live);
  useVoices(section, levels, controls?.muted ?? false, themHere);

  return (
    <section ref={section} data-call className="call" aria-label={`${video ? "Video" : "Voice"} call`}>
      <header className="call-head">
        <div>
          <h1>
            <span className="sr-only">{video ? "Video" : "Voice"} call with </span>
            {name}
          </h1>
          <p className="call-line">
            <span role="status" className={live ? "sr-only" : undefined}>{line}</span>
            {live && callTime(minutes)}
          </p>
        </div>
        <CrisisLink className="inline-flex min-h-11 shrink-0 items-center text-sm font-bold underline underline-offset-4" />
      </header>

      <div ref={stage} className="call-stage" data-them-video={themVideo || undefined} data-pip-left={pipLeft || undefined}>
        {video && <div ref={remoteRef} className="call-remote" />}
        {!themVideo && (
          <m.div className="call-faces" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={spring}>
            <div className="call-face" data-who="them">
              <m.div
                key={themHere ? "here" : "away"}
                initial={themHere ? { opacity: 0.4, scale: 0.86 } : false}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ type: "spring", duration: 0.6, bounce: 0.3 }}
              >
                <Eyeball who="them" away={!themHere} />
              </m.div>
              <span className="block max-w-[16rem] truncate">{name}</span>
              <span className="call-note">{themMuted ? "Muted" : <span data-talk="them" />}</span>
            </div>
            {!selfView && (
              <div className="call-face" data-who="me">
                <Eyeball who="me" />
                <span>You</span>
                <span className="call-note">{controls?.muted ? "Muted" : <span data-talk="me" />}</span>
              </div>
            )}
          </m.div>
        )}
        {themVideo && (
          <div className="call-chip">
            <Eyeball who="them" />
            <span className="truncate">{name}</span>
            {themMuted && <span className="font-medium text-muted-foreground">Muted</span>}
          </div>
        )}
        {video && <SelfView stage={stage} on={!!selfView && !hideMe} camera={!!meVideo} localRef={localRef} onSide={setPipLeft} />}
      </div>

      <div className="call-foot">
        {children}
        {controls && (
          <div className="call-dock">
            <Control label={controls.muted ? "Unmute" : "Mute"} active={controls.muted} onClick={controls.onMute}>
              {controls.muted ? <MicOff /> : <Mic />}
            </Control>
            {controls.camera && (
              <>
                <Control
                  label={controls.camera.on ? "Stop video" : "Start video"}
                  active={!controls.camera.on}
                  disabled={!controls.camera.available}
                  onClick={controls.camera.onToggle}
                >
                  {controls.camera.on ? <Video /> : <VideoOff />}
                </Control>
                <Control label={hideMe ? "Show me" : "Hide me"} active={hideMe} onClick={() => setHideMe(!hideMe)}>
                  {hideMe ? <EyeOff /> : <Eye />}
                </Control>
                {controls.camera.onFlip && (
                  <Control label="Flip" disabled={!controls.camera.on} onClick={controls.camera.onFlip}>
                    <SwitchCamera />
                  </Control>
                )}
              </>
            )}
            <Control end label={<>End<span className="sr-only"> call</span></>} onClick={controls.onEnd}>
              <PhoneOff />
            </Control>
          </div>
        )}
      </div>
    </section>
  );
}
