import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { CheckCircle2, LocateFixed, MapPin, Pencil, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { PageBanner } from "@/components/page-banner";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { myAddressesQuery } from "@/lib/address-queries";
import { addressInputSchema, formatFullAddress } from "@/lib/address-schema";
import { getCurrentPosition } from "@/lib/geo";
import { requireArea } from "@/lib/role-guard";
import type { Point } from "@/lib/route";
import { isInSrinagar } from "@/lib/srinagar";

export const Route = createFileRoute("/_authenticated/addresses")({
  head: () => ({
    meta: [
      { title: "My addresses — Kolahai" },
      { name: "description", content: "Save delivery addresses for faster booking." },
      { property: "og:title", content: "My addresses — Kolahai" },
      { property: "og:description", content: "Save delivery addresses for faster booking." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  beforeLoad: ({ context }) => requireArea(context.queryClient, context.userId, "customer"),
  loader: ({ context }) => context.queryClient.ensureQueryData(myAddressesQuery(context.userId)),
  component: AddressesPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function AddressesPage() {
  const { userId } = Route.useRouteContext();
  const { data: addresses } = useSuspenseQuery(myAddressesQuery(userId));
  const queryClient = useQueryClient();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [address, setAddress] = useState("");
  const [landmark, setLandmark] = useState("");
  const [locality, setLocality] = useState("");
  const [pinCode, setPinCode] = useState("");
  const [location, setLocation] = useState<Point | null>(null);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");

  const outside = location !== null && !isInSrinagar(location.lat, location.lng);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["addresses"] });

  function clear() {
    setEditingId(null);
    setLabel("");
    setAddress("");
    setLandmark("");
    setLocality("");
    setPinCode("");
    setLocation(null);
    setError("");
  }

  const save = useMutation({
    mutationFn: async (row: { label: string; address: string; locality: string; pin_code: string; landmark: string; lat: number; lng: number }) => {
      const { error: e } = editingId
        ? await supabase.from("addresses").update(row).eq("id", editingId)
        : await supabase.from("addresses").insert(row);
      if (e) throw e;
    },
    onSuccess: async () => {
      await refresh();
      toast.success(editingId ? "Address updated." : "Address saved.");
      clear();
    },
    onError: () => toast.error("Couldn't save the address. Please try again."),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error: e } = await supabase.from("addresses").delete().eq("id", id);
      if (e) throw e;
    },
    onSuccess: async () => {
      await refresh();
      toast.success("Address removed.");
    },
    onError: () => toast.error("Couldn't remove the address."),
  });

  async function locate() {
    setLocating(true);
    try {
      setLocation(await getCurrentPosition());
      setError("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't get your location.");
    } finally {
      setLocating(false);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = addressInputSchema.safeParse({ label, address, locality, pinCode, landmark });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the address.");
      return;
    }
    if (!location) {
      setError("Share the location of this address so the driver can find it.");
      return;
    }
    if (outside) return;
    setError("");
    const { pinCode: pin_code, ...rest } = parsed.data;
    save.mutate({ ...rest, pin_code, lat: location.lat, lng: location.lng });
  }

  return (
    <div>
      <PageBanner icon={MapPin} title="My addresses" text="Saved addresses fill in the booking form for you." />
      <div className="mt-4 grid items-start gap-5 md:grid-cols-2">

      {addresses.length === 0 ? (
        <EmptyState icon={MapPin} title="No saved addresses yet." text="Add your home or shop once and booking takes a few taps." />
      ) : (
        <ul className="flex flex-col gap-3">
          {addresses.map((a) => (
            <li
              key={a.id}
              className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 rounded-3xl bg-card p-4 shadow-card"
            >
              <span className={`flex size-11 shrink-0 items-center justify-center rounded-2xl ${a.is_default ? "bg-primary text-primary-foreground" : "bg-secondary text-primary"}`}>
                <MapPin className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-display text-lg leading-tight font-bold">
                  <span className="min-w-0 truncate">{a.label}</span>
                  {a.is_default ? <span className="rounded-full bg-sun px-2.5 py-0.5 text-xs font-bold text-sun-foreground">Used for orders</span> : null}
                </p>
                <p className="mt-1 text-sm">
                  {formatFullAddress(a)}
                  {a.landmark ? <span className="text-muted-foreground"> · near {a.landmark}</span> : null}
                </p>
              </div>
              <div className="flex shrink-0">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Edit ${a.label}`}
                  onClick={() => {
                    setEditingId(a.id);
                    setLabel(a.label);
                    setAddress(a.address);
                    setLandmark(a.landmark);
                    setLocality(a.locality);
                    setPinCode(a.pin_code);
                    setLocation({ lat: a.lat, lng: a.lng });
                    setError("");
                  }}
                >
                  <Pencil />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove ${a.label}`}
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(a.id)}
                >
                  <Trash2 />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={submit} noValidate className="flex flex-col gap-4 rounded-3xl bg-card p-5 shadow-card">
        <h2 className="text-xl font-bold">{editingId ? "Edit address" : "Add an address"}</h2>
        <div>
          <Label htmlFor="addr-label">Name</Label>
          <Input id="addr-label" className="mt-1.5 h-11" placeholder="Home, Shop…" value={label} onChange={(e) => setLabel(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="addr-address">Address</Label>
          <Textarea id="addr-address" className="mt-1.5" rows={2} placeholder="House / shop number, street" value={address} onChange={(e) => setAddress(e.target.value)} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="addr-locality">Locality / area</Label>
            <Input id="addr-locality" className="mt-1.5 h-11" placeholder="e.g. Rajbagh" value={locality} onChange={(e) => setLocality(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="addr-pin">PIN code</Label>
            <Input id="addr-pin" className="mt-1.5 h-11" inputMode="numeric" maxLength={6} placeholder="6 digits" value={pinCode} onChange={(e) => setPinCode(e.target.value.replace(/\D/g, ""))} />
          </div>
        </div>
        <div>
          <Label htmlFor="addr-landmark">Landmark (optional)</Label>
          <Input id="addr-landmark" className="mt-1.5 h-11" value={landmark} onChange={(e) => setLandmark(e.target.value)} />
        </div>
        <div>
          <Button type="button" variant="secondary" className="h-11 w-full rounded-full" onClick={locate} disabled={locating}>
            <LocateFixed />
            {locating ? "Finding you…" : location ? "Update location" : "Use my current location"}
          </Button>
          {location && !outside ? (
            <p className="mt-2 flex items-center gap-1.5 rounded-xl bg-success-soft px-3 py-2 text-sm font-semibold text-success"><CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />Location saved — inside our delivery area.</p>
          ) : null}
          {outside ? (
            <p className="mt-2 text-sm text-destructive">
              This location is outside Srinagar. We only deliver inside Srinagar.
            </p>
          ) : null}
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <div className="flex gap-2">
          <Button type="submit" className="h-12 flex-1 rounded-full text-base" disabled={save.isPending || outside}>
            {editingId ? "Save changes" : "Save address"}
          </Button>
          {editingId ? (
            <Button type="button" variant="outline" className="h-12 rounded-full" onClick={clear}>
              Cancel
            </Button>
          ) : null}
        </div>
      </form>
      </div>
    </div>
  );
}
