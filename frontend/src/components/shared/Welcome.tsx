"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Loading, page } from "@/components/shared/ui";
import { useMemberProfile } from "@/components/shared/MemberProfile";
import { useClient } from "@/hooks/useClient";
import { homeFor, whereTo } from "@/services/door";
import { chooseWant, restore } from "@/services/onboarding";
import { read } from "@/services/storage";
import { getUser } from "@/services/user";

const card = "block min-h-36 rounded-3xl p-5 text-pop-ink";

/** The first screen after a member signs in: two different services, one choice each. */
export function Welcome() {
  const router = useRouter();
  const client = useClient();
  const signedIn = client && !!getUser();
  // Only members choose here. Therapists and companions have their own home, so nobody is shown actions that are not theirs.
  const [member, setMember] = useState(false);
  const { profile } = useMemberProfile(member ? getUser()?.uid : undefined);
  useEffect(() => {
    if (!client) return;
    if (!signedIn) {
      router.replace("/start?mode=signin&next=%2Fwelcome");
      return;
    }
    let live = true;
    whereTo().then((door) => {
      if (!live) return;
      if (door === "member") setMember(true);
      else router.replace(homeFor(door, null));
    }, () => live && setMember(true));
    return () => { live = false; };
  }, [client, signedIn, router]);
  if (!member) return <Loading />;
  const saved = restore(read("onboarding", {}));
  const name = (profile?.display_name ?? saved.name).trim();
  const last = (want: "companion" | "professional") => saved.want === want && <span className="mt-2 inline-block rounded-full border border-pop-ink px-3 py-1 text-sm font-bold">Your last choice</span>;
  return (
    <div className={`${page} lg:max-w-3xl`}>
      <h1 className="text-3xl font-semibold">{name ? `Hi ${name}` : "Welcome back"}</h1>
      <p className="text-muted-foreground">What would you like today?</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <Link href="/friends" onClick={() => chooseWant("companion")} className={`${card} bg-pop-sun`}>
          <h2 className="text-xl font-bold">Find a companion</h2>
          <p className="mt-1">Friendly, non-clinical chat. Pick a mood and say hi. The first minute is free.</p>
          {last("companion")}
        </Link>
        <Link href="/people" onClick={() => chooseWant("professional")} className={`${card} bg-pop-sky`}>
          <h2 className="text-xl font-bold">Explore professional counselling</h2>
          <p className="mt-1">Voice and video sessions with registered professionals.</p>
          {last("professional")}
        </Link>
      </div>
    </div>
  );
}
