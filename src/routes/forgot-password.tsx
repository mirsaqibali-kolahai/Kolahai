import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Mail } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { PageBanner } from "@/components/page-banner";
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
  return (
    <AppShell>
      <section className="mx-auto max-w-lg">
        <PageBanner icon={Mail} title="Forgot password?" text="Enter your account email to request a password-reset link." />
        <div className="mt-4 rounded-3xl bg-card p-5 shadow-card sm:p-6">
          {sent ? (
            <p role="status" className="rounded-2xl bg-success-soft p-4 font-medium">If this email has an account, a reset link has been sent. Check your inbox and spam folder.</p>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <div>
                <Label htmlFor="reset-email">Email address</Label>
                <Input id="reset-email" type="email" required autoComplete="email" className="mt-1.5 h-11" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
              <Button disabled={busy} className="h-12 w-full rounded-full text-base">{busy ? "Sending…" : "Send reset link"}</Button>
            </form>
          )}
        </div>
        <Button asChild variant="link" className="mt-3 px-1"><Link to="/auth">Back to customer login</Link></Button>
      </section>
    </AppShell>
  );
}
