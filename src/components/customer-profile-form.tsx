import { useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Building2, Home, UserRound } from "lucide-react";
import { toast } from "sonner";
import { PageBanner } from "@/components/page-banner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Tables } from "@/integrations/supabase/types";
import { customerProfileSchema } from "@/lib/profile-schema";
import { saveCustomerProfile } from "@/lib/profile.functions";

export function CustomerProfileForm({ profile, onboarding = false }: { profile: Tables<"profiles">; onboarding?: boolean }) {
  const [type, setType] = useState<"residential" | "business" | null>(profile.customer_type === "business" ? "business" : profile.customer_type === "residential" ? "residential" : null);
  const [name, setName] = useState(profile.customer_name);
  const [business, setBusiness] = useState(profile.business_name);
  const [contact, setContact] = useState(profile.contact_name);
  const [phone, setPhone] = useState(profile.phone);
  const [address, setAddress] = useState(profile.address);
  const [landmark, setLandmark] = useState(profile.landmark);
  const [error, setError] = useState("");
  const save = useServerFn(saveCustomerProfile); const queryClient = useQueryClient(); const navigate = useNavigate();
  const mutation = useMutation({ mutationFn: save, onSuccess: async (result) => {
    if (!result.ok) { setError(result.error); return; }
    await queryClient.invalidateQueries({ queryKey: ["profile", profile.user_id] });
    toast.success("Customer profile saved.");
    if (onboarding) await navigate({ to: "/dashboard", replace: true });
  }, onError: () => setError("Couldn't save your profile. Please try again.") });
  function submit(event: FormEvent) { event.preventDefault();
    const parsed = customerProfileSchema.safeParse({ customerType: type, customerName: name, businessName: business, contactName: contact, phone, address, landmark });
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Choose how you will use Kolahai Blu"); return; }
    setError(""); mutation.mutate({ data: parsed.data });
  }
  const field = "mt-1.5 h-11";
  const choice = (value: "residential" | "business", Icon: typeof Home, label: string) => (
    <button
      type="button"
      aria-pressed={type === value}
      onClick={() => setType(value)}
      className={`flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 px-3 py-5 text-center text-sm font-bold transition-colors ${type === value ? "border-primary bg-ice text-primary" : "border-border bg-card hover:border-sky"}`}
    >
      <span className={`flex size-12 items-center justify-center rounded-full ${type === value ? "bg-primary text-primary-foreground" : "bg-secondary text-primary"}`}>
        <Icon className="size-6" aria-hidden="true" />
      </span>
      {label}
    </button>
  );
  return (
    <form onSubmit={submit} className="mx-auto max-w-2xl">
      <PageBanner
        icon={UserRound}
        title={onboarding ? "Welcome to Kolahai Blu" : "My customer profile"}
        text={onboarding ? "Complete your details once before placing your first order." : "Update your contact and delivery details."}
        jar={onboarding}
      />
      <div className="mt-4 space-y-5 rounded-3xl bg-card p-5 shadow-card sm:p-6">
        {onboarding ? null : <p className="rounded-xl bg-ice px-3 py-2 text-sm">Your Customer ID: <span className="font-bold text-primary">{profile.customer_number}</span></p>}
        {profile.customer_type ? (
          <p className="rounded-xl bg-secondary px-3 py-2 text-sm">Account type: <span className="font-bold">{type === "business" ? "Business Customer" : "Residential Customer"}</span>. One email holds one account type, so this cannot be changed.</p>
        ) : (
          <fieldset>
            <legend className="mb-3 font-display text-lg font-bold">How will you be using Kolahai Blu?</legend>
            <div className="grid grid-cols-2 gap-3">
              {choice("residential", Home, "Residential Customer")}
              {choice("business", Building2, "Business Customer")}
            </div>
          </fieldset>
        )}
        {type ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {type === "residential" ? (
              <div className="sm:col-span-2"><Label htmlFor="profile-name">Customer name</Label><Input id="profile-name" required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={field} /></div>
            ) : (
              <>
                <div><Label htmlFor="profile-business">Business/shop/hotel/office name</Label><Input id="profile-business" required autoComplete="organization" value={business} onChange={(e) => setBusiness(e.target.value)} className={field} /></div>
                <div><Label htmlFor="profile-contact">Contact person's name</Label><Input id="profile-contact" required autoComplete="name" value={contact} onChange={(e) => setContact(e.target.value)} className={field} /></div>
              </>
            )}
            <div><Label htmlFor="profile-email">Email address</Label><Input id="profile-email" type="email" value={profile.email} readOnly className={`${field} bg-muted`} /><p className="mt-1 text-xs text-muted-foreground">Your account email stays linked to your order history.</p></div>
            <div><Label htmlFor="profile-phone">Mobile number</Label><Input id="profile-phone" required inputMode="tel" autoComplete="tel-national" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))} className={field} /></div>
            <div className="sm:col-span-2"><Label htmlFor="profile-address">{type === "business" ? "Business delivery address" : "Residential delivery address"}</Label><Textarea id="profile-address" required autoComplete="street-address" value={address} onChange={(e) => setAddress(e.target.value)} className="mt-1.5" /></div>
            <div className="sm:col-span-2"><Label htmlFor="profile-landmark">Landmark (optional)</Label><Input id="profile-landmark" value={landmark} onChange={(e) => setLandmark(e.target.value)} className={field} /></div>
          </div>
        ) : null}
        {error ? <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm font-medium text-destructive">{error}</p> : null}
        <Button type="submit" variant="sun" disabled={!type || mutation.isPending} className="h-12 w-full rounded-full text-base">{mutation.isPending ? "Saving…" : onboarding ? "Save and continue" : "Save profile"}</Button>
      </div>
    </form>
  );
}
