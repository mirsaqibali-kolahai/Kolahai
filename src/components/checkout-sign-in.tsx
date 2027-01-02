import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { Mail, ShieldCheck } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useAccountDoor } from "@/hooks/use-account-door";
import { markDoor, takeDoor } from "@/lib/account-door";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { myProfileQuery } from "@/lib/profile-queries";
import { saveCustomerProfile } from "@/lib/profile.functions";
import { type CustomerProfileInput, customerProfileSchema } from "@/lib/profile-schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function CheckoutSignIn({ open, onClose, name, phone, address, landmark, onReady }: {
  open: boolean; onClose: () => void; name: string; phone: string; address: string; landmark: string;
  onReady: (details: { name: string; phone: string }) => void;
}) {
  const { user, role, isLoading } = useAuth();
  const queryClient = useQueryClient();
  // One email, one account type: signing in from the booking screen is for residential customers.
  // A business that is already signed in (it came from its business account) orders here as usual.
  const door = useAccountDoor("residential");
  const { data: profile, isPending: profilePending } = useQuery({ ...myProfileQuery(user?.id ?? ""), enabled: !!user && role === "customer" });
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [sentEmail, setSentEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [type, setType] = useState<"residential" | "business" | null>(null);
  const [business, setBusiness] = useState("");
  const [contact, setContact] = useState("");
  // A refused business email is signed out again: return to the email step and say why, even when the pop-up is closed.
  useEffect(() => {
    if (!door.refusal) return;
    setSent(false); setCode(""); setError("");
    if (!open) toast.error(door.refusal);
  }, [door.refusal]); // eslint-disable-line react-hooks/exhaustive-deps -- announce once per refusal, not when the pop-up opens
  const save = useServerFn(saveCustomerProfile);
  const mutation = useMutation({ mutationFn: (variables: { data: CustomerProfileInput }) => save(variables), onSuccess: async (result, variables) => {
    if (!result.ok) { setError(result.error); return; }
    await queryClient.invalidateQueries({ queryKey: ["profile"] });
    onReady({ name: variables.data.customerType === "business" ? variables.data.businessName : variables.data.customerName, phone: variables.data.phone });
  }, onError: () => setError("We couldn't save your details. Please try again.") });

  async function google() {
    setBusy(true); setError("");
    markDoor("residential");
    try {
      const result = await lovable.auth.signInWithOAuth("google", { redirect_uri: `${window.location.origin}/order` });
      if (result.error) { takeDoor("residential"); setError("Google sign-in didn't finish. Please try again."); }
      if (!result.redirected) await queryClient.invalidateQueries({ queryKey: ["auth"] });
    } catch { setError("Google sign-in didn't finish. Please try again."); }
    finally { setBusy(false); }
  }
  async function sendEmail() {
    const parsed = z.string().trim().email().max(254).safeParse(email);
    if (!parsed.success) { setError("Enter a valid email address."); return; }
    setBusy(true); setError("");
    try {
      const { error: authError } = await supabase.auth.signInWithOtp({ email: parsed.data, options: { emailRedirectTo: `${window.location.origin}/order`, shouldCreateUser: true } });
      if (authError) setError(authError.status === 429 ? "Please wait before requesting another sign-in email." : "We couldn't send the sign-in email. Please try again.");
      else { markDoor("residential"); setSentEmail(parsed.data); setCode(""); setSent(true); }
    } catch { setError("We couldn't send the sign-in email. Please try again."); }
    finally { setBusy(false); }
  }
  async function verifyCode() {
    if (!/^\d{6,10}$/.test(code.trim())) { setError("Enter the code from your email."); return; }
    setBusy(true); setError("");
    try {
      const { error: authError } = await supabase.auth.verifyOtp({ email: sentEmail, token: code.trim(), type: "email" });
      if (authError) setError(authError.status === 429 ? "Please wait before trying again." : "That code is invalid or expired. Check your email or request a new sign-in email.");
      else { setCode(""); await queryClient.invalidateQueries({ queryKey: ["auth"] }); }
    } catch { setError("We couldn't verify the code. Please try again."); }
    finally { setBusy(false); }
  }
  function completeProfile() {
    if (profile?.customer_type) { onReady({ name, phone }); return; }
    const parsed = customerProfileSchema.safeParse({ customerType: type, customerName: name, businessName: business, contactName: contact, phone, address, landmark });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Complete your details."); return; }
    setError(""); mutation.mutate({ data: parsed.data });
  }
  return <Dialog open={open} onOpenChange={(value) => { if (!value && !mutation.isPending) onClose(); }}>
    <DialogContent className="max-h-[90svh] overflow-y-auto rounded-3xl sm:max-w-md">
      <DialogHeader>
        <span className="mb-2 flex size-12 items-center justify-center rounded-2xl bg-secondary text-primary"><ShieldCheck /></span>
        <DialogTitle>{user ? "Complete your checkout" : "Sign in to complete your order"}</DialogTitle>
        <DialogDescription>Your jars, delivery pin and payment choice stay here. No order is placed until you confirm.</DialogDescription>
      </DialogHeader>
      {isLoading || (user && role === "customer" && (profilePending || !door.ready)) ? <p role="status">Checking your account…</p> : user ? role !== "customer" ? <p role="alert">This is a staff account. Use a customer account to order.</p> : <>
        {!profile?.customer_type ? <>
          <p className="text-sm">One-time account details · {name} · {phone}</p>
          <div className="grid grid-cols-2 gap-2" aria-label="Customer type">
            <Button type="button" variant={type === "residential" ? "default" : "outline"} onClick={() => setType("residential")}>Residential</Button>
            <Button type="button" variant={type === "business" ? "default" : "outline"} onClick={() => setType("business")}>Business</Button>
          </div>
          {type === "business" ? <>
            <div><Label htmlFor="checkout-business">Business name</Label><Input id="checkout-business" value={business} onChange={(e) => setBusiness(e.target.value)} maxLength={120} /></div>
            <div><Label htmlFor="checkout-contact">Contact person's name</Label><Input id="checkout-contact" value={contact} onChange={(e) => setContact(e.target.value)} maxLength={80} /></div>
          </> : null}
        </> : <p className="text-sm">Signed in as {user.email}. Your order is ready to confirm.</p>}
        <Button type="button" variant="sun" disabled={mutation.isPending || (!profile?.customer_type && !type)} onClick={completeProfile}>{mutation.isPending ? "Saving details…" : "Confirm and place order"}</Button>
      </> : <>
        {door.refusal ? <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-destructive">{door.refusal} <Link to="/business" className="font-semibold underline underline-offset-4">Open Business sign in</Link></p> : null}
        <Button type="button" variant="outline" className="google-signin h-12 rounded-full" onClick={() => void google()} disabled={busy}>Continue with Google</Button>
        <p className="text-center text-xs text-muted-foreground">or use any email address</p>
        <div><Label htmlFor="checkout-email">Email address</Label><Input id="checkout-email" type="email" autoComplete="email" maxLength={254} disabled={busy} value={email} onChange={(e) => { setEmail(e.target.value); setSent(false); setCode(""); setError(""); }} /></div>
        <Button type="button" className="h-12 rounded-full" onClick={() => void sendEmail()} disabled={busy || sent}><Mail />{busy ? "Please wait…" : sent ? "Sign-in email sent" : "Send sign-in email"}</Button>
        {sent ? <>
          <p role="status" className="rounded-2xl bg-secondary p-3 text-sm">Check your inbox and spam folder. Enter the one-time code if your email contains one, or open its secure sign-in link on this device. Your order has not been placed.</p>
          <div><Label htmlFor="checkout-code">Email verification code</Label><Input id="checkout-code" inputMode="numeric" autoComplete="one-time-code" maxLength={10} disabled={busy} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} /></div>
          <Button type="button" onClick={() => void verifyCode()} disabled={busy}>Verify code</Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => { setSent(false); setCode(""); setError(""); }}>Request a new sign-in email</Button>
        </> : null}
      </>}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    </DialogContent>
  </Dialog>;
}
