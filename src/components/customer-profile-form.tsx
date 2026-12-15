import { useState, type FormEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Home, Building2 } from "lucide-react";
import { toast } from "sonner";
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
  return <form onSubmit={submit} className="space-y-5 pt-2">
    <h1 className="text-3xl font-bold">{onboarding ? "Welcome to Kolahai Blu" : "My customer profile"}</h1>
    <p className="text-muted-foreground">{onboarding ? "Complete your details once before placing your first order." : "Update your customer type and delivery details."}</p>
    <fieldset><legend className="mb-3 font-semibold">How will you be using Kolahai Blu?</legend><div className="grid grid-cols-2 gap-3">
      <Button type="button" variant={type === "residential" ? "default" : "outline"} aria-pressed={type === "residential"} className="h-auto flex-col gap-2 whitespace-normal py-5 text-center" onClick={() => setType("residential")}><Home className="size-6" />Residential Customer</Button>
      <Button type="button" variant={type === "business" ? "default" : "outline"} aria-pressed={type === "business"} className="h-auto flex-col gap-2 whitespace-normal py-5 text-center" onClick={() => setType("business")}><Building2 className="size-6" />Business Customer</Button>
    </div></fieldset>
    {type ? <>
      {type === "residential" ? <div><Label htmlFor="profile-name">Customer name</Label><Input id="profile-name" required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className="mt-1.5 h-11" /></div> : <><div><Label htmlFor="profile-business">Business/shop/hotel/office name</Label><Input id="profile-business" required autoComplete="organization" value={business} onChange={(e) => setBusiness(e.target.value)} className="mt-1.5 h-11" /></div><div><Label htmlFor="profile-contact">Contact person's name</Label><Input id="profile-contact" required autoComplete="name" value={contact} onChange={(e) => setContact(e.target.value)} className="mt-1.5 h-11" /></div></>}
      <div><Label htmlFor="profile-email">Email address</Label><Input id="profile-email" type="email" value={profile.email} readOnly className="mt-1.5 h-11" /><p className="mt-1 text-xs text-muted-foreground">Your account email stays linked to your order history.</p></div>
      <div><Label htmlFor="profile-phone">Mobile number</Label><Input id="profile-phone" required inputMode="tel" autoComplete="tel-national" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))} className="mt-1.5 h-11" /></div>
      <div><Label htmlFor="profile-address">{type === "business" ? "Business delivery address" : "Residential delivery address"}</Label><Textarea id="profile-address" required autoComplete="street-address" value={address} onChange={(e) => setAddress(e.target.value)} className="mt-1.5" /></div>
      <div><Label htmlFor="profile-landmark">Landmark (optional)</Label><Input id="profile-landmark" value={landmark} onChange={(e) => setLandmark(e.target.value)} className="mt-1.5 h-11" /></div>
    </> : null}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    <Button type="submit" disabled={!type || mutation.isPending} className="h-12 w-full">{mutation.isPending ? "Saving…" : onboarding ? "Save and continue" : "Save profile"}</Button>
  </form>;
}
