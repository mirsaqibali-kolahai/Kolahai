import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { Navigation, Trash2, RefreshCw } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { formatFullAddress } from "@/lib/address-schema";
import { stopNavigationUrl } from "@/lib/route";
import { OrderCard, type Order } from "@/components/order-card";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { allOrdersQuery, driversQuery, type Driver } from "@/lib/order-queries";
import { formatRupees } from "@/lib/pricing";
import { requireArea } from "@/lib/role-guard";
import { OrderExport } from "@/components/order-export";
import { DeliverySetup } from "@/components/delivery-setup";
import { BusinessSettings, ReportManager } from "@/components/business-admin";
import { useServerFn } from "@tanstack/react-start";
import { authorizeDriver } from "@/lib/profile.functions";
import { waterQualityReportsQuery } from "@/lib/profile-queries";
import { deliverySettingsQuery, deliveryBatchesQuery, vehicleSettingsQuery } from "@/lib/delivery-queries";

export const Route = createFileRoute("/_authenticated/owner")({
  head: () => ({ meta: [
    { title: "Admin dashboard — Kolahai" },
    { name: "description", content: "Manage Kolahai orders, customers and approved drivers." },
    { property: "og:title", content: "Admin dashboard — Kolahai" },
    { property: "og:description", content: "Manage Kolahai orders, customers and approved drivers." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" },
  ] }),
  beforeLoad: ({ context }) => requireArea(context.queryClient, context.userId, "admin"),
  loader: ({ context }) => Promise.all([
    context.queryClient.ensureQueryData(allOrdersQuery),
    context.queryClient.ensureQueryData(driversQuery),
    context.queryClient.ensureQueryData(deliverySettingsQuery),
    context.queryClient.ensureQueryData(deliveryBatchesQuery),
    context.queryClient.ensureQueryData(vehicleSettingsQuery),
    context.queryClient.ensureQueryData(waterQualityReportsQuery),
  ]),
  component: OwnerDashboard,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function OwnerDashboard() {
  const queryClient = useQueryClient();
  const { data: list } = useSuspenseQuery(allOrdersQuery);
  const { data: drivers } = useSuspenseQuery(driversQuery);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const authorize = useServerFn(authorizeDriver);
  const [view, setView] = useState("orders");
  const [filter, setFilter] = useState("all");
  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["orders"] }),
    queryClient.invalidateQueries({ queryKey: ["drivers"] }),
    queryClient.invalidateQueries({ queryKey: ["driver-vehicles"] }),
    queryClient.invalidateQueries({ queryKey: ["delivery-batches"] }),
  ]);
  const add = useMutation({
    mutationFn: async (value: { email: string; password: string }) => {
      const result = await authorize({ data: value });
      if (!result.ok) throw new Error(result.error);
      return result.message;
    },
    onSuccess: async (message) => { setEmail(""); setPassword(""); await refresh(); toast.success(message); },
    onError: (e) => toast.error(e.message || "Couldn't add the driver. Check the details and try again."),
  });
  const remove = useMutation({
    mutationFn: async (value: string) => {
      const { error } = await supabase.rpc("remove_driver", { _email: value });
      if (error) throw error;
    },
    onSuccess: async () => { await refresh(); toast.success("Driver removed. Open orders reassigned where possible."); },
    onError: () => toast.error("Couldn't remove the driver."),
  });
  function submit(e: FormEvent) { e.preventDefault(); if (email.trim()) add.mutate({ email: email.trim(), password }); }
  const count = (status: string) => list.filter((o) => o.status === status).length;
  const collected = list.filter((o) => o.status === "delivered").reduce((sum, o) => sum + o.total_paise, 0);
  const stats = [
    { label: "Waiting", value: String(count("placed")) },
    { label: "On the way", value: String(count("out_for_delivery")) },
    { label: "Delivered", value: String(count("delivered")) },
    { label: "Collected", value: formatRupees(collected) },
  ];
  const customers = [...new Map(list.map((o) => [o.customer_id, o])).values()];
  return (
    <div className="pt-2">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">Admin dashboard</h1>
        <Button variant="outline" size="icon" aria-label="Refresh dashboard" onClick={() => void refresh()}><RefreshCw /></Button>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">Latest 100 orders · Srinagar</p>
      <div className="mt-4 grid grid-cols-2 gap-3">
        {stats.map((s) => <div key={s.label} className="rounded-lg border border-border bg-card p-4"><p className="text-sm text-muted-foreground">{s.label}</p><p className="font-display text-2xl font-bold">{s.value}</p></div>)}
      </div>
      <div className="mt-6 flex flex-wrap gap-2 border-b border-border pb-3" role="tablist" aria-label="Admin sections">
        {["orders", "drivers", "customers", "delivery setup", "lab reports", "settings"].map((v) => <Button key={v} role="tab" aria-selected={view === v} variant={view === v ? "default" : "ghost"} onClick={() => setView(v)} className="capitalize">{v}</Button>)}
      </div>
      {view === "lab reports" ? <section className="mt-5"><ReportManager /></section> : null}
      {view === "settings" ? <section className="mt-5"><BusinessSettings /></section> : null}
      {view === "delivery setup" ? <section className="mt-5"><DeliverySetup /></section> : null}
      {view === "orders" ? <section className="mt-5">
        <div className="mb-6"><OrderExport /></div>
        <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">All orders</h2><select aria-label="Filter orders" value={filter} onChange={(e) => setFilter(e.target.value)} className="h-10 rounded-md border border-input bg-background px-2 text-sm"><option value="all">All statuses</option><option value="placed">Waiting</option><option value="out_for_delivery">On the way</option><option value="delivered">Delivered</option><option value="cancelled">Cancelled</option></select></div>
        <div className="mt-3 flex flex-col gap-3">{list.filter((o) => filter === "all" || o.status === filter).map((o) => <AdminOrder key={o.id} order={o} drivers={drivers} refresh={refresh} />)}</div>
        {list.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No orders yet.</p> : null}
      </section> : null}
      {view === "drivers" ? <section className="mt-5">
        <h2 className="text-lg font-semibold">Approved drivers</h2>
        <p className="text-sm text-muted-foreground">Daily routes use the factory location and each vehicle's saved jar capacity.</p>
        <form onSubmit={submit} className="mt-3 space-y-3"><div><Label htmlFor="driver-email">Driver's email</Label><Input id="driver-email" type="email" required className="mt-1.5 h-11" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="driver@example.com" /></div><div><Label htmlFor="driver-password">Temporary password</Label><Input id="driver-password" type="password" autoComplete="new-password" minLength={8} maxLength={72} className="mt-1.5 h-11" value={password} onChange={(e) => setPassword(e.target.value)} /><p className="mt-1 text-xs text-muted-foreground">At least 8 characters. Creates the driver's login; leave empty if the driver already has an account. The driver can change it later from the login page with "Forgot password?".</p></div><Button type="submit" className="h-11" disabled={add.isPending}>{add.isPending ? "Adding…" : "Add driver"}</Button></form>
        <ul className="mt-3 flex flex-col gap-2">{drivers.map((d) => <li key={d.email} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-border bg-card px-4 py-2"><div className="min-w-0"><p className="truncate text-sm">{d.email}</p><p className="text-xs text-muted-foreground">{d.userId ? "Ready for deliveries" : "Waiting for first sign-in"}</p></div><Button variant="ghost" size="icon" aria-label={`Remove ${d.email}`} disabled={remove.isPending} onClick={() => remove.mutate(d.email)}><Trash2 /></Button></li>)}</ul>
        {drivers.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">Add a driver to start assigning deliveries.</p> : null}
      </section> : null}
      {view === "customers" ? <section className="mt-5"><h2 className="text-lg font-semibold">Customers with orders</h2><p className="text-sm text-muted-foreground">From the latest 100 orders.</p><ul className="mt-3 space-y-3">{customers.map((o) => <li key={o.customer_id} className="rounded-lg border border-border bg-card p-4"><p className="font-semibold">{o.customer_name}</p><a className="text-sm text-primary" href={`tel:+91${o.phone}`}>{o.phone}</a><p className="text-sm text-muted-foreground">{formatFullAddress(o)}</p><p className="mt-2 text-sm">{list.filter((r) => r.customer_id === o.customer_id).length} orders</p></li>)}</ul></section> : null}
    </div>
  );
}

function AdminOrder({ order, drivers, refresh }: { order: Order; drivers: Driver[]; refresh: () => Promise<unknown> }) {
  const [driver, setDriver] = useState(order.driver_id ?? "");
  const action = useMutation({
    mutationFn: async (kind: "assign" | "cancel" | "deliver") => {
      const result = kind === "assign"
        ? await supabase.rpc("assign_order", driver ? { _id: order.id, _driver: driver } : { _id: order.id })
        : kind === "cancel" ? await supabase.rpc("admin_cancel_order", { _id: order.id })
        : await supabase.rpc("mark_delivered", { _id: order.id });
      if (result.error) throw result.error;
      if (!result.data) throw new Error("Order already changed");
    },
    onSuccess: async () => { await refresh(); toast.success("Order updated."); },
    onError: () => toast.error("Couldn't update the order. Refresh and try again."),
  });
  const open = order.status === "placed" || order.status === "out_for_delivery";
  return <OrderCard order={order} showCustomer>
    <p className="w-full text-xs text-muted-foreground">Driver: {drivers.find((d) => d.userId === order.driver_id)?.email ?? (order.driver_id ? "Previously assigned account" : "Waiting for an available driver")}</p>
    <Button asChild size="sm" variant="outline"><a href={stopNavigationUrl(order)} target="_blank" rel="noreferrer"><Navigation />Open location in Maps</a></Button>
    {open ? <>
      {!order.delivery_date ? <><select aria-label={`Assign driver for ${order.customer_name}`} value={driver} onChange={(e) => setDriver(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm"><option value="">Return to waiting</option>{drivers.filter((d) => d.userId).map((d) => <option key={d.email} value={d.userId ?? ""}>{d.email}</option>)}</select>
      <Button size="sm" disabled={action.isPending} onClick={() => action.mutate("assign")}>Assign driver</Button></> : <p className="w-full text-xs text-muted-foreground">{order.route_id ? `Saved route · Stop ${order.stop_sequence}` : "Queued for daily route preparation"}</p>}
      <Button size="sm" variant="outline" disabled={action.isPending} onClick={() => action.mutate("cancel")}>Cancel order</Button>
      {order.status === "out_for_delivery" ? <Button size="sm" variant="secondary" disabled={action.isPending} onClick={() => action.mutate("deliver")}>Delivered &amp; paid</Button> : null}
    </> : null}
  </OrderCard>;
}
