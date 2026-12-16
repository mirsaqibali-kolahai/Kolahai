import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { PageBanner } from "@/components/page-banner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { RECOVERY_EVENT, RECOVERY_FLAG, resetPasswordSchema } from "@/lib/auth-schema";

const title = "Reset password — Kolahai Blu";
const description = "Set a new password using your secure email recovery link.";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ResetPassword,
});

/** "recovery": opened from the emailed link. "signed-in": a signed-in user changing their password. */
type Mode = "recovery" | "signed-in" | "none";

function ResetPassword() {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<Mode | null>(null);
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery") {
      sessionStorage.setItem(RECOVERY_FLAG, "1");
    }
    const decide = () =>
      supabase.auth
        .getSession()
        .then(({ data }) => {
          if (!active) return;
          setMode(!data.session ? "none" : sessionStorage.getItem(RECOVERY_FLAG) === "1" ? "recovery" : "signed-in");
        })
        .catch(() => {
          if (active) setMode("none");
        });
    void decide();
    const onRecovery = () => void decide();
    window.addEventListener(RECOVERY_EVENT, onRecovery);
    return () => {
      active = false;
      window.removeEventListener(RECOVERY_EVENT, onRecovery);
    };
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = resetPasswordSchema.safeParse({ password, confirmation });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check your passwords");
      return;
    }
    setBusy(true);
    setError("");
    try {
      // Recovery links are exempt from the current-password check; signed-in changes are not.
      const { error: failure } = await supabase.auth.updateUser(
        mode === "signed-in" ? { password: parsed.data.password, current_password: current } : { password: parsed.data.password },
      );
      if (failure) {
        setError(
          mode === "signed-in"
            ? "Couldn't change the password. Check your current password and try again."
            : "This reset link may have expired. Request a new link and try again.",
        );
        return;
      }
      sessionStorage.removeItem(RECOVERY_FLAG);
      await queryClient.cancelQueries();
      queryClient.clear();
      await supabase.auth.signOut();
      setCurrent("");
      setPassword("");
      setConfirmation("");
      setDone(true);
    } catch {
      setError("Couldn't save your password. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <section className="mx-auto max-w-lg">
        <PageBanner icon={KeyRound} title={mode === "signed-in" ? "Change your password" : "Reset your password"} />
        <div className="mt-4 rounded-3xl bg-card p-5 shadow-card sm:p-6">
        {done ? (
          <div role="status">
            <p>Password updated. Sign in with your new password.</p>
            <Button asChild className="mt-4">
              <Link to="/auth">Sign in</Link>
            </Button>
          </div>
        ) : mode === null ? (
          <p>Checking your reset link…</p>
        ) : mode === "none" ? (
          <div>
            <p>Open the password-reset link from your email. Expired links need to be requested again.</p>
            <Button asChild className="mt-4">
              <Link to="/forgot-password">Request a new reset link</Link>
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            {mode === "signed-in" ? (
              <div>
                <Label htmlFor="current-password">Current password</Label>
                <Input id="current-password" type="password" autoComplete="current-password" required className="mt-1.5 h-11" value={current} onChange={(e) => setCurrent(e.target.value)} />
                <p className="mt-1 text-xs text-muted-foreground">
                  Forgot it? <Link to="/forgot-password" className="text-primary underline underline-offset-4">Get a reset link by email</Link>.
                </p>
              </div>
            ) : null}
            <div>
              <Label htmlFor="new-password">New password</Label>
              <Input id="new-password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} className="mt-1.5 h-11" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="confirm-password">Confirm new password</Label>
              <Input id="confirm-password" type="password" autoComplete="new-password" required className="mt-1.5 h-11" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
            </div>
            {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
            <Button disabled={busy} className="h-12 w-full rounded-full text-base">{busy ? "Saving…" : "Save new password"}</Button>
          </form>
        )}
        </div>
      </section>
    </AppShell>
  );
}
