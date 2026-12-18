import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Order } from "@/components/order-card";
import { describeJars, emptiesExpected } from "@/lib/order-jars";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Check, Factory, Navigation, Phone, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { OrderCard } from "@/components/order-card";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { requireArea } from "@/lib/role-guard";
import { supabase } from "@/integrations/supabase/client";
import { deliveryOrdersQuery } from "@/lib/order-queries";
import { savedDriverRoutesQuery } from "@/lib/delivery-queries";
import { formatRupees } from "@/lib/pricing";
import { amountDuePaise } from "@/lib/payments";
import { formatFullAddress } from "@/lib/address-schema";
import { routeNavigationUrl, stopNavigationUrl } from "@/lib/route";
import { formatDeliveryDate, localDeliveryDate } from "@/lib/delivery-planner";

export const Route = createFileRoute("/_authenticated/deliveries")({
  head: () => ({ meta: [
    { title: "My delivery route — Kolahai" },
    { name: "description", content: "Your saved Kolahai delivery route, starting at the factory in Srinagar." },
    { property: "og:title", content: "My delivery route — Kolahai" },
    { property: "og:description", content: "Your saved Kolahai delivery route, starting at the factory in Srinagar." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  beforeLoad: ({ context }) => requireArea(context.queryClient, context.userId, "driver"),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(deliveryOrdersQuery(context.userId)), context.queryClient.ensureQueryData(savedDriverRoutesQuery(context.userId))]),
  component: DeliveriesPage, errorComponent: RouteError, notFoundComponent: RouteNotFound,
});

function DeliveriesPage() {
  const { userId } = Route.useRouteContext();
  const { data: orders, isFetching } = useSuspenseQuery(deliveryOrdersQuery(userId));
  const { data: savedRoutes } = useSuspenseQuery(savedDriverRoutesQuery(userId));
  const queryClient = useQueryClient();
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["orders"] }), queryClient.invalidateQueries({ queryKey: ["delivery-routes"] })]);
  const ordered = [...orders].sort((a, b) => (a.delivery_date ?? "0000").localeCompare(b.delivery_date ?? "0000") || (a.route_id ?? "").localeCompare(b.route_id ?? "") || (a.stop_sequence ?? 0) - (b.stop_sequence ?? 0) || a.created_at.localeCompare(b.created_at));
  const next = ordered[0];
  const active = savedRoutes.find((r) => r.id === next?.route_id);
  const remaining = active ? ordered.filter((o) => o.route_id === active.id) : ordered;
  const total = remaining.reduce((sum, o) => sum + amountDuePaise(o), 0);
  const jars = remaining.reduce((sum, o) => sum + o.quantity, 0);
  const factory = active ? { lat: active.factory_lat, lng: active.factory_lng } : undefined;
  const startUrl = routeNavigationUrl(remaining, factory);
  const newJars = remaining.reduce((sum, o) => sum + o.new_jar_quantity, 0);
  const empties = remaining.reduce((sum, o) => sum + emptiesExpected(o), 0);
  const deliver = useMutation({ mutationFn: async ({ id, collected }: { id: string; collected: number }) => {
    const { data, error } = await supabase.rpc("mark_delivered", { _id: id, _empties: collected });
    if (error) throw error;
    if (!data) throw new Error("This delivery changed. Refresh your route.");
  }, onSuccess: async () => { await refresh(); toast.success("Delivery completed. Next stop is ready."); }, onError: (e) => toast.error(e.message) });

  return <div className="pt-2">
    <div className="flex items-center justify-between gap-3"><h1 className="text-3xl font-bold">My deliveries</h1><Button variant="outline" size="icon" aria-label="Refresh deliveries" disabled={isFetching} onClick={() => void refresh()}><RefreshCw /></Button></div>
    <p className="mt-1 text-sm text-muted-foreground">{formatDeliveryDate(localDeliveryDate())} · Srinagar</p>
    {!next ? <section className="mt-8 border-t border-border pt-6"><Check className="size-8 text-primary" /><h2 className="mt-3 text-xl font-semibold">No deliveries remaining</h2><p className="mt-2 text-sm text-muted-foreground">Your next assigned route will appear here after daily preparation.</p></section> : <>
      <section className="mt-5 border-y border-border py-4"><dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">{([["Stops left", remaining.length], ["Filled jars to deliver", jars], ["New jars to deliver", newJars], ["Empty jars to collect", empties], ["Money to collect", formatRupees(total)]] as const).map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-xl font-bold" data-testid={label}>{value}</dd></div>)}</dl></section>
      {active && factory ? <section className="mt-4"><p className="flex items-center gap-2 text-sm font-semibold"><Factory className="size-4" />Start: {active.factory_name}</p><p className="mt-1 text-sm text-muted-foreground">Load {active.total_jars} jars · Vehicle capacity {active.capacity_jars} jars · {(active.distance_meters / 1000).toFixed(1)} km {active.distance_source === "gps_estimate" ? "GPS estimate · Follow Google Maps for roads" : "saved road route"}</p>{next.stop_sequence === 1 ? <div className="mt-3 flex flex-wrap gap-2"><Button asChild variant="outline"><a href={stopNavigationUrl(factory)} target="_blank" rel="noreferrer"><Factory />Go to factory</a></Button>{startUrl ? <Button asChild><a href={startUrl} target="_blank" rel="noreferrer"><Navigation />Start saved route</a></Button> : null}</div> : null}</section> : null}
      <section className="mt-6"><h2 className="mb-3 text-lg font-semibold">Next delivery{next.stop_sequence ? ` · Stop ${next.stop_sequence}` : ""}</h2><OrderCard order={next} showCustomer>
        <Button asChild className="h-12 w-full text-base"><a href={stopNavigationUrl(next)} target="_blank" rel="noreferrer"><Navigation />Navigate to customer</a></Button>
        <Button asChild variant="outline" className="h-11 flex-1"><a href={`tel:+91${next.phone}`}><Phone />Call customer</a></Button>
        <CompleteDelivery key={next.id} order={next} pending={deliver.isPending} onConfirm={(collected) => deliver.mutate({ id: next.id, collected })} />
      </OrderCard></section>
      {remaining.length > 1 ? <section className="mt-6"><h2 className="text-lg font-semibold">Coming next</h2><ol className="mt-3 divide-y divide-border">{remaining.slice(1).map((o, i) => <li key={o.id} className="flex gap-3 py-3"><span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-bold text-secondary-foreground">{o.stop_sequence ?? i + 2}</span><div className="min-w-0"><p className="text-xs font-bold text-primary">{o.order_number}</p><p className="break-words font-semibold">{o.customer_name}</p><p className="text-sm text-muted-foreground">{formatFullAddress(o)}{o.landmark ? ` · near ${o.landmark}` : ""}</p><p className="mt-1 text-sm">{describeJars(o)} · collect {emptiesExpected(o)} empty · {o.payment_status === "paid" ? "paid online, collect ₹0" : formatRupees(amountDuePaise(o))}</p></div></li>)}</ol></section> : null}
    </>}
  </div>;
}

/** The driver confirms the delivery and records how many empty jars actually came back. */
function CompleteDelivery({ order, pending, onConfirm }: { order: Order; pending: boolean; onConfirm: (collected: number) => void }) {
  const expected = emptiesExpected(order);
  const [collected, setCollected] = useState(String(expected));
  const count = collected === "" ? null : Number(collected);
  const valid = count !== null && Number.isInteger(count) && count >= 0 && count <= 100;
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild><Button disabled={pending} className="h-11 flex-1"><Check />Mark delivery completed</Button></AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Complete delivery</AlertDialogTitle>
          <AlertDialogDescription>{describeJars(order)} delivered to {order.customer_name}{order.payment_status === "paid" ? ". Already paid online — collect no money." : ` and ${formatRupees(amountDuePaise(order))} collected?`}</AlertDialogDescription>
        </AlertDialogHeader>
        <div>
          <Label htmlFor="empties-collected">Empty jars collected</Label>
          <Input id="empties-collected" className="mt-1.5 h-12 text-lg" inputMode="numeric" maxLength={3} value={collected} onChange={(e) => setCollected(e.target.value.replace(/\D/g, ""))} />
          <p className="mt-1 text-sm text-muted-foreground">Expected: {expected}. Enter the number you actually took back.</p>
          {!valid ? <p className="mt-1 text-sm text-destructive">Enter how many empty jars you collected (0 if none).</p> : null}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Not yet</AlertDialogCancel>
          <AlertDialogAction disabled={!valid} onClick={() => { if (valid) onConfirm(count); }}>Confirm delivery</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
