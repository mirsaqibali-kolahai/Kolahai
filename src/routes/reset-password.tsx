import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { resetPasswordSchema } from "@/lib/auth-schema";
const title = "Reset password — Kolahai Blu";
const description = "Set a new password using your secure email recovery link.";
export const Route = createFileRoute("/reset-password")({ head: () => ({ meta: [{ title }, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }), component: ResetPassword });
function ResetPassword() {
  const queryClient = useQueryClient();
  const [ready, setReady] = useState<boolean | null>(null); const [password, setPassword] = useState(""); const [confirmation, setConfirmation] = useState(""); const [busy, setBusy] = useState(false); const [done, setDone] = useState(false); const [error, setError] = useState("");
  useEffect(() => { let active = true;
    const recovery = new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery";
    void supabase.auth.getSession().then(({ data }) => { if (active) setReady(Boolean(data.session) && (recovery || !window.location.hash)); }).catch(() => { if (active) setReady(false); });
    return () => { active = false; };
  }, []);
  async function submit(e: FormEvent) { e.preventDefault(); const parsed = resetPasswordSchema.safeParse({ password, confirmation }); if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Check your passwords"); return; }
    setBusy(true); setError(""); try { const { error: failure } = await supabase.auth.updateUser({ password: parsed.data.password }); if (failure) { setError("This reset link may have expired. Request a new link and try again."); return; }
      await queryClient.cancelQueries(); queryClient.clear(); await supabase.auth.signOut(); setPassword(""); setConfirmation(""); setDone(true);
    } catch { setError("Couldn't save your password. Try again."); } finally { setBusy(false); }
  }
  return <AppShell><section className="pt-8"><h1 className="text-3xl font-bold">Reset your password</h1>{done ? <div role="status" className="mt-6"><p>Password updated. Sign in with your new password.</p><Button asChild className="mt-4"><Link to="/auth">Sign in</Link></Button></div> : ready === null ? <p className="mt-4">Checking your reset link…</p> : !ready ? <div className="mt-6"><p>Open the password-reset link from your email. Expired links need to be requested again.</p><Button asChild className="mt-4"><Link to="/forgot-password">Request a new reset link</Link></Button></div> : <form onSubmit={submit} className="mt-6 space-y-4"><div><Label htmlFor="new-password">New password</Label><Input id="new-password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} className="mt-1.5 h-11" value={password} onChange={(e) => setPassword(e.target.value)} /></div><div><Label htmlFor="confirm-password">Confirm new password</Label><Input id="confirm-password" type="password" autoComplete="new-password" required className="mt-1.5 h-11" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} /></div>{error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}<Button disabled={busy} className="h-11 w-full">{busy ? "Saving…" : "Save new password"}</Button></form>}</section></AppShell>;
}
