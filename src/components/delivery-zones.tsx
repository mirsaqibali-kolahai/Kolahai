import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { MapPinned, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ZoneBoundaryEditor } from "@/components/zone-boundary-editor";
import { supabase } from "@/integrations/supabase/client";
import { deliveryZonesQuery, vehicleSettingsQuery } from "@/lib/delivery-queries";
import { driversQuery } from "@/lib/order-queries";
import type { Point } from "@/lib/route";
import { zoneStatus, type ZoneStatus } from "@/lib/zones";

const STATUS: Record<ZoneStatus, { label: string; tone: string }> = {
  active: { label: "Active", tone: "bg-success-soft text-success" },
  disabled: { label: "Disabled", tone: "bg-secondary text-secondary-foreground" },
  no_driver: { label: "Inactive · no driver", tone: "bg-danger-soft text-destructive" },
  driver_unavailable: { label: "Inactive · driver unavailable", tone: "bg-danger-soft text-destructive" },
};

function useZoneRefresh() {
  const queryClient = useQueryClient();
  return () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["delivery-zones"] }),
    queryClient.invalidateQueries({ queryKey: ["delivery-zone-map"] }),
    queryClient.invalidateQueries({ queryKey: ["delivery-availability"] }),
  ]);
}

/** Admin: the areas delivered to. Each zone is drawn on the map and served by one driver. */
export function DeliveryZones() {
  const { data: zones } = useSuspenseQuery(deliveryZonesQuery);
  const { data: vehicles } = useSuspenseQuery(vehicleSettingsQuery);
  const { data: drivers } = useSuspenseQuery(driversQuery);
  const refresh = useZoneRefresh();
  const [name, setName] = useState("");
  const [editor, setEditor] = useState<{ id: string | null; name: string; boundary: Point[] } | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<{ id: string; name: string } | null>(null);

  const save = useMutation({
    mutationFn: async (zone: { id: string | null; name: string; boundary: Point[] | null }) => {
      const { error } = await supabase.rpc("save_delivery_zone", {
        // The database accepts no id (a new zone) and no boundary (a rename) although the generated types mark them required.
        _id: zone.id ?? (null as unknown as string),
        _name: zone.name,
        _boundary: zone.boundary ? zone.boundary.map((p) => ({ lat: p.lat, lng: p.lng })) : (null as unknown as never[]),
      });
      if (error) throw new Error(error.message);
      return zone;
    },
    onSuccess: async (zone) => {
      await refresh();
      if (zone.id === null) setName("");
      setEditor(null);
      setRenaming(null);
      toast.success(zone.id === null ? "Zone added. Assign a driver in the Drivers section to activate it." : zone.boundary ? "Zone boundary saved." : "Zone renamed.");
    },
    onError: (e) => toast.error(e.message),
  });
  const toggle = useMutation({
    mutationFn: async (zone: { id: string; enabled: boolean }) => {
      const { error } = await supabase.rpc("set_delivery_zone_enabled", { _id: zone.id, _enabled: zone.enabled });
      if (error) throw new Error(error.message);
      return zone.enabled;
    },
    onSuccess: async (enabled) => { await refresh(); toast.success(enabled ? "Zone is active." : "Zone disabled. New orders there are not accepted."); },
    onError: (e) => toast.error(e.message),
  });
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("delete_delivery_zone", { _id: id });
      if (error) throw new Error(error.message);
    },
    onSuccess: async () => { await refresh(); setDeleting(null); toast.success("Zone deleted."); },
    onError: (e) => { setDeleting(null); toast.error(e.message); },
  });

  function startZone(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    if (zones.some((z) => z.name.toLowerCase() === trimmed.toLowerCase())) {
      toast.error("A delivery zone with this name already exists.");
      return;
    }
    setEditor({ id: null, name: trimmed, boundary: [] });
  }

  return (
    <div className="space-y-6">
      <section>
        <h2 className="text-lg font-semibold">Delivery zones</h2>
        <p className="mt-1 text-sm text-muted-foreground">Each zone is an area drawn on the map and served by one driver. A zone takes orders only while it is active, and never more jars in a day than its driver's vehicle holds.</p>
        <p data-testid="zone-mode" className="mt-3 rounded-xl bg-secondary/60 px-3.5 py-2.5 text-sm text-secondary-foreground">
          {zones.length === 0
            ? "No zones yet: orders are accepted anywhere in Srinagar, as before. Once you add your first zone, only active zones accept orders."
            : "Orders are accepted only inside active zones. Customers outside them cannot place an order."}
        </p>
        <form onSubmit={startZone} className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
          <div className="min-w-0"><Label htmlFor="zone-name">New zone name</Label><Input id="zone-name" className="mt-1.5 h-11" maxLength={60} placeholder="e.g. Srinagar Central" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <Button type="submit" className="h-11" disabled={!name.trim()}><Plus />Add new zone</Button>
        </form>
      </section>

      <ul className="space-y-3" aria-label="Delivery zones">
        {zones.map((zone) => {
          const vehicle = vehicles.find((v) => v.email === zone.driver_email);
          const status = zoneStatus(zone, vehicle ? { ...vehicle, ready: drivers.some((d) => d.email === vehicle.email && d.userId !== null) } : undefined);
          return (
            <li key={zone.id} data-testid="zone-card" className="rounded-lg border border-border bg-card p-4">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                <h3 className="min-w-0 truncate font-semibold">{zone.name}</h3>
                <span data-testid="zone-status" className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS[status].tone}`}>{STATUS[status].label}</span>
              </div>
              <p className="mt-1 text-sm break-all text-muted-foreground">
                {zone.driver_email
                  ? `Driver ${zone.driver_email}${vehicle?.capacity_jars ? ` · up to ${vehicle.capacity_jars} jars a day` : " · save the vehicle capacity in Delivery setup"}`
                  : "No driver assigned — choose this zone for a driver in the Drivers section to activate it."}
              </p>
              <p className="text-sm text-muted-foreground">{zone.boundary.length} corners on the map</p>
              {renaming?.id === zone.id ? (
                <form className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_auto] items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (renaming.name.trim()) save.mutate({ id: zone.id, name: renaming.name.trim(), boundary: null }); }}>
                  <div className="min-w-0"><Label htmlFor={`rename-${zone.id}`}>Zone name</Label><Input id={`rename-${zone.id}`} className="mt-1.5" maxLength={60} value={renaming.name} onChange={(e) => setRenaming({ id: zone.id, name: e.target.value })} /></div>
                  <Button type="submit" size="icon" aria-label="Save zone name" disabled={save.isPending}><Save /></Button>
                  <Button type="button" variant="outline" onClick={() => setRenaming(null)}>Cancel</Button>
                </form>
              ) : null}
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="flex items-center gap-2">
                  <Switch id={`zone-active-${zone.id}`} checked={zone.enabled && zone.driver_email !== null} disabled={zone.driver_email === null || toggle.isPending} onCheckedChange={(enabled) => toggle.mutate({ id: zone.id, enabled })} />
                  <Label htmlFor={`zone-active-${zone.id}`}>Active</Label>
                </div>
                <span className="grow" />
                <Button variant="outline" size="sm" onClick={() => setEditor({ id: zone.id, name: zone.name, boundary: zone.boundary })}><MapPinned />Edit boundary</Button>
                <Button variant="outline" size="sm" onClick={() => setRenaming({ id: zone.id, name: zone.name })}><Pencil />Rename</Button>
                <Button variant="outline" size="sm" onClick={() => setDeleting({ id: zone.id, name: zone.name })}><Trash2 />Delete</Button>
              </div>
            </li>
          );
        })}
      </ul>

      {editor ? (
        <ZoneBoundaryEditor
          title={editor.id === null ? `New zone: ${editor.name}` : `Boundary of ${editor.name}`}
          initial={editor.boundary}
          others={zones.filter((z) => z.id !== editor.id)}
          saving={save.isPending}
          onSave={(boundary) => save.mutate({ id: editor.id, name: editor.name, boundary })}
          onCancel={() => setEditor(null)}
        />
      ) : null}

      <AlertDialog open={deleting !== null} onOpenChange={(open) => { if (!open) setDeleting(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>Customers in this area will no longer be able to order. Past orders keep their details. To stop orders only for a while, disable the zone instead.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep zone</AlertDialogCancel>
            <AlertDialogAction disabled={remove.isPending} onClick={(e) => { e.preventDefault(); if (deleting) remove.mutate(deleting.id); }}>Delete zone</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Admin: which zone a driver serves. Choosing a zone activates it; a driver serves one zone. */
export function DriverZoneSelect({ email }: { email: string }) {
  const { data: zones } = useSuspenseQuery(deliveryZonesQuery);
  const refresh = useZoneRefresh();
  const current = zones.find((z) => z.driver_email === email);
  const assign = useMutation({
    mutationFn: async (zoneId: string | null) => {
      // The database accepts no zone (unassign) although the generated type marks it required.
      const { error } = await supabase.rpc("assign_zone_driver", { _email: email, _zone: zoneId ?? (null as unknown as string) });
      if (error) throw new Error(error.message);
      return zoneId;
    },
    onSuccess: async (zoneId) => {
      await refresh();
      toast.success(zoneId ? `${zones.find((z) => z.id === zoneId)?.name ?? "Zone"} is now active with this driver.` : "Driver removed from the zone. That zone is now inactive.");
    },
    onError: (e) => toast.error(e.message),
  });
  if (zones.length === 0) return <p className="text-xs text-muted-foreground">No delivery zones yet. Add one in the Delivery zones section to assign this driver.</p>;
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
      <Label htmlFor={`zone-for-${email}`} className="text-xs">Delivery zone</Label>
      <select id={`zone-for-${email}`} aria-label={`Delivery zone for ${email}`} className="h-10 w-full min-w-0 rounded-lg border border-input bg-card px-2 text-sm" value={current?.id ?? ""} disabled={assign.isPending} onChange={(e) => assign.mutate(e.target.value || null)}>
        <option value="">No zone</option>
        {zones.map((z) => <option key={z.id} value={z.id}>{z.name}{z.driver_email && z.driver_email !== email ? " (replaces its current driver)" : ""}</option>)}
      </select>
    </div>
  );
}
