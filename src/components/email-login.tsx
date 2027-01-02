import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { emailPasswordSchema } from "@/lib/auth-schema";
import type { Role } from "@/lib/roles";

export function EmailLogin({ area, allowRegistration = true }: { area: Role; allowRegistration?: boolean }) {
  const queryClient = useQueryClient();
  const [register, setRegister] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); setError("");
    const parsed = emailPasswordSchema.safeParse({ email: email.trim(), password });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Check your details"); return; }
    setBusy(true);
    try {
      if (register) {
        const { data, error: authError } = await supabase.auth.signUp({ ...parsed.data, options: { emailRedirectTo: window.location.origin } });
        if (authError) { setError(authError.message); return; }
        if (!data.session) { setConfirmation(true); setPassword(""); }
        else await queryClient.invalidateQueries({ queryKey: ["auth"] });
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword(parsed.data);
        if (authError) { setError("Sign-in failed. Check your email and password, and confirm your email first."); return; }
        setPassword(""); await queryClient.invalidateQueries({ queryKey: ["auth"] });
      }
    } catch { setError("Couldn't connect. Please try again."); }
    finally { setBusy(false); }
  }
  if (confirmation) return <section className="space-y-3 rounded-2xl bg-success-soft p-4" role="status">
    <h2 className="text-lg font-semibold">Check your email</h2>
    <p className="text-sm text-muted-foreground">Open the verification link sent to {email}. You can sign in after confirming your email.</p>
    <Button type="button" variant="outline" onClick={() => { setConfirmation(false); setRegister(false); }}>Back to sign in</Button>
  </section>;
  return <form onSubmit={submit} className="space-y-4">
    <h2 className="text-xl font-bold">{register ? "Create customer account" : "Sign in with email"}</h2>
    <div><Label htmlFor="login-email">Email address</Label><Input id="login-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1.5 h-11" /></div>
    <div><Label htmlFor="login-password">Password</Label><Input id="login-password" type="password" autoComplete={register ? "new-password" : "current-password"} minLength={8} maxLength={72} required value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1.5 h-11" /></div>
    {register ? <p className="text-xs text-muted-foreground">Any valid email provider is welcome. Use at least 8 characters for your password.</p> : null}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <Button type="submit" disabled={busy} className="h-12 w-full rounded-full text-base">{busy ? "Please wait…" : register ? "Register with email" : "Sign in"}</Button>
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <Link to="/forgot-password" className="text-primary underline underline-offset-4">Forgot password?</Link>
      {area === "customer" && allowRegistration ? <Button type="button" variant="link" className="px-0" onClick={() => { setRegister(!register); setError(""); }}>{register ? "Already registered? Sign in" : "New customer? Register"}</Button> : null}
    </div>
  </form>;
}
