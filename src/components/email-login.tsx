import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { emailPasswordSchema } from "@/lib/auth-schema";
import type { Role } from "@/lib/roles";
import { EmailCodeLogin } from "@/components/email-code-login";

export function EmailLogin({ area, allowRegistration = true }: { area: Role; allowRegistration?: boolean }) {
  // Customers sign in by emailed code only; staff keep their passwords.
  return area === "customer" ? <EmailCodeLogin allowRegistration={allowRegistration} /> : <StaffPasswordLogin />;
}

function StaffPasswordLogin() {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault(); setError("");
    const parsed = emailPasswordSchema.safeParse({ email: email.trim(), password });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Check your details"); return; }
    setBusy(true);
    try {
      const { error: authError } = await supabase.auth.signInWithPassword(parsed.data);
      if (authError) { setError("Sign-in failed. Check your email and password."); return; }
      setPassword(""); await queryClient.invalidateQueries({ queryKey: ["auth"] });
    } catch { setError("Couldn't connect. Please try again."); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="space-y-4">
    <h2 className="text-xl font-bold">Sign in with email</h2>
    <div><Label htmlFor="login-email">Email address</Label><Input id="login-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1.5 h-11" /></div>
    <div><Label htmlFor="login-password">Password</Label><Input id="login-password" type="password" autoComplete="current-password" minLength={8} maxLength={72} required value={password} onChange={(e) => setPassword(e.target.value)} className="mt-1.5 h-11" /></div>
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <Button type="submit" disabled={busy} className="h-12 w-full rounded-full text-base">{busy ? "Please wait…" : "Sign in"}</Button>
    <Link to="/forgot-password" className="block text-sm text-primary underline underline-offset-4">Forgot password?</Link>
  </form>;
}
