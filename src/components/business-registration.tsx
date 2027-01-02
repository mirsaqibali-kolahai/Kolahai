import { Suspense, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Building2 } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { PageBanner } from "@/components/page-banner";
import { EmailLogin } from "@/components/email-login";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LocationPicker, type PickedLocation } from "@/components/location-picker";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { checkBusinessLocation } from "@/lib/profile.functions";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useAccountDoor } from "@/hooks/use-account-door";
import { doorRefusal } from "@/lib/account-door";
import { ROLE_HOME } from "@/lib/roles";
import { businessRegistrationSchema, type BusinessDetails } from "@/lib/business-registration";
import { CODE_PATTERN, codeSendError } from "@/lib/auth-errors";

export function BusinessRegistration() {
  const { role, isLoading } = useAuth();
  // One email, one account type: a residential account that signs in here is signed out again.
  const door = useAccountDoor("business");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [signIn, setSignIn] = useState(false);
  const [email, setEmail] = useState("");
  const [details, setDetails] = useState<BusinessDetails | null>(null);
  const sent = details !== null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [place, setPlace] = useState<PickedLocation | null>(null);
  const [picking, setPicking] = useState(true);
  const checkLocation = useServerFn(checkBusinessLocation);
  const locationCheck = useMutation({ mutationFn: (input: { data: { lat: number; lng: number } }) => checkLocation(input) });
  useEffect(() => { if (role && !busy && door.ready) void navigate({ to: role === "customer" ? "/business-account" : ROLE_HOME[role], replace: true }); }, [role, busy, door.ready, navigate]);

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    if (picking || !place) { setError("Choose your business location on the map and confirm it before registering."); return; }
    const form = event.currentTarget;
    const values = new FormData(form);
    const text = (key: string) => String(values.get(key) ?? "");
    const monthly = text("monthlyConsumption");
    const parsed = businessRegistrationSchema.safeParse({
      details: { customerType: "business", businessName: text("businessName"), contactName: text("contactName"), phone: text("phone"), address: place.address, location: place, landmark: text("landmark"), gstNumber: text("gstNumber"), ...(monthly ? { monthlyConsumption: Number(monthly) } : {}) },
      email: text("email").trim(),
    });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Check your registration details."); return; }
    setBusy(true);
    try {
      const checked = await locationCheck.mutateAsync({ data: { lat: place.lat, lng: place.lng } });
      if (!checked.ok) { setError(checked.error); setPicking(true); return; }
      // Works for new and existing emails alike; the details are attached only after the code is verified.
      const { error: authError } = await supabase.auth.signInWithOtp({ email: parsed.data.email, options: { emailRedirectTo: `${window.location.origin}/business`, shouldCreateUser: true, data: { kolahai_business_registration: parsed.data.details } } });
      if (authError) { setError(codeSendError(authError, true)); return; }
      setEmail(parsed.data.email); setDetails(parsed.data.details);
    } catch { setError("Couldn't connect. Please try again."); }
    finally { setBusy(false); }
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    const token = String(new FormData(event.currentTarget).get("code") ?? "").trim();
    if (!CODE_PATTERN.test(token)) { setError("Enter the verification code from your email."); return; }
    setBusy(true);
    try {
      const { data: verified, error: authError } = await supabase.auth.verifyOtp({ email, token, type: "email" });
      if (authError) { setError(authError.status === 429 ? "Please wait before trying again." : "That code is invalid or expired. Check your email or go back to request a new code."); return; }
      // A residential email cannot also become a business: stop here, the door guard signs it out and explains.
      if (verified.user && await doorRefusal("business", verified.user.id)) { setDetails(null); return; }
      // An email that already had an account keeps its old sign-up data, so attach these details now.
      if (details) {
        const { error: updateError } = await supabase.auth.updateUser({ data: { kolahai_business_registration: details } });
        if (updateError) { setError("Your email is verified, but we couldn't attach your business details. Try verifying again."); return; }
      }
      await queryClient.invalidateQueries({ queryKey: ["auth"] });
    } catch { setError("Couldn't connect. Please try again."); }
    finally { setBusy(false); }
  }

  if (isLoading || role) return <AppShell><p role="status" className="py-12 text-center text-muted-foreground">{role ? "Opening your account…" : "Checking your sign-in…"}</p></AppShell>;
  const fields = [
    { name: "businessName", label: "Business / organisation name", autoComplete: "organization", maxLength: 120 },
    { name: "contactName", label: "Contact person's name", autoComplete: "name", maxLength: 80 },
    { name: "phone", label: "Mobile number", autoComplete: "tel-national", maxLength: 10, type: "tel" },
  ];
  return <AppShell wide><div className="mx-auto max-w-2xl">
    <PageBanner icon={Building2} eyebrow="Kolahai Blu · Business" title={sent ? "Verify your email" : signIn ? "Business sign in" : "Register your business"} text={sent ? "Your business details are saved with your registration. Verify your email to submit them for admin approval." : "For shops, hotels, offices and organisations. Register your details together, then confirm the code we email you. No password needed."} />
    <section className="mt-4 rounded-3xl bg-card p-5 shadow-card sm:p-7">
      {sent ? <form onSubmit={verify} className="space-y-4"><p className="break-words text-sm">We emailed a one-time code to {email}. Enter it here to submit your registration.</p><div><Label htmlFor="business-code">Email verification code</Label><Input id="business-code" name="code" inputMode="numeric" autoComplete="one-time-code" minLength={6} maxLength={8} required className="mt-2 h-12" /></div><Button type="submit" disabled={busy} className="h-12 w-full rounded-full">{busy ? "Verifying…" : "Verify code"}</Button><Button type="button" variant="link" disabled={busy} onClick={() => { setDetails(null); setError(""); }}>Back to registration</Button></form>
      : signIn ? <><EmailLogin area="customer" allowRegistration={false} /><Button variant="link" className="mt-3" onClick={() => { setSignIn(false); setError(""); }}>New business? Register</Button></>
      : <form onSubmit={register} className="space-y-5">
        <fieldset className="space-y-3"><legend className="mb-3 text-lg font-bold">Business delivery location</legend>
          <p className="text-sm text-muted-foreground">Choose the exact spot at your business. Registration is available only inside our active delivery areas.</p>
          {place ? <div className="rounded-2xl bg-ice p-4"><p className="text-sm font-bold">Confirmed business address</p><p className="mt-1 break-words text-sm">{place.address}</p>{!picking ? <Button type="button" variant="secondary" className="mt-3 w-full rounded-full" onClick={() => { setPicking(true); setError(""); }}>Change business location</Button> : null}</div> : null}
          {picking ? <Suspense fallback={<p role="status">Loading delivery areas…</p>}><LocationPicker initial={place} onConfirm={(next) => { setPlace(next); setPicking(false); setError(""); }} {...(place ? { onCancel: () => setPicking(false), cancelLabel: "Keep confirmed location" } : {})} /></Suspense> : null}
        </fieldset>
        <fieldset className="grid gap-4 sm:grid-cols-2"><legend className="mb-4 text-lg font-bold">Your business details</legend>
          {fields.map((field) => <div key={field.name}><Label htmlFor={`business-${field.name}`}>{field.label}</Label><Input id={`business-${field.name}`} name={field.name} type={field.type ?? "text"} autoComplete={field.autoComplete} maxLength={field.maxLength} required className="mt-2 h-11" /></div>)}
          <div><Label htmlFor="business-landmark">Landmark (optional)</Label><Input id="business-landmark" name="landmark" maxLength={120} className="mt-2 h-11" /></div>
          <div><Label htmlFor="business-gst">GST number (optional)</Label><Input id="business-gst" name="gstNumber" maxLength={15} className="mt-2 h-11 uppercase" /></div>
          <div><Label htmlFor="business-monthly">Monthly consumption in jars (optional)</Label><Input id="business-monthly" name="monthlyConsumption" type="number" min={1} max={100000} step={1} className="mt-2 h-11" /></div>
        </fieldset>
        <fieldset className="grid gap-4 sm:grid-cols-2"><legend className="mb-4 text-lg font-bold">Your sign-in email</legend>
          <div><Label htmlFor="business-email">Email address</Label><Input id="business-email" name="email" type="email" autoComplete="email" required maxLength={254} className="mt-2 h-11" /><p className="mt-1 text-xs text-muted-foreground">No password needed. You sign in with a one-time code sent to this email. An email already used for a residential account cannot be used here.</p></div>
        </fieldset>
        <p className="rounded-2xl bg-ice p-4 text-sm text-primary">Admin approval is required. Registration does not enable business ordering or wallet payments.</p>
        <Button type="submit" variant="sun" disabled={busy || picking || !place} className="h-12 w-full rounded-full text-base">{busy ? "Sending code…" : "Register and send code"}</Button>
        {picking || !place ? <p className="text-sm text-muted-foreground">Confirm your business location above to continue.</p> : null}
        <Button type="button" variant="link" onClick={() => { setSignIn(true); setError(""); }}>Already registered? Sign in</Button>
      </form>}
      {error || door.refusal ? <p role="alert" className="mt-4 rounded-xl bg-danger-soft p-3 text-sm text-destructive">{error || door.refusal}{!error && door.refusal ? <> <Link to="/auth" className="font-semibold underline underline-offset-4">Open Customer login</Link></> : null}</p> : null}
    </section>
    <p className="mt-5 text-center text-sm text-muted-foreground">Ordering for home? <Link to="/order" className="font-semibold text-primary underline">Residential ordering</Link></p>
  </div></AppShell>;
}