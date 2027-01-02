import { useMutation, useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ChevronRight, Lock, Navigation } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { OrderCard, type Order } from "@/components/order-card";
import { OrderExport } from "@/components/order-export";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { cycleClockQuery, cycleOrdersQuery, cycleSummariesQuery } from "@/lib/cycle-queries";
import { customerNumbersQuery } from "@/lib/profile-queries";
import { cycleParam, cyclePhase, emptyCycle, formatCountdown, isCycleReadOnly, nextDeliveryDate, pendingDelivery, type CyclePhase, type CycleSummary } from "@/lib/delivery-cycles";
import { addDays, formatDeliveryDate, formatLongDeliveryDate } from "@/lib/delivery-planner";
import { deliverySettingsQuery } from "@/lib/delivery-queries";
import { driversQuery, type Driver } from "@/lib/order-queries";
import { stopNavigationUrl } from "@/lib/route";
import { formatRupees } from "@/lib/pricing";
import { refundCancelledOrder } from "@/lib/payments.functions";
import { useServerFn } from "@tanstack/react-start";

const PHASE_LABEL: Record<CyclePhase, string> = {
  active: "Current cycle · taking orders",
  upcoming: "Booked ahead",
  delivering: "Closed · delivery in progress",
  past: "Completed · read-only",
  undated: "Earlier orders · no delivery date",
};

function cycleTitle(date: string | null): string {
  return date ? formatDeliveryDate(date) : "Orders without a delivery date";
}

/** Refreshes every order view when any order is created or changes, without a page reload. */
export function useOrdersLive(onBooked?: (row: Record<string, unknown>) => void) {
  const queryClient = useQueryClient();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let joined = false;
    // A burst of changes (a route being saved) triggers one refresh.
    const ring = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void queryClient.invalidateQueries({ queryKey: ["orders"] }), 400);
    };
    const channel = supabase
      .channel(`admin-orders-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "orders" }, (payload) => { onBooked?.(payload.new); ring(); })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "orders" }, ring)
      .subscribe((status) => {
        // Changes missed while disconnected are not replayed, so refresh after a reconnect.
        if (status !== "SUBSCRIBED") return;
        if (joined) ring();
        joined = true;
      });
    // Safety net: a change in the first seconds after connecting can be missed, so also refresh once a minute while the tab is visible.
    const poll = setInterval(() => { if (document.visibilityState === "visible") ring(); }, 60_000);
    return () => {
      clearTimeout(timer);
      clearInterval(poll);
      void supabase.removeChannel(channel);
    };
  }, [queryClient, onBooked]);
}

/** Milliseconds until the active cycle closes, on the database clock; asks for the next cycle the moment it reaches zero. */
function useCutoffCountdown(closesAt: number, offsetMs: number): number {
  const queryClient = useQueryClient();
  const [now, setNow] = useState(() => Date.now());
  const lastAsked = useRef(0);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const remaining = closesAt - (now + offsetMs);
  useEffect(() => {
    if (remaining > 0 || now - lastAsked.current < 3000) return;
    lastAsked.current = now;
    void queryClient.invalidateQueries({ queryKey: ["delivery-cycle-clock"] });
    void queryClient.invalidateQueries({ queryKey: ["orders"] });
    void queryClient.invalidateQueries({ queryKey: ["delivery-availability"] });
  }, [remaining, now, queryClient]);
  return Math.max(0, remaining);
}

export function CycleHeader() {
  const { data: clock } = useSuspenseQuery(cycleClockQuery);
  const { data: cycles } = useSuspenseQuery(cycleSummariesQuery);
  const { data: settings } = useSuspenseQuery(deliverySettingsQuery);
  const remaining = useCutoffCountdown(clock.closesAt, clock.offsetMs);
  const active = cycles.find((c) => c.date === clock.activeDate) ?? emptyCycle(clock.activeDate);
  const facts = [
    { label: "Orders in this cycle", value: String(active.total) },
    { label: "Next delivery date", value: formatDeliveryDate(nextDeliveryDate(cycles, clock.today, clock.activeDate)) },
    { label: "Cutoff in", value: formatCountdown(remaining) },
  ];
  return (
    <section aria-label="Active delivery cycle" className="mt-4 rounded-2xl bg-primary p-5 text-primary-foreground">
      <p className="text-xs font-semibold uppercase tracking-wider opacity-80">Active delivery cycle</p>
      <p className="mt-1 font-display text-2xl font-bold sm:text-3xl">{formatLongDeliveryDate(clock.activeDate)}</p>
      <p className="mt-1 text-sm opacity-80">
        Taking orders until {settings.cutoff_time.slice(0, 5)} on {formatDeliveryDate(addDays(clock.activeDate, -1))}, Srinagar time.
      </p>
      <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {facts.map((f) => (
          <div key={f.label} className="rounded-xl bg-primary-foreground/10 px-4 py-3">
            <dt className="text-xs opacity-80">{f.label}</dt>
            <dd className="font-display text-lg font-bold" data-testid={f.label}>{f.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function CycleStats({ cycle }: { cycle: CycleSummary }) {
  const stats: { label: string; value: string | number; hint: string }[] = [
    { label: "Total orders received", value: cycle.total, hint: "including cancelled" },
    { label: "Confirmed orders", value: cycle.confirmed, hint: "not cancelled" },
    { label: "Pending orders", value: cycle.scheduled, hint: "not yet sent out" },
    { label: "Cancelled orders", value: cycle.cancelled, hint: "kept in this cycle" },
    { label: "Jars ordered", value: cycle.jars, hint: "filled jars on confirmed orders" },
    { label: "New jars purchased", value: cycle.newJars, hint: "included in jars ordered" },
    { label: "Empty jars to collect", value: cycle.empties, hint: "one for every refill" },
    { label: "Pending delivery", value: pendingDelivery(cycle), hint: "not yet delivered" },
    { label: "Delivered", value: cycle.delivered, hint: "successfully delivered" },
    { label: "Payment received online", value: formatRupees(cycle.onlinePaidPaise), hint: `${cycle.onlinePaidOrders} ${cycle.onlinePaidOrders === 1 ? "order" : "orders"} paid online` },
    { label: "To collect on delivery", value: formatRupees(cycle.doorDuePaise), hint: "cash or UPI to the driver" },
    ...(cycle.refundsDue > 0 ? [{ label: "Refunds waiting", value: cycle.refundsDue, hint: "cancelled after paying online" }] : []),
  ];
  return (
    <dl className="grid grid-cols-2 gap-3">
      {stats.map((s) => (
        <div key={s.label} className="rounded-lg border border-border bg-card p-4">
          <dt className="text-sm text-muted-foreground">{s.label}</dt>
          <dd className="font-display text-2xl font-bold" data-testid={s.label}>{s.value}</dd>
          <p className="text-xs text-muted-foreground">{s.hint}</p>
        </div>
      ))}
    </dl>
  );
}

function CycleOrders({ date, readOnly }: { date: string | null; readOnly: boolean }) {
  const queryClient = useQueryClient();
  const { data: orders, isPending, isError } = useQuery(cycleOrdersQuery(date));
  const { data: drivers } = useSuspenseQuery(driversQuery);
  const { data: customerNumbers } = useQuery({ ...customerNumbersQuery((orders ?? []).map((o) => o.customer_id)), enabled: !!orders?.length });
  const [filter, setFilter] = useState("all");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["orders"] });
  const shown = (orders ?? []).filter((o) => filter === "all" || o.status === filter);
  return (
    <section>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <h2 className="text-lg font-semibold">Orders in this cycle{orders ? ` (${orders.length})` : ""}</h2>
        <select aria-label="Filter orders" value={filter} onChange={(e) => setFilter(e.target.value)} className="h-10 rounded-md border border-input bg-background px-2 text-sm">
          <option value="all">All statuses</option><option value="placed">Scheduled</option><option value="out_for_delivery">On the way</option><option value="delivered">Delivered</option><option value="cancelled">Cancelled</option>
        </select>
      </div>
      {isPending ? <p className="mt-3 text-sm text-muted-foreground">Loading orders…</p> : null}
      {isError ? <p className="mt-3 text-sm text-destructive">Couldn't load the orders. Use the refresh button to try again.</p> : null}
      {orders && orders.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No orders booked for this delivery cycle yet.</p> : null}
      {orders && orders.length > 0 && shown.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No orders with this status.</p> : null}
      <div className="mt-3 flex flex-col gap-3">
        {shown.map((o) => <AdminOrder key={o.id} order={o} customerNumber={customerNumbers?.[o.customer_id]} drivers={drivers} refresh={refresh} readOnly={readOnly} />)}
      </div>
    </section>
  );
}

function CycleLinkCard({ cycle, phase }: { cycle: CycleSummary; phase: CyclePhase }) {
  return (
    <Link to="/owner" search={{ cycle: cycleParam(cycle.date) }} className="block rounded-lg border border-border bg-card p-4 transition-colors hover:border-primary">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{cycleTitle(cycle.date)}</p>
          <p className="text-xs text-muted-foreground">{PHASE_LABEL[phase]}</p>
        </div>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
        {[["Orders", cycle.total], ["Jars", cycle.jars], ["Confirmed", cycle.confirmed], ["Cancelled", cycle.cancelled], ["Delivered", cycle.delivered], ["Pending", pendingDelivery(cycle)]].map(([label, value]) => (
          <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="font-display text-lg font-bold">{value}</dd></div>
        ))}
      </dl>
    </Link>
  );
}

/** The live view: the cycle currently taking orders, plus closed cycles still being delivered and days booked ahead. */
export function LiveOperations() {
  const { data: clock } = useSuspenseQuery(cycleClockQuery);
  const { data: cycles } = useSuspenseQuery(cycleSummariesQuery);
  const { data: settings } = useSuspenseQuery(deliverySettingsQuery);
  const active = cycles.find((c) => c.date === clock.activeDate) ?? emptyCycle(clock.activeDate);
  const others = cycles
    .map((c) => ({ cycle: c, phase: cyclePhase(c.date, clock.activeDate, clock.today) }))
    .filter(({ cycle, phase }) => phase === "delivering" || phase === "upcoming" || (phase === "undated" && pendingDelivery(cycle) > 0))
    .sort((a, b) => (a.cycle.date ?? "").localeCompare(b.cycle.date ?? ""));
  return (
    <div className="space-y-6">
      <CycleStats cycle={active} />
      {others.length ? (
        <section>
          <h2 className="text-lg font-semibold">Other open delivery days</h2>
          <p className="mt-1 text-sm text-muted-foreground">Closed cycles still being delivered, and days customers have booked ahead.</p>
          <div className="mt-3 flex flex-col gap-3">{others.map(({ cycle, phase }) => <CycleLinkCard key={cycleParam(cycle.date)} cycle={cycle} phase={phase} />)}</div>
        </section>
      ) : null}
      <OrderExport
        date={clock.activeDate}
        label="Export Today's Orders to Excel"
        warn
        note={`Orders for ${formatDeliveryDate(clock.activeDate)} can still be placed or cancelled until ${settings.cutoff_time.slice(0, 5)} on ${formatDeliveryDate(addDays(clock.activeDate, -1))}. This list is not final yet.`}
      />
      <CycleOrders date={clock.activeDate} readOnly={false} />
    </div>
  );
}

/** Every cycle that has already closed for booking, newest first. */
export function CycleHistory() {
  const { data: clock } = useSuspenseQuery(cycleClockQuery);
  const { data: cycles } = useSuspenseQuery(cycleSummariesQuery);
  const previous = cycles
    .map((c) => ({ cycle: c, phase: cyclePhase(c.date, clock.activeDate, clock.today) }))
    .filter(({ phase }) => phase === "delivering" || phase === "past" || phase === "undated");
  return (
    <section>
      <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">Delivery Cycle History</h2>
          <p className="mt-1 text-sm text-muted-foreground">Every previous delivery date, newest first. Choose one to open its orders and Excel export.</p>
        </div>
        <Button asChild variant="outline"><Link to="/owner"><ArrowLeft />Back to Current Cycle</Link></Button>
      </div>
      {previous.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No previous delivery cycles yet.</p> : null}
      <div className="mt-3 flex flex-col gap-3">{previous.map(({ cycle, phase }) => <CycleLinkCard key={cycleParam(cycle.date)} cycle={cycle} phase={phase} />)}</div>
    </section>
  );
}

/** One chosen cycle that is not the current one: its totals, orders and export. Finished cycles cannot be changed. */
export function CycleDetail({ date }: { date: string | null }) {
  const { data: clock } = useSuspenseQuery(cycleClockQuery);
  const { data: cycles } = useSuspenseQuery(cycleSummariesQuery);
  const cycle = cycles.find((c) => c.date === date) ?? emptyCycle(date);
  const phase = cyclePhase(date, clock.activeDate, clock.today);
  const readOnly = isCycleReadOnly(phase);
  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-border bg-secondary p-4 text-secondary-foreground">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{phase === "upcoming" ? "Upcoming delivery cycle" : "Previous delivery cycle"}</p>
            <h2 className="font-display text-2xl font-bold">{date ? formatLongDeliveryDate(date) : cycleTitle(date)}</h2>
            <p className="mt-1 flex items-center gap-1.5 text-sm">{readOnly ? <Lock className="size-3.5 shrink-0" /> : null}{PHASE_LABEL[phase]}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild><Link to="/owner"><ArrowLeft />Back to Current Cycle</Link></Button>
            <Button asChild variant="outline"><Link to="/owner" search={{ view: "history" }}>All cycles</Link></Button>
          </div>
        </div>
      </section>
      <CycleStats cycle={cycle} />
      <OrderExport
        date={date}
        label="Export This Cycle to Excel"
        warn={phase === "upcoming"}
        note={phase === "upcoming"
          ? "Customers can still book or cancel for this date. This list is not final yet."
          : readOnly ? "This delivery day is over. The list is a permanent record." : "Booking has closed for this date. This list is final."}
      />
      <CycleOrders date={date} readOnly={readOnly} />
    </div>
  );
}

function AdminOrder({ order, customerNumber, drivers, refresh, readOnly }: { order: Order; customerNumber: string | undefined; drivers: Driver[]; refresh: () => Promise<unknown>; readOnly: boolean }) {
  const [driver, setDriver] = useState(order.driver_id ?? "");
  const sendRefund = useServerFn(refundCancelledOrder);
  const refund = useMutation({
    mutationFn: () => sendRefund({ data: { orderId: order.id } }),
    onSuccess: async (result) => {
      await refresh();
      if (result.refunded) toast.success("Refund sent to the customer.");
      else toast.error("The refund could not be sent. Please try again.");
    },
    onError: () => toast.error("The refund could not be sent. Please try again."),
  });
  // After the night-before cutoff a cancellation needs a written reason; it is saved with the order.
  const [reasonOpen, setReasonOpen] = useState(false);
  const [reason, setReason] = useState("");
  const action = useMutation({
    mutationFn: async (kind: "assign" | "cancel" | "cancel-with-reason" | "deliver") => {
      const result = kind === "assign"
        ? await supabase.rpc("assign_order", driver ? { _id: order.id, _driver: driver } : { _id: order.id })
        : kind === "cancel" ? await supabase.rpc("admin_cancel_order", { _id: order.id })
        : kind === "cancel-with-reason" ? await supabase.rpc("admin_cancel_order_with_reason", { _id: order.id, _reason: reason.trim() })
        : await supabase.rpc("mark_delivered", { _id: order.id });
      if (result.error?.message.includes("ADMIN_CANCEL_REASON_REQUIRED")) { setReasonOpen(true); return "reason" as const; }
      if (result.error?.message.includes("WALLET_REFUND_CUTOFF_PASSED")) throw new Error("WALLET_CUTOFF");
      if (result.error) throw result.error;
      if (!result.data) throw new Error("Order already changed");
      if (kind === "cancel-with-reason") { setReasonOpen(false); setReason(""); kind = "cancel"; }
      // A cancelled order that was paid online gets its money back straight away.
      if (kind === "cancel" && order.payment_status === "paid") {
        const sent = await sendRefund({ data: { orderId: order.id } }).catch(() => ({ refunded: false }));
        if (!sent.refunded) toast.error("Order cancelled, but the refund could not be sent. Use Send refund on this order.");
      }
      return "done" as const;
    },
    onSuccess: async (outcome) => { if (outcome === "reason") return; await refresh(); toast.success("Order updated."); },
    onError: (e) => toast.error(e instanceof Error && e.message === "WALLET_CUTOFF"
      ? "This order was paid from the wallet and the cancellation time has passed, so it can no longer be cancelled."
      : "Couldn't update the order. Refresh and try again."),
  });
  const open = !readOnly && (order.status === "placed" || order.status === "out_for_delivery");
  return <OrderCard order={order} showCustomer>
    {customerNumber ? <p className="w-full text-sm">Customer ID: <span className="font-medium">{customerNumber}</span></p> : null}
    <p className="w-full text-sm">Contact: <a className="font-medium text-primary" href={`tel:+91${order.phone}`}>{order.phone}</a></p>
    <p className="w-full text-xs text-muted-foreground">Driver: {drivers.find((d) => d.userId === order.driver_id)?.email ?? (order.driver_id ? "Previously assigned account" : "Waiting for an available driver")}</p>
    <Button asChild size="sm" variant="outline"><a href={stopNavigationUrl(order)} target="_blank" rel="noreferrer"><Navigation />Open location in Maps</a></Button>
    {order.payment_status === "refund_due" ? <Button size="sm" disabled={refund.isPending} onClick={() => refund.mutate()}>{refund.isPending ? "Sending refund…" : "Send refund"}</Button> : null}
    {open ? <>
      {!order.delivery_date ? <><select aria-label={`Assign driver for ${order.customer_name}`} value={driver} onChange={(e) => setDriver(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm"><option value="">Return to waiting</option>{drivers.filter((d) => d.userId).map((d) => <option key={d.email} value={d.userId ?? ""}>{d.email}</option>)}</select>
      <Button size="sm" disabled={action.isPending} onClick={() => action.mutate("assign")}>Assign driver</Button></> : <p className="w-full text-xs text-muted-foreground">{order.route_id ? `Saved route · Stop ${order.stop_sequence}` : "Queued for daily route preparation"}</p>}
      <Button size="sm" variant="outline" disabled={action.isPending} onClick={() => action.mutate("cancel")}>Cancel order</Button>
      {order.status === "out_for_delivery" ? <Button size="sm" variant="secondary" disabled={action.isPending} onClick={() => action.mutate("deliver")}>{order.payment_status === "paid" ? "Delivered" : "Delivered & paid"}</Button> : null}
      <AlertDialog open={reasonOpen} onOpenChange={(value) => { if (!action.isPending) setReasonOpen(value); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reason for cancelling {order.order_number}</AlertDialogTitle>
            <AlertDialogDescription>The cancellation time for this delivery day has passed. Write why you are cancelling; the reason is saved with the order.</AlertDialogDescription>
          </AlertDialogHeader>
          <div><Label htmlFor={`cancel-reason-${order.id}`}>Reason</Label><Input id={`cancel-reason-${order.id}`} className="mt-1.5 h-11" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="For example: vehicle breakdown" /></div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={action.isPending}>Keep the order</AlertDialogCancel>
            <Button disabled={action.isPending || reason.trim().length < 3} onClick={() => action.mutate("cancel-with-reason")}>{action.isPending ? "Cancelling…" : "Cancel order"}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </> : null}
  </OrderCard>;
}
