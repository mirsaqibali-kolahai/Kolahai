import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { LocateFixed, Route as RouteIcon, Save } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { deliverySettingsQuery, deliveryBatchesQuery, vehicleSettingsQuery } from "@/lib/delivery-queries";
import { prepareDeliveryRoutes } from "@/lib/delivery.functions";
import { formatDeliveryDate } from "@/lib/delivery-planner";
import { getCurrentPosition } from "@/lib/geo";
import { isInSrinagar } from "@/lib/srinagar";
import { supabase } from "@/integrations/supabase/client";

export function DeliverySetup() {
  const { data: settings } = useSuspenseQuery(deliverySettingsQuery);
  const { data: batches } = useSuspenseQuery(deliveryBatchesQuery);
  const { data: vehicles } = useSuspenseQuery(vehicleSettingsQuery);
  const queryClient = useQueryClient();
  const [cutoff, setCutoff] = useState(settings.cutoff_time.slice(0, 5));
  const [name, setName] = useState(settings.factory_name);
  const [lat, setLat] = useState(settings.factory_lat?.toString() ?? "");
  const [lng, setLng] = useState(settings.factory_lng?.toString() ?? "");
  const [locating, setLocating] = useState(false);
  const prepare = useServerFn(prepareDeliveryRoutes);
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["delivery-settings"] }), queryClient.invalidateQueries({ queryKey: ["delivery-batches"] }), queryClient.invalidateQueries({ queryKey: ["orders"] }), queryClient.invalidateQueries({ queryKey: ["delivery-routes"] })]);
  const save = useMutation({ mutationFn: async () => {
    if (!lat || !lng || !isInSrinagar(Number(lat), Number(lng))) throw new Error("Enter the factory's GPS coordinates inside Srinagar.");
    const { error } = await supabase.rpc("save_delivery_settings", { _cutoff: `${cutoff}:00`, _name: name, _lat: Number(lat), _lng: Number(lng) });
    if (error) throw new Error(error.message);
  }, onSuccess: async () => { await refresh(); toast.success("Delivery settings saved."); }, onError: (e) => toast.error(e.message) });
  const generate = useMutation({ mutationFn: () => prepare(), onSuccess: async (r) => { await refresh(); toast.success(r.message); }, onError: async (e) => { await refresh(); toast.error(e.message); } });
  async function locate() {
    setLocating(true);
    try { const point = await getCurrentPosition(); setLat(String(point.lat)); setLng(String(point.lng)); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't get factory location."); }
    finally { setLocating(false); }
  }
  return <div className="space-y-8">
    <section>
      <h2 className="text-lg font-semibold">Factory & delivery cycle</h2>
      <p className="mt-1 text-sm text-muted-foreground">Srinagar time · Route preparation starts daily at 12:00 midnight, within about 10 seconds. Orders at or after cutoff enter the following cycle.</p>
      <form className="mt-4 space-y-4" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(); }}>
        <div><Label htmlFor="factory-name">Factory name</Label><Input id="factory-name" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} className="mt-1.5" /></div>
        <div><Label htmlFor="cutoff-time">Daily order cutoff</Label><Input id="cutoff-time" type="time" required value={cutoff} onChange={(e) => setCutoff(e.target.value)} className="mt-1.5" /></div>
        <div className="grid grid-cols-2 gap-3"><div><Label htmlFor="factory-lat">Factory latitude</Label><Input id="factory-lat" required type="number" step="any" min="33.95" max="34.25" value={lat} onChange={(e) => setLat(e.target.value)} className="mt-1.5" /></div><div><Label htmlFor="factory-lng">Factory longitude</Label><Input id="factory-lng" required type="number" step="any" min="74.65" max="75" value={lng} onChange={(e) => setLng(e.target.value)} className="mt-1.5" /></div></div>
        <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" disabled={locating} onClick={() => void locate()}><LocateFixed />{locating ? "Finding location…" : "Use my location at factory"}</Button><Button type="submit" disabled={save.isPending}><Save />Save settings</Button></div>
      </form>
    </section>
    <section><h2 className="text-lg font-semibold">Driver vehicles</h2><div className="mt-3 space-y-3">{vehicles.map((v) => <VehicleEditor key={v.email} vehicle={v} />)}</div>{!vehicles.length ? <p className="mt-2 text-sm text-muted-foreground">Add approved drivers in the Drivers section, then save each vehicle's jar capacity.</p> : null}</section>
    <section><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Delivery batches</h2><Button disabled={generate.isPending || settings.factory_lat == null} onClick={() => generate.mutate()}><RouteIcon />{generate.isPending ? "Preparing routes…" : "Prepare today's routes"}</Button></div><p className="mt-2 text-sm text-muted-foreground">Waiting orders carry into the next cycle if capacity is full. Existing saved routes stay unchanged.</p><div className="mt-3 space-y-3">{batches.map((b) => <article key={b.delivery_date} className="rounded-lg border border-border bg-card p-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold">{formatDeliveryDate(b.delivery_date)}</h3><span className="text-sm capitalize text-primary">{b.status}</span></div><p className="mt-1 text-sm">{b.unassigned_count} waiting orders</p>{b.error ? <p className="mt-2 text-sm text-destructive">{b.error}</p> : null}</article>)}</div>{!batches.length ? <p className="mt-3 text-sm text-muted-foreground">No delivery batches prepared yet.</p> : null}</section>
  </div>;
}

function VehicleEditor({ vehicle }: { vehicle: { email: string; capacity_jars: number | null; available: boolean } }) {
  const [capacity, setCapacity] = useState(vehicle.capacity_jars?.toString() ?? "");
  const [available, setAvailable] = useState(vehicle.available);
  const queryClient = useQueryClient();
  const save = useMutation({ mutationFn: async () => {
    const { error } = await supabase.rpc("save_driver_vehicle", { _email: vehicle.email, _capacity: Number(capacity), _available: available });
    if (error) throw new Error(error.message);
  }, onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["driver-vehicles"] }); toast.success("Vehicle saved."); }, onError: (e) => toast.error(e.message) });
  return <form className="space-y-3 rounded-lg border border-border bg-card p-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}><p className="break-all font-semibold">{vehicle.email}</p><div className="flex items-end gap-3"><div className="min-w-0 flex-1"><Label htmlFor={`capacity-${vehicle.email}`}>Vehicle capacity (jars)</Label><Input id={`capacity-${vehicle.email}`} required min={1} max={500} type="number" value={capacity} onChange={(e) => setCapacity(e.target.value)} className="mt-1.5" /></div><Button type="submit" size="icon" aria-label={`Save vehicle for ${vehicle.email}`} disabled={save.isPending}><Save /></Button></div><div className="flex items-center gap-2"><Switch id={`available-${vehicle.email}`} checked={available} onCheckedChange={setAvailable} /><Label htmlFor={`available-${vehicle.email}`}>Available for delivery</Label></div></form>;
}