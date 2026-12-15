import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import type { Tables } from "@/integrations/supabase/types";
import { formatRupees } from "@/lib/pricing";
import { formatDeliveryDate } from "@/lib/delivery-planner";
import { formatFullAddress } from "@/lib/address-schema";
import { ORDER_KIND_LABEL, describeJars, emptiesExpected, newJarsToDeliver, orderKind, refillCount } from "@/lib/order-jars";

export type Order = Tables<"orders">;

const STATUS: Record<string, { label: string; className: string }> = {
  placed: { label: "Scheduled", className: "bg-secondary text-secondary-foreground" },
  out_for_delivery: { label: "On the way", className: "bg-accent text-accent-foreground" },
  delivered: { label: "Delivered", className: "bg-success text-primary-foreground" },
  cancelled: { label: "Cancelled", className: "bg-muted text-muted-foreground" },
};

export function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, className: "bg-muted text-muted-foreground" };
  return <Badge className={`border-transparent ${s.className}`}>{s.label}</Badge>;
}

const KIND_CLASS = { refill: "bg-secondary text-secondary-foreground", new_jar: "bg-primary text-primary-foreground", mixed: "bg-accent text-accent-foreground" } as const;

/** What staff load, hand over and bring back for one order, from the counts saved on that order. */
function StaffJars({ order }: { order: Order }) {
  const kind = orderKind(order);
  const rows: [string, string | number][] = [
    ["Water refills", refillCount(order)],
    ["New jars purchased", order.new_jar_quantity],
    ["New jars to deliver", newJarsToDeliver(order)],
    ["Filled jars to deliver", order.quantity],
    ["Empty jars to collect", emptiesExpected(order)],
    ["New jar charges", formatRupees(order.new_jar_quantity * order.new_jar_unit_price_paise)],
  ];
  if (order.status === "delivered") rows.push(["Empty jars collected", order.empties_collected ?? "Not recorded"]);
  return (
    <div className="mt-3" data-testid="jar-details">
      <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold tracking-wide ${KIND_CLASS[kind]}`}>{ORDER_KIND_LABEL[kind]}</span>
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl bg-muted/50 p-3 text-sm sm:grid-cols-3">
        {rows.map(([label, value]) => (
          <div key={label} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="font-semibold">{value}</dd></div>
        ))}
      </dl>
    </div>
  );
}

function CustomerJars({ order }: { order: Order }) {
  const empties = emptiesExpected(order);
  return (
    <div className="mt-3 text-sm" data-testid="jar-details">
      <p>Water: {order.quantity} × {formatRupees(order.unit_price_paise)}</p>
      {order.new_jar_quantity > 0 ? <p>New {order.new_jar_quantity === 1 ? "jar" : "jars"}: {order.new_jar_quantity} × {formatRupees(order.new_jar_unit_price_paise)}</p> : null}
      {order.status === "delivered" || order.status === "cancelled" ? null : (
        <p className="mt-1 text-muted-foreground">{empties > 0 ? `Keep ${empties} empty ${empties === 1 ? "jar" : "jars"} ready for the driver.` : "No empty jar to return on this delivery."}</p>
      )}
    </div>
  );
}

export function OrderCard({
  order,
  showCustomer = false,
  lead,
  children,
}: {
  order: Order;
  showCustomer?: boolean;
  lead?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <article className="rounded-2xl border border-border bg-card p-4 shadow-xs">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="flex min-w-0 items-start gap-3">
          {lead}
          <div className="min-w-0">
            <p className="text-sm font-bold text-primary">{order.order_number}</p>
            <p className="truncate font-display text-lg font-semibold">
              {showCustomer ? order.customer_name : describeJars(order)}
            </p>
            <p className="text-sm text-muted-foreground">
              {showCustomer ? `${order.quantity} jar${order.quantity > 1 ? "s" : ""} · ordered ` : ""}
              {new Date(order.created_at).toLocaleString("en-IN", {
                day: "numeric",
                month: "short",
                hour: "numeric",
                minute: "2-digit",
                timeZone: "Asia/Kolkata",
              })}
            </p>
          </div>
        </div>
        <StatusBadge status={order.status} />
      </div>
      <p className="mt-3 text-sm">
        {formatFullAddress(order)}
        {order.landmark ? <span className="text-muted-foreground"> · near {order.landmark}</span> : null}
      </p>
      {showCustomer ? <StaffJars order={order} /> : <CustomerJars order={order} />}
      {order.delivery_date ? <p className="mt-2 text-sm font-medium text-primary">Delivery: {formatDeliveryDate(order.delivery_date)}</p> : null}
      <p className="mt-2 text-sm font-medium">
        {order.status === "delivered" ? "Paid to driver: " : "Pay the driver: "}
        <span className="font-display text-base font-bold">{formatRupees(order.total_paise)}</span>
      </p>
      {children ? <div className="mt-4 flex flex-wrap gap-2">{children}</div> : null}
    </article>
  );
}
