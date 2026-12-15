import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
const title = "Forgot password — Kolahai Blu";
const description = "Request a secure email link to reset your Kolahai Blu password.";
export const Route = createFileRoute("/forgot-password")({ head: () => ({ meta: [{ title }, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }), component: ForgotPassword });
function ForgotPassword() {
  const [email, setEmail] = useState(""); const [busy, setBusy] = useState(false); const [sent, setSent] = useState(false); const [error, setError] = useState("");
  async function submit(e: FormEvent) { e.preventDefault(); setBusy(true); setError(""); try {
    const { error: failure } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
    if (failure) setError("Couldn't send the reset link. Please try again later."); else setSent(true);
  } catch { setError("Couldn't connect. Please try again."); } finally { setBusy(false); } }
  return <AppShell><section className="pt-8"><h1 className="text-3xl font-bold">Forgot password?</h1><p className="mt-2 text-muted-foreground">Enter your account email to request a password-reset link.</p>{sent ? <p role="status" className="mt-6 rounded-xl bg-secondary p-4">If this email has an account, a reset link has been sent. Check your inbox and spam folder.</p> : <form onSubmit={submit} className="mt-6 space-y-4"><div><Label htmlFor="reset-email">Email address</Label><Input id="reset-email" type="email" required autoComplete="email" className="mt-1.5 h-11" value={email} onChange={(e) => setEmail(e.target.value)} /></div>{error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}<Button disabled={busy} className="h-11 w-full">{busy ? "Sending…" : "Send reset link"}</Button></form>}<Button asChild variant="link" className="mt-4 px-0"><Link to="/auth">Back to customer login</Link></Button></section></AppShell>;
}
