"use client";

import { Drawer } from "@base-ui/react/drawer";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { fonts } from "@/app/fonts";
import { CrisisLink } from "@/components/shared/CrisisLink";
import { ReportButton } from "@/components/shared/ReportButton";
import { cta } from "@/components/shared/ui";
import { useClient } from "@/hooks/useClient";
import { getUser } from "@/services/user";
import { armStart, balance as readBalance, blockedIds, confirmAdult, getCompanion, isAdult, MIN_START_MINUTES, savedChat, startProblem, topUp, workedCost, type Companion, portrait } from "@/services/companions";
import { AdultCheck } from "./AdultCheck";
import { TopUpChips } from "./TopUp";

/** Price, balance and the conduct line before anything is spent. Only "Start chat" begins the paid flow. */
export function SayHiSheet({ c: open, onClose }: { c: Companion | null; onClose: () => void }) {
  // Keep the last person on screen while the sheet slides away.
  const [c, setLast] = useState(open);
  const [topic, setTopic] = useState<number | null>(null);
  if (open && open !== c) {
    setLast(open);
    setTopic(null);
  }
  const client = useClient();
  const [, setToppedUp] = useState(0); // re-reads the wallet after a top-up
  const [ticked, setTicked] = useState(false);
  const adult = client && isAdult();
  // Chatting needs an account. Back at the deck after signing in, Say hi starts the normal flow.
  const needsSignIn = client && !getUser();
  const balance = client ? readBalance() : 0;
  const kept = client ? savedChat() : null;
  const mine = !!c && kept?.id === c.id; // their chat is still open in this tab
  const other = kept && !mine ? getCompanion(kept.id) : undefined;
  const problem = c && !mine ? startProblem(c, balance, client ? blockedIds() : []) : null;
  const label = c && `Start chat · ₹${c.ratePerMin}/min, first minute free`;

  return (
    <Drawer.Root open={!!open} onOpenChange={(open) => !open && onClose()} swipeDirection="down">
      <Drawer.Portal>
        <Drawer.Backdrop className="hi-backdrop z-40" />
        <Drawer.Viewport className="fixed inset-0 z-50 flex items-end justify-center lg:items-center">
          {/* data-world gives the tokens; its padding-inline (safe areas) is unlayered and beats utilities, so side padding sits on Content. */}
          <Drawer.Popup data-world="therapy" data-mood={c?.mood} className={`${fonts} hi-popup w-full max-w-md overflow-hidden rounded-t-[28px] bg-white shadow-2xl lg:rounded-[28px]`}>
            {c && (
              <Drawer.Content className="max-h-[calc(92dvh-0.75rem)] space-y-4 overflow-y-auto overscroll-contain px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                <div data-room className="-mx-5 space-y-3 bg-[var(--mood-bg)] px-5 pt-3 pb-4 lg:pt-5">
                <div aria-hidden className="mx-auto h-1.5 w-10 rounded-full bg-pop-ink/40 lg:hidden" />
                <div className="flex items-center gap-3">
                  <span className="relative size-14 shrink-0 overflow-hidden rounded-full bg-[var(--mood-soft)] ring-4 ring-white">
                    <Image src={portrait(c.id)} alt="" fill sizes="56px" />
                  </span>
                  <div>
                    <Drawer.Title className="display text-2xl font-semibold">Say hi to {c.name}</Drawer.Title>
                    <p className="text-sm">Companion · not a therapist</p>
                  </div>
                </div>
                </div>
                <Drawer.Description className="text-sm text-muted-foreground">
                  Text chat. You ask, and {c.name} has up to a minute to accept. The meter starts only if they do.
                </Drawer.Description>

                <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-[var(--mood-soft)] p-4 text-sm">
                  <div>
                    <dt>Price</dt>
                    <dd className="text-lg font-bold tabular-nums">₹{c.ratePerMin}/min</dd>
                  </div>
                  <div>
                    <dt>First minute</dt>
                    <dd className="text-lg font-bold">Free</dd>
                  </div>
                  <div>
                    <dt>A 10-minute chat</dt>
                    <dd className="font-bold tabular-nums">₹{workedCost(10, c.ratePerMin)}</dd>
                  </div>
                  <div>
                    <dt>Your wallet</dt>
                    <dd className="font-bold tabular-nums">{client ? `₹${balance}` : "…"}</dd>
                  </div>
                </dl>

                {problem === "short" && (
                  <div className="space-y-2">
                    <p className="text-sm font-bold">
                      Add at least ₹{c.ratePerMin * MIN_START_MINUTES - balance} to start ({MIN_START_MINUTES} paid minutes).
                    </p>
                    <TopUpChips onAdd={(amount) => setToppedUp(topUp(amount))} />
                  </div>
                )}

                {!problem && !mine && (
                  <div role="group" aria-label="Open with a topic (optional)" className="space-y-1">
                    <p aria-hidden className="text-sm font-bold">Open with a topic (optional)</p>
                    <div className="flex flex-wrap gap-2">
                      {c.topics.map((t, i) => (
                        <button key={t} type="button" aria-pressed={topic === i} onClick={() => setTopic(topic === i ? null : i)} className="min-h-11 rounded-full border border-input px-4 text-sm font-bold aria-pressed:border-[var(--mood-ink)] aria-pressed:bg-[var(--mood-ink)] aria-pressed:text-white">
                          {t}
                        </button>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">It only fills your message box. Nothing is sent until you press Send.</p>
                  </div>
                )}

                {other && <p className="text-sm font-bold">Starting this ends your paused chat with {other.name}. Nothing more is charged for it.</p>}

                {!problem && !mine && !adult && !needsSignIn && <AdultCheck checked={ticked} onChange={setTicked} />}

                {needsSignIn ? (
                  <Link replace href={`/start?mode=signin&next=${encodeURIComponent(`/friends?mood=${c.mood}`)}`} className={`${cta} text-center`}>Sign in to say hi</Link>
                ) : mine ? (
                  <Link replace href={`/friends/chat/${c.id}`} className={`${cta} text-center`}>Return to your paused chat</Link>
                ) : problem ? (
                  <button type="button" disabled className={cta}>
                    {problem === "short" ? label : `${c.name} is ${problem}`}
                  </button>
                ) : !adult && !ticked ? (
                  <button type="button" disabled className={cta}>{label}</button>
                ) : (
                  <Link replace href={`/friends/chat/${c.id}${topic === null ? "" : `?topic=${topic}`}`} onClick={() => { confirmAdult(); armStart(c.id); }} className={`${cta} text-center`}>
                    {label}
                  </Link>
                )}
                <p className="text-xs text-muted-foreground">
                  Friendly, non-sexual chat only. Companions are not therapists. You can end, report or block at any time.
                </p>
                <div className="flex flex-wrap items-center justify-between gap-x-4">
                  <ReportButton key={c.id} subject={c.name} />
                  <CrisisLink replace className="flex min-h-11 items-center px-2 text-sm text-muted-foreground underline underline-offset-4" />
                  <Drawer.Close className="flex min-h-11 items-center px-2 text-sm font-bold underline underline-offset-4">Not now</Drawer.Close>
                </div>
              </Drawer.Content>
            )}
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
