"use client";

import { LoaderCircle, WifiOff } from "lucide-react";
import { useRef, useState } from "react";
import { Loading } from "@/components/shared/ui";
import { Button } from "@/components/ui/button";
import { useOnline } from "@/hooks/useOnline";
import { authMessage, emailLogin, googleLogin, registerEmail, resetPassword, verifyEmailAndLeave } from "@/services/auth";
import { demoAuth, firebaseAuth } from "@/services/firebase";
import { write } from "@/services/storage";
import { completeFirebaseLogin, PRO_PHONE, signIn } from "@/services/user";
import { signOut, type User } from "firebase/auth";

type Props = { onDone: () => void; optionalSignInConfirmation?: boolean };
const field = "h-13 w-full rounded-xl border border-input bg-background px-4 text-base font-semibold placeholder:font-medium placeholder:text-muted-foreground";
const primary = "h-13 w-full rounded-full text-base font-bold hover:bg-primary/90";
const quiet = "min-h-11 text-sm font-bold text-primary underline underline-offset-4";

export function LoginForm(props: Props) {
  return demoAuth ? <DemoLogin {...props} /> : <EmailLogin {...props} />;
}

function DemoLogin({ onDone }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function choose(account: "member" | "companion" | "professional") {
    setBusy(true);
    setError("");
    try {
      if (account === "professional") {
        signIn(PRO_PHONE);
      } else {
        const fixture = account === "member"
          ? { phone: "9000000002", id: "demo-member", role: "client" as const, companion_id: null }
          : { phone: "9000000003", id: "c1", role: "companion" as const, companion_id: "c1" };
        signIn(fixture.phone, fixture);
      }
      write("adult", true);
      onDone();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not open the local demo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Choose a test account for the local demo.</p>
      <Button className={primary} disabled={busy} onClick={() => void choose("member")}>Demo member</Button>
      <Button className={primary} disabled={busy} onClick={() => void choose("companion")}>Demo companion</Button>
      <Button className={primary} disabled={busy} onClick={() => void choose("professional")}>Demo professional</Button>
      {error && <p role="alert" className="text-sm font-bold text-destructive">{error}</p>}
    </div>
  );
}

function EmailLogin({ onDone, optionalSignInConfirmation = false }: Props) {
  const online = useOnline();
  const running = useRef(false);
  const [mode, setMode] = useState<"signin" | "register" | "reset">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [needsVerification, setNeedsVerification] = useState(false);
  const confirmationOptional = mode === "signin" && optionalSignInConfirmation;

  function changeMode(next: typeof mode) {
    setMode(next); setPassword(""); setError(""); setNotice(""); setNeedsVerification(false);
  }
  async function run(action: () => Promise<void>) {
    if (running.current || !online) return;
    running.current = true; setBusy(true); setError(""); setNotice("");
    try { await action(); } catch (e) { setError(authMessage(e)); }
    finally { running.current = false; setBusy(false); }
  }
  async function finish(user: User) {
    if (!user.emailVerified) {
      setNeedsVerification(true);
      await signOut(firebaseAuth());
      setNotice("Verify your email using the link in your inbox, then sign in again. You can resend the link below.");
      return;
    }
    if (agreed) write("adult", true);
    setChecking(true); // completeFirebaseLogin retries a dropped request itself; show a loading screen meanwhile
    try { await completeFirebaseLogin(user); } finally { setChecking(false); }
    onDone();
  }
  function submit() {
    if (mode !== "reset" && !confirmationOptional && !agreed) { setError("Tick the box to continue."); return; }
    if (!email.trim()) { setError("Enter your email address."); return; }
    void run(async () => {
      if (mode === "reset") {
        try { await resetPassword(email); }
        catch (e) { if (!(typeof e === "object" && e !== null && "code" in e && e.code === "auth/user-not-found")) throw e; }
        changeMode("signin"); setNotice("If an account exists, a password reset link will be sent.");
      } else if (mode === "register") {
        if (password.length < 8) throw new Error("Use at least 8 characters for your password.");
        const user = await registerEmail(email, password);
        try { await verifyEmailAndLeave(user); }
        finally { changeMode("signin"); setNeedsVerification(true); }
        setNotice("Account created. Check your inbox for the verification link, then sign in.");
      } else { await finish(await emailLogin(email, password)); }
    });
  }
  if (checking) return <Loading label="Checking your account" />;
  return (
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <p className="text-[15px] text-muted-foreground">{mode === "reset" ? "Enter your email to reset your password." : mode === "register" ? "Create your Xoto account." : "Welcome to Xoto. Sign in to continue."}</p>
      {mode !== "reset" && <>
        <Button type="button" variant="outline" className={primary} disabled={busy || !online} onClick={() => {
          if (!confirmationOptional && !agreed) { setError("Tick the box to continue."); return; }
          void run(async () => finish(await googleLogin()));
        }}>
          <svg aria-hidden="true" viewBox="0 0 48 48" className="size-5"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5h6.6c3.9-3.6 6.1-8.8 6.1-14.9z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.6l-6.6-5c-1.9 1.2-4.2 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.8v5.2A20 20 0 0 0 24 44z"/><path fill="#FBBC05" d="M12.6 28a12 12 0 0 1 0-8V14.8H5.8a20 20 0 0 0 0 18.4z"/><path fill="#EA4335" d="M24 11.6c3 0 5.6 1 7.7 3l5.8-5.8A19.3 19.3 0 0 0 24 4 20 20 0 0 0 5.8 14.8l6.8 5.2c1.6-4.8 6.1-8.4 11.4-8.4z"/></svg>
          Continue with Google
        </Button>
        <div className="flex items-center gap-3 text-sm text-muted-foreground"><span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" /></div>
      </>}
      <label className="block space-y-2"><span className="block text-sm font-bold">Email address</span><input required type="email" autoComplete="email" className={field} placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
      {mode !== "reset" && <>
        <label className="block space-y-2"><span className="block text-sm font-bold">Password</span><input required type="password" autoComplete={mode === "register" ? "new-password" : "current-password"} className={field} value={password} onChange={(event) => setPassword(event.target.value)} minLength={mode === "register" ? 8 : undefined} /></label>
        {mode === "signin" && <button type="button" className={quiet} disabled={busy} onClick={() => changeMode("reset")}>Forgot password?</button>}
        <label className="flex min-h-12 cursor-pointer items-center gap-3 text-[15px] font-bold"><input type="checkbox" className="size-6 shrink-0 accent-(--primary)" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />I’m 18 or older and I’ll be respectful{confirmationOptional ? " (optional)" : "."}</label>
      </>}
      {error && <p role="alert" className="text-sm font-bold text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-xl bg-muted p-3 text-sm">{notice}</p>}
      {!online && <p role="status" className="flex items-center gap-2 text-sm"><WifiOff className="size-4" />You’re offline. Reconnect to continue.</p>}
      <Button type="submit" className={primary} disabled={busy || !online}>{busy && <LoaderCircle className="motion-safe:animate-spin" />}{mode === "reset" ? "Send reset link" : mode === "register" ? "Create account" : "Sign in"}</Button>
      {needsVerification && mode === "signin" && <button type="button" className={quiet} disabled={busy || !online} onClick={() => void run(async () => {
        const user = await emailLogin(email, password);
        if (user.emailVerified) { await finish(user); return; }
        await verifyEmailAndLeave(user);
        setNotice("Verification link sent. Check your inbox.");
      })}>Resend verification email</button>}
      <div className="text-center text-sm">{mode === "signin" ? <>New here? <button type="button" className={quiet} disabled={busy} onClick={() => changeMode("register")}>Create an account</button></> : <button type="button" className={quiet} disabled={busy} onClick={() => changeMode("signin")}>Back to sign in</button>}</div>
    </form>
  );
}
