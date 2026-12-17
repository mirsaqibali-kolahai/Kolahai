import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { MapPin, Pencil, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/empty-state";
import { PageBanner } from "@/components/page-banner";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LocationPicker, type PickedLocation } from "@/components/location-picker";
import { supabase } from "@/integrations/supabase/client";
import { myAddressesQuery, savedPlace } from "@/lib/address-queries";
import { addressLabelSchema, formatFullAddress, landmarkSchema } from "@/lib/address-schema";
import { zoneMapQuery } from "@/lib/delivery-queries";
import { requireArea } from "@/lib/role-guard";
import type { TablesInsert } from "@/integrations/supabase/types";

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
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(myAddressesQuery(context.userId)), context.queryClient.ensureQueryData(zoneMapQuery)]),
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
  const [landmark, setLandmark] = useState("");
  // The confirmed map pin with the address Google Maps returned for it.
  const [place, setPlace] = useState<PickedLocation | null>(null);
  const [picking, setPicking] = useState(true);
  const [error, setError] = useState("");

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["addresses"] });

  function clear() {
    setEditingId(null);
    setLabel("");
    setLandmark("");
    setPlace(null);
    setPicking(true);
    setError("");
  }

  const save = useMutation({
    mutationFn: async (row: TablesInsert<"addresses">) => {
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

  function submit(e: FormEvent) {
    e.preventDefault();
    const name = addressLabelSchema.safeParse(label);
    if (!name.success) {
      setError(name.error.issues[0]?.message ?? "Give this address a name.");
      return;
    }
    if (!place) {
      setPicking(true);
      setError("Choose the location on the map and confirm it.");
      return;
    }
    setError("");
    save.mutate({
      label: name.data,
      landmark: landmarkSchema.catch("").parse(landmark),
      // The readable address and the pin are always saved together.
      address: place.address,
      locality: place.locality,
      city: place.city,
      pin_code: place.pinCode,
      formatted_address: place.formattedAddress,
      place_id: place.placeId,
      address_components: place.components,
      lat: place.lat,
      lng: place.lng,
    });
  }

  return (
    <div>
      <PageBanner icon={MapPin} title="My addresses" text="Each address is an exact map pin with its Google Maps address." />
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
                  {a.landmark ? <span className="text-muted-foreground"> · {a.landmark}</span> : null}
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
                    setLandmark(a.landmark);
                    setPlace(savedPlace(a));
                    setPicking(false);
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
        {place && !picking ? (
          <div>
            <p className="text-sm font-medium">Location</p>
            <p className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2.5 rounded-2xl bg-secondary/60 p-3.5">
              <MapPin className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
              <span data-testid="picked-address" className="min-w-0 font-semibold">{formatFullAddress({ address: place.address, locality: place.locality, pin_code: place.pinCode })}</span>
            </p>
            <Button type="button" variant="secondary" className="mt-2 h-11 w-full rounded-full" onClick={() => setPicking(true)}><Pencil />Change location</Button>
          </div>
        ) : (
          <LocationPicker
            key={editingId ?? "new"}
            initial={place ? { lat: place.lat, lng: place.lng } : null}
            onConfirm={(next) => { setPlace(next); setPicking(false); setError(""); }}
            {...(place ? { onCancel: () => setPicking(false), cancelLabel: "Keep current location" } : {})}
          />
        )}
        <div>
          <Label htmlFor="addr-landmark">House / flat number or landmark (optional)</Label>
          <Input id="addr-landmark" className="mt-1.5 h-11" maxLength={120} value={landmark} onChange={(e) => setLandmark(e.target.value)} />
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <div className="flex gap-2">
          <Button type="submit" className="h-12 flex-1 rounded-full text-base" disabled={save.isPending}>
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
