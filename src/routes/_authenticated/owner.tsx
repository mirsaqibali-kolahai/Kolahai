import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2, RefreshCw } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { formatFullAddress } from "@/lib/address-schema";
import { RouteError, RouteNotFound } from "@/components/route-states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { allOrdersQuery, driversQuery } from "@/lib/order-queries";
import { requireArea } from "@/lib/role-guard";
import { CycleDetail, CycleHeader, CycleHistory, LiveOperations } from "@/components/cycle-dashboard";
import { cycleClockQuery, cycleOrdersQuery, cycleSummariesQuery } from "@/lib/cycle-queries";
import { UNDATED_CYCLE, cycleFromParam } from "@/lib/delivery-cycles";
import { OrderAlerts } from "@/components/order-alerts";
import { DeliverySetup } from "@/components/delivery-setup";
import { DeliveryHolidays } from "@/components/delivery-holidays";
import { deliveryHolidaysQuery } from "@/lib/holiday-queries";
import { BusinessApprovals } from "@/components/business-approvals";
import { businessApprovalsQuery } from "@/lib/business-approval-queries";
import { DeliveryZones, DriverZoneSelect } from "@/components/delivery-zones";
import { BusinessSettings, NewJarPriceSettings, ReportManager } from "@/components/business-admin";
import { useServerFn } from "@tanstack/react-start";
import { authorizeDriver } from "@/lib/profile.functions";
import { customerNumbersQuery, waterQualityReportsQuery } from "@/lib/profile-queries";
import { CriticalAlerts, PaymentMonitor, SystemHealth } from "@/components/system-health";
import { onlinePaymentOrdersQuery, paymentOverviewQuery } from "@/lib/payment-queries";
import { deliverySettingsQuery, deliveryBatchesQuery, deliveryZonesQuery, vehicleSettingsQuery } from "@/lib/delivery-queries";

const VIEWS = [
  { id: "live", label: "Live Operations" },
  { id: "history", label: "Delivery Cycle History" },
  { id: "health", label: "System health" },
  { id: "payments", label: "Payments" },
  { id: "drivers", label: "Drivers" },
  { id: "zones", label: "Delivery zones" },
  { id: "holidays", label: "Holidays" },
  { id: "customers", label: "Customers" },
  { id: "approvals", label: "Business Account Approvals" },
  { id: "delivery setup", label: "Delivery setup" },
  { id: "lab reports", label: "Lab reports" },
  { id: "settings", label: "Settings" },
] as const;

export const Route = createFileRoute("/_authenticated/owner")({
  // No view opens the live cycle; `cycle` is one delivery date (or the undated group) chosen from the history.
  validateSearch: (search: Record<string, unknown>): { view?: string; cycle?: string } => {
    const view = search["view"];
    const cycle = search["cycle"];
    return {
      ...(typeof view === "string" && VIEWS.some((v) => v.id === view) && view !== "live" ? { view } : {}),
      ...(typeof cycle === "string" && (/^\d{4}-\d{2}-\d{2}$/.test(cycle) || cycle === UNDATED_CYCLE) ? { cycle } : {}),
    };
  },
  loaderDeps: ({ search }) => ({ cycle: search.cycle }),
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
  loader: async ({ context, deps }) => {
    const clock = await context.queryClient.fetchQuery(cycleClockQuery);
    await Promise.all([
    context.queryClient.ensureQueryData(cycleSummariesQuery),
    context.queryClient.ensureQueryData(cycleOrdersQuery(deps.cycle ? cycleFromParam(deps.cycle) : clock.activeDate)),
    context.queryClient.ensureQueryData(allOrdersQuery),
    context.queryClient.ensureQueryData(driversQuery),
    context.queryClient.ensureQueryData(deliverySettingsQuery),
    context.queryClient.ensureQueryData(deliveryBatchesQuery),
    context.queryClient.ensureQueryData(vehicleSettingsQuery),
    context.queryClient.ensureQueryData(deliveryZonesQuery),
    context.queryClient.ensureQueryData(deliveryHolidaysQuery(clock.today)),
    context.queryClient.ensureQueryData(waterQualityReportsQuery),
    context.queryClient.ensureQueryData(paymentOverviewQuery),
    context.queryClient.ensureQueryData(onlinePaymentOrdersQuery),
    context.queryClient.ensureQueryData(businessApprovalsQuery),
    ]);
  },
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
  const search = Route.useSearch();
  const { data: clock } = useSuspenseQuery(cycleClockQuery);
  // A chosen cycle that turns out to be the current one is simply the live view.
  const chosen = search.cycle && search.cycle !== clock.activeDate ? search.cycle : undefined;
  const view = chosen ? "history" : search.view ?? "live";
  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["orders"] }),
    queryClient.invalidateQueries({ queryKey: ["drivers"] }),
    queryClient.invalidateQueries({ queryKey: ["driver-vehicles"] }),
    queryClient.invalidateQueries({ queryKey: ["delivery-batches"] }),
    queryClient.invalidateQueries({ queryKey: ["delivery-zones"] }),
    queryClient.invalidateQueries({ queryKey: ["delivery-cycle-clock"] }),
    queryClient.invalidateQueries({ queryKey: ["delivery-holidays"] }),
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
  const customers = [...new Map(list.map((o) => [o.customer_id, o])).values()];
  const { data: customerNumbers } = useQuery({ ...customerNumbersQuery(customers.map((o) => o.customer_id)), enabled: view === "customers" && customers.length > 0 });
  return (
    <div className="pt-2">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">Admin dashboard</h1>
        <Button variant="outline" size="icon" aria-label="Refresh dashboard" onClick={() => void refresh()}><RefreshCw /></Button>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">One delivery cycle at a time · Srinagar</p>
      <OrderAlerts />
      <CycleHeader />
      <CriticalAlerts />
      <div className="mt-6 flex flex-wrap gap-2 border-b border-border pb-3" role="tablist" aria-label="Admin sections">
        {VIEWS.map((v) => <Button key={v.id} asChild role="tab" aria-selected={view === v.id} variant={view === v.id ? "default" : "ghost"}><Link to="/owner" search={v.id === "live" ? {} : { view: v.id }}>{v.label}</Link></Button>)}
      </div>
      {view === "live" ? <section className="mt-5"><LiveOperations /></section> : null}
      {view === "history" ? <section className="mt-5">{chosen ? <CycleDetail key={chosen} date={cycleFromParam(chosen)} /> : <CycleHistory />}</section> : null}
      {view === "health" ? <section className="mt-5"><SystemHealth /></section> : null}
      {view === "payments" ? <section className="mt-5"><PaymentMonitor /></section> : null}
      {view === "lab reports" ? <section className="mt-5"><ReportManager /></section> : null}
      {view === "settings" ? <section className="mt-5"><div className="space-y-8"><NewJarPriceSettings /><BusinessSettings /></div></section> : null}
      {view === "zones" ? <section className="mt-5"><DeliveryZones /></section> : null}
      {view === "holidays" ? <section className="mt-5"><DeliveryHolidays /></section> : null}
      {view === "approvals" ? <section className="mt-5"><BusinessApprovals /></section> : null}
      {view === "delivery setup" ? <section className="mt-5"><DeliverySetup /></section> : null}
      {view === "drivers" ? <section className="mt-5">
        <h2 className="text-lg font-semibold">Approved drivers</h2>
        <p className="text-sm text-muted-foreground">Daily routes use the factory location and each vehicle's saved jar capacity. Choose a delivery zone for a driver to activate that zone: all its orders go to this driver, up to the vehicle's capacity each day.</p>
        <form onSubmit={submit} className="mt-3 space-y-3"><div><Label htmlFor="driver-email">Driver's email</Label><Input id="driver-email" type="email" required className="mt-1.5 h-11" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="driver@example.com" /></div><div><Label htmlFor="driver-password">Temporary password</Label><Input id="driver-password" type="password" autoComplete="new-password" minLength={8} maxLength={72} className="mt-1.5 h-11" value={password} onChange={(e) => setPassword(e.target.value)} /><p className="mt-1 text-xs text-muted-foreground">At least 8 characters. Creates the driver's login; leave empty if the driver already has an account. The driver can change it later from the login page with "Forgot password?".</p></div><Button type="submit" className="h-11" disabled={add.isPending}>{add.isPending ? "Adding…" : "Add driver"}</Button></form>
        <ul className="mt-3 flex flex-col gap-2">{drivers.map((d) => <li key={d.email} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-border bg-card px-4 py-2"><div className="min-w-0"><p className="truncate text-sm">{d.email}</p><p className="text-xs text-muted-foreground">{d.userId ? "Ready for deliveries" : "Waiting for first sign-in"}</p><div className="mt-2"><DriverZoneSelect email={d.email} /></div></div><Button variant="ghost" size="icon" aria-label={`Remove ${d.email}`} disabled={remove.isPending} onClick={() => remove.mutate(d.email)}><Trash2 /></Button></li>)}</ul>
        {drivers.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">Add a driver to start assigning deliveries.</p> : null}
      </section> : null}
      {view === "customers" ? <section className="mt-5"><h2 className="text-lg font-semibold">Customers with orders</h2><p className="text-sm text-muted-foreground">From the latest 100 orders.</p><ul className="mt-3 space-y-3">{customers.map((o) => <li key={o.customer_id} className="rounded-lg border border-border bg-card p-4"><p className="font-semibold">{o.customer_name}</p>{customerNumbers?.[o.customer_id] ? <p className="text-sm">Customer ID: <span className="font-medium">{customerNumbers[o.customer_id]}</span></p> : null}<a className="text-sm text-primary" href={`tel:+91${o.phone}`}>{o.phone}</a><p className="text-sm text-muted-foreground">{formatFullAddress(o)}</p><p className="mt-2 text-sm">{list.filter((r) => r.customer_id === o.customer_id).length} orders</p></li>)}</ul></section> : null}
    </div>
  );
}
