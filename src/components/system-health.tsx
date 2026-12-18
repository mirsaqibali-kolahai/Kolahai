import { Link } from "@tanstack/react-router";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CheckCircle2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cycleClockQuery } from "@/lib/cycle-queries";
import { deliveryBatchesQuery } from "@/lib/delivery-queries";
import { prepareDeliveryRoutes } from "@/lib/delivery.functions";
import { formatLongDeliveryDate } from "@/lib/delivery-planner";
import { ONLINE_PAYMENT_LIST_LIMIT, onlinePaymentOrdersQuery, paymentOverviewQuery, type PaymentOrder } from "@/lib/payment-queries";
import { adminCheckPayment, refundCancelledOrder } from "@/lib/payments.functions";
import { formatRupees } from "@/lib/pricing";
import { PAYMENT_BUCKET_LABEL, needsReconciliation, paymentBucket, routeHealth, type RouteIssue } from "@/lib/system-health";

const STATUS_LABEL: Record<string, string> = { ready: "Ready", partial: "Partly prepared", failed: "Failed", generating: "Preparing now", pending: "Not started" };
const ISSUE_TITLE: Record<RouteIssue["kind"], string> = {
  failed: "Nightly route preparation failed",
  missed: "Nightly route preparation did not run",
  stuck: "Nightly route preparation stopped before finishing",
  waiting: "Some orders are still waiting for a route",
};

function formatMoment(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }).format(new Date(iso));
}

function useRouteHealth() {
  const { data: batches } = useSuspenseQuery(deliveryBatchesQuery);
  const { data: clock } = useSuspenseQuery(cycleClockQuery);
  return { batches, health: routeHealth(batches, clock.today, Date.now() + clock.offsetMs) };
}

/** Starts today's route preparation again. The database refuses to prepare a ready batch twice and never gives an order or a driver a second route. */
function useRetryRoutes() {
  const queryClient = useQueryClient();
  const prepare = useServerFn(prepareDeliveryRoutes);
  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["delivery-batches"] }),
    queryClient.invalidateQueries({ queryKey: ["orders"] }),
    queryClient.invalidateQueries({ queryKey: ["delivery-routes"] }),
  ]);
  return useMutation({
    mutationFn: () => prepare(),
    onSuccess: async (r) => { await refresh(); toast.success(r.message); },
    onError: async (e) => { await refresh(); toast.error(e.message || "Route preparation failed again. The reason is shown in System health."); },
  });
}

/** Shown on every admin section, only while something needs the owner's attention. */
export function CriticalAlerts() {
  const { health } = useRouteHealth();
  const { data: payments } = useSuspenseQuery(paymentOverviewQuery);
  const retry = useRetryRoutes();
  if (!health.issues.length && payments.refundDueOrders === 0) return null;
  return (
    <section className="mt-4 space-y-3" aria-label="Critical alerts">
      {health.issues.map((issue) => (
        <div key={issue.kind} role="alert" className={`rounded-2xl border-2 p-4 ${issue.critical ? "border-destructive bg-destructive/10" : "border-accent bg-accent/20"}`}>
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
            <AlertTriangle className={`mt-0.5 size-6 shrink-0 ${issue.critical ? "text-destructive" : "text-foreground"}`} aria-hidden />
            <div className="min-w-0">
              <h2 className="text-lg font-bold">{ISSUE_TITLE[issue.kind]}</h2>
              <p className="mt-1 text-sm"><span className="font-semibold">Delivery date:</span> {formatLongDeliveryDate(issue.date)}</p>
              <p className="mt-1 text-sm break-words"><span className="font-semibold">Recorded reason:</span> {issue.error}</p>
              <p className="mt-2 text-xs text-muted-foreground">No order is lost: orders without a route stay waiting, and the Excel order list for this cycle is always available in Live Operations.</p>
              {issue.retryable ? <Button className="mt-3 h-11" disabled={retry.isPending} onClick={() => retry.mutate()}><RefreshCw />{retry.isPending ? "Preparing routes…" : "Retry Route Generation"}</Button> : null}
            </div>
          </div>
        </div>
      ))}
      {payments.refundDueOrders > 0 ? (
        <div role="alert" className="rounded-2xl border-2 border-destructive bg-destructive/10 p-4">
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
            <AlertTriangle className="mt-0.5 size-6 shrink-0 text-destructive" aria-hidden />
            <div className="min-w-0">
              <h2 className="text-lg font-bold">{payments.refundDueOrders} {payments.refundDueOrders === 1 ? "refund is" : "refunds are"} waiting</h2>
              <p className="mt-1 text-sm">{formatRupees(payments.refundDuePaise)} was paid online on cancelled orders and has not gone back to the customer.</p>
              <Button asChild variant="outline" className="mt-3 h-11"><Link to="/owner" search={{ view: "payments" }}>Open Payments</Link></Button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function Tile({ label, value, hint, bad = false }: { label: string; value: string | number; hint: string; bad?: boolean }) {
  return (
    <div className={`rounded-lg border p-4 ${bad ? "border-destructive bg-destructive/10" : "border-border bg-card"}`}>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="font-display text-xl font-bold break-words" data-testid={label}>{value}</dd>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

export function SystemHealth() {
  const { batches, health } = useRouteHealth();
  const { data: payments } = useSuspenseQuery(paymentOverviewQuery);
  const { data: clock } = useSuspenseQuery(cycleClockQuery);
  const missed = health.issues.some((i) => i.kind === "missed" || i.kind === "stuck");
  const toReconcile = payments.refundDueOrders + payments.pendingOrders;
  return (
    <div className="space-y-8">
      <section aria-labelledby="health-heading">
        <div className="flex items-center gap-2">
          {health.level === "ok" && toReconcile === 0 ? <CheckCircle2 className="size-6 text-success" aria-hidden /> : <AlertTriangle className="size-6 text-destructive" aria-hidden />}
          <h2 id="health-heading" className="text-lg font-semibold">System health</h2>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">Read from the saved delivery batches and orders. Times are Srinagar time.</p>
        <dl className="mt-3 grid grid-cols-2 gap-3">
          <Tile label="Latest nightly route preparation" value={health.today ? STATUS_LABEL[health.today.status] ?? health.today.status : missed ? "Did not run" : "Not due yet"} hint={`for ${formatLongDeliveryDate(clock.today)}`} bad={health.level === "critical"} />
          <Tile label="Last successful route preparation" value={formatMoment(health.lastSuccessAt)} hint="routes saved, no order left waiting" />
          <Tile label="Failed delivery batches" value={health.pastFailures.length + (health.today?.status === "failed" ? 1 : 0)} hint="in the last 14 delivery days" bad={health.today?.status === "failed"} />
          <Tile label="Nightly scheduled job" value={missed ? "Missed" : health.today ? `Ran ${formatMoment(health.today.started_at)}` : "Due at 12:00 midnight"} hint="starts route preparation every night" bad={missed} />
          <Tile label="Payments to reconcile" value={toReconcile} hint={`${payments.refundDueOrders} refunds waiting · ${payments.pendingOrders} awaiting confirmation`} bad={payments.refundDueOrders > 0} />
          <Tile label="Online payments not completed" value={payments.incompleteOrders} hint="collected at the door or cancelled" />
        </dl>
      </section>
      <section aria-labelledby="batches-heading">
        <h2 id="batches-heading" className="text-lg font-semibold">Delivery batches</h2>
        <p className="mt-1 text-sm text-muted-foreground">The last 14 delivery days. A failed day's waiting orders are included the next time routes are prepared.</p>
        <ul className="mt-3 space-y-3">
          {batches.map((b) => (
            <li key={b.delivery_date} className={`rounded-lg border p-4 ${b.status === "failed" ? "border-destructive bg-destructive/10" : "border-border bg-card"}`}>
              <div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold">{formatLongDeliveryDate(b.delivery_date)}</h3><span className={`text-sm font-semibold ${b.status === "failed" ? "text-destructive" : "text-primary"}`}>{STATUS_LABEL[b.status] ?? b.status}</span></div>
              <p className="mt-1 text-sm text-muted-foreground">Started {formatMoment(b.started_at)} · Finished {formatMoment(b.completed_at)} · {b.unassigned_count} waiting orders</p>
              {b.error ? <p className="mt-2 text-sm break-words text-destructive">{b.error}</p> : null}
            </li>
          ))}
        </ul>
        {!batches.length ? <p className="mt-3 text-sm text-muted-foreground">No delivery batches prepared yet.</p> : null}
      </section>
      <BackupGuide />
    </div>
  );
}

function BackupGuide() {
  return (
    <section aria-labelledby="backup-heading" className="rounded-2xl border border-border bg-card p-4">
      <h2 id="backup-heading" className="text-lg font-semibold">Backups and recovery</h2>
      <p className="mt-1 text-sm text-muted-foreground">These steps are done in the Lovable editor, not in this dashboard. Nothing here shows passwords or backup files.</p>
      <div className="mt-4 space-y-5 text-sm">
        <div>
          <h3 className="font-semibold">Automatic backups</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            <li>Frequency: one backup of the whole database every day.</li>
            <li>Retention: about the last 14 days are kept.</li>
            <li>Only those daily points can be restored. Going back to a chosen hour or minute is not available, and a backup cannot be started by hand.</li>
          </ul>
        </div>
        <div>
          <h3 className="font-semibold">Your own copy of the database</h3>
          <ol className="mt-1 list-decimal space-y-1 pl-5">
            <li>In the Lovable editor open More → Database → Manage → Settings.</li>
            <li>Under Export project data choose Export data, then Export on the Database card, then Start export.</li>
            <li>Lovable emails you when it is ready. Download the file from More → Storage.</li>
            <li>One export can be requested every 24 hours. The file is a compressed PostgreSQL archive, not a spreadsheet.</li>
          </ol>
          <p className="mt-1 text-muted-foreground">Suggested routine: once a week, and before any large change.</p>
        </div>
        <div>
          <h3 className="font-semibold">Keeping the copy safe</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            <li>The file holds customer names, phone numbers, addresses, orders and sign-in records. Treat it like cash.</li>
            <li>Keep it in two places away from this app, for example a password-protected drive and a private cloud folder with two-step sign-in.</li>
            <li>Never send it by WhatsApp or email, and never put it in a shared or public folder.</li>
            <li>Delete the downloaded copy from More → Storage once it is stored safely elsewhere.</li>
          </ul>
        </div>
        <div>
          <h3 className="font-semibold">Lab reports and other uploaded files</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            <li>Uploaded files are not part of the daily backups or the database export.</li>
            <li>Download every lab report PDF from More → Storage (the water-quality reports folder) and keep it with your database copy.</li>
            <li>Keep the original PDF of each report you upload from now on.</li>
          </ul>
        </div>
        <div>
          <h3 className="font-semibold">Restoring</h3>
          <ol className="mt-1 list-decimal space-y-1 pl-5">
            <li>First export the Excel order list of the current cycle from Live Operations, so today's orders are on paper.</li>
            <li>In the Lovable editor open More → Database → Manage → Backups and choose the day to go back to.</li>
            <li>Choose Restore to this backup and confirm.</li>
            <li>The app is unavailable for a few minutes. Every order, customer and change made after that backup is lost, and the restore cannot be undone.</li>
            <li>Uploaded files stay as they are, but reports added after that backup may no longer be listed until uploaded again.</li>
          </ol>
          <p className="mt-1 text-muted-foreground">Your own export file cannot be loaded back from the Lovable editor; a developer restores it into a separate PostgreSQL database to recover individual records.</p>
        </div>
      </div>
    </section>
  );
}


function PaymentRow({ order }: { order: PaymentOrder }) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["orders"] });
  const bucket = paymentBucket(order);
  const sendRefund = useServerFn(refundCancelledOrder);
  const check = useServerFn(adminCheckPayment);
  const refund = useMutation({
    mutationFn: () => sendRefund({ data: { orderId: order.id } }),
    onSuccess: async (r) => { await refresh(); if (r.refunded) toast.success("Refund sent to the customer."); else toast.error("The refund could not be sent. Please try again."); },
    onError: () => toast.error("The refund could not be sent. Please try again."),
  });
  const verify = useMutation({
    mutationFn: () => check({ data: { orderId: order.id } }),
    onSuccess: async (r) => {
      await refresh();
      if (!r.ok) toast.error("Razorpay could not be reached. Please try again.");
      else if (r.paid) toast.success(`${order.order_number} is paid.`);
      else toast.message(`Razorpay has no completed payment for ${order.order_number} yet.`);
    },
    onError: (e) => toast.error(e.message || "The payment could not be checked."),
  });
  return (
    <li className={`rounded-lg border p-4 ${bucket === "refund_due" ? "border-destructive bg-destructive/10" : "border-border bg-card"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold">{order.order_number} · {formatRupees(order.total_paise)}</p>
        <span className="text-sm font-semibold text-primary">{PAYMENT_BUCKET_LABEL[bucket]}</span>
      </div>
      <p className="mt-1 text-sm">{order.customer_name} · <a className="font-medium text-primary" href={`tel:+91${order.phone}`}>{order.phone}</a></p>
      <p className="mt-1 text-xs text-muted-foreground">
        Booked {formatMoment(order.created_at)}{order.paid_at ? ` · Paid ${formatMoment(order.paid_at)}` : ""}{order.refunded_at ? ` · Refunded ${formatMoment(order.refunded_at)}` : ""}{order.delivery_date ? ` · Delivery ${formatLongDeliveryDate(order.delivery_date)}` : ""}
      </p>
      {bucket === "incomplete" ? <p className="mt-1 text-xs text-muted-foreground">{order.status === "cancelled" ? "Order cancelled before any payment." : "No online payment was received; the driver collects at the door."}</p> : null}
      <div className="mt-2 flex flex-wrap gap-2">
        {bucket === "refund_due" ? <Button size="sm" disabled={refund.isPending} onClick={() => refund.mutate()}>{refund.isPending ? "Sending refund…" : "Send refund"}</Button> : null}
        {bucket === "pending" && order.razorpay_order_id ? <Button size="sm" variant="outline" disabled={verify.isPending} onClick={() => verify.mutate()}>{verify.isPending ? "Checking…" : "Check with Razorpay"}</Button> : null}
      </div>
    </li>
  );
}

export function PaymentMonitor() {
  const { data: totals } = useSuspenseQuery(paymentOverviewQuery);
  const { data: orders } = useSuspenseQuery(onlinePaymentOrdersQuery);
  const attention = orders.filter((o) => needsReconciliation(paymentBucket(o)));
  const others = orders.filter((o) => !needsReconciliation(paymentBucket(o)));
  return (
    <div className="space-y-8">
      <section aria-labelledby="payments-heading">
        <h2 id="payments-heading" className="text-lg font-semibold">Online payments</h2>
        <p className="mt-1 text-sm text-muted-foreground">Totals over every order. Money paid to drivers at the door is shown in each delivery cycle.</p>
        <dl className="mt-3 grid grid-cols-2 gap-3">
          <Tile label="Successful payments" value={formatRupees(totals.paidPaise)} hint={`${totals.paidOrders} ${totals.paidOrders === 1 ? "order" : "orders"} paid online`} />
          <Tile label="Pending payment verification" value={totals.pendingOrders} hint={`${formatRupees(totals.pendingPaise)} started online, not confirmed yet`} />
          <Tile label="Failed or unfinished payments" value={totals.incompleteOrders} hint="started online, never completed" />
          <Tile label="Refunds waiting" value={totals.refundDueOrders} hint={`${formatRupees(totals.refundDuePaise)} to send back`} bad={totals.refundDueOrders > 0} />
          <Tile label="Refunded" value={formatRupees(totals.refundedPaise)} hint={`${totals.refundedOrders} ${totals.refundedOrders === 1 ? "order" : "orders"} refunded`} />
        </dl>
      </section>
      <section aria-labelledby="reconcile-heading">
        <h2 id="reconcile-heading" className="text-lg font-semibold">Orders requiring reconciliation</h2>
        <p className="mt-1 text-sm text-muted-foreground">Refunds that have not gone back, and online payments Razorpay has not confirmed. An unconfirmed order stays booked and can be paid to the driver.</p>
        {attention.length ? <ul className="mt-3 space-y-3">{attention.map((o) => <PaymentRow key={o.id} order={o} />)}</ul> : <p className="mt-3 rounded-lg border border-border bg-card p-4 text-sm">Nothing to reconcile.</p>}
      </section>
      <section aria-labelledby="recent-payments-heading">
        <h2 id="recent-payments-heading" className="text-lg font-semibold">Latest online payments</h2>
        <p className="mt-1 text-sm text-muted-foreground">The latest {ONLINE_PAYMENT_LIST_LIMIT} orders where online payment was chosen or started.</p>
        {others.length ? <ul className="mt-3 space-y-3">{others.map((o) => <PaymentRow key={o.id} order={o} />)}</ul> : <p className="mt-3 rounded-lg border border-border bg-card p-4 text-sm">No other online payments yet.</p>}
      </section>
    </div>
  );
}
