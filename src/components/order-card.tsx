import { BadgeCheck, CalendarDays, MapPin, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import { JarImage } from "@/components/jar-image";
import { Badge } from "@/components/ui/badge";
import type { Tables } from "@/integrations/supabase/types";
import { formatRupees } from "@/lib/pricing";
import { amountDuePaise, paymentLabel } from "@/lib/payments";
import { formatDeliveryDate } from "@/lib/delivery-planner";
import { formatFullAddress } from "@/lib/address-schema";
import { ORDER_KIND_LABEL, describeJars, emptiesExpected, newJarsToDeliver, orderKind, refillCount } from "@/lib/order-jars";

export type Order = Tables<"orders">;

const STATUS: Record<string, { label: string; className: string; dot: string }> = {
  placed: { label: "Scheduled", className: "bg-secondary text-secondary-foreground", dot: "bg-primary" },
  out_for_delivery: { label: "On the way", className: "bg-sun text-sun-foreground", dot: "bg-sun-foreground" },
  delivered: { label: "Delivered", className: "bg-success-soft text-success", dot: "bg-success" },
  cancelled: { label: "Cancelled", className: "bg-danger-soft text-destructive", dot: "bg-destructive" },
};

export function StatusBadge({ status }: { status: string }) {
  const s = STATUS[status] ?? { label: status, className: "bg-muted text-muted-foreground", dot: "bg-muted-foreground" };
  return (
    <Badge className={`gap-1.5 rounded-full border-transparent px-3 py-1 font-bold shadow-none ${s.className}`}>
      <span aria-hidden="true" className={`size-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </Badge>
  );
}

const KIND_CLASS = { refill: "bg-secondary text-secondary-foreground", new_jar: "bg-primary text-primary-foreground", mixed: "bg-sun text-sun-foreground" } as const;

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
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 rounded-2xl bg-secondary/70 p-3 text-sm sm:grid-cols-3">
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
      <div className="flex flex-wrap gap-2">
        <p className="rounded-full bg-secondary px-3 py-1 font-semibold text-secondary-foreground">Water: {order.quantity} × {formatRupees(order.unit_price_paise)}</p>
        {order.new_jar_quantity > 0 ? <p className="rounded-full bg-sun-soft px-3 py-1 font-semibold">New {order.new_jar_quantity === 1 ? "jar" : "jars"}: {order.new_jar_quantity} × {formatRupees(order.new_jar_unit_price_paise)}</p> : null}
      </div>
      {order.status === "delivered" || order.status === "cancelled" ? null : (
        <p className="mt-2 text-muted-foreground">{empties > 0 ? `Keep ${empties} empty ${empties === 1 ? "jar" : "jars"} ready for the driver.` : "No empty jar to return on this delivery."}</p>
      )}
    </div>
  );
}

const infoRow = "grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2.5 text-sm";
const infoIcon = "mt-0.5 size-4 text-primary";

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
    <article className="rounded-3xl bg-card p-4 shadow-card sm:p-5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="flex min-w-0 items-start gap-3">
          {lead ?? (showCustomer ? null : (
            <span className="bg-ice-fade flex size-14 shrink-0 items-end justify-center overflow-hidden rounded-2xl pt-1.5">
              <JarImage className="h-12 w-auto drop-shadow-none" />
            </span>
          ))}
          <div className="min-w-0">
            <p className="text-xs font-bold tracking-wide text-primary">{order.order_number}</p>
            <p className="truncate font-display text-lg leading-tight font-bold">
              {showCustomer ? order.customer_name : describeJars(order)}
            </p>
            <p className="text-xs text-muted-foreground">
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
      <p className={`mt-4 ${infoRow}`}>
        <MapPin className={infoIcon} aria-hidden="true" />
        <span>
          {formatFullAddress(order)}
          {order.landmark ? <span className="text-muted-foreground"> · {order.landmark}</span> : null}
        </span>
      </p>
      {showCustomer ? <StaffJars order={order} /> : <CustomerJars order={order} />}
      {order.delivery_date ? (
        <p className={`mt-3 font-semibold text-primary ${infoRow}`}>
          <CalendarDays className={infoIcon} aria-hidden="true" />
          <span>Delivery: {formatDeliveryDate(order.delivery_date)}</span>
        </p>
      ) : null}
      <p data-testid="payment-line" className={`mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-semibold ${order.payment_status === "paid" ? "bg-success-soft text-success" : "bg-secondary/70"}`}>
        <span className="flex items-center gap-2">
          {order.payment_status === "paid" ? <BadgeCheck className="size-4" aria-hidden="true" /> : <Wallet className="size-4 text-primary" aria-hidden="true" />}
          {paymentLabel(order)}{showCustomer && order.payment_status === "paid" ? ` · collect ${formatRupees(amountDuePaise(order))}` : ""}:{" "}
        </span>
        <span className="font-display text-lg font-extrabold">{formatRupees(order.total_paise)}</span>
      </p>
      {children ? <div className="mt-4 flex flex-wrap gap-2">{children}</div> : null}
    </article>
  );
}
