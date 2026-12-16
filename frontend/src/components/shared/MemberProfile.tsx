"use client";

import { useEffect, useId, useState } from "react";
import { FileUpload, StoredPhoto, useStorageStatus } from "@/components/shared/FileUpload";
import { cta, ghost, Loading, textLink } from "@/components/shared/ui";
import { initialOf } from "@/services/account";
import { backend, type UserProfile } from "@/services/backend";

export function useMemberProfile(uid?: string) {
  const [result, setResult] = useState<{ uid: string; profile?: UserProfile }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!uid) return;
    let active = true;
    backend.getUserProfile().then(
      (profile) => { if (active && profile.uid === uid) setResult({ uid, profile }); },
      () => { if (active) setResult({ uid }); },
    );
    return () => { active = false; };
  }, [uid, attempt]);
  const current = uid && result?.uid === uid ? result : undefined;
  return {
    profile: current?.profile,
    failed: !!current && !current.profile,
    retry: () => { setResult(undefined); setAttempt((value) => value + 1); },
    update: (profile: UserProfile) => setResult({ uid: profile.uid, profile }),
  };
}

export function MemberAvatar({ profile, name }: { profile?: { photo_file_id?: string | null; google_photo_url?: string | null }; name: string }) {
  const style = "size-14 shrink-0 rounded-full object-cover";
  const [failedPhoto, setFailedPhoto] = useState<string>();
  const photo = profile?.google_photo_url;
  const initials = <span aria-hidden className={`${style} flex items-center justify-center bg-pop-sun text-2xl font-bold text-pop-ink`}>{initialOf(name)}</span>;
  if (!profile?.photo_file_id && photo && photo !== failedPhoto) {
    // eslint-disable-next-line @next/next/no-img-element -- verified Google account photo
    return <img src={photo} alt="Profile photo" referrerPolicy="no-referrer" className={style} onError={() => setFailedPhoto(photo)} />;
  }
  return <StoredPhoto key={profile?.photo_file_id} fileId={profile?.photo_file_id} className={style} fallback={initials} />;
}

export function ProfileLoadError({ retry }: { retry: () => void }) {
  return <div role="alert" className="space-y-2">
    <p>We couldn’t load your profile.</p>
    <button type="button" className={textLink} onClick={retry}>Try again</button>
  </div>;
}

export function ProfileEditor({ profile, setup = false, onChanged, onSaved, onCancel }: {
  profile: UserProfile;
  setup?: boolean;
  onChanged: (profile: UserProfile) => void;
  onSaved: (profile: UserProfile) => void;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(profile.display_name ?? "");
  const [phone, setPhone] = useState(profile.phone ?? "");
  const [removeGooglePhoto, setRemoveGooglePhoto] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const photoStatus = useStorageStatus();
  const id = useId();
  const busy = uploading || saving;
  const input = "min-h-12 w-full rounded-xl border border-input bg-background px-3 text-base";

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const displayName = name.trim();
    const contactPhone = phone.trim();
    const phoneChanged = contactPhone !== (profile.phone ?? "");
    if (!displayName || displayName.length > 40) { setError("Enter a display name of up to 40 characters."); return; }
    if (phoneChanged && contactPhone && !/^\+[1-9][0-9]{6,14}$/.test(contactPhone)) {
      setError("Enter a phone number with its country code, such as +91 followed by the number.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const saved = await backend.saveUserProfile({
        display_name: displayName,
        ...(phoneChanged ? { phone: contactPhone || null } : {}),
        remove_google_photo: removeGooglePhoto,
      });
      if (saved.uid !== profile.uid) throw new Error("Your sign-in changed. Try again.");
      onSaved(saved);
    } catch (error) {
      setError(error instanceof Error ? error.message : "We couldn’t save your profile. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return <form className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5" onSubmit={save}>
    <fieldset className="min-w-0 space-y-4" disabled={saving}>
      <div className="space-y-1">
        <label className="block text-sm font-bold" htmlFor={`${id}-name`}>Display name</label>
        <input id={`${id}-name`} className={input} value={name} maxLength={40} required autoComplete="nickname" onChange={(event) => setName(event.target.value)} />
      </div>
      <div className="space-y-1">
        <label className="block text-sm font-bold" htmlFor={`${id}-phone`}>Phone number <span className="font-normal text-muted-foreground">(optional)</span></label>
        <input id={`${id}-phone`} className={input} type="tel" value={phone} maxLength={20} autoComplete="tel" onChange={(event) => setPhone(event.target.value)} />
      </div>
      {profile.google_photo_url && !profile.photo_file_id && (
        <div className="flex flex-wrap items-center gap-3">
          <MemberAvatar profile={removeGooglePhoto ? undefined : profile} name={name} />
          <button type="button" disabled={busy} className={textLink} onClick={() => setRemoveGooglePhoto(!removeGooglePhoto)}>
            {removeGooglePhoto ? "Keep Google photo" : "Remove Google photo"}
          </button>
        </div>
      )}
      {photoStatus === undefined ? <Loading label="Checking photo uploads" /> : photoStatus ? (
        <FileUpload label="Profile photo (optional)" purpose="client_profile" status={photoStatus}
          fileId={profile.photo_file_id} onBusy={setUploading}
          onChange={(id) => onChanged({ ...profile, photo_file_id: id, google_photo_url: id ? null : profile.google_photo_url })} />
      ) : <p className="text-sm text-muted-foreground">Photo uploads are currently unavailable.</p>}
    </fieldset>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex flex-col gap-2 sm:flex-row">
      <button type="submit" disabled={busy} className={`${cta} sm:w-auto`}>{saving ? "Saving…" : setup ? "Save and continue" : "Save profile"}</button>
      {onCancel && <button type="button" disabled={busy} onClick={onCancel} className={`${ghost} sm:w-auto`}>Done editing</button>}
    </div>
  </form>;
}
