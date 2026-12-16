"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { ProfileEditor, ProfileLoadError, useMemberProfile } from "@/components/shared/MemberProfile";
import { useDoor } from "@/components/shared/RoleGate";
import { Loading, page } from "@/components/shared/ui";
import { homeFor } from "@/services/door";
import { finishProfileSetup, getUser } from "@/services/user";

export default function ProfileSetup() {
  const router = useRouter();
  const leaving = useRef(false);
  const door = useDoor();
  const user = door ? getUser() : null;
  const settingUp = door === "member" && user?.profileSetupRequired;
  const { profile, failed, retry, update } = useMemberProfile(settingUp ? user?.uid : undefined);

  useEffect(() => {
    if (!door || leaving.current) return;
    if (!user) router.replace("/start?mode=signin");
    else if (!settingUp && !profile) router.replace(homeFor(door, null));
  }, [door, profile, router, settingUp, user]);

  return <main className={`${page} max-w-lg`}>
    <h1 className="text-2xl font-semibold sm:text-3xl">Set up your profile</h1>
    <p className="text-sm text-muted-foreground">Choose the name people will see on Xoto.</p>
    {failed ? <ProfileLoadError retry={retry} /> : !profile ? <Loading /> : (
      <ProfileEditor key={profile.uid} profile={profile} setup onChanged={update} onSaved={(saved) => {
        leaving.current = true;
        finishProfileSetup(saved.uid);
        const next = new URLSearchParams(window.location.search).get("next");
        router.replace(next && /^\/account\/apply(?:\/(?:professional|companion))?$/.test(next) ? next : "/therapy/home");
      }} />
    )}
  </main>;
}
