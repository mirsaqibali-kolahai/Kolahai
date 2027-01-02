import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { CODE_PATTERN, codeSendError } from "@/lib/auth-errors";

/** Customer sign-in and registration by emailed one-time code; customers never set a password. */
export function EmailCodeLogin({ allowRegistration = true }: { allowRegistration?: boolean }) {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function send(event: FormEvent) {
    event.preventDefault(); setError("");
    const parsed = z.email().max(254).safeParse(email.trim());
    if (!parsed.success) { setError("Enter a valid email address."); return; }
    setBusy(true);
    try {
      const { error: authError } = await supabase.auth.signInWithOtp({ email: parsed.data, options: { emailRedirectTo: window.location.origin, shouldCreateUser: allowRegistration } });
      if (authError) { setError(codeSendError(authError, allowRegistration)); return; }
      setSentTo(parsed.data); setCode("");
    } catch { setError("Couldn't connect. Please try again."); }
    finally { setBusy(false); }
  }
  async function verify(event: FormEvent) {
    event.preventDefault(); setError("");
    if (!CODE_PATTERN.test(code.trim())) { setError("Enter the code from your email."); return; }
    setBusy(true);
    try {
      const { error: authError } = await supabase.auth.verifyOtp({ email: sentTo, token: code.trim(), type: "email" });
      if (authError) { setError(authError.status === 429 ? "Please wait before trying again." : "That code is invalid or expired. Check your email or request a new code."); return; }
      setCode(""); await queryClient.invalidateQueries({ queryKey: ["auth"] });
    } catch { setError("Couldn't connect. Please try again."); }
    finally { setBusy(false); }
  }
  const alert = error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null;
  if (sentTo) return <form onSubmit={verify} className="space-y-4">
    <h2 className="text-xl font-bold">Enter your code</h2>
    <p className="break-words text-sm text-muted-foreground">We emailed a one-time code to {sentTo}.</p>
    <div><Label htmlFor="login-code">Email verification code</Label><Input id="login-code" inputMode="numeric" autoComplete="one-time-code" maxLength={8} required value={code} onChange={(e) => setCode(e.target.value)} className="mt-1.5 h-11" /></div>
    {alert}
    <Button type="submit" disabled={busy} className="h-12 w-full rounded-full text-base">{busy ? "Please wait…" : "Verify code"}</Button>
    <Button type="button" variant="link" className="px-0" disabled={busy} onClick={() => { setSentTo(""); setCode(""); setError(""); }}>Use a different email or resend</Button>
  </form>;
  return <form onSubmit={send} className="space-y-4">
    <h2 className="text-xl font-bold">Sign in with email</h2>
    <div><Label htmlFor="login-email">Email address</Label><Input id="login-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1.5 h-11" /></div>
    <p className="text-xs text-muted-foreground">{allowRegistration ? "No password needed. New or returning, we email you a one-time code." : "No password needed. We email you a one-time code."}</p>
    {alert}
    <Button type="submit" disabled={busy} className="h-12 w-full rounded-full text-base">{busy ? "Please wait…" : "Send sign-in code"}</Button>
  </form>;
}
